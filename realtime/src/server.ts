import type { Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Redis as RedisExtension } from "@hocuspocus/extension-redis";
import { type Hocuspocus, Server } from "@hocuspocus/server";
import { Redis as RedisClient } from "ioredis";
import { authenticateConnection, type ConnectionContext, type RoleChecker } from "./auth.js";
import { DocumentLeases } from "./document-leases.js";
import { createInternalApi } from "./internal-api.js";
import { BoardPersistence, retryUnsavedBoards } from "./persistence.js";
import { presenceExtension } from "./presence.js";
import { closeWebSocket, ConnectionRevalidator } from "./revalidation.js";
import type { BoardStore } from "./store.js";

/** Largest WebSocket message. An offline client's catch-up diff of a 2,000-object board is a few MB. */
export const MAX_WEBSOCKET_MESSAGE_BYTES = 32 * 1024 * 1024;

/** Close code and reason for connections to a board that was deleted. Reconnecting then gets `no-access`. */
export const BOARD_DELETED_CLOSE_CODE = 4404;
export const BOARD_DELETED_REASON = "board-deleted";

export interface RealtimeOptions {
  store: BoardStore;
  roleChecker: RoleChecker;
  jwtSecret: string;
  internalSecret: string;
  /** 0 picks a free port (tests). */
  port: number;
  internalPort: number;
  redisUrl?: string;
  /** How long the internal API keeps a board in memory after its last call. */
  leaseMs?: number;
  /** How often open connections are re-checked (token expiry, current role). 0 turns it off. Default 15 s. */
  revalidateMs?: number;
  /** How often boards whose save failed are saved again. 0 turns it off. Default 5 s. */
  saveRetryMs?: number;
}

export interface Realtime {
  port: number;
  internalPort: number;
  hocuspocus: Hocuspocus<ConnectionContext>;
  persistence: BoardPersistence;
  /** Re-checks every open connection now (also runs on a timer); resolves to how many were closed. */
  revalidateConnections(): Promise<number>;
  /** Saves boards with unsaved changes now (also runs on a timer). */
  retryUnsavedSaves(): void;
  /** Closes every connection to the board, drops its unsaved changes and unloads it without saving. */
  dropBoard(boardId: string): Promise<void>;
  /** Stops accepting work, saves every pending change and unloads all documents. */
  stop(): Promise<void>;
}

/**
 * Starts the WebSocket server (Hocuspocus, any URL path, so `/ws` behind a proxy works) and the
 * internal HTTP API.
 */
export async function startRealtime(options: RealtimeOptions): Promise<Realtime> {
  const persistence = new BoardPersistence(options.store);
  const server = new Server<ConnectionContext>({
    port: options.port,
    quiet: true,
    // index.ts handles signals, so the internal API is closed and documents are saved in the right order.
    stopOnSignals: false,
    // Hocuspocus calls onStoreDocument at most 1 s after a change; that is our batching window.
    debounce: 1_000,
    maxDebounce: 1_000,
    // The ws default (100 MiB) would let any connected client, even before it authenticates, make the
    // server buffer and parse huge messages.
    websocketOptions: { maxPayload: MAX_WEBSOCKET_MESSAGE_BYTES },
    extensions: [
      ...(options.redisUrl ? [redisExtension(options.redisUrl)] : []),
      persistence.extension(),
      presenceExtension(),
    ],
    onAuthenticate: (payload) => authenticateConnection(payload, options.jwtSecret, options.roleChecker),
  });
  await server.listen();

  const leases = new DocumentLeases(server.hocuspocus, options.leaseMs);
  const hocuspocus = server.hocuspocus;

  /**
   * A deleted board (DELETE /internal/boards/{id}, or a save that found its row gone): nothing of it may be
   * saved any more. Its clients are disconnected (they reconnect and get `no-access`), the internal API's
   * hold on it is released, and the document is unloaded; every store hook is a no-op for it by now.
   */
  const dropBoard = async (boardId: string): Promise<void> => {
    persistence.discard(boardId);
    for (const connection of hocuspocus.documents.get(boardId)?.getConnections() ?? []) {
      closeWebSocket(connection, BOARD_DELETED_CLOSE_CODE, BOARD_DELETED_REASON);
    }
    await leases.releaseBoard(boardId);
    const document = hocuspocus.documents.get(boardId);
    if (document) {
      // A store still scheduled would only be a no-op; cancelling it lets the unload happen now.
      hocuspocus.debouncer.cancel(`onStoreDocument-${boardId}`);
      await hocuspocus.unloadDocument(document);
    }
  };
  persistence.onBoardGone = (boardId) => {
    dropBoard(boardId).catch((error) => console.error(`Closing deleted board ${boardId} failed:`, error));
  };

  const internalApi = createInternalApi({ internalSecret: options.internalSecret, leases, persistence, dropBoard });
  await listen(internalApi, options.internalPort);

  const revalidator = new ConnectionRevalidator(server.hocuspocus, options.roleChecker, options.revalidateMs ?? 15_000);
  revalidator.start();
  const retryUnsavedSaves = () => retryUnsavedBoards(server.hocuspocus, persistence);
  const saveRetryMs = options.saveRetryMs ?? 5_000;
  const saveRetryTimer = saveRetryMs > 0 ? setInterval(retryUnsavedSaves, saveRetryMs).unref() : undefined;

  let stopped: Promise<void> | undefined;
  const stop = async () => {
    revalidator.stop();
    clearInterval(saveRetryTimer);
    internalApi.close();
    internalApi.closeIdleConnections();
    // Hocuspocus waits for direct connections to be released before it can unload documents.
    await leases.releaseAll();
    await server.destroy();
  };

  return {
    port: server.address.port,
    internalPort: (internalApi.address() as AddressInfo).port,
    hocuspocus: server.hocuspocus,
    persistence,
    revalidateConnections: () => revalidator.revalidateAll(),
    retryUnsavedSaves,
    dropBoard,
    stop: () => (stopped ??= stop()),
  };
}

/**
 * Links several engine copies through Redis pub/sub. Updates that arrive through Redis carry origin
 * `{source: "redis"}` and are not stored again (see persistence.ts).
 */
function redisExtension(redisUrl: string): RedisExtension {
  return new RedisExtension({
    createClient: () => new RedisClient(redisUrl),
    // Every copy appends its own updates, so stores never conflict and need no Redis lock.
    lockTimeout: 0,
  });
}

function listen(server: HttpServer, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => {
      server.off("error", reject);
      resolve();
    });
  });
}
