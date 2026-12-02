import React, { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, KeyRound, RotateCcw, Settings, Upload, X } from 'lucide-react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import {
  clearCustomMcPack,
  getCustomMcPackMeta,
  importMinecraftResourcePackZip,
  type McPackMeta,
} from '../services/mcResourcePack';
import { DEFAULT_GEMINI_MODEL } from '../services/gemini';
import { usePhoenix } from '../store/phoenixContext';
import type { TimeOfDayMode } from '../types/phoenix';
import { clampNumber } from '../utils/safety';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onMcPackChanged?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose, onMcPackChanged }) => {
  const { state, updateState, importJsonState, resetAllData } = usePhoenix();
  const [importMsg, setImportMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [stepGoalDraft, setStepGoalDraft] = useState<string | null>(null);
  const [mcPackMeta, setMcPackMeta] = useState<McPackMeta | null>(null);
  const [mcPackStatus, setMcPackStatus] = useState('');
  const [mcImporting, setMcImporting] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useModalFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getCustomMcPackMeta().then((meta) => {
      if (!cancelled) {
        setMcPackMeta(meta);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const commitStepGoal = (raw: string) => {
    const parsed = parseInt(raw, 10);
    const clamped = Math.round(clampNumber(parsed, 1000, 50000, state.settings.stepGoal || 10000));
    setStepGoalDraft(null);
    if (clamped !== state.settings.stepGoal) {
      updateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, stepGoal: clamped },
      }));
    }
  };

  const exportBackup = () => {
    const safeCopy = {
      ...state,
      // Exclude API key from exported backup file by default for safety
      settings: { ...state.settings, geminiApiKey: '' },
    };
    const blob = new Blob([JSON.stringify(safeCopy, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `project-phoenix-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importJsonState(text);
    setImportMsg(res.ok ? 'Backup restored successfully.' : res.error || 'Failed to restore backup.');
    e.target.value = '';
  };

  const handleImportMcPack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMcImporting(true);
    setMcPackStatus('');
    try {
      const res = await importMinecraftResourcePackZip(file);
      if (res.matchedCount === 0) {
        setMcPackStatus(`No Minecraft block textures found in ${res.name}.`);
      } else {
        setMcPackMeta({ name: res.name, count: res.matchedCount });
        setMcPackStatus(`Loaded ${res.matchedCount}/19 blocks from ${res.name}.`);
        onMcPackChanged?.();
      }
    } catch (err) {
      setMcPackStatus(err instanceof Error ? err.message : 'Failed to read resource pack.');
    } finally {
      setMcImporting(false);
    }
  };

  const handleResetMcPack = async () => {
    setMcImporting(true);
    try {
      await clearCustomMcPack();
      setMcPackMeta(null);
      setMcPackStatus('Reverted to Built-in Pixel Perfection 16×16.');
      onMcPackChanged?.();
    } finally {
      setMcImporting(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="modal-card" data-building="townhall">
        <div className="sheet-header">
          <div className="sheet-title-wrap">
            <div className="sheet-icon-box">
              <Settings size={19} aria-hidden="true" />
            </div>
            <div>
              <h2 id="settings-modal-title">City Settings</h2>
              <div className="sheet-subtitle">Gemini AI key, 3D lighting &amp; local backup</div>
            </div>
          </div>
          <button type="button" className="sheet-close-btn" aria-label="Close settings" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="sheet-body">
          <div className="panel-section">
            <div className="row-between">
              <div className="settings-key-title">
                <KeyRound size={16} className="settings-key-icon" aria-hidden="true" />
                <span>Gemini API Key</span>
              </div>
              <a
                className="inline-link"
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
              >
                Get free key <ExternalLink size={12} aria-hidden="true" />
              </a>
            </div>
            <p className="modal-help-copy">
              Stored locally in your browser only and sent directly to Google Gemini. Never included in JSON backups.
            </p>
            <form onSubmit={(e) => e.preventDefault()}>
              <label className="field-group">
                <span className="sr-only">Gemini API Key</span>
                <input
                  type="password"
                  name="gemini_api_key"
                  autoComplete="off"
                  spellCheck={false}
                  className="input mono"
                  placeholder="AIza…"
                  value={state.settings.geminiApiKey}
                  onChange={(e) =>
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, geminiApiKey: e.target.value.trim() },
                    }))
                  }
                />
              </label>
            </form>
            <label className="field-group">
              <span className="field-label">Gemini Model</span>
              <select
                className="select"
                value={state.settings.geminiModel || DEFAULT_GEMINI_MODEL}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, geminiModel: e.target.value },
                  }))
                }
              >
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (Recommended)</option>
                <option value="gemini-3.5-flash">Gemini 3.5 Flash</option>
                <option value="gemini-3-flash-preview">Gemini 3 Flash Preview</option>
                <option value="gemini-3-pro-preview">Gemini 3 Pro Preview</option>
              </select>
            </label>
          </div>

          <div className="panel-section">
            <div className="field-label">3D City &amp; Goals</div>
            <div className="field-group">
              <span className="field-label">3D World Style</span>
              <div
                role="group"
                aria-label="3D World Style"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 4,
                  padding: 4,
                  borderRadius: 12,
                  background: '#0b0e16',
                  border: '1px solid var(--line-subtle)',
                }}
              >
                <button
                  type="button"
                  aria-pressed={state.settings.visualMode === 'citadel'}
                  className={`btn btn-sm ${state.settings.visualMode === 'citadel' ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ minHeight: 40 }}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, visualMode: 'citadel' },
                    }))
                  }
                >
                  Citadel
                </button>
                <button
                  type="button"
                  aria-pressed={state.settings.visualMode === 'minecraft'}
                  className={`btn btn-sm ${state.settings.visualMode === 'minecraft' ? 'btn-primary' : 'btn-ghost'}`}
                  style={{
                    minHeight: 40,
                    ...(state.settings.visualMode === 'minecraft'
                      ? {
                          background: '#22c55e',
                          color: '#0b0e16',
                          borderColor: '#22c55e',
                        }
                      : {}),
                  }}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, visualMode: 'minecraft' },
                    }))
                  }
                >
                  Minecraft
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                padding: '10px 12px',
                borderRadius: 12,
                background: '#0b0e16',
                border: '1px solid var(--line-subtle)',
              }}
            >
              <div style={{ minWidth: 0, flex: '1 1 160px' }}>
                <div className="field-label" style={{ marginBottom: 2 }}>
                  Minecraft Texture Pack
                </div>
                <div
                  className="list-item-meta"
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: mcPackMeta ? '#22c55e' : 'var(--ink-secondary)',
                  }}
                  title={
                    mcPackMeta
                      ? `Custom: ${mcPackMeta.name} (${mcPackMeta.count} blocks)`
                      : 'Built-in Pixel Perfection 16×16'
                  }
                >
                  {mcPackMeta
                    ? `Custom: ${mcPackMeta.name} (${mcPackMeta.count} blocks)`
                    : 'Built-in Pixel Perfection 16×16'}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <label
                  className="btn btn-secondary"
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    cursor: mcImporting ? 'wait' : 'pointer',
                    background: '#151a27',
                    borderColor: 'var(--line-subtle)',
                  }}
                >
                  <Upload size={14} aria-hidden="true" />
                  <span>{mcImporting ? 'Loading…' : 'Import Pack (.zip/.mcpack)'}</span>
                  <input
                    type="file"
                    className="sr-only"
                    disabled={mcImporting}
                    onChange={handleImportMcPack}
                  />
                </label>
                {mcPackMeta && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{
                      minHeight: 44,
                      padding: '0 12px',
                      background: '#151a27',
                      border: '1px solid var(--line-subtle)',
                    }}
                    disabled={mcImporting}
                    onClick={handleResetMcPack}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
            {mcPackStatus && (
              <div className="list-item-meta" role="status" aria-live="polite">
                {mcPackStatus}
              </div>
            )}

            <label className="field-group">
              <span className="field-label">City Atmosphere</span>
              <select
                className="select"
                value={state.settings.timeOfDay}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, timeOfDay: e.target.value as TimeOfDayMode },
                  }))
                }
              >
                <option value="auto">Auto (Prayer solar phase)</option>
                <option value="day">Sandstone Daylight</option>
                <option value="dusk">Ember Golden Dusk</option>
                <option value="night">Lantern-Lit Night</option>
              </select>
            </label>

            <div className="grid-2">
              <label className="field-group">
                <span className="field-label">Daily Step Goal</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1000}
                  max={50000}
                  className="input mono"
                  value={stepGoalDraft ?? String(state.settings.stepGoal)}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStepGoalDraft(next);
                    const parsed = parseInt(next, 10);
                    if (Number.isFinite(parsed) && parsed >= 1000 && parsed <= 50000) {
                      updateState((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, stepGoal: parsed },
                      }));
                    }
                  }}
                  onBlur={(e) => commitStepGoal(e.target.value)}
                />
              </label>

              <div className="field-group">
                <span className="field-label">3D Building Labels</span>
                <button
                  type="button"
                  className={`btn ${state.settings.show3DLabels ? 'btn-primary' : 'btn-secondary'}`}
                  aria-pressed={state.settings.show3DLabels}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, show3DLabels: !prev.settings.show3DLabels },
                    }))
                  }
                >
                  {state.settings.show3DLabels ? 'Visible' : 'Hidden'}
                </button>
              </div>
            </div>

            <div className="grid-2">
              <div className="field-group">
                <span className="field-label">Sound &amp; Bell</span>
                <button
                  type="button"
                  className={`btn ${state.settings.soundEnabled ? 'btn-primary' : 'btn-secondary'}`}
                  aria-pressed={state.settings.soundEnabled}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, soundEnabled: !prev.settings.soundEnabled },
                    }))
                  }
                >
                  {state.settings.soundEnabled ? 'Enabled' : 'Muted'}
                </button>
              </div>

              <div className="field-group">
                <span className="field-label">Turntable Orbit</span>
                <button
                  type="button"
                  className={`btn ${state.settings.autoOrbit ? 'btn-primary' : 'btn-secondary'}`}
                  aria-pressed={state.settings.autoOrbit}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, autoOrbit: !prev.settings.autoOrbit },
                    }))
                  }
                >
                  {state.settings.autoOrbit ? 'Orbiting' : 'Manual'}
                </button>
              </div>
            </div>
          </div>

          <div className="panel-section">
            <div className="field-label">Local Backup &amp; Restore</div>
            <div className="grid-2">
              <button type="button" className="btn btn-secondary" onClick={exportBackup}>
                <Download size={15} aria-hidden="true" /> Export JSON
              </button>
              <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                <Upload size={15} aria-hidden="true" /> Import JSON
                <input type="file" accept="application/json" className="sr-only" onChange={handleImport} />
              </label>
            </div>
            {importMsg && (
              <div className="list-item-meta" role="status" aria-live="polite">
                {importMsg}
              </div>
            )}

            {!confirmReset ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmReset(true)}>
                <RotateCcw size={14} aria-hidden="true" /> Reset City to Fresh Start
              </button>
            ) : (
              <div className="grid-2">
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    resetAllData();
                    setConfirmReset(false);
                  }}
                >
                  Confirm Full Reset
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmReset(false)}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
