import { describe, expect, it } from 'vitest';
import {
  compareRenderOrder,
  connectorGeometryPatches,
  cullObjects,
  frameAt,
  frameMembershipPatches,
  hitTest,
  lookupIn,
  mergePatches,
  nudgePatches,
  objectsInMarquee,
  settleMove,
  sortForRender,
  withFrameContents,
  type ObjectMap,
} from '../../../src/board/model/scene';
import { makeObject } from './testObjects';

const frame = makeObject({ id: 'frame', type: 'frame', x: 0, y: 0, w: 600, h: 400, z: 9 });
const inner = makeObject({ id: 'inner', type: 'sticky', x: 50, y: 50, z: 2, frameId: 'frame' });
const far = makeObject({ id: 'far', type: 'rect', x: 5000, y: 5000, z: 1 });
const link = makeObject({ id: 'link', type: 'connector', from: 'inner', to: 'far', z: 3 });
const objects = new Map([frame, inner, far, link].map((o) => [o.id, o]));
const lookup = lookupIn(objects);

describe('render order', () => {
  it('puts frames first, then sorts by z and id', () => {
    const a = makeObject({ id: 'a', type: 'rect', z: 5 });
    const b = makeObject({ id: 'b', type: 'rect', z: 5 });
    expect(sortForRender([b, inner, a, frame]).map((o) => o.id)).toEqual(['frame', 'inner', 'a', 'b']);
    expect(compareRenderOrder(a, a)).toBe(0);
  });
});

describe('cullObjects', () => {
  const sorted = sortForRender(objects.values());

  it('keeps only objects that touch the visible area', () => {
    const visible = cullObjects(sorted, { x: 0, y: 0, w: 1000, h: 1000 }, lookup, new Set());
    expect(visible.map((o) => o.id)).toEqual(['frame', 'inner', 'link']);
  });

  it('always keeps objects in the keep set', () => {
    const visible = cullObjects(sorted, { x: -900, y: -900, w: 10, h: 10 }, lookup, new Set(['far']));
    expect(visible.map((o) => o.id)).toEqual(['far']);
  });
});

describe('hitTest', () => {
  const sorted = sortForRender(objects.values());

  it('finds the object on top', () => {
    expect(hitTest(sorted, { x: 60, y: 60 })?.id).toBe('inner');
  });

  it('finds the frame on its empty area, and nothing outside', () => {
    expect(hitTest(sorted, { x: 500, y: 300 })?.id).toBe('frame');
    expect(hitTest(sorted, { x: -10, y: -10 })).toBeUndefined();
  });
});

describe('objectsInMarquee', () => {
  it('picks touched objects but only frames that are fully inside', () => {
    expect(objectsInMarquee(objects.values(), { x: 40, y: 40, w: 30, h: 30 }, lookup)).toEqual(['inner']);
    expect(objectsInMarquee(objects.values(), { x: -10, y: -10, w: 700, h: 500 }, lookup)).toContain('frame');
  });
});

describe('frameAt', () => {
  it('returns the smallest frame containing the object centre', () => {
    const small = makeObject({ id: 'small', type: 'frame', x: 0, y: 0, w: 300, h: 300 });
    const note = makeObject({ type: 'sticky', x: 20, y: 20, w: 100, h: 100 });
    expect(frameAt([frame, small, note], note)).toBe('small');
  });

  it('returns null outside frames, and for frames themselves', () => {
    expect(frameAt(objects.values(), far)).toBeNull();
    expect(frameAt(objects.values(), frame)).toBeNull();
  });
});

const mapOf = (...list: ReturnType<typeof makeObject>[]): ObjectMap => new Map(list.map((o) => [o.id, o]));

describe('withFrameContents', () => {
  it('adds the objects inside a dragged frame', () => {
    expect(withFrameContents(['frame'], objects).sort()).toEqual(['frame', 'inner']);
    expect(withFrameContents(['far'], objects)).toEqual(['far']);
  });

  it('also carries objects lying fully inside the frame without a frameId (created through REST)', () => {
    const rest = makeObject({ id: 'rest', type: 'sticky', x: 300, y: 100 });
    const straddling = makeObject({ id: 'straddling', type: 'rect', x: 550, y: 100, w: 160 });
    expect(withFrameContents(['frame'], mapOf(frame, rest, straddling)).sort()).toEqual(['frame', 'rest']);
  });

  it('brings the contents of a frame carried by another frame', () => {
    const nested = makeObject({ id: 'nested', type: 'frame', x: 20, y: 20, w: 300, h: 300 });
    const deep = makeObject({ id: 'deep', type: 'sticky', x: 5000, y: 5000, frameId: 'nested' });
    expect(withFrameContents(['frame'], mapOf(frame, nested, deep)).sort()).toEqual(['deep', 'frame', 'nested']);
  });

  it('ignores ids that no longer exist', () => {
    expect(withFrameContents(['gone'], objects)).toEqual([]);
  });
});

describe('mergePatches', () => {
  it('gives one patch per object, later fields winning', () => {
    expect(mergePatches([['a', { x: 1 }]], [['b', { y: 2 }], ['a', { frameId: 'f', x: 3 }]])).toEqual([
      ['a', { x: 3, frameId: 'f' }],
      ['b', { y: 2 }],
    ]);
  });
});

describe('connectorGeometryPatches', () => {
  const left = makeObject({ id: 'left', type: 'rect', x: 0, y: 0, w: 100, h: 50 });
  const right = makeObject({ id: 'right', type: 'rect', x: 300, y: 0, w: 100, h: 50 });
  const arrow = makeObject({ id: 'arrow', type: 'connector', from: 'left', to: 'right', x: 0, y: 0, w: 120, h: 0 });

  it('stores the drawn line of connectors attached to moved objects', () => {
    expect(connectorGeometryPatches(mapOf(left, right, arrow), ['right'])).toEqual([['arrow', { x: 100, y: 25, w: 200, h: 0 }]]);
  });

  it('skips connectors that did not move, are already current, or have no live endpoint', () => {
    const current = { ...arrow, x: 100, y: 25, w: 200, h: 0 };
    const dangling = makeObject({ id: 'dangling', type: 'connector', from: 'gone', x: 5, y: 5 });
    expect(connectorGeometryPatches(mapOf(left, right, arrow), ['elsewhere'])).toEqual([]);
    expect(connectorGeometryPatches(mapOf(left, right, current), ['left'])).toEqual([]);
    expect(connectorGeometryPatches(mapOf(dangling), ['dangling'])).toEqual([]);
  });
});

describe('settleMove', () => {
  it('writes the final positions with frame membership and connector lines in one patch list', () => {
    const box = makeObject({ id: 'box', type: 'rect', x: 5000, y: 0, w: 100, h: 50 });
    const other = makeObject({ id: 'other', type: 'rect', x: 5300, y: 0, w: 100, h: 50 });
    const arrow = makeObject({ id: 'arrow', type: 'connector', from: 'box', to: 'other', x: 5100, y: 25, w: 200, h: 0 });
    const patches = new Map(settleMove(mapOf(frame, box, other, arrow), [['box', { x: 100, y: 100 }], ['gone', { x: 0, y: 0 }]]));
    expect(patches.get('box')).toEqual({ x: 100, y: 100, frameId: 'frame' });
    // The line now runs from the right edge of the moved box (x = 200) to the left edge of the other (x = 5300).
    expect(patches.get('arrow')?.x).toBeCloseTo(200);
    expect(patches.get('arrow')?.w).toBeCloseTo(5100);
    expect(patches.has('gone')).toBe(false);
  });
});

describe('nudgePatches', () => {
  it('moves the selection and the contents of selected frames', () => {
    const patches = new Map(nudgePatches(objects, ['frame'], 10, 0));
    expect(patches.get('frame')).toEqual({ x: 10, y: 0 });
    expect(patches.get('inner')).toEqual({ x: 60, y: 50 });
  });

  it('updates frame membership when a nudge crosses the frame edge', () => {
    // Centre at x = 599: just inside the frame, which ends at x = 600.
    const edge = makeObject({ id: 'edge', type: 'sticky', x: 499, y: 100, w: 200, h: 200, frameId: 'frame' });
    const out = new Map(nudgePatches(mapOf(frame, edge), ['edge'], 2, 0));
    expect(out.get('edge')).toEqual({ x: 501, y: 100, frameId: null });
    const back = new Map(nudgePatches(mapOf(frame, { ...edge, x: 501, frameId: null }), ['edge'], -2, 0));
    expect(back.get('edge')).toEqual({ x: 499, y: 100, frameId: 'frame' });
  });

  it('keeps attached connectors in step', () => {
    const box = makeObject({ id: 'box', type: 'rect', x: 0, y: 0, w: 100, h: 50 });
    const other = makeObject({ id: 'other', type: 'rect', x: 300, y: 0, w: 100, h: 50 });
    const arrow = makeObject({ id: 'arrow', type: 'connector', from: 'box', to: 'other', x: 100, y: 25, w: 200, h: 0 });
    const patches = new Map(nudgePatches(mapOf(box, other, arrow), ['other'], 10, 0));
    expect(patches.get('arrow')).toEqual({ x: 100, y: 25, w: 210, h: 0 });
  });
});

describe('frameMembershipPatches', () => {
  it('sets frameId for objects dropped into a frame and clears it for objects moved out', () => {
    const dropped = makeObject({ id: 'dropped', type: 'sticky', x: 300, y: 100 });
    const movedOut = { ...inner, x: 9000 };
    const map = new Map([frame, dropped, movedOut, far].map((o) => [o.id, o]));
    expect(frameMembershipPatches(map, ['dropped', 'inner', 'far', 'frame'])).toEqual([
      ['dropped', { frameId: 'frame' }],
      ['inner', { frameId: null }],
    ]);
  });
});
