import { Hocuspocus } from "@hocuspocus/server";
import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createObject, listObjects, patchObject } from "../src/board-ops.js";
import { BoardGoneError } from "../src/errors.js";
import { MemoryBoardStore } from "../src/memory-store.js";
import { BoardPersistence, type PersistenceOptions, retryUnsavedBoards } from "../src/persistence.js";
import { FlakyBoardStore, newBoardId, sleep, waitFor } from "./helpers.js";

const USER = "22222222-2222-4222-8222-222222222222";

async function loadedBoard(options: Partial<PersistenceOptions> = {}) {
  const store = new MemoryBoardStore();
  const persistence = new BoardPersistence(store, options);
  const boardId = newBoardId();
  const doc = new Y.Doc();
  await persistence.load(boardId, doc);
  return { store, persistence, boardId, doc };
}

/** Loads the board from the store into a fresh document, the way the engine does after a restart. */
async function reload(store: MemoryBoardStore, boardId: string): Promise<Y.Doc> {
  const doc = new Y.Doc();
  await new BoardPersistence(store).load(boardId, doc);
  return doc;
}

describe("BoardPersistence", () => {
  it("merges many updates into one row per flush, and reload reproduces the document", async () => {
    const { store, persistence, boardId, doc } = await loadedBoard();
    const id = createObject(doc, { type: "sticky", text: "" }, USER, "rest:u");
    for (let i = 0; i < 100; i++) patchObject(doc, id, { x: i, text: `draft ${i}` }, "rest:u");

    await persistence.flush(boardId);
    await persistence.flush(boardId);

    expect(store.updateCount(boardId)).toBe(1);
    expect(listObjects(await reload(store, boardId))).toEqual(listObjects(doc));
  });

  it("does not store updates that arrived from another instance through Redis", async () => {
    const { store, persistence, boardId, doc } = await loadedBoard();
    const remote = new Y.Doc();
    createObject(remote, { type: "rect" }, USER, "rest:u");

    Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote), { source: "redis" });
    await persistence.flush(boardId);

    expect(store.updateCount(boardId)).toBe(0);
  });

  it("compacts after too many rows: one snapshot, old rows deleted, reload unchanged", async () => {
    const { store, persistence, boardId, doc } = await loadedBoard({ compactAfterRows: 3 });
    const id = createObject(doc, { type: "sticky" }, USER, "rest:u");
    for (let i = 1; i <= 4; i++) {
      patchObject(doc, id, { x: i }, "rest:u");
      await persistence.flush(boardId);
    }

    const snapshots = await store.listSnapshots(boardId);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({ kind: "auto", objectCount: 1, uptoUpdateId: 4 });
    expect(store.updateCount(boardId)).toBe(0);

    patchObject(doc, id, { text: "after compaction" }, "rest:u");
    await persistence.flush(boardId);
    expect(store.updateCount(boardId)).toBe(1);
    expect(listObjects(await reload(store, boardId))).toEqual(listObjects(doc));
  });

  it("compacts when the newest snapshot is older than the time limit and keeps only the newest auto snapshots", async () => {
    const { store, persistence, boardId, doc } = await loadedBoard({ compactAfterMs: 0, keepAutoSnapshots: 2 });
    await persistence.writeSnapshot(boardId, { kind: "manual", label: "keep me", createdBy: USER });
    for (let i = 0; i < 4; i++) {
      createObject(doc, { type: "rect" }, USER, "rest:u");
      await persistence.flush(boardId);
    }

    const kinds = (await store.listSnapshots(boardId)).map((s) => s.kind);
    expect(kinds).toEqual(["auto", "auto", "manual"]);
    expect(listObjects(await reload(store, boardId))).toEqual(listObjects(doc));
  });

  it("compact() always writes a snapshot and returns its id", async () => {
    const { store, persistence, boardId, doc } = await loadedBoard();
    createObject(doc, { type: "frame" }, USER, "rest:u");

    const snapshotId = await persistence.compact(boardId);

    expect((await store.getSnapshot(boardId, snapshotId))?.objectCount).toBe(1);
    expect(store.updateCount(boardId)).toBe(0);
    expect(listObjects(await reload(store, boardId))).toEqual(listObjects(doc));
  });
});

describe("a board deleted while loaded", () => {
  it("drops its unsaved changes, stops saving it, and reports it once", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { store, persistence, boardId, doc } = await loadedBoard();
    const reported: string[] = [];
    persistence.onBoardGone = (id) => reported.push(id);
    createObject(doc, { type: "sticky", text: "saved before" }, USER, "rest:u");
    await persistence.flush(boardId);

    store.deleteBoard(boardId);
    createObject(doc, { type: "rect", text: "lost with the board" }, USER, "rest:u");
    await expect(persistence.flush(boardId)).resolves.toBeUndefined();

    expect(persistence.isGone(boardId)).toBe(true);
    expect(persistence.hasUnsavedChanges(boardId)).toBe(false);
    createObject(doc, { type: "rect" }, USER, "rest:u");
    expect(persistence.hasPendingUpdates(boardId)).toBe(false);
    await expect(persistence.savePending(boardId)).rejects.toBeInstanceOf(BoardGoneError);
    await expect(persistence.writeSnapshot(boardId, { kind: "manual", label: null, createdBy: USER })).rejects.toMatchObject({
      status: 404,
    });
    await expect(persistence.saveBeforeUnload(boardId)).resolves.toBeUndefined();
    await waitFor(() => reported.length > 0, 1_000, "the deletion to be reported");
    await sleep(20);
    expect(reported).toEqual([boardId]);
    vi.restoreAllMocks();
  });
});

describe("savePending", () => {
  it("lets concurrent callers share one queued save, and costs nothing when there is nothing to write", async () => {
    const store = new FlakyBoardStore();
    const persistence = new BoardPersistence(store);
    const boardId = newBoardId();
    const doc = new Y.Doc();
    await persistence.load(boardId, doc);

    // A save is running (a slow database write); ten writes arrive meanwhile, each waiting for its save.
    store.appendDelayMs = 50;
    createObject(doc, { type: "rect" }, USER, "rest:u");
    const first = persistence.savePending(boardId);
    await sleep(10);
    const saves = Array.from({ length: 10 }, (_, i) => {
      createObject(doc, { type: "sticky", text: `n${i}` }, USER, "rest:u");
      return persistence.savePending(boardId);
    });
    await Promise.all([first, ...saves]);

    expect(store.appendCalls).toBe(2);
    expect(listObjects(await reload(store, boardId))).toEqual(listObjects(doc));

    await persistence.savePending(boardId);
    expect(store.appendCalls).toBe(2);
  });
});

describe("persistence inside Hocuspocus", () => {
  it("saves direct-connection transactions about once a second, exactly once, and on unload", async () => {
    const store = new MemoryBoardStore();
    const persistence = new BoardPersistence(store);
    const hocuspocus = new Hocuspocus({
      quiet: true,
      debounce: 1_000,
      maxDebounce: 1_000,
      extensions: [persistence.extension()],
    });
    const boardId = newBoardId();
    const connection = await hocuspocus.openDirectConnection(boardId);
    const doc = connection.document!;

    for (let i = 0; i < 20; i++) createObject(doc, { type: "sticky", text: `note ${i}` }, USER, "rest:u");
    await waitFor(() => store.updateCount(boardId) > 0, 3_000, "the first batch");
    await sleep(100);
    expect(store.updateCount(boardId)).toBe(1);

    createObject(doc, { type: "rect" }, USER, "rest:u");
    const expected = listObjects(doc);
    await connection.disconnect();

    expect(hocuspocus.getDocumentsCount()).toBe(0);
    expect(store.updateCount(boardId)).toBe(2);
    expect(listObjects(await reload(store, boardId))).toEqual(expected);
  });

  it("never unloads a board whose save failed, and saves it once the database is back", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const store = new FlakyBoardStore();
    const persistence = new BoardPersistence(store);
    const hocuspocus = new Hocuspocus({ quiet: true, debounce: 1_000, maxDebounce: 1_000, extensions: [persistence.extension()] });
    const boardId = newBoardId();
    const connection = await hocuspocus.openDirectConnection(boardId);
    createObject(connection.document!, { type: "sticky", text: "written while the database is down" }, USER, "rest:u");
    const expected = listObjects(connection.document!);

    store.failing = true;
    await connection.disconnect();
    await sleep(50);
    expect(hocuspocus.getDocumentsCount()).toBe(1);
    expect(persistence.hasUnsavedChanges(boardId)).toBe(true);

    retryUnsavedBoards(hocuspocus, persistence); // still down: nothing lost, still loaded
    await sleep(50);
    expect(hocuspocus.getDocumentsCount()).toBe(1);

    store.failing = false;
    retryUnsavedBoards(hocuspocus, persistence);
    await waitFor(() => hocuspocus.getDocumentsCount() === 0, 3_000, "the board to be saved and unloaded");
    expect(listObjects(await reload(store, boardId))).toEqual(expected);
    vi.restoreAllMocks();
  });

  it("unloads a board deleted while loaded instead of retrying its save forever", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = new MemoryBoardStore();
    const persistence = new BoardPersistence(store);
    const hocuspocus = new Hocuspocus({ quiet: true, debounce: 1_000, maxDebounce: 1_000, extensions: [persistence.extension()] });

    // Unsaved local edits when the board disappears.
    const edited = newBoardId();
    const first = await hocuspocus.openDirectConnection(edited);
    createObject(first.document!, { type: "sticky" }, USER, "rest:u");
    store.deleteBoard(edited);
    await first.disconnect();

    // Only edits from the other engine copy (their unload would write a snapshot).
    const remoteOnly = newBoardId();
    const second = await hocuspocus.openDirectConnection(remoteOnly);
    const otherCopy = new Y.Doc();
    createObject(otherCopy, { type: "rect" }, USER, "rest:u");
    Y.applyUpdate(second.document!, Y.encodeStateAsUpdate(otherCopy), { source: "redis" });
    store.deleteBoard(remoteOnly);
    await second.disconnect();

    expect(hocuspocus.getDocumentsCount()).toBe(0);
    expect(hocuspocus.failedStores.size).toBe(0);
    vi.restoreAllMocks();
  });

  it("writes a snapshot on unload when the board took in edits from another engine copy", async () => {
    const store = new MemoryBoardStore();
    const persistence = new BoardPersistence(store);
    const hocuspocus = new Hocuspocus({ quiet: true, debounce: 1_000, maxDebounce: 1_000, extensions: [persistence.extension()] });
    const boardId = newBoardId();
    const connection = await hocuspocus.openDirectConnection(boardId);

    // An edit made on the other copy, which crashes before saving it; it reached us through Redis.
    const otherCopy = new Y.Doc();
    createObject(otherCopy, { type: "frame", text: "only in memory" }, USER, "rest:u");
    Y.applyUpdate(connection.document!, Y.encodeStateAsUpdate(otherCopy), { source: "redis" });
    expect(store.updateCount(boardId)).toBe(0);

    await connection.disconnect();

    expect(hocuspocus.getDocumentsCount()).toBe(0);
    expect((await store.listSnapshots(boardId)).map((s) => s.kind)).toEqual(["auto"]);
    expect(listObjects(await reload(store, boardId)).map((o) => o.text)).toEqual(["only in memory"]);
  });
});
