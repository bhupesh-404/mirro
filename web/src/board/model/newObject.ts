import { nanoid } from 'nanoid';
import { SHAPES } from '../shapes';
import type { BoardObject } from './types';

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
    ...SHAPES[input.type].defaults,
    ...input,
  };
}
