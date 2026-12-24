/**
 * Storage of board documents (contract section 9): an append-only log of Yjs updates (`board_updates`)
 * plus full-state snapshots (`board_snapshots`). A board loads as its newest snapshot followed by the
 * updates written after it.
 *
 * "Newest" means the snapshot covering the most updates (highest `upto_update_id`, then highest id).
 * With one engine that is simply the last one written. With two engines linked through Redis, both may
 * compact the same board at once and the last snapshot written could cover fewer rows than the other
 * engine already deleted; choosing by coverage keeps the load complete in that case.
 */

export type SnapshotKind = "auto" | "manual" | "restore";

export interface StoredUpdate {
  id: number;
  data: Uint8Array;
}

export interface SnapshotInfo {
  id: number;
  boardId: string;
  /** Every update row with an id up to this one is already contained in the snapshot. */
  uptoUpdateId: number;
  label: string | null;
  kind: SnapshotKind;
  objectCount: number;
  createdBy: string | null;
  createdAt: Date;
}

export interface Snapshot extends SnapshotInfo {
  data: Uint8Array;
}

export type NewSnapshot = Omit<Snapshot, "id" | "createdAt">;

export interface LoadedBoard {
  snapshot: Snapshot | null;
  /** Update rows after the snapshot, in id order. */
  updates: StoredUpdate[];
  /** Highest update id covered by `snapshot` + `updates` (0 when the board has no data). */
  lastUpdateId: number;
}

export interface BoardStore {
  loadBoard(boardId: string): Promise<LoadedBoard>;
  /** Returns the new row's id. Rejects with BoardGoneError when the board was deleted. */
  appendUpdate(boardId: string, data: Uint8Array): Promise<number>;
  /** Returns the new snapshot's id. Rejects with BoardGoneError when the board was deleted. */
  writeSnapshot(snapshot: NewSnapshot): Promise<number>;
  deleteUpdatesUpTo(boardId: string, updateId: number): Promise<void>;
  /** Newest first, without the document data. */
  listSnapshots(boardId: string): Promise<SnapshotInfo[]>;
  getSnapshot(boardId: string, snapshotId: number): Promise<Snapshot | null>;
  /** Deletes `auto` snapshots beyond the newest `keep`; other kinds are never pruned. */
  pruneAutoSnapshots(boardId: string, keep: number): Promise<void>;
  countUpdatesSinceSnapshot(boardId: string): Promise<number>;
  close(): Promise<void>;
}
