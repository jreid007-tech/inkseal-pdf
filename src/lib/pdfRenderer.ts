import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfJsDocument = pdfjsLib.PDFDocumentProxy;

export async function loadPdfJsDocument(bytes: Uint8Array): Promise<PdfJsDocument> {
  // Copy slice because pdfjs transfers the underlying ArrayBuffer to the worker
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    useSystemFonts: true,
  });
  return loadingTask.promise;
}

export async function renderPdfPageToCanvas(
  pdfDoc: PdfJsDocument,
  pageIndexZeroBased: number,
  canvas: HTMLCanvasElement,
  scale: number,
  extraRotationCw = 0
): Promise<{ widthCss: number; heightCss: number; baseRotation: number }> {
  const page = await pdfDoc.getPage(pageIndexZeroBased + 1);
  const baseRotation = ((page.rotate || 0) % 360 + 360) % 360;
  const totalRotation = (baseRotation + extraRotationCw) % 360;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssViewport = page.getViewport({ scale, rotation: totalRotation });
  const renderViewport = page.getViewport({ scale: scale * dpr, rotation: totalRotation });

  canvas.width = Math.max(1, Math.floor(renderViewport.width));
  canvas.height = Math.max(1, Math.floor(renderViewport.height));
  canvas.style.width = `${cssViewport.width}px`;
  canvas.style.height = `${cssViewport.height}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { widthCss: cssViewport.width, heightCss: cssViewport.height, baseRotation };
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport: renderViewport,
  }).promise;

  return {
    widthCss: cssViewport.width,
    heightCss: cssViewport.height,
    baseRotation,
  };
}
