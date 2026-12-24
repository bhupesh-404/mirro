import type { ObjectInput } from './boardEditor';
import { freeSpot, unionRects } from './geometry';
import type { Point, Rect } from './types';

export type TemplateKind = 'retro' | 'journey';

interface TemplateSpec {
  title: string;
  columns: ReadonlyArray<{ title: string; fill: string }>;
}

const NEUTRAL = '#F8FAFC';

export const TEMPLATES: Record<TemplateKind, TemplateSpec> = {
  retro: {
    title: 'Retrospective',
    columns: [
      { title: 'Went well', fill: '#ECFDF5' },
      { title: 'To improve', fill: '#FFFBEB' },
      { title: 'Action items', fill: '#EFF6FF' },
    ],
  },
  journey: {
    title: 'User journey',
    columns: ['Awareness', 'Consideration', 'Purchase', 'Retention', 'Advocacy'].map((title) => ({ title, fill: NEUTRAL })),
  },
};

const FRAME_W = 420;
const FRAME_H = 560;
const GAP = 40;
const HEADING_H = 48;
const HEADING_GAP = 56;

/** A heading plus a row of titled frames, centred on `centre`. Inserted by the caller in one transaction. */
export function templateObjects(kind: TemplateKind, centre: Point): ObjectInput[] {
  const { title, columns } = TEMPLATES[kind];
  const width = columns.length * FRAME_W + (columns.length - 1) * GAP;
  const left = centre.x - width / 2;
  const top = centre.y - FRAME_H / 2;
  return [
    { type: 'text', x: left, y: top - HEADING_GAP - HEADING_H, w: width, h: HEADING_H, text: title, fontSize: 32 },
    ...columns.map(
      (column, i): ObjectInput => ({
        type: 'frame',
        x: left + i * (FRAME_W + GAP),
        y: top,
        w: FRAME_W,
        h: FRAME_H,
        text: column.title,
        fill: column.fill,
      }),
    ),
  ];
}

/**
 * The template centred on `centre` (the middle of the user's view), then moved as one block to the nearest
 * spot where it covers none of the `obstacles` (the bounds of what is already on the board).
 */
export function placeTemplate(kind: TemplateKind, centre: Point, obstacles: readonly Rect[]): ObjectInput[] {
  const objects = templateObjects(kind, centre);
  const bounds = unionRects(objects.map((o) => ({ x: o.x ?? 0, y: o.y ?? 0, w: o.w ?? 0, h: o.h ?? 0 })));
  if (!bounds) return objects;
  const spot = freeSpot({ x: bounds.x, y: bounds.y }, bounds.w, bounds.h, obstacles);
  const dx = spot.x - bounds.x;
  const dy = spot.y - bounds.y;
  return objects.map((o) => ({ ...o, x: (o.x ?? 0) + dx, y: (o.y ?? 0) + dy }));
}
