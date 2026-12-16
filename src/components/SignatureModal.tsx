import React, { useEffect, useRef, useState } from 'react';
import {
  PenTool,
  Type,
  Upload,
  Undo2,
  Trash2,
  X,
  Sparkles,
  Check,
} from 'lucide-react';
import type { SavedSignature, SignatureKind, SignatureSource } from '../types/editor';
import {
  processUploadedSignatureImage,
  trimTransparentCanvas,
} from '../lib/signatureStorage';

interface SignatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (signature: SavedSignature, placeImmediately: boolean) => void;
  initialKind?: SignatureKind;
}

const INK_COLORS = [
  { label: 'Obsidian Black', value: '#0f172a' },
  { label: 'Classic Blue', value: '#1d4ed8' },
  { label: 'Deep Navy', value: '#1e3a8a' },
  { label: 'Emerald Ink', value: '#065f46' },
  { label: 'Burgundy', value: '#991b1b' },
];

const SIGNATURE_FONTS = [
  { label: 'Great Vibes', css: '"Great Vibes", cursive', weight: 400 },
  { label: 'Dancing Script', css: '"Dancing Script", cursive', weight: 600 },
  { label: 'Sacramento', css: '"Sacramento", cursive', weight: 400 },
  { label: 'Caveat', css: '"Caveat", cursive', weight: 600 },
];

interface Stroke {
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialKind = 'signature',
}) => {
  const [tab, setTab] = useState<SignatureSource>('draw');
  const [kind, setKind] = useState<SignatureKind>(initialKind);
  const [name, setName] = useState('');
  const [isDefault, setIsDefault] = useState(false);

  // Draw state
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inkColor, setInkColor] = useState('#0f172a');
  const [strokeWidth, setStrokeWidth] = useState(3.2);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef(false);

  // Type state
  const [typedText, setTypedText] = useState('');
  const [selectedFontIdx, setSelectedFontIdx] = useState(0);

  // Upload state
  const [rawUploadUrl, setRawUploadUrl] = useState<string | null>(null);
  const [processedUpload, setProcessedUpload] = useState<{
    dataUrl: string;
    aspectRatio: number;
  } | null>(null);
  const [removeBg, setRemoveBg] = useState(true);
  const [bgThreshold, setBgThreshold] = useState(225);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setKind(initialKind);
      setName('');
      setTypedText('');
      setStrokes([]);
      setRawUploadUrl(null);
      setProcessedUpload(null);
      setErrorMsg(null);
      setIsDefault(false);
    }
  }, [isOpen, initialKind]);

  // Redraw canvas whenever strokes change
  useEffect(() => {
    if (!isOpen || tab !== 'draw') return;
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    redrawStrokes(canvas, strokes);
  }, [strokes, isOpen, tab]);

  // Re-process uploaded image when removeBg or threshold changes
  useEffect(() => {
    if (!rawUploadUrl) {
      setProcessedUpload(null);
      return;
    }
    let cancelled = false;
    processUploadedSignatureImage(rawUploadUrl, removeBg, bgThreshold)
      .then((res) => {
        if (!cancelled) setProcessedUpload(res);
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('Could not process the uploaded image.');
      });
    return () => {
      cancelled = true;
    };
  }, [rawUploadUrl, removeBg, bgThreshold]);

  if (!isOpen) return null;

  function redrawStrokes(canvas: HTMLCanvasElement, allStrokes: Stroke[]) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const stroke of allStrokes) {
      drawSingleStroke(ctx, stroke);
    }
  }

  function drawSingleStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
    if (stroke.points.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.width * 2; // canvas is 2x internal resolution

    if (stroke.points.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke.points[0].x, stroke.points[0].y, stroke.width, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.beginPath();
    ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
    for (let i = 1; i < stroke.points.length - 1; i++) {
      const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
      const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
      ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
    }
    const last = stroke.points[stroke.points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();
  }

  function getCanvasPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = drawCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    setErrorMsg(null);
    const pt = getCanvasPoint(e);
    const newStroke: Stroke = {
      color: inkColor,
      width: strokeWidth,
      points: [pt],
    };
    activeStrokeRef.current = newStroke;
    const canvas = drawCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) drawSingleStroke(ctx, newStroke);
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    const pt = getCanvasPoint(e);
    activeStrokeRef.current.points.push(pt);
    const canvas = drawCanvasRef.current;
    if (canvas) {
      redrawStrokes(canvas, [...strokes, activeStrokeRef.current]);
    }
  }

  function handlePointerUp() {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      setStrokes((prev) => [...prev, finished]);
    }
  }

  function renderTypedToDataUrl(): { dataUrl: string; aspectRatio: number } | null {
    const trimmedText = typedText.trim();
    if (!trimmedText) return null;

    const font = SIGNATURE_FONTS[selectedFontIdx];
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let fontSize = 148;
    ctx.font = `${font.weight} ${fontSize}px ${font.css}`;
    const measured = ctx.measureText(trimmedText).width;
    if (measured > 1080) {
      fontSize = Math.max(48, Math.floor((fontSize * 1080) / measured));
      ctx.font = `${font.weight} ${fontSize}px ${font.css}`;
    }

    ctx.fillStyle = inkColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(trimmedText, canvas.width / 2, canvas.height / 2);

    return trimTransparentCanvas(canvas, 16);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawUploadUrl(reader.result);
        if (!name.trim()) {
          const clean = file.name.replace(/\.[^.]+$/, '');
          setName(clean);
        }
      }
    };
    reader.readAsDataURL(file);
  }

  function handleCommit(placeImmediately: boolean) {
    setErrorMsg(null);
    let result: { dataUrl: string; aspectRatio: number } | null = null;

    if (tab === 'draw') {
      const canvas = drawCanvasRef.current;
      if (!canvas || strokes.length === 0) {
        setErrorMsg('Please draw your signature on the pad first.');
        return;
      }
      result = trimTransparentCanvas(canvas, 14);
    } else if (tab === 'type') {
      if (!typedText.trim()) {
        setErrorMsg('Please type your name or initials first.');
        return;
      }
      result = renderTypedToDataUrl();
    } else if (tab === 'upload') {
      if (!processedUpload) {
        setErrorMsg('Please upload a signature image first.');
        return;
      }
      result = processedUpload;
    }

    if (!result) {
      setErrorMsg('Could not capture signature. Please try again.');
      return;
    }

    const defaultLabel =
      name.trim() ||
      (tab === 'type' && typedText.trim()) ||
      (kind === 'initials' ? 'My Initials' : 'My Signature');

    const newSig: SavedSignature = {
      id: `sig_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: defaultLabel,
      kind,
      source: tab,
      dataUrl: result.dataUrl,
      aspectRatio: result.aspectRatio,
      isDefault,
      createdAt: new Date().toISOString(),
    };

    onSave(newSig, placeImmediately);
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card sig-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Create &amp; Save {kind === 'initials' ? 'Initials' : 'Signature'}</h2>
            <p className="modal-subtitle">
              Saved locally in your Signature Vault so you can sign any document in one click.
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        </div>

        {/* Mode Tabs & Kind Toggle */}
        <div className="sig-modal-controls">
          <div className="segmented-tabs">
            <button
              className={tab === 'draw' ? 'active' : ''}
              onClick={() => setTab('draw')}
            >
              <PenTool size={15} /> Draw
            </button>
            <button
              className={tab === 'type' ? 'active' : ''}
              onClick={() => setTab('type')}
            >
              <Type size={15} /> Type
            </button>
            <button
              className={tab === 'upload' ? 'active' : ''}
              onClick={() => setTab('upload')}
            >
              <Upload size={15} /> Upload Image
            </button>
          </div>

          <div className="segmented-tabs compact">
            <button
              className={kind === 'signature' ? 'active' : ''}
              onClick={() => setKind('signature')}
            >
              Signature
            </button>
            <button
              className={kind === 'initials' ? 'active' : ''}
              onClick={() => setKind('initials')}
            >
              Initials
            </button>
          </div>
        </div>

        {/* Ink Colors (for Draw & Type) */}
        {(tab === 'draw' || tab === 'type') && (
          <div className="sig-style-bar">
            <div className="color-swatches">
              <span className="field-label">Ink:</span>
              {INK_COLORS.map((c) => (
                <button
                  key={c.value}
                  className={`color-dot ${inkColor === c.value ? 'selected' : ''}`}
                  style={{ backgroundColor: c.value }}
                  title={c.label}
                  onClick={() => setInkColor(c.value)}
                />
              ))}
            </div>

            {tab === 'draw' && (
              <div className="stroke-control">
                <span className="field-label">Pen Size:</span>
                <input
                  type="range"
                  min={1.5}
                  max={6}
                  step={0.5}
                  value={strokeWidth}
                  onChange={(e) => setStrokeWidth(parseFloat(e.target.value))}
                />
                <button
                  className="btn-ghost sm"
                  onClick={() => setStrokes((s) => s.slice(0, -1))}
                  disabled={strokes.length === 0}
                  title="Undo last stroke"
                >
                  <Undo2 size={14} /> Undo
                </button>
                <button
                  className="btn-ghost sm"
                  onClick={() => setStrokes([])}
                  disabled={strokes.length === 0}
                  title="Clear pad"
                >
                  <Trash2 size={14} /> Clear
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tab Bodies */}
        <div className="sig-workspace">
          {tab === 'draw' && (
            <div className="draw-pad-wrapper">
              <canvas
                ref={drawCanvasRef}
                width={1080}
                height={340}
                className="draw-pad-canvas"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
              />
              <div className="sign-baseline">
                <span>Sign above this line</span>
              </div>
            </div>
          )}

          {tab === 'type' && (
            <div className="type-sig-pane">
              <input
                type="text"
                className="text-input lg"
                placeholder={kind === 'initials' ? 'Type your initials (e.g. J.R.)' : 'Type your full name...'}
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
                autoFocus
              />
              <div className="font-picker-grid">
                {SIGNATURE_FONTS.map((f, idx) => (
                  <button
                    key={f.label}
                    className={`font-option-card ${selectedFontIdx === idx ? 'selected' : ''}`}
                    onClick={() => setSelectedFontIdx(idx)}
                  >
                    <span
                      className="font-sample"
                      style={{
                        fontFamily: f.css,
                        fontWeight: f.weight,
                        color: inkColor,
                      }}
                    >
                      {typedText.trim() || (kind === 'initials' ? 'J. R.' : 'Alex Morgan')}
                    </span>
                    <span className="font-name">{f.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div className="upload-sig-pane">
              <label className="upload-dropzone">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  hidden
                />
                <Upload size={22} />
                <span>
                  {rawUploadUrl
                    ? 'Click to replace signature image'
                    : 'Choose a PNG, JPG, or WebP signature image'}
                </span>
              </label>

              {processedUpload && (
                <>
                  <div className="upload-preview-box checkerboard">
                    <img src={processedUpload.dataUrl} alt="Signature preview" />
                  </div>
                  <div className="upload-options-row">
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={removeBg}
                        onChange={(e) => setRemoveBg(e.target.checked)}
                      />
                      <Sparkles size={14} /> Remove white paper background automatically
                    </label>
                    {removeBg && (
                      <div className="threshold-control">
                        <span>Sensitivity</span>
                        <input
                          type="range"
                          min={140}
                          max={250}
                          value={bgThreshold}
                          onChange={(e) => setBgThreshold(parseInt(e.target.value, 10))}
                        />
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Name & Default */}
        <div className="sig-meta-row">
          <div className="sig-name-field">
            <label className="field-label">Label (for your vault)</label>
            <input
              type="text"
              className="text-input"
              placeholder={kind === 'initials' ? 'e.g. Formal Initials' : 'e.g. Main Signature'}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <label className="checkbox-label default-check">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            Set as default
          </label>
        </div>

        {errorMsg && <div className="error-banner">{errorMsg}</div>}

        <div className="modal-footer">
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <div className="footer-actions-right">
            <button className="btn-secondary" onClick={() => handleCommit(false)}>
              Save to Vault
            </button>
            <button className="btn-primary" onClick={() => handleCommit(true)}>
              <Check size={15} /> Save &amp; Place on Page
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
