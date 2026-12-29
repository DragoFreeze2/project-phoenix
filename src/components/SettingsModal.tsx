import React, { useEffect, useRef, useState } from 'react';
import { Button as GlassButton, Slider as GlassSlider, Switch as GlassSwitch } from 'glisse';
import {
  Activity,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import {
  formatVaultBytes,
  loadVaultMeta,
  pullEncryptedBackup,
  pushEncryptedBackup,
  saveVaultMeta,
  type PullBackupResult,
  type VaultLocalMeta,
} from '../services/cloudBackup';
import { triggerHaptic } from '../services/haptics';
import {
  clearCustomMcPack,
  getCustomMcPackMeta,
  importMinecraftResourcePackZip,
  type McPackMeta,
} from '../services/mcResourcePack';
import {
  clearDiagLog,
  formatDiagLogText,
  getDiagLog,
  logDiag,
  subscribeDiagLog,
  type DiagEntry,
} from '../services/errorLogger';
import { DEFAULT_GEMINI_MODEL } from '../services/gemini';
import { applyHealthSyncPayload } from '../services/healthSync';
import {
  checkVpsSandboxHealth,
  DEFAULT_VPS_SANDBOX_URL,
  getVpsMoodleStatus,
  triggerVpsMoodleSync,
} from '../services/phoenixSandbox';
import {
  fetchWorkerHealthData,
  getPushSupportStatus,
  sendTestPrayerPush,
  subscribeAndSyncPrayerPush,
} from '../services/pushNotifications';
import { usePhoenix } from '../store/phoenixContext';
import type { TimeOfDayMode } from '../types/phoenix';
import { clampNumber, sanitizeHttpUrl } from '../utils/safety';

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
  const [pushBusy, setPushBusy] = useState<'enable' | 'test' | null>(null);
  const [pushFeedback, setPushFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [healthSyncing, setHealthSyncing] = useState(false);
  const [healthSyncStatus, setHealthSyncStatus] = useState<{
    tone: 'success' | 'warn' | 'error';
    text: string;
  } | null>(null);
  const [diagEntries, setDiagEntries] = useState<DiagEntry[]>(() => getDiagLog());
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagCopied, setDiagCopied] = useState(false);
  const [vaultMeta, setVaultMeta] = useState<VaultLocalMeta>(() => loadVaultMeta());
  const [vaultPassphrase, setVaultPassphrase] = useState<string>(() => {
    const meta = loadVaultMeta();
    return meta.rememberPassphrase && meta.savedPassphrase ? meta.savedPassphrase : '';
  });
  const [vaultRemember, setVaultRemember] = useState<boolean>(() => Boolean(loadVaultMeta().rememberPassphrase));
  const [vaultShowPass, setVaultShowPass] = useState(false);
  const [vaultBusy, setVaultBusy] = useState<'backup' | 'restore' | null>(null);
  const [vaultStatus, setVaultStatus] = useState<{
    tone: 'success' | 'warn' | 'error';
    text: string;
  } | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PullBackupResult | null>(null);
  const [widgetCopyBusy, setWidgetCopyBusy] = useState(false);
  const [widgetCopied, setWidgetCopied] = useState(false);
  const [widgetCopyError, setWidgetCopyError] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [copiedApiKey, setCopiedApiKey] = useState(false);
  const [showVpsToken, setShowVpsToken] = useState(false);
  const [copiedVpsToken, setCopiedVpsToken] = useState(false);
  const [vpsTesting, setVpsTesting] = useState(false);
  const [vpsStatus, setVpsStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const healthStatusRef = useRef<HTMLDivElement>(null);

  useModalFocusTrap(dialogRef, open);

  useEffect(() => {
    const syncEntries = () => setDiagEntries(getDiagLog());
    syncEntries();
    return subscribeDiagLog(syncEntries);
  }, [open]);

  useEffect(() => {
    if (!healthSyncStatus) return;
    healthStatusRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [healthSyncStatus]);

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

  const pushSupportStatus = getPushSupportStatus();
  const diagErrorCount = diagEntries.filter((e) => e.level === 'error').length;

  const formatEntryTime = (iso: string): string => {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) {
      return d.toTimeString().slice(0, 8);
    }
    return iso.slice(11, 19) || '--:--:--';
  };

  const handleCopyDiagLog = async () => {
    const text = formatDiagLogText();
    try {
      await navigator.clipboard.writeText(text);
      setDiagCopied(true);
      window.setTimeout(() => setDiagCopied(false), 2000);
    } catch {
      logDiag('runtime', 'warn', 'Clipboard write failed while copying diagnostic log');
    }
  };

  const handleEnablePush = async () => {
    if (pushBusy) return;
    setPushBusy('enable');
    setPushFeedback(null);
    const res = await subscribeAndSyncPrayerPush(state.settings.pushWorkerUrl, state.prayerSettings);
    if (res.ok) {
      updateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, pushEnabled: true },
      }));
    }
    setPushFeedback({ ok: res.ok, text: res.message });
    setPushBusy(null);
  };

  const handleSendTestPush = async () => {
    if (pushBusy) return;
    setPushBusy('test');
    setPushFeedback(null);
    const res = await sendTestPrayerPush(state.settings.pushWorkerUrl);
    setPushFeedback({ ok: res.ok, text: res.message });
    setPushBusy(null);
  };

  const handleSyncHealthNow = async () => {
    if (healthSyncing) return;
    const cleanUrl = sanitizeHttpUrl(state.settings.pushWorkerUrl.trim()).replace(/\/+$/, '');
    if (!cleanUrl) {
      logDiag('health-sync', 'error', 'Manual health sync failed: invalid Push Worker URL');
      setHealthSyncStatus({
        tone: 'error',
        text: 'Enter a valid Push Worker URL (https://…) first.',
      });
      return;
    }

    logDiag('health-sync', 'info', 'Manual health sync started', cleanUrl);
    setHealthSyncing(true);
    setHealthSyncStatus(null);

    try {
      const res = await fetchWorkerHealthData(cleanUrl);
      if (!res || !res.ok) {
        const latestErr = getDiagLog().find((e) => e.scope === 'health-sync' && e.level === 'error');
        const errorText = latestErr
          ? latestErr.detail
            ? `${latestErr.message}: ${latestErr.detail}`
            : latestErr.message
          : 'Failed to fetch health data from Worker.';
        setHealthSyncStatus({ tone: 'error', text: errorText });
        return;
      }

      const days = Object.values(res.days)
        .filter(
          (d) =>
            d.steps !== undefined ||
            d.weightKg !== undefined ||
            d.bodyFatPct !== undefined ||
            d.activeKcal !== undefined
        )
        .sort((a, b) => a.date.localeCompare(b.date));

      if (days.length === 0) {
        const warnText =
          'Connected, but Worker has no health data yet — tap Play on your iPhone Shortcut first';
        logDiag('health-sync', 'warn', 'Manual health sync: Worker has no health data yet');
        setHealthSyncStatus({
          tone: 'warn',
          text: warnText,
        });
        return;
      }

      let previewState = state;
      let maxUpdatedAt = 0;
      let latestSummary = '';

      for (const d of days) {
        if (d.updatedAt > maxUpdatedAt) {
          maxUpdatedAt = d.updatedAt;
        }
        const hasCoreMetrics =
          d.steps !== undefined || d.weightKg !== undefined || d.bodyFatPct !== undefined;
        if (hasCoreMetrics) {
          const applied = applyHealthSyncPayload(previewState, {
            date: d.date,
            steps: d.steps,
            weightKg: d.weightKg,
            bodyFatPct: d.bodyFatPct,
            source: 'apple-health',
          });
          previewState = applied.next;
          latestSummary = applied.summary;
        }
        if (d.activeKcal !== undefined && d.activeKcal > 0) {
          const kcalText = `${Math.round(d.activeKcal).toLocaleString()} active kcal`;
          latestSummary = hasCoreMetrics
            ? `${latestSummary}, ${kcalText}`
            : `Synced (${d.date}): ${kcalText}`;
        }
      }

      if (!latestSummary) {
        const warnText =
          'Connected, but Worker has no health data yet — tap Play on your iPhone Shortcut first';
        logDiag('health-sync', 'warn', 'Manual health sync: Worker has no applicable metrics yet');
        setHealthSyncStatus({
          tone: 'warn',
          text: warnText,
        });
        return;
      }

      const syncedAtIso = new Date(Math.max(Date.now(), maxUpdatedAt + 1)).toISOString();

      updateState((prev) => {
        let cur = prev;
        let appliedSummary = '';
        for (const d of days) {
          const hasCoreMetrics =
            d.steps !== undefined || d.weightKg !== undefined || d.bodyFatPct !== undefined;
          if (hasCoreMetrics) {
            const applied = applyHealthSyncPayload(cur, {
              date: d.date,
              steps: d.steps,
              weightKg: d.weightKg,
              bodyFatPct: d.bodyFatPct,
              source: 'apple-health',
            });
            cur = applied.next;
            appliedSummary = applied.summary;
          }
          if (d.activeKcal !== undefined && d.activeKcal > 0) {
            const kcalText = `${Math.round(d.activeKcal).toLocaleString()} active kcal`;
            appliedSummary = hasCoreMetrics
              ? `${appliedSummary}, ${kcalText}`
              : `Synced (${d.date}): ${kcalText}`;
          }
        }
        if (!appliedSummary) return prev;
        return {
          ...cur,
          healthSync: {
            ...cur.healthSync,
            appleHealthEnabled: true,
            lastSyncedAt: syncedAtIso,
            lastSyncSummary: appliedSummary,
          },
        };
      });

      logDiag('health-sync', 'info', 'Manual health sync applied', latestSummary);
      setHealthSyncStatus({ tone: 'success', text: latestSummary });
    } finally {
      setHealthSyncing(false);
    }
  };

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

  const formatVaultDate = (ts: number): string => {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return 'unknown date';
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const handleVaultPassphraseChange = (next: string) => {
    setVaultPassphrase(next);
    if (vaultRemember) {
      const updatedMeta: VaultLocalMeta = {
        ...vaultMeta,
        rememberPassphrase: true,
        savedPassphrase: next,
      };
      setVaultMeta(updatedMeta);
      saveVaultMeta(updatedMeta);
    }
  };

  const handleVaultRememberToggle = () => {
    triggerHaptic('light');
    const nextRemember = !vaultRemember;
    setVaultRemember(nextRemember);
    const updatedMeta: VaultLocalMeta = {
      ...vaultMeta,
      rememberPassphrase: nextRemember,
      savedPassphrase: nextRemember ? vaultPassphrase : undefined,
    };
    setVaultMeta(updatedMeta);
    saveVaultMeta(updatedMeta);
  };

  const handleCloudBackupNow = async () => {
    if (vaultBusy) return;
    triggerHaptic('light');
    setPendingRestore(null);
    setVaultBusy('backup');
    setVaultStatus(null);
    try {
      const res = await pushEncryptedBackup(state.settings.pushWorkerUrl, vaultPassphrase, state);
      const nextMeta: VaultLocalMeta = {
        ...vaultMeta,
        lastBackupAt: res.updatedAt,
        lastBackupBytes: res.bytes,
        rememberPassphrase: vaultRemember,
        savedPassphrase: vaultRemember ? vaultPassphrase : undefined,
      };
      setVaultMeta(nextMeta);
      saveVaultMeta(nextMeta);
      setVaultStatus({
        tone: 'success',
        text: `Backed up • ${formatVaultBytes(res.bytes)} encrypted • Just now`,
      });
      logDiag('cloud-vault', 'info', 'Encrypted cloud backup uploaded', formatVaultBytes(res.bytes));
      triggerHaptic('success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud backup failed.';
      setVaultStatus({ tone: 'error', text: msg });
      logDiag('cloud-vault', 'error', 'Encrypted cloud backup failed', msg);
    } finally {
      setVaultBusy(null);
    }
  };

  const handleCloudPullPreview = async () => {
    if (vaultBusy) return;
    triggerHaptic('light');
    setPendingRestore(null);
    setVaultBusy('restore');
    setVaultStatus(null);
    try {
      const pulled = await pullEncryptedBackup(state.settings.pushWorkerUrl, vaultPassphrase);
      setPendingRestore(pulled);
      logDiag(
        'cloud-vault',
        'info',
        'Encrypted cloud backup decrypted for restore confirmation',
        formatVaultBytes(pulled.bytes)
      );
      triggerHaptic('medium');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud restore failed.';
      setVaultStatus({ tone: 'error', text: msg });
      logDiag('cloud-vault', 'error', 'Encrypted cloud restore failed', msg);
    } finally {
      setVaultBusy(null);
    }
  };

  const handleConfirmCloudRestore = () => {
    if (!pendingRestore) return;
    const currentWorkerUrl = state.settings.pushWorkerUrl.trim();
    const res = importJsonState(JSON.stringify(pendingRestore.state));
    if (!res.ok) {
      setVaultStatus({ tone: 'error', text: res.error || 'Failed to apply restored backup.' });
      setPendingRestore(null);
      return;
    }
    if (currentWorkerUrl && !pendingRestore.state.settings?.pushWorkerUrl?.trim()) {
      updateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, pushWorkerUrl: currentWorkerUrl },
      }));
    }
    const restoredDate = formatVaultDate(pendingRestore.updatedAt);
    const restoredSize = formatVaultBytes(pendingRestore.bytes);
    setPendingRestore(null);
    setVaultStatus({
      tone: 'success',
      text: `Restored • ${restoredSize} encrypted • Backup from ${restoredDate}`,
    });
    logDiag('cloud-vault', 'info', 'Encrypted cloud backup restored', restoredDate);
    triggerHaptic('success');
  };

  const handleCopyWidgetScript = async () => {
    if (widgetCopyBusy) return;
    setWidgetCopyBusy(true);
    setWidgetCopyError('');
    try {
      const res = await fetch('./widgets/phoenix-widget.js', { cache: 'no-cache' });
      if (!res.ok) {
        throw new Error(`Failed to load widget script (HTTP ${res.status})`);
      }
      const scriptText = await res.text();
      await navigator.clipboard.writeText(scriptText);
      triggerHaptic('success');
      setWidgetCopied(true);
      window.setTimeout(() => setWidgetCopied(false), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not copy widget script to clipboard.';
      setWidgetCopyError(msg);
      logDiag('runtime', 'warn', 'Widget script copy failed', msg);
    } finally {
      setWidgetCopyBusy(false);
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
          <GlassButton
            variant="glass"
            size="lg"
            tint="#f4f1ea"
            icon={<X size={18} aria-hidden="true" />}
            aria-label="Close settings"
            onClick={onClose}
            style={{ width: 42, height: 42, minWidth: 42, minHeight: 42 }}
          />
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
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    name="gemini_api_key"
                    autoComplete="off"
                    spellCheck={false}
                    className="input mono"
                    style={{ flex: 1, minWidth: 0 }}
                    placeholder="AIza…"
                    value={state.settings.geminiApiKey}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, geminiApiKey: e.target.value.trim() },
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-label={showApiKey ? 'Hide Gemini API key' : 'Show Gemini API key'}
                    title={showApiKey ? 'Hide key' : 'Show key'}
                    style={{
                      width: 44,
                      height: 44,
                      minWidth: 44,
                      minHeight: 44,
                      padding: 0,
                      flexShrink: 0,
                    }}
                    onClick={() => {
                      triggerHaptic('light');
                      setShowApiKey((prev) => !prev);
                    }}
                  >
                    {showApiKey ? (
                      <EyeOff size={17} aria-hidden="true" />
                    ) : (
                      <Eye size={17} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!state.settings.geminiApiKey.trim()}
                    aria-label={copiedApiKey ? 'API key copied' : 'Copy Gemini API key'}
                    title={copiedApiKey ? 'Copied!' : 'Copy key'}
                    style={{
                      width: 44,
                      height: 44,
                      minWidth: 44,
                      minHeight: 44,
                      padding: 0,
                      flexShrink: 0,
                      color: copiedApiKey ? '#34d399' : undefined,
                    }}
                    onClick={async () => {
                      const key = state.settings.geminiApiKey.trim();
                      if (!key) return;
                      try {
                        await navigator.clipboard.writeText(key);
                        triggerHaptic('success');
                        setCopiedApiKey(true);
                        window.setTimeout(() => setCopiedApiKey(false), 1800);
                      } catch {
                        // Clipboard fallback
                      }
                    }}
                  >
                    {copiedApiKey ? (
                      <Check size={17} aria-hidden="true" />
                    ) : (
                      <Copy size={16} aria-hidden="true" />
                    )}
                  </button>
                </div>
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
                <option value="gemini-helium">Gemini Helium (Latest · Fast · ~20/day Free)</option>
                <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Smart · Auto-Fallback)</option>
                <option value="gemini-3.8-flash">Gemini 3.8 Flash (Balanced)</option>
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (Fastest · 500/day Free)</option>
                <option value="gemini-4-carbon">Gemini 4 Carbon (Deep Reasoning)</option>
              </select>
            </label>
          </div>

          <div className="panel-section">
            <div className="row-between">
              <div className="settings-key-title">
                <Terminal size={16} className="settings-key-icon" aria-hidden="true" />
                <span>AI Code Sandbox (phoenix-vm)</span>
              </div>
              {state.settings.vpsToken?.trim() && (
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '3px 8px',
                    borderRadius: 6,
                    background: 'rgba(56, 189, 248, 0.14)',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    color: '#38bdf8',
                  }}
                >
                  Configured
                </span>
              )}
            </div>
            <p className="modal-help-copy">
              Lets Phoenix AI run real Python 3.12, Java 21 (CSE102), Node 22, and Bash inside isolated Docker containers on your Azure VPS.
            </p>
            <label className="field-group">
              <span className="field-label">VPS Sandbox URL</span>
              <input
                type="url"
                inputMode="url"
                name="vps_sandbox_url"
                autoComplete="off"
                spellCheck={false}
                className="input mono"
                placeholder={DEFAULT_VPS_SANDBOX_URL}
                value={state.settings.vpsUrl || ''}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, vpsUrl: e.target.value.trim() },
                  }))
                }
              />
            </label>
            <form onSubmit={(e) => e.preventDefault()} autoComplete="off">
              <label className="field-group">
                <span className="field-label">VPS Token</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type={showVpsToken ? 'text' : 'password'}
                    name="vps_sandbox_token"
                    autoComplete="new-password"
                    spellCheck={false}
                    className="input mono"
                    style={{ flex: 1, minWidth: 0 }}
                    placeholder="Paste token from install.sh"
                    value={state.settings.vpsToken || ''}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        settings: { ...prev.settings, vpsToken: e.target.value.trim() },
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-label={showVpsToken ? 'Hide VPS token' : 'Show VPS token'}
                    title={showVpsToken ? 'Hide token' : 'Show token'}
                    style={{
                      width: 44,
                      height: 44,
                      minWidth: 44,
                      minHeight: 44,
                      padding: 0,
                      flexShrink: 0,
                    }}
                    onClick={() => {
                      triggerHaptic('light');
                      setShowVpsToken((prev) => !prev);
                    }}
                  >
                    {showVpsToken ? (
                      <EyeOff size={17} aria-hidden="true" />
                    ) : (
                      <Eye size={17} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!state.settings.vpsToken?.trim()}
                    aria-label={copiedVpsToken ? 'VPS token copied' : 'Copy VPS token'}
                    title={copiedVpsToken ? 'Copied!' : 'Copy token'}
                    style={{
                      width: 44,
                      height: 44,
                      minWidth: 44,
                      minHeight: 44,
                      padding: 0,
                      flexShrink: 0,
                      color: copiedVpsToken ? '#34d399' : undefined,
                    }}
                    onClick={async () => {
                      const tok = (state.settings.vpsToken || '').trim();
                      if (!tok) return;
                      try {
                        await navigator.clipboard.writeText(tok);
                        triggerHaptic('success');
                        setCopiedVpsToken(true);
                        window.setTimeout(() => setCopiedVpsToken(false), 1800);
                      } catch {
                        // Clipboard fallback
                      }
                    }}
                  >
                    {copiedVpsToken ? (
                      <Check size={17} aria-hidden="true" />
                    ) : (
                      <Copy size={16} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </label>
            </form>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <GlassButton
                variant="glass"
                size="lg"
                tint="#38bdf8"
                style={{ height: 44, minHeight: 44, flex: '1 1 160px', fontWeight: 600 }}
                disabled={vpsTesting}
                onClick={async () => {
                  triggerHaptic('light');
                  setVpsTesting(true);
                  setVpsStatus(null);
                  const [sbx, moodle] = await Promise.all([
                    checkVpsSandboxHealth(state.settings.vpsUrl),
                    getVpsMoodleStatus(state.settings.vpsUrl),
                  ]);
                  setVpsTesting(false);
                  if (sbx.ok) {
                    triggerHaptic('success');
                    const langs = sbx.languages?.length ? sbx.languages.join(', ') : 'ready';
                    const moodleSummary = moodle.ok
                      ? ` · Slides: ${moodle.filesIndexed ?? 0} files (${moodle.totalChunks ?? 0} chunks)${moodle.syncing ? ' · syncing…' : ''}`
                      : '';
                    setVpsStatus({ ok: true, text: `Online · ${langs}${moodleSummary}` });
                  } else {
                    setVpsStatus({ ok: false, text: sbx.error || 'Unable to reach VPS Sandbox.' });
                  }
                }}
              >
                <Terminal size={15} aria-hidden="true" />
                <span>{vpsTesting ? 'Checking…' : 'Test VPS'}</span>
              </GlassButton>
              <GlassButton
                variant="glass"
                size="lg"
                tint="#a78bfa"
                style={{ height: 44, minHeight: 44, flex: '1 1 160px', fontWeight: 600 }}
                disabled={vpsTesting || !state.settings.vpsToken?.trim()}
                onClick={async () => {
                  triggerHaptic('light');
                  setVpsTesting(true);
                  setVpsStatus(null);
                  const res = await triggerVpsMoodleSync({
                    vpsUrl: state.settings.vpsUrl,
                    vpsToken: state.settings.vpsToken || '',
                  });
                  setVpsTesting(false);
                  if (res.ok) {
                    triggerHaptic('success');
                    setVpsStatus({
                      ok: true,
                      text: `Moodle sync started · ${res.filesIndexed ?? 0} files indexed so far`,
                    });
                  } else {
                    setVpsStatus({ ok: false, text: res.error || 'Failed to start Moodle sync.' });
                  }
                }}
              >
                <RefreshCw size={15} aria-hidden="true" />
                <span>Sync Slides Now</span>
              </GlassButton>
            </div>
            {vpsStatus && (
              <div
                className="list-item-meta"
                role="status"
                aria-live="polite"
                style={{ color: vpsStatus.ok ? '#4ade80' : '#fca5a5' }}
              >
                {vpsStatus.text}
              </div>
            )}
          </div>

          <div className="panel-section">
            <div className="row-between">
              <div className="settings-key-title">
                <Bell size={16} className="settings-key-icon" aria-hidden="true" />
                <span>Prayer Push Notifications (iPhone)</span>
              </div>
              {state.settings.pushEnabled && state.settings.pushWorkerUrl.trim() && (
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '3px 8px',
                    borderRadius: 6,
                    background: 'rgba(34, 197, 94, 0.14)',
                    border: '1px solid rgba(74, 222, 128, 0.35)',
                    color: '#4ade80',
                  }}
                >
                  Active
                </span>
              )}
            </div>
            <p className="modal-help-copy">
              Sends 10-minute heads-up and exact Adhan lock-screen alerts via your Cloudflare Push Worker (14-day auto-sync).
            </p>

            {pushSupportStatus === 'needs-homescreen' && (
              <div
                role="status"
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#0b0e16',
                  border: '1px solid rgba(251, 191, 36, 0.38)',
                  color: '#fde68a',
                  fontSize: 12.5,
                  lineHeight: 1.45,
                }}
              >
                Open Project Phoenix from your iPhone Home Screen (Safari Share → Add to Home Screen) to enable Push alerts.
              </div>
            )}

            <label className="field-group">
              <span className="field-label">Push Worker URL</span>
              <input
                type="url"
                inputMode="url"
                name="push_worker_url"
                autoComplete="off"
                spellCheck={false}
                className="input mono"
                placeholder="https://phoenix-push.your-name.workers.dev"
                value={state.settings.pushWorkerUrl}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    settings: { ...prev.settings, pushWorkerUrl: e.target.value.trim() },
                  }))
                }
              />
            </label>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <GlassButton
                variant="glass"
                size="lg"
                tint="#fbbf24"
                style={{ height: 44, minHeight: 44, flex: '1 1 190px', fontWeight: 600 }}
                disabled={pushBusy !== null}
                onClick={() => void handleEnablePush()}
              >
                <Bell size={15} aria-hidden="true" />
                <span>{pushBusy === 'enable' ? 'Syncing…' : 'Enable Push Notifications'}</span>
              </GlassButton>
              <GlassButton
                variant="glass"
                size="lg"
                tint="#f4f1ea"
                style={{ height: 44, minHeight: 44, flex: '1 1 170px', fontWeight: 600 }}
                disabled={pushBusy !== null}
                onClick={() => void handleSendTestPush()}
              >
                <Send size={15} aria-hidden="true" />
                <span>{pushBusy === 'test' ? 'Sending…' : 'Send Test Notification'}</span>
              </GlassButton>
            </div>

            {pushFeedback ? (
              <div
                className="list-item-meta"
                role="status"
                aria-live="polite"
                style={{ color: pushFeedback.ok ? '#4ade80' : '#fca5a5' }}
              >
                {pushFeedback.text}
              </div>
            ) : pushSupportStatus === 'unsupported' ? (
              <div className="list-item-meta" role="status" aria-live="polite" style={{ color: '#fde68a' }}>
                Web Push notifications are not supported in this browser.
              </div>
            ) : state.settings.pushEnabled && state.settings.pushWorkerUrl.trim() ? (
              <div className="list-item-meta" role="status" aria-live="polite" style={{ color: '#4ade80' }}>
                Synced · 14 days of prayer alerts active
              </div>
            ) : null}

            <div
              style={{
                marginTop: 4,
                paddingTop: 10,
                borderTop: '1px solid var(--line-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <GlassButton
                variant="glass"
                size="lg"
                tint="#f4f1ea"
                style={{ height: 44, minHeight: 44, width: '100%', fontWeight: 600 }}
                disabled={healthSyncing}
                onClick={() => void handleSyncHealthNow()}
              >
                <RefreshCw size={15} aria-hidden="true" />
                <span>{healthSyncing ? 'Syncing Health…' : 'Sync Health Now'}</span>
              </GlassButton>

              {healthSyncStatus ? (
                <div
                  ref={healthStatusRef}
                  className="list-item-meta"
                  role="status"
                  aria-live="polite"
                  style={{
                    color:
                      healthSyncStatus.tone === 'success'
                        ? '#4ade80'
                        : healthSyncStatus.tone === 'warn'
                          ? '#fde68a'
                          : '#fca5a5',
                  }}
                >
                  {healthSyncStatus.text}
                </div>
              ) : state.healthSync.lastSyncSummary ? (
                <div className="list-item-meta" style={{ color: 'var(--ink-secondary)' }}>
                  Last health sync: {state.healthSync.lastSyncSummary}
                </div>
              ) : null}
            </div>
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
                <GlassButton
                  variant="glass"
                  size="lg"
                  tint={state.settings.show3DLabels ? '#fbbf24' : '#f4f1ea'}
                  aria-pressed={state.settings.show3DLabels}
                  style={{ width: '100%', height: 44, minHeight: 44, fontWeight: 600 }}
                  onClick={() => {
                    triggerHaptic('light');
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, show3DLabels: !prev.settings.show3DLabels },
                    }));
                  }}
                >
                  {state.settings.show3DLabels ? 'Visible' : 'Hidden'}
                </GlassButton>
              </div>
            </div>

            <div className="field-group" style={{ marginTop: 4 }}>
              <div className="row-between">
                <span className="field-label">Step Goal Quick Adjust</span>
                <span className="mono" style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  {(state.settings.stepGoal || 10000).toLocaleString()} steps
                </span>
              </div>
              <div style={{ padding: '2px 4px' }}>
                <GlassSlider
                  min={2000}
                  max={25000}
                  step={500}
                  value={Math.min(25000, Math.max(2000, state.settings.stepGoal || 10000))}
                  aria-label="Daily step goal slider"
                  onValueChange={(val) => {
                    setStepGoalDraft(null);
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, stepGoal: val },
                    }));
                  }}
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="field-group">
                <span className="field-label">Sound &amp; Bell</span>
                <GlassButton
                  variant="glass"
                  size="lg"
                  tint={state.settings.soundEnabled ? '#fbbf24' : '#f4f1ea'}
                  aria-pressed={state.settings.soundEnabled}
                  style={{ width: '100%', height: 44, minHeight: 44, fontWeight: 600 }}
                  onClick={() => {
                    triggerHaptic('light');
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, soundEnabled: !prev.settings.soundEnabled },
                    }));
                  }}
                >
                  {state.settings.soundEnabled ? 'Enabled' : 'Muted'}
                </GlassButton>
              </div>

              <div className="field-group">
                <span className="field-label">Turntable Orbit</span>
                <GlassButton
                  variant="glass"
                  size="lg"
                  tint={state.settings.autoOrbit ? '#fbbf24' : '#f4f1ea'}
                  aria-pressed={state.settings.autoOrbit}
                  style={{ width: '100%', height: 44, minHeight: 44, fontWeight: 600 }}
                  onClick={() => {
                    triggerHaptic('light');
                    updateState((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, autoOrbit: !prev.settings.autoOrbit },
                    }));
                  }}
                >
                  {state.settings.autoOrbit ? 'Orbiting' : 'Manual'}
                </GlassButton>
              </div>
            </div>
          </div>

          <div
            className="panel-section"
            style={{
              background: '#000000',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 16,
              padding: 14,
            }}
          >
            <div className="row-between">
              <div className="settings-key-title">
                <ShieldCheck size={16} className="settings-key-icon" aria-hidden="true" />
                <span>Encrypted Cloud Vault</span>
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: 'rgba(34, 197, 94, 0.12)',
                  border: '1px solid rgba(74, 222, 128, 0.32)',
                  color: '#4ade80',
                }}
              >
                AES-256-GCM
              </span>
            </div>
            <p className="modal-help-copy">
              Zero-knowledge backup encrypted on this device before upload to your Cloudflare Worker. Your passphrase never leaves your browser.
            </p>

            {!state.settings.pushWorkerUrl.trim() && (
              <div
                role="status"
                style={{
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#0b0e16',
                  border: '1px solid rgba(251, 191, 36, 0.35)',
                  color: '#fde68a',
                  fontSize: 12,
                  lineHeight: 1.45,
                }}
              >
                Set your Cloudflare Push Worker URL above to enable Encrypted Cloud Vault backups.
              </div>
            )}

            <form onSubmit={(e) => e.preventDefault()} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="field-group" style={{ marginBottom: 0 }}>
                <span className="field-label">Vault Passphrase (min 6 chars)</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type={vaultShowPass ? 'text' : 'password'}
                    name="vault_passphrase"
                    autoComplete="off"
                    spellCheck={false}
                    className="input mono"
                    style={{
                      flex: 1,
                      minHeight: 44,
                      background: '#0b0e16',
                    }}
                    placeholder="Enter secret passphrase…"
                    value={vaultPassphrase}
                    onChange={(e) => handleVaultPassphraseChange(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-label={vaultShowPass ? 'Hide passphrase' : 'Show passphrase'}
                    aria-pressed={vaultShowPass}
                    style={{
                      minWidth: 44,
                      minHeight: 44,
                      padding: 0,
                      background: '#0b0e16',
                      borderColor: 'var(--line-subtle)',
                      flexShrink: 0,
                    }}
                    onClick={() => {
                      triggerHaptic('light');
                      setVaultShowPass((v) => !v);
                    }}
                  >
                    {vaultShowPass ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                </div>
              </label>

              <div
                style={{
                  minHeight: 44,
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '8px 12px',
                  borderRadius: 12,
                  background: '#0b0e16',
                  border: '1px solid var(--line-subtle)',
                  color: 'var(--ink-primary)',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <Lock size={14} style={{ color: 'var(--ink-secondary)', flexShrink: 0 }} aria-hidden="true" />
                  <span>Remember passphrase on this device</span>
                </span>
                <GlassSwitch
                  checked={vaultRemember}
                  onCheckedChange={() => handleVaultRememberToggle()}
                  aria-label="Remember passphrase on this device"
                />
              </div>
            </form>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <GlassButton
                variant="glass"
                size="lg"
                tint="#fbbf24"
                style={{ height: 44, minHeight: 44, flex: '1 1 160px', fontWeight: 600 }}
                disabled={vaultBusy !== null}
                onClick={() => void handleCloudBackupNow()}
              >
                <Cloud size={15} aria-hidden="true" />
                <span>{vaultBusy === 'backup' ? 'Encrypting…' : 'Back Up Now'}</span>
              </GlassButton>
              <GlassButton
                variant="glass"
                size="lg"
                tint="#f4f1ea"
                style={{ height: 44, minHeight: 44, flex: '1 1 160px', fontWeight: 600 }}
                disabled={vaultBusy !== null}
                onClick={() => void handleCloudPullPreview()}
              >
                <Download size={15} aria-hidden="true" />
                <span>{vaultBusy === 'restore' ? 'Decrypting…' : 'Restore from Cloud'}</span>
              </GlassButton>
            </div>

            {pendingRestore && (
              <div
                role="alert"
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: '#0b0e16',
                  border: '1px solid rgba(251, 191, 36, 0.45)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 13, lineHeight: 1.45, color: '#fde68a', fontWeight: 600 }}>
                  Found backup from {formatVaultDate(pendingRestore.updatedAt)} ({formatVaultBytes(pendingRestore.bytes)} encrypted). Replace local data?
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ minHeight: 44, flex: 1 }}
                    onClick={handleConfirmCloudRestore}
                  >
                    <Check size={15} aria-hidden="true" />
                    <span>Confirm</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{
                      minHeight: 44,
                      flex: 1,
                      background: '#000000',
                      borderColor: 'var(--line-subtle)',
                    }}
                    onClick={() => {
                      triggerHaptic('light');
                      setPendingRestore(null);
                    }}
                  >
                    <span>Cancel</span>
                  </button>
                </div>
              </div>
            )}

            {vaultStatus ? (
              <div
                className="list-item-meta"
                role="status"
                aria-live="polite"
                style={{
                  color:
                    vaultStatus.tone === 'success'
                      ? '#4ade80'
                      : vaultStatus.tone === 'warn'
                        ? '#fde68a'
                        : '#fca5a5',
                }}
              >
                {vaultStatus.text}
              </div>
            ) : vaultMeta.lastBackupAt ? (
              <div className="list-item-meta" style={{ color: 'var(--ink-secondary)' }}>
                Last cloud backup •{' '}
                {vaultMeta.lastBackupBytes !== undefined
                  ? `${formatVaultBytes(vaultMeta.lastBackupBytes)} encrypted • `
                  : ''}
                {formatVaultDate(vaultMeta.lastBackupAt)}
              </div>
            ) : null}
          </div>

          <div
            className="panel-section"
            style={{
              background: '#000000',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 16,
              padding: 14,
            }}
          >
            <div className="row-between">
              <div className="settings-key-title">
                <Smartphone size={16} className="settings-key-icon" aria-hidden="true" />
                <span>iPhone Home &amp; Lock Screen Widgets</span>
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(251, 191, 36, 0.35)',
                  color: '#fbbf24',
                }}
              >
                OLED · $0/mo
              </span>
            </div>
            <p className="modal-help-copy">
              Live Erbil prayer countdown, next UKH class, nearest Moodle deadline, and weather right on your iPhone Home &amp; Lock Screen.
            </p>
            <ol
              style={{
                margin: 0,
                paddingLeft: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: 12.5,
                lineHeight: 1.45,
                color: 'var(--ink-secondary)',
              }}
            >
              <li>
                Install the free <strong style={{ color: 'var(--ink-primary)' }}>Scriptable</strong> app from the App Store.
              </li>
              <li>
                Tap <strong style={{ color: 'var(--ink-primary)' }}>Copy Widget Script</strong> below &amp; paste into a new script named{' '}
                <code style={{ color: '#fbbf24' }}>Phoenix</code>.
              </li>
              <li>
                Long-press your iPhone Home or Lock Screen → Add <strong style={{ color: 'var(--ink-primary)' }}>Scriptable</strong> widget → choose{' '}
                <code style={{ color: '#fbbf24' }}>Phoenix</code>.
              </li>
            </ol>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 44, width: '100%' }}
                disabled={widgetCopyBusy}
                onClick={() => void handleCopyWidgetScript()}
              >
                {widgetCopied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                <span>
                  {widgetCopyBusy
                    ? 'Loading Script…'
                    : widgetCopied
                      ? 'Copied! Paste in Scriptable'
                      : 'Copy Widget Script'}
                </span>
              </button>

              <a
                className="btn btn-secondary"
                href="https://phoenix-push.muhannedausama-us.workers.dev/widget/summary"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  minHeight: 44,
                  width: '100%',
                  background: '#0b0e16',
                  borderColor: 'var(--line-subtle)',
                  textDecoration: 'none',
                }}
              >
                <ExternalLink size={14} aria-hidden="true" />
                <span>Preview Live Widget Data</span>
              </a>
            </div>

            {widgetCopyError && (
              <div className="list-item-meta" role="status" aria-live="polite" style={{ color: '#fca5a5' }}>
                {widgetCopyError}
              </div>
            )}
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

          <div className="panel-section">
            <button
              type="button"
              aria-expanded={diagOpen}
              onClick={() => setDiagOpen((v) => !v)}
              style={{
                minHeight: 44,
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 12,
                background: '#0b0e16',
                border: '1px solid var(--line-subtle)',
                color: 'var(--ink-primary)',
                cursor: 'pointer',
              }}
            >
              <div className="settings-key-title" style={{ gap: 8 }}>
                <Activity size={15} className="settings-key-icon" aria-hidden="true" />
                <span>Error &amp; Sync Log</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '3px 8px',
                    borderRadius: 6,
                    background: diagErrorCount === 0 ? 'rgba(34, 197, 94, 0.14)' : 'rgba(251, 113, 133, 0.16)',
                    border:
                      diagErrorCount === 0
                        ? '1px solid rgba(74, 222, 128, 0.35)'
                        : '1px solid rgba(251, 113, 133, 0.42)',
                    color: diagErrorCount === 0 ? '#4ade80' : '#fda4af',
                  }}
                >
                  {diagErrorCount === 0
                    ? '0 errors'
                    : diagErrorCount === 1
                      ? '1 error'
                      : `${diagErrorCount} errors`}
                </span>
                {diagOpen ? (
                  <ChevronUp size={16} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} aria-hidden="true" />
                )}
              </div>
            </button>

            {diagOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{
                      minHeight: 44,
                      flex: 1,
                      background: '#0b0e16',
                      borderColor: 'var(--line-subtle)',
                    }}
                    onClick={() => void handleCopyDiagLog()}
                  >
                    {diagCopied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                    <span>{diagCopied ? 'Copied!' : 'Copy Log'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{
                      minHeight: 44,
                      minWidth: 96,
                      background: '#0b0e16',
                      borderColor: 'var(--line-subtle)',
                    }}
                    disabled={diagEntries.length === 0}
                    onClick={() => clearDiagLog()}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                </div>

                <div
                  style={{
                    maxHeight: 240,
                    overflowY: 'auto',
                    background: '#0b0e16',
                    border: '1px solid var(--line-subtle)',
                    borderRadius: 12,
                    padding: 10,
                    fontFamily:
                      'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)',
                    fontSize: '11.5px',
                    lineHeight: 1.45,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {diagEntries.length === 0 ? (
                    <div style={{ color: 'var(--ink-secondary)', padding: '6px 2px' }}>
                      No diagnostic entries yet — sync events and runtime errors appear here live.
                    </div>
                  ) : (
                    diagEntries.map((entry) => {
                      const pill =
                        entry.level === 'error'
                          ? {
                              label: 'ERR',
                              bg: 'rgba(251, 113, 133, 0.16)',
                              border: 'rgba(251, 113, 133, 0.4)',
                              color: '#fda4af',
                            }
                          : entry.level === 'warn'
                            ? {
                                label: 'WARN',
                                bg: 'rgba(251, 191, 36, 0.14)',
                                border: 'rgba(251, 191, 36, 0.38)',
                                color: '#fde68a',
                              }
                            : {
                                label: 'INFO',
                                bg: 'rgba(34, 197, 94, 0.14)',
                                border: 'rgba(74, 222, 128, 0.35)',
                                color: '#4ade80',
                              };
                      return (
                        <div
                          key={entry.id}
                          style={{
                            paddingBottom: 6,
                            borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                            wordBreak: 'break-word',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                            <span style={{ color: 'var(--ink-secondary)' }}>{formatEntryTime(entry.ts)}</span>
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '1px 5px',
                                borderRadius: 4,
                                background: pill.bg,
                                border: `1px solid ${pill.border}`,
                                color: pill.color,
                              }}
                            >
                              {pill.label}
                            </span>
                            <span style={{ color: '#93c5fd', fontWeight: 600 }}>[{entry.scope}]</span>
                            <span style={{ color: 'var(--ink-primary)' }}>{entry.message}</span>
                          </div>
                          {entry.detail && (
                            <div
                              style={{
                                marginTop: 3,
                                paddingLeft: 8,
                                color: 'var(--ink-secondary)',
                                whiteSpace: 'pre-wrap',
                              }}
                            >
                              {entry.detail}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
