import { Type } from 'lucide-react';
import { inset, type BoxShape } from './shape';

export const text: BoxShape = {
  label: 'Text',
  shortcut: 'T',
  icon: Type,
  defaults: { w: 240, h: 40, fill: 'transparent', stroke: 'transparent', fontSize: 18 },
  create: 'click',
  // Transparent by default, but still filled so the whole box can be clicked.
  outline: { kind: 'rect', cornerRadius: 0, strokeWidth: 0 },
  textBox: (object) => ({ ...inset(object, 4, 4), align: 'left', verticalAlign: 'top', bold: false }),
};
