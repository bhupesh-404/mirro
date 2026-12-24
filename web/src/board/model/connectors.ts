import { isBox, SHAPES } from '../shapes';
import { rectCenter } from './geometry';
import type { BoardObject, ObjectLookup, Point } from './types';

export interface Segment {
  start: Point;
  end: Point;
}

/**
 * Where a connector is drawn. An attached end aims at its object's centre and is clipped to the object's edge;
 * a free end uses the stored line from (x, y) to (x + w, y + h).
 */
export function connectorSegment(connector: BoardObject, lookup: ObjectLookup): Segment {
  const fromObject = connector.from ? lookup(connector.from) : undefined;
  const toObject = connector.to ? lookup(connector.to) : undefined;
  const start = fromObject ? rectCenter(fromObject) : { x: connector.x, y: connector.y };
  const end = toObject ? rectCenter(toObject) : { x: connector.x + connector.w, y: connector.y + connector.h };
  return {
    start: fromObject ? clipToEdge(fromObject, end) : start,
    end: toObject ? clipToEdge(toObject, start) : end,
  };
}

/**
 * True when neither end follows an object that exists: never attached, or its objects were deleted (for
 * example by someone else at the same moment). Such a connector is drawn and dragged as a free line.
 */
export function isFreeConnector(connector: BoardObject, lookup: ObjectLookup): boolean {
  return !(connector.from && lookup(connector.from)) && !(connector.to && lookup(connector.to));
}

/** Point where the ray from the shape's centre towards `toward` leaves the shape (centre if `toward` is inside). */
export function clipToEdge(shape: BoardObject, toward: Point): Point {
  const centre = rectCenter(shape);
  const dx = toward.x - centre.x;
  const dy = toward.y - centre.y;
  if (dx === 0 && dy === 0) return centre;
  const t = scaleToOutline(shape, dx, dy);
  if (t >= 1) return centre;
  return { x: centre.x + dx * t, y: centre.y + dy * t };
}

/** The factor that puts the point `centre + (dx, dy)` on the shape's outline. */
function scaleToOutline(shape: BoardObject, dx: number, dy: number): number {
  const halfW = Math.abs(shape.w) / 2;
  const halfH = Math.abs(shape.h) / 2;
  const outline = isBox(shape) ? SHAPES[shape.type].outline : undefined;
  switch (outline?.kind) {
    case 'ellipse':
      return 1 / Math.hypot(dx / halfW, dy / halfH);
    case 'polygon':
      return scaleToPolygon(outline.points.map(([px, py]) => ({ x: (px - 0.5) * shape.w, y: (py - 0.5) * shape.h })), dx, dy);
    default:
      return Math.min(halfW / Math.abs(dx), halfH / Math.abs(dy)); // the nearer side
  }
}

/** Where the ray from (0, 0) along (dx, dy) first crosses a side; `corners` are relative to the shape's centre. */
function scaleToPolygon(corners: readonly Point[], dx: number, dy: number): number {
  const crossings = corners.flatMap((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const side = { x: b.x - a.x, y: b.y - a.y };
    const cross = dx * side.y - dy * side.x;
    if (cross === 0) return []; // parallel to this side
    const alongRay = (a.x * side.y - a.y * side.x) / cross;
    const alongSide = (a.x * dy - a.y * dx) / cross;
    return alongRay > 0 && alongSide >= 0 && alongSide <= 1 ? [alongRay] : [];
  });
  return Math.min(...crossings);
}

/** Stored geometry for a connector between two points, matching the contract's free-connector form. */
export function lineGeometry(start: Point, end: Point) {
  return { x: start.x, y: start.y, w: end.x - start.x, h: end.y - start.y };
}
