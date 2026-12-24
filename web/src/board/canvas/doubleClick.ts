import type { Tool } from '../boardUi';

/** One press on the stage: where it landed (screen pixels) and which tool was active. */
export interface Press {
  x: number;
  y: number;
  tool: Tool;
}

/** Presses further apart than this are two separate clicks, not a double-click. */
const MAX_DISTANCE_PX = 8;

/**
 * Konva reports any two clicks within 400 ms as a double-click, wherever they land. A real double-click is two
 * presses with the select tool on (nearly) the same spot. Without this check, quickly placing two notes with
 * the sticky tool also fired "double-click on empty canvas" and dropped a third, empty note.
 */
export function isRealDoubleClick(presses: readonly Press[]): boolean {
  if (presses.length < 2) return false;
  const [first, second] = presses.slice(-2);
  return (
    first.tool === 'select' &&
    second.tool === 'select' &&
    Math.hypot(second.x - first.x, second.y - first.y) <= MAX_DISTANCE_PX
  );
}
