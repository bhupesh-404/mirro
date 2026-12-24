import * as Y from 'yjs';
import { TYPE_DEFAULTS } from './defaults';
import { OBJECT_TYPES, type BoardObject, type ObjectType } from './types';

/** The `objects` map of a board document: object id -> Y.Map of that object's fields. */
export type ObjectsMap = Y.Map<Y.Map<unknown>>;

export function objectsOf(doc: Y.Doc): ObjectsMap {
  return doc.getMap('objects');
}

const isObjectType = (value: unknown): value is ObjectType => OBJECT_TYPES.includes(value as ObjectType);
const numberOr = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const stringOr = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);
const idOrNull = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** Plain snapshot of one object map, with contract defaults for missing fields. `null` for unknown types. */
export function readObject(id: string, map: Y.Map<unknown>): BoardObject | null {
  const type = map.get('type');
  if (!isObjectType(type)) return null;
  const defaults = TYPE_DEFAULTS[type];
  const text = map.get('text');
  return {
    id,
    type,
    x: numberOr(map.get('x'), 0),
    y: numberOr(map.get('y'), 0),
    w: numberOr(map.get('w'), defaults.w),
    h: numberOr(map.get('h'), defaults.h),
    text: text instanceof Y.Text ? text.toString() : stringOr(text, ''),
    fill: stringOr(map.get('fill'), defaults.fill),
    stroke: stringOr(map.get('stroke'), defaults.stroke),
    fontSize: numberOr(map.get('fontSize'), defaults.fontSize),
    z: numberOr(map.get('z'), 0),
    frameId: idOrNull(map.get('frameId')),
    from: idOrNull(map.get('from')),
    to: idOrNull(map.get('to')),
    createdBy: stringOr(map.get('createdBy'), ''),
    createdAt: numberOr(map.get('createdAt'), 0),
    updatedAt: numberOr(map.get('updatedAt'), 0),
  };
}

/** Adds an object to the map, storing `text` as a Y.Text so concurrent typing merges per character. */
export function writeObject(objects: ObjectsMap, object: BoardObject): void {
  const map = new Y.Map<unknown>();
  for (const [key, value] of Object.entries(object)) {
    map.set(key, key === 'text' ? new Y.Text(value as string) : value);
  }
  objects.set(object.id, map);
}
