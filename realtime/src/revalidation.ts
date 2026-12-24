import type { Connection, Hocuspocus } from "@hocuspocus/server";
import { canEdit, type ConnectionContext, type Role, type RoleChecker } from "./auth.js";

/**
 * Access is checked when a WebSocket connects, but a connection can stay open for days. Every `intervalMs`
 * this re-checks every open connection of this engine copy: the token must not have expired, and the role is
 * fetched fresh from the API. A connection whose token expired, whose access was removed, or whose role
 * moved across the edit line (editor <-> viewer/commenter) is closed. The provider then reconnects and
 * authenticates again, so it comes back read-only, read-write, or is refused, as the new role says.
 *
 * Closing the WebSocket (not just the document connection) is what makes the provider reconnect; the web
 * client opens one socket per board, so nothing else is affected.
 */

/** Close code for "your access changed, connect again" (Hocuspocus's "Reset Connection" code). */
export const ACCESS_CHANGED_CLOSE_CODE = 4205;

export type RevalidationOutcome = "kept" | "token-expired" | "access-revoked" | "role-changed";

export class ConnectionRevalidator {
  private timer?: NodeJS.Timeout;
  private running: Promise<number> | undefined;

  constructor(
    private readonly hocuspocus: Hocuspocus,
    private readonly roleChecker: RoleChecker,
    private readonly intervalMs = 15_000,
  ) {}

  start(): void {
    if (this.timer || this.intervalMs <= 0) return;
    this.timer = setInterval(() => {
      this.revalidateAll().catch((error) => console.error("Re-checking connections failed:", error));
    }, this.intervalMs);
    // The re-check must never keep the process alive on its own.
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  /** Re-checks every open connection now; returns how many were closed. Runs are never interleaved. */
  revalidateAll(): Promise<number> {
    this.running ??= this.runOnce().finally(() => (this.running = undefined));
    return this.running;
  }

  private async runOnce(): Promise<number> {
    // One fresh role lookup per board and user per run, however many tabs that user has open.
    const roles = new Map<string, Promise<Role | null>>();
    const checks: Array<Promise<RevalidationOutcome>> = [];
    for (const document of this.hocuspocus.documents.values()) {
      for (const connection of document.getConnections()) {
        checks.push(this.revalidate(document.name, connection, roles));
      }
    }
    const outcomes = await Promise.all(checks);
    return outcomes.filter((outcome) => outcome !== "kept").length;
  }

  private async revalidate(
    boardId: string,
    connection: Connection,
    roles: Map<string, Promise<Role | null>>,
  ): Promise<RevalidationOutcome> {
    const context = connection.context as ConnectionContext | undefined;
    if (!context?.userId) return "kept";

    if (context.expiresAt !== null && context.expiresAt <= Date.now()) {
      return closeForReauth(connection, "token-expired");
    }

    const key = `${boardId}/${context.userId}`;
    let lookup = roles.get(key);
    if (!lookup) {
      lookup = this.roleChecker.getRole(boardId, context.userId, { fresh: true });
      roles.set(key, lookup);
    }
    let role: Role | null;
    try {
      role = await lookup;
    } catch (error) {
      // The API is unreachable right now: keep the connection rather than drop every user; check again next run.
      console.warn(`Could not re-check access of user ${context.userId} to board ${boardId}: ${(error as Error).message}`);
      return "kept";
    }
    // The connection may have closed while we waited.
    if (!connection.document.hasConnection(connection)) return "kept";

    if (role === null) return closeForReauth(connection, "access-revoked");
    if (connection.readOnly === canEdit(role)) return closeForReauth(connection, "role-changed");
    context.role = role;
    return "kept";
  }
}

function closeForReauth(connection: Connection, reason: Exclude<RevalidationOutcome, "kept">): RevalidationOutcome {
  const context = connection.context as ConnectionContext;
  console.warn(`Closing WebSocket of user ${context.userId} on board ${connection.document.name}: ${reason}`);
  closeWebSocket(connection, ACCESS_CHANGED_CLOSE_CODE, reason);
  return reason;
}

/**
 * Ends a client connection: from now on nothing it still has queued is applied, the provider gets a close
 * message with `reason`, and the WebSocket is closed with `code` so the provider reconnects.
 */
export function closeWebSocket(connection: Connection, code: number, reason: string): void {
  connection.readOnly = true;
  connection.close({ code, reason });
  connection.webSocket.close(code, reason);
}
