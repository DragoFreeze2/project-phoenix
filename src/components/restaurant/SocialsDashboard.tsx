import React, { useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  MapPin,
  Music2,
  RefreshCw,
  Share2,
  Star,
} from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import type { SocialChannel, SocialPlatform } from '../../types/phoenix';
import { sanitizeHttpUrl } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';

const GOOGLE_PLACES_KEY_STORAGE = 'phoenix_google_places_key';

const PLATFORM_META: Record<
  SocialPlatform,
  {
    title: string;
    accent: string;
    softBg: string;
    badgeBorder: string;
    badgeShadow: string;
    handleLabel: string;
    handlePlaceholder: string;
    icon: React.FC<{ size?: number; color?: string }>;
  }
> = {
  instagram: {
    title: 'Instagram',
    accent: '#f472b6',
    softBg: 'linear-gradient(135deg, rgba(244, 114, 182, 0.22) 0%, rgba(168, 85, 247, 0.22) 100%)',
    badgeBorder: 'rgba(244, 114, 182, 0.38)',
    badgeShadow: '0 0 16px rgba(217, 70, 239, 0.18)',
    handleLabel: 'Handle or URL',
    handlePlaceholder: '@embersmoke.erbil',
    icon: Camera,
  },
  tiktok: {
    title: 'TikTok',
    accent: '#22d3ee',
    softBg: 'rgba(34, 211, 238, 0.15)',
    badgeBorder: 'rgba(34, 211, 238, 0.34)',
    badgeShadow: '0 0 14px rgba(34, 211, 238, 0.14)',
    handleLabel: 'Handle or URL',
    handlePlaceholder: '@embersmoke.erbil',
    icon: Music2,
  },
  facebook: {
    title: 'Facebook Page',
    accent: '#5ea0ff',
    softBg: 'rgba(94, 160, 255, 0.15)',
    badgeBorder: 'rgba(94, 160, 255, 0.34)',
    badgeShadow: '0 0 14px rgba(94, 160, 255, 0.14)',
    handleLabel: 'Page slug or URL',
    handlePlaceholder: 'embersmokeandflavor',
    icon: Share2,
  },
  google_maps: {
    title: 'Google Maps',
    accent: '#34d399',
    softBg: 'rgba(52, 211, 153, 0.15)',
    badgeBorder: 'rgba(52, 211, 153, 0.34)',
    badgeShadow: '0 0 14px rgba(52, 211, 153, 0.14)',
    handleLabel: 'Listing name or URL',
    handlePlaceholder: 'Ember Smoke & Flavor Erbil',
    icon: MapPin,
  },
};

function buildAutoUrl(platform: SocialPlatform, handleRaw: string, placeIdRaw?: string): string {
  const trimmed = handleRaw.trim();
  const placeId = (placeIdRaw ?? '').trim();

  if (/^https?:\/\//i.test(trimmed)) {
    return sanitizeHttpUrl(trimmed);
  }

  const clean = trimmed.replace(/^@+/, '').replace(/^\/+|\/+$/g, '');

  if (platform === 'instagram') {
    if (!clean) return '';
    return sanitizeHttpUrl(`https://instagram.com/${encodeURIComponent(clean)}`);
  }
  if (platform === 'tiktok') {
    if (!clean) return '';
    return sanitizeHttpUrl(`https://tiktok.com/@${encodeURIComponent(clean)}`);
  }
  if (platform === 'facebook') {
    if (!clean) return '';
    return sanitizeHttpUrl(`https://facebook.com/${encodeURIComponent(clean)}`);
  }
  // google_maps
  if (placeId) {
    return sanitizeHttpUrl(`https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`);
  }
  if (clean) {
    return sanitizeHttpUrl(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`);
  }
  return '';
}

function resolveDisplayUrl(channel: SocialChannel): string {
  const explicit = channel.url.trim() ? sanitizeHttpUrl(channel.url) : '';
  if (explicit) return explicit;
  return buildAutoUrl(channel.id, channel.handle, channel.placeId);
}

function readStoredPlacesKey(): string {
  try {
    return localStorage.getItem(GOOGLE_PLACES_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

function writeStoredPlacesKey(value: string): void {
  try {
    if (value.trim()) {
      localStorage.setItem(GOOGLE_PLACES_KEY_STORAGE, value.trim());
    } else {
      localStorage.removeItem(GOOGLE_PLACES_KEY_STORAGE);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function formatCompactCount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return Math.round(n).toLocaleString();
}

function computeDelta(channel: SocialChannel): {
  value: number;
  label: string;
} | null {
  const hist = channel.history;
  if (hist.length < 2) return null;
  const prev = hist[hist.length - 2];
  const curr = hist[hist.length - 1];
  if (channel.id === 'google_maps') {
    const diff = (curr.reviews ?? 0) - (prev.reviews ?? 0);
    return {
      value: diff,
      label: diff > 0 ? `+${diff}` : `${diff}`,
    };
  }
  const diff = curr.followers - prev.followers;
  return {
    value: diff,
    label: diff > 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString(),
  };
}

function isChannelUnlogged(ch: SocialChannel): boolean {
  if (ch.history.length > 0 || ch.followers !== 0 || ch.posts !== 0) return false;
  if (ch.id === 'google_maps') {
    return (ch.rating ?? 0) === 0 && (ch.reviews ?? 0) === 0;
  }
  return true;
}

export const SocialsDashboard: React.FC = () => {
  const { state, todayKey, updateSocialChannel, logSocialSnapshot } = usePhoenix();
  const [selectedId, setSelectedId] = useState<SocialPlatform | null>(null);

  // Draft form state initialized on card tap (no synchronous setState inside useEffect)
  const [draftHandle, setDraftHandle] = useState('');
  const [draftUrl, setDraftUrl] = useState('');
  const [draftFollowers, setDraftFollowers] = useState('0');
  const [draftPosts, setDraftPosts] = useState('0');
  const [draftViews, setDraftViews] = useState('0');
  const [draftRating, setDraftRating] = useState('4.8');
  const [draftReviews, setDraftReviews] = useState('0');

  // Google Places API (New) live sync state
  const [draftPlaceId, setDraftPlaceId] = useState('');
  const [placesApiKey, setPlacesApiKey] = useState<string>(readStoredPlacesKey);
  const [syncingPlaces, setSyncingPlaces] = useState(false);
  const [placesStatus, setPlacesStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const channels = state.socialChannels;
  const selectedChannel = selectedId ? channels.find((c) => c.id === selectedId) ?? null : null;

  const openChannelPanel = (channel: SocialChannel) => {
    if (selectedId === channel.id) {
      setSelectedId(null);
      return;
    }
    const unlogged = isChannelUnlogged(channel);
    setSelectedId(channel.id);
    setDraftHandle(channel.handle);
    setDraftUrl(channel.url);
    setDraftFollowers(unlogged ? '' : String(channel.followers ?? 0));
    setDraftPosts(unlogged ? '' : String(channel.posts ?? 0));
    setDraftViews(unlogged ? '' : String(channel.views ?? 0));
    setDraftRating(channel.rating && channel.rating > 0 ? channel.rating.toFixed(1) : '4.8');
    setDraftReviews(unlogged ? '' : String(channel.reviews ?? 0));
    setDraftPlaceId(channel.placeId ?? '');
    setPlacesStatus(null);
    setSavedToast(null);
  };

  const flashSaved = (msg: string) => {
    setSavedToast(msg);
    window.setTimeout(() => {
      setSavedToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const handleSaveHandle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChannel) return;
    const trimmedHandle = draftHandle.trim();
    const trimmedUrl = draftUrl.trim();
    const trimmedPlaceId = draftPlaceId.trim();
    const resolvedUrl = trimmedUrl
      ? sanitizeHttpUrl(trimmedUrl)
      : buildAutoUrl(selectedChannel.id, trimmedHandle, trimmedPlaceId);

    updateSocialChannel(selectedChannel.id, {
      handle: trimmedHandle,
      url: resolvedUrl,
      ...(selectedChannel.id === 'google_maps' ? { placeId: trimmedPlaceId || undefined } : {}),
    });
    setDraftUrl(resolvedUrl);
    playWarmChime(state.settings.soundEnabled);
    flashSaved(`${PLATFORM_META[selectedChannel.id].title} link updated`);
  };

  const handleLogCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChannel) return;

    if (selectedChannel.id === 'google_maps') {
      const ratingNum = Math.min(5, Math.max(0, Number(draftRating) || 0));
      const reviewsNum = Math.max(0, Math.round(Number(draftReviews) || 0));
      logSocialSnapshot('google_maps', {
        date: todayKey,
        followers: selectedChannel.followers,
        posts: selectedChannel.posts,
        views: selectedChannel.views,
        rating: Math.round(ratingNum * 10) / 10,
        reviews: reviewsNum,
      });
      playWarmChime(state.settings.soundEnabled);
      flashSaved(`Google Maps snapshot saved (${ratingNum.toFixed(1)} ★ · ${reviewsNum})`);
      return;
    }

    const followersNum = Math.max(0, Math.round(Number(draftFollowers) || 0));
    const postsNum = Math.max(0, Math.round(Number(draftPosts) || 0));
    const viewsNum = Math.max(0, Math.round(Number(draftViews) || 0));

    logSocialSnapshot(selectedChannel.id, {
      date: todayKey,
      followers: followersNum,
      posts: postsNum,
      views: viewsNum,
    });
    playWarmChime(state.settings.soundEnabled);
    flashSaved(`${PLATFORM_META[selectedChannel.id].title} check-in logged`);
  };

  const handleSyncGooglePlaces = async () => {
    const cleanPlaceId = draftPlaceId.trim();
    const cleanKey = placesApiKey.trim();
    writeStoredPlacesKey(cleanKey);

    if (!cleanPlaceId) {
      setPlacesStatus({ kind: 'error', text: 'Enter your Google Place ID first (e.g. ChIJ...).' });
      return;
    }
    if (!cleanKey) {
      setPlacesStatus({ kind: 'error', text: 'Enter a Google Places API key to sync live.' });
      return;
    }

    setSyncingPlaces(true);
    setPlacesStatus(null);
    try {
      const res = await fetch(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(cleanPlaceId)}`,
        {
          method: 'GET',
          headers: {
            'X-Goog-Api-Key': cleanKey,
            'X-Goog-FieldMask': 'displayName,rating,userRatingCount',
          },
        }
      );

      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        let detail = res.statusText || `HTTP ${res.status}`;
        try {
          const parsedErr = JSON.parse(bodyText) as { error?: { message?: string } };
          if (parsedErr.error?.message) detail = parsedErr.error.message;
        } catch {
          if (bodyText.trim()) detail = bodyText.trim().slice(0, 140);
        }
        throw new Error(`Places API ${res.status}: ${detail}`);
      }

      const data = (await res.json()) as {
        displayName?: { text?: string };
        rating?: number;
        userRatingCount?: number;
      };

      const rating = typeof data.rating === 'number' ? Math.round(data.rating * 10) / 10 : 0;
      const reviews = typeof data.userRatingCount === 'number' ? Math.round(data.userRatingCount) : 0;
      const placeName = data.displayName?.text?.trim() || draftHandle.trim() || 'Ember Smoke & Flavor';
      const mapsUrl =
        draftUrl.trim() ||
        buildAutoUrl('google_maps', placeName, cleanPlaceId);

      updateSocialChannel('google_maps', {
        placeId: cleanPlaceId,
        handle: draftHandle.trim() || placeName,
        url: mapsUrl,
      });

      const currentMaps = channels.find((c) => c.id === 'google_maps');
      logSocialSnapshot('google_maps', {
        date: todayKey,
        followers: currentMaps?.followers ?? 0,
        posts: currentMaps?.posts ?? 0,
        views: currentMaps?.views ?? 0,
        rating,
        reviews,
        note: 'Google Places live sync',
      });

      setDraftHandle((prev) => prev.trim() || placeName);
      setDraftUrl(mapsUrl);
      setDraftRating(rating > 0 ? rating.toFixed(1) : '0.0');
      setDraftReviews(String(reviews));
      playWarmChime(state.settings.soundEnabled);
      setPlacesStatus({
        kind: 'ok',
        text: `Synced ${placeName}: ${rating.toFixed(1)} ★ across ${reviews.toLocaleString()} reviews.`,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Live sync failed.';
      const corsHint = /failed to fetch|networkerror|cors/i.test(rawMsg)
        ? ' (Blocked by network/CORS or browser key restrictions — check Places API (New) & HTTP referrer settings, or log manually above.)'
        : '';
      setPlacesStatus({ kind: 'error', text: `${rawMsg}${corsHint}` });
    } finally {
      setSyncingPlaces(false);
    }
  };

  // Total reach summary across IG + TikTok + FB
  const socialFeeds = channels.filter((c) => c.id !== 'google_maps');
  const allFeedsUnlogged = socialFeeds.every(isChannelUnlogged);
  const totalFollowers = socialFeeds.reduce((sum, c) => sum + (c.followers || 0), 0);
  const mapsChannel = channels.find((c) => c.id === 'google_maps');

  return (
    <div
      className="cal-stack"
      style={{
        gap: 12,
        minWidth: 0,
        paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      {/* Total Social Audience Hero Card */}
      <div
        className="cal-card"
        style={{
          padding: '14px 16px',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          background:
            'linear-gradient(135deg, rgba(234, 88, 12, 0.12) 0%, #151a27 58%)',
          border: '1px solid rgba(249, 115, 22, 0.3)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.32)',
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              letterSpacing: '0.09em',
              color: '#fb923c',
            }}
          >
            TOTAL SOCIAL AUDIENCE
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 8,
              marginTop: 4,
              flexWrap: 'wrap',
            }}
          >
            <span
              className="mono"
              style={{
                fontSize: 26,
                fontWeight: 800,
                lineHeight: 1.05,
                letterSpacing: '-0.02em',
                color: allFeedsUnlogged ? 'var(--cal-muted)' : 'var(--cal-ink)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {allFeedsUnlogged ? '—' : totalFollowers.toLocaleString()}
            </span>
            <span style={{ fontSize: 12, color: 'var(--cal-muted)' }}>
              {allFeedsUnlogged ? 'Tap any card below to log stats' : 'followers across 3 feeds'}
            </span>
          </div>
        </div>
        {mapsChannel && (mapsChannel.rating ?? 0) > 0 && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '7px 11px',
              borderRadius: 999,
              background: 'rgba(52, 211, 153, 0.14)',
              border: '1px solid rgba(52, 211, 153, 0.34)',
              boxShadow: '0 0 12px rgba(52, 211, 153, 0.14)',
              color: '#6ee7b7',
              fontSize: 13,
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            <Star size={13} fill="#34d399" color="#34d399" aria-hidden="true" />
            <span className="mono">{(mapsChannel.rating ?? 0).toFixed(1)}</span>
          </div>
        )}
      </div>

      {/* 2x2 Platform Overview Grid */}
      <div className="cal-grid-2">
        {channels.map((ch) => {
          const meta = PLATFORM_META[ch.id];
          const Icon = meta.icon;
          const isSelected = selectedId === ch.id;
          const linkUrl = resolveDisplayUrl(ch);
          const unlogged = isChannelUnlogged(ch);
          const delta = unlogged ? null : computeDelta(ch);

          return (
            <div
              key={ch.id}
              role="button"
              tabIndex={0}
              aria-expanded={isSelected}
              onClick={() => openChannelPanel(ch)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openChannelPanel(ch);
                }
              }}
              style={{
                background: isSelected
                  ? 'linear-gradient(180deg, rgba(249, 115, 22, 0.08) 0%, #192030 100%)'
                  : 'var(--cal-card)',
                border: `1px solid ${isSelected ? meta.badgeBorder : 'var(--cal-line)'}`,
                boxShadow: isSelected
                  ? '0 8px 20px rgba(0, 0, 0, 0.35)'
                  : '0 4px 14px rgba(0, 0, 0, 0.22)',
                borderRadius: 15,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                cursor: 'pointer',
                minWidth: 0,
                minHeight: 44,
                textAlign: 'left',
                transition: 'background-color 0.15s ease, border-color 0.15s ease',
              }}
            >
              {/* Card Top Row: platform glow badge left, 44px 1-tap link right */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 11,
                    background: meta.softBg,
                    border: `1px solid ${meta.badgeBorder}`,
                    boxShadow: meta.badgeShadow,
                    color: meta.accent,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Icon size={17} color={meta.accent} />
                </span>

                {linkUrl && (
                  <a
                    href={linkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Open ${meta.title}`}
                    title={`Open ${meta.title}`}
                    style={{
                      width: 44,
                      height: 44,
                      minWidth: 44,
                      minHeight: 44,
                      borderRadius: 11,
                      background: 'var(--cal-soft)',
                      border: '1px solid var(--cal-line-strong)',
                      color: 'var(--cal-ink-soft)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      textDecoration: 'none',
                    }}
                  >
                    <ExternalLink size={15} aria-hidden="true" />
                  </a>
                )}
              </div>

              {/* Platform Title (full width, never breaks mid-word on 390px iPhone) */}
              <div
                style={{
                  width: '100%',
                  fontSize: 14,
                  fontWeight: 700,
                  lineHeight: 1.25,
                  letterSpacing: '-0.01em',
                  color: 'var(--cal-ink)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {meta.title}
              </div>

              {/* Primary Metric */}
              {ch.id === 'google_maps' ? (
                <div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                    <span
                      className="mono"
                      style={{
                        fontSize: 22,
                        fontWeight: 700,
                        color: unlogged ? 'var(--cal-muted)' : 'var(--cal-ink)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {unlogged
                        ? '—'
                        : (ch.rating ?? 0) > 0
                          ? `${(ch.rating ?? 0).toFixed(1)} ★`
                          : '—'}
                    </span>
                    {delta && (
                      <span
                        className="mono"
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: delta.value > 0 ? '#34d399' : delta.value < 0 ? '#f87171' : 'var(--cal-muted)',
                        }}
                      >
                        {delta.label}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--cal-muted)', marginTop: 2, lineHeight: 1.35 }}>
                    {unlogged ? (
                      'Tap to sync or log'
                    ) : (
                      <>
                        <span className="mono">{(ch.reviews ?? 0).toLocaleString()}</span> reviews
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                    <span
                      className="mono"
                      style={{
                        fontSize: 22,
                        fontWeight: 700,
                        color: unlogged ? 'var(--cal-muted)' : 'var(--cal-ink)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {unlogged ? '—' : formatCompactCount(ch.followers)}
                    </span>
                    {delta && (
                      <span
                        className="mono"
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: delta.value > 0 ? '#34d399' : delta.value < 0 ? '#f87171' : 'var(--cal-muted)',
                        }}
                      >
                        {delta.label}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--cal-muted)', marginTop: 2, lineHeight: 1.35 }}>
                    {unlogged ? (
                      'Tap to log stats'
                    ) : (
                      <>
                        <span className="mono">{ch.posts.toLocaleString()}</span> posts
                        {ch.views > 0 ? (
                          <>
                            {' · '}
                            <span className="mono">{formatCompactCount(ch.views)}</span> views
                          </>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Handle preview + expand chevron */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  marginTop: 'auto',
                  paddingTop: 6,
                  borderTop: '1px solid var(--cal-line)',
                }}
              >
                <span
                  style={{
                    fontSize: 11.5,
                    lineHeight: 1.35,
                    color: ch.handle ? 'var(--cal-ink-soft)' : 'var(--cal-muted)',
                    overflowWrap: 'anywhere',
                    wordBreak: 'break-word',
                    minWidth: 0,
                    flex: 1,
                  }}
                >
                  {ch.handle || 'Not connected'}
                </span>
                {isSelected ? (
                  <ChevronUp size={15} color={meta.accent} aria-hidden="true" style={{ flexShrink: 0 }} />
                ) : (
                  <ChevronDown size={15} color="var(--cal-muted)" aria-hidden="true" style={{ flexShrink: 0 }} />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline Platform Detail & Check-In Drawer */}
      {selectedChannel && (
        <div
          className="cal-card"
          style={{
            padding: 15,
            gap: 14,
            background:
              'linear-gradient(180deg, rgba(234, 88, 12, 0.06) 0%, #151a27 32%)',
            borderColor: PLATFORM_META[selectedChannel.id].badgeBorder,
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.36)',
          }}
        >
          <div className="cal-row-between">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: PLATFORM_META[selectedChannel.id].softBg,
                  border: `1px solid ${PLATFORM_META[selectedChannel.id].badgeBorder}`,
                  boxShadow: PLATFORM_META[selectedChannel.id].badgeShadow,
                  color: PLATFORM_META[selectedChannel.id].accent,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {React.createElement(PLATFORM_META[selectedChannel.id].icon, {
                  size: 16,
                  color: PLATFORM_META[selectedChannel.id].accent,
                })}
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--cal-ink)' }}>
                  {PLATFORM_META[selectedChannel.id].title}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--cal-muted)' }}>
                  {selectedChannel.updatedAt
                    ? `Updated ${selectedChannel.updatedAt.slice(0, 10)}`
                    : 'No check-ins logged yet'}
                </div>
              </div>
            </div>
            {resolveDisplayUrl(selectedChannel) && (
              <a
                href={resolveDisplayUrl(selectedChannel)}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 999,
                  background: 'var(--cal-soft)',
                  border: '1px solid var(--cal-line-strong)',
                  color: 'var(--cal-ink)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  textDecoration: 'none',
                  flexShrink: 0,
                }}
              >
                <Globe size={14} color={PLATFORM_META[selectedChannel.id].accent} aria-hidden="true" />
                <span>Open</span>
              </a>
            )}
          </div>

          {savedToast && (
            <div
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 10px',
                borderRadius: 10,
                background: 'rgba(52, 211, 153, 0.14)',
                border: '1px solid rgba(52, 211, 153, 0.35)',
                color: '#6ee7b7',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <Check size={13} aria-hidden="true" />
              <span>{savedToast}</span>
            </div>
          )}

          {/* Edit Handle / URL */}
          <form onSubmit={handleSaveHandle} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', color: 'var(--cal-muted)' }}>
              PROFILE LINK
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8 }}>
              <input
                type="text"
                value={draftHandle}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraftHandle(val);
                  if (!draftUrl.trim() || draftUrl === buildAutoUrl(selectedChannel.id, draftHandle, draftPlaceId)) {
                    setDraftUrl(buildAutoUrl(selectedChannel.id, val, draftPlaceId));
                  }
                }}
                placeholder={PLATFORM_META[selectedChannel.id].handlePlaceholder}
                aria-label={PLATFORM_META[selectedChannel.id].handleLabel}
                style={{
                  minWidth: 0,
                  minHeight: 44,
                  padding: '0 10px',
                  borderRadius: 10,
                  background: 'var(--cal-input)',
                  border: '1px solid var(--cal-line-strong)',
                  color: 'var(--cal-ink)',
                  fontSize: 13.5,
                }}
              />
              <button
                type="submit"
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 10,
                  background: 'var(--cal-soft)',
                  border: '1px solid var(--cal-line-strong)',
                  color: 'var(--cal-ink)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                }}
              >
                Save Link
              </button>
            </div>
            <input
              type="url"
              value={draftUrl}
              onChange={(e) => setDraftUrl(e.target.value)}
              placeholder="Auto-built URL or paste full https:// link"
              aria-label="Channel URL"
              style={{
                width: '100%',
                minWidth: 0,
                minHeight: 44,
                padding: '0 10px',
                borderRadius: 9,
                background: 'var(--cal-input)',
                border: '1px solid var(--cal-line)',
                color: 'var(--cal-ink-soft)',
                fontSize: 12.5,
              }}
            />
          </form>

          <div style={{ height: 1, background: 'var(--cal-line)' }} />

          {/* Quick Check-In Form */}
          <form onSubmit={handleLogCheckIn} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="cal-row-between">
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', color: 'var(--cal-muted)' }}>
                QUICK CHECK-IN · {todayKey}
              </span>
            </div>

            {selectedChannel.id !== 'google_maps' && (
              <div style={{ fontSize: 11.5, color: 'var(--cal-muted)', lineHeight: 1.4 }}>
                Manual 5-sec check-in (browsers can&apos;t auto-pull IG/TikTok/FB stats without a server + Meta/TikTok API tokens).
              </div>
            )}

            {selectedChannel.id === 'google_maps' ? (
              <div className="cal-grid-2">
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--cal-muted)' }}>Rating (0–5 ★)</span>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step={0.1}
                    value={draftRating}
                    onChange={(e) => setDraftRating(e.target.value)}
                    className="mono"
                    style={{
                      width: '100%',
                      minWidth: 0,
                      minHeight: 44,
                      padding: '0 10px',
                      borderRadius: 10,
                      background: 'var(--cal-input)',
                      border: '1px solid var(--cal-line-strong)',
                      color: 'var(--cal-ink)',
                      fontSize: 14,
                    }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--cal-muted)' }}>Review Count</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    placeholder="0"
                    value={draftReviews}
                    onChange={(e) => setDraftReviews(e.target.value)}
                    className="mono"
                    style={{
                      width: '100%',
                      minWidth: 0,
                      minHeight: 44,
                      padding: '0 10px',
                      borderRadius: 10,
                      background: 'var(--cal-input)',
                      border: '1px solid var(--cal-line-strong)',
                      color: 'var(--cal-ink)',
                      fontSize: 14,
                    }}
                  />
                </label>
              </div>
            ) : (
              <div className="cal-grid-3">
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--cal-muted)' }}>Followers</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    placeholder="0"
                    value={draftFollowers}
                    onChange={(e) => setDraftFollowers(e.target.value)}
                    className="mono"
                    style={{
                      width: '100%',
                      minWidth: 0,
                      minHeight: 44,
                      padding: '0 9px',
                      borderRadius: 10,
                      background: 'var(--cal-input)',
                      border: '1px solid var(--cal-line-strong)',
                      color: 'var(--cal-ink)',
                      fontSize: 14,
                    }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--cal-muted)' }}>Posts</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    placeholder="0"
                    value={draftPosts}
                    onChange={(e) => setDraftPosts(e.target.value)}
                    className="mono"
                    style={{
                      width: '100%',
                      minWidth: 0,
                      minHeight: 44,
                      padding: '0 9px',
                      borderRadius: 10,
                      background: 'var(--cal-input)',
                      border: '1px solid var(--cal-line-strong)',
                      color: 'var(--cal-ink)',
                      fontSize: 14,
                    }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--cal-muted)' }}>Views</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    placeholder="0"
                    value={draftViews}
                    onChange={(e) => setDraftViews(e.target.value)}
                    className="mono"
                    style={{
                      width: '100%',
                      minWidth: 0,
                      minHeight: 44,
                      padding: '0 9px',
                      borderRadius: 10,
                      background: 'var(--cal-input)',
                      border: '1px solid var(--cal-line-strong)',
                      color: 'var(--cal-ink)',
                      fontSize: 14,
                    }}
                  />
                </label>
              </div>
            )}

            <button
              type="submit"
              style={{
                minHeight: 46,
                borderRadius: 11,
                background: 'linear-gradient(180deg, #fb923c 0%, #f97316 100%)',
                color: '#0b0e16',
                fontSize: 13.5,
                fontWeight: 700,
                boxShadow: '0 6px 16px rgba(249, 115, 22, 0.24)',
              }}
            >
              Log Snapshot
            </button>
          </form>

          {/* Mini Visual Trend Bars (last 8 check-ins) */}
          <div>
            <div className="cal-row-between" style={{ marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', color: 'var(--cal-muted)' }}>
                TREND (LAST {Math.min(8, selectedChannel.history.length)} CHECK-INS)
              </span>
              <span style={{ fontSize: 11, color: 'var(--cal-muted)' }}>
                {selectedChannel.id === 'google_maps' ? 'Reviews' : 'Followers'}
              </span>
            </div>

            {selectedChannel.history.length === 0 ? (
              <div
                style={{
                  padding: '12px 10px',
                  borderRadius: 10,
                  background: 'var(--cal-input)',
                  border: '1px solid var(--cal-line)',
                  fontSize: 12,
                  color: 'var(--cal-muted)',
                  textAlign: 'center',
                }}
              >
                Log your first check-in above to start tracking growth.
              </div>
            ) : (
              (() => {
                const recent = selectedChannel.history.slice(-8);
                const values = recent.map((s) =>
                  selectedChannel.id === 'google_maps' ? (s.reviews ?? 0) : s.followers
                );
                const maxVal = Math.max(1, ...values);
                return (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${recent.length}, minmax(0, 1fr))`,
                      gap: 6,
                      alignItems: 'end',
                      padding: '10px 10px 8px',
                      borderRadius: 10,
                      background: 'var(--cal-input)',
                      border: '1px solid var(--cal-line)',
                    }}
                  >
                    {recent.map((snap, idx) => {
                      const val = selectedChannel.id === 'google_maps' ? (snap.reviews ?? 0) : snap.followers;
                      const pct = Math.max(14, Math.round((val / maxVal) * 100));
                      const isLatest = idx === recent.length - 1;
                      return (
                        <div
                          key={snap.date}
                          title={`${snap.date}: ${val.toLocaleString()}${snap.rating ? ` · ${snap.rating.toFixed(1)}★` : ''}`}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 4,
                            minWidth: 0,
                          }}
                        >
                          <span
                            className="mono"
                            style={{
                              fontSize: 9.5,
                              color: isLatest ? 'var(--cal-ink)' : 'var(--cal-muted)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              maxWidth: '100%',
                            }}
                          >
                            {formatCompactCount(val)}
                          </span>
                          <div
                            style={{
                              width: '100%',
                              height: 44,
                              display: 'flex',
                              alignItems: 'flex-end',
                            }}
                          >
                            <div
                              style={{
                                width: '100%',
                                height: `${pct}%`,
                                borderRadius: 4,
                                background: isLatest
                                  ? PLATFORM_META[selectedChannel.id].accent
                                  : 'rgba(94, 160, 255, 0.35)',
                              }}
                            />
                          </div>
                          <span className="mono" style={{ fontSize: 9, color: 'var(--cal-muted)' }}>
                            {snap.date.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>

          {/* Google Maps Live Sync via Google Places API (New) */}
          {selectedChannel.id === 'google_maps' && (
            <>
              <div style={{ height: 1, background: 'var(--cal-line)' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', color: 'var(--cal-muted)' }}>
                  LIVE SYNC · GOOGLE PLACES API (NEW)
                </div>
                <input
                  type="text"
                  value={draftPlaceId}
                  onChange={(e) => setDraftPlaceId(e.target.value)}
                  placeholder="Google Place ID (e.g. ChIJ...)"
                  aria-label="Google Place ID"
                  className="mono"
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: 44,
                    padding: '0 10px',
                    borderRadius: 9,
                    background: 'var(--cal-input)',
                    border: '1px solid var(--cal-line-strong)',
                    color: 'var(--cal-ink)',
                    fontSize: 12.5,
                  }}
                />
                <input
                  type="password"
                  value={placesApiKey}
                  onChange={(e) => {
                    setPlacesApiKey(e.target.value);
                    writeStoredPlacesKey(e.target.value);
                  }}
                  placeholder="Google Places API Key (stored locally)"
                  aria-label="Google Places API Key"
                  className="mono"
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: 44,
                    padding: '0 10px',
                    borderRadius: 9,
                    background: 'var(--cal-input)',
                    border: '1px solid var(--cal-line-strong)',
                    color: 'var(--cal-ink)',
                    fontSize: 12.5,
                  }}
                />
                <button
                  type="button"
                  disabled={syncingPlaces}
                  onClick={() => void handleSyncGooglePlaces()}
                  style={{
                    minHeight: 44,
                    borderRadius: 9,
                    background: 'rgba(52, 211, 153, 0.16)',
                    border: '1px solid rgba(52, 211, 153, 0.42)',
                    color: '#6ee7b7',
                    fontSize: 13,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    opacity: syncingPlaces ? 0.65 : 1,
                  }}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>{syncingPlaces ? 'Syncing...' : 'Sync Now'}</span>
                </button>

                {placesStatus && (
                  <div
                    role="status"
                    style={{
                      padding: '8px 10px',
                      borderRadius: 9,
                      fontSize: 12,
                      lineHeight: 1.4,
                      background:
                        placesStatus.kind === 'ok'
                          ? 'rgba(52, 211, 153, 0.12)'
                          : 'rgba(244, 67, 72, 0.14)',
                      border: `1px solid ${
                        placesStatus.kind === 'ok'
                          ? 'rgba(52, 211, 153, 0.35)'
                          : 'rgba(244, 67, 72, 0.38)'
                      }`,
                      color: placesStatus.kind === 'ok' ? '#6ee7b7' : '#fca5a5',
                    }}
                  >
                    {placesStatus.text}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
