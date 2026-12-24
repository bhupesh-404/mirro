import { describe, expect, it } from 'vitest';
import {
  MAX_SCALE,
  cullArea,
  rectContainsRect,
  MIN_SCALE,
  fitViewport,
  gridGap,
  normalizeRect,
  rectsIntersect,
  screenToWorld,
  unionRects,
  visibleWorldRect,
  worldToScreen,
  zoomAt,
  type Viewport,
} from '../../../src/board/model/geometry';

const vp: Viewport = { x: 100, y: -50, scale: 2 };

describe('world and screen transforms', () => {
  it('round-trips a point', () => {
    const world = { x: 12.5, y: -40 };
    expect(screenToWorld(worldToScreen(world, vp), vp)).toEqual(world);
  });

  it('maps the screen origin to the world point under it', () => {
    expect(screenToWorld({ x: 100, y: -50 }, vp)).toEqual({ x: 0, y: 0 });
  });
});

describe('zoomAt', () => {
  it('keeps the world point under the cursor fixed', () => {
    const anchor = { x: 400, y: 300 };
    const before = screenToWorld(anchor, vp);
    const next = zoomAt(vp, anchor, 3);
    expect(screenToWorld(anchor, next).x).toBeCloseTo(before.x);
    expect(screenToWorld(anchor, next).y).toBeCloseTo(before.y);
  });

  it('clamps the zoom to 10%-400%', () => {
    expect(zoomAt(vp, { x: 0, y: 0 }, 99).scale).toBe(MAX_SCALE);
    expect(zoomAt(vp, { x: 0, y: 0 }, 0.001).scale).toBe(MIN_SCALE);
  });
});

describe('visibleWorldRect', () => {
  it('is the screen area in world units, grown by the margin', () => {
    const rect = visibleWorldRect({ x: 0, y: 0, scale: 0.5 }, { width: 800, height: 600 }, 100);
    expect(rect).toEqual({ x: -200, y: -200, w: 2000, h: 1600 });
  });
});

describe('fitViewport', () => {
  it('centres the content and never zooms past 100%', () => {
    const next = fitViewport({ x: 0, y: 0, w: 100, h: 100 }, { width: 1000, height: 800 });
    expect(next.scale).toBe(1);
    expect(worldToScreen({ x: 50, y: 50 }, next)).toEqual({ x: 500, y: 400 });
  });

  it('zooms out to fit large content', () => {
    const next = fitViewport({ x: -5000, y: 0, w: 10000, h: 100 }, { width: 1080, height: 800 }, 40);
    expect(next.scale).toBeCloseTo(0.1);
  });
});

describe('rect helpers', () => {
  it('normalises negative sizes', () => {
    expect(normalizeRect({ x: 10, y: 10, w: -20, h: 5 })).toEqual({ x: -10, y: 10, w: 20, h: 5 });
  });

  it('detects intersection, including touching edges', () => {
    expect(rectsIntersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 10, w: 5, h: 5 })).toBe(true);
    expect(rectsIntersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 11, y: 0, w: 5, h: 5 })).toBe(false);
  });

  it('unions rects, or returns null for none', () => {
    expect(unionRects([{ x: 0, y: 0, w: 10, h: 10 }, { x: -5, y: 20, w: 1, h: 1 }])).toEqual({ x: -5, y: 0, w: 15, h: 21 });
    expect(unionRects([])).toBeNull();
  });
});

describe('gridGap', () => {
  it('uses the world step at normal zoom and widens it when zoomed out', () => {
    expect(gridGap(1)).toBe(24);
    expect(gridGap(0.25)).toBe(12);
    expect(gridGap(0.1)).toBeCloseTo(19.2);
  });
});

describe('cullArea', () => {
  const view = { x: 100, y: 50, w: 1200, h: 800 };

  it('covers the view with at least half a view of margin', () => {
    const area = cullArea(view);
    expect(rectContainsRect(area, { x: view.x - 512, y: view.y - 512, w: view.w + 1024, h: view.h + 1024 })).toBe(true);
  });

  it('stays the same while panning a little', () => {
    expect(cullArea({ ...view, x: 140, y: 70 })).toEqual(cullArea(view));
  });

  it('moves once the view leaves its cell', () => {
    expect(cullArea({ ...view, x: 2000 })).not.toEqual(cullArea(view));
  });
});
