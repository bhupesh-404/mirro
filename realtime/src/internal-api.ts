import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Document } from "@hocuspocus/server";
import { applyAiOperations, undoAi } from "./ai-undo.js";
import { isUuid } from "./auth.js";
import { createObject, deleteObject, listObjects, patchObject } from "./board-ops.js";
import type { DocumentLeases } from "./document-leases.js";
import { BadRequestError, BoardGoneError, HttpError, NotFoundError } from "./errors.js";
import type { BoardPersistence } from "./persistence.js";
import { isPlainObject } from "./schema.js";
import { createVersion, restoreVersion } from "./versions.js";

/**
 * Internal HTTP API for the Java services (contract section 7). Never exposed publicly; every request
 * must carry `X-Internal-Secret`. Writes go straight into the live document, so connected browsers see
 * them at once and they are saved like browser edits.
 */

export interface InternalApiDeps {
  internalSecret: string;
  leases: DocumentLeases;
  persistence: BoardPersistence;
  /** Closes a deleted board's connections and unloads it without saving (server.ts). */
  dropBoard(boardId: string): Promise<void>;
}

interface RouteInput {
  params: string[];
  body: Record<string, unknown>;
  deps: InternalApiDeps;
}

interface Reply {
  status: number;
  body?: unknown;
}

type Handler = (input: RouteInput) => Promise<Reply>;

const MAX_BODY_BYTES = 10 * 1024 * 1024;

const routes: Array<{ method: string; path: RegExp; handler: Handler }> = [
  { method: "GET", path: /^\/internal\/health$/, handler: async () => ok({ status: "ok" }) },
  { method: "DELETE", path: boardPath(""), handler: deleteBoardRoute },
  { method: "GET", path: boardPath("/objects"), handler: listObjectsRoute },
  { method: "POST", path: boardPath("/objects"), handler: createObjectRoute },
  { method: "PATCH", path: boardPath("/objects/([^/]+)"), handler: patchObjectRoute },
  { method: "DELETE", path: boardPath("/objects/([^/]+)"), handler: deleteObjectRoute },
  { method: "POST", path: boardPath("/ai/apply"), handler: applyAiRoute },
  { method: "POST", path: boardPath("/ai/undo"), handler: undoAiRoute },
  { method: "POST", path: boardPath("/versions"), handler: createVersionRoute },
  { method: "POST", path: boardPath("/versions/([^/]+)/restore"), handler: restoreVersionRoute },
  { method: "POST", path: boardPath("/compact"), handler: compactRoute },
];

export function createInternalApi(deps: InternalApiDeps): Server {
  return createServer((req, res) => {
    handle(req, res, deps).catch((error) => {
      console.error("Internal API failure:", error);
      res.destroy();
    });
  });
}

async function handle(req: IncomingMessage, res: ServerResponse, deps: InternalApiDeps): Promise<void> {
  let reply: Reply;
  try {
    reply = await route(req, deps);
  } catch (error) {
    reply = errorReply(error);
  }
  if (reply.body === undefined) {
    res.writeHead(reply.status).end();
  } else {
    res.writeHead(reply.status, { "Content-Type": "application/json" }).end(JSON.stringify(reply.body));
  }
}

async function route(req: IncomingMessage, deps: InternalApiDeps): Promise<Reply> {
  if (!hasValidSecret(req.headers["x-internal-secret"], deps.internalSecret)) {
    throw new HttpError(401, "unauthorized", "Missing or wrong X-Internal-Secret header");
  }
  const path = new URL(req.url ?? "/", "http://internal").pathname;
  for (const candidate of routes) {
    const match = candidate.method === req.method ? candidate.path.exec(path) : null;
    if (match) {
      const params = match.slice(1).map(decodePathParam);
      const body = req.method === "GET" ? {} : await readJsonBody(req);
      return candidate.handler({ params, body, deps });
    }
  }
  throw new NotFoundError(`No route for ${req.method} ${path}`);
}

function boardPath(rest: string): RegExp {
  return new RegExp(`^/internal/boards/([^/]+)${rest}$`);
}

function decodePathParam(param: string): string {
  try {
    return decodeURIComponent(param);
  } catch {
    throw new BadRequestError(`Malformed path segment "${param}"`);
  }
}

function errorReply(error: unknown): Reply {
  if (error instanceof HttpError) {
    return { status: error.status, body: { error: error.code, message: error.message } };
  }
  console.error("Internal API error:", error);
  return { status: 500, body: { error: "internal_error", message: "Internal error" } };
}

/** Compares digests so the check takes the same time whatever the header contains. */
function hasValidSecret(header: string | string[] | undefined, secret: string): boolean {
  if (typeof header !== "string") return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header), digest(secret));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new BadRequestError("Request body is too large");
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (text === "") return {};
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new BadRequestError("Request body is not valid JSON");
  }
  if (!isPlainObject(body)) throw new BadRequestError("Request body must be a JSON object");
  return body;
}

// ---- Routes ----

/**
 * The API calls this before it deletes the board row. 204 whether or not the board is loaded here; the
 * other engine copy, which gets no call, finds out when its next save hits the deleted row.
 */
async function deleteBoardRoute({ params, deps }: RouteInput): Promise<Reply> {
  if (!isUuid(params[0])) throw new NotFoundError(`Board ${params[0]} not found`);
  await deps.dropBoard(params[0]);
  return { status: 204 };
}

async function listObjectsRoute({ params, deps }: RouteInput): Promise<Reply> {
  const doc = await openBoard(deps, params[0]);
  return ok({ objects: listObjects(doc) });
}

async function createObjectRoute({ params, body, deps }: RouteInput): Promise<Reply> {
  const userId = requireString(body, "userId");
  const doc = await openBoard(deps, params[0]);
  return saved(deps, params[0], ok({ id: createObject(doc, body.object, userId, `rest:${userId}`) }));
}

async function patchObjectRoute({ params, body, deps }: RouteInput): Promise<Reply> {
  const userId = requireString(body, "userId");
  const doc = await openBoard(deps, params[0]);
  return saved(deps, params[0], ok({ object: patchObject(doc, params[1], body.patch, `rest:${userId}`) }));
}

async function deleteObjectRoute({ params, body, deps }: RouteInput): Promise<Reply> {
  const userId = requireString(body, "userId");
  const doc = await openBoard(deps, params[0]);
  deleteObject(doc, params[1], `rest:${userId}`);
  return saved(deps, params[0], { status: 204 });
}

async function applyAiRoute({ params, body, deps }: RouteInput): Promise<Reply> {
  const jobId = requireString(body, "jobId");
  const doc = await openBoard(deps, params[0]);
  return saved(deps, params[0], ok(applyAiOperations(doc, jobId, body.operations)));
}

/** A repeated undo of the same job answers {undone:true} again without changing anything. */
async function undoAiRoute({ params, body, deps }: RouteInput): Promise<Reply> {
  const jobId = requireString(body, "jobId");
  const doc = await openBoard(deps, params[0]);
  undoAi(doc, jobId, body.undoData);
  return saved(deps, params[0], ok({ undone: true }));
}

async function createVersionRoute({ params, body, deps }: RouteInput): Promise<Reply> {
  const userId = requireUserUuid(body);
  const label = optionalLabel(body.label);
  await openBoard(deps, params[0]);
  return ok({ id: await createVersion(deps.persistence, params[0], userId, label) });
}

async function restoreVersionRoute({ params, body, deps }: RouteInput): Promise<Reply> {
  const userId = requireUserUuid(body);
  const versionId = /^\d+$/.test(params[1]) ? Number(params[1]) : Number.NaN;
  if (!Number.isSafeInteger(versionId)) throw new NotFoundError(`Version ${params[1]} not found`);
  const doc = await openBoard(deps, params[0]);
  await restoreVersion(deps.persistence, params[0], doc, versionId, userId);
  return saved(deps, params[0], ok({ restored: true }));
}

async function compactRoute({ params, deps }: RouteInput): Promise<Reply> {
  await openBoard(deps, params[0]);
  return ok({ snapshotId: await deps.persistence.compact(params[0]) });
}

// ---- Helpers ----

function ok(body: unknown): Reply {
  return { status: 200, body };
}

/**
 * Writes the board's recorded updates before a write is acknowledged, so a crash right after the reply
 * cannot lose it. Concurrent writes share one queued save (see BoardPersistence.savePending), so a burst
 * of requests costs a few rows, not one each. If the save fails, the change is still live for every
 * browser and stays in memory until a retry stores it (it is never unloaded unsaved), so the call still
 * succeeds: failing it would make the caller retry and apply the change twice. The exception is a deleted
 * board: the change is dropped with it and the call answers 404.
 */
async function saved(deps: InternalApiDeps, boardId: string, reply: Reply): Promise<Reply> {
  try {
    await deps.persistence.savePending(boardId);
  } catch (error) {
    // The board was deleted: the change was dropped with it, so say so (404).
    if (error instanceof BoardGoneError) throw error;
    console.error(`Board ${boardId}: change applied but not saved yet; it is retried:`, error);
  }
  return reply;
}

/** Board ids are UUIDs (the database column type); anything else cannot exist. */
function openBoard(deps: InternalApiDeps, boardId: string): Promise<Document> {
  if (!isUuid(boardId)) throw new NotFoundError(`Board ${boardId} not found`);
  return deps.leases.acquire(boardId);
}

function requireString(body: Record<string, unknown>, field: string): string {
  const value = body[field];
  if (typeof value !== "string" || value === "") throw new BadRequestError(`"${field}" is required`);
  return value;
}

/** Version rows store the author in a uuid column. */
function requireUserUuid(body: Record<string, unknown>): string {
  const userId = requireString(body, "userId");
  if (!isUuid(userId)) throw new BadRequestError('"userId" must be a UUID');
  return userId;
}

function optionalLabel(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.length > 200) {
    throw new BadRequestError('"label" must be a string of at most 200 characters');
  }
  return value.trim() === "" ? null : value.trim();
}
