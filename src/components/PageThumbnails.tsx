import React, { useEffect, useRef } from 'react';
import {
  ArrowUp,
  ArrowDown,
  RotateCw,
  Copy,
  Trash2,
  FilePlus2,
  Files,
} from 'lucide-react';
import type { PdfPageModel } from '../types/editor';
import { renderPdfPageToCanvas, type PdfJsDocument } from '../lib/pdfRenderer';

interface PageThumbnailsProps {
  pages: PdfPageModel[];
  pdfJsDocs: PdfJsDocument[];
  activePageId: string | null;
  annotationCountByPage: Record<string, number>;
  onSelectPage: (pageId: string) => void;
  onMovePage: (index: number, direction: -1 | 1) => void;
  onRotatePage: (pageId: string) => void;
  onDuplicatePage: (index: number) => void;
  onDeletePage: (pageId: string) => void;
  onInsertBlankPage: (afterIndex: number) => void;
  onMergePdf: () => void;
}

const ThumbnailItem: React.FC<{
  page: PdfPageModel;
  index: number;
  total: number;
  pdfJsDocs: PdfJsDocument[];
  isActive: boolean;
  annCount: number;
  onSelect: () => void;
  onMove: (dir: -1 | 1) => void;
  onRotate: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}> = ({
  page,
  index,
  total,
  pdfJsDocs,
  isActive,
  annCount,
  onSelect,
  onMove,
  onRotate,
  onDuplicate,
  onDelete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (page.sourceDocIndex < 0 || page.sourcePageIndex < 0) {
      canvas.width = 110;
      canvas.height = 142;
      canvas.style.width = '110px';
      canvas.style.height = '142px';
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 110, 142);
      }
      return;
    }
    const doc = pdfJsDocs[page.sourceDocIndex];
    if (!doc) return;

    const targetWidth = 122;
    const isSwapped = page.extraRotation === 90 || page.extraRotation === 270;
    const baseW = isSwapped ? page.heightPt : page.widthPt;
    const scale = targetWidth / Math.max(1, baseW);

    renderPdfPageToCanvas(doc, page.sourcePageIndex, canvas, scale, page.extraRotation).catch(
      () => {}
    );
  }, [page.sourceDocIndex, page.sourcePageIndex, page.extraRotation, page.widthPt, page.heightPt, pdfJsDocs]);

  return (
    <div
      className={`thumb-card ${isActive ? 'active' : ''}`}
      onClick={onSelect}
    >
      <div className="thumb-preview-wrap">
        <canvas ref={canvasRef} className="thumb-canvas" />
        {annCount > 0 && (
          <span className="thumb-ann-badge" title={`${annCount} edit(s) on this page`}>
            {annCount}
          </span>
        )}
      </div>
      <div className="thumb-footer">
        <span className="thumb-num">{index + 1}</span>
        <div className="thumb-actions" onClick={(e) => e.stopPropagation()}>
          <button
            className="icon-btn xxs"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            title="Move page up"
          >
            <ArrowUp size={11} />
          </button>
          <button
            className="icon-btn xxs"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            title="Move page down"
          >
            <ArrowDown size={11} />
          </button>
          <button
            className="icon-btn xxs"
            onClick={onRotate}
            title="Rotate 90° clockwise"
          >
            <RotateCw size={11} />
          </button>
          <button
            className="icon-btn xxs"
            onClick={onDuplicate}
            title="Duplicate page"
          >
            <Copy size={11} />
          </button>
          <button
            className="icon-btn xxs danger"
            onClick={onDelete}
            disabled={total <= 1}
            title="Delete page"
          >
            <Trash2 size={11} />
          </button>
        </div>
      </div>
    </div>
  );
};

export const PageThumbnails: React.FC<PageThumbnailsProps> = ({
  pages,
  pdfJsDocs,
  activePageId,
  annotationCountByPage,
  onSelectPage,
  onMovePage,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onInsertBlankPage,
  onMergePdf,
}) => {
  const activeIdx = Math.max(
    0,
    pages.findIndex((p) => p.id === activePageId)
  );

  return (
    <aside className="left-sidebar">
      <div className="sidebar-header">
        <span>Pages ({pages.length})</span>
        <div className="sidebar-header-actions">
          <button
            className="icon-btn xs"
            onClick={() => onInsertBlankPage(activeIdx)}
            title="Insert blank page after current"
          >
            <FilePlus2 size={14} />
          </button>
          <button
            className="icon-btn xs"
            onClick={onMergePdf}
            title="Merge / append another PDF"
          >
            <Files size={14} />
          </button>
        </div>
      </div>

      <div className="thumb-list">
        {pages.map((page, idx) => (
          <ThumbnailItem
            key={page.id}
            page={page}
            index={idx}
            total={pages.length}
            pdfJsDocs={pdfJsDocs}
            isActive={page.id === activePageId}
            annCount={annotationCountByPage[page.id] || 0}
            onSelect={() => onSelectPage(page.id)}
            onMove={(dir) => onMovePage(idx, dir)}
            onRotate={() => onRotatePage(page.id)}
            onDuplicate={() => onDuplicatePage(idx)}
            onDelete={() => onDeletePage(page.id)}
          />
        ))}
      </div>
    </aside>
  );
};
