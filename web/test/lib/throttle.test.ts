import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { throttle } from '../../src/lib/throttle';

describe('throttle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs the first call at once and the latest call at the end of the window', () => {
    const calls: number[] = [];
    const send = throttle((n: number) => calls.push(n), 50);

    send(1);
    send(2);
    send(3);
    expect(calls).toEqual([1]);

    vi.advanceTimersByTime(50);
    expect(calls).toEqual([1, 3]);
  });

  it('runs again at once after a quiet window', () => {
    const calls: number[] = [];
    const send = throttle((n: number) => calls.push(n), 50);
    send(1);
    vi.advanceTimersByTime(100);
    send(2);
    expect(calls).toEqual([1, 2]);
  });

  it('drops a pending call when cancelled', () => {
    const calls: number[] = [];
    const send = throttle((n: number) => calls.push(n), 50);
    send(1);
    send(2);
    send.cancel();
    vi.advanceTimersByTime(100);
    expect(calls).toEqual([1]);
  });
});
