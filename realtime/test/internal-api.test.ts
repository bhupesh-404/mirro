import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { newBoardId, sleep, startTestRealtime, type TestRealtime, waitFor } from "./helpers.js";

const USER = "33333333-3333-4333-8333-333333333333";

let engine: TestRealtime;

beforeAll(async () => {
  engine = await startTestRealtime();
});

afterAll(async () => {
  await engine.realtime.stop();
});

describe("internal API security and errors", () => {
  it("answers 401 without the right secret, in the contract's error shape", async () => {
    for (const secret of [null, "wrong"]) {
      const response = await engine.call("GET", "/internal/health", undefined, secret);
      expect(response.status).toBe(401);
      expect(response.body).toEqual({ error: "unauthorized", message: expect.any(String) });
    }
  });

  it("reports health", async () => {
    expect(await engine.call("GET", "/internal/health")).toEqual({ status: 200, body: { status: "ok" } });
  });

  it("answers 404 for unknown routes and board ids that are not UUIDs", async () => {
    expect((await engine.call("GET", "/internal/nothing")).status).toBe(404);
    const response = await engine.call("GET", "/internal/boards/not-a-uuid/objects");
    expect(response).toEqual({ status: 404, body: { error: "not_found", message: expect.any(String) } });
    // Upper-case ids would open a second live copy of the same board.
    expect((await engine.call("GET", `/internal/boards/${newBoardId().toUpperCase()}/objects`)).status).toBe(404);
  });

  it("answers 400 for malformed JSON and missing fields", async () => {
    const boardId = newBoardId();
    const response = await fetch(`http://127.0.0.1:${engine.realtime.internalPort}/internal/boards/${boardId}/objects`, {
      method: "POST",
      headers: { "X-Internal-Secret": "test-internal-secret" },
      body: "{oops",
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "bad_request" });
    expect((await engine.call("POST", `/internal/boards/${boardId}/objects`, { object: { type: "rect" } })).status).toBe(400);
  });

  it("answers 400 for values out of range", async () => {
    const base = `/internal/boards/${newBoardId()}/objects`;
    for (const object of [{ type: "rect", x: 1e9 }, { type: "rect", fontSize: 0 }, { type: "rect", text: "x".repeat(20_001) }]) {
      const response = await engine.call("POST", base, { userId: USER, object });
      expect(response).toEqual({ status: 400, body: { error: "bad_request", message: expect.any(String) } });
    }
  });
});

describe("objects", () => {
  it("round-trips create, read, patch and delete with the exact response shapes", async () => {
    const boardId = newBoardId();
    const base = `/internal/boards/${boardId}/objects`;

    const created = await engine.call("POST", base, { userId: USER, object: { type: "sticky", x: 100, y: 80, text: "Idea" } });
    expect(created.status).toBe(200);
    expect(created.body).toEqual({ id: expect.stringMatching(/^[A-Za-z0-9_-]{21}$/) });
    const id = created.body.id;

    const listed = await engine.call("GET", base);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual({
      objects: [
        {
          id,
          type: "sticky",
          x: 100,
          y: 80,
          w: 200,
          h: 200,
          text: "Idea",
          fill: "#FFE58F",
          stroke: "#E0C35C",
          fontSize: 18,
          z: 1,
          frameId: null,
          from: null,
          to: null,
          createdBy: USER,
          createdAt: expect.any(Number),
          updatedAt: expect.any(Number),
        },
      ],
    });

    const patched = await engine.call("PATCH", `${base}/${id}`, { userId: USER, patch: { x: 300, text: "new" } });
    expect(patched.status).toBe(200);
    expect(patched.body).toEqual({ object: { ...listed.body.objects[0], x: 300, text: "new", updatedAt: expect.any(Number) } });

    const invalid = await engine.call("POST", base, { userId: USER, object: { type: "blob" } });
    expect(invalid).toEqual({ status: 400, body: { error: "bad_request", message: expect.any(String) } });
    expect((await engine.call("PATCH", `${base}/missing`, { userId: USER, patch: { x: 1 } })).status).toBe(404);

    const deleted = await engine.call("DELETE", `${base}/${id}`, { userId: USER });
    expect(deleted).toEqual({ status: 204, body: undefined });
    expect((await engine.call("GET", base)).body).toEqual({ objects: [] });
    expect((await engine.call("DELETE", `${base}/${id}`, { userId: USER })).status).toBe(404);
  });

  it("keeps every write when many arrive at the same time", async () => {
    const boardId = newBoardId();
    const base = `/internal/boards/${boardId}/objects`;
    const responses = await Promise.all(
      Array.from({ length: 40 }, (_, i) => engine.call("POST", base, { userId: USER, object: { type: "rect", x: i } })),
    );
    expect(responses.every((r) => r.status === 200)).toBe(true);
    const objects = (await engine.call("GET", base)).body.objects;
    expect(objects).toHaveLength(40);
    expect(new Set(objects.map((o: { z: number }) => o.z)).size).toBe(40);
  });

  it("stores every write before acknowledging it", async () => {
    const boardId = newBoardId();
    const base = `/internal/boards/${boardId}/objects`;
    // Hocuspocus's own save would only run about a second later.
    const created = await engine.call("POST", base, { userId: USER, object: { type: "sticky", text: "durable" } });
    expect(engine.store.updateCount(boardId)).toBe(1);

    await engine.call("PATCH", `${base}/${created.body.id}`, { userId: USER, patch: { x: 5 } });
    expect(engine.store.updateCount(boardId)).toBe(2);
    await engine.call("DELETE", `${base}/${created.body.id}`, { userId: USER });
    expect(engine.store.updateCount(boardId)).toBe(3);

    await engine.call("POST", `/internal/boards/${boardId}/ai/apply`, {
      jobId: "job-durable",
      operations: [{ op: "create", object: { type: "frame" } }],
    });
    expect(engine.store.updateCount(boardId)).toBe(4);
    await engine.call("POST", `/internal/boards/${boardId}/ai/undo`, { jobId: "job-durable" });
    expect(engine.store.updateCount(boardId)).toBe(5);
  });
});

describe("AI apply and undo", () => {
  it("applies operations and undoes them", async () => {
    const boardId = newBoardId();
    const base = `/internal/boards/${boardId}`;
    const note = (await engine.call("POST", `${base}/objects`, { userId: USER, object: { type: "sticky", x: 5 } })).body.id;

    const applied = await engine.call("POST", `${base}/ai/apply`, {
      jobId: "job-42",
      operations: [
        { op: "create", object: { id: "f1", type: "frame", text: "Theme" } },
        { op: "update", id: note, patch: { x: 40, frameId: "f1" } },
      ],
    });
    expect(applied).toEqual({
      status: 200,
      body: {
        created: ["f1"],
        updated: [note],
        deleted: [],
        undoData: {
          created: ["f1"],
          updated: { [note]: { x: { before: 5, after: 40 }, frameId: { before: null, after: "f1" } } },
          deleted: {},
        },
      },
    });

    const undone = await engine.call("POST", `${base}/ai/undo`, { jobId: "job-42", undoData: applied.body.undoData });
    expect(undone).toEqual({ status: 200, body: { undone: true } });
    const objects = (await engine.call("GET", `${base}/objects`)).body.objects;
    expect(objects).toHaveLength(1);
    expect(objects[0]).toMatchObject({ id: note, x: 5, frameId: null });
  });

  it("answers a repeated undo with success without changing anything", async () => {
    const base = `/internal/boards/${newBoardId()}`;
    const applied = await engine.call("POST", `${base}/ai/apply`, {
      jobId: "job-twice",
      operations: [{ op: "create", object: { type: "sticky", text: "AI" } }],
    });
    const undo = () => engine.call("POST", `${base}/ai/undo`, { jobId: "job-twice", undoData: applied.body.undoData });

    expect(await undo()).toEqual({ status: 200, body: { undone: true } });
    await engine.call("POST", `${base}/objects`, { userId: USER, object: { type: "rect" } });
    expect(await undo()).toEqual({ status: 200, body: { undone: true } });
    expect((await engine.call("GET", `${base}/objects`)).body.objects.map((o: { type: string }) => o.type)).toEqual(["rect"]);
  });

  it("answers 409 undo_unavailable when nothing records what the job changed", async () => {
    const response = await engine.call("POST", `/internal/boards/${newBoardId()}/ai/undo`, { jobId: "job-unknown" });
    expect(response).toEqual({ status: 409, body: { error: "undo_unavailable", message: expect.any(String) } });
  });

  it("rejects invalid operations with 400", async () => {
    const response = await engine.call("POST", `/internal/boards/${newBoardId()}/ai/apply`, {
      jobId: "job-x",
      operations: [{ op: "create", object: { type: "nope" } }],
    });
    expect(response.status).toBe(400);
  });
});

describe("deleting a board", () => {
  it("answers 204 whether or not the board is loaded, and 404 for ids that are not lower-case UUIDs", async () => {
    expect(await engine.call("DELETE", `/internal/boards/${newBoardId()}`)).toEqual({ status: 204, body: undefined });
    expect((await engine.call("DELETE", `/internal/boards/${newBoardId().toUpperCase()}`)).status).toBe(404);
    expect((await engine.call("DELETE", `/internal/boards/${newBoardId()}`, undefined, null)).status).toBe(401);
  });

  it("releases the internal API's hold and unloads the board without saving", async () => {
    const boardId = newBoardId();
    const base = `/internal/boards/${boardId}`;
    await engine.call("POST", `${base}/objects`, { userId: USER, object: { type: "sticky" } });
    const rows = engine.store.updateCount(boardId);
    // Changed in memory, not saved yet (as if a browser had just typed).
    const doc = engine.realtime.hocuspocus.documents.get(boardId)!;
    doc.transact(() => doc.getMap("objects").delete([...doc.getMap("objects").keys()][0]!), "browser");

    expect((await engine.call("DELETE", base)).status).toBe(204);

    await waitFor(() => !engine.realtime.hocuspocus.documents.has(boardId), 3_000, "the board to unload");
    await sleep(1_200); // longer than Hocuspocus's save delay
    expect(engine.store.updateCount(boardId)).toBe(rows);
  });

  it("answers 404 for writes to a board whose row is gone", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const boardId = newBoardId();
    const base = `/internal/boards/${boardId}`;
    await engine.call("POST", `${base}/objects`, { userId: USER, object: { type: "sticky" } });
    engine.store.deleteBoard(boardId);

    const created = await engine.call("POST", `${base}/objects`, { userId: USER, object: { type: "rect" } });
    expect(created).toEqual({ status: 404, body: { error: "not_found", message: expect.any(String) } });
    await waitFor(() => !engine.realtime.hocuspocus.documents.has(boardId), 3_000, "the deleted board to unload");
    // A call after the unload loads an empty board and fails the same way.
    expect((await engine.call("POST", `${base}/objects`, { userId: USER, object: { type: "rect" } })).status).toBe(404);
    expect((await engine.call("POST", `${base}/versions`, { userId: USER, label: "x" })).status).toBe(404);
    vi.restoreAllMocks();
  });
});

describe("versions", () => {
  it("saves a version, restores it, and compacts", async () => {
    const boardId = newBoardId();
    const base = `/internal/boards/${boardId}`;
    await engine.call("POST", `${base}/objects`, { userId: USER, object: { type: "sticky", text: "v1" } });
    const v1 = (await engine.call("GET", `${base}/objects`)).body.objects;

    const version = await engine.call("POST", `${base}/versions`, { userId: USER, label: "Draft" });
    expect(version).toEqual({ status: 200, body: { id: expect.any(Number) } });

    await engine.call("POST", `${base}/objects`, { userId: USER, object: { type: "rect" } });
    const restored = await engine.call("POST", `${base}/versions/${version.body.id}/restore`, { userId: USER });
    expect(restored).toEqual({ status: 200, body: { restored: true } });
    expect((await engine.call("GET", `${base}/objects`)).body.objects).toEqual(v1);

    expect((await engine.call("POST", `${base}/versions/99999/restore`, { userId: USER })).status).toBe(404);
    expect((await engine.call("POST", `${base}/versions`, { userId: "not-a-uuid" })).status).toBe(400);

    const compacted = await engine.call("POST", `${base}/compact`);
    expect(compacted).toEqual({ status: 200, body: { snapshotId: expect.any(Number) } });
    expect(engine.store.updateCount(boardId)).toBe(0);
  });
});
