import type { Point, Rect } from './types';

/** Screen position of world point p is `p * scale + (x, y)`. */
export interface Viewport {
  x: number;
  y: number;
  scale: number;
}

export interface Size {
  width: number;
  height: number;
}

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 4;

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function screenToWorld(p: Point, vp: Viewport): Point {
  return { x: (p.x - vp.x) / vp.scale, y: (p.y - vp.y) / vp.scale };
}

export function worldToScreen(p: Point, vp: Viewport): Point {
  return { x: p.x * vp.scale + vp.x, y: p.y * vp.scale + vp.y };
}

/** Zooms to `nextScale` while keeping the world point under `anchor` (a screen point) fixed. */
export function zoomAt(vp: Viewport, anchor: Point, nextScale: number): Viewport {
  const scale = clampScale(nextScale);
  const world = screenToWorld(anchor, vp);
  return { scale, x: anchor.x - world.x * scale, y: anchor.y - world.y * scale };
}

/** The part of the world that is on screen, grown by `margin` screen pixels on every side. */
export function visibleWorldRect(vp: Viewport, size: Size, margin = 0): Rect {
  const topLeft = screenToWorld({ x: -margin, y: -margin }, vp);
  return {
    x: topLeft.x,
    y: topLeft.y,
    w: (size.width + margin * 2) / vp.scale,
    h: (size.height + margin * 2) / vp.scale,
  };
}

/** Viewport that shows `bounds` centred in `size`, leaving `padding` screen pixels around it. */
export function fitViewport(bounds: Rect, size: Size, padding = 80): Viewport {
  const scale = clampScale(
    Math.min(
      (size.width - padding * 2) / Math.max(bounds.w, 1),
      (size.height - padding * 2) / Math.max(bounds.h, 1),
      1,
    ),
  );
  return {
    scale,
    x: size.width / 2 - (bounds.x + bounds.w / 2) * scale,
    y: size.height / 2 - (bounds.y + bounds.h / 2) * scale,
  };
}

export function viewportCenter(vp: Viewport, size: Size): Point {
  return screenToWorld({ x: size.width / 2, y: size.height / 2 }, vp);
}

/** Rect with positive width and height spanning two corner points. */
export function rectFromPoints(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

/** Same rect with negative sizes flipped, as free connectors may have. */
export function normalizeRect(r: Rect): Rect {
  return rectFromPoints({ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h });
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

export function rectContainsRect(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

export function rectContainsPoint(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function rectCenter(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

export function unionRects(rects: Iterable<Rect>): Rect | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }
  return minX === Infinity ? null : { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * The world area to draw for a view: the view snapped outward to a grid, plus one grid cell on every side.
 * The cell is a power of two close to half the view size, so while panning inside a cell (or zooming within
 * one octave) the area stays identical, the culled list keeps its identity and React skips the object layer.
 */
export function cullArea(view: Rect): Rect {
  const cell = 2 ** Math.ceil(Math.log2(Math.max(view.w, view.h, 1) / 2));
  const x = (Math.floor(view.x / cell) - 1) * cell;
  const y = (Math.floor(view.y / cell) - 1) * cell;
  const right = (Math.ceil((view.x + view.w) / cell) + 1) * cell;
  const bottom = (Math.ceil((view.y + view.h) / cell) + 1) * cell;
  return { x, y, w: right - x, h: bottom - y };
}

const GRID_STEP = 24;
const MIN_GRID_GAP = 12;

/** Screen distance between grid dots: one world step, doubled until the dots are not crowded. */
export function gridGap(scale: number): number {
  let gap = GRID_STEP * scale;
  while (gap < MIN_GRID_GAP) gap *= 2;
  return gap;
}

const FREE_STEP = 100;
const FREE_MARGIN = 40;
const FREE_RINGS = 30;

/**
 * The top-left corner nearest `preferred` where a `w` x `h` area overlaps none of `obstacles` (keeping a margin
 * clear around it). Candidates lie on square rings 100 apart around the preferred corner; if none of the first
 * 30 rings has room, the area goes to the right of everything. Same rule as the AI worker's placement.
 */
export function freeSpot(preferred: Point, w: number, h: number, obstacles: readonly Rect[]): Point {
  const isFree = (p: Point) => {
    const area = { x: p.x - FREE_MARGIN, y: p.y - FREE_MARGIN, w: w + 2 * FREE_MARGIN, h: h + 2 * FREE_MARGIN };
    return obstacles.every((o) => !rectsIntersect(area, normalizeRect(o)));
  };
  for (let ring = 0; ring <= FREE_RINGS; ring++) {
    let best: Point | null = null;
    let bestDistance = Infinity;
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const distance = dx * dx + dy * dy;
        const candidate = { x: preferred.x + dx * FREE_STEP, y: preferred.y + dy * FREE_STEP };
        if (distance < bestDistance && isFree(candidate)) {
          best = candidate;
          bestDistance = distance;
        }
      }
    }
    if (best) return best;
  }
  const all = unionRects(obstacles.map(normalizeRect));
  return all ? { x: all.x + all.w + 2 * FREE_MARGIN, y: all.y } : preferred;
}
