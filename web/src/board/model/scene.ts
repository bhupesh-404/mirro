import { connectorSegment, isFreeConnector, lineGeometry } from './connectors';
import { normalizeRect, rectCenter, rectContainsPoint, rectContainsRect, rectFromPoints, rectsIntersect } from './geometry';
import type { BoardObject, ObjectLookup, ObjectPatch, Point, Rect } from './types';

export type ObjectMap = ReadonlyMap<string, BoardObject>;

export function lookupIn(objects: ObjectMap): ObjectLookup {
  return (id) => objects.get(id);
}

/** World-space box of an object. A connector's box surrounds the line as drawn. */
export function objectBounds(object: BoardObject, lookup: ObjectLookup): Rect {
  if (object.type !== 'connector') return normalizeRect(object);
  const { start, end } = connectorSegment(object, lookup);
  return rectFromPoints(start, end);
}

/** Paint order: frames behind everything else, then by `z`, ties broken by `id` (contract section 4). */
export function compareRenderOrder(a: BoardObject, b: BoardObject): number {
  const layerA = a.type === 'frame' ? 0 : 1;
  const layerB = b.type === 'frame' ? 0 : 1;
  if (layerA !== layerB) return layerA - layerB;
  if (a.z !== b.z) return a.z - b.z;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function sortForRender(objects: Iterable<BoardObject>): BoardObject[] {
  return [...objects].sort(compareRenderOrder);
}

/** Objects worth drawing: those whose box touches `area`, plus any listed in `keep` (selected or being edited). */
export function cullObjects(
  sorted: readonly BoardObject[],
  area: Rect,
  lookup: ObjectLookup,
  keep: ReadonlySet<string>,
): BoardObject[] {
  return sorted.filter((o) => keep.has(o.id) || rectsIntersect(objectBounds(o, lookup), area));
}

/** Topmost object under a world point, ignoring connectors. Frames are painted first, so they only win on empty frame area. */
export function hitTest(sorted: readonly BoardObject[], point: Point): BoardObject | undefined {
  for (let i = sorted.length - 1; i >= 0; i--) {
    const o = sorted[i];
    if (o.type !== 'connector' && rectContainsPoint(normalizeRect(o), point)) return o;
  }
  return undefined;
}

/** Ids picked by a marquee: anything it touches, except frames, which must be fully inside it. */
export function objectsInMarquee(objects: Iterable<BoardObject>, marquee: Rect, lookup: ObjectLookup): string[] {
  const ids: string[] = [];
  for (const o of objects) {
    const bounds = objectBounds(o, lookup);
    const picked = o.type === 'frame' ? rectContainsRect(marquee, bounds) : rectsIntersect(marquee, bounds);
    if (picked) ids.push(o.id);
  }
  return ids;
}

/** The frame an object sits in: the smallest frame containing its centre. Frames and connectors never sit in frames. */
export function frameAt(objects: Iterable<BoardObject>, target: Pick<BoardObject, 'type' | 'x' | 'y' | 'w' | 'h'>): string | null {
  if (target.type === 'frame' || target.type === 'connector') return null;
  const centre = rectCenter(normalizeRect(target));
  let best: BoardObject | null = null;
  for (const o of objects) {
    if (o.type !== 'frame' || !rectContainsPoint(o, centre)) continue;
    if (!best || o.w * o.h < best.w * best.h) best = o;
  }
  return best?.id ?? null;
}

/** `frameId` changes for the given objects after they moved or a frame was drawn or resized around them. */
export function frameMembershipPatches(objects: ObjectMap, ids: Iterable<string>): Array<[string, ObjectPatch]> {
  const frames = [...objects.values()].filter((o) => o.type === 'frame');
  const patches: Array<[string, ObjectPatch]> = [];
  for (const id of ids) {
    const object = objects.get(id);
    if (!object) continue;
    const frameId = frameAt(frames, object);
    if (frameId !== object.frameId) patches.push([id, { frameId }]);
  }
  return patches;
}

/**
 * Everything that moves when `ids` are dragged: the ids themselves plus the contents of any frame among them.
 * A frame's contents are the objects whose `frameId` names it and any object lying fully inside it, so objects
 * placed there through the REST API (which carry no `frameId`) move with it too. A frame carried along by
 * another frame brings its own contents.
 */
export function withFrameContents(ids: readonly string[], objects: ObjectMap, lookup: ObjectLookup = lookupIn(objects)): string[] {
  const moving = new Set(ids.filter((id) => objects.has(id)));
  const pending = [...moving].flatMap((id) => (objects.get(id)?.type === 'frame' ? [objects.get(id)!] : []));
  while (pending.length > 0) {
    const frame = pending.pop()!;
    const area = normalizeRect(frame);
    for (const o of objects.values()) {
      if (moving.has(o.id)) continue;
      if (o.frameId === frame.id || rectContainsRect(area, objectBounds(o, lookup))) {
        moving.add(o.id);
        if (o.type === 'frame') pending.push(o);
      }
    }
  }
  return [...moving];
}

/** Merges per-object patch lists into one patch per object (later lists win on the same field). */
export function mergePatches(...lists: Array<Iterable<readonly [string, ObjectPatch]>>): Array<[string, ObjectPatch]> {
  const merged = new Map<string, ObjectPatch>();
  for (const list of lists) {
    for (const [id, patch] of list) merged.set(id, { ...merged.get(id), ...patch });
  }
  return [...merged];
}

/**
 * Stored geometry for attached connectors after objects moved: the line as drawn now. The drawing follows the
 * attached objects anyway; storing it keeps the REST view current and is where a connector stays if one of its
 * objects later disappears. Connectors with no live endpoint keep their own geometry.
 */
export function connectorGeometryPatches(objects: ObjectMap, movedIds: Iterable<string>): Array<[string, ObjectPatch]> {
  const moved = new Set(movedIds);
  const lookup = lookupIn(objects);
  const patches: Array<[string, ObjectPatch]> = [];
  for (const o of objects.values()) {
    if (o.type !== 'connector') continue;
    const touched = moved.has(o.id) || (o.from !== null && moved.has(o.from)) || (o.to !== null && moved.has(o.to));
    if (!touched || isFreeConnector(o, lookup)) continue;
    const { start, end } = connectorSegment(o, lookup);
    const line = lineGeometry(start, end);
    if (line.x !== o.x || line.y !== o.y || line.w !== o.w || line.h !== o.h) patches.push([o.id, line]);
  }
  return patches;
}

/**
 * The patches that finish a move: the new positions, plus the frame membership of the moved objects and the
 * stored line of connectors attached to them, worked out on the board as it will be after the move. One patch
 * list, so the caller writes it in a single transaction.
 */
export function settleMove(objects: ObjectMap, positions: ReadonlyArray<readonly [string, Point]>): Array<[string, ObjectPatch]> {
  const after = new Map(objects);
  const moves: Array<[string, ObjectPatch]> = [];
  for (const [id, { x, y }] of positions) {
    const object = after.get(id);
    if (!object) continue;
    after.set(id, { ...object, x, y });
    moves.push([id, { x, y }]);
  }
  const ids = moves.map(([id]) => id);
  return mergePatches(moves, frameMembershipPatches(after, ids), connectorGeometryPatches(after, ids));
}

/** One arrow-key nudge: the selection (and the contents of selected frames) moved by (dx, dy), settled like a drag. */
export function nudgePatches(objects: ObjectMap, selection: readonly string[], dx: number, dy: number): Array<[string, ObjectPatch]> {
  return settleMove(
    objects,
    withFrameContents(selection, objects).map((id) => {
      const o = objects.get(id)!;
      return [id, { x: o.x + dx, y: o.y + dy }] as const;
    }),
  );
}

