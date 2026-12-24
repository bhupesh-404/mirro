import * as Y from "yjs";
import {
  applyPatch,
  insertNewObject,
  insertObject,
  objectsMap,
  removeWithConnectors,
} from "./board-ops.js";
import { BadRequestError, UndoUnavailableError } from "./errors.js";
import {
  type BoardObject,
  type FieldValue,
  isPlainObject,
  type NewObjectFields,
  parseNewObject,
  parsePatch,
  readField,
  writeField,
} from "./schema.js";

/**
 * AI results (contract section 7). Each job is applied as exactly one transaction with origin `ai:<jobId>`.
 *
 * Undo has two paths:
 *  1. While the document stays in memory, a Y.UndoManager that tracks only `ai:<jobId>` reverts the job.
 *     Yjs undo only touches the items that transaction created or deleted, so later human edits survive.
 *  2. After a restart the manager is gone, so `undoData` (returned by apply, stored by the worker) is
 *     replayed in one transaction with origin `ai-undo:<jobId>`, reverting only fields still equal to `after`.
 * A second undo of the same job on the same document is a no-op. With neither a manager nor undoData the
 * undo is refused with 409 `undo_unavailable`.
 */

export type AiOperation =
  | { op: "create"; object: NewObjectFields }
  | { op: "update"; id: string; patch: Record<string, FieldValue> }
  | { op: "delete"; id: string };

export interface FieldChange {
  before: FieldValue;
  after: FieldValue;
}

export interface UndoData {
  created: string[];
  updated: Record<string, Record<string, FieldChange>>;
  deleted: Record<string, BoardObject>;
}

export interface AiApplyResult {
  created: string[];
  updated: string[];
  deleted: string[];
  undoData: UndoData;
}

export const AI_CREATED_BY = "ai";

/** Undo managers kept per document; the oldest is dropped beyond this many jobs. */
const MAX_MANAGERS_PER_DOC = 50;

/**
 * Keyed by document instance. When Hocuspocus unloads a document it destroys the Y.Doc, which destroys its
 * undo managers (Y.UndoManager listens for that), and the WeakMap entry goes away with the document.
 * A document loaded again is a new instance with no managers, so undo then uses undoData.
 */
const undoManagers = new WeakMap<Y.Doc, Map<string, Y.UndoManager>>();

export function applyAiOperations(doc: Y.Doc, jobId: string, input: unknown): AiApplyResult {
  const operations = parseOperations(doc, input);
  const recorder = new ChangeRecorder();
  const now = Date.now();

  // The manager must exist before the transaction, or it would not capture it.
  rememberUndoManager(doc, jobId);
  doc.transact(() => {
    for (const operation of operations) applyOperation(doc, operation, recorder, now);
  }, `ai:${jobId}`);

  return recorder.result();
}

/**
 * Jobs already undone on a document instance. A repeated undo of one of them (a double click, a retried
 * request) changes nothing: replaying undoData again could re-create objects people deleted since.
 */
const undoneJobs = new WeakMap<Y.Doc, Set<string>>();
const MAX_UNDONE_JOBS_PER_DOC = 1_000;

export type UndoPath = "manager" | "undoData" | "already-undone";

/**
 * Undoes one AI job and returns which path was used, so callers and tests can tell them apart.
 * Throws UndoUnavailableError (409) when this document has no undo manager for the job and the caller sent
 * no undoData (or an empty one): then nothing records what the job changed.
 */
export function undoAi(doc: Y.Doc, jobId: string, undoData: unknown): UndoPath {
  if (undoneJobs.get(doc)?.has(jobId)) return "already-undone";
  const managers = undoManagers.get(doc);
  const manager = managers?.get(jobId);
  if (managers && manager) {
    manager.undo();
    manager.destroy();
    managers.delete(jobId);
    rememberUndone(doc, jobId);
    return "manager";
  }
  if (isEmptyUndoData(undoData)) {
    throw new UndoUnavailableError(
      `Nothing records what AI job ${jobId} changed on this board (no undo history in memory and no undoData)`,
    );
  }
  const data = parseUndoData(undoData);
  doc.transact(() => replayUndoData(doc, data), `ai-undo:${jobId}`);
  rememberUndone(doc, jobId);
  return "undoData";
}

function rememberUndone(doc: Y.Doc, jobId: string): void {
  let undone = undoneJobs.get(doc);
  if (!undone) {
    undone = new Set();
    undoneJobs.set(doc, undone);
  }
  undone.add(jobId);
  // Forget the oldest beyond the limit; the API's job status still guards those.
  if (undone.size > MAX_UNDONE_JOBS_PER_DOC) undone.delete(undone.values().next().value!);
}

/** Missing, {}, or {created:[], updated:{}, deleted:{}}. Malformed data is not "empty": it is a 400. */
function isEmptyUndoData(input: unknown): boolean {
  if (input === undefined || input === null) return true;
  if (!isPlainObject(input)) return false;
  const emptyList = (value: unknown) => value === undefined || (Array.isArray(value) && value.length === 0);
  const emptyRecord = (value: unknown) =>
    value === undefined || (isPlainObject(value) && Object.keys(value).length === 0);
  return emptyList(input.created) && emptyRecord(input.updated) && emptyRecord(input.deleted);
}

function rememberUndoManager(doc: Y.Doc, jobId: string): void {
  let managers = undoManagers.get(doc);
  if (!managers) {
    managers = new Map();
    undoManagers.set(doc, managers);
  }
  managers.get(jobId)?.destroy();
  managers.set(
    jobId,
    // captureTimeout 0: never merge this job's transaction with another one into a single undo step.
    new Y.UndoManager(objectsMap(doc), { trackedOrigins: new Set([`ai:${jobId}`]), captureTimeout: 0 }),
  );
  if (managers.size > MAX_MANAGERS_PER_DOC) {
    const [oldestJobId, oldest] = managers.entries().next().value!;
    oldest.destroy();
    managers.delete(oldestJobId);
  }
}

function applyOperation(doc: Y.Doc, operation: AiOperation, recorder: ChangeRecorder, now: number): void {
  const objects = objectsMap(doc);
  switch (operation.op) {
    case "create":
      recorder.created(insertNewObject(doc, operation.object, AI_CREATED_BY, now));
      return;
    case "update": {
      // An object the AI saw may have been deleted by a person since; skip it instead of failing the job.
      const map = objects.get(operation.id);
      if (!(map instanceof Y.Map)) return;
      const before = new Map(Object.keys(operation.patch).map((key) => [key, valueOrNull(map, key)]));
      for (const key of applyPatch(map, operation.patch, now)) {
        recorder.updated(operation.id, key, before.get(key) ?? null, readField(map, key));
      }
      return;
    }
    case "delete":
      if (!(objects.get(operation.id) instanceof Y.Map)) return;
      for (const removed of removeWithConnectors(doc, operation.id)) recorder.deleted(removed);
      return;
  }
}

function valueOrNull(map: Y.Map<unknown>, key: string): FieldValue {
  return map.has(key) ? readField(map, key) : null;
}

/**
 * Validates the whole list before anything is written: Yjs does not roll back a transaction that throws
 * half way, so a bad operation must be rejected up front.
 */
function parseOperations(doc: Y.Doc, input: unknown): AiOperation[] {
  if (!Array.isArray(input)) throw new BadRequestError("operations must be an array");
  const newIds = new Set<string>();
  return input.map((raw, index): AiOperation => {
    if (!isPlainObject(raw)) throw new BadRequestError(`operations[${index}] must be an object`);
    switch (raw.op) {
      case "create": {
        const object = parseNewObject(raw.object);
        if (object.id !== undefined) {
          if (objectsMap(doc).has(object.id) || newIds.has(object.id)) {
            throw new BadRequestError(`operations[${index}]: object id ${object.id} is already used`);
          }
          newIds.add(object.id);
        }
        return { op: "create", object };
      }
      case "update":
        return { op: "update", id: requireId(raw.id, index), patch: parsePatch(raw.patch) };
      case "delete":
        return { op: "delete", id: requireId(raw.id, index) };
      default:
        throw new BadRequestError(`operations[${index}].op must be create, update or delete`);
    }
  });
}

function requireId(id: unknown, index: number): string {
  if (typeof id !== "string" || id === "") throw new BadRequestError(`operations[${index}].id must be a string`);
  return id;
}

/** Fallback undo: delete what the job created, revert fields nobody changed since, re-create what it deleted. */
function replayUndoData(doc: Y.Doc, data: UndoData): void {
  const objects = objectsMap(doc);
  const now = Date.now();
  for (const id of data.created) {
    if (objects.has(id)) removeWithConnectors(doc, id);
  }
  for (const [id, fields] of Object.entries(data.updated)) {
    const map = objects.get(id);
    if (!(map instanceof Y.Map)) continue;
    let changed = false;
    for (const [key, change] of Object.entries(fields)) {
      if (valueOrNull(map, key) === change.after) changed = writeField(map, key, change.before) || changed;
    }
    if (changed) map.set("updatedAt", now);
  }
  for (const [id, object] of Object.entries(data.deleted)) {
    if (!(objects.get(id) instanceof Y.Map)) insertObject(doc, { ...object, id });
  }
}

function parseUndoData(input: unknown): UndoData {
  const valid =
    isPlainObject(input) &&
    Array.isArray(input.created) &&
    input.created.every((id) => typeof id === "string") &&
    isPlainObject(input.updated) &&
    Object.values(input.updated).every(
      (fields) => isPlainObject(fields) && Object.values(fields).every((change) => isPlainObject(change)),
    ) &&
    isPlainObject(input.deleted) &&
    Object.values(input.deleted).every((object) => isPlainObject(object));
  if (!valid) throw new BadRequestError("undoData must look like {created:[], updated:{}, deleted:{}}");
  return input as unknown as UndoData;
}

/**
 * Builds undoData while the operations run. Several operations of one job can touch the same object,
 * so this keeps the first `before` and the last `after`, and folds create/update/delete combinations
 * into what undo actually needs.
 */
class ChangeRecorder {
  private readonly createdIds: string[] = [];
  private readonly updates = new Map<string, Map<string, FieldChange>>();
  private readonly deletions = new Map<string, BoardObject>();

  created(id: string): void {
    this.createdIds.push(id);
  }

  updated(id: string, key: string, before: FieldValue, after: FieldValue): void {
    // Undo deletes an object this job created, so its field changes need no record.
    if (this.createdIds.includes(id)) return;
    const fields = this.updates.get(id) ?? new Map<string, FieldChange>();
    const first = fields.has(key) ? fields.get(key)!.before : before;
    if (first === after) {
      fields.delete(key);
    } else {
      fields.set(key, { before: first, after });
    }
    if (fields.size > 0) this.updates.set(id, fields);
    else this.updates.delete(id);
  }

  deleted(object: BoardObject): void {
    const createdIndex = this.createdIds.indexOf(object.id);
    if (createdIndex !== -1) {
      this.createdIds.splice(createdIndex, 1);
      return;
    }
    // Store the object as it was before this job changed it.
    const original: BoardObject = { ...object };
    for (const [key, change] of this.updates.get(object.id) ?? []) original[key] = change.before;
    this.updates.delete(object.id);
    this.deletions.set(object.id, original);
  }

  result(): AiApplyResult {
    const updated: UndoData["updated"] = {};
    for (const [id, fields] of this.updates) updated[id] = Object.fromEntries(fields);
    const deleted = Object.fromEntries(this.deletions);
    return {
      created: [...this.createdIds],
      updated: Object.keys(updated),
      deleted: Object.keys(deleted),
      undoData: { created: [...this.createdIds], updated, deleted },
    };
  }
}
