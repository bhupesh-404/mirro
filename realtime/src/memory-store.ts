import { BoardGoneError } from "./errors.js";
import type { BoardStore, LoadedBoard, NewSnapshot, Snapshot, SnapshotInfo, StoredUpdate } from "./store.js";

/**
 * In-memory BoardStore with the same semantics as the PostgreSQL one. Used by the tests.
 * Every board exists until `deleteBoard` simulates the API deleting it (with the cascade to its rows);
 * after that, writes for it fail with BoardGoneError like the foreign key makes them fail in PostgreSQL.
 */
export class MemoryBoardStore implements BoardStore {
  private readonly updates: Array<StoredUpdate & { boardId: string }> = [];
  private readonly snapshots: Snapshot[] = [];
  private readonly deletedBoards = new Set<string>();
  private nextUpdateId = 1;
  private nextSnapshotId = 1;

  /** Test helper: what `DELETE FROM boards` does, cascade included. */
  deleteBoard(boardId: string): void {
    this.deletedBoards.add(boardId);
    this.removeWhere(this.updates, (row) => row.boardId === boardId);
    this.removeWhere(this.snapshots, (snapshot) => snapshot.boardId === boardId);
  }

  async loadBoard(boardId: string): Promise<LoadedBoard> {
    const snapshot = this.newestSnapshot(boardId);
    const after = snapshot?.uptoUpdateId ?? 0;
    const updates = this.updatesAfter(boardId, after).map(({ id, data }) => ({ id, data }));
    return { snapshot, updates, lastUpdateId: updates.at(-1)?.id ?? after };
  }

  async appendUpdate(boardId: string, data: Uint8Array): Promise<number> {
    if (this.deletedBoards.has(boardId)) throw new BoardGoneError(boardId);
    const id = this.nextUpdateId++;
    this.updates.push({ id, boardId, data });
    return id;
  }

  async writeSnapshot(snapshot: NewSnapshot): Promise<number> {
    if (this.deletedBoards.has(snapshot.boardId)) throw new BoardGoneError(snapshot.boardId);
    const id = this.nextSnapshotId++;
    this.snapshots.push({ ...snapshot, id, createdAt: new Date() });
    return id;
  }

  async deleteUpdatesUpTo(boardId: string, updateId: number): Promise<void> {
    this.removeWhere(this.updates, (row) => row.boardId === boardId && row.id <= updateId);
  }

  async listSnapshots(boardId: string): Promise<SnapshotInfo[]> {
    return this.snapshotsOf(boardId).map(({ data: _data, ...info }) => info);
  }

  async getSnapshot(boardId: string, snapshotId: number): Promise<Snapshot | null> {
    return this.snapshots.find((s) => s.boardId === boardId && s.id === snapshotId) ?? null;
  }

  async pruneAutoSnapshots(boardId: string, keep: number): Promise<void> {
    const stale = new Set(
      this.snapshotsOf(boardId)
        .filter((s) => s.kind === "auto")
        .slice(keep),
    );
    this.removeWhere(this.snapshots, (s) => stale.has(s));
  }

  async countUpdatesSinceSnapshot(boardId: string): Promise<number> {
    return this.updatesAfter(boardId, this.newestSnapshot(boardId)?.uptoUpdateId ?? 0).length;
  }

  async close(): Promise<void> {}

  /** Number of update rows stored for a board (test helper). */
  updateCount(boardId: string): number {
    return this.updates.filter((row) => row.boardId === boardId).length;
  }

  /** The snapshot covering the most updates (see store.ts). */
  private newestSnapshot(boardId: string): Snapshot | null {
    const byCoverage = this.snapshotsOf(boardId).sort((a, b) => b.uptoUpdateId - a.uptoUpdateId || b.id - a.id);
    return byCoverage[0] ?? null;
  }

  private snapshotsOf(boardId: string): Snapshot[] {
    return this.snapshots.filter((s) => s.boardId === boardId).sort((a, b) => b.id - a.id);
  }

  private updatesAfter(boardId: string, afterId: number): Array<StoredUpdate & { boardId: string }> {
    return this.updates.filter((row) => row.boardId === boardId && row.id > afterId).sort((a, b) => a.id - b.id);
  }

  private removeWhere<T>(items: T[], predicate: (item: T) => boolean): void {
    for (let i = items.length - 1; i >= 0; i--) {
      if (predicate(items[i])) items.splice(i, 1);
    }
  }
}
