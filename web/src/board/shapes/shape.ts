import type { LucideIcon } from 'lucide-react';

interface ShapeBase {
  /** Name on the toolbar, and in lower case inside sentences. */
  label: string;
  /** One letter that picks the tool. */
  shortcut: string;
  icon: LucideIcon;
  /** Values on create. `contracts/shape-defaults.json` has the same table for all services; a test compares them. */
  defaults: { w: number; h: number; fill: string; stroke: string; fontSize: number };
}

/** A shape that fills a box: everything except connectors. */
export interface BoxShape extends ShapeBase {
  /** `click` places it at its default size, ready to type in; `drag` draws it to size. */
  create: 'click' | 'drag';
  /** Drawn from this one description on the canvas, in the drag preview and in exports; arrows end on it too. */
  outline: Outline;
  textBox: (object: TextBoxInput) => TextBox;
  /** Muted text shown while the object has none. */
  placeholder?: string;
}

/** A connector. It follows other shapes, so `ConnectorNode` and `model/connectors.ts` hold its geometry. */
export interface LineShape extends ShapeBase {
  create: 'line';
}

/** What a shape looks like, whatever its size. A `strokeWidth` of 0 means no border. */
export type Outline =
  | { kind: 'rect'; cornerRadius: number; strokeWidth: number }
  | { kind: 'ellipse'; strokeWidth: number }
  /** Corners as fractions of the width and height, so [0.5, 0] is the middle of the top edge. */
  | { kind: 'polygon'; points: ReadonlyArray<readonly [number, number]>; strokeWidth: number };

export const LINE_HEIGHT = 1.3;

/** Where an object's text sits, relative to its top-left corner. Shared by the canvas, the text editor and exports. */
export interface TextBox {
  x: number;
  y: number;
  width: number;
  height: number;
  align: 'left' | 'center';
  verticalAlign: 'top' | 'middle';
  bold: boolean;
}

export interface TextBoxInput {
  w: number;
  h: number;
  fontSize: number;
}

/** The object's box with the same padding left and right, and top and bottom. */
export function inset({ w, h }: TextBoxInput, padX: number, padY: number): Pick<TextBox, 'x' | 'y' | 'width' | 'height'> {
  return { x: padX, y: padY, width: Math.max(0, w - padX * 2), height: Math.max(0, h - padY * 2) };
}
