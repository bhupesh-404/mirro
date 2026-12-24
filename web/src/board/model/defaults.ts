import { nanoid } from 'nanoid';
import type { BoardObject, ObjectType } from './types';

interface TypeDefaults {
  w: number;
  h: number;
  fill: string;
  stroke: string;
  fontSize: number;
}

/** Defaults on create, from contract section 4. */
export const TYPE_DEFAULTS: Record<ObjectType, TypeDefaults> = {
  sticky: { w: 200, h: 200, fill: '#FFE58F', stroke: '#E0C35C', fontSize: 18 },
  rect: { w: 160, h: 100, fill: '#FFFFFF', stroke: '#1F2937', fontSize: 16 },
  ellipse: { w: 160, h: 100, fill: '#FFFFFF', stroke: '#1F2937', fontSize: 16 },
  text: { w: 240, h: 40, fill: 'transparent', stroke: 'transparent', fontSize: 18 },
  connector: { w: 120, h: 0, fill: 'transparent', stroke: '#1F2937', fontSize: 16 },
  frame: { w: 640, h: 420, fill: '#F8FAFC', stroke: '#94A3B8', fontSize: 20 },
};

export type NewObjectInput = Partial<Omit<BoardObject, 'type' | 'createdBy' | 'z'>> &
  Pick<BoardObject, 'type' | 'createdBy' | 'z'>;

/** Builds a complete object from the fields the caller cares about, filling in the contract defaults. */
export function newObject(input: NewObjectInput, now = Date.now()): BoardObject {
  return {
    id: nanoid(),
    x: 0,
    y: 0,
    text: '',
    frameId: null,
    from: null,
    to: null,
    createdAt: now,
    updatedAt: now,
    ...TYPE_DEFAULTS[input.type],
    ...input,
  };
}

/** Types whose text the user edits on the canvas. */
export function hasEditableText(type: ObjectType): boolean {
  return type !== 'connector';
}
