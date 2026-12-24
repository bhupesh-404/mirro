import { setTimeout as sleep } from "node:timers/promises";
import { jwtVerify } from "jose";

/** Board roles, highest first (contract section 3). */
export const ROLES = ["owner", "editor", "commenter", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export interface AuthenticatedUser {
  userId: string;
  name: string;
  /** When the token expires (epoch ms), or null for a token without `exp`. Re-checked while connected. */
  expiresAt: number | null;
}

/** Context Hocuspocus keeps for every WebSocket connection. */
export interface ConnectionContext extends AuthenticatedUser {
  role: Role;
}

/** Owners and editors may change objects; commenters and viewers only read the document. */
export function canEdit(role: Role): boolean {
  return role === "owner" || role === "editor";
}

/**
 * Board ids in their canonical, lower-case form. Upper-case ids are refused: PostgreSQL would match them to
 * the same board, but Hocuspocus and Redis key documents by the exact name, so they would open a second,
 * separate live copy of the board.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/** Verifies an HS256 JWT signed with JWT_SECRET (its UTF-8 bytes are the key) and reads `sub`, `name` and `exp`. */
export async function verifyToken(token: string, jwtSecret: string): Promise<AuthenticatedUser> {
  const { payload } = await jwtVerify(token, new TextEncoder().encode(jwtSecret), { algorithms: ["HS256"] });
  if (typeof payload.sub !== "string" || payload.sub === "") {
    throw new Error("Token has no subject");
  }
  return {
    userId: payload.sub,
    name: typeof payload.name === "string" ? payload.name : "",
    expiresAt: typeof payload.exp === "number" ? payload.exp * 1000 : null,
  };
}

export interface RoleCheckOptions {
  /** Skip the cache and ask the API (the answer then refreshes the cache). Used by the periodic re-check. */
  fresh?: boolean;
}

export interface RoleChecker {
  /**
   * The user's role on the board, or null when the board does not exist or the user has no access.
   * Rejects when the role cannot be found out (API unreachable).
   */
  getRole(boardId: string, userId: string, options?: RoleCheckOptions): Promise<Role | null>;
}

export interface HttpRoleCheckerOptions {
  /** How long a granted role is cached. */
  cacheMs: number;
  /** Tries per role check; transport errors and HTTP 5xx are retried. */
  attempts: number;
  /** Time limit of one try. */
  attemptTimeoutMs: number;
  /** Wait before try n+1 is n × this. */
  backoffMs: number;
  /** Time limit of the whole check, tries and waits included. */
  totalTimeoutMs: number;
}

const DEFAULT_ROLE_CHECKER_OPTIONS: HttpRoleCheckerOptions = {
  cacheMs: 10_000,
  attempts: 3,
  attemptTimeoutMs: 3_000,
  backoffMs: 300,
  totalTimeoutMs: 8_000,
};

/**
 * Asks the Java API (contract section 8). A granted role is cached for `cacheMs`, so a browser that
 * reconnects does not hit the API every time; a denial is never cached, so a newly shared board opens at once.
 * While the API restarts, a check is retried a few times before it gives up.
 */
export class HttpRoleChecker implements RoleChecker {
  private readonly cache = new Map<string, { role: Role; expiresAt: number }>();
  private readonly options: HttpRoleCheckerOptions;

  constructor(
    private readonly apiInternalUrl: string,
    private readonly internalSecret: string,
    options: Partial<HttpRoleCheckerOptions> = {},
  ) {
    this.options = { ...DEFAULT_ROLE_CHECKER_OPTIONS, ...options };
  }

  async getRole(boardId: string, userId: string, options: RoleCheckOptions = {}): Promise<Role | null> {
    const key = `${boardId}/${userId}`;
    if (!options.fresh) {
      const cached = this.cache.get(key);
      if (cached && cached.expiresAt > Date.now()) return cached.role;
    }
    this.cache.delete(key);

    const role = await this.fetchRole(boardId, userId);
    if (role !== null) {
      // Entries are tiny and short-lived; clearing now and then keeps the map from growing without bound.
      if (this.cache.size >= 10_000) this.cache.clear();
      this.cache.set(key, { role, expiresAt: Date.now() + this.options.cacheMs });
    }
    return role;
  }

  private async fetchRole(boardId: string, userId: string): Promise<Role | null> {
    const url = `${this.apiInternalUrl}/internal/boards/${encodeURIComponent(boardId)}/members/${encodeURIComponent(userId)}/role`;
    const { attempts, attemptTimeoutMs, backoffMs, totalTimeoutMs } = this.options;
    const deadline = Date.now() + totalTimeoutMs;
    let lastProblem = "no attempt made";

    for (let attempt = 1; attempt <= attempts; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      const outcome = await this.askOnce(url, Math.min(attemptTimeoutMs, remaining));
      if (outcome.done) return outcome.role;
      lastProblem = outcome.problem;
      const wait = Math.min(backoffMs * attempt, deadline - Date.now());
      if (attempt < attempts && wait > 0) await sleep(wait);
    }
    throw new Error(`Role check unavailable after ${attempts} attempts: ${lastProblem}`);
  }

  /** One request. Transport errors and 5xx are "not done" (worth retrying); other failures throw. */
  private async askOnce(
    url: string,
    timeoutMs: number,
  ): Promise<{ done: true; role: Role | null } | { done: false; problem: string }> {
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { "X-Internal-Secret": this.internalSecret },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      return { done: false, problem: describeFetchError(error) };
    }
    if (response.status === 404) return { done: true, role: null };
    if (response.ok) return { done: true, role: await readRole(response) };
    // Free the connection; the body of an error answer is not needed.
    await response.body?.cancel().catch(() => undefined);
    if (response.status < 500) throw new Error(`Role check failed with HTTP ${response.status}`);
    return { done: false, problem: `HTTP ${response.status}` };
  }
}

async function readRole(response: Response): Promise<Role> {
  const body = (await response.json()) as { role?: unknown };
  if (!ROLES.includes(body.role as Role)) throw new Error(`Role check returned an unknown role: ${String(body.role)}`);
  return body.role as Role;
}

/** fetch() hides the reason (e.g. ECONNREFUSED) in `cause`. */
function describeFetchError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = (error as { cause?: unknown }).cause;
  if (cause instanceof AggregateError) return cause.errors.map(describeFetchError).join("; ");
  if (cause instanceof Error) return `${error.message} (${(cause as { code?: string }).code ?? cause.message})`;
  return error.message || error.name;
}

/**
 * Why a WebSocket was refused. The client treats `invalid-token` and `no-access` as final; `unavailable`
 * (the role could not be checked, e.g. while the API restarts) means "try again shortly".
 */
export type AccessDeniedReason = "invalid-token" | "no-access" | "unavailable";

/**
 * A rejection whose `reason` Hocuspocus sends to the client in its permission-denied message.
 * It has no message on purpose: Hocuspocus prints every rejection with a message as an error with a
 * stack trace, but a denied connection is an expected event, so we log one line ourselves instead.
 */
export class AccessDenied extends Error {
  constructor(readonly reason: AccessDeniedReason) {
    super();
  }
}

/**
 * The Hocuspocus `onAuthenticate` logic: a valid token and at least viewer access are required.
 * Commenters and viewers get a read-only connection, so the server drops any document change they send.
 */
export async function authenticateConnection(
  request: { token: string; documentName: string; connectionConfig: { readOnly: boolean } },
  jwtSecret: string,
  roleChecker: RoleChecker,
): Promise<ConnectionContext> {
  let user: AuthenticatedUser;
  try {
    user = await verifyToken(request.token, jwtSecret);
  } catch (error) {
    console.warn(`WebSocket rejected for board ${request.documentName}: invalid token (${(error as Error).message})`);
    throw new AccessDenied("invalid-token");
  }
  // Document names are board ids; anything else cannot be a board.
  let role: Role | null = null;
  if (isUuid(request.documentName)) {
    try {
      role = await roleChecker.getRole(request.documentName, user.userId);
    } catch (error) {
      console.warn(`WebSocket rejected for board ${request.documentName}: ${(error as Error).message}`);
      throw new AccessDenied("unavailable");
    }
  }
  if (role === null) {
    console.warn(`WebSocket rejected: user ${user.userId} has no access to board ${request.documentName}`);
    throw new AccessDenied("no-access");
  }
  request.connectionConfig.readOnly = !canEdit(role);
  return { ...user, role };
}
