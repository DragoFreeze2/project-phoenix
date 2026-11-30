import React, { useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  ChevronRight,
  Copy,
  Download,
  RefreshCw,
  Upload,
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
  onBack: () => void;
}

export const ConnectedAppsView: React.FC<ConnectedAppsViewProps> = ({
  state,
  todayKey,
  onApplySyncedState,
  onOpenPhoenixAI,
  onBack,
}) => {
  const [copiedKey, setCopiedKey] = useState<'shortcut' | 'mcp' | null>(null);
  const [showAppleSetup, setShowAppleSetup] = useState(true);
  const [endpointDraft, setEndpointDraft] = useState(state.healthSync.syncEndpointUrl ?? '');
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');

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

  const toggleAppleHealth = () => {
    onApplySyncedState((prev) => ({
      ...prev,
      healthSync: {
        ...prev.healthSync,
        appleHealthEnabled: !prev.healthSync.appleHealthEnabled,
      },
    }));
    setShowAppleSetup(true);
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
      setSyncStatus('Could not parse JSON or CSV (expected date,weightKg,bodyFatPct,steps,walkMin).');
    }
  };

  const handleCopyMcp = () => {
    const payload = buildGymMcpPayload(state, todayKey);
    void copyText(payload, 'mcp');
  };

  const handleAskPhoenix = () => {
    if (!onOpenPhoenixAI) return;
    onOpenPhoenixAI(
      'Analyze my latest Gym workouts, progressive overload trends, today nutrition, and synced Eufy/Casio body stats & steps. Give me 3 concrete metric (kg) adjustments for my next session.'
    );
  };

  return (
    <div className="cal-screen">
      {/* Caliber Connected Apps Top Bar (IMG_3234) */}
      <header className="cal-topbar">
        <button type="button" className="cal-circle-btn" aria-label="Back to Menu" onClick={onBack}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <h2 className="cal-topbar-title">Connected Apps</h2>
        <span style={{ width: 38 }} aria-hidden="true" />
      </header>

      <div className="cal-scroll-body">
        <div className="cal-section-eyebrow">Connections</div>

        {/* Apple Health (Eufy Scale + Casio GBD-H2000 Chain) */}
        <div className="cal-connect-block">
          <div className="cal-card">
            <div className="cal-row-between">
              <button
                type="button"
                className="cal-plain-btn"
                onClick={() => setShowAppleSetup((v) => !v)}
              >
                <strong style={{ fontSize: 16, color: 'var(--cal-ink)' }}>Apple Health</strong>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={state.healthSync.appleHealthEnabled}
                aria-label="Toggle Apple Health sync"
                className={`cal-switch ${state.healthSync.appleHealthEnabled ? 'on' : ''}`}
                onClick={toggleAppleHealth}
              >
                <span className="cal-switch-thumb" />
              </button>
            </div>

            {state.healthSync.lastSyncSummary && (
              <div className="cal-sync-ok-pill">
                <Check size={14} aria-hidden="true" />
                <span>{state.healthSync.lastSyncSummary}</span>
              </div>
            )}

            {showAppleSetup && (
              <div className="cal-stack" style={{ gap: 10, paddingTop: 6 }}>
                <ol className="cal-steps-list">
                  <li>
                    <strong>Turn on Apple Health in both apps:</strong> open <em>EufyLife</em> (Me → Settings → Third-party Services → Apple Health) and <em>Casio Watches</em> (Settings → Apple Health), and allow writing Weight, Body Fat %, and Steps.
                  </li>
                  <li>
                    <strong>Copy your Sync URL below</strong> — it already points to your live Phoenix app.
                  </li>
                  <li>
                    <strong>Build a 1-minute iPhone Shortcut:</strong> open Apple&apos;s <em>Shortcuts</em> app → tap <strong>+</strong> → add:
                    <br />
                    • <code>Find Health Samples</code> → Type: <em>Weight</em> (kg), Sort: Start Date (Latest), Limit: 1
                    <br />
                    • <code>Find Health Samples</code> → Type: <em>Body Fat Percentage</em>, Sort: Start Date (Latest), Limit: 1
                    <br />
                    • <code>Find Health Samples</code> → Type: <em>Steps</em> (Start Date is Today) → <code>Calculate Statistics</code> (Sum)
                    <br />
                    • <code>Open URLs</code> → paste your Sync URL and replace the 3 placeholders with those 3 results.
                  </li>
                  <li>
                    <strong>Make it automatic (optional):</strong> in <em>Shortcuts → Automation → +</em>, pick <em>Time of Day</em> (e.g. 9:00 PM) → Run Immediately → select your Phoenix shortcut.
                  </li>
                </ol>

                <div className="cal-code-box">{shortcutUrl}</div>
                <div className="cal-seg-row">
                  <button
                    type="button"
                    className="cal-blue-btn"
                    style={{ flex: 1 }}
                    onClick={() => void copyText(shortcutUrl, 'shortcut')}
                  >
                    {copiedKey === 'shortcut' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                    <span>{copiedKey === 'shortcut' ? 'Copied' : 'Copy Shortcut URL'}</span>
                  </button>
                  <button
                    type="button"
                    className="cal-soft-btn"
                    onClick={() => setShowImport((v) => !v)}
                  >
                    <Upload size={15} aria-hidden="true" />
                    <span>Import</span>
                  </button>
                </div>

                {showImport && (
                  <form className="cal-stack" style={{ gap: 8 }} onSubmit={handleImportSubmit}>
                    <textarea
                      className="cal-textarea"
                      rows={3}
                      placeholder="2026-11-30,76.2,24.5,8450,30"
                      value={importText}
                      onChange={(e) => setImportText(e.target.value)}
                    />
                    <button type="submit" className="cal-blue-btn">
                      <Download size={15} aria-hidden="true" />
                      <span>Import CSV / JSON</span>
                    </button>
                  </form>
                )}

                <form className="cal-stack" style={{ gap: 8 }} onSubmit={handleSaveEndpoint}>
                  <input
                    type="url"
                    className="cal-input"
                    placeholder="Optional HTTPS sync endpoint URL…"
                    value={endpointDraft}
                    onChange={(e) => setEndpointDraft(e.target.value)}
                  />
                  <div className="cal-seg-row">
                    <button type="submit" className="cal-soft-btn" style={{ flex: 1 }}>
                      Save Endpoint
                    </button>
                    <button
                      type="button"
                      className="cal-soft-btn"
                      disabled={syncing}
                      onClick={() => void handlePullEndpoint()}
                    >
                      <RefreshCw size={14} aria-hidden="true" />
                      <span>{syncing ? 'Syncing…' : 'Sync Now'}</span>
                    </button>
                  </div>
                </form>

                {syncStatus && <div className="cal-card-sub" style={{ color: 'var(--cal-blue)' }}>{syncStatus}</div>}
              </div>
            )}
          </div>
          <p className="cal-connect-caption">
            Apple restricts Safari from reading HealthKit directly, so Apple Shortcuts acts as the private on-device bridge from EufyLife &amp; Casio GBD-H2000 into Phoenix.
          </p>
        </div>

        {/* Strava (IMG_3234) */}
        <div className="cal-connect-block">
          <div className="cal-card">
            <div className="cal-row-between">
              <strong style={{ fontSize: 16, color: 'var(--cal-ink)' }}>Strava</strong>
              <button
                type="button"
                role="switch"
                aria-checked={state.healthSync.stravaConnected}
                aria-label="Toggle Strava connection"
                className={`cal-switch ${state.healthSync.stravaConnected ? 'on' : ''}`}
                onClick={toggleStrava}
              >
                <span className="cal-switch-thumb" />
              </button>
            </div>
          </div>
          <p className="cal-connect-caption">
            Sync Casio GBD-H2000 outdoor walks and conditioning through Strava and Apple Health.
          </p>
        </div>

        {/* Phoenix MCP Server (IMG_3234 green item!) */}
        <div className="cal-connect-block">
          <div className="cal-card">
            <div className="cal-row-between" style={{ marginBottom: 10 }}>
              <strong style={{ fontSize: 16, color: 'var(--cal-ink)' }}>Phoenix MCP Server</strong>
              <ChevronRight size={18} style={{ color: '#9aa6bf' }} aria-hidden="true" />
            </div>
            <div className="cal-seg-row">
              <button type="button" className="cal-soft-btn" style={{ flex: 1 }} onClick={handleCopyMcp}>
                {copiedKey === 'mcp' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                <span>{copiedKey === 'mcp' ? 'Copied JSON' : 'Copy MCP Context'}</span>
              </button>
              {onOpenPhoenixAI && (
                <button type="button" className="cal-blue-btn" style={{ flex: 1 }} onClick={handleAskPhoenix}>
                  <Bot size={15} aria-hidden="true" />
                  <span>Ask AI</span>
                </button>
              )}
            </div>
          </div>
          <p className="cal-connect-caption">
            Connect your favorite AI assistant to your workout, nutrition, and synced body data.
          </p>
        </div>
      </div>
    </div>
  );
};
