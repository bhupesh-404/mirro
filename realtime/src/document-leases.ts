import type { Document, Hocuspocus } from "@hocuspocus/server";

type DirectConnection = Awaited<ReturnType<Hocuspocus["openDirectConnection"]>>;

interface Lease {
  connection: Promise<DirectConnection>;
  timer?: NodeJS.Timeout;
}

/**
 * Keeps a board document in memory while the internal API works on it, and for `holdMs` after the last
 * call (contract section 7: at least 30 s). One Hocuspocus direct connection per board holds the document;
 * every call restarts the release timer. Releasing the connection makes Hocuspocus store the document
 * and unload it if no browser is connected.
 */
export class DocumentLeases {
  private readonly leases = new Map<string, Lease>();
  private closed = false;

  constructor(
    private readonly hocuspocus: Hocuspocus,
    private readonly holdMs = 30_000,
  ) {}

  /** Loads the board if needed and returns its live document. */
  async acquire(boardId: string): Promise<Document> {
    if (this.closed) throw new Error("The realtime engine is shutting down");
    let lease = this.leases.get(boardId);
    if (!lease) {
      lease = { connection: this.hocuspocus.openDirectConnection(boardId) };
      this.leases.set(boardId, lease);
    }
    const current = lease;
    clearTimeout(current.timer);
    current.timer = setTimeout(() => void this.release(boardId, current), this.holdMs);

    let connection: DirectConnection;
    try {
      connection = await current.connection;
    } catch (error) {
      // Loading failed (e.g. database down): forget the lease so the next call tries again.
      clearTimeout(current.timer);
      if (this.leases.get(boardId) === current) this.leases.delete(boardId);
      throw error;
    }
    const document = connection.document;
    if (!document || document.isDestroyed) {
      // Hocuspocus can hand out a document that is being unloaded at that very moment: take a fresh one.
      await this.release(boardId, current);
      return this.acquire(boardId);
    }
    return document;
  }

  /** Releases the board's lease now, if it has one (used when the board is deleted). */
  async releaseBoard(boardId: string): Promise<void> {
    const lease = this.leases.get(boardId);
    if (lease) await this.release(boardId, lease);
  }

  /** Releases every lease; called on shutdown, before Hocuspocus waits for documents to unload. */
  async releaseAll(): Promise<void> {
    this.closed = true;
    await Promise.all([...this.leases].map(([boardId, lease]) => this.release(boardId, lease)));
  }

  private async release(boardId: string, lease: Lease): Promise<void> {
    if (this.leases.get(boardId) === lease) this.leases.delete(boardId);
    clearTimeout(lease.timer);
    try {
      const connection = await lease.connection;
      await connection.disconnect();
    } catch (error) {
      console.error(`Releasing board ${boardId} failed:`, error);
    }
  }
}
