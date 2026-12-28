import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button as GlassButton, SegmentedControl as GlassSegmented } from 'glisse';
import {
  AlertTriangle,
  Download,
  Film,
  Link2,
  Loader2,
  Music,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Share2,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CINEMA_CATEGORIES,
  MAX_IN_MEMORY_SHARE_BYTES,
  canShareMediaFile,
  detectMediaPlatform,
  fetchCinemaDownloadFile,
  formatMediaBytes,
  getCinemaHealth,
  ingestCinemaUrl,
  listCinemaItems,
  prepareCinemaDownload,
  syncCinemaTelegram,
  triggerDirectDownload,
  type CinemaDownloadFormat,
  type CinemaHealthResult,
  type CinemaPreparedDownload,
} from '../../services/cinemaApi';
import { triggerHaptic } from '../../services/haptics';
import { usePhoenix } from '../../store/phoenixContext';
import type { CinemaMediaItem, MediaPlatform } from '../../types/phoenix';
import { extractFirstUrl, sanitizeHttpUrl } from '../../utils/safety';
import { CinemaVideoCard } from '../cinema/CinemaVideoCard';
import { ShortcutGuideModal } from '../cinema/ShortcutGuideModal';
import '../cinema/cinema.css';

export interface CinemaPanelProps {
  onClose: () => void;
  onOpenSettings?: () => void;
  onOpenPhoenixAI?: (prompt?: string) => void;
}

type PlatformFilter = 'all' | 'instagram' | 'youtube' | 'tiktok';

const PAGE_SIZE = 30;

const PLATFORM_ITEMS: Array<{ value: PlatformFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'instagram', label: 'IG' },
  { value: 'youtube', label: 'YT' },
  { value: 'tiktok', label: 'TT' },
];

const PLATFORM_BADGE_TEXT: Record<MediaPlatform, string> = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  other: 'Link',
};

export const CinemaPanel: React.FC<CinemaPanelProps> = ({
  onClose,
  onOpenSettings,
  onOpenPhoenixAI,
}) => {
  const { state } = usePhoenix();
  const vpsUrl = state.settings.vpsUrl;
  const vpsToken = state.settings.vpsToken;
  const cleanToken = vpsToken.trim();
  const hasToken = cleanToken.length > 0;

  const [health, setHealth] = useState<CinemaHealthResult | null>(null);
  const [items, setItems] = useState<CinemaMediaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(() => hasToken);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  // Quick Save / Ingest & Direct Download
  const [ingestUrl, setIngestUrl] = useState('');
  const [ingestNote, setIngestNote] = useState('');
  const [ingesting, setIngesting] = useState(false);
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [ingestWarning, setIngestWarning] = useState<string | null>(null);
  const [quickDlBusy, setQuickDlBusy] = useState<CinemaDownloadFormat | null>(null);
  const [quickDlPhase, setQuickDlPhase] = useState<'preparing' | 'fetching' | null>(null);
  const [quickDlReady, setQuickDlReady] = useState<{
    info: CinemaPreparedDownload;
    file: File | null;
    canShare: boolean;
  } | null>(null);

  // Sync & Modal
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [showShortcutGuide, setShowShortcutGuide] = useState(false);

  const requestSeqRef = useRef(0);
  const syncTimerRef = useRef<number | null>(null);
  const quickDlAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      quickDlAbortRef.current?.abort();
    };
  }, []);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Clear transient sync message
  useEffect(() => {
    if (!syncMessage) return;
    const timer = window.setTimeout(() => setSyncMessage(null), 5000);
    return () => window.clearTimeout(timer);
  }, [syncMessage]);

  const refreshHealth = useCallback(async () => {
    const res = await getCinemaHealth(vpsUrl);
    setHealth(res);
    if (res.ok && res.categories) {
      setCategoryCounts(res.categories);
    }
  }, [vpsUrl]);

  const fetchItems = useCallback(
    async (opts?: { offset?: number; append?: boolean; queryOverride?: string }) => {
      if (!hasToken) {
        setItems([]);
        setTotal(0);
        setListError(null);
        return;
      }
      const seq = ++requestSeqRef.current;
      const append = Boolean(opts?.append);
      const offset = opts?.offset ?? 0;
      const q = opts?.queryOverride !== undefined ? opts.queryOverride : debouncedQuery;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setListError(null);
      }

      const res = await listCinemaItems(vpsUrl, cleanToken, {
        q: q || undefined,
        platform: platformFilter === 'all' ? undefined : platformFilter,
        category: categoryFilter === 'All' ? undefined : categoryFilter,
        limit: PAGE_SIZE,
        offset,
      });

      if (seq !== requestSeqRef.current) return;

      if (append) {
        setLoadingMore(false);
      } else {
        setLoading(false);
      }

      if (!res.ok) {
        setListError(res.error ?? 'Could not load Cinema items.');
        return;
      }

      setTotal(res.total);
      if (res.categories) {
        setCategoryCounts(res.categories);
      }
      if (append) {
        setItems((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          const merged = [...prev];
          for (const next of res.items) {
            if (!seen.has(next.id)) merged.push(next);
          }
          return merged;
        });
      } else {
        setItems(res.items);
      }
    },
    [hasToken, vpsUrl, cleanToken, debouncedQuery, platformFilter, categoryFilter]
  );

  useEffect(() => {
    let cancelled = false;
    void getCinemaHealth(vpsUrl).then((res) => {
      if (cancelled) return;
      setHealth(res);
      if (res.ok && res.categories) {
        setCategoryCounts(res.categories);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [vpsUrl]);

  useEffect(() => {
    if (!hasToken) return;
    const seq = ++requestSeqRef.current;
    void listCinemaItems(vpsUrl, cleanToken, {
      q: debouncedQuery || undefined,
      platform: platformFilter === 'all' ? undefined : platformFilter,
      category: categoryFilter === 'All' ? undefined : categoryFilter,
      limit: PAGE_SIZE,
      offset: 0,
    }).then((res) => {
      if (seq !== requestSeqRef.current) return;
      setLoading(false);
      if (!res.ok) {
        setListError(res.error ?? 'Could not load Cinema items.');
        return;
      }
      setListError(null);
      setTotal(res.total);
      if (res.categories) {
        setCategoryCounts(res.categories);
      }
      setItems(res.items);
    });
  }, [hasToken, vpsUrl, cleanToken, debouncedQuery, platformFilter, categoryFilter]);

  const handleSyncTelegram = async () => {
    if (!hasToken || syncing) return;
    setSyncing(true);
    setSyncMessage(null);
    triggerHaptic('light');

    const res = await syncCinemaTelegram(vpsUrl, cleanToken);
    if (!res.ok) {
      setSyncing(false);
      setListError(res.error ?? 'Telegram sync failed.');
      return;
    }

    triggerHaptic('success');
    setSyncMessage(
      res.started === false
        ? 'Telegram sync is already running on your VPS.'
        : 'Telegram Saved Messages sync started. Refreshing vault…'
    );

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void refreshHealth();
      void fetchItems({ offset: 0, append: false }).finally(() => setSyncing(false));
    }, 1800);
  };

  const handleIngestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasToken || ingesting) return;

    setIngestError(null);
    setIngestWarning(null);

    const raw = ingestUrl.trim();
    const extracted = extractFirstUrl(raw) || sanitizeHttpUrl(raw);
    if (!extracted) {
      setIngestError('Please paste a valid Instagram, YouTube, TikTok, or http(s) URL.');
      return;
    }

    setIngesting(true);
    triggerHaptic('medium');

    const res = await ingestCinemaUrl(vpsUrl, cleanToken, {
      url: extracted,
      note: ingestNote.trim() || undefined,
      source: 'manual',
      analyze: true,
    });

    setIngesting(false);

    if (!res.ok || !res.item) {
      setIngestError(res.error ?? 'Failed to save and analyze video.');
      return;
    }

    const savedItem = res.item;
    triggerHaptic('success');
    setIngestUrl('');
    setIngestNote('');

    if (res.analysisError) {
      setIngestWarning(`Saved to vault, but AI analysis failed: ${res.analysisError}`);
    }

    setItems((prev) => [savedItem, ...prev.filter((entry) => entry.id !== savedItem.id)]);
    if (res.created !== false) {
      setTotal((prev) => prev + 1);
    }
    void refreshHealth();
  };

  const handleQuickDownload = async (format: CinemaDownloadFormat) => {
    if (!hasToken || ingesting || quickDlBusy) return;
    setIngestError(null);
    setIngestWarning(null);

    const raw = ingestUrl.trim();
    const extracted = extractFirstUrl(raw) || sanitizeHttpUrl(raw);
    if (!extracted) {
      setIngestError('Paste a valid Instagram, YouTube, TikTok, or http(s) URL first.');
      return;
    }

    quickDlAbortRef.current?.abort();
    const controller = new AbortController();
    quickDlAbortRef.current = controller;

    triggerHaptic('light');
    setQuickDlBusy(format);
    setQuickDlPhase('preparing');
    setQuickDlReady(null);

    const res = await prepareCinemaDownload(
      vpsUrl,
      cleanToken,
      { url: extracted, format },
      controller.signal
    );

    if (controller.signal.aborted) return;

    if (!res.ok || !res.download) {
      setQuickDlBusy(null);
      setQuickDlPhase(null);
      setIngestError(res.error ?? `Failed to download ${format.toUpperCase()}.`);
      return;
    }

    const prepared = res.download;
    let file: File | null = null;
    const supportsNativeShare =
      typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    if (supportsNativeShare && prepared.sizeBytes <= MAX_IN_MEMORY_SHARE_BYTES) {
      setQuickDlPhase('fetching');
      file = await fetchCinemaDownloadFile(prepared, controller.signal);
      if (controller.signal.aborted) return;
    }

    const canShare = canShareMediaFile(file);
    triggerHaptic('success');
    setQuickDlBusy(null);
    setQuickDlPhase(null);
    setQuickDlReady({ info: prepared, file, canShare });

    if (!canShare) {
      triggerDirectDownload(prepared.signedUrl, prepared.filename);
    }
  };

  const handleShareQuickDownload = async () => {
    if (!quickDlReady) return;
    triggerHaptic('light');
    if (quickDlReady.canShare && quickDlReady.file) {
      try {
        await navigator.share({
          files: [quickDlReady.file],
          title: quickDlReady.info.filename,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    triggerDirectDownload(quickDlReady.info.signedUrl, quickDlReady.info.filename);
  };

  const handleItemUpdated = useCallback((updated: CinemaMediaItem) => {
    setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
  }, []);

  const handleItemDeleted = useCallback((id: string) => {
    setItems((prev) => prev.filter((entry) => entry.id !== id));
    setTotal((prev) => Math.max(0, prev - 1));
  }, []);

  const handleAskAI = useCallback(
    (item: CinemaMediaItem) => {
      if (!onOpenPhoenixAI) return;
      const label = item.title.trim() || item.url;
      onOpenPhoenixAI(
        `Let's talk about my saved ${item.platform} video "${label}" (ID: ${item.id}). What's the best takeaway or next action from it?`
      );
    },
    [onOpenPhoenixAI]
  );

  const detectedPlatform = useMemo(() => {
    const raw = ingestUrl.trim();
    if (!raw) return null;
    const candidate = extractFirstUrl(raw) || raw;
    const p = detectMediaPlatform(candidate);
    return p === 'other' ? null : p;
  }, [ingestUrl]);

  const totalCount = health?.ok && typeof health.totalItems === 'number' ? health.totalItems : total;
  const isOffline = health !== null && !health.ok;
  const isSyncingNow = syncing || Boolean(health?.ok && health.syncing);

  let statusClass = 'cin-status-pill';
  let statusText = `${totalCount} saved`;
  if (!hasToken) {
    statusClass += ' cin-status-pill--offline';
    statusText = 'Token needed';
  } else if (isOffline) {
    statusClass += ' cin-status-pill--offline';
    statusText = 'VPS offline';
  } else if (isSyncingNow) {
    statusClass += ' cin-status-pill--syncing';
    statusText = 'Syncing…';
  } else {
    statusClass += ' cin-status-pill--ok';
    statusText = `${totalCount} ${totalCount === 1 ? 'video' : 'videos'}`;
  }

  const allCategories = useMemo(() => {
    const set = new Set<string>(['All', ...CINEMA_CATEGORIES]);
    for (const key of Object.keys(categoryCounts)) {
      if (key.trim()) set.add(key.trim());
    }
    return Array.from(set);
  }, [categoryCounts]);

  const hasActiveFilters =
    Boolean(debouncedQuery) || platformFilter !== 'all' || categoryFilter !== 'All';

  return (
    <div className="cin-panel" role="region" aria-label="The Cinema — Media & Reel Vault">
      {/* Fixed OLED Header */}
      <div className="cin-header-wrap">
        <header className="cin-header">
          <div className="cin-header-left">
            <div className="cin-eyebrow-row">
              <span className="cin-eyebrow">BUILDING #7 · MEDIA VAULT</span>
            </div>
            <div className="cin-title-row">
              <h2 className="cin-title">The Cinema</h2>
              <span className={statusClass} title={health?.error ?? statusText}>
                <span className="cin-status-dot" aria-hidden="true" />
                {statusText}
              </span>
            </div>
          </div>

          <div className="cin-header-actions">
            <GlassButton
              variant="glass"
              size="lg"
              tint="#f4f1ea"
              icon={<Smartphone size={17} aria-hidden="true" />}
              aria-label="iOS Shortcut setup guide"
              title="iOS Shortcut Guide"
              onClick={() => {
                triggerHaptic('light');
                setShowShortcutGuide(true);
              }}
              style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
            />

            <GlassButton
              variant="glass"
              size="lg"
              tint="#f4f1ea"
              loading={syncing}
              disabled={!hasToken || syncing}
              icon={<RefreshCw size={17} aria-hidden="true" />}
              aria-label="Sync Telegram Saved Messages"
              title="Sync Telegram"
              onClick={() => void handleSyncTelegram()}
              style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
            />

            <GlassButton
              variant="glass"
              size="lg"
              tint="#f4f1ea"
              icon={<X size={17} aria-hidden="true" />}
              aria-label="Close The Cinema"
              onClick={() => {
                triggerHaptic('light');
                onClose();
              }}
              style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
            />
          </div>
        </header>
      </div>

      {/* Scrollable Body */}
      <div className="cin-scroll">
        {/* Unconfigured VPS Token Banner */}
        {!hasToken && (
          <section className="cin-banner cin-banner--warn" aria-label="VPS setup required">
            <div className="cin-banner-head">
              <span className="cin-banner-icon">
                <AlertTriangle size={18} aria-hidden="true" />
              </span>
              <div style={{ minWidth: 0 }}>
                <h3 className="cin-banner-title">Connect your VPS Token</h3>
                <p className="cin-banner-text">
                  The Cinema stores and analyzes Instagram, YouTube, and TikTok videos privately on
                  your <strong>phoenix-vm</strong> VPS. Enter your VPS Token in Settings to save,
                  search, and watch reels.
                </p>
              </div>
            </div>
            <div className="cin-banner-actions">
              {onOpenSettings && (
                <GlassButton
                  variant="filled"
                  size="lg"
                  tint="#f43f5e"
                  icon={<Settings size={15} aria-hidden="true" />}
                  onClick={() => {
                    triggerHaptic('light');
                    onOpenSettings();
                  }}
                  style={{ minHeight: 44 }}
                >
                  Open Settings
                </GlassButton>
              )}
              <GlassButton
                variant="glass"
                size="lg"
                tint="#f4f1ea"
                icon={<Smartphone size={15} aria-hidden="true" />}
                onClick={() => {
                  triggerHaptic('light');
                  setShowShortcutGuide(true);
                }}
                style={{ minHeight: 44 }}
              >
                iOS Shortcut Guide
              </GlassButton>
            </div>
          </section>
        )}

        {/* Offline VPS Banner */}
        {hasToken && isOffline && (
          <section className="cin-banner cin-banner--danger" aria-label="VPS offline">
            <div className="cin-banner-head">
              <span className="cin-banner-icon">
                <WifiOff size={18} aria-hidden="true" />
              </span>
              <div style={{ minWidth: 0 }}>
                <h3 className="cin-banner-title">VPS is unreachable</h3>
                <p className="cin-banner-text">
                  {health?.error ?? 'Could not reach the Cinema media service on your VPS.'}
                </p>
              </div>
            </div>
            <div className="cin-banner-actions">
              <GlassButton
                variant="glass"
                size="lg"
                tint="#f4f1ea"
                icon={<RefreshCw size={15} aria-hidden="true" />}
                onClick={() => {
                  triggerHaptic('light');
                  void refreshHealth();
                  void fetchItems({ offset: 0, append: false });
                }}
                style={{ minHeight: 44 }}
              >
                Retry
              </GlassButton>
              {onOpenSettings && (
                <GlassButton
                  variant="glass"
                  size="lg"
                  tint="#f4f1ea"
                  icon={<Settings size={15} aria-hidden="true" />}
                  onClick={() => {
                    triggerHaptic('light');
                    onOpenSettings();
                  }}
                  style={{ minHeight: 44 }}
                >
                  Settings
                </GlassButton>
              )}
            </div>
          </section>
        )}

        {syncMessage && <div className="cin-inline-msg cin-inline-msg--ok">{syncMessage}</div>}

        {/* Quick Save / Ingest Bar */}
        <form className="cin-ingest" onSubmit={(e) => void handleIngestSubmit(e)}>
          <div className="cin-ingest-label-row">
            <span className="cin-section-label">Quick Save &amp; Analyze</span>
            {detectedPlatform && (
              <span
                className={`cin-platform-badge cin-platform-badge--inline cin-platform-badge--${detectedPlatform}`}
              >
                {PLATFORM_BADGE_TEXT[detectedPlatform]}
              </span>
            )}
          </div>

          <div className="cin-input-wrap">
            <span className="cin-input-icon" aria-hidden="true">
              <Link2 size={16} />
            </span>
            <input
              type="text"
              inputMode="url"
              className="cin-input cin-input--with-icon"
              value={ingestUrl}
              onChange={(e) => {
                setIngestUrl(e.target.value);
                if (ingestError) setIngestError(null);
              }}
              placeholder="Paste Instagram, YouTube, or TikTok link…"
              aria-label="Video URL to save"
              disabled={!hasToken || ingesting}
            />
          </div>

          <input
            type="text"
            className="cin-input"
            value={ingestNote}
            onChange={(e) => setIngestNote(e.target.value)}
            placeholder="Why are you saving this? (optional)"
            aria-label="Why are you saving this?"
            disabled={!hasToken || ingesting}
          />

          <div className="cin-ingest-footer">
            <span className="cin-ingest-hint">
              Save to vault with Gemini, or download MP4 / MP3 via VPS yt-dlp.
            </span>
            <div className="cin-ingest-btn-row">
              <button
                type="button"
                className="cin-action-btn cin-action-btn--dl"
                disabled={!hasToken || ingesting || quickDlBusy !== null || !ingestUrl.trim()}
                onClick={() => void handleQuickDownload('mp4')}
                title="Download video (MP4) without saving"
              >
                {quickDlBusy === 'mp4' ? (
                  <Loader2 size={14} className="cin-spin" aria-hidden="true" />
                ) : (
                  <Download size={14} aria-hidden="true" />
                )}
                {quickDlBusy === 'mp4'
                  ? quickDlPhase === 'fetching'
                    ? 'Loading…'
                    : 'MP4…'
                  : 'MP4'}
              </button>

              <button
                type="button"
                className="cin-action-btn cin-action-btn--audio"
                disabled={!hasToken || ingesting || quickDlBusy !== null || !ingestUrl.trim()}
                onClick={() => void handleQuickDownload('mp3')}
                title="Download audio (MP3) without saving"
              >
                {quickDlBusy === 'mp3' ? (
                  <Loader2 size={14} className="cin-spin" aria-hidden="true" />
                ) : (
                  <Music size={14} aria-hidden="true" />
                )}
                {quickDlBusy === 'mp3'
                  ? quickDlPhase === 'fetching'
                    ? 'Loading…'
                    : 'MP3…'
                  : 'MP3'}
              </button>

              <GlassButton
                type="submit"
                variant="filled"
                size="lg"
                tint="#f43f5e"
                loading={ingesting}
                disabled={!hasToken || ingesting || quickDlBusy !== null || !ingestUrl.trim()}
                icon={<Sparkles size={15} aria-hidden="true" />}
                style={{ minHeight: 44 }}
              >
                Analyze &amp; Save
              </GlassButton>
            </div>
          </div>

          {ingesting && (
            <div className="cin-progress-row" role="status" aria-live="polite">
              <Loader2 size={16} className="cin-spin" aria-hidden="true" />
              <span>Downloading &amp; analyzing with FFmpeg + Gemini…</span>
            </div>
          )}

          {quickDlBusy && (
            <div className="cin-progress-row" role="status" aria-live="polite">
              <Loader2 size={16} className="cin-spin" aria-hidden="true" />
              <span>
                {quickDlPhase === 'fetching'
                  ? `Fetching ${quickDlBusy.toUpperCase()} for your iPhone…`
                  : `Running yt-dlp + FFmpeg on your VPS (${quickDlBusy.toUpperCase()})…`}
              </span>
            </div>
          )}

          {quickDlReady && (
            <div className="cin-dl-ready" role="status" aria-live="polite">
              <div className="cin-dl-ready-info">
                <span className="cin-dl-ready-badge">{quickDlReady.info.format.toUpperCase()}</span>
                <span className="cin-dl-ready-meta" title={quickDlReady.info.filename}>
                  {quickDlReady.info.filename} · {formatMediaBytes(quickDlReady.info.sizeBytes)}
                </span>
              </div>
              <div className="cin-dl-ready-actions">
                {quickDlReady.canShare && quickDlReady.file ? (
                  <>
                    <button
                      type="button"
                      className="cin-dl-primary-btn"
                      onClick={() => void handleShareQuickDownload()}
                    >
                      <Share2 size={14} aria-hidden="true" />
                      Save / Share
                    </button>
                    <a
                      className="cin-dl-link-btn"
                      href={quickDlReady.info.signedUrl}
                      download={quickDlReady.info.filename}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => triggerHaptic('light')}
                    >
                      <Download size={14} aria-hidden="true" />
                      Direct
                    </a>
                  </>
                ) : (
                  <a
                    className="cin-dl-primary-btn"
                    href={quickDlReady.info.signedUrl}
                    download={quickDlReady.info.filename}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => triggerHaptic('light')}
                  >
                    <Download size={14} aria-hidden="true" />
                    Download {quickDlReady.info.format.toUpperCase()}
                  </a>
                )}
                <button
                  type="button"
                  className="cin-dl-dismiss-btn"
                  aria-label="Dismiss download"
                  onClick={() => setQuickDlReady(null)}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {ingestError && (
            <div className="cin-inline-msg cin-inline-msg--error" role="alert">
              {ingestError}
            </div>
          )}

          {ingestWarning && (
            <div className="cin-inline-msg cin-inline-msg--warn" role="status">
              {ingestWarning}
            </div>
          )}
        </form>

        {/* Search & Filters */}
        {hasToken && (
          <section className="cin-filters" aria-label="Search and filter videos">
            <form
              className="cin-input-wrap"
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = searchInput.trim();
                setDebouncedQuery(trimmed);
                void fetchItems({ offset: 0, append: false, queryOverride: trimmed });
              }}
            >
              <span className="cin-input-icon" aria-hidden="true">
                <Search size={16} />
              </span>
              <input
                type="search"
                className={`cin-input cin-input--with-icon${searchInput ? ' cin-input--with-clear' : ''}`}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search title, transcript, tags, notes…"
                aria-label="Search saved videos"
              />
              {searchInput && (
                <button
                  type="button"
                  className="cin-input-clear"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedQuery('');
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </form>

            <div className="cin-seg-wrap">
              <GlassSegmented
                className="cin-seg"
                size="lg"
                aria-label="Filter by platform"
                value={platformFilter}
                onValueChange={(val) => {
                  const next = val as PlatformFilter;
                  if (next !== platformFilter) {
                    triggerHaptic('light');
                    setPlatformFilter(next);
                  }
                }}
                items={PLATFORM_ITEMS}
              />
            </div>

            <div className="cin-chip-row" role="tablist" aria-label="Filter by category">
              {allCategories.map((cat) => {
                const active = categoryFilter === cat;
                const count = cat === 'All' ? undefined : categoryCounts[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`cin-chip${active ? ' cin-chip--active' : ''}`}
                    onClick={() => {
                      if (!active) {
                        triggerHaptic('light');
                        setCategoryFilter(cat);
                      }
                    }}
                  >
                    <span>{cat}</span>
                    {typeof count === 'number' && count > 0 && (
                      <span className="cin-chip-count">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* List Error */}
        {listError && (
          <div className="cin-inline-msg cin-inline-msg--error" role="alert">
            {listError}
          </div>
        )}

        {/* Video Feed */}
        {hasToken && (
          <section className="cin-feed" aria-label="Saved videos">
            {loading && items.length === 0 ? (
              <div className="cin-empty">
                <span className="cin-empty-icon">
                  <Loader2 size={22} className="cin-spin" aria-hidden="true" />
                </span>
                <p className="cin-empty-title">Loading your vault…</p>
              </div>
            ) : items.length === 0 ? (
              <div className="cin-empty">
                <span className="cin-empty-icon">
                  <Film size={22} aria-hidden="true" />
                </span>
                <h3 className="cin-empty-title">
                  {hasActiveFilters ? 'No matching videos' : 'Your Cinema is empty'}
                </h3>
                <p className="cin-empty-text">
                  {hasActiveFilters
                    ? 'Try clearing your search or switching platform/category filters.'
                    : 'Paste a link above, tap Sync Telegram to pull Saved Messages, or set up the iPhone Share Sheet shortcut.'}
                </p>
                {hasActiveFilters ? (
                  <GlassButton
                    variant="glass"
                    size="lg"
                    tint="#f4f1ea"
                    onClick={() => {
                      triggerHaptic('light');
                      setSearchInput('');
                      setDebouncedQuery('');
                      setPlatformFilter('all');
                      setCategoryFilter('All');
                    }}
                    style={{ minHeight: 44, marginTop: 4 }}
                  >
                    Clear Filters
                  </GlassButton>
                ) : (
                  <GlassButton
                    variant="glass"
                    size="lg"
                    tint="#f4f1ea"
                    icon={<Plus size={15} aria-hidden="true" />}
                    onClick={() => {
                      triggerHaptic('light');
                      setShowShortcutGuide(true);
                    }}
                    style={{ minHeight: 44, marginTop: 4 }}
                  >
                    Set Up iOS Shortcut
                  </GlassButton>
                )}
              </div>
            ) : (
              <>
                {items.map((item) => (
                  <CinemaVideoCard
                    key={item.id}
                    item={item}
                    vpsUrl={vpsUrl}
                    vpsToken={vpsToken}
                    onUpdated={handleItemUpdated}
                    onDeleted={handleItemDeleted}
                    onAskAI={onOpenPhoenixAI ? handleAskAI : undefined}
                  />
                ))}

                {items.length < total && (
                  <div className="cin-load-more">
                    <GlassButton
                      variant="glass"
                      size="lg"
                      tint="#f4f1ea"
                      loading={loadingMore}
                      onClick={() =>
                        void fetchItems({ offset: items.length, append: true })
                      }
                      style={{ minHeight: 44 }}
                    >
                      Load More ({total - items.length} left)
                    </GlassButton>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>

      {/* iOS Share Sheet Shortcut Guide Modal */}
      <ShortcutGuideModal
        open={showShortcutGuide}
        vpsUrl={vpsUrl}
        vpsToken={vpsToken}
        onClose={() => setShowShortcutGuide(false)}
        onOpenSettings={onOpenSettings}
      />
    </div>
  );
};

export default CinemaPanel;
