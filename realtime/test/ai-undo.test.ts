import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { applyAiOperations, undoAi } from "../src/ai-undo.js";
import { createObject, getObject, listObjects, objectsMap } from "../src/board-ops.js";
import { BadRequestError, UndoUnavailableError } from "../src/errors.js";
import { recordOrigins } from "./helpers.js";

const HUMAN = "human-browser";

/** A board with two human notes, as the AI found it. */
function boardWithNotes() {
  const doc = new Y.Doc();
  const noteA = createObject(doc, { type: "sticky", x: 10, text: "A" }, "u1", "rest:u1");
  const noteB = createObject(doc, { type: "sticky", x: 20, text: "B" }, "u1", "rest:u1");
  return { doc, noteA, noteB };
}

/** A typical cluster result: a frame, a label inside it, both notes moved into it. */
const clusterOperations = (noteA: string, noteB: string) => [
  { op: "create", object: { id: "frame-1", type: "frame", x: 0, y: 0, w: 600, h: 400, text: "Theme" } },
  { op: "create", object: { type: "text", x: 10, y: 10, text: "Label", frameId: "frame-1" } },
  { op: "update", id: noteA, patch: { x: 40, frameId: "frame-1" } },
  { op: "update", id: noteB, patch: { x: 60, frameId: "frame-1" } },
];

function humanEdit(doc: Y.Doc, id: string, fields: Record<string, unknown>) {
  doc.transact(() => {
    for (const [key, value] of Object.entries(fields)) objectsMap(doc).get(id)!.set(key, value);
  }, HUMAN);
}

describe("applyAiOperations", () => {
  it("applies all operations in one transaction and reports what changed", () => {
    const { doc, noteA, noteB } = boardWithNotes();
    const origins = recordOrigins(doc);

    const result = applyAiOperations(doc, "job-1", clusterOperations(noteA, noteB));

    expect(origins).toEqual(["ai:job-1"]);
    expect(result.created).toHaveLength(2);
    expect(result.created[0]).toBe("frame-1");
    expect(result.updated).toEqual([noteA, noteB]);
    expect(result.deleted).toEqual([]);
    expect(getObject(doc, result.created[1]!)).toMatchObject({ type: "text", frameId: "frame-1", createdBy: "ai" });
    expect(result.undoData).toEqual({
      created: result.created,
      updated: {
        [noteA]: { x: { before: 10, after: 40 }, frameId: { before: null, after: "frame-1" } },
        [noteB]: { x: { before: 20, after: 60 }, frameId: { before: null, after: "frame-1" } },
      },
      deleted: {},
    });
  });

  it("records deleted objects, including attached connectors, as they were before the job", () => {
    const { doc, noteA, noteB } = boardWithNotes();
    const link = createObject(doc, { type: "connector", from: noteA, to: noteB }, "u1", "rest:u1");
    const original = getObject(doc, noteA)!;

    const result = applyAiOperations(doc, "job-2", [
      { op: "update", id: noteA, patch: { text: "changed first" } },
      { op: "delete", id: noteA },
    ]);

    expect(result.deleted.sort()).toEqual([noteA, link].sort());
    expect(result.updated).toEqual([]);
    expect(result.undoData.deleted[noteA]).toMatchObject({ ...original, updatedAt: expect.any(Number) });
    expect(result.undoData.deleted[noteA]!.text).toBe("A");
  });

  it("does not report changes to objects it created itself", () => {
    const doc = new Y.Doc();
    const result = applyAiOperations(doc, "job-3", [
      { op: "create", object: { id: "n1", type: "sticky" } },
      { op: "update", id: "n1", patch: { x: 5 } },
      { op: "create", object: { id: "n2", type: "sticky" } },
      { op: "delete", id: "n2" },
    ]);
    expect(result).toMatchObject({ created: ["n1"], updated: [], deleted: [] });
    expect(result.undoData).toEqual({ created: ["n1"], updated: {}, deleted: {} });
  });

  it("rejects an invalid list without changing anything", () => {
    const { doc, noteA } = boardWithNotes();
    const before = listObjects(doc);
    const invalid = [
      { op: "update", id: noteA, patch: { x: 1 } },
      { op: "create", object: { type: "hexagon" } },
    ];
    expect(() => applyAiOperations(doc, "job-4", invalid)).toThrow(BadRequestError);
    expect(() => applyAiOperations(doc, "job-4", [{ op: "move" }])).toThrow(BadRequestError);
    expect(() => applyAiOperations(doc, "job-4", "nope")).toThrow(BadRequestError);
    expect(listObjects(doc)).toEqual(before);
  });

  it("skips entries of objects that are not maps instead of failing half way", () => {
    const { doc, noteA } = boardWithNotes();
    objectsMap(doc).set("junk", 7 as never);
    const result = applyAiOperations(doc, "job-6", [
      { op: "update", id: "junk", patch: { x: 1 } },
      { op: "delete", id: "junk" },
      { op: "create", object: { type: "sticky", text: "new" } },
      { op: "update", id: noteA, patch: { x: 77 } },
    ]);
    expect(result).toMatchObject({ updated: [noteA], deleted: [] });
    expect(result.created).toHaveLength(1);
    expect(getObject(doc, noteA)!.x).toBe(77);
  });

  it("skips updates and deletes of objects that no longer exist", () => {
    const { doc, noteA } = boardWithNotes();
    const result = applyAiOperations(doc, "job-5", [
      { op: "update", id: "gone", patch: { x: 1 } },
      { op: "delete", id: "gone-too" },
      { op: "update", id: noteA, patch: { x: 99 } },
    ]);
    expect(result).toMatchObject({ created: [], updated: [noteA], deleted: [] });
  });
});

describe("undoAi with the undo manager", () => {
  it("reverts the AI's changes but keeps later human edits", () => {
    const { doc, noteA, noteB } = boardWithNotes();
    const result = applyAiOperations(doc, "job-1", clusterOperations(noteA, noteB));

    // After the AI ran, a person moves note B again and recolours note A (a field the AI did not touch).
    humanEdit(doc, noteB, { x: 500 });
    humanEdit(doc, noteA, { fill: "#FF0000" });
    const origins = recordOrigins(doc);

    expect(undoAi(doc, "job-1", result.undoData)).toBe("manager");

    expect(origins).toHaveLength(1);
    expect(listObjects(doc).map((o) => o.id).sort()).toEqual([noteA, noteB].sort());
    expect(getObject(doc, noteA)).toMatchObject({ x: 10, frameId: null, fill: "#FF0000" });
    expect(getObject(doc, noteB)).toMatchObject({ x: 500, frameId: null });
  });

  it("treats a second undo of the same job as done, even if people changed things in between", () => {
    const { doc, noteA, noteB } = boardWithNotes();
    const doomed = createObject(doc, { type: "rect" }, "u1", "rest:u1");
    const result = applyAiOperations(doc, "job-1", [{ op: "delete", id: doomed }]);

    expect(undoAi(doc, "job-1", result.undoData)).toBe("manager");
    expect(getObject(doc, doomed)).not.toBeNull();
    // Someone deletes the restored object; a repeated undo must not bring it back.
    doc.transact(() => objectsMap(doc).delete(doomed), HUMAN);
    const origins = recordOrigins(doc);

    expect(undoAi(doc, "job-1", result.undoData)).toBe("already-undone");
    expect(origins).toEqual([]);
    expect(getObject(doc, doomed)).toBeNull();
    expect(listObjects(doc).map((o) => o.id).sort()).toEqual([noteA, noteB].sort());
  });

  it("only undoes its own job, not another AI job", () => {
    const { doc, noteA, noteB } = boardWithNotes();
    const first = applyAiOperations(doc, "job-1", [{ op: "update", id: noteA, patch: { x: 41 } }]);
    applyAiOperations(doc, "job-2", [{ op: "update", id: noteB, patch: { x: 42 } }]);

    undoAi(doc, "job-1", first.undoData);

    expect(getObject(doc, noteA)!.x).toBe(10);
    expect(getObject(doc, noteB)!.x).toBe(42);
  });
});

describe("undoAi with undoData (after a restart)", () => {
  it("reverts only fields still equal to the AI's value and restores deleted objects", () => {
    const { doc, noteA, noteB } = boardWithNotes();
    const doomed = createObject(doc, { type: "rect", text: "old" }, "u1", "rest:u1");
    const link = createObject(doc, { type: "connector", from: doomed, to: noteA }, "u1", "rest:u1");
    const doomedBefore = getObject(doc, doomed);
    const linkBefore = getObject(doc, link);
    const result = applyAiOperations(doc, "job-1", [
      ...clusterOperations(noteA, noteB),
      { op: "delete", id: doomed },
    ]);

    // Simulate an engine restart: the document comes back from storage, without undo managers.
    const reloaded = new Y.Doc();
    Y.applyUpdate(reloaded, Y.encodeStateAsUpdate(doc));
    humanEdit(reloaded, noteB, { x: 500 });
    const origins = recordOrigins(reloaded);

    expect(undoAi(reloaded, "job-1", JSON.parse(JSON.stringify(result.undoData)))).toBe("undoData");

    expect(origins).toEqual(["ai-undo:job-1"]);
    expect(getObject(reloaded, "frame-1")).toBeNull();
    expect(getObject(reloaded, result.created[1]!)).toBeNull();
    expect(getObject(reloaded, noteA)).toMatchObject({ x: 10, frameId: null });
    expect(getObject(reloaded, noteB)).toMatchObject({ x: 500, frameId: null });
    expect(getObject(reloaded, doomed)).toEqual(doomedBefore);
    expect(getObject(reloaded, link)).toEqual(linkBefore);
  });

  it("rejects malformed undoData", () => {
    const doc = new Y.Doc();
    expect(() => undoAi(doc, "unknown-job", { created: "x" })).toThrow(BadRequestError);
  });

  it("refuses with 409 undo_unavailable when there is neither an undo manager nor undoData", () => {
    const doc = new Y.Doc();
    for (const missing of [undefined, null, {}, { created: [], updated: {}, deleted: {} }]) {
      expect(() => undoAi(doc, "lost-job", missing)).toThrow(UndoUnavailableError);
    }
    try {
      undoAi(doc, "lost-job", null);
    } catch (error) {
      expect(error).toMatchObject({ status: 409, code: "undo_unavailable" });
    }
  });

  it("still undoes with the manager when the caller has no undoData (the apply reply was lost)", () => {
    const { doc, noteA } = boardWithNotes();
    applyAiOperations(doc, "job-lost-reply", [{ op: "update", id: noteA, patch: { x: 99 } }]);
    expect(undoAi(doc, "job-lost-reply", null)).toBe("manager");
    expect(getObject(doc, noteA)!.x).toBe(10);
  });

  it("repeats a replayed undo as a no-op too", () => {
    const { doc, noteA, noteB } = boardWithNotes();
    const result = applyAiOperations(doc, "job-1", clusterOperations(noteA, noteB));
    const reloaded = new Y.Doc();
    Y.applyUpdate(reloaded, Y.encodeStateAsUpdate(doc));
    expect(undoAi(reloaded, "job-1", result.undoData)).toBe("undoData");
    expect(undoAi(reloaded, "job-1", result.undoData)).toBe("already-undone");
  });
});
