import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import * as Y from "yjs";
import type { Role, RoleChecker } from "../src/auth.js";
import { MemoryBoardStore } from "../src/memory-store.js";
import { type Realtime, startRealtime } from "../src/server.js";

export const JWT_SECRET = "test-jwt-secret-that-is-at-least-32-chars";
export const INTERNAL_SECRET = "test-internal-secret";

export function newBoardId(): string {
  return randomUUID();
}

/** `expiresIn` is anything jose's setExpirationTime takes ("1h", or an epoch-seconds number). */
export function signToken(
  userId: string,
  name = "Tester",
  secret = JWT_SECRET,
  expiresIn: string | number = "1h",
): Promise<string> {
  return new SignJWT({ name, email: `${userId}@example.com` })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(new TextEncoder().encode(secret));
}

/** Role checker backed by a map of `${boardId}/${userId}` -> role. */
export class FakeRoleChecker implements RoleChecker {
  private readonly roles = new Map<string, Role>();
  /** While true, every check fails as if the API were down. */
  unavailable = false;

  grant(boardId: string, userId: string, role: Role): void {
    this.roles.set(`${boardId}/${userId}`, role);
  }

  revoke(boardId: string, userId: string): void {
    this.roles.delete(`${boardId}/${userId}`);
  }

  async getRole(boardId: string, userId: string): Promise<Role | null> {
    if (this.unavailable) throw new Error("Role check unavailable after 3 attempts: HTTP 503");
    return this.roles.get(`${boardId}/${userId}`) ?? null;
  }
}

export interface TestRealtime {
  realtime: Realtime;
  store: MemoryBoardStore;
  roles: FakeRoleChecker;
  call(method: string, path: string, body?: unknown, secret?: string | null): Promise<{ status: number; body: any }>;
}

/** Timers are off by default so tests trigger re-checks and save retries themselves. */
export async function startTestRealtime(
  options: { leaseMs?: number; revalidateMs?: number; saveRetryMs?: number; store?: MemoryBoardStore } = {},
): Promise<TestRealtime> {
  const store = options.store ?? new MemoryBoardStore();
  const roles = new FakeRoleChecker();
  const realtime = await startRealtime({
    store,
    roleChecker: roles,
    jwtSecret: JWT_SECRET,
    internalSecret: INTERNAL_SECRET,
    port: 0,
    internalPort: 0,
    leaseMs: options.leaseMs,
    revalidateMs: options.revalidateMs ?? 0,
    saveRetryMs: options.saveRetryMs ?? 0,
  });
  const call: TestRealtime["call"] = async (method, path, body, secret = INTERNAL_SECRET) => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (secret !== null) headers["X-Internal-Secret"] = secret;
    const response = await fetch(`http://127.0.0.1:${realtime.internalPort}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text === "" ? undefined : JSON.parse(text) };
  };
  return { realtime, store, roles, call };
}

export async function waitFor(condition: () => boolean, timeoutMs = 5_000, message = "condition"): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${message}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * A MemoryBoardStore whose writes fail while `failing` is set, like a database that is down, and whose
 * update writes take `appendDelayMs`, like a real round trip.
 */
export class FlakyBoardStore extends MemoryBoardStore {
  failing = false;
  appendDelayMs = 0;
  appendCalls = 0;

  override async appendUpdate(boardId: string, data: Uint8Array): Promise<number> {
    this.appendCalls++;
    if (this.appendDelayMs > 0) await sleep(this.appendDelayMs);
    if (this.failing) throw new Error("database is down");
    return super.appendUpdate(boardId, data);
  }

  override async writeSnapshot(snapshot: Parameters<MemoryBoardStore["writeSnapshot"]>[0]): Promise<number> {
    if (this.failing) throw new Error("database is down");
    return super.writeSnapshot(snapshot);
  }
}

/** Copies all of `from`'s state into `to`, like a network sync. */
export function syncDocs(from: Y.Doc, to: Y.Doc): void {
  Y.applyUpdate(to, Y.encodeStateAsUpdate(from, Y.encodeStateVector(to)));
}

/** Records the origin of every transaction that changed `doc`. */
export function recordOrigins(doc: Y.Doc): unknown[] {
  const origins: unknown[] = [];
  doc.on("update", (_update: Uint8Array, origin: unknown) => origins.push(origin));
  return origins;
}
