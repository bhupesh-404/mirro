import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import type { DatabaseConfig } from "./config.js";
import { BoardGoneError } from "./errors.js";
import type { BoardStore, LoadedBoard, NewSnapshot, Snapshot, SnapshotInfo, SnapshotKind } from "./store.js";

/** The part of pg.Pool this store uses (tests pass a fake). */
export type Queryable = Pick<pg.Pool, "query" | "end">;

/** PostgreSQL's SQLSTATE for foreign_key_violation. */
const FOREIGN_KEY_VIOLATION = "23503";

/**
 * BoardStore on PostgreSQL. The tables `board_updates` and `board_snapshots` are created by the API's
 * Flyway migrations (contract section 9); this engine only reads and writes rows. Saving an edit also moves
 * the board's `updated_at`, the "edited ... ago" of the home page.
 *
 * Deleting a board (through the API) deletes its row in `boards` and, by cascade, all its update and
 * snapshot rows. A later insert for that board then violates the foreign key; when the board row is indeed
 * gone, the insert fails with BoardGoneError so the engine stops trying to save the board.
 */
export class PgBoardStore implements BoardStore {
  private constructor(private readonly pool: Queryable) {}

  /** For tests: a store on any object with pg.Pool's `query`. */
  static fromPool(pool: Queryable): PgBoardStore {
    return new PgBoardStore(pool);
  }

  /**
   * Connects and waits until the tables exist. The API may still be starting (and migrating), so this
   * retries for up to `timeoutMs` before giving up with the last reason.
   */
  static async connect(config: DatabaseConfig, timeoutMs = 60_000): Promise<PgBoardStore> {
    const pool = new pg.Pool({ ...config, max: 10 });
    // Without a listener, an error on an idle pooled connection would crash the process.
    pool.on("error", (error) => console.error("PostgreSQL pool error:", error.message));
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const problem = await checkReady(pool);
      if (problem === null) return new PgBoardStore(pool);
      if (Date.now() >= deadline) {
        await pool.end();
        throw new Error(`PostgreSQL not ready after ${timeoutMs / 1000} s: ${problem}`);
      }
      console.warn(`Waiting for PostgreSQL: ${problem}`);
      await sleep(2_000);
    }
  }

  async loadBoard(boardId: string): Promise<LoadedBoard> {
    // The snapshot covering the most updates (see store.ts).
    const snapshotResult = await this.pool.query(
      `SELECT id, board_id, data, upto_update_id, label, kind, object_count, created_by, created_at
         FROM board_snapshots WHERE board_id = $1 ORDER BY upto_update_id DESC, id DESC LIMIT 1`,
      [boardId],
    );
    const snapshot = snapshotResult.rows[0] ? toSnapshot(snapshotResult.rows[0]) : null;
    const after = snapshot?.uptoUpdateId ?? 0;
    const updateResult = await this.pool.query(
      "SELECT id, data FROM board_updates WHERE board_id = $1 AND id > $2 ORDER BY id",
      [boardId, after],
    );
    const updates = updateResult.rows.map((row) => ({ id: Number(row.id), data: row.data as Uint8Array }));
    return { snapshot, updates, lastUpdateId: updates.at(-1)?.id ?? after };
  }

  async appendUpdate(boardId: string, data: Uint8Array): Promise<number> {
    try {
      const result = await this.pool.query(
        `WITH edited AS (UPDATE boards SET updated_at = now() WHERE id = $1)
         INSERT INTO board_updates (board_id, data, created_at) VALUES ($1, $2, now()) RETURNING id`,
        [boardId, toBuffer(data)],
      );
      return Number(result.rows[0].id);
    } catch (error) {
      return this.boardGoneOr(error, boardId);
    }
  }

  async writeSnapshot(snapshot: NewSnapshot): Promise<number> {
    try {
      const result = await this.pool.query(
        `INSERT INTO board_snapshots (board_id, data, upto_update_id, label, kind, object_count, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now()) RETURNING id`,
        [
          snapshot.boardId,
          toBuffer(snapshot.data),
          snapshot.uptoUpdateId,
          snapshot.label,
          snapshot.kind,
          snapshot.objectCount,
          snapshot.createdBy,
        ],
      );
      return Number(result.rows[0].id);
    } catch (error) {
      return this.boardGoneOr(error, snapshot.boardId);
    }
  }

  /**
   * A foreign-key violation can also come from `board_snapshots.created_by` (a missing user), so the board
   * counts as gone only when its row really is missing. Anything else is rethrown unchanged.
   */
  private async boardGoneOr(error: unknown, boardId: string): Promise<never> {
    if ((error as { code?: unknown } | null)?.code === FOREIGN_KEY_VIOLATION) {
      const exists = await this.pool
        .query("SELECT 1 FROM boards WHERE id = $1", [boardId])
        .then((result) => result.rows.length > 0)
        .catch(() => true);
      if (!exists) throw new BoardGoneError(boardId);
    }
    throw error;
  }

  async deleteUpdatesUpTo(boardId: string, updateId: number): Promise<void> {
    await this.pool.query("DELETE FROM board_updates WHERE board_id = $1 AND id <= $2", [boardId, updateId]);
  }

  async listSnapshots(boardId: string): Promise<SnapshotInfo[]> {
    const result = await this.pool.query(
      `SELECT id, board_id, upto_update_id, label, kind, object_count, created_by, created_at
         FROM board_snapshots WHERE board_id = $1 ORDER BY id DESC`,
      [boardId],
    );
    return result.rows.map(toSnapshotInfo);
  }

  async getSnapshot(boardId: string, snapshotId: number): Promise<Snapshot | null> {
    const result = await this.pool.query(
      `SELECT id, board_id, data, upto_update_id, label, kind, object_count, created_by, created_at
         FROM board_snapshots WHERE board_id = $1 AND id = $2`,
      [boardId, snapshotId],
    );
    return result.rows[0] ? toSnapshot(result.rows[0]) : null;
  }

  async pruneAutoSnapshots(boardId: string, keep: number): Promise<void> {
    await this.pool.query(
      `DELETE FROM board_snapshots
        WHERE board_id = $1 AND kind = 'auto'
          AND id NOT IN (SELECT id FROM board_snapshots WHERE board_id = $1 AND kind = 'auto' ORDER BY id DESC LIMIT $2)`,
      [boardId, keep],
    );
  }

  async countUpdatesSinceSnapshot(boardId: string): Promise<number> {
    const result = await this.pool.query(
      `SELECT count(*) AS count FROM board_updates
        WHERE board_id = $1
          AND id > COALESCE((SELECT max(upto_update_id) FROM board_snapshots WHERE board_id = $1), 0)`,
      [boardId],
    );
    return Number(result.rows[0].count);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

/** Returns null when the database is reachable and migrated, otherwise what is missing. */
async function checkReady(pool: pg.Pool): Promise<string | null> {
  try {
    const result = await pool.query(
      "SELECT to_regclass('board_updates') IS NOT NULL AS updates, to_regclass('board_snapshots') IS NOT NULL AS snapshots",
    );
    const { updates, snapshots } = result.rows[0];
    return updates && snapshots ? null : "tables board_updates/board_snapshots not found (run the API migrations)";
  } catch (error) {
    return describeError(error);
  }
}

/** A refused connection to "localhost" is an AggregateError (IPv6 and IPv4 attempts) with an empty message. */
function describeError(error: unknown): string {
  if (error instanceof AggregateError) return error.errors.map(describeError).join("; ");
  if (error instanceof Error) return error.message || error.name;
  return String(error);
}

// bigint columns arrive as strings from pg; ids stay far below 2^53, so Number is safe.
function toSnapshotInfo(row: Record<string, unknown>): SnapshotInfo {
  return {
    id: Number(row.id),
    boardId: String(row.board_id),
    uptoUpdateId: Number(row.upto_update_id),
    label: (row.label as string | null) ?? null,
    kind: row.kind as SnapshotKind,
    objectCount: Number(row.object_count ?? 0),
    createdBy: (row.created_by as string | null) ?? null,
    createdAt: row.created_at as Date,
  };
}

function toSnapshot(row: Record<string, unknown>): Snapshot {
  return { ...toSnapshotInfo(row), data: row.data as Uint8Array };
}

function toBuffer(data: Uint8Array): Buffer {
  return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
}
