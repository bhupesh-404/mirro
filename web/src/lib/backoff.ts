/** Exponential backoff: `baseMs`, then doubling on each failed attempt, never more than `maxMs`. */
export function backoffDelay(attempt: number, baseMs = 1_000, maxMs = 10_000): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(maxMs, baseMs * 2 ** Math.min(safeAttempt, 30));
}
