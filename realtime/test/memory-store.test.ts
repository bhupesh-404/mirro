import { describe, expect, it } from "vitest";
import { BoardGoneError } from "../src/errors.js";
import { MemoryBoardStore } from "../src/memory-store.js";
import type { NewSnapshot } from "../src/store.js";

const BOARD = "55555555-5555-4555-8555-555555555555";

function snapshot(uptoUpdateId: number, kind: NewSnapshot["kind"] = "auto"): NewSnapshot {
  return { boardId: BOARD, data: new Uint8Array([uptoUpdateId]), uptoUpdateId, label: null, kind, objectCount: 0, createdBy: null };
}

describe("MemoryBoardStore", () => {
  it("simulates deleting a board: its rows go, and later writes fail like the foreign key makes them", async () => {
    const store = new MemoryBoardStore();
    await store.appendUpdate(BOARD, new Uint8Array([1]));
    await store.writeSnapshot(snapshot(1));

    store.deleteBoard(BOARD);

    expect(await store.loadBoard(BOARD)).toEqual({ snapshot: null, updates: [], lastUpdateId: 0 });
    await expect(store.appendUpdate(BOARD, new Uint8Array([2]))).rejects.toBeInstanceOf(BoardGoneError);
    await expect(store.writeSnapshot(snapshot(1))).rejects.toBeInstanceOf(BoardGoneError);
  });

  it("loads the snapshot covering the most updates, plus the rows after it", async () => {
    const store = new MemoryBoardStore();
    for (let i = 0; i < 5; i++) await store.appendUpdate(BOARD, new Uint8Array([i]));
    await store.writeSnapshot(snapshot(4));
    // Written later but covering fewer rows, as when two engines compact at the same moment.
    await store.writeSnapshot(snapshot(2));

    const loaded = await store.loadBoard(BOARD);

    expect(loaded.snapshot?.uptoUpdateId).toBe(4);
    expect(loaded.updates.map((u) => u.id)).toEqual([5]);
    expect(loaded.lastUpdateId).toBe(5);
    expect(await store.countUpdatesSinceSnapshot(BOARD)).toBe(1);
  });

  it("prunes only auto snapshots beyond the newest ones", async () => {
    const store = new MemoryBoardStore();
    await store.writeSnapshot(snapshot(0, "manual"));
    for (let i = 1; i <= 4; i++) await store.writeSnapshot(snapshot(i));
    await store.writeSnapshot(snapshot(5, "restore"));

    await store.pruneAutoSnapshots(BOARD, 2);

    const kept = await store.listSnapshots(BOARD);
    expect(kept.map((s) => [s.kind, s.uptoUpdateId])).toEqual([
      ["restore", 5],
      ["auto", 4],
      ["auto", 3],
      ["manual", 0],
    ]);
  });
});
