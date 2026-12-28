import type {
  ChatMediaCard,
  CinemaMediaItem,
  CinemaMediaSource,
  MediaPlatform,
} from '../types/phoenix';
import { DEFAULT_VPS_SANDBOX_URL, normalizeVpsBaseUrl } from './phoenixSandbox';

export { DEFAULT_VPS_SANDBOX_URL, normalizeVpsBaseUrl };

export const CINEMA_CATEGORIES: readonly string[] = [
  'Gym & Fitness',
  'Coding & AI',
  'Food & Cooking',
  'Deen & Motivation',
  'Business & Marketing',
  'University & Study',
  'Tech & Gear',
  'Style & Lifestyle',
  'Funny & Memes',
  'Other',
];

export interface CinemaHealthResult {
  ok: boolean;
  service?: string;
  loggedIn?: boolean;
  totalItems?: number;
  totalLinks?: number;
  categories?: Record<string, number>;
  ffmpegAvailable?: boolean;
  syncing?: boolean;
  lastSyncAt?: string | null;
  lastNewLinks?: number;
  lastError?: string | null;
  error?: string;
}

export interface CinemaListResult {
  ok: boolean;
  items: CinemaMediaItem[];
  total: number;
  categories?: Record<string, number>;
  error?: string;
}

export interface CinemaIngestResult {
  ok: boolean;
  item?: CinemaMediaItem;
  created?: boolean;
  analysisError?: string;
  error?: string;
}

export type CinemaDownloadFormat = 'mp4' | 'mp3';

export interface CinemaPreparedDownload {
  downloadId: string;
  format: CinemaDownloadFormat;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  expiresAt: string;
  signedUrl: string;
  usedFallbackCache?: boolean;
}

export interface CinemaDownloadResult {
  ok: boolean;
  download?: CinemaPreparedDownload;
  error?: string;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const ANALYSIS_TIMEOUT_MS = 120_000;
const DOWNLOAD_PREPARE_TIMEOUT_MS = 195_000;
const BLOB_TIMEOUT_MS = 45_000;
export const MAX_IN_MEMORY_SHARE_BYTES = 45 * 1024 * 1024;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const MISSING_TOKEN_ERROR =
  'VPS Token is not configured yet. Add it in Settings → AI Code Sandbox (phoenix-vm).';

function normalizePlatform(val: unknown, fallbackUrl = ''): MediaPlatform {
  if (val === 'instagram' || val === 'youtube' || val === 'tiktok' || val === 'other') {
    return val;
  }
  return fallbackUrl ? detectMediaPlatform(fallbackUrl) : 'other';
}

function normalizeSource(val: unknown): CinemaMediaSource {
  if (val === 'telegram' || val === 'manual' || val === 'shortcut' || val === 'share_target') {
    return val;
  }
  return 'manual';
}

function normalizeTags(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .map((t) => t.trim());
  }
  if (typeof val === 'string' && val.trim()) {
    return val
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
}

function decodeHtmlEntities(input: string): string {
  if (!input || !input.includes('&')) return input;
  return input
    .replace(/&#x([0-9a-fA-F]{1,6});/g, (full, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    })
    .replace(/&#([0-9]{1,7});/g, (full, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    })
    .replace(/&(quot|apos|lt|gt|nbsp|amp);/g, (_full, name: string) => {
      switch (name) {
        case 'quot': return '"';
        case 'apos': return "'";
        case 'lt': return '<';
        case 'gt': return '>';
        case 'nbsp': return ' ';
        case 'amp': return '&';
        default: return _full;
      }
    });
}

function normalizeMediaItem(raw: unknown): CinemaMediaItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim()
    ? r.id.trim()
    : typeof r.shortcode === 'string' && r.shortcode.trim()
      ? r.shortcode.trim()
      : '';
  const url = typeof r.url === 'string' ? r.url.trim() : '';
  if (!id || !url) return null;

  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  const txt = (v: unknown): string => decodeHtmlEntities(str(v));
  const numOrNull = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;

  return {
    id,
    platform: normalizePlatform(r.platform, url),
    url,
    creator: txt(r.creator),
    title: txt(r.title),
    caption: txt(r.caption),
    summary: txt(r.summary),
    transcript: txt(r.transcript),
    saveReason: txt(r.saveReason ?? r.save_reason),
    userNote: txt(r.userNote ?? r.user_note),
    category: str(r.category) || 'Other',
    tags: normalizeTags(r.tags),
    durationSec: numOrNull(r.durationSec ?? r.duration_sec),
    hasThumb: Boolean(r.hasThumb ?? r.has_thumb),
    hasVideo: Boolean(r.hasVideo ?? r.has_video),
    source: normalizeSource(r.source),
    messageId: numOrNull(r.messageId ?? r.message_id),
    savedAt: str(r.savedAt ?? r.saved_at),
    indexedAt: str(r.indexedAt ?? r.indexed_at),
    analyzedAt: typeof (r.analyzedAt ?? r.analyzed_at) === 'string'
      ? String(r.analyzedAt ?? r.analyzed_at)
      : null,
  };
}

function normalizeMediaList(raw: unknown): CinemaMediaItem[] {
  if (!Array.isArray(raw)) return [];
  const out: CinemaMediaItem[] = [];
  for (const entry of raw) {
    const item = normalizeMediaItem(entry);
    if (item) out.push(item);
  }
  return out;
}

function createTimedSignal(timeoutMs: number, externalSignal?: AbortSignal): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

function formatFetchError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    if (err.name === 'AbortError') return 'Request timed out. Please try again.';
    return err.message || fallback;
  }
  return fallback;
}

export async function getCinemaHealth(vpsUrl: string): Promise<CinemaHealthResult> {
  const base = normalizeVpsBaseUrl(vpsUrl);
  const { signal, cleanup } = createTimedSignal(8_000);
  try {
    const res = await fetch(`${base}/media/health`, {
      method: 'GET',
      credentials: 'omit',
      signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : `Cinema health check failed (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      service: typeof data.service === 'string' ? data.service : undefined,
      loggedIn: typeof data.loggedIn === 'boolean' ? data.loggedIn : undefined,
      totalItems: typeof data.totalItems === 'number' ? data.totalItems : undefined,
      totalLinks: typeof data.totalLinks === 'number' ? data.totalLinks : undefined,
      categories:
        data.categories && typeof data.categories === 'object' && !Array.isArray(data.categories)
          ? (data.categories as Record<string, number>)
          : undefined,
      ffmpegAvailable: typeof data.ffmpegAvailable === 'boolean' ? data.ffmpegAvailable : undefined,
      syncing: typeof data.syncing === 'boolean' ? data.syncing : undefined,
      lastSyncAt: typeof data.lastSyncAt === 'string' ? data.lastSyncAt : null,
      lastNewLinks: typeof data.lastNewLinks === 'number' ? data.lastNewLinks : undefined,
      lastError: typeof data.lastError === 'string' ? data.lastError : null,
    };
  } catch (err) {
    return { ok: false, error: formatFetchError(err, 'Network error checking Cinema health.') };
  } finally {
    cleanup();
  }
}

export async function listCinemaItems(
  vpsUrl: string,
  token: string,
  opts?: { q?: string; category?: string; platform?: string; limit?: number; offset?: number }
): Promise<CinemaListResult> {
  const cleanToken = token.trim();
  if (!cleanToken) return { ok: false, items: [], total: 0, error: MISSING_TOKEN_ERROR };

  const base = normalizeVpsBaseUrl(vpsUrl);
  const params = new URLSearchParams();
  if (opts?.q?.trim()) params.set('q', opts.q.trim());
  if (opts?.category?.trim()) params.set('category', opts.category.trim());
  if (opts?.platform?.trim()) params.set('platform', opts.platform.trim());
  if (typeof opts?.limit === 'number' && Number.isFinite(opts.limit)) {
    params.set('limit', String(Math.max(1, Math.floor(opts.limit))));
  }
  if (typeof opts?.offset === 'number' && Number.isFinite(opts.offset)) {
    params.set('offset', String(Math.max(0, Math.floor(opts.offset))));
  }
  const qs = params.toString();
  const { signal, cleanup } = createTimedSignal(DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/media/items${qs ? `?${qs}` : ''}`, {
      method: 'GET',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        items: [],
        total: 0,
        error: typeof data?.error === 'string' ? data.error : `Failed to load Cinema items (HTTP ${res.status})`,
      };
    }
    const items = normalizeMediaList(data.items);
    const total = typeof data.total === 'number' && Number.isFinite(data.total) ? data.total : items.length;
    const categories =
      data.categories && typeof data.categories === 'object' && !Array.isArray(data.categories)
        ? (data.categories as Record<string, number>)
        : undefined;
    return { ok: true, items, total, categories };
  } catch (err) {
    return { ok: false, items: [], total: 0, error: formatFetchError(err, 'Network error loading Cinema items.') };
  } finally {
    cleanup();
  }
}

export async function searchCinemaItems(
  vpsUrl: string,
  token: string,
  query: string,
  opts?: { category?: string; platform?: string; limit?: number }
): Promise<CinemaListResult> {
  const cleanToken = token.trim();
  if (!cleanToken) return { ok: false, items: [], total: 0, error: MISSING_TOKEN_ERROR };

  const base = normalizeVpsBaseUrl(vpsUrl);
  const { signal, cleanup } = createTimedSignal(DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/media/search`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanToken}`,
      },
      body: JSON.stringify({
        query: query.trim(),
        ...(opts?.category?.trim() ? { category: opts.category.trim() } : {}),
        ...(opts?.platform?.trim() ? { platform: opts.platform.trim() } : {}),
        ...(typeof opts?.limit === 'number' && Number.isFinite(opts.limit) ? { limit: opts.limit } : {}),
      }),
      signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        items: [],
        total: 0,
        error: typeof data?.error === 'string' ? data.error : `Cinema search failed (HTTP ${res.status})`,
      };
    }
    const items = normalizeMediaList(data.items ?? data.results);
    const total = typeof data.total === 'number' && Number.isFinite(data.total) ? data.total : items.length;
    return { ok: true, items, total };
  } catch (err) {
    return { ok: false, items: [], total: 0, error: formatFetchError(err, 'Network error searching Cinema.') };
  } finally {
    cleanup();
  }
}

export async function ingestCinemaUrl(
  vpsUrl: string,
  token: string,
  payload: { url: string; note?: string; source?: CinemaMediaSource; category?: string; analyze?: boolean }
): Promise<CinemaIngestResult> {
  const cleanToken = token.trim();
  if (!cleanToken) return { ok: false, error: MISSING_TOKEN_ERROR };

  const url = payload.url.trim();
  if (!url) return { ok: false, error: 'Please provide a valid URL.' };

  const base = normalizeVpsBaseUrl(vpsUrl);
  const { signal, cleanup } = createTimedSignal(ANALYSIS_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/media/ingest`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanToken}`,
      },
      body: JSON.stringify({
        url,
        ...(payload.note?.trim() ? { note: payload.note.trim() } : {}),
        ...(payload.source ? { source: payload.source } : {}),
        ...(payload.category?.trim() ? { category: payload.category.trim() } : {}),
        ...(typeof payload.analyze === 'boolean' ? { analyze: payload.analyze } : {}),
      }),
      signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : `Failed to save media (HTTP ${res.status})`,
      };
    }
    const item = normalizeMediaItem(data.item) ?? undefined;
    return {
      ok: true,
      item,
      created: typeof data.created === 'boolean' ? data.created : undefined,
      analysisError: typeof data.analysisError === 'string' ? data.analysisError : undefined,
    };
  } catch (err) {
    return { ok: false, error: formatFetchError(err, 'Network error saving media.') };
  } finally {
    cleanup();
  }
}

export async function updateCinemaItem(
  vpsUrl: string,
  token: string,
  id: string,
  patch: { userNote?: string; category?: string; tags?: string[]; title?: string; saveReason?: string }
): Promise<{ ok: boolean; item?: CinemaMediaItem; error?: string }> {
  const cleanToken = token.trim();
  if (!cleanToken) return { ok: false, error: MISSING_TOKEN_ERROR };

  const base = normalizeVpsBaseUrl(vpsUrl);
  const { signal, cleanup } = createTimedSignal(DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/media/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanToken}`,
      },
      body: JSON.stringify(patch),
      signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : `Failed to update item (HTTP ${res.status})`,
      };
    }
    const item = normalizeMediaItem(data.item) ?? undefined;
    return { ok: true, item };
  } catch (err) {
    return { ok: false, error: formatFetchError(err, 'Network error updating item.') };
  } finally {
    cleanup();
  }
}

export async function deleteCinemaItem(
  vpsUrl: string,
  token: string,
  id: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanToken = token.trim();
  if (!cleanToken) return { ok: false, error: MISSING_TOKEN_ERROR };

  const base = normalizeVpsBaseUrl(vpsUrl);
  const { signal, cleanup } = createTimedSignal(DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/media/items/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : `Failed to delete item (HTTP ${res.status})`,
      };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatFetchError(err, 'Network error deleting item.') };
  } finally {
    cleanup();
  }
}

export async function reanalyzeCinemaItem(
  vpsUrl: string,
  token: string,
  id: string
): Promise<{ ok: boolean; item?: CinemaMediaItem; error?: string }> {
  const cleanToken = token.trim();
  if (!cleanToken) return { ok: false, error: MISSING_TOKEN_ERROR };

  const base = normalizeVpsBaseUrl(vpsUrl);
  const { signal, cleanup } = createTimedSignal(ANALYSIS_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/media/items/${encodeURIComponent(id)}/reanalyze`, {
      method: 'POST',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : `Re-analysis failed (HTTP ${res.status})`,
      };
    }
    const item = normalizeMediaItem(data.item) ?? undefined;
    return { ok: true, item };
  } catch (err) {
    return { ok: false, error: formatFetchError(err, 'Network error re-analyzing item.') };
  } finally {
    cleanup();
  }
}

export async function syncCinemaTelegram(
  vpsUrl: string,
  token: string
): Promise<{ ok: boolean; started?: boolean; error?: string }> {
  const cleanToken = token.trim();
  if (!cleanToken) return { ok: false, error: MISSING_TOKEN_ERROR };

  const base = normalizeVpsBaseUrl(vpsUrl);
  const { signal, cleanup } = createTimedSignal(DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/media/sync-now`, {
      method: 'POST',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: typeof data?.error === 'string' ? data.error : `Telegram sync failed (HTTP ${res.status})`,
      };
    }
    return { ok: true, started: typeof data.started === 'boolean' ? data.started : true };
  } catch (err) {
    return { ok: false, error: formatFetchError(err, 'Network error triggering Telegram sync.') };
  } finally {
    cleanup();
  }
}

export async function fetchCinemaMediaBlobUrl(
  vpsUrl: string,
  token: string,
  id: string,
  kind: 'thumb' | 'video',
  externalSignal?: AbortSignal
): Promise<string | null> {
  const cleanToken = token.trim();
  if (!cleanToken || !id.trim()) return null;

  const base = normalizeVpsBaseUrl(vpsUrl);
  const { signal, cleanup } = createTimedSignal(BLOB_TIMEOUT_MS, externalSignal);
  try {
    const res = await fetch(`${base}/media/items/${encodeURIComponent(id)}/${kind}`, {
      method: 'GET',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal,
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

export function extractYouTubeEmbedUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/^m\./, '')
    .replace(/^music\./, '');
  let videoId = '';

  if (host === 'youtu.be') {
    videoId = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') ?? '';
    } else if (
      parsed.pathname.startsWith('/shorts/') ||
      parsed.pathname.startsWith('/embed/') ||
      parsed.pathname.startsWith('/live/')
    ) {
      videoId = parsed.pathname.split('/')[2] ?? '';
    }
  }

  if (!YOUTUBE_ID_RE.test(videoId)) return null;
  return `https://www.youtube-nocookie.com/embed/${videoId}`;
}

export function detectMediaPlatform(url: string): MediaPlatform {
  const trimmed = url.trim();
  if (!trimmed) return 'other';
  let host = '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'other';
    host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  } catch {
    return 'other';
  }
  if (
    host === 'instagram.com' ||
    host === 'instagr.am' ||
    host === 'ddinstagram.com' ||
    host === 'kkinstagram.com' ||
    host.endsWith('.instagram.com')
  ) {
    return 'instagram';
  }
  if (
    host === 'youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube.com')
  ) {
    return 'youtube';
  }
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    return 'tiktok';
  }
  return 'other';
}

function truncateText(text: string, maxLen: number): string {
  if (!text) return '';
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1).trimEnd()}…`;
}

export function formatMediaBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function prepareCinemaDownload(
  vpsUrl: string,
  token: string,
  payload: { itemId?: string; url?: string; format: CinemaDownloadFormat; title?: string },
  externalSignal?: AbortSignal
): Promise<CinemaDownloadResult> {
  const cleanToken = token.trim();
  if (!cleanToken) return { ok: false, error: MISSING_TOKEN_ERROR };

  const itemId = payload.itemId?.trim() || '';
  const url = payload.url?.trim() || '';
  if (!itemId && !url) {
    return { ok: false, error: 'Provide a saved item or valid URL to download.' };
  }

  const base = normalizeVpsBaseUrl(vpsUrl);
  const { signal, cleanup } = createTimedSignal(DOWNLOAD_PREPARE_TIMEOUT_MS, externalSignal);
  try {
    const res = await fetch(`${base}/media/download`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanToken}`,
      },
      body: JSON.stringify({
        format: payload.format,
        ...(itemId ? { itemId } : {}),
        ...(url ? { url } : {}),
        ...(payload.title?.trim() ? { title: payload.title.trim() } : {}),
      }),
      signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error:
          typeof data?.error === 'string'
            ? data.error
            : `Download failed (HTTP ${res.status}). Make sure your VPS telegram container is updated.`,
      };
    }

    const signedPath = typeof data.signedPath === 'string' ? data.signedPath : '';
    const downloadId = typeof data.downloadId === 'string' ? data.downloadId : '';
    const filename =
      typeof data.filename === 'string' && data.filename.trim()
        ? data.filename.trim()
        : `phoenix_media.${payload.format}`;
    const mimeType =
      typeof data.mimeType === 'string' && data.mimeType.trim()
        ? data.mimeType.trim()
        : payload.format === 'mp3'
          ? 'audio/mpeg'
          : 'video/mp4';
    const sizeBytes = typeof data.sizeBytes === 'number' && Number.isFinite(data.sizeBytes) ? data.sizeBytes : 0;
    const expiresAt = typeof data.expiresAt === 'string' ? data.expiresAt : '';

    if (!downloadId || !signedPath) {
      return { ok: false, error: 'VPS returned incomplete download metadata.' };
    }

    const signedUrl = signedPath.startsWith('http://') || signedPath.startsWith('https://')
      ? signedPath
      : `${base}${signedPath.startsWith('/') ? '' : '/'}${signedPath}`;

    return {
      ok: true,
      download: {
        downloadId,
        format: data.format === 'mp3' ? 'mp3' : 'mp4',
        filename,
        mimeType,
        sizeBytes,
        expiresAt,
        signedUrl,
        usedFallbackCache: Boolean(data.usedFallbackCache),
      },
    };
  } catch (err) {
    return { ok: false, error: formatFetchError(err, 'Network error preparing download.') };
  } finally {
    cleanup();
  }
}

export async function fetchCinemaDownloadFile(
  download: CinemaPreparedDownload,
  externalSignal?: AbortSignal
): Promise<File | null> {
  if (download.sizeBytes > MAX_IN_MEMORY_SHARE_BYTES) return null;
  const { signal, cleanup } = createTimedSignal(BLOB_TIMEOUT_MS, externalSignal);
  try {
    const res = await fetch(download.signedUrl, {
      method: 'GET',
      credentials: 'omit',
      signal,
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    return new File([blob], download.filename, { type: download.mimeType || blob.type });
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

export function canShareMediaFile(file: File | null): boolean {
  if (!file || typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export function triggerDirectDownload(signedUrl: string, filename: string): void {
  if (typeof document === 'undefined' || !signedUrl) return;
  const a = document.createElement('a');
  a.href = signedUrl;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
  }, 1500);
}

export function toLightweightMediaCard(item: CinemaMediaItem): ChatMediaCard {
  return {
    kind: 'cinema_media',
    item: {
      ...item,
      title: truncateText(item.title, 200),
      caption: truncateText(item.caption, 600),
      summary: truncateText(item.summary, 800),
      transcript: truncateText(item.transcript, 1000),
      saveReason: truncateText(item.saveReason, 500),
      userNote: truncateText(item.userNote, 500),
      tags: item.tags.slice(0, 12),
    },
  };
}
