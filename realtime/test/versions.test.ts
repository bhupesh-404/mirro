import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createObject, deleteObject, listObjects, objectsMap, patchObject } from "../src/board-ops.js";
import { NotFoundError } from "../src/errors.js";
import { MemoryBoardStore } from "../src/memory-store.js";
import { BoardPersistence } from "../src/persistence.js";
import { createVersion, restoreState, restoreVersion } from "../src/versions.js";
import { newBoardId, recordOrigins } from "./helpers.js";

const USER = "11111111-1111-4111-8111-111111111111";

/** Builds a board, takes its state as the "old version", then changes it in every way. */
function boardWithHistory() {
  const doc = new Y.Doc();
  const kept = createObject(doc, { type: "sticky", text: "original", x: 1 }, USER, "rest:u");
  const removed = createObject(doc, { type: "rect", tag: "old" }, USER, "rest:u");
  const oldState = Y.encodeStateAsUpdate(doc);
  const oldObjects = listObjects(doc);

  patchObject(doc, kept, { text: "edited", x: 99, extra: true }, "rest:u");
  deleteObject(doc, removed, "rest:u");
  createObject(doc, { type: "ellipse" }, USER, "rest:u");
  return { doc, oldState, oldObjects, newObjects: listObjects(doc) };
}

describe("restoreState", () => {
  it("brings back the old objects in a single transaction", () => {
    const { doc, oldState, oldObjects } = boardWithHistory();
    const origins = recordOrigins(doc);

    restoreState(doc, oldState, USER);

    expect(listObjects(doc)).toEqual(oldObjects);
    expect(origins).toEqual([`restore:${USER}`]);
  });

  it("can be undone with an undo manager that tracks the restore origin", () => {
    const { doc, oldState, newObjects } = boardWithHistory();
    const undoManager = new Y.UndoManager(objectsMap(doc), {
      trackedOrigins: new Set([`restore:${USER}`]),
      captureTimeout: 0,
    });

    restoreState(doc, oldState, USER);
    undoManager.undo();

    expect(listObjects(doc)).toEqual(newObjects);
  });

  it("writes nothing when the board already matches the version", () => {
    const doc = new Y.Doc();
    createObject(doc, { type: "sticky", text: "same" }, USER, "rest:u");
    const origins = recordOrigins(doc);
    restoreState(doc, Y.encodeStateAsUpdate(doc), USER);
    expect(origins).toEqual([]);
  });
});

describe("versions with storage", () => {
  it("saves a manual version and restores it after a backup snapshot", async () => {
    const store = new MemoryBoardStore();
    const persistence = new BoardPersistence(store);
    const boardId = newBoardId();
    const doc = new Y.Doc();
    await persistence.load(boardId, doc);
    createObject(doc, { type: "sticky", text: "v1" }, USER, "rest:u");
    const v1Objects = listObjects(doc);

    const versionId = await createVersion(persistence, boardId, USER, "First draft");
    createObject(doc, { type: "rect" }, USER, "rest:u");
    await restoreVersion(persistence, boardId, doc, versionId, USER);

    expect(listObjects(doc)).toEqual(v1Objects);
    const versions = await store.listSnapshots(boardId);
    expect(versions.map((v) => [v.kind, v.label, v.objectCount, v.createdBy])).toEqual([
      ["restore", 'Before restoring "First draft"', 2, USER],
      ["manual", "First draft", 1, USER],
    ]);
    await expect(restoreVersion(persistence, boardId, doc, 999, USER)).rejects.toThrow(NotFoundError);
  });
});
