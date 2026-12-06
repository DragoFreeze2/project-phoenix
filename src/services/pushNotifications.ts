import type { PrayerSettings } from '../types/phoenix';
import { sanitizeHttpUrl } from '../utils/safety.ts';
import { logDiag } from './errorLogger.ts';
import { computePrayerSchedule } from './prayers.ts';

export const PHOENIX_VAPID_PUBLIC_KEY =
  'BI2zSMuq17UQItZExqmBF3E9iu_Auwf4H1zE4_kA7V3fomZvjo0bzrhvgUntT1hLWEFvzlGiGpJ56K9RxuGCqO8';

export type PushSupportStatus = 'supported' | 'needs-homescreen' | 'unsupported';

export interface PrayerPushEvent {
  id: string;
  fireAtMs: number;
  title: string;
  body: string;
  tag: string;
  url: string;
}

function normalizeWorkerUrl(workerUrl: string): string {
  const safe = sanitizeHttpUrl(workerUrl);
  return safe ? safe.replace(/\/+$/, '') : '';
}

async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const text = (await response.text()).trim();
    if (!text) return fallback;
    try {
      const parsed = JSON.parse(text) as { error?: unknown; message?: unknown; statusText?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) return parsed.error.trim();
      if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim();
      if (typeof parsed.statusText === 'string' && parsed.statusText.trim()) return parsed.statusText.trim();
    } catch {
      // Plain text error body
    }
    return text.slice(0, 140);
  } catch {
    return fallback;
  }
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function getPushSupportStatus(): PushSupportStatus {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'unsupported';
  }

  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const navWithStandalone = navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    navWithStandalone.standalone === true;

  if (isIos && !isStandalone) {
    return 'needs-homescreen';
  }

  if (
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return 'unsupported';
  }

  return 'supported';
}

export function buildUpcomingPrayerPushEvents(
  prayerSettings: PrayerSettings,
  days = 14
): PrayerPushEvent[] {
  const now = Date.now();
  const baseDay = new Date(now);
  const city = prayerSettings.cityLabel.split(',')[0].trim() || 'Erbil';
  const totalDays = Math.max(1, Math.floor(days));
  const events: PrayerPushEvent[] = [];

  for (let i = 0; i < totalDays; i += 1) {
    const dayDate = new Date(baseDay);
    dayDate.setDate(dayDate.getDate() + i);
    const schedule = computePrayerSchedule(prayerSettings, dayDate);
    const obligatory = schedule.prayers.filter((p) => p.isObligatory);

    for (const p of obligatory) {
      const prayerMs = p.adjustedTime.getTime();
      const headsUpMs = prayerMs - 10 * 60_000;
      const dateStamp = p.adjustedTime.toISOString().slice(0, 10);

      if (headsUpMs > now) {
        events.push({
          id: `phoenix-${p.key}-10m-${dateStamp}`,
          fireAtMs: headsUpMs,
          title: `${p.label} in 10 min`,
          body: `${p.adjustedTimeFormatted} · ${city}`,
          tag: `phoenix-prayer-${p.key}-pre`,
          url: './',
        });
      }

      if (prayerMs > now) {
        events.push({
          id: `phoenix-${p.key}-at-${dateStamp}`,
          fireAtMs: prayerMs,
          title: `${p.label} · ${p.adjustedTimeFormatted}`,
          body: `Time for ${p.label} prayer (${city})`,
          tag: `phoenix-prayer-${p.key}`,
          url: './',
        });
      }
    }
  }

  events.sort((a, b) => a.fireAtMs - b.fireAtMs);
  return events;
}

export async function subscribeAndSyncPrayerPush(
  workerUrl: string,
  prayerSettings: PrayerSettings
): Promise<{ ok: boolean; message: string; eventCount?: number }> {
  const status = getPushSupportStatus();
  if (status === 'needs-homescreen') {
    logDiag('push', 'warn', 'Push setup blocked: Home Screen install required on iOS');
    return {
      ok: false,
      message: 'Open Project Phoenix from your iPhone Home Screen (Share → Add to Home Screen) to enable Push.',
    };
  }
  if (status === 'unsupported') {
    logDiag('push', 'warn', 'Push setup blocked: Web Push unsupported in this browser');
    return {
      ok: false,
      message: 'Web Push notifications are not supported in this browser.',
    };
  }

  const cleanUrl = normalizeWorkerUrl(workerUrl);
  if (!cleanUrl) {
    logDiag('push', 'warn', 'Push subscribe skipped: invalid Push Worker URL');
    return {
      ok: false,
      message: 'Enter a valid Push Worker URL (https://…).',
    };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      logDiag('push', 'warn', `Notification permission ${permission}`);
      return {
        ok: false,
        message:
          permission === 'denied'
            ? 'Notification permission denied. Enable notifications in iOS/browser Settings.'
            : 'Notification permission was dismissed.',
      };
    }
    logDiag('push', 'info', 'Notification permission granted');

    const reg = await navigator.serviceWorker.ready;
    const expectedKey = urlBase64ToUint8Array(PHOENIX_VAPID_PUBLIC_KEY);
    let sub = await reg.pushManager.getSubscription();
    if (sub) {
      const existingKeyBuf = sub.options?.applicationServerKey;
      let keyMatches = false;
      if (existingKeyBuf && existingKeyBuf.byteLength === expectedKey.byteLength) {
        const existingBytes = new Uint8Array(existingKeyBuf);
        keyMatches = existingBytes.every((b, idx) => b === expectedKey[idx]);
      }
      if (!keyMatches) {
        logDiag('push', 'info', 'Rotating push subscription to match updated VAPID key');
        await sub.unsubscribe().catch(() => false);
        sub = null;
      }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedKey,
      });
    }

    const events = buildUpcomingPrayerPushEvents(prayerSettings, 14);
    const endpoint = `${cleanUrl}/subscribe`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON(), events }),
    });

    if (!response.ok) {
      const errMsg = await readErrorMessage(
        response,
        `Push Worker returned HTTP ${response.status}.`
      );
      logDiag('push', 'error', `POST ${endpoint} -> HTTP ${response.status}`, errMsg);
      return { ok: false, message: errMsg };
    }

    logDiag(
      'push',
      'info',
      `POST ${endpoint} -> HTTP ${response.status}`,
      `Synced ${events.length} prayer alert events`
    );
    return {
      ok: true,
      message: 'Synced · 14 days of prayer alerts active',
      eventCount: events.length,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Failed to subscribe for push notifications.';
    logDiag('push', 'error', `POST ${cleanUrl}/subscribe failed`, errMsg);
    return {
      ok: false,
      message: errMsg,
    };
  }
}

export async function syncPrayerPushSchedule(
  workerUrl: string,
  prayerSettings: PrayerSettings
): Promise<boolean> {
  if (getPushSupportStatus() !== 'supported') return false;
  if (Notification.permission !== 'granted') return false;

  const cleanUrl = normalizeWorkerUrl(workerUrl);
  if (!cleanUrl) return false;

  const endpoint = `${cleanUrl}/subscribe`;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return false;

    const events = buildUpcomingPrayerPushEvents(prayerSettings, 14);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON(), events }),
    });
    if (!response.ok) {
      const errMsg = await readErrorMessage(response, `HTTP ${response.status}`);
      logDiag('push', 'error', `POST ${endpoint} (auto-sync) -> HTTP ${response.status}`, errMsg);
      return false;
    }
    logDiag(
      'push',
      'info',
      `POST ${endpoint} (auto-sync) -> HTTP ${response.status}`,
      `Synced ${events.length} prayer alert events`
    );
    return true;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    logDiag('push', 'error', `POST ${endpoint} (auto-sync) failed`, errMsg);
    return false;
  }
}

export async function sendTestPrayerPush(
  workerUrl: string
): Promise<{ ok: boolean; message: string }> {
  const cleanUrl = normalizeWorkerUrl(workerUrl);
  if (!cleanUrl) {
    logDiag('push', 'warn', 'Test push skipped: invalid Push Worker URL');
    return {
      ok: false,
      message: 'Enter a valid Push Worker URL (https://…).',
    };
  }

  const endpoint = `${cleanUrl}/test`;
  try {
    let sub: PushSubscription | null = null;
    if (getPushSupportStatus() === 'supported') {
      const reg = await navigator.serviceWorker.ready;
      sub = await reg.pushManager.getSubscription();
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      ...(sub
        ? {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subscription: sub.toJSON() }),
          }
        : {}),
    });

    if (!response.ok) {
      const errMsg = await readErrorMessage(
        response,
        `Push Worker returned HTTP ${response.status}.`
      );
      logDiag('push', 'error', `POST ${endpoint} -> HTTP ${response.status}`, errMsg);
      return { ok: false, message: errMsg };
    }

    try {
      const data = (await response.json()) as {
        ok?: unknown;
        status?: unknown;
        statusText?: unknown;
        error?: unknown;
      };
      if (data && data.ok === false) {
        const detail =
          (typeof data.error === 'string' && data.error.trim()) ||
          (typeof data.statusText === 'string' && data.statusText.trim()) ||
          `Push delivery failed (status ${String(data.status ?? 'unknown')}).`;
        logDiag('push', 'error', `POST ${endpoint} delivery failed (HTTP ${response.status})`, detail);
        return { ok: false, message: detail };
      }
    } catch {
      // Non-JSON 200 response
    }

    logDiag('push', 'info', `POST ${endpoint} -> HTTP ${response.status}`, 'Test push accepted by Worker');
    return {
      ok: true,
      message: 'Test notification sent — check your iPhone lock screen.',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Failed to send test push notification.';
    logDiag('push', 'error', `POST ${endpoint} failed`, errMsg);
    return {
      ok: false,
      message: errMsg,
    };
  }
}

export interface WorkerHealthDay {
  date: string;
  steps?: number;
  weightKg?: number;
  bodyFatPct?: number;
  activeKcal?: number;
  updatedAt: number;
}

const HEALTH_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function readFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export async function fetchWorkerHealthData(
  workerUrl: string
): Promise<{ ok: boolean; updatedAt: number; days: Record<string, WorkerHealthDay> } | null> {
  const cleanUrl = normalizeWorkerUrl(workerUrl);
  if (!cleanUrl) {
    logDiag('health-sync', 'warn', 'Worker health fetch skipped: invalid Push Worker URL');
    return null;
  }

  const endpoint = `${cleanUrl}/health`;
  try {
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      const errMsg = await readErrorMessage(response, `Worker /health returned HTTP ${response.status}`);
      logDiag('health-sync', 'error', `GET ${endpoint} -> HTTP ${response.status}`, errMsg);
      return null;
    }

    const raw: unknown = await response.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      logDiag('health-sync', 'error', `GET ${endpoint} -> HTTP ${response.status} invalid JSON object`);
      return null;
    }

    const record = raw as { ok?: unknown; updatedAt?: unknown; days?: unknown };
    if (record.ok !== true || !record.days || typeof record.days !== 'object' || Array.isArray(record.days)) {
      logDiag('health-sync', 'error', `GET ${endpoint} -> HTTP ${response.status} unexpected JSON payload`);
      return null;
    }

    const days: Record<string, WorkerHealthDay> = {};
    for (const [key, entry] of Object.entries(record.days as Record<string, unknown>)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const d = entry as Record<string, unknown>;
      const dateStr = typeof d.date === 'string' && HEALTH_DATE_RE.test(d.date) ? d.date : key;
      if (!HEALTH_DATE_RE.test(dateStr)) continue;

      const updatedAt = readFiniteNumber(d.updatedAt) ?? 0;
      const steps = readFiniteNumber(d.steps);
      const weightKg = readFiniteNumber(d.weightKg);
      const bodyFatPct = readFiniteNumber(d.bodyFatPct);
      const activeKcal = readFiniteNumber(d.activeKcal);

      days[dateStr] = {
        date: dateStr,
        ...(steps !== undefined ? { steps } : {}),
        ...(weightKg !== undefined ? { weightKg } : {}),
        ...(bodyFatPct !== undefined ? { bodyFatPct } : {}),
        ...(activeKcal !== undefined ? { activeKcal } : {}),
        updatedAt,
      };
    }

    const dayCount = Object.keys(days).length;
    logDiag('health-sync', 'info', `GET ${endpoint} -> HTTP ${response.status}`, `Returned ${dayCount} day(s)`);

    return {
      ok: true,
      updatedAt: readFiniteNumber(record.updatedAt) ?? 0,
      days,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    logDiag('health-sync', 'error', `GET ${endpoint} failed`, errMsg);
    return null;
  }
}
