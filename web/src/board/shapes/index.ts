import { connector } from './connector';
import { ellipse } from './ellipse';
import { frame } from './frame';
import { rect } from './rect';
import type { BoxShape, LineShape } from './shape';
import { sticky } from './sticky';
import { text } from './text';

export * from './shape';

/**
 * Every shape, in toolbar order. To add one, write its file and list it here, then add one line each to the realtime
 * engine (`TYPE_DEFAULTS`), Java (`ObjectType`) and `contracts/shape-defaults.json`; tests fail until all four agree.
 */
export const SHAPES = { sticky, rect, ellipse, text, connector, frame } satisfies Record<string, BoxShape | LineShape>;

export type ObjectType = keyof typeof SHAPES;
/** Shapes that fill a box, so everything except connectors. */
export type BoxType = Exclude<ObjectType, 'connector'>;

export const OBJECT_TYPES = Object.keys(SHAPES) as ObjectType[];

export function isBox<T extends { type: ObjectType }>(object: T): object is T & { type: BoxType } {
  return object.type !== 'connector';
}

/** The shape's name inside a sentence, such as "sticky note". */
export function shapeName(type: ObjectType): string {
  return SHAPES[type].label.toLowerCase();
}
