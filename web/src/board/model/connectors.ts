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
  const halfW = Math.abs(shape.w) / 2;
  const halfH = Math.abs(shape.h) / 2;
  // t scales (dx, dy) so the point lands on the outline: the ellipse equation, or the nearer rect side.
  const t =
    shape.type === 'ellipse'
      ? 1 / Math.hypot(dx / halfW, dy / halfH)
      : Math.min(halfW / Math.abs(dx), halfH / Math.abs(dy));
  if (t >= 1) return centre;
  return { x: centre.x + dx * t, y: centre.y + dy * t };
}

/** Stored geometry for a connector between two points, matching the contract's free-connector form. */
export function lineGeometry(start: Point, end: Point) {
  return { x: start.x, y: start.y, w: end.x - start.x, h: end.y - start.y };
}
