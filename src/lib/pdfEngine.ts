import {
  PDFDocument,
  StandardFonts,
  rgb,
  degrees,
  PDFTextField,
  PDFCheckBox,
} from 'pdf-lib';
import type {
  AcroFormFieldInfo,
  Annotation,
  FontFamilyKey,
  PdfPageModel,
} from '../types/editor';

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

/**
 * Convert a point in visual (rendered) page coordinates (origin top-left, X right, Y down)
 * into unrotated PDF page coordinates (origin bottom-left, X right, Y up), accounting for
 * the page's total clockwise rotation (0, 90, 180, 270).
 */
export function visualToPdfPoint(
  vx: number,
  vy: number,
  unrotatedW: number,
  unrotatedH: number,
  pageRotationCw: number
): { x: number; y: number } {
  const rot = ((pageRotationCw % 360) + 360) % 360;
  switch (rot) {
    case 90:
      return { x: vy, y: vx };
    case 180:
      return { x: unrotatedW - vx, y: vy };
    case 270:
      return { x: unrotatedW - vy, y: unrotatedH - vx };
    case 0:
    default:
      return { x: vx, y: unrotatedH - vy };
  }
}

/**
 * Given a visual bounding box (vx, vy, vw, vh) with optional clockwise annotation rotation,
 * compute the exact PDF origin (bottom-left of the local unrotated element) and PDF CCW rotation angle.
 */
export function visualBoxToPdfTransform(
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  unrotatedW: number,
  unrotatedH: number,
  pageRotationCw: number,
  annotationRotationCw = 0
): { x: number; y: number; rotateDeg: number } {
  const cx = vx + vw / 2;
  const cy = vy + vh / 2;
  const theta = (annotationRotationCw * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);

  // Bottom-left of visual box relative to center is (-vw/2, +vh/2)
  const dx = -vw / 2;
  const dy = vh / 2;
  const rotDx = dx * cos - dy * sin;
  const rotDy = dx * sin + dy * cos;

  const blVisualX = cx + rotDx;
  const blVisualY = cy + rotDy;

  const pdfPt = visualToPdfPoint(blVisualX, blVisualY, unrotatedW, unrotatedH, pageRotationCw);
  const rotateDeg = (((pageRotationCw - annotationRotationCw) % 360) + 360) % 360;
  return { x: pdfPt.x, y: pdfPt.y, rotateDeg };
}

export async function createBlankPdfBytes(widthPt = 612, heightPt = 792): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([widthPt, heightPt]);
  return doc.save();
}

export interface InspectedPdf {
  pages: { widthPt: number; heightPt: number; rotation: number }[];
  formFields: AcroFormFieldInfo[];
}

export async function inspectPdfMetadata(bytes: Uint8Array): Promise<InspectedPdf> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages().map((page) => {
    const { width, height } = page.getSize();
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    return { widthPt: width, heightPt: height, rotation };
  });

  const formFields: AcroFormFieldInfo[] = [];
  try {
    const form = doc.getForm();
    for (const field of form.getFields()) {
      if (field instanceof PDFTextField) {
        formFields.push({
          name: field.getName(),
          type: 'text',
          value: field.getText() ?? '',
        });
      } else if (field instanceof PDFCheckBox) {
        formFields.push({
          name: field.getName(),
          type: 'checkbox',
          value: field.isChecked(),
        });
      }
    }
  } catch {
    // Document has no AcroForm or malformed form dictionary — safely ignore
  }

  return { pages, formFields };
}

function getStandardFontEnum(family: FontFamilyKey, bold?: boolean, italic?: boolean): StandardFonts {
  if (family === 'TimesRoman') {
    if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
    if (bold) return StandardFonts.TimesRomanBold;
    if (italic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (family === 'Courier') {
    if (bold && italic) return StandardFonts.CourierBoldOblique;
    if (bold) return StandardFonts.CourierBold;
    if (italic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (bold && italic) return StandardFonts.HelveticaBoldOblique;
  if (bold) return StandardFonts.HelveticaBold;
  if (italic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}

function decodeDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Invalid image data URL');
  }
  return {
    mime: match[1].toLowerCase(),
    bytes: base64ToBytes(match[2]),
  };
}

export interface ExportPdfOptions {
  sourceDocs: Uint8Array[];
  pages: PdfPageModel[];
  annotations: Annotation[];
  formFields?: AcroFormFieldInfo[];
  flattenForms?: boolean;
}

export async function exportEditedPdf({
  sourceDocs,
  pages,
  annotations,
  formFields = [],
  flattenForms = false,
}: ExportPdfOptions): Promise<Uint8Array> {
  // Fast path: if only 1 source doc, pages are unchanged in count/order/source, and there are form fields,
  // load sourceDocs[0] directly so AcroForm fields stay intact!
  const isPureSingleSourceInOrder =
    sourceDocs.length === 1 &&
    formFields.length > 0 &&
    pages.every((p, idx) => p.sourceDocIndex === 0 && p.sourcePageIndex === idx);

  let outDoc: PDFDocument;
  const loadedSources: PDFDocument[] = [];

  if (isPureSingleSourceInOrder) {
    outDoc = await PDFDocument.load(sourceDocs[0], { ignoreEncryption: true });
    // Remove trailing pages if any were deleted from the end
    while (outDoc.getPageCount() > pages.length) {
      outDoc.removePage(outDoc.getPageCount() - 1);
    }
    // Apply AcroForm values
    try {
      const form = outDoc.getForm();
      for (const info of formFields) {
        try {
          if (info.type === 'text') {
            form.getTextField(info.name).setText(String(info.value ?? ''));
          } else if (info.type === 'checkbox') {
            const cb = form.getCheckBox(info.name);
            if (info.value) cb.check();
            else cb.uncheck();
          }
        } catch {
          // Ignore individual field failures
        }
      }
      if (flattenForms) {
        form.flatten();
      }
    } catch {
      // No form
    }
  } else {
    outDoc = await PDFDocument.create();
    for (const buf of sourceDocs) {
      loadedSources.push(await PDFDocument.load(buf, { ignoreEncryption: true }));
    }

    for (const p of pages) {
      if (p.sourceDocIndex < 0 || p.sourcePageIndex < 0) {
        outDoc.addPage([p.widthPt || 612, p.heightPt || 792]);
      } else {
        const src = loadedSources[p.sourceDocIndex];
        const [copied] = await outDoc.copyPages(src, [p.sourcePageIndex]);
        outDoc.addPage(copied);
      }
    }
  }

  // Embed cache for fonts and images to keep output PDF compact
  const fontCache = new Map<StandardFonts, Awaited<ReturnType<PDFDocument['embedFont']>>>();
  const imageCache = new Map<string, Awaited<ReturnType<PDFDocument['embedPng']>>>();

  const getFont = async (family: FontFamilyKey, bold?: boolean, italic?: boolean) => {
    const key = getStandardFontEnum(family, bold, italic);
    let font = fontCache.get(key);
    if (!font) {
      font = await outDoc.embedFont(key);
      fontCache.set(key, font);
    }
    return font;
  };

  const getImage = async (dataUrl: string) => {
    let img = imageCache.get(dataUrl);
    if (!img) {
      const { mime, bytes } = decodeDataUrl(dataUrl);
      if (mime.includes('jpeg') || mime.includes('jpg')) {
        img = await outDoc.embedJpg(bytes);
      } else {
        img = await outDoc.embedPng(bytes);
      }
      imageCache.set(dataUrl, img);
    }
    return img;
  };

  const outPages = outDoc.getPages();

  for (let i = 0; i < pages.length; i++) {
    const pageModel = pages[i];
    const pdfPage = outPages[i];
    if (!pdfPage) continue;

    const origRot = ((pdfPage.getRotation().angle % 360) + 360) % 360;
    const totalRot = (origRot + (pageModel.extraRotation || 0)) % 360;
    if (pageModel.extraRotation) {
      pdfPage.setRotation(degrees(totalRot));
    }

    const { width: unrotW, height: unrotH } = pdfPage.getSize();
    const isSwapped = totalRot === 90 || totalRot === 270;
    const visW = isSwapped ? unrotH : unrotW;
    const visH = isSwapped ? unrotW : unrotH;

    const pageAnns = annotations.filter((a) => a.pageId === pageModel.id);

    for (const ann of pageAnns) {
      const vx = ann.x * visW;
      const vy = ann.y * visH;
      const vw = ann.width * visW;
      const vh = ann.height * visH;
      const annRot = ann.rotation || 0;
      const opacity = ann.opacity ?? 1;

      if (ann.type === 'signature' || ann.type === 'image') {
        const embedded = await getImage(ann.dataUrl);
        const tf = visualBoxToPdfTransform(vx, vy, vw, vh, unrotW, unrotH, totalRot, annRot);
        pdfPage.drawImage(embedded, {
          x: tf.x,
          y: tf.y,
          width: vw,
          height: vh,
          rotate: degrees(tf.rotateDeg),
          opacity,
        });
      } else if (ann.type === 'whiteout') {
        const c = hexToRgb(ann.fillColor || '#ffffff');
        const tf = visualBoxToPdfTransform(vx, vy, vw, vh, unrotW, unrotH, totalRot, annRot);
        pdfPage.drawRectangle({
          x: tf.x,
          y: tf.y,
          width: vw,
          height: vh,
          color: rgb(c.r, c.g, c.b),
          rotate: degrees(tf.rotateDeg),
          opacity,
        });
      } else if (ann.type === 'highlight') {
        const c = hexToRgb(ann.color || '#fde047');
        const tf = visualBoxToPdfTransform(vx, vy, vw, vh, unrotW, unrotH, totalRot, annRot);
        pdfPage.drawRectangle({
          x: tf.x,
          y: tf.y,
          width: vw,
          height: vh,
          color: rgb(c.r, c.g, c.b),
          rotate: degrees(tf.rotateDeg),
          opacity: ann.opacity ?? 0.35,
        });
      } else if (ann.type === 'text') {
        const font = await getFont(ann.fontFamily, ann.bold, ann.italic);
        const c = hexToRgb(ann.color || '#0f172a');

        if (ann.backgroundColor && ann.backgroundColor !== 'transparent') {
          const bg = hexToRgb(ann.backgroundColor);
          const bgTf = visualBoxToPdfTransform(vx, vy, vw, vh, unrotW, unrotH, totalRot, annRot);
          pdfPage.drawRectangle({
            x: bgTf.x,
            y: bgTf.y,
            width: vw,
            height: vh,
            color: rgb(bg.r, bg.g, bg.b),
            rotate: degrees(bgTf.rotateDeg),
            opacity,
          });
        }

        const fontSize = Math.max(6, ann.fontSize || 14);
        const lineHeight = fontSize * 1.25;
        const lines = (ann.text || '').split('\n');
        const padX = 4;
        const padTop = 3;

        for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
          const line = lines[lineIdx];
          if (!line) continue;
          // Baseline of lineIdx inside visual box
          const baselineVisualY = vy + padTop + fontSize * 0.9 + lineIdx * lineHeight;
          const lineStartVisualX = vx + padX;
          // If box is rotated, rotate baseline start around box center
          const cx = vx + vw / 2;
          const cy = vy + vh / 2;
          const theta = (annRot * Math.PI) / 180;
          const dx = lineStartVisualX - cx;
          const dy = baselineVisualY - cy;
          const rx = cx + dx * Math.cos(theta) - dy * Math.sin(theta);
          const ry = cy + dx * Math.sin(theta) + dy * Math.cos(theta);
          const pt = visualToPdfPoint(rx, ry, unrotW, unrotH, totalRot);
          const rotateDeg = (((totalRot - annRot) % 360) + 360) % 360;

          pdfPage.drawText(line, {
            x: pt.x,
            y: pt.y,
            size: fontSize,
            font,
            color: rgb(c.r, c.g, c.b),
            rotate: degrees(rotateDeg),
            opacity,
          });
        }
      } else if (ann.type === 'rect') {
        const sc = hexToRgb(ann.strokeColor || '#2563eb');
        const tf = visualBoxToPdfTransform(vx, vy, vw, vh, unrotW, unrotH, totalRot, annRot);
        const fillObj =
          ann.fillColor && ann.fillColor !== 'transparent'
            ? (() => {
                const fc = hexToRgb(ann.fillColor!);
                return { color: rgb(fc.r, fc.g, fc.b) };
              })()
            : {};
        pdfPage.drawRectangle({
          x: tf.x,
          y: tf.y,
          width: vw,
          height: vh,
          borderColor: rgb(sc.r, sc.g, sc.b),
          borderWidth: ann.strokeWidth || 2,
          rotate: degrees(tf.rotateDeg),
          opacity,
          borderOpacity: opacity,
          ...fillObj,
        });
      } else if (ann.type === 'ellipse') {
        const sc = hexToRgb(ann.strokeColor || '#2563eb');
        const centerPdf = visualToPdfPoint(vx + vw / 2, vy + vh / 2, unrotW, unrotH, totalRot);
        const xScale = isSwapped ? vh / 2 : vw / 2;
        const yScale = isSwapped ? vw / 2 : vh / 2;
        const fillObj =
          ann.fillColor && ann.fillColor !== 'transparent'
            ? (() => {
                const fc = hexToRgb(ann.fillColor!);
                return { color: rgb(fc.r, fc.g, fc.b) };
              })()
            : {};
        pdfPage.drawEllipse({
          x: centerPdf.x,
          y: centerPdf.y,
          xScale: Math.max(1, xScale),
          yScale: Math.max(1, yScale),
          borderColor: rgb(sc.r, sc.g, sc.b),
          borderWidth: ann.strokeWidth || 2,
          opacity,
          borderOpacity: opacity,
          ...fillObj,
        });
      } else if (ann.type === 'line') {
        const sc = hexToRgb(ann.strokeColor || '#0f172a');
        const p1 = visualToPdfPoint(vx, vy + vh / 2, unrotW, unrotH, totalRot);
        const p2 = visualToPdfPoint(vx + vw, vy + vh / 2, unrotW, unrotH, totalRot);
        pdfPage.drawLine({
          start: p1,
          end: p2,
          thickness: ann.strokeWidth || 2,
          color: rgb(sc.r, sc.g, sc.b),
          opacity,
        });
      } else if (ann.type === 'check') {
        const sc = hexToRgb(ann.strokeColor || '#16a34a');
        const thick = ann.strokeWidth || Math.max(2, Math.min(vw, vh) * 0.14);
        const p1 = visualToPdfPoint(vx + vw * 0.14, vy + vh * 0.54, unrotW, unrotH, totalRot);
        const p2 = visualToPdfPoint(vx + vw * 0.4, vy + vh * 0.82, unrotW, unrotH, totalRot);
        const p3 = visualToPdfPoint(vx + vw * 0.88, vy + vh * 0.18, unrotW, unrotH, totalRot);
        pdfPage.drawLine({ start: p1, end: p2, thickness: thick, color: rgb(sc.r, sc.g, sc.b), opacity });
        pdfPage.drawLine({ start: p2, end: p3, thickness: thick, color: rgb(sc.r, sc.g, sc.b), opacity });
      } else if (ann.type === 'cross') {
        const sc = hexToRgb(ann.strokeColor || '#dc2626');
        const thick = ann.strokeWidth || Math.max(2, Math.min(vw, vh) * 0.14);
        const p1 = visualToPdfPoint(vx + vw * 0.18, vy + vh * 0.18, unrotW, unrotH, totalRot);
        const p2 = visualToPdfPoint(vx + vw * 0.82, vy + vh * 0.82, unrotW, unrotH, totalRot);
        const p3 = visualToPdfPoint(vx + vw * 0.82, vy + vh * 0.18, unrotW, unrotH, totalRot);
        const p4 = visualToPdfPoint(vx + vw * 0.18, vy + vh * 0.82, unrotW, unrotH, totalRot);
        pdfPage.drawLine({ start: p1, end: p2, thickness: thick, color: rgb(sc.r, sc.g, sc.b), opacity });
        pdfPage.drawLine({ start: p3, end: p4, thickness: thick, color: rgb(sc.r, sc.g, sc.b), opacity });
      } else if (ann.type === 'draw' && ann.points.length >= 2) {
        const sc = hexToRgb(ann.strokeColor || '#1e3a8a');
        const thick = ann.strokeWidth || 2.5;
        for (let k = 1; k < ann.points.length; k++) {
          const prev = ann.points[k - 1];
          const curr = ann.points[k];
          const p1 = visualToPdfPoint(vx + prev.x * vw, vy + prev.y * vh, unrotW, unrotH, totalRot);
          const p2 = visualToPdfPoint(vx + curr.x * vw, vy + curr.y * vh, unrotW, unrotH, totalRot);
          pdfPage.drawLine({
            start: p1,
            end: p2,
            thickness: thick,
            color: rgb(sc.r, sc.g, sc.b),
            opacity,
          });
        }
      }
    }
  }

  return outDoc.save();
}
