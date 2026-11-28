import React, { useState } from 'react';
import { Download, ExternalLink, KeyRound, RotateCcw, Settings, Upload, X } from 'lucide-react';
import { usePhoenix } from '../store/phoenixContext';
import type { TimeOfDayMode } from '../types/phoenix';
import { clampNumber } from '../utils/safety';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose }) => {
  const { state, updateState, importJsonState, resetAllData } = usePhoenix();
  const [importMsg, setImportMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  if (!open) return null;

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
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importJsonState(text);
    setImportMsg(res.ok ? 'Backup restored successfully.' : res.error || 'Failed to restore backup.');
    e.target.value = '';
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Project Phoenix Settings">
      <div className="modal-card">
        <div className="sheet-header">
          <div className="sheet-title-wrap">
            <div className="sheet-icon-box">
              <Settings size={19} />
            </div>
            <div>
              <h2>City Settings</h2>
              <div className="sheet-subtitle">Gemini AI key, 3D lighting & local backup</div>
            </div>
          </div>
          <button type="button" className="sheet-close-btn" aria-label="Close settings" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="sheet-body">
          <div className="surface-block field-group">
            <div className="surface-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <KeyRound size={16} color="var(--brass)" />
                <span style={{ fontWeight: 600 }}>Gemini / AI Studio Key</span>
              </div>
              <a
                className="inline-link"
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
              >
                Get free key <ExternalLink size={12} />
              </a>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Stored locally in your browser only and sent via request header directly to Google Gemini. Never included in JSON backups.
            </p>
            <input
              type="password"
              className="input mono"
              placeholder="AIza..."
              value={state.settings.geminiApiKey}
              onChange={(e) =>
                updateState((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, geminiApiKey: e.target.value.trim() },
                }))
              }
            />
            <label className="field-group">
              <span className="field-label">Gemini Model</span>
              <select
                className="select"
                value={state.settings.geminiModel}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, geminiModel: e.target.value },
                  }))
                }
              >
                <option value="gemini-2.5-flash">gemini-2.5-flash (Fast & free-tier friendly)</option>
                <option value="gemini-2.5-pro">gemini-2.5-pro (Deeper coaching)</option>
                <option value="gemini-2.0-flash">gemini-2.0-flash</option>
              </select>
            </label>
          </div>

          <div className="surface-block field-group">
            <div className="section-label">3D City & Goals</div>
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
                <option value="auto">Auto (Synced to Masjid solar phase)</option>
                <option value="day">Sandstone Daylight</option>
                <option value="dusk">Ember Golden Dusk</option>
                <option value="night">Lantern-Lit Night</option>
              </select>
            </label>

            <div className="input-grid-2">
              <label className="field-group">
                <span className="field-label">Daily Step Goal (Casio)</span>
                <input
                  type="number"
                  className="input mono"
                  value={state.settings.stepGoal}
                  onChange={(e) =>
                    updateState((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        stepGoal: Math.round(clampNumber(parseInt(e.target.value, 10), 1000, 50000, 10000)),
                      },
                    }))
                  }
                />
              </label>

              <label className="field-group">
                <span className="field-label">3D Building Labels</span>
                <button
                  type="button"
                  className={`btn ${state.settings.show3DLabels ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, show3DLabels: !prev.settings.show3DLabels },
                    }))
                  }
                >
                  {state.settings.show3DLabels ? 'Visible' : 'Hidden'}
                </button>
              </label>
            </div>

            <div className="input-grid-2">
              <label className="field-group">
                <span className="field-label">Sound & Boxing Bell</span>
                <button
                  type="button"
                  className={`btn ${state.settings.soundEnabled ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, soundEnabled: !prev.settings.soundEnabled },
                    }))
                  }
                >
                  {state.settings.soundEnabled ? 'Enabled' : 'Muted'}
                </button>
              </label>

              <label className="field-group">
                <span className="field-label">Cinematic Turntable</span>
                <button
                  type="button"
                  className={`btn ${state.settings.autoOrbit ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, autoOrbit: !prev.settings.autoOrbit },
                    }))
                  }
                >
                  {state.settings.autoOrbit ? 'Orbiting' : 'Manual'}
                </button>
              </label>
            </div>
          </div>

          <div className="surface-block field-group">
            <div className="section-label">Local Backup & Restore</div>
            <div className="input-row">
              <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={exportBackup}>
                <Download size={15} /> Export JSON
              </button>
              <label className="btn btn-secondary" style={{ flex: 1, cursor: 'pointer' }}>
                <Upload size={15} /> Import JSON
                <input type="file" accept="application/json" style={{ display: 'none' }} onChange={handleImport} />
              </label>
            </div>
            {importMsg && <div className="list-item-meta">{importMsg}</div>}

            {!confirmReset ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmReset(true)}>
                <RotateCcw size={14} /> Reset City to Fresh Start
              </button>
            ) : (
              <div className="input-row">
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  style={{ flex: 1 }}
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
