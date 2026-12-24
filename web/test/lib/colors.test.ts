import { describe, expect, it } from 'vitest';
import { colorForUser, initials } from '../../src/lib/colors';

describe('colorForUser', () => {
  it('gives the same colour for the same id', () => {
    expect(colorForUser('8b3e-user')).toBe(colorForUser('8b3e-user'));
    expect(colorForUser('8b3e-user')).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe('initials', () => {
  it('uses the first and last name', () => {
    expect(initials('Ada Byron Lovelace')).toBe('AL');
    expect(initials('grace')).toBe('GR');
    expect(initials('  ')).toBe('?');
  });
});
