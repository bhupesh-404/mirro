import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { SignJWT } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { authenticateConnection, HttpRoleChecker, verifyToken } from "../src/auth.js";
import { FakeRoleChecker, JWT_SECRET, newBoardId, signToken } from "./helpers.js";

const USER = "44444444-4444-4444-8444-444444444444";

describe("verifyToken", () => {
  it("reads the user id and name from a valid token", async () => {
    const user = await verifyToken(await signToken(USER, "Ada"), JWT_SECRET);
    expect(user).toEqual({ userId: USER, name: "Ada", expiresAt: expect.any(Number) });
    // signToken issues one-hour tokens; exp is kept in epoch milliseconds.
    expect(user.expiresAt! - Date.now()).toBeGreaterThan(59 * 60_000);
    expect(user.expiresAt! - Date.now()).toBeLessThanOrEqual(60 * 60_000);
  });

  it("rejects a wrong signature, an expired token and a token without subject", async () => {
    const key = new TextEncoder().encode(JWT_SECRET);
    const expired = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(USER).setExpirationTime(1).sign(key);
    const noSubject = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(key);
    await expect(verifyToken(await signToken(USER, "x", "another-secret-of-at-least-32-chars!"), JWT_SECRET)).rejects.toThrow();
    await expect(verifyToken(expired, JWT_SECRET)).rejects.toThrow();
    await expect(verifyToken(noSubject, JWT_SECRET)).rejects.toThrow();
  });
});

describe("authenticateConnection", () => {
  it.each([
    ["owner", false],
    ["editor", false],
    ["commenter", true],
    ["viewer", true],
  ] as const)("gives a %s a connection with readOnly=%s", async (role, readOnly) => {
    const boardId = newBoardId();
    const roles = new FakeRoleChecker();
    roles.grant(boardId, USER, role);
    const connectionConfig = { readOnly: false };

    const context = await authenticateConnection(
      { token: await signToken(USER, "Ada"), documentName: boardId, connectionConfig },
      JWT_SECRET,
      roles,
    );

    expect(context).toEqual({ userId: USER, name: "Ada", role, expiresAt: expect.any(Number) });
    expect(connectionConfig.readOnly).toBe(readOnly);
  });

  it("denies users without a role and documents that are not board ids", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const request = async (documentName: string) => ({
      token: await signToken(USER),
      documentName,
      connectionConfig: { readOnly: false },
    });
    const roles = new FakeRoleChecker();
    await expect(authenticateConnection(await request(newBoardId()), JWT_SECRET, roles)).rejects.toMatchObject({
      reason: "no-access",
    });
    await expect(authenticateConnection(await request("not-a-board"), JWT_SECRET, roles)).rejects.toMatchObject({
      reason: "no-access",
    });
    vi.restoreAllMocks();
  });

  it("accepts only the lower-case form of a board id, so a board never has two live copies", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const boardId = newBoardId();
    const roles = new FakeRoleChecker();
    roles.grant(boardId, USER, "editor");
    roles.grant(boardId.toUpperCase(), USER, "editor");
    const attempt = async (documentName: string) =>
      authenticateConnection(
        { token: await signToken(USER), documentName, connectionConfig: { readOnly: false } },
        JWT_SECRET,
        roles,
      );

    await expect(attempt(boardId)).resolves.toMatchObject({ role: "editor" });
    await expect(attempt(boardId.toUpperCase())).rejects.toMatchObject({ reason: "no-access" });
    vi.restoreAllMocks();
  });

  it("answers 'unavailable' (not 'no-access') when the role cannot be checked", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const roles = new FakeRoleChecker();
    roles.unavailable = true;
    await expect(
      authenticateConnection(
        { token: await signToken(USER), documentName: newBoardId(), connectionConfig: { readOnly: false } },
        JWT_SECRET,
        roles,
      ),
    ).rejects.toMatchObject({ reason: "unavailable" });
    vi.restoreAllMocks();
  });
});

describe("HttpRoleChecker", () => {
  let api: Server;
  let calls: Array<{ url: string; secret: string | undefined }>;
  /** Role the fake API grants to "member"; "unstable" fails with 503 `failures` times first; "broken" always 500s. */
  let memberRole: string;
  let failures: number;

  beforeAll(async () => {
    calls = [];
    api = createServer((req, res) => {
      calls.push({ url: req.url!, secret: req.headers["x-internal-secret"] as string | undefined });
      const json = (role: string) =>
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ role }));
      if (req.url!.includes("/members/member/")) {
        json(memberRole);
      } else if (req.url!.includes("/members/unstable/")) {
        if (failures-- > 0) res.writeHead(503).end("restarting");
        else json("viewer");
      } else if (req.url!.includes("/members/broken/")) {
        res.writeHead(500).end();
      } else if (req.url!.includes("/members/misconfigured/")) {
        res.writeHead(401).end();
      } else {
        res.writeHead(404).end();
      }
    });
    await new Promise<void>((resolve) => api.listen(0, resolve));
  });

  afterAll(() => {
    api.close();
  });

  beforeEach(() => {
    calls = [];
    memberRole = "editor";
    failures = 0;
  });

  const apiUrl = () => `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
  const quickRetries = { backoffMs: 10, attemptTimeoutMs: 1_000, totalTimeoutMs: 3_000 };

  it("asks the API with the internal secret, caches granted roles and never caches denials", async () => {
    const checker = new HttpRoleChecker(apiUrl(), "s3cret");

    expect(await checker.getRole("b1", "member")).toBe("editor");
    expect(await checker.getRole("b1", "member")).toBe("editor");
    expect(await checker.getRole("b1", "stranger")).toBeNull();
    expect(await checker.getRole("b1", "stranger")).toBeNull();

    expect(calls).toEqual([
      { url: "/internal/boards/b1/members/member/role", secret: "s3cret" },
      { url: "/internal/boards/b1/members/stranger/role", secret: "s3cret" },
      { url: "/internal/boards/b1/members/stranger/role", secret: "s3cret" },
    ]);
  });

  it("asks again when a fresh answer is wanted, and that answer refreshes the cache", async () => {
    const checker = new HttpRoleChecker(apiUrl(), "s3cret");
    expect(await checker.getRole("b1", "member")).toBe("editor");
    memberRole = "viewer";

    expect(await checker.getRole("b1", "member")).toBe("editor");
    expect(await checker.getRole("b1", "member", { fresh: true })).toBe("viewer");
    expect(await checker.getRole("b1", "member")).toBe("viewer");
    expect(calls).toHaveLength(2);
  });

  it("retries transport errors and 5xx answers a few times", async () => {
    const checker = new HttpRoleChecker(apiUrl(), "s3cret", quickRetries);
    failures = 2;
    expect(await checker.getRole("b1", "unstable")).toBe("viewer");
    expect(calls).toHaveLength(3);

    calls = [];
    await expect(checker.getRole("b1", "broken")).rejects.toThrow(/unavailable after 3 attempts: HTTP 500/);
    expect(calls).toHaveLength(3);

    const nobodyListening = new HttpRoleChecker("http://127.0.0.1:1", "s3cret", quickRetries);
    await expect(nobodyListening.getRole("b1", "member")).rejects.toThrow(/unavailable after 3 attempts/);
  });

  it("does not retry a 4xx answer other than 404, and stays within its total time limit", async () => {
    const checker = new HttpRoleChecker(apiUrl(), "s3cret", quickRetries);
    await expect(checker.getRole("b1", "misconfigured")).rejects.toThrow(/HTTP 401/);
    expect(calls).toHaveLength(1);

    const slowRetries = new HttpRoleChecker(apiUrl(), "s3cret", { backoffMs: 5_000, totalTimeoutMs: 300 });
    const started = Date.now();
    await expect(slowRetries.getRole("b1", "broken")).rejects.toThrow(/unavailable/);
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});
