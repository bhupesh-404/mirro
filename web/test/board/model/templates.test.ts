import { describe, expect, it } from 'vitest';
import { rectCenter, rectsIntersect, unionRects } from '../../../src/board/model/geometry';
import { placeTemplate, TEMPLATES, templateObjects } from '../../../src/board/model/templates';

describe('templateObjects', () => {
  it('builds the retro frames in order', () => {
    const frames = templateObjects('retro', { x: 0, y: 0 }).filter((o) => o.type === 'frame');
    expect(frames.map((f) => f.text)).toEqual(['Went well', 'To improve', 'Action items']);
  });

  it('builds the five user journey stages', () => {
    const frames = templateObjects('journey', { x: 0, y: 0 }).filter((o) => o.type === 'frame');
    expect(frames.map((f) => f.text)).toEqual(['Awareness', 'Consideration', 'Purchase', 'Retention', 'Advocacy']);
  });

  it('centres the frames on the given point without overlaps', () => {
    const frames = templateObjects('journey', { x: 1000, y: -200 }).filter((o) => o.type === 'frame');
    const rects = frames.map((f) => ({ x: f.x!, y: f.y!, w: f.w!, h: f.h! }));
    const centre = rectCenter(unionRects(rects)!);
    expect(centre.x).toBeCloseTo(1000);
    expect(centre.y).toBeCloseTo(-200);
    rects.slice(1).forEach((r, i) => expect(r.x).toBeGreaterThan(rects[i].x + rects[i].w));
  });

  it('puts the heading above the frames', () => {
    const [heading, firstFrame] = templateObjects('retro', { x: 0, y: 0 });
    expect(heading).toMatchObject({ type: 'text', text: TEMPLATES.retro.title });
    expect(heading.y! + heading.h!).toBeLessThan(firstFrame.y!);
  });

  it('keeps the template where it is on an empty part of the board', () => {
    const placed = placeTemplate('retro', { x: 0, y: 0 }, [{ x: 5000, y: 5000, w: 100, h: 100 }]);
    expect(placed).toEqual(templateObjects('retro', { x: 0, y: 0 }));
  });

  it('moves the whole template off existing content, keeping its layout', () => {
    const existing = [
      { x: -100, y: -100, w: 200, h: 200 },
      { x: 300, y: 50, w: 160, h: 100 },
    ];
    const original = templateObjects('retro', { x: 0, y: 0 });
    const placed = placeTemplate('retro', { x: 0, y: 0 }, existing);
    const rects = placed.map((o) => ({ x: o.x!, y: o.y!, w: o.w!, h: o.h! }));
    for (const rect of rects) for (const other of existing) expect(rectsIntersect(rect, other)).toBe(false);
    const dx = placed[0].x! - original[0].x!;
    const dy = placed[0].y! - original[0].y!;
    placed.forEach((o, i) => {
      expect(o.x! - original[i].x!).toBeCloseTo(dx);
      expect(o.y! - original[i].y!).toBeCloseTo(dy);
    });
  });
});
