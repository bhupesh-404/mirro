import { describe, expect, it } from 'vitest';
import { boardDbName, dbNamesForUser, parseRegistry } from '../../../src/board/sync/localCopy';

describe('boardDbName', () => {
  it('names one database per user and board', () => {
    expect(boardDbName('u1', 'b1')).toBe('mirro-board-u1-b1');
    expect(boardDbName('u1', 'b1')).not.toBe(boardDbName('u2', 'b1'));
  });
});

describe('dbNamesForUser', () => {
  it('keeps only the copies of that user, once each', () => {
    const names = [boardDbName('u1', 'b1'), boardDbName('u2', 'b1'), boardDbName('u1', 'b2'), boardDbName('u1', 'b1'), 'other-db'];
    expect(dbNamesForUser(names, 'u1')).toEqual([boardDbName('u1', 'b1'), boardDbName('u1', 'b2')]);
  });

  it('does not match a user whose id starts with another id', () => {
    expect(dbNamesForUser([boardDbName('u10', 'b1')], 'u1')).toEqual([]);
  });
});

describe('parseRegistry', () => {
  it('reads a stored list and ignores anything else', () => {
    expect(parseRegistry('["a","b"]')).toEqual(['a', 'b']);
    expect(parseRegistry('["a",3,null]')).toEqual(['a']);
    expect(parseRegistry(null)).toEqual([]);
    expect(parseRegistry('{"a":1}')).toEqual([]);
    expect(parseRegistry('not json')).toEqual([]);
  });
});
