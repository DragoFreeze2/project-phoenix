import { getDiagLog } from './errorLogger';

const DEFAULT_WORKER_URL = 'https://phoenix-push.muhannedausama-us.workers.dev';

export interface DevTicketPayload {
  workerUrl?: string;
  title: string;
  userFeedback: string;
  aiSummary: string;
  includeScreenshot?: boolean;
  attachedScreenshotDataUrl?: string | null;
}

export interface DevTicketResponse {
  ok: boolean;
  id?: string;
  hasScreenshot?: boolean;
  issueNumber?: number | null;
  issueUrl?: string | null;
  error?: string;
}

export function collectAppDevContext(): Record<string, unknown> {
  const activeSheet = document.querySelector('[data-building]:not(.modal-card)') as HTMLElement | null;
  const openBuilding = activeSheet?.getAttribute('data-building') || 'city-3d';
  const heading = activeSheet?.querySelector('h1, h2')?.textContent?.trim() || '';

  const recentErrors = getDiagLog()
    .slice(-8)
    .map((e) => `[${e.level}] ${e.scope}: ${e.message}${e.detail ? ` (${e.detail.slice(0, 120)})` : ''}`);

  return {
    url: typeof window !== 'undefined' ? window.location.href : '',
    openBuilding,
    heading,
    viewport:
      typeof window !== 'undefined'
        ? `${window.innerWidth}x${window.innerHeight} (dpr ${window.devicePixelRatio || 1})`
        : '',
    orientation:
      typeof window !== 'undefined' && window.innerWidth > window.innerHeight
        ? 'landscape'
        : 'portrait',
    standalone:
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(display-mode: standalone)').matches ||
        Boolean((navigator as { standalone?: boolean }).standalone)),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : '',
    recentLogs: recentErrors,
  };
}

export async function captureAppScreenshot(): Promise<string | null> {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  try {
    const html2canvasModule = await import('html2canvas');
    const html2canvas = html2canvasModule.default ?? html2canvasModule;

    const canvas = await html2canvas(document.body, {
      backgroundColor: '#000000',
      useCORS: true,
      allowTaint: false,
      logging: false,
      scale: Math.min(1.5, window.devicePixelRatio || 1),
      width: window.innerWidth,
      height: window.innerHeight,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      ignoreElements: (el) => {
        if (!(el instanceof HTMLElement)) return false;
        // Skip the Phoenix AI chat modal overlay so we capture the actual app screen behind it
        if (el.classList.contains('modal-overlay')) return true;
        return false;
      },
    });

    const jpeg = canvas.toDataURL('image/jpeg', 0.72);
    if (jpeg.length <= 2_000_000) return jpeg;

    // Fallback lower quality if huge desktop viewport
    const smaller = canvas.toDataURL('image/jpeg', 0.5);
    return smaller.length <= 2_000_000 ? smaller : null;
  } catch {
    return null;
  }
}

function normalizeWorkerBaseUrl(raw?: string): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_WORKER_URL;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_WORKER_URL;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return DEFAULT_WORKER_URL;
  }
}

export async function sendDevTicketToWorker(
  payload: DevTicketPayload
): Promise<DevTicketResponse> {
  const base = normalizeWorkerBaseUrl(payload.workerUrl);
  const context = collectAppDevContext();

  let screenshotDataUrl: string | null = payload.attachedScreenshotDataUrl || null;
  if (!screenshotDataUrl && payload.includeScreenshot !== false) {
    screenshotDataUrl = await captureAppScreenshot();
  }

  try {
    const res = await fetch(`${base}/dev/inbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: payload.title,
        userFeedback: payload.userFeedback,
        aiSummary: payload.aiSummary,
        context,
        screenshotDataUrl,
      }),
    });

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      id?: string;
      hasScreenshot?: boolean;
      issueNumber?: number | null;
      issueUrl?: string | null;
      error?: string;
    } | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || `Dev Inbox HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      id: data.id,
      hasScreenshot: Boolean(data.hasScreenshot),
      issueNumber: data.issueNumber ?? null,
      issueUrl: data.issueUrl ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to reach Dev Inbox.',
    };
  }
}

export interface DevInboxTicketSummary {
  id: string;
  title: string;
  createdAt: string;
  hasScreenshot: boolean;
  issueUrl?: string | null;
}

export async function checkDevInboxOnWorker(workerUrl?: string): Promise<{
  ok: boolean;
  count: number;
  items: DevInboxTicketSummary[];
  error?: string;
}> {
  const base = normalizeWorkerBaseUrl(workerUrl);
  try {
    const res = await fetch(`${base}/dev/inbox`, { method: 'GET', credentials: 'omit' });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      count?: number;
      items?: Array<{
        id?: string;
        title?: string;
        createdAt?: string;
        hasScreenshot?: boolean;
        issueUrl?: string | null;
      }>;
      error?: string;
    } | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        count: 0,
        items: [],
        error: data?.error || `Dev Inbox HTTP ${res.status}`,
      };
    }

    const items = Array.isArray(data.items)
      ? data.items.map((t) => ({
          id: String(t.id ?? ''),
          title: String(t.title ?? 'Feedback'),
          createdAt: String(t.createdAt ?? ''),
          hasScreenshot: Boolean(t.hasScreenshot),
          issueUrl: t.issueUrl ?? null,
        }))
      : [];

    return {
      ok: true,
      count: typeof data.count === 'number' ? data.count : items.length,
      items,
    };
  } catch (err) {
    return {
      ok: false,
      count: 0,
      items: [],
      error: err instanceof Error ? err.message : 'Failed to check Dev Inbox.',
    };
  }
}

