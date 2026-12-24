export const OBJECT_TYPES = ['sticky', 'rect', 'ellipse', 'text', 'connector', 'frame'] as const;

export type ObjectType = (typeof OBJECT_TYPES)[number];

/** Plain, immutable snapshot of one board object (contract section 4, `text` flattened to a string). */
export interface BoardObject {
  id: string;
  type: ObjectType;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  fill: string;
  stroke: string;
  fontSize: number;
  z: number;
  frameId: string | null;
  from: string | null;
  to: string | null;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

/** Fields a client may change on an existing object. `text` goes through Y.Text instead. */
export type ObjectPatch = Partial<
  Pick<BoardObject, 'x' | 'y' | 'w' | 'h' | 'fill' | 'stroke' | 'fontSize' | 'z' | 'frameId' | 'from' | 'to'>
>;

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ObjectLookup = (id: string) => BoardObject | undefined;
