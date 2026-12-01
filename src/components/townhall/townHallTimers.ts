export interface PersistedSkillTimer {
  skillId: string;
  startedAt: number;
}

export interface PersistedFocusTimer {
  startedAt: number | null;
  durationMs: number;
  pausedRemainingMs: number | null;
}

export interface PersistedBreathingState {
  mode: 'sigh' | 'box';
  startedAt: number | null;
}

const SKILL_TIMER_KEY = 'phoenix_townhall_skill_timer_v1';
const FOCUS_TIMER_KEY = 'phoenix_townhall_focus_timer_v1';
const BREATH_TIMER_KEY = 'phoenix_townhall_breath_timer_v1';

export function readPersistedSkillTimer(): PersistedSkillTimer | null {
  try {
    const raw = localStorage.getItem(SKILL_TIMER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSkillTimer>;
    if (
      typeof parsed.skillId === 'string' &&
      parsed.skillId &&
      typeof parsed.startedAt === 'number' &&
      Number.isFinite(parsed.startedAt)
    ) {
      return { skillId: parsed.skillId, startedAt: parsed.startedAt };
    }
    return null;
  } catch {
    return null;
  }
}

export function writePersistedSkillTimer(val: PersistedSkillTimer | null): void {
  try {
    if (!val) {
      localStorage.removeItem(SKILL_TIMER_KEY);
    } else {
      localStorage.setItem(SKILL_TIMER_KEY, JSON.stringify(val));
    }
  } catch {
    // Ignore storage errors
  }
}

const DEFAULT_FOCUS_MS = 45 * 60 * 1000;

export function readPersistedFocusTimer(): PersistedFocusTimer {
  try {
    const raw = localStorage.getItem(FOCUS_TIMER_KEY);
    if (!raw) {
      return { startedAt: null, durationMs: DEFAULT_FOCUS_MS, pausedRemainingMs: DEFAULT_FOCUS_MS };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedFocusTimer>;
    const durationMs =
      typeof parsed.durationMs === 'number' && Number.isFinite(parsed.durationMs) && parsed.durationMs > 0
        ? parsed.durationMs
        : DEFAULT_FOCUS_MS;
    const startedAt =
      typeof parsed.startedAt === 'number' && Number.isFinite(parsed.startedAt)
        ? parsed.startedAt
        : null;
    const pausedRemainingMs =
      typeof parsed.pausedRemainingMs === 'number' && Number.isFinite(parsed.pausedRemainingMs)
        ? Math.max(0, parsed.pausedRemainingMs)
        : startedAt === null
          ? durationMs
          : null;
    return { startedAt, durationMs, pausedRemainingMs };
  } catch {
    return { startedAt: null, durationMs: DEFAULT_FOCUS_MS, pausedRemainingMs: DEFAULT_FOCUS_MS };
  }
}

export function writePersistedFocusTimer(val: PersistedFocusTimer): void {
  try {
    localStorage.setItem(FOCUS_TIMER_KEY, JSON.stringify(val));
  } catch {
    // Ignore storage errors
  }
}

export function readPersistedBreathTimer(): PersistedBreathingState {
  try {
    const raw = localStorage.getItem(BREATH_TIMER_KEY);
    if (!raw) return { mode: 'sigh', startedAt: null };
    const parsed = JSON.parse(raw) as Partial<PersistedBreathingState>;
    const mode = parsed.mode === 'box' ? 'box' : 'sigh';
    const startedAt =
      typeof parsed.startedAt === 'number' && Number.isFinite(parsed.startedAt)
        ? parsed.startedAt
        : null;
    return { mode, startedAt };
  } catch {
    return { mode: 'sigh', startedAt: null };
  }
}

export function writePersistedBreathTimer(val: PersistedBreathingState): void {
  try {
    localStorage.setItem(BREATH_TIMER_KEY, JSON.stringify(val));
  } catch {
    // Ignore storage errors
  }
}

export function formatMmSsFromMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function calcHabitStreak(dates: string[], todayKey: string): number {
  const set = new Set(dates);
  let streak = 0;
  const cursor = new Date(`${todayKey}T12:00:00`);
  if (!set.has(todayKey)) cursor.setDate(cursor.getDate() - 1);
  while (true) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    if (!set.has(`${y}-${m}-${d}`)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function formatTodayHeading(todayKey: string): string {
  const d = new Date(`${todayKey}T12:00:00`);
  if (Number.isNaN(d.getTime())) return todayKey;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatCarryOverLabel(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(d.getTime())) return `from ${dateKey}`;
  const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
  return `from ${weekday}`;
}

export function getSkillTodayMinutes(
  skill: { loggedMinutes: number; lastPracticed?: string; dailyMinutesByDate?: Record<string, number> },
  todayKey: string
): number {
  if (skill.dailyMinutesByDate && typeof skill.dailyMinutesByDate[todayKey] === 'number') {
    return Math.max(0, skill.dailyMinutesByDate[todayKey]);
  }
  return 0;
}
