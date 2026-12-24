import type { BoardObject } from '../model/types';

export const FONT_FAMILY = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const TEXT_COLOR = '#1F2937';
export const PLACEHOLDER_COLOR = '#94A3B8';
export const LINE_HEIGHT = 1.3;
export const SELECTION_COLOR = '#4F46E5';

/** Where an object's text sits, relative to the object's top-left corner. Shared by the canvas, the text editor and SVG export. */
export interface TextBox {
  x: number;
  y: number;
  width: number;
  height: number;
  align: 'left' | 'center';
  verticalAlign: 'top' | 'middle';
  bold: boolean;
}

function inset(object: BoardObject, padX: number, padY: number): Pick<TextBox, 'x' | 'y' | 'width' | 'height'> {
  return { x: padX, y: padY, width: Math.max(0, object.w - padX * 2), height: Math.max(0, object.h - padY * 2) };
}

export function textBoxFor(object: BoardObject): TextBox {
  switch (object.type) {
    case 'sticky':
      return { ...inset(object, 16, 16), align: 'left', verticalAlign: 'top', bold: false };
    case 'rect':
      return { ...inset(object, 12, 8), align: 'center', verticalAlign: 'middle', bold: false };
    case 'ellipse':
      // Keep the text inside the curve: an ellipse's inscribed box is about 70% of its bounds.
      return { ...inset(object, object.w * 0.15, object.h * 0.15), align: 'center', verticalAlign: 'middle', bold: false };
    case 'frame':
      // Frame title: a header line inside the top of the frame.
      return { x: 16, y: 12, width: Math.max(0, object.w - 32), height: object.fontSize * LINE_HEIGHT, align: 'left', verticalAlign: 'top', bold: true };
    case 'text':
    case 'connector':
      return { ...inset(object, 4, 4), align: 'left', verticalAlign: 'top', bold: false };
  }
}
