import type { SavedSignature } from '../types/editor';

const LOCAL_STORAGE_KEY = 'inkseal_saved_signatures_v1';

export async function loadSavedSignatures(): Promise<SavedSignature[]> {
  if (window.electronAPI?.isElectron) {
    try {
      const list = await window.electronAPI.loadSignatures();
      return Array.isArray(list) ? list : [];
    } catch (err) {
      console.error('Electron loadSignatures failed, falling back to localStorage:', err);
    }
  }
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function persistSavedSignatures(signatures: SavedSignature[]): Promise<void> {
  if (window.electronAPI?.isElectron) {
    try {
      await window.electronAPI.saveSignatures(signatures);
      return;
    } catch (err) {
      console.error('Electron saveSignatures failed, falling back to localStorage:', err);
    }
  }
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(signatures));
  } catch (err) {
    console.error('localStorage save failed:', err);
  }
}

export async function exportSignatureVault(signatures: SavedSignature[]): Promise<string | null> {
  if (window.electronAPI?.isElectron) {
    return window.electronAPI.exportSignatures(signatures);
  }
  const blob = new Blob([JSON.stringify(signatures, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'inkseal-signatures.json';
  a.click();
  URL.revokeObjectURL(url);
  return 'inkseal-signatures.json';
}

export async function importSignatureVault(): Promise<SavedSignature[] | null> {
  if (window.electronAPI?.isElectron) {
    return window.electronAPI.importSignatures();
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        resolve(Array.isArray(parsed) ? parsed : null);
      } catch {
        resolve(null);
      }
    };
    input.click();
  });
}

/**
 * Crops empty transparent borders from a canvas and returns a tight PNG data URL + aspectRatio.
 */
export function trimTransparentCanvas(
  source: HTMLCanvasElement,
  padding = 12
): { dataUrl: string; aspectRatio: number } | null {
  const ctx = source.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const { width, height } = source;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = imgData[(y * width + x) * 4 + 3];
      if (alpha > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null; // Empty canvas
  }

  const cropX = Math.max(0, minX - padding);
  const cropY = Math.max(0, minY - padding);
  const cropW = Math.min(width - cropX, maxX - minX + 1 + padding * 2);
  const cropH = Math.min(height - cropY, maxY - minY + 1 + padding * 2);

  const out = document.createElement('canvas');
  out.width = cropW;
  out.height = cropH;
  const outCtx = out.getContext('2d');
  if (!outCtx) return null;

  outCtx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return {
    dataUrl: out.toDataURL('image/png'),
    aspectRatio: cropW / Math.max(1, cropH),
  };
}

/**
 * Process an uploaded signature image: optionally knock out light/white paper background
 * into crisp transparency, then auto-trim empty margins.
 */
export function processUploadedSignatureImage(
  fileDataUrl: string,
  removeBackground: boolean,
  threshold = 225
): Promise<{ dataUrl: string; aspectRatio: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1000;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        reject(new Error('Could not create canvas context'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);

      if (removeBackground) {
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;
        const softRange = 35;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum >= threshold) {
            data[i + 3] = 0;
          } else if (lum >= threshold - softRange) {
            const factor = (threshold - lum) / softRange;
            data[i + 3] = Math.round(data[i + 3] * factor);
          }
        }
        ctx.putImageData(imageData, 0, 0);
      }

      const trimmed = trimTransparentCanvas(canvas, 10);
      if (trimmed) {
        resolve(trimmed);
      } else {
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          aspectRatio: w / Math.max(1, h),
        });
      }
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = fileDataUrl;
  });
}
