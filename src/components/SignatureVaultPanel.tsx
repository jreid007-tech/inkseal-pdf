import React from 'react';
import {
  Plus,
  Star,
  Trash2,
  Download,
  Upload,
  PenTool,
  HardDrive,
  MousePointerClick,
} from 'lucide-react';
import type { SavedSignature, SignatureKind } from '../types/editor';

interface SignatureVaultPanelProps {
  signatures: SavedSignature[];
  armedSignatureId: string | null;
  storagePath?: string;
  onCreateNew: (kind: SignatureKind) => void;
  onArmSignature: (sig: SavedSignature) => void;
  onQuickPlace: (sig: SavedSignature) => void;
  onSetDefault: (id: string) => void;
  onDelete: (id: string) => void;
  onExportVault: () => void;
  onImportVault: () => void;
}

export const SignatureVaultPanel: React.FC<SignatureVaultPanelProps> = ({
  signatures,
  armedSignatureId,
  storagePath,
  onCreateNew,
  onArmSignature,
  onQuickPlace,
  onSetDefault,
  onDelete,
  onExportVault,
  onImportVault,
}) => {
  const fullSigs = signatures.filter((s) => s.kind !== 'initials');
  const initials = signatures.filter((s) => s.kind === 'initials');

  const renderCard = (sig: SavedSignature) => {
    const isArmed = armedSignatureId === sig.id;
    return (
      <div
        key={sig.id}
        className={`sig-vault-card ${isArmed ? 'armed' : ''}`}
        onClick={() => onArmSignature(sig)}
        title="Click to select, then click anywhere on the PDF to stamp"
      >
        <div className="sig-vault-preview checkerboard-subtle">
          <img src={sig.dataUrl} alt={sig.name} />
        </div>
        <div className="sig-vault-meta">
          <div className="sig-vault-name-row">
            <span className="sig-vault-name" title={sig.name}>
              {sig.name}
            </span>
            {sig.isDefault && <span className="badge-default">Default</span>}
          </div>
          <div className="sig-vault-actions" onClick={(e) => e.stopPropagation()}>
            <button
              className="btn-xs-primary"
              onClick={() => onQuickPlace(sig)}
              title="Stamp directly onto the current page"
            >
              <MousePointerClick size={12} /> Place
            </button>
            <button
              className={`icon-btn xs ${sig.isDefault ? 'star-active' : ''}`}
              onClick={() => onSetDefault(sig.id)}
              title={sig.isDefault ? 'Default signature' : 'Set as default'}
            >
              <Star size={13} fill={sig.isDefault ? 'currentColor' : 'none'} />
            </button>
            <button
              className="icon-btn xs danger"
              onClick={() => onDelete(sig.id)}
              title="Delete saved signature"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="vault-panel">
      <div className="vault-header">
        <div className="vault-title-row">
          <h3>Saved Signatures</h3>
          <span className="count-pill">{signatures.length}</span>
        </div>
        <div className="vault-create-row">
          <button
            className="btn-primary sm full"
            onClick={() => onCreateNew('signature')}
          >
            <Plus size={14} /> New Signature
          </button>
          <button
            className="btn-secondary sm"
            onClick={() => onCreateNew('initials')}
            title="Create saved initials"
          >
            + Initials
          </button>
        </div>
      </div>

      <div className="vault-list">
        {signatures.length === 0 ? (
          <div className="vault-empty">
            <div className="vault-empty-icon">
              <PenTool size={24} />
            </div>
            <p className="vault-empty-title">No saved signatures yet</p>
            <p className="vault-empty-desc">
              Draw, type, or upload your signature once — reuse it on any PDF offline.
            </p>
            <button
              className="btn-primary sm"
              onClick={() => onCreateNew('signature')}
            >
              <Plus size={14} /> Create First Signature
            </button>
          </div>
        ) : (
          <>
            {fullSigs.length > 0 && (
              <div className="vault-group">
                <div className="vault-group-label">Signatures</div>
                {fullSigs.map(renderCard)}
              </div>
            )}
            {initials.length > 0 && (
              <div className="vault-group">
                <div className="vault-group-label">Initials</div>
                {initials.map(renderCard)}
              </div>
            )}
          </>
        )}
      </div>

      <div className="vault-footer">
        <div className="vault-io-row">
          <button
            className="btn-ghost xs"
            onClick={onExportVault}
            disabled={signatures.length === 0}
            title="Export signatures to JSON for backup or another PC"
          >
            <Download size={13} /> Export
          </button>
          <button
            className="btn-ghost xs"
            onClick={onImportVault}
            title="Import signatures from JSON backup"
          >
            <Upload size={13} /> Import
          </button>
        </div>
        <div
          className="vault-storage-note"
          title={storagePath || 'Stored locally in browser storage'}
        >
          <HardDrive size={12} />
          <span>{storagePath ? 'Stored locally on disk' : 'Stored locally'}</span>
        </div>
      </div>
    </div>
  );
};
