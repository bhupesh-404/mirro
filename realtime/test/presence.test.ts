import { describe, expect, it } from "vitest";
import { MAX_PRESENCE_STATE_BYTES, sanitizePresence } from "../src/presence.js";

const ALICE = { userId: "11111111-1111-4111-8111-111111111111", name: "Alice" };

describe("sanitizePresence", () => {
  it("overwrites user id and name from the connection and keeps every other field", () => {
    const states = new Map<number, Record<string, unknown>>([
      [1, { user: { id: "someone-else", name: "Mallory", color: "#ABCDEF" }, cursor: { x: 1, y: 2 }, selection: ["a"] }],
      [2, { cursor: null }],
      [3, { user: "not an object" }],
    ]);

    sanitizePresence(states, ALICE);

    expect(states.get(1)).toEqual({
      user: { id: ALICE.userId, name: "Alice", color: "#ABCDEF" },
      cursor: { x: 1, y: 2 },
      selection: ["a"],
    });
    expect(states.get(2)).toEqual({ cursor: null, user: { id: ALICE.userId, name: "Alice" } });
    expect(states.get(3)).toEqual({ user: { id: ALICE.userId, name: "Alice" } });
  });

  it("drops states that are too large or not objects, one by one", () => {
    const states = new Map<number, Record<string, unknown>>([
      [1, { blob: "x".repeat(MAX_PRESENCE_STATE_BYTES) }],
      [2, { cursor: { x: 0, y: 0 } }],
      [3, 42 as never],
    ]);

    sanitizePresence(states, ALICE);

    expect([...states.keys()]).toEqual([2]);
  });

  it("leaves updates that did not come from a client connection alone (e.g. relayed through Redis)", () => {
    const state = { user: { id: "u2", name: "Bob" }, blob: "x".repeat(MAX_PRESENCE_STATE_BYTES) };
    const states = new Map<number, Record<string, unknown>>([[1, state]]);
    sanitizePresence(states, undefined);
    expect(states.get(1)).toBe(state);
  });
});
