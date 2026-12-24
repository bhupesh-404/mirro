import { StickyNote } from 'lucide-react';
import { inset, type BoxShape } from './shape';

export const sticky: BoxShape = {
  label: 'Sticky note',
  shortcut: 'N',
  icon: StickyNote,
  defaults: { w: 200, h: 200, fill: '#FFE58F', stroke: '#E0C35C', fontSize: 18 },
  create: 'click',
  outline: { kind: 'rect', cornerRadius: 4, strokeWidth: 1 },
  textBox: (object) => ({ ...inset(object, 16, 16), align: 'left', verticalAlign: 'top', bold: false }),
};
