import React, { useEffect, useRef, useState } from 'react';
import { Button as GlassButton } from 'glisse';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  Loader2,
  Pencil,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CINEMA_CATEGORIES,
  deleteCinemaItem,
  extractYouTubeEmbedUrl,
  fetchCinemaMediaBlobUrl,
  reanalyzeCinemaItem,
  updateCinemaItem,
} from '../../services/cinemaApi';
import { triggerHaptic } from '../../services/haptics';
import type { CinemaMediaItem, MediaPlatform } from '../../types/phoenix';
import { sanitizeHttpUrl } from '../../utils/safety';
import './cinema.css';

export interface CinemaVideoCardProps {
  item: CinemaMediaItem;
  vpsUrl: string;
  vpsToken: string;
  compact?: boolean;
  onUpdated?: (item: CinemaMediaItem) => void;
  onDeleted?: (id: string) => void;
  onAskAI?: (item: CinemaMediaItem) => void;
}

const PLATFORM_LABELS: Record<MediaPlatform, string> = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  other: 'Video',
};

function formatDuration(sec: number | null): string | null {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return null;
  const total = Math.round(sec);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const rem = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function formatShortDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatCreator(creator: string): string {
  const trimmed = creator.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('@') ? trimmed : `@${trimmed}`;
}

function getFallbackTitle(item: CinemaMediaItem): string {
  if (item.title.trim()) return item.title.trim();
  if (item.caption.trim()) {
    const firstLine = item.caption.trim().split('\n')[0];
    return firstLine.length > 90 ? `${firstLine.slice(0, 89).trimEnd()}…` : firstLine;
  }
  if (item.creator.trim()) return `${PLATFORM_LABELS[item.platform]} by ${formatCreator(item.creator)}`;
  return `${PLATFORM_LABELS[item.platform]} Clip`;
}

export const CinemaVideoCard: React.FC<CinemaVideoCardProps> = ({
  item,
  vpsUrl,
  vpsToken,
  compact = false,
  onUpdated,
  onDeleted,
  onAskAI,
}) => {
  const cardRef = useRef<HTMLElement | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);

  const [isVisible, setIsVisible] = useState(
    () => compact || typeof IntersectionObserver === 'undefined'
  );
  const [thumbEntry, setThumbEntry] = useState<{ key: string; url: string } | null>(null);
  const [playState, setPlayState] = useState<{
    itemId: string;
    mode: 'idle' | 'video' | 'youtube';
    url: string | null;
    loading: boolean;
  }>({ itemId: item.id, mode: 'idle', url: null, loading: false });

  const [showTranscript, setShowTranscript] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftNote, setDraftNote] = useState(item.userNote);
  const [draftCategory, setDraftCategory] = useState(item.category || 'Other');
  const [saving, setSaving] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  const cleanToken = vpsToken.trim();
  const thumbKey = `${item.id}|${vpsUrl}|${cleanToken}|${item.hasThumb ? 1 : 0}`;
  const thumbUrl =
    isVisible && item.hasThumb && cleanToken && thumbEntry?.key === thumbKey
      ? thumbEntry.url
      : null;
  const playMode = playState.itemId === item.id ? playState.mode : 'idle';
  const videoUrl = playState.itemId === item.id ? playState.url : null;
  const videoLoading = playState.itemId === item.id ? playState.loading : false;
  const safeExternalUrl = sanitizeHttpUrl(item.url);
  const youtubeEmbedUrl = extractYouTubeEmbedUrl(item.url);
  const displayTitle = getFallbackTitle(item);
  const durationLabel = formatDuration(item.durationSec);
  const creatorLabel = formatCreator(item.creator);
  const savedLabel = formatShortDate(item.savedAt || item.indexedAt);
  const summaryText = item.summary.trim() || item.caption.trim();
  const transcriptText = item.transcript.trim();
  const userNoteText = item.userNote.trim();
  const saveReasonText = item.saveReason.trim();

  // Reset 2-tap delete confirmation after 4 seconds
  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDelete(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  // Lazy-observe card visibility before fetching authenticated thumbnail
  useEffect(() => {
    if (isVisible) return;
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '220px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible]);

  // Fetch authenticated thumbnail blob and revoke Object URL on cleanup
  useEffect(() => {
    if (!isVisible || !item.hasThumb || !cleanToken) return;
    let cancelled = false;
    let createdUrl: string | null = null;
    const controller = new AbortController();

    void fetchCinemaMediaBlobUrl(vpsUrl, cleanToken, item.id, 'thumb', controller.signal).then(
      (url) => {
        if (cancelled) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setThumbEntry(url ? { key: thumbKey, url } : null);
      }
    );

    return () => {
      cancelled = true;
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [isVisible, item.hasThumb, item.id, vpsUrl, cleanToken, thumbKey]);

  // Revoke active video Object URL and abort pending video fetch on cleanup
  const activeBlobUrl = playState.url;
  useEffect(() => {
    return () => {
      videoAbortRef.current?.abort();
      if (activeBlobUrl) {
        URL.revokeObjectURL(activeBlobUrl);
      }
    };
  }, [activeBlobUrl]);

  // Abort any in-flight video fetch when item ID changes
  useEffect(() => {
    return () => {
      videoAbortRef.current?.abort();
    };
  }, [item.id]);

  const openOriginal = () => {
    if (!safeExternalUrl) return;
    triggerHaptic('light');
    window.open(safeExternalUrl, '_blank', 'noopener,noreferrer');
  };

  const handlePlay = async () => {
    setCardError(null);
    triggerHaptic('light');

    if (item.hasVideo && cleanToken) {
      if (videoUrl) {
        setPlayState({ itemId: item.id, mode: 'video', url: videoUrl, loading: false });
        return;
      }
      videoAbortRef.current?.abort();
      const controller = new AbortController();
      videoAbortRef.current = controller;
      setPlayState({ itemId: item.id, mode: 'idle', url: null, loading: true });

      const url = await fetchCinemaMediaBlobUrl(
        vpsUrl,
        cleanToken,
        item.id,
        'video',
        controller.signal
      );

      if (controller.signal.aborted) {
        if (url) URL.revokeObjectURL(url);
        return;
      }

      if (url) {
        setPlayState({ itemId: item.id, mode: 'video', url, loading: false });
        return;
      }

      if (youtubeEmbedUrl) {
        setPlayState({ itemId: item.id, mode: 'youtube', url: null, loading: false });
        return;
      }
      setPlayState({ itemId: item.id, mode: 'idle', url: null, loading: false });
      setCardError('Could not load video preview. Tap Open Original instead.');
      return;
    }

    if (youtubeEmbedUrl) {
      setPlayState({ itemId: item.id, mode: 'youtube', url: null, loading: false });
      return;
    }

    openOriginal();
  };

  const handleSaveEdit = async () => {
    setCardError(null);
    setSaving(true);
    const res = await updateCinemaItem(vpsUrl, vpsToken, item.id, {
      userNote: draftNote.trim(),
      category: draftCategory,
    });
    setSaving(false);
    if (!res.ok) {
      setCardError(res.error ?? 'Failed to save changes.');
      return;
    }
    triggerHaptic('success');
    setIsEditing(false);
    const updated: CinemaMediaItem = res.item ?? {
      ...item,
      userNote: draftNote.trim(),
      category: draftCategory,
    };
    onUpdated?.(updated);
  };

  const handleReanalyze = async () => {
    setCardError(null);
    setReanalyzing(true);
    triggerHaptic('light');
    const res = await reanalyzeCinemaItem(vpsUrl, vpsToken, item.id);
    setReanalyzing(false);
    if (!res.ok) {
      setCardError(res.error ?? 'Re-analysis failed.');
      return;
    }
    triggerHaptic('success');
    if (res.item) {
      onUpdated?.(res.item);
    }
  };

  const handleDeleteClick = async () => {
    if (!confirmDelete) {
      triggerHaptic('medium');
      setConfirmDelete(true);
      return;
    }
    setCardError(null);
    setDeleting(true);
    const res = await deleteCinemaItem(vpsUrl, vpsToken, item.id);
    setDeleting(false);
    if (!res.ok) {
      setConfirmDelete(false);
      setCardError(res.error ?? 'Failed to delete item.');
      return;
    }
    triggerHaptic('success');
    onDeleted?.(item.id);
  };

  const categoryOptions = CINEMA_CATEGORIES.includes(draftCategory)
    ? CINEMA_CATEGORIES
    : [draftCategory, ...CINEMA_CATEGORIES];

  const visibleTags = compact ? item.tags.slice(0, 4) : item.tags;

  return (
    <article ref={cardRef} className={`cin-card${compact ? ' cin-card--compact' : ''}`}>
      {/* Thumbnail / Video Preview */}
      <div className="cin-media-box">
        {playMode === 'video' && videoUrl ? (
          <video
            className="cin-video-el"
            controls
            playsInline
            autoPlay
            preload="metadata"
            src={videoUrl}
          />
        ) : playMode === 'youtube' && youtubeEmbedUrl ? (
          <iframe
            className="cin-iframe-el"
            src={youtubeEmbedUrl}
            title={displayTitle}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <>
            {thumbUrl ? (
              <img className="cin-thumb-img" src={thumbUrl} alt={displayTitle} loading="lazy" />
            ) : (
              <div className={`cin-thumb-placeholder cin-thumb-placeholder--${item.platform}`}>
                <Film size={28} aria-hidden="true" />
              </div>
            )}

            <button
              type="button"
              className="cin-play-overlay"
              onClick={() => void handlePlay()}
              disabled={videoLoading}
              aria-label={`Play ${displayTitle}`}
            >
              <span className="cin-play-btn">
                {videoLoading ? (
                  <Loader2 size={24} className="cin-spin" aria-hidden="true" />
                ) : (
                  <Play size={24} fill="currentColor" aria-hidden="true" style={{ marginLeft: 2 }} />
                )}
              </span>
            </button>

            <span className={`cin-platform-badge cin-platform-badge--${item.platform}`}>
              {PLATFORM_LABELS[item.platform]}
            </span>

            {durationLabel && <span className="cin-duration-badge">{durationLabel}</span>}
          </>
        )}
      </div>

      {/* Card Body */}
      <div className="cin-card-body">
        <div className="cin-meta-row">
          <span className="cin-creator">
            {creatorLabel || PLATFORM_LABELS[item.platform]}
          </span>
          <span className="cin-cat-badge">{item.category || 'Other'}</span>
        </div>

        <h3 className="cin-card-title">{displayTitle}</h3>

        {summaryText && (
          <div className="cin-block">
            <span className="cin-block-label">What it&apos;s about</span>
            <p className="cin-summary">{summaryText}</p>
          </div>
        )}

        {/* Why you saved it / Inline Edit */}
        {isEditing ? (
          <div className="cin-edit-box">
            <div className="cin-field">
              <label className="cin-field-label" htmlFor={`cin-note-${item.id}`}>
                Why you saved it
              </label>
              <textarea
                id={`cin-note-${item.id}`}
                className="cin-textarea"
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder="e.g. Great push-day form cue, recipe to try Sunday..."
                disabled={saving}
              />
            </div>

            <div className="cin-field">
              <label className="cin-field-label" htmlFor={`cin-cat-${item.id}`}>
                Category
              </label>
              <select
                id={`cin-cat-${item.id}`}
                className="cin-select"
                value={draftCategory}
                onChange={(e) => setDraftCategory(e.target.value)}
                disabled={saving}
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="cin-actions">
              <GlassButton
                variant="filled"
                size="lg"
                tint="#f43f5e"
                loading={saving}
                onClick={() => void handleSaveEdit()}
                style={{ minHeight: 44 }}
              >
                Save
              </GlassButton>
              <GlassButton
                variant="glass"
                size="lg"
                tint="#f4f1ea"
                disabled={saving}
                onClick={() => {
                  setIsEditing(false);
                  setDraftNote(item.userNote);
                  setDraftCategory(item.category || 'Other');
                  setCardError(null);
                }}
                style={{ minHeight: 44 }}
              >
                Cancel
              </GlassButton>
            </div>
          </div>
        ) : (
          <div className={`cin-why-box${userNoteText ? ' cin-why-box--user' : ''}`}>
            <span className="cin-block-label">
              {userNoteText
                ? 'Why you saved it'
                : saveReasonText
                  ? 'Why you saved it · AI guess'
                  : 'Why you saved it'}
            </span>
            {userNoteText ? (
              <>
                <p className="cin-why-text">{userNoteText}</p>
                {saveReasonText && !compact && (
                  <p className="cin-why-sub">AI guess: {saveReasonText}</p>
                )}
              </>
            ) : saveReasonText ? (
              <p className="cin-why-text">{saveReasonText}</p>
            ) : (
              <p className="cin-why-empty">
                No note yet — tap Edit to record why you saved this.
              </p>
            )}
          </div>
        )}

        {/* Expandable Transcript */}
        {transcriptText && (
          <div className="cin-block">
            <button
              type="button"
              className="cin-transcript-toggle"
              aria-expanded={showTranscript}
              onClick={() => {
                triggerHaptic('light');
                setShowTranscript((prev) => !prev);
              }}
            >
              <span>What it says (Transcript)</span>
              {showTranscript ? (
                <ChevronUp size={16} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" />
              )}
            </button>
            {showTranscript && <div className="cin-transcript-body">{transcriptText}</div>}
          </div>
        )}

        {/* Tags */}
        {visibleTags.length > 0 && (
          <div className="cin-tags">
            {visibleTags.map((tag) => (
              <span key={tag} className="cin-tag">
                #{tag.replace(/^#/, '')}
              </span>
            ))}
          </div>
        )}

        {cardError && <div className="cin-inline-msg cin-inline-msg--error">{cardError}</div>}

        {/* Actions */}
        {!isEditing && (
          <div className="cin-actions">
            <button
              type="button"
              className="cin-action-btn"
              onClick={() => {
                triggerHaptic('light');
                setCardError(null);
                setConfirmDelete(false);
                setDraftNote(item.userNote);
                setDraftCategory(item.category || 'Other');
                setIsEditing(true);
              }}
            >
              <Pencil size={14} aria-hidden="true" />
              Edit
            </button>

            {!compact && (
              <button
                type="button"
                className="cin-action-btn"
                disabled={reanalyzing || !cleanToken}
                onClick={() => void handleReanalyze()}
              >
                <RefreshCw
                  size={14}
                  className={reanalyzing ? 'cin-spin' : undefined}
                  aria-hidden="true"
                />
                {reanalyzing ? 'Analyzing…' : 'Re-analyze'}
              </button>
            )}

            <button
              type="button"
              className="cin-action-btn"
              disabled={!safeExternalUrl}
              onClick={openOriginal}
            >
              <ExternalLink size={14} aria-hidden="true" />
              Open
            </button>

            {onAskAI && (
              <button
                type="button"
                className="cin-action-btn cin-action-btn--ai"
                onClick={() => {
                  triggerHaptic('light');
                  onAskAI(item);
                }}
              >
                <Sparkles size={14} aria-hidden="true" />
                Ask AI
              </button>
            )}

            <button
              type="button"
              className={`cin-action-btn ${
                confirmDelete ? 'cin-action-btn--confirm' : 'cin-action-btn--danger'
              }`}
              disabled={deleting || !cleanToken}
              onClick={() => void handleDeleteClick()}
            >
              {deleting ? (
                <Loader2 size={14} className="cin-spin" aria-hidden="true" />
              ) : (
                <Trash2 size={14} aria-hidden="true" />
              )}
              {deleting ? 'Deleting…' : confirmDelete ? 'Confirm' : 'Delete'}
            </button>
          </div>
        )}

        {!compact && savedLabel && (
          <div className="cin-card-foot-meta">
            <span>Saved {savedLabel}</span>
            <span>·</span>
            <span>via {item.source.replace('_', ' ')}</span>
          </div>
        )}
      </div>
    </article>
  );
};

export default CinemaVideoCard;
