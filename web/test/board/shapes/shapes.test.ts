import { afterEach, describe, expect, it } from 'vitest';
import contract from '../../../../contracts/shape-defaults.json';
import { TOOL_SHORTCUTS } from '../../../src/board/boardUi';
import { boardToSvg } from '../../../src/board/export/svgExport';
import { connectorSegment, lookupIn } from '../../../src/board/model';
import { OBJECT_TYPES, SHAPES, shapeName } from '../../../src/board/shapes';
import { makeObject } from '../model/testObjects';

describe('SHAPES', () => {
  it('has the same shapes and defaults as the contract, like the realtime engine and Java', () => {
    expect(Object.fromEntries(OBJECT_TYPES.map((type) => [type, SHAPES[type].defaults]))).toEqual(contract);
  });

  it('gives every tool its own shortcut', () => {
    expect(TOOL_SHORTCUTS).toMatchObject({ v: 'select', h: 'hand', n: 'sticky', r: 'rect', o: 'ellipse', t: 'text', l: 'connector', f: 'frame' });
    expect(Object.keys(TOOL_SHORTCUTS)).toHaveLength(OBJECT_TYPES.length + 2);
  });

  it('names a shape inside a sentence', () => {
    expect(shapeName('sticky')).toBe('sticky note');
  });

  it.each(['sticky', 'rect', 'ellipse', 'text', 'frame'] as const)('keeps the text of a %s inside its box', (type) => {
    const box = SHAPES[type].textBox({ w: 300, h: 200, fontSize: 16 });
    expect(box.x + box.width).toBeLessThanOrEqual(300);
    expect(box.y + box.height).toBeLessThanOrEqual(200);
    expect(SHAPES[type].textBox({ w: 1, h: 1, fontSize: 16 }).width).toBeGreaterThanOrEqual(0);
  });
});

/** No shape uses this outline yet; it is what lets a triangle or a diamond be one new file. */
describe('a polygon outline', () => {
  const original = SHAPES.rect.outline;
  afterEach(() => {
    SHAPES.rect.outline = original;
  });

  it('is exported as a polygon, and arrows end on its sides', () => {
    SHAPES.rect.outline = { kind: 'polygon', points: [[0.5, 0], [1, 1], [0, 1]], strokeWidth: 2 };
    const triangle = makeObject({ id: 't', type: 'rect', x: 0, y: 0, w: 200, h: 100 });
    const fromRight = makeObject({ id: 'a', type: 'connector', x: 400, y: 50, to: 't' });
    const fromBelow = makeObject({ id: 'b', type: 'connector', x: 100, y: 300, to: 't' });
    const objects = new Map([triangle, fromRight, fromBelow].map((o) => [o.id, o]));

    // Halfway down, the right side is at 3/4 of the width; the bottom side is at the full height.
    expect(connectorSegment(fromRight, lookupIn(objects)).end).toEqual({ x: 150, y: 50 });
    expect(connectorSegment(fromBelow, lookupIn(objects)).end).toEqual({ x: 100, y: 100 });
    expect(boardToSvg(objects, () => 0)!.svg).toContain('<polygon points="100,0 200,100 0,100" fill="#FFFFFF" stroke="#1F2937" stroke-width="2"/>');
  });
});
