import { describe, expect, it } from 'vitest';
import { makeObject } from '../model/testObjects';
import { arrowHead, boardToSvg, escapeXml, svgPaint, wrapText } from '../../../src/board/export/svgExport';

/** Every character is half the font size wide. */
const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;

describe('wrapText', () => {
  const width = (text: string) => text.length * 10;

  it('breaks lines at word boundaries', () => {
    expect(wrapText('one two three four', 90, width)).toEqual(['one two', 'three', 'four']);
  });

  it('keeps explicit line breaks', () => {
    expect(wrapText('a\nb', 500, width)).toEqual(['a', 'b']);
  });
});

describe('arrowHead', () => {
  it('points along the line', () => {
    const [tip, left, right] = arrowHead({ x: 0, y: 0 }, { x: 100, y: 0 }, 10);
    expect(tip).toEqual({ x: 100, y: 0 });
    expect(left.x).toBeCloseTo(100 - 10 * Math.cos(Math.PI / 6));
    expect(left.y).toBeCloseTo(-right.y);
  });
});

describe('boardToSvg', () => {
  it('returns null for an empty board', () => {
    expect(boardToSvg(new Map(), measure)).toBeNull();
  });

  it('draws every object with escaped text and fits the content', () => {
    const note = makeObject({ id: 'n', type: 'sticky', x: 0, y: 0, text: 'Ship <it> & test' });
    const box = makeObject({ id: 'b', type: 'rect', x: 400, y: 100 });
    const link = makeObject({ id: 'l', type: 'connector', from: 'n', to: 'b' });
    const result = boardToSvg(new Map([note, box, link].map((o) => [o.id, o])), measure)!;

    expect(result.size).toEqual({ width: 640, height: 280 });
    expect(result.svg).toContain('Ship &lt;it&gt; &amp; test');
    expect(result.svg).toContain('<line');
    expect(result.svg.match(/<rect/g)).toHaveLength(3); // background, note, box
  });

  it('escapes colours, so a crafted fill or stroke cannot break out of its attribute', () => {
    const evil = '#fff"/><script>alert(1)</script><rect fill="';
    const note = makeObject({ id: 'n', type: 'sticky', fill: evil, stroke: evil });
    const link = makeObject({ id: 'l', type: 'connector', x: 300, stroke: evil });
    const { svg } = boardToSvg(new Map([note, link].map((o) => [o.id, o])), measure)!;

    expect(svg).not.toContain('<script');
    expect(svg).toContain('fill="#fff&quot;/&gt;&lt;script&gt;');
    expect(svg.match(/<rect/g)).toHaveLength(2); // background, note
  });
});

describe('escapeXml', () => {
  it('escapes markup characters', () => {
    expect(escapeXml(`"a" & 'b'`)).toBe('&quot;a&quot; &amp; &apos;b&apos;');
  });
});

describe('svgPaint', () => {
  it('writes transparent (and a missing colour) as none, which every SVG viewer understands', () => {
    expect(svgPaint('transparent')).toBe('none');
    expect(svgPaint('Transparent ')).toBe('none');
    expect(svgPaint('')).toBe('none');
    expect(svgPaint(undefined)).toBe('none');
  });

  it('keeps real colours and escapes them', () => {
    expect(svgPaint('#FFE58F')).toBe('#FFE58F');
    expect(svgPaint('#fff" onload="x')).toBe('#fff&quot; onload=&quot;x');
  });
});
