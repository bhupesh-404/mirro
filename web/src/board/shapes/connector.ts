import { Spline } from 'lucide-react';
import type { LineShape } from './shape';

export const connector: LineShape = {
  label: 'Connector',
  shortcut: 'L',
  icon: Spline,
  defaults: { w: 120, h: 0, fill: 'transparent', stroke: '#1F2937', fontSize: 16 },
  create: 'line',
};
