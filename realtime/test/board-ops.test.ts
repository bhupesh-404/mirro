import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createObject, deleteObject, getObject, listObjects, objectsMap, patchObject } from "../src/board-ops.js";
import { BadRequestError, ConflictError, NotFoundError } from "../src/errors.js";
import { recordOrigins } from "./helpers.js";

const USER = "8b3e1c2a-0000-4000-8000-000000000001";
const ORIGIN = `rest:${USER}`;

describe("createObject", () => {
  it("fills in the defaults of the type", () => {
    const doc = new Y.Doc();
    const id = createObject(doc, { type: "sticky" }, USER, ORIGIN);

    expect(id).toMatch(/^[A-Za-z0-9_-]{21}$/);
    const object = getObject(doc, id)!;
    expect(object).toMatchObject({
      id,
      type: "sticky",
      x: 0,
      y: 0,
      w: 200,
      h: 200,
      text: "",
      fill: "#FFE58F",
      stroke: "#E0C35C",
      fontSize: 18,
      z: 1,
      frameId: null,
      from: null,
      to: null,
      createdBy: USER,
    });
    expect(object.createdAt).toBe(object.updatedAt);
    expect(typeof object.createdAt).toBe("number");
    expect(objectsMap(doc).get(id)!.get("text")).toBeInstanceOf(Y.Text);
  });

  it.each([
    ["rect", 160, 100, "#FFFFFF", "#1F2937", 16],
    ["ellipse", 160, 100, "#FFFFFF", "#1F2937", 16],
    ["text", 240, 40, "transparent", "transparent", 18],
    ["connector", 120, 0, "transparent", "#1F2937", 16],
    ["frame", 640, 420, "#F8FAFC", "#94A3B8", 20],
  ])("uses the %s defaults", (type, w, h, fill, stroke, fontSize) => {
    const doc = new Y.Doc();
    const id = createObject(doc, { type }, USER, ORIGIN);
    expect(getObject(doc, id)).toMatchObject({ type, w, h, fill, stroke, fontSize });
  });

  it("keeps given fields and puts each new object on top", () => {
    const doc = new Y.Doc();
    createObject(doc, { type: "rect", z: 10 }, USER, ORIGIN);
    const id = createObject(doc, { type: "sticky", x: 100, y: 80, w: 50, text: "Idea" }, USER, ORIGIN);
    expect(getObject(doc, id)).toMatchObject({ x: 100, y: 80, w: 50, h: 200, text: "Idea", z: 11 });
  });

  it("keeps extra fields as plain values and lists them after the core fields", () => {
    const doc = new Y.Doc();
    const id = createObject(doc, { type: "rect", zeta: 1, alpha: "a", locked: true, note: null }, USER, ORIGIN);
    const object = getObject(doc, id)!;
    expect(object).toMatchObject({ zeta: 1, alpha: "a", locked: true, note: null });
    expect(Object.keys(object).slice(-4)).toEqual(["alpha", "locked", "note", "zeta"]);
  });

  it("ignores engine-owned fields and accepts a caller id", () => {
    const doc = new Y.Doc();
    const id = createObject(doc, { type: "rect", id: "my-id_1", createdBy: "someone", createdAt: 1 }, USER, ORIGIN);
    expect(id).toBe("my-id_1");
    expect(getObject(doc, id)).toMatchObject({ createdBy: USER });
    expect(getObject(doc, id)!.createdAt).not.toBe(1);
    expect(() => createObject(doc, { type: "rect", id: "my-id_1" }, USER, ORIGIN)).toThrow(ConflictError);
  });

  it.each([
    [{}, /"type" is required/],
    [{ type: "triangle" }, /"type" must be one of/],
    [{ type: "rect", x: "10" }, /"x" must be a number/],
    [{ type: "rect", text: 5 }, /"text" must be a string/],
    [{ type: "rect", frameId: 3 }, /"frameId" must be a string or null/],
    [{ type: "rect", fill: null }, /"fill" must be a string/],
    [{ type: "rect", "bad-name": 1 }, /Unknown field "bad-name"/],
    [{ type: "rect", meta: { nested: true } }, /"meta" must be a string, number, boolean or null/],
    [{ type: "rect", id: "has space" }, /"id" must be/],
    ["not an object", /must be a JSON object/],
    [{ type: "rect", x: Number.NaN }, /"x" must be a number/],
    [{ type: "rect", y: Number.POSITIVE_INFINITY }, /"y" must be a number/],
    [{ type: "rect", x: 1e7 + 1 }, /"x" must be a number from -10000000 to 10000000/],
    [{ type: "rect", h: -2e7 }, /"h" must be a number from/],
    [{ type: "rect", z: 1e13 }, /"z" must be a number from -1000000000000 to 1000000000000/],
    [{ type: "rect", fontSize: 0 }, /"fontSize" must be a number from 1 to 1000/],
    [{ type: "rect", fontSize: 1001 }, /"fontSize" must be a number from 1 to 1000/],
    [{ type: "rect", text: "x".repeat(20_001) }, /"text" must be at most 20000 characters/],
    [{ type: "rect", score: Number.NaN }, /"score" must be a string, number, boolean or null/],
  ])("rejects invalid input %j", (input, message) => {
    const doc = new Y.Doc();
    expect(() => createObject(doc, input, USER, ORIGIN)).toThrow(BadRequestError);
    expect(() => createObject(doc, input, USER, ORIGIN)).toThrow(message);
    expect(objectsMap(doc).size).toBe(0);
  });

  it("accepts values at the limits, and references to objects that do not exist (yet)", () => {
    const doc = new Y.Doc();
    const id = createObject(
      doc,
      {
        type: "connector",
        x: -1e7,
        y: 1e7,
        w: -1e7,
        h: 1e7,
        z: 1e12,
        fontSize: 1000,
        text: "😀".repeat(20_000),
        from: "not-created-yet",
        to: "missing",
        frameId: "nope",
      },
      USER,
      ORIGIN,
    );
    expect(getObject(doc, id)).toMatchObject({ z: 1e12, from: "not-created-yet", to: "missing", frameId: "nope" });
    expect(() => patchObject(doc, id, { fontSize: 1 }, ORIGIN)).not.toThrow();
    expect(() => patchObject(doc, id, { x: 1e8 }, ORIGIN)).toThrow(BadRequestError);
  });

  it("writes in one transaction with the given origin", () => {
    const doc = new Y.Doc();
    const origins = recordOrigins(doc);
    createObject(doc, { type: "sticky", text: "x" }, USER, ORIGIN);
    expect(origins).toEqual([ORIGIN]);
  });
});

describe("patchObject", () => {
  it("changes the given fields, replaces the text and bumps updatedAt", async () => {
    const doc = new Y.Doc();
    const id = createObject(doc, { type: "sticky", text: "old text" }, USER, ORIGIN);
    const before = getObject(doc, id)!;
    await new Promise((resolve) => setTimeout(resolve, 2));
    const origins = recordOrigins(doc);

    const updated = patchObject(doc, id, { x: 300, text: "new", tag: "keep" }, ORIGIN);

    expect(updated).toMatchObject({ id, x: 300, text: "new", tag: "keep", createdAt: before.createdAt });
    expect(updated.updatedAt).toBeGreaterThan(before.updatedAt as number);
    expect(origins).toEqual([ORIGIN]);
    expect(getObject(doc, id)).toEqual(updated);
  });

  it("ignores id, createdBy and createdAt in the patch", () => {
    const doc = new Y.Doc();
    const id = createObject(doc, { type: "rect" }, USER, ORIGIN);
    const updated = patchObject(doc, id, { id: "other", createdBy: "x", createdAt: 1, y: 5 }, ORIGIN);
    expect(updated).toMatchObject({ id, createdBy: USER, y: 5 });
  });

  it("rejects bad fields and unknown objects", () => {
    const doc = new Y.Doc();
    const id = createObject(doc, { type: "rect" }, USER, ORIGIN);
    expect(() => patchObject(doc, id, { w: "wide" }, ORIGIN)).toThrow(BadRequestError);
    expect(() => patchObject(doc, id, { type: "circle" }, ORIGIN)).toThrow(BadRequestError);
    expect(() => patchObject(doc, "missing", { x: 1 }, ORIGIN)).toThrow(NotFoundError);
  });
});

describe("deleteObject", () => {
  it("also deletes the connectors attached to the object", () => {
    const doc = new Y.Doc();
    const a = createObject(doc, { type: "rect" }, USER, ORIGIN);
    const b = createObject(doc, { type: "rect" }, USER, ORIGIN);
    const aToB = createObject(doc, { type: "connector", from: a, to: b }, USER, ORIGIN);
    const bToA = createObject(doc, { type: "connector", from: b, to: a }, USER, ORIGIN);
    const free = createObject(doc, { type: "connector" }, USER, ORIGIN);
    const origins = recordOrigins(doc);

    const deleted = deleteObject(doc, a, ORIGIN);

    expect(deleted.sort()).toEqual([a, aToB, bToA].sort());
    expect(listObjects(doc).map((o) => o.id).sort()).toEqual([b, free].sort());
    expect(origins).toEqual([ORIGIN]);
    expect(() => deleteObject(doc, a, ORIGIN)).toThrow(NotFoundError);
  });
});

describe("entries of objects that are not maps", () => {
  // A misbehaving client could write one; it must not break creating or deleting real objects.
  it("are skipped when creating, deleting and listing", () => {
    const doc = new Y.Doc();
    const a = createObject(doc, { type: "rect", z: 3 }, USER, ORIGIN);
    objectsMap(doc).set("junk", 42 as never);
    objectsMap(doc).set("text-junk", "oops" as never);

    const b = createObject(doc, { type: "rect" }, USER, ORIGIN);
    expect(getObject(doc, b)!.z).toBe(4);
    expect(deleteObject(doc, a, ORIGIN)).toEqual([a]);
    expect(listObjects(doc).map((o) => o.id)).toEqual([b]);
    expect(() => deleteObject(doc, "junk", ORIGIN)).toThrow(NotFoundError);
  });
});

describe("listObjects", () => {
  it("sorts by z, then id", () => {
    const doc = new Y.Doc();
    createObject(doc, { type: "rect", id: "b", z: 2 }, USER, ORIGIN);
    createObject(doc, { type: "rect", id: "c", z: 1 }, USER, ORIGIN);
    createObject(doc, { type: "rect", id: "a", z: 2 }, USER, ORIGIN);
    createObject(doc, { type: "rect", id: "d", z: -5 }, USER, ORIGIN);
    expect(listObjects(doc).map((o) => o.id)).toEqual(["d", "c", "a", "b"]);
  });
});
