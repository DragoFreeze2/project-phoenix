import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Check,
  Copy,
  Download,
  Link2,
  RefreshCw,
  Smartphone,
  Upload,
  Watch,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  applyHealthSyncPayload,
  buildGymMcpPayload,
  buildIosShortcutTemplateUrl,
  pullFromSyncEndpoint,
  type HealthSyncPayload,
} from '../../services/healthSync';
import type { PhoenixState } from '../../types/phoenix';

interface ConnectedAppsViewProps {
  state: PhoenixState;
  todayKey: string;
  onApplySyncedState: (updater: (prev: PhoenixState) => PhoenixState) => void;
  onOpenPhoenixAI?: (prompt: string) => void;
}

export const ConnectedAppsView: React.FC<ConnectedAppsViewProps> = ({
  state,
  todayKey,
  onApplySyncedState,
  onOpenPhoenixAI,
}) => {
  const [copiedKey, setCopiedKey] = useState<'shortcut' | 'mcp' | null>(null);
  const [endpointDraft, setEndpointDraft] = useState(state.healthSync.syncEndpointUrl ?? '');
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  const shortcutUrl = buildIosShortcutTemplateUrl();

  const copyText = async (text: string, key: 'shortcut' | 'mcp') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setSyncStatus('Copy failed — select and copy manually.');
    }
  };

  const handleSaveEndpoint = (e: React.FormEvent) => {
    e.preventDefault();
    onApplySyncedState((prev) => ({
      ...prev,
      healthSync: {
        ...prev.healthSync,
        appleHealthEnabled: true,
        syncEndpointUrl: endpointDraft.trim(),
      },
    }));
    setSyncStatus('Sync endpoint saved.');
  };

  const handlePullEndpoint = async () => {
    const url = endpointDraft.trim() || state.healthSync.syncEndpointUrl?.trim();
    if (!url) {
      setSyncStatus('Add your private HTTPS sync endpoint URL first, or run your iOS Shortcut.');
      return;
    }
    setSyncing(true);
    setSyncStatus(null);
    try {
      const payloads = await pullFromSyncEndpoint(url);
      let lastSummary = 'No new records found.';
      onApplySyncedState((prev) => {
        let cur = prev;
        for (const p of payloads) {
          const res = applyHealthSyncPayload(cur, p);
          cur = res.next;
          lastSummary = res.summary;
        }
        return cur;
      });
      setSyncStatus(lastSummary);
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : 'Endpoint pull failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = importText.trim();
    if (!raw) return;

    try {
      const payloads: HealthSyncPayload[] = [];
      if (raw.startsWith('[') || raw.startsWith('{')) {
        const parsed: unknown = JSON.parse(raw);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of list) {
          if (item && typeof item === 'object') {
            payloads.push(item as HealthSyncPayload);
          }
        }
      } else {
        // CSV: date,weightKg,bodyFatPct,steps,walkMin
        const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        for (const line of lines) {
          if (/^date/i.test(line)) continue;
          const [date, w, bf, steps, walkMin] = line.split(',').map((s) => s.trim());
          payloads.push({
            date: date || undefined,
            weightKg: w ? Number(w) : undefined,
            bodyFatPct: bf ? Number(bf) : undefined,
            steps: steps ? Number(steps) : undefined,
            cardioMinutes: walkMin ? Number(walkMin) : undefined,
            cardioActivity: 'Walking',
            source: 'apple-health',
          });
        }
      }

      if (payloads.length === 0) {
        setSyncStatus('No valid rows found.');
        return;
      }

      let count = 0;
      onApplySyncedState((prev) => {
        let cur = prev;
        for (const p of payloads) {
          cur = applyHealthSyncPayload(cur, p).next;
          count += 1;
        }
        return cur;
      });
      setImportText('');
      setShowImport(false);
      setSyncStatus(`Imported ${count} Apple Health ${count === 1 ? 'record' : 'records'}.`);
    } catch {
      setSyncStatus('Could not parse JSON or CSV. Expected JSON or CSV (date,weightKg,bodyFatPct,steps,walkMin).');
    }
  };

  const toggleStrava = () => {
    onApplySyncedState((prev) => ({
      ...prev,
      healthSync: {
        ...prev.healthSync,
        stravaConnected: !prev.healthSync.stravaConnected,
      },
    }));
  };

  const handleCopyMcp = () => {
    const payload = buildGymMcpPayload(state, todayKey);
    void copyText(payload, 'mcp');
  };

  const handleAskPhoenix = () => {
    if (!onOpenPhoenixAI) return;
    const prompt =
      'Analyze my latest Gym workouts, progressive overload trends, today nutrition, and synced Eufy/Casio body stats & steps. Give me 3 concrete adjustments for my next session (metric kg).';
    onOpenPhoenixAI(prompt);
  };

  return (
    <div className="panel-stack">
      {/* Apple Health -> Eufy Scale + Casio GBD-H2000 Chain */}
      <div className="panel-section">
        <div className="row-between">
          <div className="row" style={{ gap: 10 }}>
            <div className="connect-icon-box">
              <Smartphone size={18} aria-hidden="true" />
            </div>
            <div>
              <strong style={{ fontSize: 'var(--text-base)' }}>Apple Health Chain</strong>
              <div className="meta-row">Eufy Scale + Casio GBD-H2000 → iOS</div>
            </div>
          </div>
          <span className={`tag ${state.healthSync.lastSyncedAt ? 'ok' : ''}`}>
            {state.healthSync.lastSyncedAt ? 'Synced' : 'Ready'}
          </span>
        </div>

        <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
          Safari cannot read Apple Health directly, so we chain your hardware cleanly:
          <strong style={{ color: 'var(--ink-primary)' }}> EufyLife</strong> (Weight kg, Body Fat %) and{' '}
          <strong style={{ color: 'var(--ink-primary)' }}>Casio Watches</strong> (Steps, Walking) write into{' '}
          <strong style={{ color: 'var(--ink-primary)' }}>Apple Health</strong>, and a 1-time iOS Shortcut
          pushes today&apos;s readings straight into Project Phoenix automatically.
        </p>

        {state.healthSync.lastSyncSummary && (
          <div className="surface-block" style={{ padding: '10px 12px' }}>
            <div className="meta-row" style={{ color: 'var(--semantic-ok-text)', fontWeight: 600 }}>
              <Check size={14} aria-hidden="true" />
              <span>{state.healthSync.lastSyncSummary}</span>
            </div>
          </div>
        )}

        {/* Step-by-step iOS Shortcut chain */}
        <div className="hairline-list">
          <div className="hairline-row">
            <div>
              <strong style={{ fontSize: 'var(--text-sm)' }}>1. Link hardware to Apple Health</strong>
              <div className="meta-row">Enable Apple Health sync in both EufyLife and Casio Watches (GBD-H2000).</div>
            </div>
            <Watch size={16} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} aria-hidden="true" />
          </div>
          <div className="hairline-row">
            <div>
              <strong style={{ fontSize: 'var(--text-sm)' }}>2. Create iOS Shortcut Automation</strong>
              <div className="meta-row">
                Find Health Samples (Weight in kg, Body Fat %, Steps, Walking Workouts) → Open URL below daily (e.g. when you open Project Phoenix or every evening).
              </div>
            </div>
            <Link2 size={16} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} aria-hidden="true" />
          </div>
        </div>

        <div className="field-group">
          <span className="field-label">iOS Shortcut Auto-Sync URL Template</span>
          <div className="mono" style={{
            fontSize: '11.5px',
            padding: '10px 12px',
            borderRadius: 'var(--rad-control)',
            background: 'var(--bg-canvas)',
            border: '1px solid var(--line-subtle)',
            wordBreak: 'break-all',
            color: 'var(--ink-secondary)',
          }}>
            {shortcutUrl}
          </div>
          <div className="row" style={{ gap: 8, marginTop: 6 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ flex: 1 }}
              onClick={() => void copyText(shortcutUrl, 'shortcut')}
            >
              {copiedKey === 'shortcut' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copiedKey === 'shortcut' ? 'Copied URL' : 'Copy Shortcut URL'}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowImport((v) => !v)}
            >
              <Upload size={14} aria-hidden="true" />
              <span>Import CSV/JSON</span>
            </button>
          </div>
        </div>

        {/* Optional Backfill Import */}
        {showImport && (
          <form className="panel-stack" style={{ gap: 8 }} onSubmit={handleImportSubmit}>
            <label className="field-group">
              <span className="field-label">Paste Apple Health JSON or CSV (date,weightKg,bodyFatPct,steps,walkMin)</span>
              <textarea
                className="textarea mono"
                rows={4}
                placeholder={'2026-11-29,76.2,24.5,8450,30'}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
              />
            </label>
            <button type="submit" className="btn btn-primary btn-sm">
              <Download size={14} aria-hidden="true" />
              <span>Import Health Data</span>
            </button>
          </form>
        )}

        {/* Optional Private Endpoint Pull */}
        <form className="panel-stack" style={{ gap: 8 }} onSubmit={handleSaveEndpoint}>
          <label className="field-group">
            <span className="field-label">Optional Silent Sync Endpoint (Cloudflare Worker / Supabase JSON)</span>
            <input
              type="url"
              className="input"
              placeholder="https://your-worker.workers.dev/health/latest"
              value={endpointDraft}
              onChange={(e) => setEndpointDraft(e.target.value)}
            />
          </label>
          <div className="row" style={{ gap: 8 }}>
            <button type="submit" className="btn btn-secondary btn-sm">
              Save Endpoint
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={syncing}
              onClick={() => void handlePullEndpoint()}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>{syncing ? 'Syncing…' : 'Sync Now'}</span>
            </button>
          </div>
        </form>

        {syncStatus && (
          <div className="meta-row" style={{ color: 'var(--ink-primary)' }}>
            {syncStatus}
          </div>
        )}
      </div>

      {/* Strava */}
      <div className="panel-section">
        <div className="row-between">
          <div className="row" style={{ gap: 10 }}>
            <div className="connect-icon-box">
              <Activity size={18} aria-hidden="true" />
            </div>
            <div>
              <strong style={{ fontSize: 'var(--text-base)' }}>Strava</strong>
              <div className="meta-row">Cardio &amp; walking activities</div>
            </div>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${state.healthSync.stravaConnected ? 'btn-primary' : 'btn-secondary'}`}
            onClick={toggleStrava}
          >
            {state.healthSync.stravaConnected ? 'Connected' : 'Connect'}
          </button>
        </div>
        <div className="meta-row">
          Link Casio GBD-H2000 → Strava → Apple Health so outdoor walks and conditioning show up automatically in your Home feed and Cardio charts.
        </div>
      </div>

      {/* Phoenix MCP Server / AI Bridge */}
      <div className="panel-section">
        <div className="row-between">
          <div className="row" style={{ gap: 10 }}>
            <div className="connect-icon-box">
              <Bot size={18} aria-hidden="true" />
            </div>
            <div>
              <strong style={{ fontSize: 'var(--text-base)' }}>Phoenix MCP / AI Bridge</strong>
              <div className="meta-row">Share workouts, nutrition &amp; biometrics with AI</div>
            </div>
          </div>
          <span className="tag ok">Active</span>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={handleCopyMcp}>
            {copiedKey === 'mcp' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            <span>{copiedKey === 'mcp' ? 'Copied JSON' : 'Copy MCP Context'}</span>
          </button>
          {onOpenPhoenixAI && (
            <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={handleAskPhoenix}>
              <Bot size={14} aria-hidden="true" />
              <span>Ask Phoenix AI</span>
            </button>
          )}
        </div>
      </div>

      {/* Offline Status */}
      <div className="panel-section">
        <div className="row-between">
          <div className="row" style={{ gap: 10 }}>
            <div className="connect-icon-box">
              {isOnline ? <Wifi size={18} aria-hidden="true" /> : <WifiOff size={18} aria-hidden="true" />}
            </div>
            <div>
              <strong style={{ fontSize: 'var(--text-base)' }}>Offline-Ready Storage</strong>
              <div className="meta-row">
                {isOnline
                  ? 'Online — all workouts, plans & photos save locally first'
                  : 'Offline — full gym logging continues locally without internet'}
              </div>
            </div>
          </div>
          <span className="tag ok">Local-First</span>
        </div>
      </div>
    </div>
  );
};
