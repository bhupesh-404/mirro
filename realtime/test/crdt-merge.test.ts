import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createObject, getObject, objectsMap } from "../src/board-ops.js";
import { syncDocs } from "./helpers.js";

describe("concurrent edits merge", () => {
  it("keeps both people's typing in the same note", () => {
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    const id = createObject(alice, { type: "sticky", text: "idea" }, "alice", "rest:alice");
    syncDocs(alice, bob);

    // Both edit while offline from each other.
    alice.transact(() => (objectsMap(alice).get(id)!.get("text") as Y.Text).insert(0, "Big "));
    bob.transact(() => {
      const text = objectsMap(bob).get(id)!.get("text") as Y.Text;
      text.insert(text.length, " for Q3");
    });

    syncDocs(alice, bob);
    syncDocs(bob, alice);

    expect(getObject(alice, id)!.text).toBe("Big idea for Q3");
    expect(getObject(bob, id)).toEqual(getObject(alice, id));
  });

  it("settles two concurrent moves of the same note on one position everywhere", () => {
    const alice = new Y.Doc();
    const bob = new Y.Doc();
    const id = createObject(alice, { type: "sticky" }, "alice", "rest:alice");
    syncDocs(alice, bob);

    objectsMap(alice).get(id)!.set("x", 100);
    objectsMap(bob).get(id)!.set("x", 200);
    syncDocs(alice, bob);
    syncDocs(bob, alice);

    expect([100, 200]).toContain(getObject(alice, id)!.x);
    expect(getObject(bob, id)!.x).toBe(getObject(alice, id)!.x);
  });
});
