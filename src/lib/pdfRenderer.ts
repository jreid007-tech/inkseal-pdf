import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfJsDocument = pdfjsLib.PDFDocumentProxy;

// Track active render tasks per canvas so rapid zoom/rotate never overlaps transforms
const activeRenderTasks = new WeakMap<HTMLCanvasElement, pdfjsLib.RenderTask>();
const renderSequence = new WeakMap<HTMLCanvasElement, number>();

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
  const seq = (renderSequence.get(canvas) || 0) + 1;
  renderSequence.set(canvas, seq);

  // Cancel any in-flight render on this canvas and wait for it to settle
  const prevTask = activeRenderTasks.get(canvas);
  if (prevTask) {
    try {
      prevTask.cancel();
      await prevTask.promise;
    } catch {
      // Expected RenderingCancelledException
    }
  }

  // If another newer render already superseded us while awaiting cancel, bail out
  if (renderSequence.get(canvas) !== seq) {
    return {
      widthCss: canvas.clientWidth || 1,
      heightCss: canvas.clientHeight || 1,
      baseRotation: 0,
    };
  }

  const page = await pdfDoc.getPage(pageIndexZeroBased + 1);
  if (renderSequence.get(canvas) !== seq) {
    return {
      widthCss: canvas.clientWidth || 1,
      heightCss: canvas.clientHeight || 1,
      baseRotation: 0,
    };
  }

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

  const renderTask = page.render({
    canvasContext: ctx,
    viewport: renderViewport,
  });
  activeRenderTasks.set(canvas, renderTask);

  try {
    await renderTask.promise;
  } catch (err: unknown) {
    if (
      err &&
      typeof err === 'object' &&
      'name' in err &&
      (err as { name: string }).name === 'RenderingCancelledException'
    ) {
      return {
        widthCss: cssViewport.width,
        heightCss: cssViewport.height,
        baseRotation,
      };
    }
    throw err;
  } finally {
    if (activeRenderTasks.get(canvas) === renderTask) {
      activeRenderTasks.delete(canvas);
    }
  }

  return {
    widthCss: cssViewport.width,
    heightCss: cssViewport.height,
    baseRotation,
  };
}
