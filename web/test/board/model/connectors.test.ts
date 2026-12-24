import { describe, expect, it } from 'vitest';
import { clipToEdge, connectorSegment, isFreeConnector, lineGeometry } from '../../../src/board/model/connectors';
import { lookupIn } from '../../../src/board/model/scene';
import { makeObject } from './testObjects';

const box = makeObject({ id: 'box', type: 'rect', x: 0, y: 0, w: 100, h: 50 });
const round = makeObject({ id: 'round', type: 'ellipse', x: 300, y: 0, w: 100, h: 50 });
const lookup = lookupIn(new Map([box, round].map((o) => [o.id, o])));

describe('clipToEdge', () => {
  it('stops at the side of a rectangle', () => {
    expect(clipToEdge(box, { x: 500, y: 25 })).toEqual({ x: 100, y: 25 });
    expect(clipToEdge(box, { x: 50, y: -500 })).toEqual({ x: 50, y: 0 });
  });

  it('stops on the outline of an ellipse', () => {
    const p = clipToEdge(round, { x: 350, y: 500 });
    expect(p.x).toBeCloseTo(350);
    expect(p.y).toBeCloseTo(50);
  });

  it('returns the centre when the target is inside the shape', () => {
    expect(clipToEdge(box, { x: 60, y: 30 })).toEqual({ x: 50, y: 25 });
  });
});

describe('connectorSegment', () => {
  it('joins the edges of two attached objects', () => {
    const c = makeObject({ type: 'connector', from: 'box', to: 'round' });
    expect(connectorSegment(c, lookup)).toEqual({ start: { x: 100, y: 25 }, end: { x: 300, y: 25 } });
  });

  it('uses x, y, w, h for a free connector, where w and h may be negative', () => {
    const c = makeObject({ type: 'connector', x: 10, y: 20, w: -30, h: 40 });
    expect(connectorSegment(c, lookup)).toEqual({ start: { x: 10, y: 20 }, end: { x: -20, y: 60 } });
  });

  it('falls back to the stored point when an attached object is gone', () => {
    const c = makeObject({ type: 'connector', from: 'deleted', to: 'box', x: -100, y: 25, w: 0, h: 0 });
    expect(connectorSegment(c, lookup)).toEqual({ start: { x: -100, y: 25 }, end: { x: 0, y: 25 } });
  });
});

describe('lineGeometry', () => {
  it('stores a line as a start point and an offset', () => {
    expect(lineGeometry({ x: 5, y: 5 }, { x: 0, y: 15 })).toEqual({ x: 5, y: 5, w: -5, h: 10 });
  });
});

describe('isFreeConnector', () => {
  it('is free when never attached or when every attached object is gone', () => {
    expect(isFreeConnector(makeObject({ type: 'connector' }), lookup)).toBe(true);
    expect(isFreeConnector(makeObject({ type: 'connector', from: 'deleted', to: 'gone' }), lookup)).toBe(true);
  });

  it('is attached while at least one end follows an existing object', () => {
    expect(isFreeConnector(makeObject({ type: 'connector', from: 'box' }), lookup)).toBe(false);
    expect(isFreeConnector(makeObject({ type: 'connector', from: 'deleted', to: 'round' }), lookup)).toBe(false);
  });
});
