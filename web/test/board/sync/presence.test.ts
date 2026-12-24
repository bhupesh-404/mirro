import { describe, expect, it } from 'vitest';
import { peersFrom, uniqueUsers } from '../../../src/board/sync/presence';

const ada = { id: 'u1', name: 'Ada', color: '#E11D48' };

describe('peersFrom', () => {
  it('skips our own client and states without a user', () => {
    const states = new Map<number, Record<string, unknown>>([
      [1, { user: ada, cursor: { x: 1, y: 2 }, selection: ['a'] }],
      [2, { user: { id: 'me', name: 'Me', color: '#000000' } }],
      [3, {}],
    ]);
    expect(peersFrom(states, 2)).toEqual([{ clientId: 1, user: ada, cursor: { x: 1, y: 2 }, selection: ['a'] }]);
  });

  it('tolerates missing or malformed cursor and selection', () => {
    const states = new Map<number, Record<string, unknown>>([[5, { user: ada, cursor: { x: 'a' }, selection: 'x' }]]);
    expect(peersFrom(states, 1)[0]).toMatchObject({ cursor: null, selection: [] });
  });
});

describe('uniqueUsers', () => {
  it('lists a person once across tabs', () => {
    const peer = { clientId: 1, user: ada, cursor: null, selection: [] };
    expect(uniqueUsers([peer, { ...peer, clientId: 2 }])).toEqual([ada]);
  });
});
