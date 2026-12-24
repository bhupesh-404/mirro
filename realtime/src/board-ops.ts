import { nanoid } from "nanoid";
import * as Y from "yjs";
import { ConflictError, NotFoundError } from "./errors.js";
import {
  type BoardObject,
  defaultFields,
  type FieldValue,
  type NewObjectFields,
  objectFromJson,
  type ObjectMap,
  objectToJson,
  parseNewObject,
  parsePatch,
  writeField,
} from "./schema.js";

/**
 * Board operations on a Y.Doc. The exported create/patch/delete functions validate first and then make
 * all their changes in one `doc.transact(fn, origin)`, so each call is one update for every client.
 * The lower-level helpers (insert/apply/remove) do not open a transaction themselves; callers such as the
 * AI and restore code run several of them inside their own single transaction.
 */

export function objectsMap(doc: Y.Doc): Y.Map<ObjectMap> {
  return doc.getMap<ObjectMap>("objects");
}

/** All objects as JSON, sorted by `z`, then `id`. */
export function listObjects(doc: Y.Doc): BoardObject[] {
  const objects: BoardObject[] = [];
  objectsMap(doc).forEach((map, id) => {
    if (map instanceof Y.Map) objects.push(objectToJson(id, map));
  });
  return objects.sort(byStackingOrder);
}

function byStackingOrder(a: BoardObject, b: BoardObject): number {
  const byZ = zOf(a) - zOf(b);
  if (byZ !== 0) return byZ;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function zOf(object: BoardObject): number {
  return typeof object.z === "number" ? object.z : 0;
}

export function getObject(doc: Y.Doc, id: string): BoardObject | null {
  const map = objectsMap(doc).get(id);
  return map instanceof Y.Map ? objectToJson(id, map) : null;
}

export function createObject(doc: Y.Doc, input: unknown, createdBy: string, origin: string): string {
  const fields = parseNewObject(input);
  assertIdIsFree(doc, fields.id);
  let id = "";
  doc.transact(() => {
    id = insertNewObject(doc, fields, createdBy, Date.now());
  }, origin);
  return id;
}

export function patchObject(doc: Y.Doc, id: string, input: unknown, origin: string): BoardObject {
  const patch = parsePatch(input);
  const map = requireObject(doc, id);
  doc.transact(() => {
    applyPatch(map, patch, Date.now());
  }, origin);
  return objectToJson(id, map);
}

/** Deletes the object and every connector attached to it. Returns the ids that were deleted. */
export function deleteObject(doc: Y.Doc, id: string, origin: string): string[] {
  requireObject(doc, id);
  let removed: BoardObject[] = [];
  doc.transact(() => {
    removed = removeWithConnectors(doc, id);
  }, origin);
  return removed.map((object) => object.id);
}

export function requireObject(doc: Y.Doc, id: string): ObjectMap {
  const map = objectsMap(doc).get(id);
  if (!(map instanceof Y.Map)) throw new NotFoundError(`Object ${id} not found`);
  return map;
}

export function assertIdIsFree(doc: Y.Doc, id: string | undefined): void {
  if (id !== undefined && objectsMap(doc).has(id)) {
    throw new ConflictError(`Object ${id} already exists`);
  }
}

/** Adds a new object with defaults filled in; a new object goes on top (`z` = current max + 1). */
export function insertNewObject(doc: Y.Doc, fields: NewObjectFields, createdBy: string, now: number): string {
  const id = fields.id ?? nanoid();
  const z = typeof fields.z === "number" ? fields.z : maxZ(doc) + 1;
  insertObject(doc, {
    ...defaultFields(fields.type),
    ...fields,
    id,
    z,
    createdBy,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

/** Stores an object exactly as given (used to re-create objects from undo data or a snapshot). */
export function insertObject(doc: Y.Doc, object: Record<string, FieldValue> & { id: string }): void {
  objectsMap(doc).set(object.id, objectFromJson(object));
}

/** Writes the patch and bumps `updatedAt` when something changed. Returns the changed keys. */
export function applyPatch(map: ObjectMap, patch: Record<string, FieldValue>, now: number): string[] {
  const changed = Object.entries(patch)
    .filter(([key, value]) => writeField(map, key, value))
    .map(([key]) => key);
  if (changed.length > 0) map.set("updatedAt", now);
  return changed;
}

/**
 * Removes an object and the connectors whose `from`/`to` point at it. Returns their JSON as it was.
 * Entries of `objects` that are not maps (a misbehaving client could write one) are not objects and are skipped.
 */
export function removeWithConnectors(doc: Y.Doc, id: string): BoardObject[] {
  const objects = objectsMap(doc);
  const removed: BoardObject[] = [];
  objects.forEach((map, key) => {
    if (!(map instanceof Y.Map)) return;
    const isTarget = key === id;
    const isAttached = map.get("type") === "connector" && (map.get("from") === id || map.get("to") === id);
    if (isTarget || isAttached) removed.push(objectToJson(key, map));
  });
  for (const object of removed) objects.delete(object.id);
  return removed;
}

function maxZ(doc: Y.Doc): number {
  let max = 0;
  objectsMap(doc).forEach((map) => {
    if (!(map instanceof Y.Map)) return;
    const z = map.get("z");
    if (typeof z === "number" && z > max) max = z;
  });
  return max;
}
