import type * as Y from 'yjs';

/** One splice: delete `deleteCount` characters at `index`, then insert `insert` there. */
export interface TextChange {
  index: number;
  deleteCount: number;
  insert: string;
}

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/**
 * The smallest single splice that turns `before` into `after`: keep the common prefix and suffix and
 * replace what lies between. Typing, pasting and deleting a selection are each exactly one such splice.
 */
export function diffText(before: string, after: string): TextChange | null {
  if (before === after) return null;

  let start = 0;
  const shorter = Math.min(before.length, after.length);
  while (start < shorter && before[start] === after[start]) start++;
  // Never cut an emoji (a surrogate pair) in half.
  if (start > 0 && isHighSurrogate(before.charCodeAt(start - 1))) start--;

  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore--;
    endAfter--;
  }
  if (endBefore < before.length && isLowSurrogate(before.charCodeAt(endBefore))) {
    endBefore++;
    endAfter++;
  }

  return { index: start, deleteCount: endBefore - start, insert: after.slice(start, endAfter) };
}

/**
 * Makes `text` read `after` by applying only the changed characters, so a concurrent edit by someone else
 * elsewhere in the same text survives the merge. Call inside a transaction.
 */
export function applyTextChange(text: Y.Text, after: string): void {
  const change = diffText(text.toString(), after);
  if (!change) return;
  if (change.deleteCount > 0) text.delete(change.index, change.deleteCount);
  if (change.insert) text.insert(change.index, change.insert);
}

/** Moves a caret across a remote change (a Y.Text delta) so it stays beside the same characters. */
export function shiftCaret(caret: number, delta: Y.YTextEvent['delta']): number {
  let oldIndex = 0;
  let shift = 0;
  for (const op of delta) {
    if (op.retain) {
      oldIndex += op.retain;
    } else if (op.insert !== undefined) {
      if (oldIndex < caret) shift += typeof op.insert === 'string' ? op.insert.length : 1;
    } else if (op.delete) {
      if (oldIndex < caret) shift -= Math.min(op.delete, caret - oldIndex);
      oldIndex += op.delete;
    }
  }
  return caret + shift;
}
