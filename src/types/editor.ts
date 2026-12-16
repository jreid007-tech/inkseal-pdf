export type ToolType =
  | 'select'
  | 'signature'
  | 'text'
  | 'whiteout'
  | 'draw'
  | 'highlight'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'check'
  | 'cross'
  | 'date'
  | 'image';

export type SignatureKind = 'signature' | 'initials';
export type SignatureSource = 'draw' | 'type' | 'upload';

export interface SavedSignature {
  id: string;
  name: string;
  kind: SignatureKind;
  source: SignatureSource;
  dataUrl: string; // Transparent PNG data URL
  aspectRatio: number; // width / height
  isDefault?: boolean;
  createdAt: string;
}

export type FontFamilyKey = 'Helvetica' | 'TimesRoman' | 'Courier';

export interface BaseAnnotation {
  id: string;
  pageId: string; // Stable page identity so reordering pages preserves annotations!
  type:
    | 'signature'
    | 'text'
    | 'whiteout'
    | 'draw'
    | 'highlight'
    | 'rect'
    | 'ellipse'
    | 'line'
    | 'check'
    | 'cross'
    | 'image';
  /** Normalized coordinates (0..1) relative to rendered visual page width/height */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number; // degrees clockwise
  opacity?: number; // 0..1
}

export interface SignatureAnnotation extends BaseAnnotation {
  type: 'signature';
  signatureId?: string;
  dataUrl: string;
}

export interface ImageAnnotation extends BaseAnnotation {
  type: 'image';
  dataUrl: string;
  name?: string;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  text: string;
  fontFamily: FontFamilyKey;
  fontSize: number; // PDF points (relative to 612pt standard page height scale)
  color: string; // hex #rrggbb
  bold?: boolean;
  italic?: boolean;
  backgroundColor?: string; // 'transparent' or hex
}

export interface WhiteoutAnnotation extends BaseAnnotation {
  type: 'whiteout';
  fillColor: string; // usually '#ffffff' or '#000000' for redaction
}

export interface HighlightAnnotation extends BaseAnnotation {
  type: 'highlight';
  color: string; // hex
}

export interface ShapeAnnotation extends BaseAnnotation {
  type: 'rect' | 'ellipse' | 'line' | 'check' | 'cross';
  strokeColor: string;
  strokeWidth: number; // in PDF points
  fillColor?: string; // 'transparent' or hex
}

export interface DrawPoint {
  /** Normalized 0..1 relative to annotation's own bounding box (x..x+width, y..y+height) */
  x: number;
  y: number;
}

export interface DrawAnnotation extends BaseAnnotation {
  type: 'draw';
  points: DrawPoint[];
  strokeColor: string;
  strokeWidth: number; // in PDF points
}

export type Annotation =
  | SignatureAnnotation
  | ImageAnnotation
  | TextAnnotation
  | WhiteoutAnnotation
  | HighlightAnnotation
  | ShapeAnnotation
  | DrawAnnotation;

export interface PdfPageModel {
  id: string;
  /** Which source document in our loaded source buffers this page comes from (0 = original, 1+ = merged, -1 = blank) */
  sourceDocIndex: number;
  /** 0-based page index within that source document (-1 for blank) */
  sourcePageIndex: number;
  /** Additional user rotation applied in editor (0, 90, 180, 270) */
  extraRotation: number;
  /** Original page width/height in PDF points (when blank: 612 x 792 US Letter) */
  widthPt: number;
  heightPt: number;
}

export interface AcroFormFieldInfo {
  name: string;
  type: 'text' | 'checkbox';
  value: string | boolean;
}

export interface ElectronAPI {
  isElectron: boolean;
  openPdf: () => Promise<{ filePath: string; fileName: string; data: string } | null>;
  savePdf: (payload: {
    defaultName?: string;
    base64Data: string;
    targetPath?: string | null;
  }) => Promise<{ filePath: string; fileName: string } | null>;
  loadSignatures: () => Promise<SavedSignature[]>;
  saveSignatures: (signatures: SavedSignature[]) => Promise<boolean>;
  getSignaturesPath: () => Promise<string>;
  exportSignatures: (signatures: SavedSignature[]) => Promise<string | null>;
  importSignatures: () => Promise<SavedSignature[] | null>;
  getAppInfo: () => Promise<{ version: string; platform: string; signaturesPath: string }>;
  onOpenExternalPdf: (
    callback: (data: { filePath: string; fileName: string; data: string }) => void
  ) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
