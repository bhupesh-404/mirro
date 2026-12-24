import { Ellipse, Line, Rect } from 'react-konva';
import type { Outline } from '../shapes';

interface OutlineNodeProps {
  outline: Outline;
  x?: number;
  y?: number;
  w: number;
  h: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  dash?: number[];
  listening?: boolean;
}

/** A shape's outline as one Konva node: the object itself, or its preview while it is being drawn. */
export function OutlineNode({ outline, x = 0, y = 0, w, h, ...style }: OutlineNodeProps) {
  switch (outline.kind) {
    case 'rect':
      return <Rect x={x} y={y} width={w} height={h} cornerRadius={outline.cornerRadius} perfectDrawEnabled={false} {...style} />;
    case 'ellipse':
      return <Ellipse x={x + w / 2} y={y + h / 2} radiusX={Math.abs(w) / 2} radiusY={Math.abs(h) / 2} perfectDrawEnabled={false} {...style} />;
    case 'polygon':
      return <Line x={x} y={y} points={outline.points.flatMap(([px, py]) => [px * w, py * h])} closed perfectDrawEnabled={false} {...style} />;
  }
}
