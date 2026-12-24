import { describe, expect, it } from 'vitest';
import { isSessionExpiry } from '../../src/api/http';

describe('isSessionExpiry', () => {
  it('treats a 401 on an authenticated call as the end of the session', () => {
    expect(isSessionExpiry('/boards/b1', 401, true)).toBe(true);
    expect(isSessionExpiry('/auth/me', 401, true)).toBe(true);
  });

  it('ignores wrong credentials at sign-in, other statuses and anonymous calls', () => {
    expect(isSessionExpiry('/auth/login', 401, true)).toBe(false);
    expect(isSessionExpiry('/auth/signup', 401, true)).toBe(false);
    expect(isSessionExpiry('/boards/b1', 403, true)).toBe(false);
    expect(isSessionExpiry('/boards/b1', 401, false)).toBe(false);
  });
});
