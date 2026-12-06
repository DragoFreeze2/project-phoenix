import React, { useEffect, useRef, useState } from 'react';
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
import { getDiagLog, logDiag } from '../../services/errorLogger';
import {
  applyHealthSyncPayload,
  buildGymMcpPayload,
  buildIosShortcutTemplateUrl,
  pullFromSyncEndpoint,
  type HealthSyncPayload,
} from '../../services/healthSync';
import { fetchWorkerHealthData } from '../../services/pushNotifications';
import type { PhoenixState } from '../../types/phoenix';
import { sanitizeHttpUrl } from '../../utils/safety';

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
  const [syncStatus, setSyncStatus] = useState<{
    tone: 'info' | 'success' | 'warn' | 'error';
    text: string;
  } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const syncStatusRef = useRef<HTMLDivElement>(null);

  const shortcutUrl = buildIosShortcutTemplateUrl();
  const configuredWorkerUrl = sanitizeHttpUrl(state.settings.pushWorkerUrl.trim()).replace(/\/+$/, '');

  useEffect(() => {
    if (!syncStatus) return;
    syncStatusRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [syncStatus]);

  const copyText = async (text: string, key: 'shortcut' | 'mcp') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setSyncStatus({ tone: 'error', text: 'Copy failed — select and copy manually.' });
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
    setSyncStatus({ tone: 'info', text: 'Sync endpoint saved.' });
  };

  const handlePullEndpoint = async () => {
    if (syncing) return;
    const customUrl = endpointDraft.trim() || state.healthSync.syncEndpointUrl?.trim() || '';
    const cleanCustomUrl = customUrl ? sanitizeHttpUrl(customUrl).replace(/\/+$/, '') : '';
    const useWorker =
      Boolean(configuredWorkerUrl) && (!cleanCustomUrl || cleanCustomUrl === configuredWorkerUrl);

    if (!useWorker && !customUrl) {
      logDiag('health-sync', 'warn', 'Gym health sync skipped: no Push Worker or sync endpoint configured');
      setSyncStatus({
        tone: 'error',
        text: 'Configure Push Worker URL in City Settings or add a sync endpoint URL above.',
      });
      return;
    }

    setSyncing(true);
    setSyncStatus(null);
    try {
      if (useWorker) {
        logDiag('health-sync', 'info', 'Gym Connected Apps health sync started', configuredWorkerUrl);
        const res = await fetchWorkerHealthData(configuredWorkerUrl);
        if (!res || !res.ok) {
          const latestErr = getDiagLog().find((e) => e.scope === 'health-sync' && e.level === 'error');
          const errorText = latestErr
            ? latestErr.detail
              ? `${latestErr.message}: ${latestErr.detail}`
              : latestErr.message
            : 'Failed to fetch health data from Worker.';
          setSyncStatus({ tone: 'error', text: errorText });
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
          logDiag('health-sync', 'warn', 'Gym health sync: Worker has no health data yet');
          setSyncStatus({ tone: 'warn', text: warnText });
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
          logDiag('health-sync', 'warn', 'Gym health sync: Worker has no applicable metrics yet');
          setSyncStatus({ tone: 'warn', text: warnText });
          return;
        }

        const syncedAtIso = new Date(Math.max(Date.now(), maxUpdatedAt + 1)).toISOString();

        onApplySyncedState((prev) => {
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

        logDiag('health-sync', 'info', 'Gym health sync applied', latestSummary);
        setSyncStatus({ tone: 'success', text: latestSummary });
        return;
      }

      logDiag('health-sync', 'info', 'Gym custom endpoint sync started', customUrl);
      const payloads = await pullFromSyncEndpoint(customUrl);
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
      logDiag('health-sync', 'info', 'Gym custom endpoint sync applied', lastSummary);
      setSyncStatus({ tone: 'success', text: lastSummary });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Endpoint pull failed.';
      logDiag('health-sync', 'error', 'Gym health sync failed', msg);
      setSyncStatus({ tone: 'error', text: msg });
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
        setSyncStatus({ tone: 'warn', text: 'No valid rows found.' });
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
      const importMsg = `Imported ${count} Apple Health ${count === 1 ? 'record' : 'records'}.`;
      logDiag('health-sync', 'info', 'Gym manual import applied', importMsg);
      setSyncStatus({ tone: 'success', text: importMsg });
    } catch {
      setSyncStatus({
        tone: 'error',
        text: 'Could not parse JSON or CSV (expected date,weightKg,bodyFatPct,steps,walkMin).',
      });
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
                    placeholder={
                      configuredWorkerUrl
                        ? 'Using City Settings Push Worker (or override URL)…'
                        : 'Optional HTTPS sync endpoint URL…'
                    }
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

                {syncStatus && (
                  <div
                    ref={syncStatusRef}
                    className="cal-card-sub"
                    role="status"
                    aria-live="polite"
                    style={{
                      color:
                        syncStatus.tone === 'success'
                          ? '#4ade80'
                          : syncStatus.tone === 'warn'
                            ? '#fde68a'
                            : syncStatus.tone === 'error'
                              ? '#fca5a5'
                              : 'var(--cal-blue)',
                    }}
                  >
                    {syncStatus.text}
                  </div>
                )}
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
