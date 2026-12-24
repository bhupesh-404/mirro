import { describe, expect, it } from "vitest";
import { BoardGoneError } from "../src/errors.js";
import { PgBoardStore, type Queryable } from "../src/pg-store.js";

const BOARD = "66666666-6666-4666-8666-666666666666";

/** A pool whose INSERTs fail with `insertError`, and that answers the "does the board exist" query. */
function storeWith(insertError: Error, boardExists: boolean) {
  const queries: string[] = [];
  const pool = {
    query: async (sql: string) => {
      queries.push(/INSERT INTO \w+|SELECT 1 FROM/.exec(sql)?.[0] ?? sql);
      if (sql.includes("INSERT INTO")) throw insertError;
      if (sql.startsWith("SELECT 1 FROM boards")) return { rows: boardExists ? [{ "?column?": 1 }] : [] };
      throw new Error(`unexpected query ${sql}`);
    },
    end: async () => {},
  };
  return { store: PgBoardStore.fromPool(pool as unknown as Queryable), queries };
}

const foreignKeyViolation = () =>
  Object.assign(new Error('insert or update on table "board_updates" violates foreign key constraint'), { code: "23503" });

const snapshot = {
  boardId: BOARD,
  data: new Uint8Array([1]),
  uptoUpdateId: 1,
  label: null,
  kind: "manual" as const,
  objectCount: 0,
  createdBy: "77777777-7777-4777-8777-777777777777",
};

describe("PgBoardStore on a deleted board", () => {
  it("turns a foreign-key violation into BoardGoneError when the board row is gone", async () => {
    const { store, queries } = storeWith(foreignKeyViolation(), false);
    await expect(store.appendUpdate(BOARD, new Uint8Array([1]))).rejects.toBeInstanceOf(BoardGoneError);
    await expect(store.writeSnapshot(snapshot)).rejects.toBeInstanceOf(BoardGoneError);
    expect(queries).toEqual([
      "INSERT INTO board_updates",
      "SELECT 1 FROM",
      "INSERT INTO board_snapshots",
      "SELECT 1 FROM",
    ]);
  });

  it("keeps the original error when the board still exists (e.g. created_by names a missing user)", async () => {
    const violation = foreignKeyViolation();
    const { store } = storeWith(violation, true);
    await expect(store.writeSnapshot(snapshot)).rejects.toBe(violation);
  });

  it("does not look up the board for other errors", async () => {
    const outage = Object.assign(new Error("terminating connection due to administrator command"), { code: "57P01" });
    const { store, queries } = storeWith(outage, false);
    await expect(store.appendUpdate(BOARD, new Uint8Array([1]))).rejects.toBe(outage);
    expect(queries).toEqual(["INSERT INTO board_updates"]);
  });
});
