import { DEFAULT_GEMINI_MODEL } from './gemini';

const DEFAULT_WORKER_URL = 'https://phoenix-push.muhannedausama-us.workers.dev';
const YOUTUBE_VIDEO_FALLBACK_MODEL = 'gemini-3.8-flash';
export const DEFAULT_VPS_SANDBOX_URL = 'https://158.158.106.124.sslip.io';

export function normalizeYouTubeUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  let videoId = '';

  if (host === 'youtu.be') {
    videoId = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
  } else if (host === 'youtube.com') {
    if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') ?? '';
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2] ?? '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2] ?? '';
    } else if (parsed.pathname.startsWith('/live/')) {
      videoId = parsed.pathname.split('/')[2] ?? '';
    }
  }

  if (!/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
    return null;
  }
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export async function watchYouTubeVideoWithGemini(params: {
  url: string;
  question?: string;
  apiKey: string;
  model?: string;
}): Promise<{ ok: boolean; normalizedUrl?: string; analysis?: string; error?: string }> {
  const normalizedUrl = normalizeYouTubeUrl(params.url);
  if (!normalizedUrl) {
    return {
      ok: false,
      error:
        'Only YouTube video URLs (youtube.com/watch, youtu.be, youtube.com/shorts) are supported natively in the browser sandbox.',
    };
  }

  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    return { ok: false, error: 'Missing Gemini API key.' };
  }

  const prompt =
    params.question?.trim() ||
    'Watch this video carefully (both visuals and audio). Provide a concise, structured summary of the key points, any formulas/code/steps shown on screen, timestamps of important sections, and actionable takeaways.';

  const attemptModel = async (modelName: string) => {
    const safeModel = modelName.replace(/[^a-zA-Z0-9._-]/g, '') || YOUTUBE_VIDEO_FALLBACK_MODEL;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`;
    return fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { fileData: { fileUri: normalizedUrl } },
              { text: prompt },
            ],
          },
        ],
        generationConfig: { temperature: 0.35 },
      }),
    });
  };

  try {
    const primaryModel = params.model || DEFAULT_GEMINI_MODEL;
    let res = await attemptModel(primaryModel);
    if (!res.ok && primaryModel !== YOUTUBE_VIDEO_FALLBACK_MODEL) {
      res = await attemptModel(YOUTUBE_VIDEO_FALLBACK_MODEL);
    }

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      return {
        ok: false,
        normalizedUrl,
        error: `Gemini video watch failed (${res.status}): ${errTxt.slice(0, 160) || res.statusText}`,
      };
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() ?? '';

    if (!text) {
      return { ok: false, normalizedUrl, error: 'Gemini returned an empty video analysis.' };
    }

    return { ok: true, normalizedUrl, analysis: text.slice(0, 10_000) };
  } catch (err) {
    return {
      ok: false,
      normalizedUrl,
      error: err instanceof Error ? err.message : 'Failed to watch YouTube video.',
    };
  }
}

export async function visitWebsiteViaWorker(
  rawUrl: string,
  workerUrl?: string
): Promise<{ ok: boolean; url?: string; title?: string; text?: string; error?: string }> {
  const target = rawUrl.trim();
  if (!/^https?:\/\//i.test(target)) {
    return { ok: false, error: 'URL must start with http:// or https://' };
  }

  const base = (workerUrl?.trim() || DEFAULT_WORKER_URL).replace(/\/+$/, '');
  const endpoint = `${base}/ai/fetch?url=${encodeURIComponent(target)}`;

  try {
    const res = await fetch(endpoint, { credentials: 'omit' });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      url?: string;
      title?: string;
      text?: string;
      error?: string;
    } | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || `Failed to fetch site (HTTP ${res.status})`,
      };
    }

    return {
      ok: true,
      url: data.url || target,
      title: data.title || target,
      text: (data.text || '').slice(0, 10_000),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error visiting website.',
    };
  }
}

export interface JsSandboxResult {
  ok: boolean;
  result?: string;
  logs: string[];
  durationMs: number;
  error?: string;
}

export function runJsInSandbox(code: string, timeoutMs = 3000): Promise<JsSandboxResult> {
  const start = performance.now();

  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') {
    return Promise.resolve({
      ok: false,
      logs: [],
      durationMs: 0,
      error: 'Web Worker sandbox is unavailable in this environment.',
    });
  }

  const workerSource = `
    'use strict';
    const logs = [];
    const safeStringify = (val) => {
      if (typeof val === 'string') return val;
      try { return JSON.stringify(val); } catch { return String(val); }
    };
    const sandboxConsole = {
      log: (...args) => logs.push(args.map(safeStringify).join(' ')),
      warn: (...args) => logs.push('[warn] ' + args.map(safeStringify).join(' ')),
      error: (...args) => logs.push('[err] ' + args.map(safeStringify).join(' ')),
    };
    self.onmessage = async (e) => {
      const src = String(e.data || '');
      try {
        // Shadow network & worker APIs inside the executed snippet
        const fn = new Function(
          'console', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts',
          '"use strict";\\n' + src
        );
        const out = await fn(sandboxConsole, undefined, undefined, undefined, undefined, undefined);
        self.postMessage({
          ok: true,
          result: out === undefined ? '' : safeStringify(out),
          logs: logs.slice(0, 40),
        });
      } catch (err) {
        self.postMessage({
          ok: false,
          error: err && err.message ? String(err.message) : String(err),
          logs: logs.slice(0, 40),
        });
      }
    };
  `;

  return new Promise((resolve) => {
    const blob = new Blob([workerSource], { type: 'application/javascript' });
    const blobUrl = URL.createObjectURL(blob);
    const worker = new Worker(blobUrl);
    let settled = false;

    const finish = (res: JsSandboxResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(blobUrl);
      resolve(res);
    };

    const timer = setTimeout(() => {
      finish({
        ok: false,
        logs: [],
        durationMs: Math.round(performance.now() - start),
        error: `Sandbox timed out after ${timeoutMs}ms (possible infinite loop).`,
      });
    }, timeoutMs);

    worker.onmessage = (e) => {
      const payload = e.data as { ok?: boolean; result?: string; logs?: string[]; error?: string };
      finish({
        ok: Boolean(payload?.ok),
        result: typeof payload?.result === 'string' ? payload.result.slice(0, 4000) : '',
        logs: Array.isArray(payload?.logs) ? payload.logs.map(String) : [],
        durationMs: Math.round(performance.now() - start),
        error: payload?.error,
      });
    };

    worker.onerror = (e) => {
      finish({
        ok: false,
        logs: [],
        durationMs: Math.round(performance.now() - start),
        error: e.message || 'Sandbox runtime error.',
      });
    };

    worker.postMessage(code);
  });
}

export type VpsSandboxLanguage = 'python' | 'node' | 'bash' | 'java';

export interface VpsSandboxResult {
  ok: boolean;
  language: VpsSandboxLanguage;
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
  error?: string;
}

export interface VpsHealthResult {
  ok: boolean;
  service?: string;
  languages?: string[];
  uptimeSec?: number;
  error?: string;
}

export function normalizeVpsBaseUrl(rawUrl?: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return DEFAULT_VPS_SANDBOX_URL;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withProto.replace(/\/+$/, '');
}

export async function checkVpsSandboxHealth(vpsUrl?: string): Promise<VpsHealthResult> {
  const base = normalizeVpsBaseUrl(vpsUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${base}/health`, {
      method: 'GET',
      credentials: 'omit',
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      service?: string;
      languages?: string[];
      uptimeSec?: number;
      error?: string;
    } | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || `VPS health check failed (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      service: data.service,
      languages: Array.isArray(data.languages) ? data.languages : [],
      uptimeSec: typeof data.uptimeSec === 'number' ? data.uptimeSec : 0,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Timed out connecting to VPS (check port 443 / Caddy).'
          : err instanceof Error
            ? err.message
            : 'Network error reaching VPS.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runCodeInVpsSandbox(params: {
  vpsUrl?: string;
  vpsToken: string;
  language: VpsSandboxLanguage;
  code: string;
  timeoutMs?: number;
}): Promise<VpsSandboxResult> {
  const token = params.vpsToken.trim();
  if (!token) {
    return {
      ok: false,
      language: params.language,
      exitCode: -1,
      stdout: '',
      stderr: '',
      timedOut: false,
      durationMs: 0,
      error: 'VPS Sandbox token is not configured yet. Add it in Settings → VPS Sandbox.',
    };
  }

  const base = normalizeVpsBaseUrl(params.vpsUrl);
  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 12_000, 1000), 20_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs + 5000);
  const start = performance.now();

  try {
    const res = await fetch(`${base}/sandbox/run`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        language: params.language,
        code: params.code,
        timeoutMs,
      }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => null)) as Partial<VpsSandboxResult> | null;
    if (!res.ok || !data) {
      return {
        ok: false,
        language: params.language,
        exitCode: -1,
        stdout: '',
        stderr: '',
        timedOut: false,
        durationMs: Math.round(performance.now() - start),
        error: data?.error || `VPS Sandbox HTTP ${res.status}`,
      };
    }

    return {
      ok: Boolean(data.ok),
      language: params.language,
      exitCode: typeof data.exitCode === 'number' ? data.exitCode : -1,
      stdout: typeof data.stdout === 'string' ? data.stdout.slice(0, 10_000) : '',
      stderr: typeof data.stderr === 'string' ? data.stderr.slice(0, 6_000) : '',
      timedOut: Boolean(data.timedOut),
      durationMs:
        typeof data.durationMs === 'number' ? data.durationMs : Math.round(performance.now() - start),
      error: data.error,
    };
  } catch (err) {
    return {
      ok: false,
      language: params.language,
      exitCode: -1,
      stdout: '',
      stderr: '',
      timedOut: err instanceof Error && err.name === 'AbortError',
      durationMs: Math.round(performance.now() - start),
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'VPS Sandbox request timed out.'
          : err instanceof Error
            ? err.message
            : 'Network error calling VPS Sandbox.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface VpsMoodleStatus {
  ok: boolean;
  filesIndexed?: number;
  totalChunks?: number;
  courses?: Record<string, number>;
  syncing?: boolean;
  lastSyncAt?: string | null;
  lastError?: string | null;
  error?: string;
}

export interface VpsMoodleSlideHit {
  courseCode: string;
  courseName: string;
  title: string;
  section: string;
  location: string;
  excerpt: string;
  fileUrl: string;
}

export interface VpsMoodleSearchResult {
  ok: boolean;
  query: string;
  course?: string | null;
  count: number;
  filesIndexed?: number;
  hits: VpsMoodleSlideHit[];
  error?: string;
}

export async function getVpsMoodleStatus(vpsUrl?: string): Promise<VpsMoodleStatus> {
  const base = normalizeVpsBaseUrl(vpsUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${base}/moodle/health`, {
      method: 'GET',
      credentials: 'omit',
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as VpsMoodleStatus | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Moodle Indexer HTTP ${res.status}` };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Moodle Slide Indexer.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function triggerVpsMoodleSync(params: {
  vpsUrl?: string;
  vpsToken: string;
}): Promise<VpsMoodleStatus> {
  const token = params.vpsToken.trim();
  if (!token) {
    return { ok: false, error: 'Missing VPS Token in Settings.' };
  }
  const base = normalizeVpsBaseUrl(params.vpsUrl);
  try {
    const res = await fetch(`${base}/moodle/sync-now`, {
      method: 'POST',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => null)) as VpsMoodleStatus | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Sync request failed (HTTP ${res.status})` };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error triggering Moodle sync.',
    };
  }
}

export async function searchVpsMoodleSlides(params: {
  vpsUrl?: string;
  vpsToken: string;
  query: string;
  course?: string;
  limit?: number;
}): Promise<VpsMoodleSearchResult> {
  const token = params.vpsToken.trim();
  const query = params.query.trim();
  if (!token) {
    return {
      ok: false,
      query,
      count: 0,
      hits: [],
      error: 'VPS Token is not configured yet. Add it in Settings → AI Code Sandbox (phoenix-vm).',
    };
  }
  if (!query) {
    return { ok: false, query, count: 0, hits: [], error: 'Missing search query.' };
  }
  const base = normalizeVpsBaseUrl(params.vpsUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(`${base}/moodle/search`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        query,
        course: params.course?.trim() || '',
        limit: params.limit ?? 8,
      }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as Partial<VpsMoodleSearchResult> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        query,
        count: 0,
        hits: [],
        error: data?.error || `Slide search failed (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      query,
      course: data.course ?? null,
      count: typeof data.count === 'number' ? data.count : 0,
      filesIndexed: data.filesIndexed,
      hits: Array.isArray(data.hits) ? data.hits : [],
    };
  } catch (err) {
    return {
      ok: false,
      query,
      count: 0,
      hits: [],
      error: err instanceof Error ? err.message : 'Network error searching Moodle slides.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface SavedIgLink {
  shortcode: string;
  url: string;
  creator: string;
  title: string;
  caption: string;
  user_note: string;
  category: string;
  tags: string;
  saved_at: string;
}

export interface VpsTelegramSearchResult {
  ok: boolean;
  loggedIn?: boolean;
  totalLinks?: number;
  categories?: Record<string, number>;
  count: number;
  links: SavedIgLink[];
  error?: string;
}

export async function searchVpsTelegramIgLinks(params: {
  vpsUrl?: string;
  vpsToken: string;
  query?: string;
  category?: string;
  limit?: number;
}): Promise<VpsTelegramSearchResult> {
  const token = params.vpsToken.trim();
  if (!token) {
    return {
      ok: false,
      count: 0,
      links: [],
      error: 'VPS Token is not configured yet. Add it in Settings → AI Code Sandbox (phoenix-vm).',
    };
  }
  const base = normalizeVpsBaseUrl(params.vpsUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(`${base}/telegram/search`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        query: params.query?.trim() || '',
        category: params.category?.trim() || '',
        limit: params.limit ?? 15,
      }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as Partial<VpsTelegramSearchResult> | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        count: 0,
        links: [],
        error: data?.error || `Telegram IG search failed (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      loggedIn: data.loggedIn,
      totalLinks: data.totalLinks,
      categories: data.categories,
      count: typeof data.count === 'number' ? data.count : 0,
      links: Array.isArray(data.links) ? data.links : [],
    };
  } catch (err) {
    return {
      ok: false,
      count: 0,
      links: [],
      error: err instanceof Error ? err.message : 'Network error searching Telegram IG links.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function triggerVpsTelegramSync(params: {
  vpsUrl?: string;
  vpsToken: string;
}): Promise<{ ok: boolean; loggedIn?: boolean; totalLinks?: number; error?: string }> {
  const token = params.vpsToken.trim();
  if (!token) return { ok: false, error: 'Missing VPS Token.' };
  const base = normalizeVpsBaseUrl(params.vpsUrl);
  try {
    const res = await fetch(`${base}/telegram/sync-now`, {
      method: 'POST',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      loggedIn?: boolean;
      totalLinks?: number;
      error?: string;
    } | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Telegram sync failed (HTTP ${res.status})` };
    }
    return { ok: true, loggedIn: data.loggedIn, totalLinks: data.totalLinks };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error triggering Telegram sync.' };
  }
}



