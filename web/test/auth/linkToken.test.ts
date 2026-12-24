import { describe, expect, it } from 'vitest';
import { shouldAdoptLinkToken } from '../../src/auth/linkToken';

describe('shouldAdoptLinkToken', () => {
  it('uses the link token when eval hooks are on', () => {
    expect(shouldAdoptLinkToken({ evalHooks: true, aiProvider: 'stub' })).toBe(true);
  });

  it('ignores it when the server says eval hooks are off', () => {
    expect(shouldAdoptLinkToken({ evalHooks: false, aiProvider: 'claude' })).toBe(false);
  });

  it('keeps it when the config could not be read', () => {
    expect(shouldAdoptLinkToken(null)).toBe(true);
  });
});
