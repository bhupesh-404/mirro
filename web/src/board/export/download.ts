import { FONT_FAMILY } from '../canvas/textLayout';
import type { Size } from '../model/geometry';
import type { ObjectMap } from '../model/scene';
import { boardToSvg, type MeasureText } from './svgExport';

export type ExportFormat = 'png' | 'svg' | 'pdf';

/** Largest side of an exported image, in pixels; browsers refuse bigger canvases. */
const MAX_PIXELS = 8192;
/** Largest side of a PDF page, in points (20 inches). */
const MAX_PDF_POINTS = 1440;

const canvasMeasure = (): MeasureText => {
  const context = document.createElement('canvas').getContext('2d')!;
  return (text, fontSize, bold) => {
    context.font = `${bold ? '700 ' : ''}${fontSize}px ${FONT_FAMILY}`;
    return context.measureText(text).width;
  };
};

/** An export failure with a message meant for the user. */
export class ExportError extends Error {}

/** A sentence for the user about a failed export. */
export function exportErrorMessage(error: unknown): string {
  return error instanceof ExportError ? error.message : 'something went wrong while building the file.';
}

/** Exports the whole board. Resolves false when the board is empty; rejects (with an ExportError where known) on failure. */
export async function exportBoard(objects: ObjectMap, format: ExportFormat, name: string): Promise<boolean> {
  const result = boardToSvg(objects, canvasMeasure());
  if (!result) return false;
  const svgBlob = new Blob([result.svg], { type: 'image/svg+xml' });
  if (format === 'svg') {
    downloadBlob(svgBlob, `${name}.svg`);
    return true;
  }
  const canvas = await rasterize(svgBlob, result.size);
  if (format === 'png') {
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new ExportError('the image is too large for this browser.');
    downloadBlob(png, `${name}.png`);
    return true;
  }
  const { jsPDF } = await import('jspdf');
  const scale = Math.min(1, MAX_PDF_POINTS / Math.max(result.size.width, result.size.height));
  const page = [result.size.width * scale, result.size.height * scale];
  // Compressed: without it jsPDF stores the image as raw pixels (about 20 MB for a 4000 x 1666 board).
  const pdf = new jsPDF({ orientation: page[0] > page[1] ? 'landscape' : 'portrait', unit: 'pt', format: page, compress: true });
  pdf.addImage(canvas, 'PNG', 0, 0, page[0], page[1], undefined, 'FAST');
  pdf.save(`${name}.pdf`);
  return true;
}

/** Draws the SVG onto a canvas at up to 2x, capped so large boards still export. */
async function rasterize(svg: Blob, size: Size): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(svg);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new ExportError('the board could not be drawn as an image.');
    }
    const scale = Math.min(2, MAX_PIXELS / Math.max(size.width, size.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(size.width * scale);
    canvas.height = Math.round(size.height * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A safe file name from the board title. */
export function fileNameFor(title: string): string {
  return title.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'board';
}
