import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  base64ToBytes,
  bytesToBase64,
  createBlankPdfBytes,
  exportEditedPdf,
  inspectPdfMetadata,
  visualBoxToPdfTransform,
  visualToPdfPoint,
} from './pdfEngine';
import type { Annotation, PdfPageModel } from '../types/editor';

// Minimal valid 1x1 blue PNG data URL for testing signature & image embedding
const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWPjfDwAEfQHzbpFsPDAAAAAElFTkSuQmCC';

describe('Coordinate mapping helpers', () => {
  it('maps corners accurately across 0, 90, 180, and 270 degree page rotations', () => {
    const W = 600;
    const H = 800;

    // 0 deg: top-left visual (0,0) -> PDF (0, H)
    expect(visualToPdfPoint(0, 0, W, H, 0)).toEqual({ x: 0, y: 800 });
    expect(visualToPdfPoint(100, 200, W, H, 0)).toEqual({ x: 100, y: 600 });

    // 90 deg CW: visual (0,0) -> PDF (0,0); visual (H,0) -> PDF (0,H)
    expect(visualToPdfPoint(0, 0, W, H, 90)).toEqual({ x: 0, y: 0 });
    expect(visualToPdfPoint(H, 0, W, H, 90)).toEqual({ x: 0, y: H });

    // 180 deg: visual (0,0) -> PDF (W,0)
    expect(visualToPdfPoint(0, 0, W, H, 180)).toEqual({ x: W, y: 0 });

    // 270 deg CW: visual (0,0) -> PDF (W,H)
    expect(visualToPdfPoint(0, 0, W, H, 270)).toEqual({ x: W, y: H });
  });

  it('computes accurate box origin and rotation for visualBoxToPdfTransform', () => {
    const tf0 = visualBoxToPdfTransform(50, 100, 200, 80, 600, 800, 0, 0);
    expect(tf0.x).toBeCloseTo(50);
    expect(tf0.y).toBeCloseTo(620); // 800 - (100 + 80)
    expect(tf0.rotateDeg).toBe(0);

    const tf90 = visualBoxToPdfTransform(40, 60, 120, 50, 600, 800, 90, 0);
    expect(tf90.x).toBeCloseTo(110); // vy + vh = 60 + 50
    expect(tf90.y).toBeCloseTo(40); // vx = 40
    expect(tf90.rotateDeg).toBe(90);
  });
});

describe('Base64 round-trip', () => {
  it('round-trips arbitrary binary buffers losslessly', () => {
    const raw = new Uint8Array([0, 1, 2, 127, 128, 254, 255]);
    const b64 = bytesToBase64(raw);
    const decoded = base64ToBytes(b64);
    expect(Array.from(decoded)).toEqual(Array.from(raw));
  });
});

describe('PDF engine round-trip editing & signing', () => {
  it('embeds signatures, text, whiteout, shapes, freehand ink, and handles page reorder/rotate/merge', async () => {
    const docA = await createBlankPdfBytes(612, 792);
    // Create a 2-page second PDF to test merging
    const tmpB = await PDFDocument.create();
    tmpB.addPage([612, 792]);
    tmpB.addPage([500, 700]);
    const docB = await tmpB.save();

    const pages: PdfPageModel[] = [
      { id: 'p1', sourceDocIndex: 0, sourcePageIndex: 0, extraRotation: 90, widthPt: 612, heightPt: 792 },
      { id: 'p_blank', sourceDocIndex: -1, sourcePageIndex: -1, extraRotation: 0, widthPt: 612, heightPt: 792 },
      { id: 'p_merged', sourceDocIndex: 1, sourcePageIndex: 1, extraRotation: 0, widthPt: 500, heightPt: 700 },
    ];

    const annotations: Annotation[] = [
      {
        id: 'a_sig',
        pageId: 'p1',
        type: 'signature',
        dataUrl: SAMPLE_PNG_DATA_URL,
        x: 0.1,
        y: 0.7,
        width: 0.25,
        height: 0.08,
        rotation: 0,
        opacity: 1,
      },
      {
        id: 'a_text',
        pageId: 'p1',
        type: 'text',
        text: 'Signed by Justin\nDec 16, 2026',
        fontFamily: 'Helvetica',
        fontSize: 14,
        color: '#0f172a',
        bold: true,
        backgroundColor: '#ffffff',
        x: 0.1,
        y: 0.2,
        width: 0.4,
        height: 0.1,
      },
      {
        id: 'a_whiteout',
        pageId: 'p_blank',
        type: 'whiteout',
        fillColor: '#ffffff',
        x: 0.2,
        y: 0.2,
        width: 0.3,
        height: 0.05,
      },
      {
        id: 'a_highlight',
        pageId: 'p_blank',
        type: 'highlight',
        color: '#fde047',
        x: 0.2,
        y: 0.3,
        width: 0.3,
        height: 0.04,
        opacity: 0.35,
      },
      {
        id: 'a_check',
        pageId: 'p_merged',
        type: 'check',
        strokeColor: '#16a34a',
        strokeWidth: 3,
        x: 0.5,
        y: 0.5,
        width: 0.05,
        height: 0.05,
      },
      {
        id: 'a_draw',
        pageId: 'p_merged',
        type: 'draw',
        strokeColor: '#1d4ed8',
        strokeWidth: 2,
        x: 0.1,
        y: 0.1,
        width: 0.2,
        height: 0.1,
        points: [
          { x: 0, y: 0.5 },
          { x: 0.5, y: 0.1 },
          { x: 1, y: 0.8 },
        ],
      },
    ];

    const exported = await exportEditedPdf({
      sourceDocs: [docA, docB],
      pages,
      annotations,
    });

    const inspected = await inspectPdfMetadata(exported);
    expect(inspected.pages.length).toBe(3);
    expect(inspected.pages[0].rotation).toBe(90);
    expect(inspected.pages[2].widthPt).toBe(500);
    expect(inspected.pages[2].heightPt).toBe(700);
  });

  it('fills and persists AcroForm text fields and checkboxes', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([612, 792]);
    const form = doc.getForm();
    const nameField = form.createTextField('signer_name');
    nameField.addToPage(page, { x: 50, y: 700, width: 200, height: 24 });
    const agreeBox = form.createCheckBox('agree_terms');
    agreeBox.addToPage(page, { x: 50, y: 650, width: 18, height: 18 });
    const origBytes = await doc.save();

    const meta = await inspectPdfMetadata(origBytes);
    expect(meta.formFields).toHaveLength(2);

    const exported = await exportEditedPdf({
      sourceDocs: [origBytes],
      pages: [
        { id: 'p0', sourceDocIndex: 0, sourcePageIndex: 0, extraRotation: 0, widthPt: 612, heightPt: 792 },
      ],
      annotations: [],
      formFields: [
        { name: 'signer_name', type: 'text', value: 'Justin Reid' },
        { name: 'agree_terms', type: 'checkbox', value: true },
      ],
      flattenForms: false,
    });

    const after = await inspectPdfMetadata(exported);
    expect(after.formFields.find((f) => f.name === 'signer_name')?.value).toBe('Justin Reid');
    expect(after.formFields.find((f) => f.name === 'agree_terms')?.value).toBe(true);
  });
});
