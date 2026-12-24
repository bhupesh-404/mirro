import { describe, expect, it } from 'vitest';
import { isRealDoubleClick, type Press } from '../../../src/board/canvas/doubleClick';

const press = (x: number, y: number, tool: Press['tool'] = 'select'): Press => ({ x, y, tool });

describe('isRealDoubleClick', () => {
  it('accepts two select-tool presses on the same spot', () => {
    expect(isRealDoubleClick([press(100, 100), press(103, 98)])).toBe(true);
  });

  it('rejects two quick clicks far apart', () => {
    expect(isRealDoubleClick([press(100, 100), press(300, 100)])).toBe(false);
  });

  it('rejects a pair that started with a creation tool', () => {
    expect(isRealDoubleClick([press(100, 100, 'sticky'), press(100, 100)])).toBe(false);
  });

  it('only looks at the last two presses', () => {
    expect(isRealDoubleClick([press(0, 0, 'sticky'), press(50, 50), press(51, 50)])).toBe(true);
  });

  it('needs two presses', () => {
    expect(isRealDoubleClick([press(1, 1)])).toBe(false);
  });
});
