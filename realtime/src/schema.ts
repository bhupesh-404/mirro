import * as Y from "yjs";
import { BadRequestError } from "./errors.js";

/**
 * The board object schema from contract section 4: field types, defaults per object type,
 * validation of caller input, and conversion between the JSON form and the Y.Map form.
 */

/** Every object type with its values on create. `contracts/shape-defaults.json` has the same table; a test compares them. */
const TYPE_DEFAULTS = {
  sticky: { w: 200, h: 200, fill: "#FFE58F", stroke: "#E0C35C", fontSize: 18 },
  rect: { w: 160, h: 100, fill: "#FFFFFF", stroke: "#1F2937", fontSize: 16 },
  ellipse: { w: 160, h: 100, fill: "#FFFFFF", stroke: "#1F2937", fontSize: 16 },
  text: { w: 240, h: 40, fill: "transparent", stroke: "transparent", fontSize: 18 },
  connector: { w: 120, h: 0, fill: "transparent", stroke: "#1F2937", fontSize: 16 },
  frame: { w: 640, h: 420, fill: "#F8FAFC", stroke: "#94A3B8", fontSize: 20 },
};

export type ObjectType = keyof typeof TYPE_DEFAULTS;
export const OBJECT_TYPES = Object.keys(TYPE_DEFAULTS) as ObjectType[];

/** Every stored value is one of these; `text` is kept as a Y.Text but read and written as a string. */
export type FieldValue = string | number | boolean | null;

/** JSON form of an object: all keys of its Y.Map, with `text` as a plain string. */
export type BoardObject = Record<string, FieldValue> & { id: string; type: ObjectType };

/** Validated caller input for a new object. `id` is optional: the engine generates one when absent. */
export type NewObjectFields = Record<string, FieldValue> & { type: ObjectType; id?: string };

export type ObjectMap = Y.Map<unknown>;

type FieldKind = "type" | "id" | "number" | "string" | "stringOrNull";

/** Core keys in the order they appear in JSON output. Extra keys follow, sorted by name. */
const CORE_FIELDS = new Map<string, FieldKind>([
  ["id", "id"],
  ["type", "type"],
  ["x", "number"],
  ["y", "number"],
  ["w", "number"],
  ["h", "number"],
  ["text", "string"],
  ["fill", "string"],
  ["stroke", "string"],
  ["fontSize", "number"],
  ["z", "number"],
  ["frameId", "stringOrNull"],
  ["from", "stringOrNull"],
  ["to", "stringOrNull"],
  ["createdBy", "string"],
  ["createdAt", "number"],
  ["updatedAt", "number"],
]);

/** Set by the engine; callers may send them (e.g. a copied object) but they are ignored. */
const ENGINE_FIELDS = new Set(["createdBy", "createdAt", "updatedAt"]);

const EXTRA_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,40}$/;
const OBJECT_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function defaultFields(type: ObjectType): Record<string, FieldValue> {
  return { x: 0, y: 0, ...TYPE_DEFAULTS[type], text: "", frameId: null, from: null, to: null };
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseNewObject(input: unknown): NewObjectFields {
  const fields = parseFields(input, "object", true);
  if (fields.type === undefined) {
    throw new BadRequestError('Field "type" is required');
  }
  return fields as NewObjectFields;
}

/** A patch may change any field except `id`, `createdBy`, `createdAt` (and `updatedAt`, which the engine sets). */
export function parsePatch(input: unknown): Record<string, FieldValue> {
  return parseFields(input, "patch", false);
}

function parseFields(input: unknown, what: string, allowId: boolean): Record<string, FieldValue> {
  if (!isPlainObject(input)) {
    throw new BadRequestError(`The ${what} must be a JSON object`);
  }
  const fields: Record<string, FieldValue> = {};
  for (const [key, value] of Object.entries(input)) {
    if (ENGINE_FIELDS.has(key) || (key === "id" && !allowId)) continue;
    const kind = CORE_FIELDS.get(key);
    if (kind !== undefined) {
      checkCoreField(key, kind, value);
    } else {
      checkExtraField(key, value);
    }
    fields[key] = value as FieldValue;
  }
  return fields;
}

/**
 * Value limits for caller input. They keep coordinates in a range the canvas can draw and z-order arithmetic
 * exact (`max z + 1` must be a new, larger number). References (`frameId`, `from`, `to`) are not checked
 * against the board: concurrent writers may create the referenced object a moment later.
 */
const NUMBER_RANGES = new Map<string, readonly [number, number]>([
  ["x", [-1e7, 1e7]],
  ["y", [-1e7, 1e7]],
  ["w", [-1e7, 1e7]],
  ["h", [-1e7, 1e7]],
  ["z", [-1e12, 1e12]],
  ["fontSize", [1, 1000]],
]);

/** Longest `text`, in characters (Unicode code points). */
export const MAX_TEXT_LENGTH = 20_000;

function checkCoreField(key: string, kind: FieldKind, value: unknown): void {
  if (!matchesKind(kind, value)) {
    throw new BadRequestError(`Field "${key}" must be ${describeKind(kind)}`);
  }
  const range = NUMBER_RANGES.get(key);
  if (range && ((value as number) < range[0] || (value as number) > range[1])) {
    throw new BadRequestError(`Field "${key}" must be a number from ${range[0]} to ${range[1]}`);
  }
  if (key === "text" && characterCount(value as string) > MAX_TEXT_LENGTH) {
    throw new BadRequestError(`Field "text" must be at most ${MAX_TEXT_LENGTH} characters`);
  }
}

function characterCount(text: string): number {
  // A string has at least as many UTF-16 units as code points, so short strings need no counting.
  if (text.length <= MAX_TEXT_LENGTH) return text.length;
  let count = 0;
  for (const _ of text) count++;
  return count;
}

function matchesKind(kind: FieldKind, value: unknown): boolean {
  switch (kind) {
    case "type":
      return OBJECT_TYPES.includes(value as ObjectType);
    case "id":
      return typeof value === "string" && OBJECT_ID.test(value);
    case "number":
      return isFiniteNumber(value);
    case "string":
      return typeof value === "string";
    case "stringOrNull":
      return value === null || typeof value === "string";
  }
}

function checkExtraField(key: string, value: unknown): void {
  if (!EXTRA_KEY.test(key)) {
    throw new BadRequestError(`Unknown field "${key}": extra field names must match ${EXTRA_KEY.source}`);
  }
  const valid = value === null || typeof value === "string" || typeof value === "boolean" || isFiniteNumber(value);
  if (!valid) {
    throw new BadRequestError(`Field "${key}" must be a string, number, boolean or null`);
  }
}

function describeKind(kind: FieldKind): string {
  switch (kind) {
    case "type":
      return `one of ${OBJECT_TYPES.join(", ")}`;
    case "id":
      return "1-64 characters from A-Z, a-z, 0-9, _ and -";
    case "number":
      return "a number";
    case "string":
      return "a string";
    case "stringOrNull":
      return "a string or null";
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function readField(map: ObjectMap, key: string): FieldValue {
  const value = map.get(key);
  return value instanceof Y.Text ? value.toString() : (value as FieldValue);
}

/**
 * Writes one field and reports whether anything changed. `text` replaces the whole content of the
 * object's Y.Text (the contract's REST rule); unchanged values are not rewritten, so they create no update.
 */
export function writeField(map: ObjectMap, key: string, value: FieldValue): boolean {
  if (key === "text") {
    const text = value === null ? "" : String(value);
    const current = map.get("text");
    if (current instanceof Y.Text) {
      if (current.toString() === text) return false;
      current.delete(0, current.length);
      current.insert(0, text);
      return true;
    }
    map.set("text", new Y.Text(text));
    return true;
  }
  if (map.has(key) && map.get(key) === value) return false;
  map.set(key, value);
  return true;
}

export function objectToJson(id: string, map: ObjectMap): BoardObject {
  const json: Record<string, FieldValue> = { id };
  for (const key of CORE_FIELDS.keys()) {
    if (key !== "id" && map.has(key)) json[key] = readField(map, key);
  }
  const extraKeys = [...map.keys()].filter((key) => !CORE_FIELDS.has(key)).sort();
  for (const key of extraKeys) json[key] = readField(map, key);
  return json as BoardObject;
}

export function objectFromJson(json: Record<string, FieldValue>): ObjectMap {
  const map = new Y.Map<unknown>();
  for (const [key, value] of Object.entries(json)) {
    map.set(key, key === "text" ? new Y.Text(value === null ? "" : String(value)) : value);
  }
  return map;
}
