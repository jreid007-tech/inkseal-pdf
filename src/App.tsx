import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  FolderOpen,
  FilePlus,
  Save,
  Download,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  MousePointer2,
  PenTool,
  Type,
  Eraser,
  Pencil,
  Highlighter,
  Square,
  Circle,
  Minus,
  Check,
  X,
  Calendar,
  Image as ImageIcon,
  Sliders,
  ShieldCheck,
  FileSignature,
  Files,
} from 'lucide-react';
import type {
  AcroFormFieldInfo,
  Annotation,
  PdfPageModel,
  SavedSignature,
  SignatureKind,
  ToolType,
} from './types/editor';
import {
  base64ToBytes,
  bytesToBase64,
  createBlankPdfBytes,
  exportEditedPdf,
  inspectPdfMetadata,
} from './lib/pdfEngine';
import { loadPdfJsDocument, type PdfJsDocument } from './lib/pdfRenderer';
import {
  exportSignatureVault,
  importSignatureVault,
  loadSavedSignatures,
  persistSavedSignatures,
} from './lib/signatureStorage';
import { SignatureModal } from './components/SignatureModal';
import { SignatureVaultPanel } from './components/SignatureVaultPanel';
import { PageCanvas } from './components/PageCanvas';
import { PageThumbnails } from './components/PageThumbnails';
import { PropertiesPanel } from './components/PropertiesPanel';

function makePageId(): string {
  return `pg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function App() {
  // Document state
  const [fileName, setFileName] = useState<string | null>(null);
  const [filePath, setFilePath] = useState<string | null>(null);
  const [sourceDocs, setSourceDocs] = useState<Uint8Array[]>([]);
  const [pdfJsDocs, setPdfJsDocs] = useState<PdfJsDocument[]>([]);
  const [pages, setPages] = useState<PdfPageModel[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [formFields, setFormFields] = useState<AcroFormFieldInfo[]>([]);
  const [flattenForms, setFlattenForms] = useState(false);

  // Annotations + Undo/Redo history
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [historyPast, setHistoryPast] = useState<Annotation[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<Annotation[][]>([]);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  // Tools & style defaults
  const [activeTool, setActiveTool] = useState<ToolType>('select');
  const [toolColor, setToolColor] = useState('#0f172a');
  const [toolStrokeWidth, setToolStrokeWidth] = useState(2.5);
  const [toolFontSize, setToolFontSize] = useState(14);
  const [zoom, setZoom] = useState(1.15);

  // Signature Vault state
  const [signatures, setSignatures] = useState<SavedSignature[]>([]);
  const [armedSignatureId, setArmedSignatureId] = useState<string | null>(null);
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [sigModalKind, setSigModalKind] = useState<SignatureKind>('signature');
  const [signaturesPath, setSignaturesPath] = useState<string | undefined>(undefined);

  // UI state
  const [rightTab, setRightTab] = useState<'signatures' | 'inspector'>('signatures');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Hidden file inputs for browser fallback / image insertion / merge
  const openPdfInputRef = useRef<HTMLInputElement | null>(null);
  const mergePdfInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImagePosRef = useRef<{ pageId: string; nx: number; ny: number } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Load saved signatures on startup
  useEffect(() => {
    loadSavedSignatures().then((loaded) => {
      setSignatures(loaded);
      const def = loaded.find((s) => s.isDefault) || loaded[0];
      if (def) setArmedSignatureId(def.id);
    });
    if (window.electronAPI?.isElectron) {
      window.electronAPI
        .getSignaturesPath()
        .then((p) => setSignaturesPath(p))
        .catch(() => {});
    }
  }, []);

  // Open PDF passed via Electron CLI argument
  useEffect(() => {
    if (!window.electronAPI?.onOpenExternalPdf) return;
    return window.electronAPI.onOpenExternalPdf((payload) => {
      const bytes = base64ToBytes(payload.data);
      loadDocumentFromBytes(bytes, payload.fileName, payload.filePath);
    });
  }, []);

  const armedSignature = useMemo(() => {
    return (
      signatures.find((s) => s.id === armedSignatureId) ||
      signatures.find((s) => s.isDefault) ||
      signatures[0] ||
      null
    );
  }, [signatures, armedSignatureId]);

  const selectedAnnotation = useMemo(
    () => annotations.find((a) => a.id === selectedAnnotationId) || null,
    [annotations, selectedAnnotationId]
  );

  // Automatically switch right tab to inspector when an annotation is selected
  useEffect(() => {
    if (selectedAnnotationId) {
      setRightTab('inspector');
    }
  }, [selectedAnnotationId]);

  const annotationCountByPage = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of annotations) {
      counts[a.pageId] = (counts[a.pageId] || 0) + 1;
    }
    return counts;
  }, [annotations]);

  async function loadDocumentFromBytes(
    bytes: Uint8Array,
    name: string,
    pathOnDisk: string | null = null
  ) {
    try {
      const [meta, pdfJsDoc] = await Promise.all([
        inspectPdfMetadata(bytes),
        loadPdfJsDocument(bytes),
      ]);

      const newPages: PdfPageModel[] = meta.pages.map((p, idx) => ({
        id: makePageId(),
        sourceDocIndex: 0,
        sourcePageIndex: idx,
        extraRotation: 0,
        widthPt: p.widthPt,
        heightPt: p.heightPt,
      }));

      setSourceDocs([bytes]);
      setPdfJsDocs([pdfJsDoc]);
      setPages(newPages);
      setActivePageId(newPages[0]?.id || null);
      setFormFields(meta.formFields);
      setAnnotations([]);
      setHistoryPast([]);
      setHistoryFuture([]);
      setSelectedAnnotationId(null);
      setFileName(name);
      setFilePath(pathOnDisk);
      setIsDirty(false);
      setActiveTool('select');
      showToast(`Opened "${name}" (${newPages.length} ${newPages.length === 1 ? 'page' : 'pages'})`);
    } catch (err) {
      console.error('Failed to open PDF:', err);
      showToast('Failed to open PDF. Make sure the file is a valid PDF document.');
    }
  }

  async function handleOpenPdf() {
    if (window.electronAPI?.isElectron) {
      const res = await window.electronAPI.openPdf();
      if (!res) return;
      const bytes = base64ToBytes(res.data);
      await loadDocumentFromBytes(bytes, res.fileName, res.filePath);
    } else {
      openPdfInputRef.current?.click();
    }
  }

  async function handleNewBlankPdf() {
    const bytes = await createBlankPdfBytes();
    await loadDocumentFromBytes(bytes, 'Untitled-Document.pdf', null);
  }

  async function appendPdfBytes(bytes: Uint8Array, mergedName: string) {
    try {
      const [meta, pdfJsDoc] = await Promise.all([
        inspectPdfMetadata(bytes),
        loadPdfJsDocument(bytes),
      ]);
      const newDocIndex = sourceDocs.length;
      const appendedPages: PdfPageModel[] = meta.pages.map((p, idx) => ({
        id: makePageId(),
        sourceDocIndex: newDocIndex,
        sourcePageIndex: idx,
        extraRotation: 0,
        widthPt: p.widthPt,
        heightPt: p.heightPt,
      }));

      setSourceDocs((prev) => [...prev, bytes]);
      setPdfJsDocs((prev) => [...prev, pdfJsDoc]);
      setPages((prev) => [...prev, ...appendedPages]);
      setIsDirty(true);
      showToast(`Merged "${mergedName}" (+${appendedPages.length} pages)`);
    } catch (err) {
      console.error('Merge PDF failed:', err);
      showToast('Could not merge that PDF file.');
    }
  }

  async function handleMergePdf() {
    if (pages.length === 0) {
      return handleOpenPdf();
    }
    if (window.electronAPI?.isElectron) {
      const res = await window.electronAPI.openPdf();
      if (!res) return;
      await appendPdfBytes(base64ToBytes(res.data), res.fileName);
    } else {
      mergePdfInputRef.current?.click();
    }
  }

  async function handleSavePdf(saveAs = false) {
    if (pages.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      const outBytes = await exportEditedPdf({
        sourceDocs,
        pages,
        annotations,
        formFields,
        flattenForms,
      });

      const suggestedName = fileName
        ? fileName.replace(/\.pdf$/i, '') + (saveAs ? '-signed.pdf' : '.pdf')
        : 'signed-document.pdf';

      if (window.electronAPI?.isElectron) {
        const res = await window.electronAPI.savePdf({
          defaultName: suggestedName,
          base64Data: bytesToBase64(outBytes),
          targetPath: saveAs ? null : filePath,
        });
        if (res) {
          setFilePath(res.filePath);
          setFileName(res.fileName);
          setIsDirty(false);
          showToast(`Saved "${res.fileName}"`);
        }
      } else {
        const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = suggestedName;
        a.click();
        URL.revokeObjectURL(url);
        setIsDirty(false);
        showToast(`Downloaded "${suggestedName}"`);
      }
    } catch (err) {
      console.error('Save PDF failed:', err);
      showToast('Error saving PDF. See console for details.');
    } finally {
      setIsSaving(false);
    }
  }

  // History-aware annotation mutations
  const commitAnnotations = useCallback(
    (next: Annotation[]) => {
      setHistoryPast((past) => [...past.slice(-49), annotations]);
      setHistoryFuture([]);
      setAnnotations(next);
      setIsDirty(true);
    },
    [annotations]
  );

  const handleAddAnnotation = useCallback(
    (ann: Annotation) => {
      commitAnnotations([...annotations, ann]);
      setSelectedAnnotationId(ann.id);
      if (ann.type === 'signature' || ann.type === 'text' || ann.type === 'image') {
        setActiveTool('select');
      }
    },
    [annotations, commitAnnotations]
  );

  const handleUpdateAnnotation = useCallback(
    (id: string, patch: Partial<Annotation>, recordHistory = false) => {
      setAnnotations((prev) => {
        if (recordHistory) {
          setHistoryPast((past) => [...past.slice(-49), prev]);
          setHistoryFuture([]);
        }
        return prev.map((a) => (a.id === id ? ({ ...a, ...patch } as Annotation) : a));
      });
      setIsDirty(true);
    },
    []
  );

  const handleDeleteAnnotation = useCallback(
    (id: string) => {
      commitAnnotations(annotations.filter((a) => a.id !== id));
      if (selectedAnnotationId === id) {
        setSelectedAnnotationId(null);
      }
    },
    [annotations, commitAnnotations, selectedAnnotationId]
  );

  const handleDuplicateAnnotation = useCallback(
    (id: string) => {
      const target = annotations.find((a) => a.id === id);
      if (!target) return;
      const copy: Annotation = {
        ...target,
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        x: Math.min(1 - target.width, target.x + 0.025),
        y: Math.min(1 - target.height, target.y + 0.025),
      };
      commitAnnotations([...annotations, copy]);
      setSelectedAnnotationId(copy.id);
    },
    [annotations, commitAnnotations]
  );

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [annotations, ...f]);
    setAnnotations(previous);
    setIsDirty(true);
  }, [historyPast, annotations]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p, annotations]);
    setAnnotations(next);
    setIsDirty(true);
  }, [historyFuture, annotations]);

  // Signature Vault operations
  async function saveSignaturesList(next: SavedSignature[]) {
    setSignatures(next);
    await persistSavedSignatures(next);
  }

  async function handleSaveNewSignature(sig: SavedSignature, placeImmediately: boolean) {
    let next = [...signatures];
    if (sig.isDefault || next.length === 0) {
      next = next.map((s) => ({ ...s, isDefault: false }));
      sig.isDefault = true;
    }
    next = [sig, ...next];
    await saveSignaturesList(next);
    setArmedSignatureId(sig.id);
    showToast(`Saved "${sig.name}" to your Signature Vault`);

    if (placeImmediately && pages.length > 0) {
      placeSignatureOnActivePage(sig);
    }
  }

  function placeSignatureOnActivePage(sig: SavedSignature) {
    const targetPage =
      pages.find((p) => p.id === activePageId) || pages[0];
    if (!targetPage) {
      showToast('Open or create a PDF first to place a signature.');
      return;
    }
    const wNorm = sig.kind === 'initials' ? 0.11 : 0.28;
    const aspectPage = targetPage.widthPt / Math.max(1, targetPage.heightPt);
    const hNorm = Math.min(0.3, (wNorm * aspectPage) / Math.max(0.25, sig.aspectRatio || 2.5));

    const newAnn: Annotation = {
      id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      pageId: targetPage.id,
      type: 'signature',
      signatureId: sig.id,
      dataUrl: sig.dataUrl,
      x: Math.max(0.05, 0.5 - wNorm / 2),
      y: Math.max(0.05, 0.72 - hNorm / 2),
      width: wNorm,
      height: hNorm,
      rotation: 0,
      opacity: 1,
    };
    handleAddAnnotation(newAnn);
    showToast(`Placed "${sig.name}" — drag or resize to adjust.`);
  }

  async function handleSetDefaultSignature(id: string) {
    const next = signatures.map((s) => ({ ...s, isDefault: s.id === id }));
    await saveSignaturesList(next);
    setArmedSignatureId(id);
  }

  async function handleDeleteSignature(id: string) {
    const next = signatures.filter((s) => s.id !== id);
    await saveSignaturesList(next);
    if (armedSignatureId === id) {
      setArmedSignatureId(next[0]?.id || null);
    }
    showToast('Removed signature from vault');
  }

  async function handleExportVault() {
    const out = await exportSignatureVault(signatures);
    if (out) showToast('Exported Signature Vault backup');
  }

  async function handleImportVault() {
    const imported = await importSignatureVault();
    if (!imported || imported.length === 0) return;
    const existingIds = new Set(signatures.map((s) => s.id));
    const merged = [
      ...signatures,
      ...imported.filter((item) => item && item.dataUrl && !existingIds.has(item.id)),
    ];
    await saveSignaturesList(merged);
    showToast(`Imported ${merged.length - signatures.length} signature(s) into vault`);
  }

  // Page Operations
  function handleSelectPage(pageId: string) {
    setActivePageId(pageId);
    const el = document.querySelector(`[data-page-id="${pageId}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleMovePage(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    const next = [...pages];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setPages(next);
    setIsDirty(true);
  }

  function handleRotatePage(pageId: string) {
    setPages((prev) =>
      prev.map((p) =>
        p.id === pageId ? { ...p, extraRotation: (p.extraRotation + 90) % 360 } : p
      )
    );
    setIsDirty(true);
  }

  function handleDuplicatePage(index: number) {
    const orig = pages[index];
    if (!orig) return;
    const copyPage: PdfPageModel = { ...orig, id: makePageId() };
    const next = [...pages];
    next.splice(index + 1, 0, copyPage);
    setPages(next);
    // Also duplicate annotations on that page
    const pageAnns = annotations
      .filter((a) => a.pageId === orig.id)
      .map((a) => ({
        ...a,
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        pageId: copyPage.id,
      }));
    if (pageAnns.length > 0) {
      commitAnnotations([...annotations, ...pageAnns]);
    }
    setActivePageId(copyPage.id);
    setIsDirty(true);
  }

  function handleDeletePage(pageId: string) {
    if (pages.length <= 1) return;
    const next = pages.filter((p) => p.id !== pageId);
    setPages(next);
    setAnnotations((prev) => prev.filter((a) => a.pageId !== pageId));
    if (activePageId === pageId) {
      setActivePageId(next[0]?.id || null);
    }
    setIsDirty(true);
  }

  function handleInsertBlankPage(afterIndex: number) {
    const blank: PdfPageModel = {
      id: makePageId(),
      sourceDocIndex: -1,
      sourcePageIndex: -1,
      extraRotation: 0,
      widthPt: 612,
      heightPt: 792,
    };
    const next = [...pages];
    next.splice(afterIndex + 1, 0, blank);
    setPages(next);
    setActivePageId(blank.id);
    setIsDirty(true);
    showToast('Inserted blank page');
  }

  // Image stamp insertion
  function handleRequestImageUpload(pageId: string, nx: number, ny: number) {
    pendingImagePosRef.current = { pageId, nx, ny };
    imageInputRef.current?.click();
  }

  function handleImageSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    const pos = pendingImagePosRef.current;
    if (!file || !pos) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        const aspect = img.width / Math.max(1, img.height);
        const wNorm = 0.28;
        const page = pages.find((p) => p.id === pos.pageId);
        const pageAspect = page ? page.widthPt / Math.max(1, page.heightPt) : 0.77;
        const hNorm = Math.min(0.45, (wNorm * pageAspect) / Math.max(0.2, aspect));
        handleAddAnnotation({
          id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          pageId: pos.pageId,
          type: 'image',
          dataUrl,
          name: file.name,
          x: Math.max(0, Math.min(1 - wNorm, pos.nx - wNorm / 2)),
          y: Math.max(0, Math.min(1 - hNorm, pos.ny - hNorm / 2)),
          width: wNorm,
          height: hNorm,
          rotation: 0,
          opacity: 1,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSavePdf(e.shiftKey);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handleOpenPdf();
        return;
      }
      if (isEditingInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === 'Escape') {
        setActiveTool('select');
        setSelectedAnnotationId(null);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnotationId) {
        e.preventDefault();
        handleDeleteAnnotation(selectedAnnotationId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedAnnotationId, handleUndo, handleRedo, handleDeleteAnnotation, pages, annotations, filePath, fileName]);

  // Drag-and-drop PDF onto window
  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.name.toLowerCase().endsWith('.pdf')) {
      showToast('Please drop a valid .pdf file');
      return;
    }
    file.arrayBuffer().then((buf) => {
      loadDocumentFromBytes(new Uint8Array(buf), file.name, null);
    });
  }

  return (
    <div
      className="app-shell"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={handleDrop}
    >
      {/* Hidden browser inputs */}
      <input
        ref={openPdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            f.arrayBuffer().then((buf) =>
              loadDocumentFromBytes(new Uint8Array(buf), f.name, null)
            );
          }
        }}
      />
      <input
        ref={mergePdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            f.arrayBuffer().then((buf) => appendPdfBytes(new Uint8Array(buf), f.name));
          }
        }}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={handleImageSelected}
      />

      {/* Top Header Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <div className="brand-logo">
              <FileSignature size={18} />
            </div>
            <span className="brand-name">InkSeal PDF</span>
          </div>

          <div className="divider-v" />

          <button className="btn-ghost sm" onClick={handleOpenPdf} title="Open PDF (Ctrl+O)">
            <FolderOpen size={15} /> Open
          </button>
          <button className="btn-ghost sm" onClick={handleNewBlankPdf} title="Create Blank PDF">
            <FilePlus size={15} /> New
          </button>
          {pages.length > 0 && (
            <button className="btn-ghost sm" onClick={handleMergePdf} title="Merge another PDF">
              <Files size={15} /> Merge
            </button>
          )}
        </div>

        <div className="topbar-center">
          {fileName ? (
            <div className="doc-title-pill" title={filePath || fileName}>
              <FileText size={14} />
              <span>{fileName}</span>
              {isDirty && <span className="dirty-dot" title="Unsaved changes" />}
            </div>
          ) : (
            <span className="doc-placeholder">No document open</span>
          )}
        </div>

        <div className="topbar-right">
          {pages.length > 0 && (
            <>
              <button
                className="icon-btn sm"
                onClick={handleUndo}
                disabled={historyPast.length === 0}
                title="Undo (Ctrl+Z)"
              >
                <Undo2 size={15} />
              </button>
              <button
                className="icon-btn sm"
                onClick={handleRedo}
                disabled={historyFuture.length === 0}
                title="Redo (Ctrl+Y)"
              >
                <Redo2 size={15} />
              </button>

              <div className="divider-v" />

              <div className="zoom-group">
                <button
                  className="icon-btn sm"
                  onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
                  title="Zoom Out"
                >
                  <ZoomOut size={15} />
                </button>
                <button
                  className="zoom-readout"
                  onClick={() => setZoom(1.15)}
                  title="Reset zoom"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  className="icon-btn sm"
                  onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.15).toFixed(2)))}
                  title="Zoom In"
                >
                  <ZoomIn size={15} />
                </button>
              </div>

              <div className="divider-v" />

              <button
                className="btn-secondary sm"
                onClick={() => handleSavePdf(true)}
                disabled={isSaving}
                title="Save As new PDF (Ctrl+Shift+S)"
              >
                <Download size={14} /> Save As
              </button>
              <button
                className="btn-primary sm"
                onClick={() => handleSavePdf(false)}
                disabled={isSaving}
                title="Save PDF (Ctrl+S)"
              >
                <Save size={14} /> {isSaving ? 'Saving...' : 'Save PDF'}
              </button>
            </>
          )}
        </div>
      </header>

      {/* Editing Toolbar */}
      {pages.length > 0 && (
        <div className="editor-toolbar">
          <div className="tool-group">
            <button
              className={`tool-btn ${activeTool === 'select' ? 'active' : ''}`}
              onClick={() => setActiveTool('select')}
              title="Select & Move (Esc)"
            >
              <MousePointer2 size={15} />
              <span>Select</span>
            </button>

            <button
              className={`tool-btn accent ${activeTool === 'signature' ? 'active' : ''}`}
              onClick={() => {
                setRightTab('signatures');
                if (signatures.length === 0) {
                  setSigModalKind('signature');
                  setSigModalOpen(true);
                } else {
                  setActiveTool('signature');
                }
              }}
              title="Place Saved Signature (click page to stamp)"
            >
              <PenTool size={15} />
              <span>Sign</span>
            </button>
          </div>

          <div className="divider-v" />

          <div className="tool-group">
            <button
              className={`tool-btn ${activeTool === 'text' ? 'active' : ''}`}
              onClick={() => setActiveTool('text')}
              title="Add Text Box"
            >
              <Type size={15} />
              <span>Text</span>
            </button>
            <button
              className={`tool-btn ${activeTool === 'whiteout' ? 'active' : ''}`}
              onClick={() => setActiveTool('whiteout')}
              title="Whiteout / Redact existing PDF text"
            >
              <Eraser size={15} />
              <span>Whiteout</span>
            </button>
            <button
              className={`tool-btn ${activeTool === 'date' ? 'active' : ''}`}
              onClick={() => setActiveTool('date')}
              title="Stamp Today's Date"
            >
              <Calendar size={15} />
              <span>Date</span>
            </button>
            <button
              className={`tool-btn ${activeTool === 'draw' ? 'active' : ''}`}
              onClick={() => setActiveTool('draw')}
              title="Freehand Pen"
            >
              <Pencil size={15} />
              <span>Draw</span>
            </button>
            <button
              className={`tool-btn ${activeTool === 'highlight' ? 'active' : ''}`}
              onClick={() => setActiveTool('highlight')}
              title="Highlight Area"
            >
              <Highlighter size={15} />
              <span>Highlight</span>
            </button>
          </div>

          <div className="divider-v" />

          <div className="tool-group">
            <button
              className={`tool-btn icon-only ${activeTool === 'rect' ? 'active' : ''}`}
              onClick={() => setActiveTool('rect')}
              title="Rectangle"
            >
              <Square size={15} />
            </button>
            <button
              className={`tool-btn icon-only ${activeTool === 'ellipse' ? 'active' : ''}`}
              onClick={() => setActiveTool('ellipse')}
              title="Ellipse / Circle"
            >
              <Circle size={15} />
            </button>
            <button
              className={`tool-btn icon-only ${activeTool === 'line' ? 'active' : ''}`}
              onClick={() => setActiveTool('line')}
              title="Line"
            >
              <Minus size={15} />
            </button>
            <button
              className={`tool-btn icon-only ${activeTool === 'check' ? 'active' : ''}`}
              onClick={() => setActiveTool('check')}
              title="Checkmark Stamp"
            >
              <Check size={15} />
            </button>
            <button
              className={`tool-btn icon-only ${activeTool === 'cross' ? 'active' : ''}`}
              onClick={() => setActiveTool('cross')}
              title="Cross (X) Stamp"
            >
              <X size={15} />
            </button>
            <button
              className={`tool-btn ${activeTool === 'image' ? 'active' : ''}`}
              onClick={() => setActiveTool('image')}
              title="Insert Image / Logo"
            >
              <ImageIcon size={15} />
              <span>Image</span>
            </button>
          </div>

          <div className="toolbar-spacer" />

          {/* Quick tool color & stroke controls */}
          <div className="toolbar-quick-style">
            <input
              type="color"
              className="color-picker-mini"
              value={toolColor}
              onChange={(e) => setToolColor(e.target.value)}
              title="Default tool color"
            />
            <select
              className="mini-select"
              value={toolFontSize}
              onChange={(e) => setToolFontSize(parseInt(e.target.value, 10))}
              title="Default text size"
            >
              {[10, 12, 14, 16, 18, 22, 28, 36].map((sz) => (
                <option key={sz} value={sz}>
                  {sz}pt
                </option>
              ))}
            </select>
            {activeTool === 'signature' && armedSignature && (
              <div className="armed-sig-pill">
                <PenTool size={12} />
                <span>Ready: {armedSignature.name} — click page to stamp</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="workspace">
        {pages.length > 0 && (
          <PageThumbnails
            pages={pages}
            pdfJsDocs={pdfJsDocs}
            activePageId={activePageId}
            annotationCountByPage={annotationCountByPage}
            onSelectPage={handleSelectPage}
            onMovePage={handleMovePage}
            onRotatePage={handleRotatePage}
            onDuplicatePage={handleDuplicatePage}
            onDeletePage={handleDeletePage}
            onInsertBlankPage={handleInsertBlankPage}
            onMergePdf={handleMergePdf}
          />
        )}

        {/* Center Canvas or Welcome Screen */}
        <main className="canvas-viewport">
          {pages.length === 0 ? (
            <div className="welcome-screen">
              <div className="welcome-card">
                <div className="welcome-badge">
                  <ShieldCheck size={16} /> 100% Local &amp; Offline — Windows &amp; Linux
                </div>
                <h1>Edit &amp; Sign PDFs Effortlessly</h1>
                <p className="welcome-desc">
                  Open any PDF to sign with your saved signatures, add text, whiteout/redact,
                  highlight, reorder or rotate pages, merge documents, and fill forms — all privately
                  on your machine.
                </p>

                <div className="welcome-actions">
                  <button className="btn-primary lg" onClick={handleOpenPdf}>
                    <FolderOpen size={18} /> Open PDF Document
                  </button>
                  <button className="btn-secondary lg" onClick={handleNewBlankPdf}>
                    <FilePlus size={18} /> Start Blank PDF
                  </button>
                </div>

                <div className="welcome-drop-hint">
                  Or drag &amp; drop a <strong>.pdf</strong> file anywhere into this window
                </div>
              </div>
            </div>
          ) : (
            <div className="pages-scroll-column">
              {pages.map((page, index) => (
                <PageCanvas
                  key={page.id}
                  page={page}
                  pageNumber={index + 1}
                  pdfJsDocs={pdfJsDocs}
                  zoom={zoom}
                  activeTool={activeTool}
                  armedSignature={armedSignature}
                  annotations={annotations.filter((a) => a.pageId === page.id)}
                  selectedAnnotationId={selectedAnnotationId}
                  toolColor={toolColor}
                  toolStrokeWidth={toolStrokeWidth}
                  toolFontSize={toolFontSize}
                  onSelectAnnotation={setSelectedAnnotationId}
                  onAddAnnotation={handleAddAnnotation}
                  onUpdateAnnotation={handleUpdateAnnotation}
                  onDeleteAnnotation={handleDeleteAnnotation}
                  onDuplicateAnnotation={handleDuplicateAnnotation}
                  onRequestImageUpload={handleRequestImageUpload}
                  onOpenSignatureModal={() => {
                    setSigModalKind('signature');
                    setSigModalOpen(true);
                  }}
                  onVisible={setActivePageId}
                />
              ))}
            </div>
          )}
        </main>

        {/* Right Sidebar: Signature Vault + Properties Inspector */}
        <aside className="right-sidebar">
          <div className="right-sidebar-tabs">
            <button
              className={rightTab === 'signatures' ? 'active' : ''}
              onClick={() => setRightTab('signatures')}
            >
              <PenTool size={14} /> Signatures
            </button>
            <button
              className={rightTab === 'inspector' ? 'active' : ''}
              onClick={() => setRightTab('inspector')}
            >
              <Sliders size={14} /> Properties
              {formFields.length > 0 && !selectedAnnotation && (
                <span className="mini-dot" />
              )}
            </button>
          </div>

          <div className="right-sidebar-body">
            {rightTab === 'signatures' ? (
              <SignatureVaultPanel
                signatures={signatures}
                armedSignatureId={armedSignature?.id || null}
                storagePath={signaturesPath}
                onCreateNew={(kind) => {
                  setSigModalKind(kind);
                  setSigModalOpen(true);
                }}
                onArmSignature={(sig) => {
                  setArmedSignatureId(sig.id);
                  if (pages.length > 0) {
                    setActiveTool('signature');
                    showToast(`Selected "${sig.name}" — click anywhere on the PDF to stamp`);
                  }
                }}
                onQuickPlace={(sig) => placeSignatureOnActivePage(sig)}
                onSetDefault={handleSetDefaultSignature}
                onDelete={handleDeleteSignature}
                onExportVault={handleExportVault}
                onImportVault={handleImportVault}
              />
            ) : (
              <PropertiesPanel
                annotation={selectedAnnotation}
                formFields={formFields}
                flattenForms={flattenForms}
                onChangeFlattenForms={setFlattenForms}
                onUpdateFormField={(name, value) => {
                  setFormFields((prev) =>
                    prev.map((f) => (f.name === name ? { ...f, value } : f))
                  );
                  setIsDirty(true);
                }}
                onUpdateAnnotation={handleUpdateAnnotation}
                onDuplicateAnnotation={handleDuplicateAnnotation}
                onDeleteAnnotation={handleDeleteAnnotation}
              />
            )}
          </div>
        </aside>
      </div>

      {/* Drag Overlay */}
      {isDraggingFile && (
        <div className="drag-drop-overlay">
          <div className="drag-drop-box">
            <FolderOpen size={40} />
            <p>Drop your PDF here to open</p>
          </div>
        </div>
      )}

      {/* Signature Creation Modal */}
      <SignatureModal
        isOpen={sigModalOpen}
        initialKind={sigModalKind}
        onClose={() => setSigModalOpen(false)}
        onSave={handleSaveNewSignature}
      />

      {/* Toast */}
      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
}
