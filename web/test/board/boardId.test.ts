import { describe, expect, it } from 'vitest';
import { canonicalBoardId } from '../../src/board/boardId';

describe('canonicalBoardId', () => {
  it('lower-cases a board id from the URL', () => {
    expect(canonicalBoardId('3F2504E0-4F89-11D3-9A0C-0305E82C3301')).toBe('3f2504e0-4f89-11d3-9a0c-0305e82c3301');
  });

  it('leaves a lower-case id alone and copes with a missing one', () => {
    expect(canonicalBoardId('3f2504e0-4f89-11d3-9a0c-0305e82c3301')).toBe('3f2504e0-4f89-11d3-9a0c-0305e82c3301');
    expect(canonicalBoardId(undefined)).toBe('');
  });
});
