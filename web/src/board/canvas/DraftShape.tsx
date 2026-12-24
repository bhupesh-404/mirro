import { Arrow, Rect } from 'react-konva';
import type { Point, Rect as WorldRect } from '../model';
import { SHAPES, type BoxType } from '../shapes';
import { OutlineNode } from './OutlineNode';
import { SELECTION_COLOR } from './textStyle';

/** Preview of the gesture in progress, in world coordinates. */
export type Draft =
  | { kind: 'marquee'; rect: WorldRect }
  | { kind: 'shape'; tool: BoxType; rect: WorldRect }
  | { kind: 'line'; start: Point; end: Point };

export function DraftShape({ draft, scale }: { draft: Draft; scale: number }) {
  const strokeWidth = 1.5 / scale;
  const dash = [6 / scale, 4 / scale];
  switch (draft.kind) {
    case 'marquee':
      return <Rect {...toKonva(draft.rect)} fill="rgba(79, 70, 229, 0.08)" stroke={SELECTION_COLOR} strokeWidth={strokeWidth} listening={false} />;
    case 'shape':
      return (
        <OutlineNode outline={SHAPES[draft.tool].outline} {...draft.rect} stroke={SELECTION_COLOR} strokeWidth={strokeWidth} dash={dash} listening={false} />
      );
    case 'line':
      return (
        <Arrow
          points={[draft.start.x, draft.start.y, draft.end.x, draft.end.y]}
          stroke={SELECTION_COLOR}
          fill={SELECTION_COLOR}
          strokeWidth={2 / scale}
          pointerLength={10 / scale}
          pointerWidth={10 / scale}
          dash={dash}
          listening={false}
        />
      );
  }
}

const toKonva = (r: WorldRect) => ({ x: r.x, y: r.y, width: r.w, height: r.h });
