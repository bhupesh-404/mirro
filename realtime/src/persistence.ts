import { type Extension, type Hocuspocus, isTransactionOrigin, shouldSkipStoreHooks } from "@hocuspocus/server";
import * as Y from "yjs";
import { objectsMap } from "./board-ops.js";
import { BoardGoneError } from "./errors.js";
import type { BoardStore, SnapshotKind } from "./store.js";

/**
 * Saves board documents to a BoardStore (contract section 9).
 *
 * Every update of a loaded document is recorded in memory. `flush` merges the recorded updates with
 * `Y.mergeUpdates` and writes them as one `board_updates` row, then compacts when due:
 * more than `compactAfterRows` rows since the newest snapshot, or `compactAfterMs` passed with new rows.
 *
 * Inside Hocuspocus, `flush` runs from the `onStoreDocument` hook. Hocuspocus calls that hook (debounced)
 * after every change it does not skip, before it unloads a document and when it shuts down, so changes
 * are saved about once a second (debounce = maxDebounce = 1 s in server.ts).
 *
 * Nothing unsaved is ever unloaded: `beforeUnloadDocument` saves once more and cancels the unload when that
 * fails, and `retryUnsavedBoards` (run every few seconds by server.ts) retries until the save succeeds.
 *
 * With two engine copies linked through Redis, each copy stores only the updates made on it. A copy that
 * applied updates from the other one also writes a compacted snapshot (which includes its whole live state)
 * when it unloads the board, so edits whose own copy crashed before saving them still reach the database.
 *
 * A deleted board is the one exception to "never unload unsaved": once a write fails with BoardGoneError
 * (or `discard` is called), the board is marked gone, its unsaved changes are dropped, nothing more is
 * recorded or written for it, `onBoardGone` lets the server close its connections, and it unloads.
 */

export interface PersistenceOptions {
  compactAfterRows: number;
  compactAfterMs: number;
  keepAutoSnapshots: number;
}

const DEFAULT_OPTIONS: PersistenceOptions = {
  compactAfterRows: 500,
  compactAfterMs: 10 * 60_000,
  keepAutoSnapshots: 30,
};

export interface SnapshotRequest {
  kind: SnapshotKind;
  label: string | null;
  createdBy: string | null;
}

interface TrackedBoard {
  doc: Y.Doc;
  pending: Uint8Array[];
  lastSnapshotAt: number;
  /** Updates from another engine copy were applied since the last snapshot (see the class comment). */
  remoteChanges: boolean;
  /** Store operations of one board run one after another, in this chain. */
  queue: Promise<unknown>;
  /** A `savePending` waiting in the queue and not started yet; later callers share it. */
  queuedSave?: Promise<void>;
  /** The board was deleted: nothing is recorded or saved for it any more. */
  gone: boolean;
}

export class BoardPersistence {
  private readonly options: PersistenceOptions;
  private readonly boards = new Map<string, TrackedBoard>();

  /**
   * Called when a save finds that the board no longer exists, once per loaded board, outside any store
   * operation. server.ts uses it to close the board's connections and unload it.
   */
  onBoardGone?: (boardId: string) => void;

  constructor(
    readonly store: BoardStore,
    options: Partial<PersistenceOptions> = {},
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  /** Hocuspocus hooks: load on open, save on Hocuspocus's (debounced) store and before unloading. */
  extension(): Extension {
    return {
      extensionName: "MirroPersistence",
      onLoadDocument: async ({ documentName, document }) => this.load(documentName, document),
      onStoreDocument: async ({ documentName }) => this.flush(documentName),
      beforeUnloadDocument: async ({ documentName, instance }) => {
        try {
          await this.saveBeforeUnload(documentName);
        } catch (error) {
          if (instance.isShuttingDown) {
            // Hocuspocus waits for every document to unload; refusing here would hang the shutdown.
            console.error(`Board ${documentName} unloaded during shutdown with unsaved changes:`, error);
            return;
          }
          console.error(`Board ${documentName} could not be saved, so it stays in memory; retrying shortly:`, error);
          // Throwing cancels the unload. No message, so Hocuspocus does not log it a second time.
          throw new Error();
        }
      },
    };
  }

  /** Applies the newest snapshot and the later updates to `doc`, then starts recording its updates. */
  async load(boardId: string, doc: Y.Doc): Promise<void> {
    const stored = await this.store.loadBoard(boardId);
    const parts = [...(stored.snapshot ? [stored.snapshot.data] : []), ...stored.updates.map((u) => u.data)];
    if (parts.length > 0) Y.applyUpdate(doc, Y.mergeUpdates(parts));

    const board: TrackedBoard = {
      doc,
      pending: [],
      lastSnapshotAt: stored.snapshot?.createdAt.getTime() ?? Date.now(),
      remoteChanges: false,
      queue: Promise.resolve(),
      gone: false,
    };
    this.boards.set(boardId, board);

    doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (board.gone) return;
      // Same rule Hocuspocus uses to decide whether a change needs storing: updates that arrived from
      // another instance through Redis are stored by the instance where they were made.
      if (!shouldSkipStoreHooks(origin)) board.pending.push(update);
      else if (isTransactionOrigin(origin) && origin.source === "redis") board.remoteChanges = true;
    });
    doc.on("destroy", () => {
      if (this.boards.get(boardId) === board) this.boards.delete(boardId);
    });
  }

  /** Writes the recorded updates as one row (if any) and compacts when due. */
  flush(boardId: string): Promise<void> {
    // A board that is not loaded has recorded nothing, so there is nothing to write.
    if (!this.boards.has(boardId)) return Promise.resolve();
    return this.enqueue(boardId, async (board) => {
      try {
        await this.writePending(boardId, board);
      } catch (error) {
        // A deleted board has nothing left to save: the store "succeeds", so Hocuspocus can unload it.
        if (error instanceof BoardGoneError) return;
        throw error;
      }
      await this.compactIfDue(boardId, board);
    });
  }

  /**
   * Writes the recorded updates now, without the compaction check, so an internal API write is stored
   * before it is acknowledged. Callers that arrive while a save is already waiting in the queue share it:
   * that save takes everything recorded until it starts, so a burst of concurrent writes costs a few rows,
   * and a save with nothing recorded is a no-op that does not touch the database.
   */
  savePending(boardId: string): Promise<void> {
    const board = this.boards.get(boardId);
    if (!board) return Promise.resolve();
    board.queuedSave ??= this.enqueue(boardId, async (current) => {
      current.queuedSave = undefined;
      if (current.gone) throw new BoardGoneError(boardId);
      await this.writePending(boardId, current);
    });
    return board.queuedSave;
  }

  /** The last save before Hocuspocus unloads the board; rejects when it fails. */
  saveBeforeUnload(boardId: string): Promise<void> {
    if (!this.boards.has(boardId)) return Promise.resolve();
    return this.enqueue(boardId, async (board) => {
      try {
        if (board.gone) return;
        if (board.remoteChanges) {
          await this.compactNow(boardId, board);
        } else {
          await this.writePending(boardId, board);
        }
      } catch (error) {
        // Deleted while loaded: nothing to keep it in memory for.
        if (error instanceof BoardGoneError) return;
        throw error;
      }
    });
  }

  /**
   * Drops the board's unsaved changes and stops recording and saving it (used when the board is deleted).
   * Does not call `onBoardGone`: the caller is already dealing with the deletion.
   */
  discard(boardId: string): void {
    const board = this.boards.get(boardId);
    if (board) markGone(board);
  }

  /** Whether the loaded board is known to be deleted. */
  isGone(boardId: string): boolean {
    return this.boards.get(boardId)?.gone ?? false;
  }

  /** Whether the board holds changes the database does not have yet. */
  hasUnsavedChanges(boardId: string): boolean {
    const board = this.boards.get(boardId);
    return board !== undefined && (board.pending.length > 0 || board.remoteChanges);
  }

  /** Whether the board has updates recorded but not yet written. */
  hasPendingUpdates(boardId: string): boolean {
    return (this.boards.get(boardId)?.pending.length ?? 0) > 0;
  }

  /** Forces a compaction: an `auto` snapshot, then old rows and old auto snapshots are deleted. */
  compact(boardId: string): Promise<number> {
    return this.enqueue(boardId, (board) => this.compactNow(boardId, board));
  }

  /** Writes a snapshot of the current state (used for manual versions and the backup before a restore). */
  writeSnapshot(boardId: string, request: SnapshotRequest): Promise<number> {
    return this.enqueue(boardId, async (board) => (await this.snapshotNow(boardId, board, request)).id);
  }

  private enqueue<T>(boardId: string, task: (board: TrackedBoard) => Promise<T>): Promise<T> {
    const board = this.boards.get(boardId);
    if (!board) return Promise.reject(new Error(`Board ${boardId} is not loaded`));
    const result = board.queue.then(() => task(board));
    board.queue = result.catch(() => undefined);
    return result;
  }

  private async writePending(boardId: string, board: TrackedBoard): Promise<void> {
    if (board.gone || board.pending.length === 0) return;
    const batch = board.pending;
    board.pending = [];
    try {
      await this.store.appendUpdate(boardId, Y.mergeUpdates(batch));
    } catch (error) {
      if (error instanceof BoardGoneError) {
        this.boardGone(boardId, board);
      } else {
        // Keep the batch (ahead of anything recorded meanwhile) so the next flush writes it.
        board.pending = [...batch, ...board.pending];
      }
      throw error;
    }
  }

  /** A write found the board deleted: drop what is unsaved and let the server close the board. */
  private boardGone(boardId: string, board: TrackedBoard): void {
    if (board.gone) return;
    markGone(board);
    console.warn(`Board ${boardId} no longer exists: its unsaved changes are dropped and it is closed`);
    const notify = this.onBoardGone;
    // Outside the store operation (and Hocuspocus's save lock) that found out.
    if (notify) setImmediate(() => notify(boardId));
  }

  /** Compaction only saves space, so a failure is logged and retried on a later flush. */
  private async compactIfDue(boardId: string, board: TrackedBoard): Promise<void> {
    if (board.gone) return;
    try {
      const rows = await this.store.countUpdatesSinceSnapshot(boardId);
      const stale = Date.now() - board.lastSnapshotAt >= this.options.compactAfterMs;
      if (rows > this.options.compactAfterRows || (rows > 0 && stale)) {
        await this.compactNow(boardId, board);
      }
    } catch (error) {
      if (!(error instanceof BoardGoneError)) console.error(`Compaction of board ${boardId} failed:`, error);
    }
  }

  private async compactNow(boardId: string, board: TrackedBoard): Promise<number> {
    const snapshot = await this.snapshotNow(boardId, board, { kind: "auto", label: null, createdBy: null });
    await this.store.deleteUpdatesUpTo(boardId, snapshot.uptoUpdateId);
    await this.store.pruneAutoSnapshots(boardId, this.options.keepAutoSnapshots);
    return snapshot.id;
  }

  /**
   * The snapshot is the stored state merged with the live document. Merging the stored rows (and not
   * only the live state) guarantees the snapshot contains every row up to `uptoUpdateId`, even rows
   * another instance wrote that have not reached this one yet.
   */
  private async snapshotNow(
    boardId: string,
    board: TrackedBoard,
    request: SnapshotRequest,
  ): Promise<{ id: number; uptoUpdateId: number }> {
    if (board.gone) throw new BoardGoneError(boardId);
    await this.writePending(boardId, board);
    const stored = await this.store.loadBoard(boardId);
    const merged = new Y.Doc();
    // The live state is encoded below, so it covers every remote change applied until now.
    const hadRemoteChanges = board.remoteChanges;
    board.remoteChanges = false;
    try {
      if (stored.snapshot) Y.applyUpdate(merged, stored.snapshot.data);
      for (const update of stored.updates) Y.applyUpdate(merged, update.data);
      Y.applyUpdate(merged, Y.encodeStateAsUpdate(board.doc));
      const id = await this.store.writeSnapshot({
        boardId,
        data: Y.encodeStateAsUpdate(merged),
        uptoUpdateId: stored.lastUpdateId,
        objectCount: objectsMap(merged).size,
        ...request,
      });
      board.lastSnapshotAt = Date.now();
      return { id, uptoUpdateId: stored.lastUpdateId };
    } catch (error) {
      if (error instanceof BoardGoneError) this.boardGone(boardId, board);
      else board.remoteChanges ||= hadRemoteChanges;
      throw error;
    } finally {
      merged.destroy();
    }
  }
}

function markGone(board: TrackedBoard): void {
  board.gone = true;
  board.pending = [];
  board.remoteChanges = false;
}

/**
 * Hocuspocus retries a failed store only when the document changes again or the server shuts down, so a
 * board whose last save failed would keep its changes in memory only. Run every few seconds, this stores
 * every loaded board that has unsaved changes and no store scheduled or running; a successful store also
 * lets Hocuspocus unload the board if nobody is connected. Boards whose only unsaved part is remote changes
 * are retried only once nobody is connected (their unload was refused), since compacting them is the job of
 * the unload.
 */
export function retryUnsavedBoards(hocuspocus: Hocuspocus, persistence: BoardPersistence): void {
  hocuspocus.retryFailedStores();
  for (const document of hocuspocus.documents.values()) {
    const name = document.name;
    const idle = document.getConnectionsCount() === 0;
    const unsaved = persistence.hasPendingUpdates(name) || (idle && persistence.hasUnsavedChanges(name));
    if (!unsaved || document.isLoading || hocuspocus.unloadingDocuments.has(name)) continue;
    const debounceId = `onStoreDocument-${name}`;
    const storeBusy =
      hocuspocus.debouncer.isDebounced(debounceId) ||
      hocuspocus.debouncer.isCurrentlyExecuting(debounceId) ||
      document.saveMutex.isLocked();
    if (storeBusy) continue;
    void hocuspocus.storeDocumentHooks(
      document,
      {
        instance: hocuspocus,
        clientsCount: document.getConnectionsCount(),
        document,
        documentName: name,
        lastContext: {},
        // A plain string origin: not "local", so the Redis extension adds no post-store delay.
        lastTransactionOrigin: "mirro:save-retry",
      },
      true,
    );
  }
}
