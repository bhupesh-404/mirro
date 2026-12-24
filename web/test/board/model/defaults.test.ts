import { describe, expect, it } from 'vitest';
import contract from '../../../../contracts/shape-defaults.json';
import { TYPE_DEFAULTS, newObject } from '../../../src/board/model/defaults';
import { OBJECT_TYPES } from '../../../src/board/model/types';

describe('newObject', () => {
  it.each(OBJECT_TYPES)('fills the contract defaults for %s', (type) => {
    const object = newObject({ type, createdBy: 'u1', z: 4 }, 123);
    expect(object).toMatchObject({ ...TYPE_DEFAULTS[type], type, x: 0, y: 0, text: '', z: 4, createdAt: 123, updatedAt: 123 });
    expect(object.id).toHaveLength(21);
  });

  it('uses the shape defaults from the contract, like the realtime engine', () => {
    expect(TYPE_DEFAULTS).toEqual(contract);
  });

  it('lets the caller override any default', () => {
    expect(newObject({ type: 'rect', createdBy: 'u1', z: 1, w: 10, fill: '#000000' })).toMatchObject({ w: 10, h: 100, fill: '#000000' });
  });
});
