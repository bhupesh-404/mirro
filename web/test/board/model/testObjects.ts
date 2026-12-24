import { newObject, type NewObjectInput } from '../../../src/board/model/defaults';
import type { BoardObject } from '../../../src/board/model/types';

/** Test helper: a complete object with defaults, created by "u1" at z 1 unless overridden. */
export function makeObject(input: Partial<NewObjectInput> & Pick<NewObjectInput, 'type'>): BoardObject {
  return newObject({ createdBy: 'u1', z: 1, ...input }, 1_000);
}
