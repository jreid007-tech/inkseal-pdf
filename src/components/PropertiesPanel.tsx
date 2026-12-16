import React from 'react';
import { Bold, Italic, Copy, Trash2, RotateCcw } from 'lucide-react';
import type { AcroFormFieldInfo, Annotation, FontFamilyKey } from '../types/editor';

interface PropertiesPanelProps {
  annotation: Annotation | null;
  formFields: AcroFormFieldInfo[];
  flattenForms: boolean;
  onChangeFlattenForms: (v: boolean) => void;
  onUpdateFormField: (name: string, value: string | boolean) => void;
  onUpdateAnnotation: (id: string, patch: Partial<Annotation>, recordHistory?: boolean) => void;
  onDuplicateAnnotation: (id: string) => void;
  onDeleteAnnotation: (id: string) => void;
}

const PRESET_COLORS = [
  '#0f172a',
  '#1d4ed8',
  '#dc2626',
  '#16a34a',
  '#7c3aed',
  '#ea580c',
  '#ffffff',
];

const HIGHLIGHT_COLORS = ['#fde047', '#86efac', '#93c5fd', '#f9a8d4', '#fdba74'];

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  annotation,
  formFields,
  flattenForms,
  onChangeFlattenForms,
  onUpdateFormField,
  onUpdateAnnotation,
  onDuplicateAnnotation,
  onDeleteAnnotation,
}) => {
  if (annotation) {
    return (
      <div className="props-panel">
        <div className="props-header">
          <h3>Selected: {annotation.type.toUpperCase()}</h3>
          <div className="props-header-btns">
            <button
              className="icon-btn xs"
              onClick={() => onDuplicateAnnotation(annotation.id)}
              title="Duplicate"
            >
              <Copy size={14} />
            </button>
            <button
              className="icon-btn xs danger"
              onClick={() => onDeleteAnnotation(annotation.id)}
              title="Delete"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        <div className="props-body">
          {annotation.type === 'text' && (
            <>
              <div className="prop-group">
                <label className="field-label">Text Content</label>
                <textarea
                  className="text-input"
                  rows={3}
                  value={annotation.text}
                  onChange={(e) =>
                    onUpdateAnnotation(annotation.id, { text: e.target.value }, true)
                  }
                />
              </div>

              <div className="prop-group">
                <label className="field-label">Font Family</label>
                <select
                  className="text-input"
                  value={annotation.fontFamily}
                  onChange={(e) =>
                    onUpdateAnnotation(
                      annotation.id,
                      { fontFamily: e.target.value as FontFamilyKey },
                      true
                    )
                  }
                >
                  <option value="Helvetica">Helvetica (Sans)</option>
                  <option value="TimesRoman">Times New Roman (Serif)</option>
                  <option value="Courier">Courier (Mono)</option>
                </select>
              </div>

              <div className="prop-row">
                <div className="prop-group flex1">
                  <label className="field-label">Size ({annotation.fontSize}pt)</label>
                  <input
                    type="range"
                    min={8}
                    max={48}
                    value={annotation.fontSize}
                    onChange={(e) =>
                      onUpdateAnnotation(
                        annotation.id,
                        { fontSize: parseInt(e.target.value, 10) },
                        true
                      )
                    }
                  />
                </div>
                <div className="prop-style-toggles">
                  <button
                    className={`icon-btn sm ${annotation.bold ? 'active' : ''}`}
                    onClick={() =>
                      onUpdateAnnotation(annotation.id, { bold: !annotation.bold }, true)
                    }
                    title="Bold"
                  >
                    <Bold size={14} />
                  </button>
                  <button
                    className={`icon-btn sm ${annotation.italic ? 'active' : ''}`}
                    onClick={() =>
                      onUpdateAnnotation(annotation.id, { italic: !annotation.italic }, true)
                    }
                    title="Italic"
                  >
                    <Italic size={14} />
                  </button>
                </div>
              </div>

              <div className="prop-group">
                <label className="field-label">Text Color</label>
                <div className="color-swatches">
                  {PRESET_COLORS.slice(0, 6).map((c) => (
                    <button
                      key={c}
                      className={`color-dot ${annotation.color === c ? 'selected' : ''}`}
                      style={{ backgroundColor: c }}
                      onClick={() => onUpdateAnnotation(annotation.id, { color: c }, true)}
                    />
                  ))}
                  <input
                    type="color"
                    className="color-picker-mini"
                    value={annotation.color}
                    onChange={(e) =>
                      onUpdateAnnotation(annotation.id, { color: e.target.value }, true)
                    }
                  />
                </div>
              </div>

              <div className="prop-group">
                <label className="field-label">Background Fill</label>
                <div className="segmented-tabs compact">
                  <button
                    className={
                      !annotation.backgroundColor || annotation.backgroundColor === 'transparent'
                        ? 'active'
                        : ''
                    }
                    onClick={() =>
                      onUpdateAnnotation(annotation.id, { backgroundColor: 'transparent' }, true)
                    }
                  >
                    None
                  </button>
                  <button
                    className={annotation.backgroundColor === '#ffffff' ? 'active' : ''}
                    onClick={() =>
                      onUpdateAnnotation(annotation.id, { backgroundColor: '#ffffff' }, true)
                    }
                  >
                    White Cover
                  </button>
                </div>
              </div>
            </>
          )}

          {annotation.type === 'whiteout' && (
            <div className="prop-group">
              <label className="field-label">Cover / Redaction Mode</label>
              <div className="segmented-tabs compact">
                <button
                  className={annotation.fillColor === '#ffffff' ? 'active' : ''}
                  onClick={() =>
                    onUpdateAnnotation(annotation.id, { fillColor: '#ffffff' }, true)
                  }
                >
                  Whiteout
                </button>
                <button
                  className={annotation.fillColor === '#000000' ? 'active' : ''}
                  onClick={() =>
                    onUpdateAnnotation(annotation.id, { fillColor: '#000000' }, true)
                  }
                >
                  Black Redact
                </button>
              </div>
            </div>
          )}

          {annotation.type === 'highlight' && (
            <div className="prop-group">
              <label className="field-label">Highlight Color</label>
              <div className="color-swatches">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c}
                    className={`color-dot ${annotation.color === c ? 'selected' : ''}`}
                    style={{ backgroundColor: c }}
                    onClick={() => onUpdateAnnotation(annotation.id, { color: c }, true)}
                  />
                ))}
              </div>
            </div>
          )}

          {(annotation.type === 'rect' ||
            annotation.type === 'ellipse' ||
            annotation.type === 'line' ||
            annotation.type === 'check' ||
            annotation.type === 'cross' ||
            annotation.type === 'draw') && (
            <>
              <div className="prop-group">
                <label className="field-label">Stroke Color</label>
                <div className="color-swatches">
                  {PRESET_COLORS.slice(0, 6).map((c) => (
                    <button
                      key={c}
                      className={`color-dot ${annotation.strokeColor === c ? 'selected' : ''}`}
                      style={{ backgroundColor: c }}
                      onClick={() =>
                        onUpdateAnnotation(annotation.id, { strokeColor: c }, true)
                      }
                    />
                  ))}
                  <input
                    type="color"
                    className="color-picker-mini"
                    value={annotation.strokeColor}
                    onChange={(e) =>
                      onUpdateAnnotation(
                        annotation.id,
                        { strokeColor: e.target.value },
                        true
                      )
                    }
                  />
                </div>
              </div>

              <div className="prop-group">
                <label className="field-label">
                  Stroke Width ({annotation.strokeWidth}pt)
                </label>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={0.5}
                  value={annotation.strokeWidth}
                  onChange={(e) =>
                    onUpdateAnnotation(
                      annotation.id,
                      { strokeWidth: parseFloat(e.target.value) },
                      true
                    )
                  }
                />
              </div>
            </>
          )}

          {/* Common Rotation & Opacity */}
          {annotation.type !== 'draw' && annotation.type !== 'ellipse' && (
            <div className="prop-group">
              <div className="prop-label-row">
                <label className="field-label">Rotation ({annotation.rotation || 0}°)</label>
                {annotation.rotation ? (
                  <button
                    className="btn-ghost xxs"
                    onClick={() => onUpdateAnnotation(annotation.id, { rotation: 0 }, true)}
                  >
                    <RotateCcw size={11} /> Reset
                  </button>
                ) : null}
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={5}
                value={annotation.rotation || 0}
                onChange={(e) =>
                  onUpdateAnnotation(
                    annotation.id,
                    { rotation: parseInt(e.target.value, 10) },
                    true
                  )
                }
              />
            </div>
          )}

          <div className="prop-group">
            <label className="field-label">
              Opacity ({Math.round((annotation.opacity ?? 1) * 100)}%)
            </label>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={annotation.opacity ?? 1}
              onChange={(e) =>
                onUpdateAnnotation(
                  annotation.id,
                  { opacity: parseFloat(e.target.value) },
                  true
                )
              }
            />
          </div>
        </div>
      </div>
    );
  }

  // If no annotation selected, show AcroForm fields if present
  if (formFields.length > 0) {
    return (
      <div className="props-panel">
        <div className="props-header">
          <h3>PDF Form Fields ({formFields.length})</h3>
        </div>
        <div className="props-body">
          <p className="props-hint">
            This PDF contains interactive form fields. Fill them below and save.
          </p>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={flattenForms}
              onChange={(e) => onChangeFlattenForms(e.target.checked)}
            />
            Flatten form fields on export
          </label>
          <div className="form-fields-list">
            {formFields.map((field) => (
              <div key={field.name} className="prop-group">
                {field.type === 'checkbox' ? (
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={Boolean(field.value)}
                      onChange={(e) => onUpdateFormField(field.name, e.target.checked)}
                    />
                    {field.name}
                  </label>
                ) : (
                  <>
                    <label className="field-label">{field.name}</label>
                    <input
                      type="text"
                      className="text-input"
                      value={String(field.value ?? '')}
                      onChange={(e) => onUpdateFormField(field.name, e.target.value)}
                    />
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="props-empty">
      <p>Select any signature, text box, or shape on the page to customize its properties.</p>
      <p className="props-tip">
        Tip: Use <strong>Whiteout</strong> to cover existing text, then place a{' '}
        <strong>Text</strong> box over it.
      </p>
    </div>
  );
};
