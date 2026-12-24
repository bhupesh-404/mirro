import { randomUUID } from "node:crypto";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { afterEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import * as Y from "yjs";
import { createObject, getObject, listObjects, objectsMap } from "../src/board-ops.js";
import { BoardPersistence } from "../src/persistence.js";
import { newBoardId, signToken, sleep, startTestRealtime, type TestRealtime, waitFor } from "./helpers.js";

const EDITOR = randomUUID();
const SECOND_EDITOR = randomUUID();
const VIEWER = randomUUID();
const OUTSIDER = randomUUID();

const providers: HocuspocusProvider[] = [];
let engine: TestRealtime | undefined;

afterEach(async () => {
  for (const provider of providers.splice(0)) provider.destroy();
  await engine?.realtime.stop();
  engine = undefined;
});

async function startBoard() {
  engine = await startTestRealtime();
  const boardId = newBoardId();
  engine.roles.grant(boardId, EDITOR, "editor");
  engine.roles.grant(boardId, SECOND_EDITOR, "owner");
  engine.roles.grant(boardId, VIEWER, "viewer");
  return { engine, boardId };
}

/** A browser-like client. The `/ws` path mimics the public proxy route. */
async function connect(boardId: string, token: string) {
  const status = { authenticated: false, denied: null as string | null, closeReasons: [] as string[] };
  const provider = new HocuspocusProvider({
    url: `ws://127.0.0.1:${engine!.realtime.port}/ws`,
    name: boardId,
    token,
    WebSocketPolyfill: WebSocket,
    onAuthenticated: () => (status.authenticated = true),
    onAuthenticationFailed: ({ reason }) => (status.denied = reason),
    onClose: ({ event }) => void status.closeReasons.push(event.reason),
  });
  providers.push(provider);
  await waitFor(() => provider.isSynced || status.denied !== null, 5_000, "the provider to sync");
  return { provider, doc: provider.document, status };
}

describe("end to end over WebSocket", () => {
  it("shows an internal API write live in a connected editor", async () => {
    const { engine, boardId } = await startBoard();
    const editor = await connect(boardId, await signToken(EDITOR));
    expect(editor.provider.authorizedScope).toBe("read-write");

    const created = await engine.call("POST", `/internal/boards/${boardId}/objects`, {
      userId: EDITOR,
      object: { type: "sticky", text: "from REST" },
    });

    await waitFor(() => getObject(editor.doc, created.body.id) !== null, 5_000, "the object to reach the browser");
    expect(getObject(editor.doc, created.body.id)!.text).toBe("from REST");
  });

  it("drops document changes sent by a viewer", async () => {
    const { engine, boardId } = await startBoard();
    const editor = await connect(boardId, await signToken(EDITOR));
    const viewer = await connect(boardId, await signToken(VIEWER));
    expect(viewer.provider.authorizedScope).toBe("readonly");

    createObject(viewer.doc, { type: "rect", text: "sneaky" }, VIEWER, "local");
    createObject(editor.doc, { type: "sticky", text: "legit" }, EDITOR, "local");

    await waitFor(() => listObjects(viewer.doc).length === 2, 5_000, "the editor's note to reach the viewer");
    await sleep(300);
    const onServer = (await engine.call("GET", `/internal/boards/${boardId}/objects`)).body.objects;
    expect(onServer.map((o: { text: string }) => o.text)).toEqual(["legit"]);
    expect(listObjects(editor.doc).map((o) => o.text)).toEqual(["legit"]);
  });

  it("makes two editors converge on the same board", async () => {
    const { boardId } = await startBoard();
    const alice = await connect(boardId, await signToken(EDITOR));
    const bob = await connect(boardId, await signToken(SECOND_EDITOR));

    const noteId = createObject(alice.doc, { type: "sticky", text: "shared" }, EDITOR, "local");
    await waitFor(() => getObject(bob.doc, noteId) !== null, 5_000, "bob to see alice's note");

    // Concurrent edits: both type into the note and both add objects.
    (objectsMap(alice.doc).get(noteId)!.get("text") as Y.Text).insert(0, "A:");
    (objectsMap(bob.doc).get(noteId)!.get("text") as Y.Text).insert(6, ":B");
    createObject(alice.doc, { type: "rect" }, EDITOR, "local");
    createObject(bob.doc, { type: "ellipse" }, SECOND_EDITOR, "local");

    await waitFor(
      () => listObjects(alice.doc).length === 3 && JSON.stringify(listObjects(alice.doc)) === JSON.stringify(listObjects(bob.doc)),
      5_000,
      "both editors to converge",
    );
    expect(getObject(alice.doc, noteId)!.text).toBe("A:shared:B");
  });

  it("rejects a bad token and a user without access", async () => {
    const { boardId } = await startBoard();
    const forged = await connect(boardId, await signToken(EDITOR, "Mallory", "a-different-secret-that-is-32-chars-long"));
    const outsider = await connect(boardId, await signToken(OUTSIDER));
    expect(forged.status.denied).toBe("invalid-token");
    expect(outsider.status.denied).toBe("no-access");
  });

  it("saves browser edits on shutdown so a restart loads them", async () => {
    const { engine, boardId } = await startBoard();
    const editor = await connect(boardId, await signToken(EDITOR));
    createObject(editor.doc, { type: "frame", text: "Keep me" }, EDITOR, "local");
    await waitFor(() => engine.realtime.hocuspocus.documents.get(boardId)?.getMap("objects").size === 1);

    await engine.realtime.stop();

    const reloaded = new Y.Doc();
    await new BoardPersistence(engine.store).load(boardId, reloaded);
    expect(listObjects(reloaded).map((o) => o.text)).toEqual(["Keep me"]);
  });

  it("answers 'unavailable' when the role cannot be checked, so the client knows to try again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { engine, boardId } = await startBoard();
    engine.roles.unavailable = true;
    const editor = await connect(boardId, await signToken(EDITOR));
    expect(editor.status.denied).toBe("unavailable");
    vi.restoreAllMocks();
  });
});

describe("re-checking open connections", () => {
  const objectsOf = async (boardId: string) =>
    (await engine!.call("GET", `/internal/boards/${boardId}/objects`)).body.objects as Array<{ text: string }>;

  it("closes a connection whose role crossed the edit line; it reconnects with the new role", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { engine, boardId } = await startBoard();
    const editor = await connect(boardId, await signToken(EDITOR));
    const owner = await connect(boardId, await signToken(SECOND_EDITOR));
    expect(editor.provider.authorizedScope).toBe("read-write");

    engine.roles.grant(boardId, EDITOR, "viewer");
    engine.roles.grant(boardId, SECOND_EDITOR, "editor"); // still allowed to edit: stays connected
    expect(await engine.realtime.revalidateConnections()).toBe(1);

    await waitFor(
      () => editor.provider.authorizedScope === "readonly" && editor.provider.isSynced,
      5_000,
      "the demoted editor to come back read-only",
    );
    createObject(editor.doc, { type: "rect", text: "after demotion" }, EDITOR, "local");
    createObject(owner.doc, { type: "sticky", text: "owner still edits" }, SECOND_EDITOR, "local");
    await waitFor(() => listObjects(editor.doc).length === 2, 5_000, "the owner's note to reach the viewer");
    await sleep(300);
    expect((await objectsOf(boardId)).map((o) => o.text)).toEqual(["owner still edits"]);
    const contexts = engine.realtime.hocuspocus.documents.get(boardId)!.getConnections().map((c) => c.context);
    expect(contexts).toContainEqual(expect.objectContaining({ userId: SECOND_EDITOR, role: "editor" }));
    vi.restoreAllMocks();
  });

  it("closes connections whose access was removed or whose token expired", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { engine, boardId } = await startBoard();
    const viewer = await connect(boardId, await signToken(VIEWER));
    const expiresAt = Math.floor(Date.now() / 1000) + 2;
    const shortLived = await connect(boardId, await signToken(EDITOR, "Tester", undefined, expiresAt));
    expect(shortLived.provider.isSynced).toBe(true);

    engine.roles.revoke(boardId, VIEWER);
    await waitFor(() => Date.now() > expiresAt * 1000 + 50, 5_000, "the token to expire");
    expect(await engine.realtime.revalidateConnections()).toBe(2);

    await waitFor(() => viewer.status.denied !== null && shortLived.status.denied !== null, 5_000, "both to be refused");
    expect(viewer.status.denied).toBe("no-access");
    expect(shortLived.status.denied).toBe("invalid-token");
    vi.restoreAllMocks();
  });

  it("keeps connections open while the API cannot be asked", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { engine, boardId } = await startBoard();
    await connect(boardId, await signToken(EDITOR));
    engine.roles.unavailable = true;
    expect(await engine.realtime.revalidateConnections()).toBe(0);
    expect(engine.realtime.hocuspocus.documents.get(boardId)!.getConnections()).toHaveLength(1);
    vi.restoreAllMocks();
  });
});

describe("deleted boards", () => {
  it("DELETE /internal/boards/{id} disconnects everyone; reconnecting gets no-access", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { engine, boardId } = await startBoard();
    const editor = await connect(boardId, await signToken(EDITOR));
    const viewer = await connect(boardId, await signToken(VIEWER));
    createObject(editor.doc, { type: "sticky", text: "typed just before the delete" }, EDITOR, "local");
    await waitFor(() => engine.realtime.hocuspocus.documents.get(boardId)?.getMap("objects").size === 1);

    // What the API does: tell the engine, then delete the board row (role checks then answer 404).
    expect((await engine.call("DELETE", `/internal/boards/${boardId}`)).status).toBe(204);
    engine.store.deleteBoard(boardId);
    engine.roles.revoke(boardId, EDITOR);
    engine.roles.revoke(boardId, VIEWER);

    await waitFor(() => editor.status.denied !== null && viewer.status.denied !== null, 5_000, "both to be refused");
    expect(editor.status.denied).toBe("no-access");
    expect(viewer.status.denied).toBe("no-access");
    expect(editor.status.closeReasons).toContain("board-deleted");
    expect(viewer.status.closeReasons).toContain("board-deleted");
    expect(engine.realtime.hocuspocus.documents.has(boardId)).toBe(false);
    vi.restoreAllMocks();
  });

  it("a board deleted through the other engine copy is closed here on its next save", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { engine, boardId } = await startBoard();
    const editor = await connect(boardId, await signToken(EDITOR));

    // The API deleted the board through the other copy: rows and role gone, this copy not told.
    engine.store.deleteBoard(boardId);
    engine.roles.revoke(boardId, EDITOR);
    createObject(editor.doc, { type: "rect" }, EDITOR, "local"); // saved within about a second -> board gone

    await waitFor(() => editor.status.denied === "no-access", 5_000, "the editor to be refused");
    expect(editor.status.closeReasons).toContain("board-deleted");
    await waitFor(() => !engine.realtime.hocuspocus.documents.has(boardId), 3_000, "the board to unload");
    expect(engine.store.updateCount(boardId)).toBe(0);
    vi.restoreAllMocks();
  });
});

describe("presence", () => {
  it("takes user id and name from the token and drops oversized presence states", async () => {
    const { boardId } = await startBoard();
    const alice = await connect(boardId, await signToken(EDITOR, "Alice"));
    const bob = await connect(boardId, await signToken(VIEWER, "Bob"));
    const bobAsSeenByAlice = () => alice.provider.awareness!.getStates().get(bob.doc.clientID);

    // A viewer tries to show up as Alice.
    bob.provider.awareness!.setLocalState({
      user: { id: EDITOR, name: "Alice", color: "#123456" },
      cursor: { x: 1, y: 2 },
      selection: [],
    });
    await waitFor(() => bobAsSeenByAlice()?.cursor?.x === 1, 5_000, "bob's cursor to reach alice");
    expect(bobAsSeenByAlice()).toEqual({
      user: { id: VIEWER, name: "Bob", color: "#123456" },
      cursor: { x: 1, y: 2 },
      selection: [],
    });

    bob.provider.awareness!.setLocalStateField("blob", "x".repeat(20_000));
    await sleep(300);
    expect(bobAsSeenByAlice()?.blob).toBeUndefined();

    bob.provider.awareness!.setLocalState({ user: { id: VIEWER, name: "Bob" }, cursor: { x: 5, y: 6 }, selection: [] });
    await waitFor(() => bobAsSeenByAlice()?.cursor?.x === 5, 5_000, "a normal-sized state to get through again");
  });
});
