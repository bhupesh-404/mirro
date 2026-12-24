import { describe, expect, it } from 'vitest';
import { TYPE_DEFAULTS, newObject } from '../../../src/board/model/defaults';
import { OBJECT_TYPES } from '../../../src/board/model/types';

describe('newObject', () => {
  it.each(OBJECT_TYPES)('fills the contract defaults for %s', (type) => {
    const object = newObject({ type, createdBy: 'u1', z: 4 }, 123);
    expect(object).toMatchObject({ ...TYPE_DEFAULTS[type], type, x: 0, y: 0, text: '', z: 4, createdAt: 123, updatedAt: 123 });
    expect(object.id).toHaveLength(21);
  });

  it('matches the contract table', () => {
    expect(TYPE_DEFAULTS.sticky).toMatchObject({ w: 200, h: 200, fill: '#FFE58F', stroke: '#E0C35C', fontSize: 18 });
    expect(TYPE_DEFAULTS.frame).toMatchObject({ w: 640, h: 420, fill: '#F8FAFC', stroke: '#94A3B8', fontSize: 20 });
    expect(TYPE_DEFAULTS.connector).toMatchObject({ w: 120, h: 0, stroke: '#1F2937' });
  });

  it('lets the caller override any default', () => {
    expect(newObject({ type: 'rect', createdBy: 'u1', z: 1, w: 10, fill: '#000000' })).toMatchObject({ w: 10, h: 100, fill: '#000000' });
  });
});
