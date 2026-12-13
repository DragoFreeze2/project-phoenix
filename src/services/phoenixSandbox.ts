import { DEFAULT_GEMINI_MODEL } from './gemini';

const DEFAULT_WORKER_URL = 'https://phoenix-push.muhannedausama-us.workers.dev';
const YOUTUBE_VIDEO_FALLBACK_MODEL = 'gemini-2.5-flash';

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
