/**
 * A board id as taken from a URL, in the one spelling the services use: board ids are UUIDs, and the realtime
 * engine accepts only lower-case ones as document names. `/board/ABC…` and `/board/abc…` open the same board.
 */
export function canonicalBoardId(raw: string | undefined): string {
  return (raw ?? '').trim().toLowerCase();
}
