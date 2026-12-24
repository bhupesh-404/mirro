import { FONT_FAMILY, TEXT_COLOR } from '../canvas/textStyle';
import {
  connectorSegment,
  lookupIn,
  objectBounds,
  sortForRender,
  unionRects,
  type BoardObject,
  type ObjectLookup,
  type ObjectMap,
  type Point,
  type Size,
} from '../model';
import { isBox, LINE_HEIGHT, SHAPES, type BoxType, type Outline } from '../shapes';

/** Width in pixels of `text` at a font size; the browser version measures with a canvas. */
export type MeasureText = (text: string, fontSize: number, bold: boolean) => number;

const PADDING = 40;
const ARROW_SIZE = 10;

/**
 * The whole board as an SVG document, built from the object data rather than the canvas, so it includes objects
 * outside the window (which the canvas does not draw). Returns null for an empty board.
 */
export function boardToSvg(objects: ObjectMap, measure: MeasureText): { svg: string; size: Size } | null {
  const lookup = lookupIn(objects);
  const sorted = sortForRender(objects.values());
  const bounds = unionRects(sorted.map((o) => objectBounds(o, lookup)));
  if (!bounds) return null;

  const x = bounds.x - PADDING;
  const y = bounds.y - PADDING;
  const size = { width: Math.ceil(bounds.w + PADDING * 2), height: Math.ceil(bounds.h + PADDING * 2) };
  const body = sorted.map((o) => objectSvg(o, lookup, measure)).join('\n');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="${x} ${y} ${size.width} ${size.height}" font-family="${escapeXml(FONT_FAMILY)}">\n` +
    `<rect x="${x}" y="${y}" width="${size.width}" height="${size.height}" fill="#FFFFFF"/>\n${body}\n</svg>`;
  return { svg, size };
}

function objectSvg(o: BoardObject, lookup: ObjectLookup, measure: MeasureText): string {
  if (isBox(o)) return outlineSvg(o, SHAPES[o.type].outline) + textSvg(o, measure);
  const { start, end } = connectorSegment(o, lookup);
  const stroke = svgPaint(o.stroke);
  const head = arrowHead(start, end).map((p) => `${p.x},${p.y}`).join(' ');
  return `<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="${stroke}" stroke-width="2"/><polygon points="${head}" fill="${stroke}"/>`;
}

function outlineSvg({ x, y, w, h, fill, stroke }: BoardObject, outline: Outline): string {
  // Colours are free strings (any editor or the REST API can set them): escape them like any attribute value,
  // so a stray quote cannot break the document or inject markup.
  const border = outline.strokeWidth > 0 ? ` stroke="${svgPaint(stroke)}" stroke-width="${outline.strokeWidth}"` : '';
  const paint = `fill="${svgPaint(fill)}"${border}`;
  switch (outline.kind) {
    case 'rect':
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${outline.cornerRadius}" ${paint}/>`;
    case 'ellipse':
      return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${Math.abs(w) / 2}" ry="${Math.abs(h) / 2}" ${paint}/>`;
    case 'polygon':
      return `<polygon points="${outline.points.map(([px, py]) => `${x + px * w},${y + py * h}`).join(' ')}" ${paint}/>`;
  }
}

/** The object's text, wrapped into its text box the way the canvas wraps it. */
function textSvg(o: BoardObject & { type: BoxType }, measure: MeasureText): string {
  if (!o.text) return '';
  const box = SHAPES[o.type].textBox(o);
  const lineHeight = o.fontSize * LINE_HEIGHT;
  const maxLines = Math.max(1, Math.floor(box.height / lineHeight));
  const lines = wrapText(o.text, box.width, (text) => measure(text, o.fontSize, box.bold));
  const shown = lines.length > maxLines ? [...lines.slice(0, maxLines - 1), `${lines[maxLines - 1]}…`] : lines;
  const top = o.y + box.y + (box.verticalAlign === 'middle' ? (box.height - shown.length * lineHeight) / 2 : 0);
  const centred = box.align === 'center';
  const x = o.x + box.x + (centred ? box.width / 2 : 0);
  const spans = shown
    .map((line, i) => `<tspan x="${x}" y="${top + i * lineHeight + o.fontSize}">${escapeXml(line)}</tspan>`)
    .join('');
  return `<text font-size="${o.fontSize}" fill="${TEXT_COLOR}"${box.bold ? ' font-weight="700"' : ''}${centred ? ' text-anchor="middle"' : ''}>${spans}</text>`;
}

/** Word-wraps text to a width; explicit line breaks are kept and a single over-long word gets its own line. */
export function wrapText(text: string, maxWidth: number, width: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && width(candidate) > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Triangle at `end`, pointing away from `start`. */
export function arrowHead(start: Point, end: Point, size = ARROW_SIZE): Point[] {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const back = (offset: number) => ({
    x: end.x - size * Math.cos(angle + offset),
    y: end.y - size * Math.sin(angle + offset),
  });
  return [end, back(Math.PI / 6), back(-Math.PI / 6)];
}

/**
 * A colour as an SVG paint value. `transparent` is only understood by browsers (it is not in SVG 1.1), and
 * other viewers such as design tools and PDF converters paint an unknown value black, so it becomes `none`.
 * Anything else is escaped like any attribute value.
 */
export function svgPaint(color: string | undefined | null): string {
  const value = (color ?? '').trim();
  return value === '' || value.toLowerCase() === 'transparent' ? 'none' : escapeXml(value);
}

export function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
}
