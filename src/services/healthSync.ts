import type { BodyMeasurement, CardioEntry, PhoenixState } from '../types/phoenix';
import { clampNumber, newId, sanitizeHttpUrl } from '../utils/safety.ts';
import { getTodayKey } from '../store/initialState.ts';

export interface HealthSyncPayload {
  date?: string; // YYYY-MM-DD
  weightKg?: number;
  bodyFatPct?: number;
  waistCm?: number;
  steps?: number;
  cardioActivity?: string;
  cardioMinutes?: number;
  cardioSeconds?: number;
  cardioDistanceKm?: number;
  source?: 'apple-health' | 'casio-gbdh2000' | 'strava';
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseFinite(raw: string | null | undefined): number | undefined {
  if (raw == null || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Parses Apple Health iOS Shortcut auto-sync query params on app launch:
 * e.g. ?health_sync=1&weight=76.2&bf=24.5&steps=8420&walk_min=30&walk_km=2.4&date=2026-11-29
 */
export function parseHealthSyncFromUrl(search: string): HealthSyncPayload | null {
  const params = new URLSearchParams(search);
  const hasSyncFlag = params.get('health_sync') === '1' || params.has('weight') || params.has('bf') || params.has('steps');
  if (!hasSyncFlag) return null;

  // Support compact JSON payload (?health_json={...}) as well as flat query params
  const jsonRaw = params.get('health_json');
  if (jsonRaw) {
    try {
      const parsed = JSON.parse(jsonRaw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const d = typeof parsed.date === 'string' && DATE_RE.test(parsed.date) ? parsed.date : undefined;
        return {
          date: d,
          weightKg: typeof parsed.weightKg === 'number' ? parsed.weightKg : parseFinite(String(parsed.weight ?? '')),
          bodyFatPct: typeof parsed.bodyFatPct === 'number' ? parsed.bodyFatPct : parseFinite(String(parsed.bf ?? '')),
          waistCm: typeof parsed.waistCm === 'number' ? parsed.waistCm : undefined,
          steps: typeof parsed.steps === 'number' ? parsed.steps : undefined,
          cardioActivity: typeof parsed.cardioActivity === 'string' ? parsed.cardioActivity : 'Walking',
          cardioMinutes: typeof parsed.cardioMinutes === 'number' ? parsed.cardioMinutes : undefined,
          cardioDistanceKm: typeof parsed.cardioDistanceKm === 'number' ? parsed.cardioDistanceKm : undefined,
          source: 'apple-health',
        };
      }
    } catch {
      // Fall through to flat query params
    }
  }

  const rawDate = params.get('date');
  const date = rawDate && DATE_RE.test(rawDate) ? rawDate : undefined;
  const weightKg = parseFinite(params.get('weight') ?? params.get('weightKg'));
  const bodyFatPct = parseFinite(params.get('bf') ?? params.get('bodyFatPct') ?? params.get('bodyfat'));
  const waistCm = parseFinite(params.get('waist') ?? params.get('waistCm'));
  const steps = parseFinite(params.get('steps'));
  const cardioMinutes = parseFinite(params.get('walk_min') ?? params.get('cardio_min'));
  const cardioSeconds = parseFinite(params.get('walk_sec') ?? params.get('cardio_sec'));
  const cardioDistanceKm = parseFinite(params.get('walk_km') ?? params.get('cardio_km'));
  const cardioActivity = (params.get('activity') || 'Walking').trim() || 'Walking';

  if (
    weightKg === undefined &&
    bodyFatPct === undefined &&
    waistCm === undefined &&
    steps === undefined &&
    cardioMinutes === undefined &&
    cardioSeconds === undefined
  ) {
    return null;
  }

  return {
    date,
    weightKg,
    bodyFatPct,
    waistCm,
    steps,
    cardioActivity,
    cardioMinutes,
    cardioSeconds,
    cardioDistanceKm,
    source: 'apple-health',
  };
}

/**
 * Merges a synced Apple Health / Eufy / Casio / Strava payload into PhoenixState cleanly (metric-only).
 */
export function applyHealthSyncPayload(
  prev: PhoenixState,
  payload: HealthSyncPayload
): { next: PhoenixState; summary: string } {
  const date = payload.date && DATE_RE.test(payload.date) ? payload.date : getTodayKey();
  const parts: string[] = [];

  let nextMeasurements = prev.measurements;
  if (payload.weightKg !== undefined || payload.bodyFatPct !== undefined || payload.waistCm !== undefined) {
    const weightKg =
      payload.weightKg !== undefined ? Number(clampNumber(payload.weightKg, 25, 300, 75).toFixed(1)) : undefined;
    const bodyFatPct =
      payload.bodyFatPct !== undefined ? Number(clampNumber(payload.bodyFatPct, 3, 65, 20).toFixed(1)) : undefined;
    const waistCm =
      payload.waistCm !== undefined ? Number(clampNumber(payload.waistCm, 40, 200, 80).toFixed(1)) : undefined;

    const existingIdx = prev.measurements.findIndex((m) => m.date === date);
    if (existingIdx >= 0) {
      const existing = prev.measurements[existingIdx];
      const updated: BodyMeasurement = {
        ...existing,
        ...(weightKg !== undefined ? { weightKg } : {}),
        ...(bodyFatPct !== undefined ? { bodyFatPct } : {}),
        ...(waistCm !== undefined ? { waistCm } : {}),
        source: 'eufy-apple-health',
      };
      nextMeasurements = prev.measurements.map((m, i) => (i === existingIdx ? updated : m));
    } else {
      const entry: BodyMeasurement = {
        id: newId('meas'),
        date,
        weightKg,
        bodyFatPct,
        waistCm,
        source: 'eufy-apple-health',
      };
      nextMeasurements = [entry, ...prev.measurements];
    }

    if (weightKg !== undefined) parts.push(`${weightKg} kg`);
    if (bodyFatPct !== undefined) parts.push(`${bodyFatPct}% BF`);
    if (waistCm !== undefined) parts.push(`${waistCm} cm waist`);
  }

  let nextDailySteps = prev.dailySteps;
  if (payload.steps !== undefined && payload.steps >= 0) {
    const cleanSteps = Math.round(clampNumber(payload.steps, 0, 150000, 0));
    nextDailySteps = {
      ...prev.dailySteps,
      [date]: cleanSteps,
    };
    parts.push(`${cleanSteps.toLocaleString()} steps`);
  }

  let nextCardio = prev.cardioEntries;
  const totalSec = Math.round(
    (payload.cardioMinutes !== undefined ? Math.max(0, payload.cardioMinutes) * 60 : 0) +
      (payload.cardioSeconds !== undefined ? Math.max(0, payload.cardioSeconds) : 0)
  );
  if (totalSec > 0) {
    const activity = payload.cardioActivity || 'Walking';
    const distanceKm =
      payload.cardioDistanceKm !== undefined
        ? Number(clampNumber(payload.cardioDistanceKm, 0, 250, 0).toFixed(2))
        : undefined;
    const entry: CardioEntry = {
      id: newId('cardio'),
      date,
      activity,
      durationSeconds: totalSec,
      distanceKm,
      source: payload.source ?? 'apple-health',
    };
    // Deduplicate same date + activity + source so repeated shortcut runs update cleanly
    const existingIdx = prev.cardioEntries.findIndex(
      (c) => c.date === date && c.activity.toLowerCase() === activity.toLowerCase() && c.source === entry.source
    );
    nextCardio =
      existingIdx >= 0
        ? prev.cardioEntries.map((c, i) => (i === existingIdx ? { ...entry, id: c.id } : c))
        : [entry, ...prev.cardioEntries];
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    parts.push(`${activity} ${mins}m${secs > 0 ? ` ${secs}s` : ''}`);
  }

  const summary = parts.length > 0 ? `Synced (${date}): ${parts.join(', ')}` : `Synced (${date})`;
  const next: PhoenixState = {
    ...prev,
    measurements: nextMeasurements,
    dailySteps: nextDailySteps,
    cardioEntries: nextCardio,
    healthSync: {
      ...prev.healthSync,
      appleHealthEnabled: true,
      lastSyncedAt: new Date().toISOString(),
      lastSyncSummary: summary,
    },
  };

  return { next, summary };
}

/**
 * Pulls latest synced metrics from an optional private Cloudflare Worker / Supabase JSON endpoint.
 */
export async function pullFromSyncEndpoint(endpointUrl: string): Promise<HealthSyncPayload[]> {
  const safeUrl = sanitizeHttpUrl(endpointUrl);
  if (!safeUrl) throw new Error('Enter a valid https:// sync endpoint URL.');
  const res = await fetch(safeUrl, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Sync endpoint returned HTTP ${res.status}`);
  const data: unknown = await res.json();
  if (Array.isArray(data)) return data as HealthSyncPayload[];
  if (data && typeof data === 'object') return [data as HealthSyncPayload];
  throw new Error('Unexpected JSON shape from sync endpoint.');
}

/**
 * Generates the exact iOS Shortcuts deep-link template URL pointing to the current hosted app.
 */
export function buildIosShortcutTemplateUrl(): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://dragofreeze2.github.io/project-phoenix/';
  const cleanBase = origin.endsWith('/') ? origin : `${origin}/`;
  return `${cleanBase}?health_sync=1&weight=[Weight]&bf=[BodyFat]&steps=[Steps]&walk_min=[WalkMinutes]&date=[TodayYYYYMMDD]`;
}

/**
 * Builds an AI / MCP-ready JSON context payload of the user's Gym, Nutrition & Synced Body Stats.
 */
export function buildGymMcpPayload(state: PhoenixState, todayKey: string): string {
  const latestMeas = [...state.measurements].sort((a, b) => b.date.localeCompare(a.date))[0];
  const todayFoods = state.foodEntries.filter((f) => f.date === todayKey);
  const nutritionToday = todayFoods.reduce(
    (acc, f) => ({
      calories: acc.calories + f.calories,
      protein: acc.protein + f.protein,
      carbs: acc.carbs + f.carbs,
      fat: acc.fat + f.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  return JSON.stringify(
    {
      source: 'project-phoenix-gym-mcp',
      units: 'metric (kg, km, cm)',
      date: todayKey,
      plans: state.gymPlans.map((p) => ({
        name: p.name,
        location: p.locationType,
        workouts: p.workouts.map((w) => ({
          name: w.name,
          exercises: w.exercises.map((e) => `${e.name} (${e.targetSets}x${e.repRange}, rest ${e.restSeconds}s)`),
        })),
      })),
      recentWorkouts: state.workouts.slice(0, 10).map((w) => ({
        date: w.date,
        title: w.title,
        difficulty: w.difficulty ?? null,
        exercises: w.exercises.map((e) => ({
          name: e.name,
          sets: e.sets.map((s) => `${s.weightKg}kg x ${s.reps}`),
        })),
      })),
      nutrition: {
        today: nutritionToday,
        targets: state.nutritionTargets,
      },
      syncedBiometrics: {
        stepsToday: state.dailySteps[todayKey] ?? 0,
        latestWeightKg: latestMeas?.weightKg ?? null,
        latestBodyFatPct: latestMeas?.bodyFatPct ?? null,
        latestMeasurementDate: latestMeas?.date ?? null,
        recentCardio: state.cardioEntries.slice(0, 7),
      },
    },
    null,
    2
  );
}
