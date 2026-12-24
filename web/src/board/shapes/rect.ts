import { Square } from 'lucide-react';
import { inset, type BoxShape } from './shape';

export const rect: BoxShape = {
  label: 'Rectangle',
  shortcut: 'R',
  icon: Square,
  defaults: { w: 160, h: 100, fill: '#FFFFFF', stroke: '#1F2937', fontSize: 16 },
  create: 'drag',
  outline: { kind: 'rect', cornerRadius: 4, strokeWidth: 2 },
  textBox: (object) => ({ ...inset(object, 12, 8), align: 'center', verticalAlign: 'middle', bold: false }),
};
