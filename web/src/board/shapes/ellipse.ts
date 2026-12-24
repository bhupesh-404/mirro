import { Circle } from 'lucide-react';
import { inset, type BoxShape } from './shape';

export const ellipse: BoxShape = {
  label: 'Ellipse',
  shortcut: 'O',
  icon: Circle,
  defaults: { w: 160, h: 100, fill: '#FFFFFF', stroke: '#1F2937', fontSize: 16 },
  create: 'drag',
  outline: { kind: 'ellipse', strokeWidth: 2 },
  // Keep the text inside the curve: an ellipse's inscribed box is about 70% of its bounds.
  textBox: (object) => ({ ...inset(object, object.w * 0.15, object.h * 0.15), align: 'center', verticalAlign: 'middle', bold: false }),
};
