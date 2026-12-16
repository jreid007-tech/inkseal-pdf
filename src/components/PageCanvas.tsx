import React, { useEffect, useRef, useState } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import type {
  Annotation,
  DrawAnnotation,
  PdfPageModel,
  SavedSignature,
  ToolType,
} from '../types/editor';
import { renderPdfPageToCanvas, type PdfJsDocument } from '../lib/pdfRenderer';

interface PageCanvasProps {
  page: PdfPageModel;
  pageNumber: number;
  pdfJsDocs: PdfJsDocument[];
  zoom: number;
  activeTool: ToolType;
  armedSignature: SavedSignature | null;
  annotations: Annotation[];
  selectedAnnotationId: string | null;
  toolColor: string;
  toolStrokeWidth: number;
  toolFontSize: number;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (ann: Annotation) => void;
  onUpdateAnnotation: (id: string, patch: Partial<Annotation>, recordHistory?: boolean) => void;
  onDeleteAnnotation: (id: string) => void;
  onDuplicateAnnotation: (id: string) => void;
  onRequestImageUpload: (pageId: string, normX: number, normY: number) => void;
  onOpenSignatureModal: () => void;
  onVisible?: (pageId: string) => void;
}

type DragMode =
  | { kind: 'move'; id: string; startClientX: number; startClientY: number; origX: number; origY: number }
  | {
      kind: 'resize';
      id: string;
      handle: 'nw' | 'ne' | 'sw' | 'se';
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      origW: number;
      origH: number;
      lockAspect: boolean;
    }
  | {
      kind: 'createBox';
      tool: ToolType;
      startX: number;
      startY: number;
      currX: number;
      currY: number;
    }
  | {
      kind: 'freehand';
      points: { x: number; y: number }[];
    };

function mapCssFont(family: string): string {
  if (family === 'TimesRoman') return '"Times New Roman", Times, Georgia, serif';
  if (family === 'Courier') return '"Courier New", Courier, monospace';
  return 'Helvetica, Arial, system-ui, sans-serif';
}

function formatTodayDate(): string {
  const now = new Date();
  return now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const PageCanvas: React.FC<PageCanvasProps> = ({
  page,
  pageNumber,
  pdfJsDocs,
  zoom,
  activeTool,
  armedSignature,
  annotations,
  selectedAnnotationId,
  toolColor,
  toolStrokeWidth,
  toolFontSize,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onDuplicateAnnotation,
  onRequestImageUpload,
  onOpenSignatureModal,
  onVisible,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [pageSizeCss, setPageSizeCss] = useState<{ w: number; h: number }>({
    w: Math.round(page.widthPt * zoom),
    h: Math.round(page.heightPt * zoom),
  });
  const [dragMode, setDragMode] = useState<DragMode | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // Render PDF page whenever source doc, page index, zoom, or extraRotation changes
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (page.sourceDocIndex < 0 || page.sourcePageIndex < 0) {
      const isSwapped = page.extraRotation === 90 || page.extraRotation === 270;
      const w = Math.round((isSwapped ? page.heightPt : page.widthPt) * zoom);
      const h = Math.round((isSwapped ? page.widthPt : page.heightPt) * zoom);
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      setPageSizeCss({ w, h });
      return;
    }

    const pdfDoc = pdfJsDocs[page.sourceDocIndex];
    if (!pdfDoc) return;

    renderPdfPageToCanvas(pdfDoc, page.sourcePageIndex, canvas, zoom, page.extraRotation)
      .then((res) => {
        if (!cancelled) {
          setPageSizeCss({ w: res.widthCss, h: res.heightCss });
        }
      })
      .catch((err) => {
        console.error('Page render error:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [page.sourceDocIndex, page.sourcePageIndex, page.extraRotation, page.widthPt, page.heightPt, pdfJsDocs, zoom]);

  function getNormalizedPointer(clientX: number, clientY: number) {
    const el = overlayRef.current;
    if (!el) return { nx: 0, ny: 0 };
    const rect = el.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return { nx, ny };
  }

  function handleOverlayPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    onVisible?.(page.id);

    // Clicking empty page area clears selection & text editing
    if (e.target === overlayRef.current) {
      setEditingTextId(null);
    }

    const { nx, ny } = getNormalizedPointer(e.clientX, e.clientY);

    if (activeTool === 'select') {
      if (e.target === overlayRef.current) {
        onSelectAnnotation(null);
      }
      return;
    }

    if (activeTool === 'signature') {
      if (!armedSignature) {
        onOpenSignatureModal();
        return;
      }
      const wNorm = armedSignature.kind === 'initials' ? 0.11 : 0.26;
      const wPx = wNorm * pageSizeCss.w;
      const hPx = wPx / Math.max(0.25, armedSignature.aspectRatio || 2.5);
      const hNorm = Math.min(0.4, hPx / Math.max(1, pageSizeCss.h));
      const newAnn: Annotation = {
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        pageId: page.id,
        type: 'signature',
        signatureId: armedSignature.id,
        dataUrl: armedSignature.dataUrl,
        x: Math.max(0, Math.min(1 - wNorm, nx - wNorm / 2)),
        y: Math.max(0, Math.min(1 - hNorm, ny - hNorm / 2)),
        width: wNorm,
        height: hNorm,
        rotation: 0,
        opacity: 1,
      };
      onAddAnnotation(newAnn);
      return;
    }

    if (activeTool === 'text' || activeTool === 'date') {
      const isDate = activeTool === 'date';
      const wNorm = isDate ? 0.2 : 0.28;
      const hNorm = isDate ? 0.045 : 0.06;
      const newAnn: Annotation = {
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        pageId: page.id,
        type: 'text',
        text: isDate ? formatTodayDate() : 'Double-click to edit',
        fontFamily: 'Helvetica',
        fontSize: toolFontSize,
        color: toolColor,
        bold: false,
        italic: false,
        backgroundColor: 'transparent',
        x: Math.max(0, Math.min(1 - wNorm, nx - 0.02)),
        y: Math.max(0, Math.min(1 - hNorm, ny - hNorm / 2)),
        width: wNorm,
        height: hNorm,
        rotation: 0,
        opacity: 1,
      };
      onAddAnnotation(newAnn);
      if (!isDate) {
        setEditingTextId(newAnn.id);
      }
      return;
    }

    if (activeTool === 'check' || activeTool === 'cross') {
      const sizeNormW = 0.045;
      const sizeNormH = (sizeNormW * pageSizeCss.w) / Math.max(1, pageSizeCss.h);
      const newAnn: Annotation = {
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        pageId: page.id,
        type: activeTool,
        strokeColor: activeTool === 'check' ? '#16a34a' : '#dc2626',
        strokeWidth: 2.8,
        x: Math.max(0, Math.min(1 - sizeNormW, nx - sizeNormW / 2)),
        y: Math.max(0, Math.min(1 - sizeNormH, ny - sizeNormH / 2)),
        width: sizeNormW,
        height: sizeNormH,
        rotation: 0,
        opacity: 1,
      };
      onAddAnnotation(newAnn);
      return;
    }

    if (activeTool === 'image') {
      onRequestImageUpload(page.id, nx, ny);
      return;
    }

    if (activeTool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragMode({
        kind: 'freehand',
        points: [{ x: nx, y: ny }],
      });
      return;
    }

    // Box-drag tools: whiteout, highlight, rect, ellipse, line
    if (
      activeTool === 'whiteout' ||
      activeTool === 'highlight' ||
      activeTool === 'rect' ||
      activeTool === 'ellipse' ||
      activeTool === 'line'
    ) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragMode({
        kind: 'createBox',
        tool: activeTool,
        startX: nx,
        startY: ny,
        currX: nx,
        currY: ny,
      });
    }
  }

  function handleOverlayPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragMode) return;
    const el = overlayRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();

    if (dragMode.kind === 'move') {
      const dxNorm = (e.clientX - dragMode.startClientX) / Math.max(1, rect.width);
      const dyNorm = (e.clientY - dragMode.startClientY) / Math.max(1, rect.height);
      const ann = annotations.find((a) => a.id === dragMode.id);
      if (!ann) return;
      const nx = Math.max(0, Math.min(1 - ann.width, dragMode.origX + dxNorm));
      const ny = Math.max(0, Math.min(1 - ann.height, dragMode.origY + dyNorm));
      onUpdateAnnotation(dragMode.id, { x: nx, y: ny }, false);
    } else if (dragMode.kind === 'resize') {
      const dxNorm = (e.clientX - dragMode.startClientX) / Math.max(1, rect.width);
      const dyNorm = (e.clientY - dragMode.startClientY) / Math.max(1, rect.height);
      const minSize = 0.02;

      let newX = dragMode.origX;
      let newY = dragMode.origY;
      let newW = dragMode.origW;
      let newH = dragMode.origH;

      if (dragMode.handle.includes('e')) {
        newW = Math.max(minSize, Math.min(1 - dragMode.origX, dragMode.origW + dxNorm));
      }
      if (dragMode.handle.includes('s')) {
        newH = Math.max(minSize, Math.min(1 - dragMode.origY, dragMode.origH + dyNorm));
      }
      if (dragMode.handle.includes('w')) {
        const clampedDx = Math.min(dragMode.origW - minSize, Math.max(-dragMode.origX, dxNorm));
        newX = dragMode.origX + clampedDx;
        newW = dragMode.origW - clampedDx;
      }
      if (dragMode.handle.includes('n')) {
        const clampedDy = Math.min(dragMode.origH - minSize, Math.max(-dragMode.origY, dyNorm));
        newY = dragMode.origY + clampedDy;
        newH = dragMode.origH - clampedDy;
      }

      if (dragMode.lockAspect) {
        const aspectPx = (dragMode.origW * rect.width) / Math.max(1, dragMode.origH * rect.height);
        const targetH = (newW * rect.width) / Math.max(0.1, aspectPx) / Math.max(1, rect.height);
        if (dragMode.handle.includes('n')) {
          newY = dragMode.origY + (dragMode.origH - targetH);
        }
        newH = Math.max(minSize, targetH);
      }

      onUpdateAnnotation(dragMode.id, { x: newX, y: newY, width: newW, height: newH }, false);
    } else if (dragMode.kind === 'createBox') {
      const { nx, ny } = getNormalizedPointer(e.clientX, e.clientY);
      setDragMode({ ...dragMode, currX: nx, currY: ny });
    } else if (dragMode.kind === 'freehand') {
      const { nx, ny } = getNormalizedPointer(e.clientX, e.clientY);
      setDragMode({ ...dragMode, points: [...dragMode.points, { x: nx, y: ny }] });
    }
  }

  function handleOverlayPointerUp() {
    if (!dragMode) return;

    if (dragMode.kind === 'move' || dragMode.kind === 'resize') {
      // Commit final position to undo history
      const ann = annotations.find((a) => a.id === dragMode.id);
      if (ann) {
        onUpdateAnnotation(
          ann.id,
          { x: ann.x, y: ann.y, width: ann.width, height: ann.height },
          true
        );
      }
    } else if (dragMode.kind === 'createBox') {
      const x = Math.min(dragMode.startX, dragMode.currX);
      const y = Math.min(dragMode.startY, dragMode.currY);
      let w = Math.abs(dragMode.currX - dragMode.startX);
      let h = Math.abs(dragMode.currY - dragMode.startY);

      if (w < 0.015 && h < 0.015) {
        // Click fallback default box size
        w = dragMode.tool === 'highlight' ? 0.25 : 0.18;
        h = dragMode.tool === 'highlight' ? 0.032 : dragMode.tool === 'line' ? 0.025 : 0.08;
      }

      const id = `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      if (dragMode.tool === 'whiteout') {
        onAddAnnotation({
          id,
          pageId: page.id,
          type: 'whiteout',
          fillColor: '#ffffff',
          x,
          y,
          width: w,
          height: h,
          opacity: 1,
        });
      } else if (dragMode.tool === 'highlight') {
        onAddAnnotation({
          id,
          pageId: page.id,
          type: 'highlight',
          color: '#fde047',
          x,
          y,
          width: w,
          height: Math.max(0.018, h),
          opacity: 0.38,
        });
      } else if (
        dragMode.tool === 'rect' ||
        dragMode.tool === 'ellipse' ||
        dragMode.tool === 'line'
      ) {
        onAddAnnotation({
          id,
          pageId: page.id,
          type: dragMode.tool,
          strokeColor: toolColor,
          strokeWidth: toolStrokeWidth,
          fillColor: 'transparent',
          x,
          y,
          width: w,
          height: Math.max(0.02, h),
          opacity: 1,
        });
      }
    } else if (dragMode.kind === 'freehand' && dragMode.points.length >= 2) {
      let minX = 1;
      let minY = 1;
      let maxX = 0;
      let maxY = 0;
      for (const pt of dragMode.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
      const pad = 0.008;
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(1, maxX + pad);
      maxY = Math.min(1, maxY + pad);
      const w = Math.max(0.015, maxX - minX);
      const h = Math.max(0.015, maxY - minY);

      const relPoints = dragMode.points.map((pt) => ({
        x: (pt.x - minX) / w,
        y: (pt.y - minY) / h,
      }));

      const newDraw: DrawAnnotation = {
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        pageId: page.id,
        type: 'draw',
        x: minX,
        y: minY,
        width: w,
        height: h,
        points: relPoints,
        strokeColor: toolColor,
        strokeWidth: toolStrokeWidth,
        opacity: 1,
      };
      onAddAnnotation(newDraw);
    }

    setDragMode(null);
  }

  function startMoveAnnotation(e: React.PointerEvent, ann: Annotation) {
    if (activeTool !== 'select' && activeTool !== 'signature') return;
    if (editingTextId === ann.id) return;
    e.stopPropagation();
    onVisible?.(page.id);
    onSelectAnnotation(ann.id);
    overlayRef.current?.setPointerCapture(e.pointerId);
    setDragMode({
      kind: 'move',
      id: ann.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: ann.x,
      origY: ann.y,
    });
  }

  function startResizeAnnotation(
    e: React.PointerEvent,
    ann: Annotation,
    handle: 'nw' | 'ne' | 'sw' | 'se'
  ) {
    e.stopPropagation();
    overlayRef.current?.setPointerCapture(e.pointerId);
    setDragMode({
      kind: 'resize',
      id: ann.id,
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: ann.x,
      origY: ann.y,
      origW: ann.width,
      origH: ann.height,
      lockAspect: ann.type === 'signature' || ann.type === 'image',
    });
  }

  const cursorClass =
    activeTool === 'select'
      ? 'cursor-default'
      : activeTool === 'text' || activeTool === 'date'
      ? 'cursor-text'
      : 'cursor-crosshair';

  return (
    <div className="pdf-page-shell" data-page-id={page.id}>
      <div className="pdf-page-label">Page {pageNumber}</div>
      <div
        className="pdf-page-surface"
        style={{ width: pageSizeCss.w, height: pageSizeCss.h }}
      >
        <canvas ref={canvasRef} className="pdf-page-canvas" />

        <div
          ref={overlayRef}
          className={`pdf-annotation-layer ${cursorClass}`}
          onPointerDown={handleOverlayPointerDown}
          onPointerMove={handleOverlayPointerMove}
          onPointerUp={handleOverlayPointerUp}
          onPointerCancel={handleOverlayPointerUp}
        >
          {annotations.map((ann) => {
            const isSelected = selectedAnnotationId === ann.id;
            const isEditingText = editingTextId === ann.id;
            const style: React.CSSProperties = {
              left: `${ann.x * 100}%`,
              top: `${ann.y * 100}%`,
              width: `${ann.width * 100}%`,
              height: `${ann.height * 100}%`,
              transform: ann.rotation ? `rotate(${ann.rotation}deg)` : undefined,
              opacity: ann.opacity ?? 1,
            };

            return (
              <div
                key={ann.id}
                className={`annotation-box ${isSelected ? 'selected' : ''}`}
                style={style}
                onPointerDown={(e) => startMoveAnnotation(e, ann)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (ann.type === 'text') {
                    onSelectAnnotation(ann.id);
                    setEditingTextId(ann.id);
                  }
                }}
              >
                {(ann.type === 'signature' || ann.type === 'image') && (
                  <img
                    src={ann.dataUrl}
                    alt={ann.type}
                    className="ann-img"
                    draggable={false}
                  />
                )}

                {ann.type === 'whiteout' && (
                  <div
                    className="ann-fill-rect"
                    style={{ backgroundColor: ann.fillColor || '#ffffff' }}
                  />
                )}

                {ann.type === 'highlight' && (
                  <div
                    className="ann-fill-rect"
                    style={{
                      backgroundColor: ann.color || '#fde047',
                      mixBlendMode: 'multiply',
                    }}
                  />
                )}

                {ann.type === 'text' && (
                  <div
                    className="ann-text-wrap"
                    style={{
                      backgroundColor:
                        ann.backgroundColor && ann.backgroundColor !== 'transparent'
                          ? ann.backgroundColor
                          : 'transparent',
                      fontFamily: mapCssFont(ann.fontFamily),
                      fontSize: `${(ann.fontSize || 14) * zoom}px`,
                      color: ann.color || '#0f172a',
                      fontWeight: ann.bold ? 700 : 400,
                      fontStyle: ann.italic ? 'italic' : 'normal',
                      lineHeight: 1.25,
                    }}
                  >
                    {isEditingText ? (
                      <textarea
                        className="ann-textarea"
                        value={ann.text}
                        autoFocus
                        onPointerDown={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdateAnnotation(ann.id, { text: e.target.value }, false)
                        }
                        onBlur={() => {
                          setEditingTextId(null);
                          onUpdateAnnotation(ann.id, { text: ann.text }, true);
                        }}
                      />
                    ) : (
                      <div className="ann-text-display">{ann.text}</div>
                    )}
                  </div>
                )}

                {ann.type === 'rect' && (
                  <svg className="ann-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                    <rect
                      x="2"
                      y="2"
                      width="96"
                      height="96"
                      fill={
                        ann.fillColor && ann.fillColor !== 'transparent'
                          ? ann.fillColor
                          : 'none'
                      }
                      stroke={ann.strokeColor}
                      strokeWidth={Math.max(1.5, ann.strokeWidth * 1.4)}
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                )}

                {ann.type === 'ellipse' && (
                  <svg className="ann-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                    <ellipse
                      cx="50"
                      cy="50"
                      rx="47"
                      ry="47"
                      fill={
                        ann.fillColor && ann.fillColor !== 'transparent'
                          ? ann.fillColor
                          : 'none'
                      }
                      stroke={ann.strokeColor}
                      strokeWidth={Math.max(1.5, ann.strokeWidth * 1.4)}
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                )}

                {ann.type === 'line' && (
                  <svg className="ann-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                    <line
                      x1="0"
                      y1="50"
                      x2="100"
                      y2="50"
                      stroke={ann.strokeColor}
                      strokeWidth={Math.max(1.5, ann.strokeWidth * 1.4)}
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                )}

                {ann.type === 'check' && (
                  <svg className="ann-svg" viewBox="0 0 100 100">
                    <polyline
                      points="14,54 40,82 88,18"
                      fill="none"
                      stroke={ann.strokeColor}
                      strokeWidth={Math.max(8, ann.strokeWidth * 3.2)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}

                {ann.type === 'cross' && (
                  <svg className="ann-svg" viewBox="0 0 100 100">
                    <line
                      x1="18"
                      y1="18"
                      x2="82"
                      y2="82"
                      stroke={ann.strokeColor}
                      strokeWidth={Math.max(8, ann.strokeWidth * 3.2)}
                      strokeLinecap="round"
                    />
                    <line
                      x1="82"
                      y1="18"
                      x2="18"
                      y2="82"
                      stroke={ann.strokeColor}
                      strokeWidth={Math.max(8, ann.strokeWidth * 3.2)}
                      strokeLinecap="round"
                    />
                  </svg>
                )}

                {ann.type === 'draw' && (
                  <svg className="ann-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                    <polyline
                      fill="none"
                      stroke={ann.strokeColor}
                      strokeWidth={Math.max(1.5, ann.strokeWidth * zoom)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      points={ann.points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                    />
                  </svg>
                )}

                {isSelected && (
                  <>
                    <div
                      className="ann-floating-actions"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <button
                        title="Duplicate"
                        onClick={() => onDuplicateAnnotation(ann.id)}
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        className="danger"
                        title="Delete (Del)"
                        onClick={() => onDeleteAnnotation(ann.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <div
                      className="resize-handle nw"
                      onPointerDown={(e) => startResizeAnnotation(e, ann, 'nw')}
                    />
                    <div
                      className="resize-handle ne"
                      onPointerDown={(e) => startResizeAnnotation(e, ann, 'ne')}
                    />
                    <div
                      className="resize-handle sw"
                      onPointerDown={(e) => startResizeAnnotation(e, ann, 'sw')}
                    />
                    <div
                      className="resize-handle se"
                      onPointerDown={(e) => startResizeAnnotation(e, ann, 'se')}
                    />
                  </>
                )}
              </div>
            );
          })}

          {/* Live drag-to-create preview */}
          {dragMode?.kind === 'createBox' && (
            <div
              className="draft-box-preview"
              style={{
                left: `${Math.min(dragMode.startX, dragMode.currX) * 100}%`,
                top: `${Math.min(dragMode.startY, dragMode.currY) * 100}%`,
                width: `${Math.abs(dragMode.currX - dragMode.startX) * 100}%`,
                height: `${Math.abs(dragMode.currY - dragMode.startY) * 100}%`,
              }}
            />
          )}

          {dragMode?.kind === 'freehand' && dragMode.points.length >= 2 && (
            <svg className="draft-freehand-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
              <polyline
                fill="none"
                stroke={toolColor}
                strokeWidth={Math.max(1.5, toolStrokeWidth * zoom)}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={dragMode.points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
              />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
};
