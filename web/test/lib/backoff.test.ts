import { describe, expect, it } from 'vitest';
import { backoffDelay } from '../../src/lib/backoff';

describe('backoffDelay', () => {
  it('doubles from the base delay', () => {
    expect([0, 1, 2, 3].map((attempt) => backoffDelay(attempt))).toEqual([1_000, 2_000, 4_000, 8_000]);
  });

  it('never exceeds the maximum', () => {
    expect(backoffDelay(4)).toBe(10_000);
    expect(backoffDelay(1_000)).toBe(10_000);
    expect(backoffDelay(5, 500, 3_000)).toBe(3_000);
  });

  it('treats odd attempts as the first one', () => {
    expect(backoffDelay(-3)).toBe(1_000);
  });
});
