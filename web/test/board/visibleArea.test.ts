import { describe, expect, it } from 'vitest';
import { visibleArea } from '../../src/board/visibleArea';

describe('visibleArea', () => {
  it('is the whole window without a side panel', () => {
    expect(visibleArea({ width: 1280, height: 800 }, false)).toEqual({ width: 1280, height: 800 });
  });

  it('leaves out what an open side panel covers', () => {
    expect(visibleArea({ width: 1280, height: 800 }, true)).toEqual({ width: 888, height: 800 });
  });

  it('ignores the panel on a narrow window, where almost nothing is left beside it', () => {
    expect(visibleArea({ width: 600, height: 800 }, true)).toEqual({ width: 600, height: 800 });
  });
});
