import { Frame } from 'lucide-react';
import { LINE_HEIGHT, type BoxShape } from './shape';

/** A titled area that holds other objects. What "holding" means is in `model/scene.ts`. */
export const frame: BoxShape = {
  label: 'Frame',
  shortcut: 'F',
  icon: Frame,
  defaults: { w: 640, h: 420, fill: '#F8FAFC', stroke: '#94A3B8', fontSize: 20 },
  create: 'drag',
  outline: { kind: 'rect', cornerRadius: 8, strokeWidth: 1.5 },
  // The title: a header line inside the top of the frame.
  textBox: ({ w, fontSize }) => ({
    x: 16,
    y: 12,
    width: Math.max(0, w - 32),
    height: fontSize * LINE_HEIGHT,
    align: 'left',
    verticalAlign: 'top',
    bold: true,
  }),
  placeholder: 'Frame',
};
