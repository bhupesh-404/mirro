import { HocuspocusProvider } from '@hocuspocus/provider';
import { IndexeddbPersistence } from 'y-indexeddb';
import type { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { backoffDelay } from '../../lib/backoff';
import { colorForUser } from '../../lib/colors';
import { BoardEditor, objectsOf, ObjectStore } from '../model';
import { connectionState, isAccessChange, isFinalDenial, type ConnectionState } from './connectionState';
import { keepPresenceAlive } from './keepPresenceAlive';
import { boardDbName, rememberBoardDb } from './localCopy';
import type { PresenceState } from './presence';

export interface SessionStatus {
  connection: ConnectionState;
  /** The board has content to show: from this browser's IndexedDB copy or from the server. */
  loaded: boolean;
  /** The server sync finished at least once. */
  synced: boolean;
  /**
   * Goes up each time this user's access may have changed: the engine closed the socket with "access changed"
   * (4205), or the provider authenticated again after a reconnect. The board page re-reads the role on change.
   */
  accessEpoch: number;
}

interface SessionUser {
  id: string;
  name: string;
}

/** Same origin as the page; Caddy (production) and the Vite proxy (dev) forward `/ws` to the realtime engine. */
function realtimeUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${protocol}://${window.location.host}/ws`;
}

/**
 * One open board: the Yjs document, kept in IndexedDB (offline edits survive a reload and merge on reconnect)
 * and synced through Hocuspocus (document name = board id, token = JWT). Also owns the object store, the editor
 * with its per-user undo manager, and the connection status shown in the badge.
 */
export class BoardSession {
  readonly doc = new Y.Doc();
  readonly provider: HocuspocusProvider;
  readonly awareness: Awareness;
  readonly store: ObjectStore;
  readonly editor: BoardEditor;
  private readonly persistence: IndexeddbPersistence;
  private readonly stopHeartbeat: () => void;
  private status: SessionStatus = { connection: 'connecting', loaded: false, synced: false, accessEpoch: 0 };
  private everAuthenticated = false;
  /** The provider reports each close twice (socket and provider listeners); count each close once. */
  private lastClose: unknown = null;
  private readonly listeners = new Set<() => void>();
  private everConnected = false;
  /** Refused for good: bad token or no access. */
  private denied = false;
  /** Refused for a temporary reason (the server could not check access); authentication is being retried. */
  private authRetrying = false;
  private authAttempts = 0;
  private authRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  constructor(boardId: string, token: string, user: SessionUser) {
    const dbName = boardDbName(user.id, boardId);
    rememberBoardDb(dbName);
    this.persistence = new IndexeddbPersistence(dbName, this.doc);
    this.provider = new HocuspocusProvider({
      url: realtimeUrl(),
      name: boardId,
      document: this.doc,
      token,
      // Retry quickly so a dropped connection catches up within a few seconds.
      maxDelay: 4000,
      onStatus: ({ status }) => {
        if (status === 'connected') this.everConnected = true;
        this.refresh();
      },
      onSynced: ({ state }) => {
        if (state) this.refresh({ loaded: true, synced: true });
      },
      onAuthenticated: () => {
        this.clearAuthRetry();
        this.denied = false;
        this.authRetrying = false;
        this.authAttempts = 0;
        // Back after a reconnect: the role may differ from when the board was opened.
        const reauthenticated = this.everAuthenticated;
        this.everAuthenticated = true;
        this.refresh(reauthenticated ? { accessEpoch: this.status.accessEpoch + 1 } : {});
      },
      onAuthenticationFailed: ({ reason }) => this.onAuthenticationFailed(reason),
      // The provider reconnects by itself after any close; "access changed" also asks the page for the new role.
      onClose: ({ event }) => {
        if (event === this.lastClose) return;
        this.lastClose = event;
        if (isAccessChange(event?.code)) this.refresh({ accessEpoch: this.status.accessEpoch + 1 });
      },
    });
    this.awareness = this.provider.awareness!;
    const presence: PresenceState = {
      user: { id: user.id, name: user.name, color: colorForUser(user.id) },
      cursor: null,
      selection: [],
    };
    this.awareness.setLocalState(presence);
    this.stopHeartbeat = keepPresenceAlive(this.awareness);

    this.store = new ObjectStore(objectsOf(this.doc));
    this.editor = new BoardEditor(this.doc, user.id);

    void this.persistence.whenSynced.then(() => this.refresh({ loaded: true }));
    window.addEventListener('online', this.onNetworkChange);
    window.addEventListener('offline', this.onNetworkChange);
  }

  subscribeStatus = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getStatus = () => this.status;

  destroy() {
    this.destroyed = true;
    this.stopHeartbeat();
    this.clearAuthRetry();
    window.removeEventListener('online', this.onNetworkChange);
    window.removeEventListener('offline', this.onNetworkChange);
    this.listeners.clear();
    this.store.destroy();
    this.editor.destroy();
    this.provider.destroy();
    void this.persistence.destroy();
    this.doc.destroy();
  }

  /**
   * A dropped network can leave the socket looking open until a timeout, so close it straight away (edits keep
   * going to IndexedDB) and reconnect as soon as the network is back; Yjs then exchanges what each side missed.
   */
  private onNetworkChange = () => {
    if (navigator.onLine) void this.provider.connect();
    else this.provider.disconnect();
    this.refresh();
  };

  /**
   * A bad token or no access is final. Any other refusal (the realtime engine could not reach the API, for
   * example while the stack restarts) is retried on the open socket with backoff: 1 s, 2 s, 4 s ... at most 10 s.
   * If the socket closes meanwhile, the provider authenticates again by itself when it reopens.
   */
  private onAuthenticationFailed(reason: string | undefined) {
    this.clearAuthRetry();
    if (isFinalDenial(reason)) {
      this.denied = true;
      this.authRetrying = false;
    } else if (!this.destroyed) {
      this.authRetrying = true;
      this.authRetryTimer = setTimeout(() => {
        this.authRetryTimer = null;
        if (!this.destroyed) void this.provider.authenticate();
      }, backoffDelay(this.authAttempts++));
    }
    this.refresh();
  }

  private clearAuthRetry() {
    if (this.authRetryTimer !== null) clearTimeout(this.authRetryTimer);
    this.authRetryTimer = null;
  }

  private refresh(change: Partial<SessionStatus> = {}) {
    const next: SessionStatus = {
      ...this.status,
      ...change,
      connection: connectionState({
        socket: this.provider?.configuration.websocketProvider.status ?? 'connecting',
        online: navigator.onLine,
        denied: this.denied,
        everConnected: this.everConnected,
        authRetrying: this.authRetrying,
      }),
    };
    const same = (Object.keys(next) as Array<keyof SessionStatus>).every((key) => next[key] === this.status[key]);
    if (same) return;
    this.status = next;
    this.listeners.forEach((listener) => listener());
  }
}
