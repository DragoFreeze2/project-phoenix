import { UKH_CS_AI_CURRICULUM, type UkhModule } from '../data/universityData.ts';
import type { UniDeadline, UniDeadlineKind } from '../types/phoenix';
import { sanitizeHttpUrl } from '../utils/safety.ts';
import { logDiag } from './errorLogger.ts';

export interface MoodleCalendarEvent {
  uid: string;
  title: string;
  description?: string;
  courseHint?: string;
  dueDate: string;
  dueTime?: string;
  endDate?: string;
  endTime?: string;
  kind: UniDeadlineKind;
  moduleId?: string;
  moduleTitle?: string;
}

export interface MoodleCalendarSyncResult {
  ok: boolean;
  configured: boolean;
  fetchedAt?: string;
  count: number;
  events: MoodleCalendarEvent[];
  error?: string;
}

const VALID_DEADLINE_KINDS = new Set<UniDeadlineKind>([
  'exam',
  'worksheet',
  'project',
  'homework',
  'announcement',
  'event',
]);

const EXPLICIT_MODULE_MATCHERS: Array<{ moduleId: string; patterns: RegExp[] }> = [
  {
    moduleId: 'ukh-ug1-s1-cfdl',
    patterns: [
      /\bcse\s*-?\s*109\b/i,
      /\bcomputer\s+fundamentals\b/i,
      /\bdigital\s+logic\b/i,
      /\bcfdl\b/i,
    ],
  },
  {
    moduleId: 'ukh-ug1-s1-pst',
    patterns: [
      /\bcse\s*-?\s*102\b/i,
      /\bproblem\s+solving\b/i,
      /\bpst\b/i,
    ],
  },
  {
    moduleId: 'ukh-ug1-s1-emai',
    patterns: [
      /\bmat\s*-?\s*119\b/i,
      /\bmathematics\s+for\s+ai\b/i,
      /\bmath\s+for\s+ai\b/i,
      /\bemai\b/i,
    ],
  },
  {
    moduleId: 'ukh-ug1-s1-eng1',
    patterns: [
      /\beng\s*-?\s*103\b/i,
      /\bpublic\s+speaking\b/i,
    ],
  },
];

function normalizeWorkerUrl(workerUrl: string): string {
  const safe = sanitizeHttpUrl(workerUrl);
  return safe ? safe.replace(/\/+$/, '') : '';
}

function normalizeMatchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanMoodleEventTitle(rawTitle: string): string {
  const cleaned = rawTitle
    .replace(/\s+is\s+due\.?$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || rawTitle.trim();
}

export function matchMoodleCourseModule(
  courseHint?: string,
  title?: string
): UkhModule | null {
  const combined = `${courseHint ?? ''} ${title ?? ''}`.trim();
  if (!combined) return null;

  const normalized = normalizeMatchText(combined);

  // 1. Direct module ID match (e.g. ukh-ug1-s1-cfdl)
  for (const mod of UKH_CS_AI_CURRICULUM) {
    if (normalized.includes(mod.id.toLowerCase())) {
      return mod;
    }
  }

  // 2. Explicit UKH course code & keyword matchers
  for (const matcher of EXPLICIT_MODULE_MATCHERS) {
    if (matcher.patterns.some((rx) => rx.test(combined))) {
      const found = UKH_CS_AI_CURRICULUM.find((m) => m.id === matcher.moduleId);
      if (found) return found;
    }
  }

  // 3. General match across all UKH curriculum modules (by code or module name)
  for (const mod of UKH_CS_AI_CURRICULUM) {
    const sepIdx = mod.title.indexOf(' · ');
    const code = sepIdx > 0 ? mod.title.slice(0, sepIdx).trim() : '';
    const name = sepIdx > 0 ? mod.title.slice(sepIdx + 3).trim() : mod.title.trim();

    if (code) {
      const codePattern = new RegExp(`\\b${code.replace(/^([a-z]+)(\d+)$/i, '$1\\s*-?\\s*$2')}\\b`, 'i');
      if (codePattern.test(combined)) {
        return mod;
      }
    }

    const normName = normalizeMatchText(name);
    if (normName.length >= 6 && normalized.includes(normName)) {
      return mod;
    }
  }

  return null;
}

function normalizeKind(raw: unknown): UniDeadlineKind {
  if (typeof raw === 'string' && VALID_DEADLINE_KINDS.has(raw as UniDeadlineKind)) {
    return raw as UniDeadlineKind;
  }
  return 'event';
}

function parseWorkerMoodleEvents(rawEvents: unknown): MoodleCalendarEvent[] {
  if (!Array.isArray(rawEvents)) return [];
  const parsed: MoodleCalendarEvent[] = [];

  for (const item of rawEvents) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const uid = typeof obj.uid === 'string' ? obj.uid.trim() : '';
    const rawTitle = typeof obj.title === 'string' ? obj.title.trim() : '';
    const dueDate = typeof obj.dueDate === 'string' ? obj.dueDate.trim() : '';
    if (!uid || !rawTitle || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) continue;

    const courseHint = typeof obj.courseHint === 'string' ? obj.courseHint.trim() : '';
    const description = typeof obj.description === 'string' ? obj.description.trim() : '';
    const dueTime =
      typeof obj.dueTime === 'string' && /^\d{2}:\d{2}$/.test(obj.dueTime.trim())
        ? obj.dueTime.trim()
        : undefined;
    const endDate =
      typeof obj.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.endDate.trim())
        ? obj.endDate.trim()
        : undefined;
    const endTime =
      typeof obj.endTime === 'string' && /^\d{2}:\d{2}$/.test(obj.endTime.trim())
        ? obj.endTime.trim()
        : undefined;

    const matchedMod = matchMoodleCourseModule(courseHint, rawTitle);

    parsed.push({
      uid,
      title: cleanMoodleEventTitle(rawTitle),
      ...(description ? { description } : {}),
      ...(courseHint ? { courseHint } : {}),
      dueDate,
      ...(dueTime ? { dueTime } : {}),
      ...(endDate ? { endDate } : {}),
      ...(endTime ? { endTime } : {}),
      kind: normalizeKind(obj.kind),
      ...(matchedMod
        ? { moduleId: matchedMod.id, moduleTitle: matchedMod.title }
        : courseHint
          ? { moduleTitle: courseHint }
          : {}),
    });
  }

  return parsed;
}

export async function syncMoodleCalendarFromWorker(
  workerUrl: string
): Promise<MoodleCalendarSyncResult> {
  const cleanUrl = normalizeWorkerUrl(workerUrl);
  if (!cleanUrl) {
    logDiag('moodle-sync', 'warn', 'Moodle calendar sync skipped: invalid Push Worker URL');
    return {
      ok: false,
      configured: false,
      count: 0,
      events: [],
      error: 'Invalid Worker URL',
    };
  }

  const endpoint = `${cleanUrl}/moodle/calendar`;

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    let data: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = await response.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      // Non-JSON response
    }

    if (!response.ok) {
      const errMsg =
        (data && typeof data.error === 'string' && data.error.trim()) ||
        `HTTP ${response.status}`;
      logDiag('moodle-sync', 'error', `GET ${endpoint} -> HTTP ${response.status}`, errMsg);
      return {
        ok: false,
        configured: data?.configured !== false,
        count: 0,
        events: [],
        error: errMsg,
      };
    }

    if (!data) {
      logDiag('moodle-sync', 'error', `GET ${endpoint} -> invalid JSON response`);
      return {
        ok: false,
        configured: true,
        count: 0,
        events: [],
        error: 'Invalid JSON response from Worker',
      };
    }

    if (data.configured === false) {
      const errMsg =
        typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : 'MOODLE_ICS_URL secret not configured';
      logDiag('moodle-sync', 'warn', 'Moodle calendar not configured on Worker', errMsg);
      return {
        ok: false,
        configured: false,
        count: 0,
        events: [],
        error: errMsg,
      };
    }

    if (data.ok !== true) {
      const errMsg =
        typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : 'Moodle calendar sync failed';
      logDiag('moodle-sync', 'error', `GET ${endpoint} returned ok=false`, errMsg);
      return {
        ok: false,
        configured: true,
        count: 0,
        events: [],
        error: errMsg,
      };
    }

    const events = parseWorkerMoodleEvents(data.events);
    const fetchedAt = typeof data.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString();

    logDiag(
      'moodle-sync',
      'info',
      `GET ${endpoint} -> HTTP ${response.status}`,
      `Fetched ${events.length} Moodle event(s)`
    );

    return {
      ok: true,
      configured: true,
      fetchedAt,
      count: events.length,
      events,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Network error';
    logDiag('moodle-sync', 'error', `GET ${endpoint} failed`, errMsg);
    return {
      ok: false,
      configured: true,
      count: 0,
      events: [],
      error: errMsg,
    };
  }
}

export function mergeMoodleDeadlines(
  existing: UniDeadline[],
  moodleEvents: MoodleCalendarEvent[]
): { deadlines: UniDeadline[]; added: number; updated: number } {
  const result = existing.slice();
  const indexById = new Map<string, number>();
  for (let i = 0; i < result.length; i += 1) {
    indexById.set(result[i].id, i);
  }

  let added = 0;
  let updated = 0;
  const seenIds = new Set<string>();

  for (const ev of moodleEvents) {
    const cleanUid = ev.uid.trim();
    if (!cleanUid || !ev.dueDate) continue;

    const stableId = cleanUid.startsWith('moodle-') ? cleanUid : `moodle-${cleanUid}`;
    if (seenIds.has(stableId)) continue;
    seenIds.add(stableId);

    const cleanTitle = cleanMoodleEventTitle(ev.title);
    if (!cleanTitle) continue;

    const matchedMod =
      (ev.moduleId ? UKH_CS_AI_CURRICULUM.find((m) => m.id === ev.moduleId) : null) ??
      matchMoodleCourseModule(ev.courseHint, ev.title);

    const moduleTitle = matchedMod
      ? matchedMod.title
      : ev.moduleTitle?.trim() || ev.courseHint?.trim() || undefined;
    const notes = ev.description?.trim() ? ev.description.trim().slice(0, 500) : undefined;
    const time = ev.dueTime?.trim() || undefined;
    const kind = normalizeKind(ev.kind);

    const existingIdx = indexById.get(stableId);
    if (existingIdx !== undefined) {
      const prev = result[existingIdx];
      const nextItem: UniDeadline = {
        ...prev,
        id: stableId,
        title: cleanTitle,
        date: ev.dueDate,
        time,
        moduleTitle,
        kind,
        completed: prev.completed,
        notes,
      };
      const changed =
        prev.title !== nextItem.title ||
        prev.date !== nextItem.date ||
        prev.time !== nextItem.time ||
        prev.moduleTitle !== nextItem.moduleTitle ||
        prev.kind !== nextItem.kind ||
        prev.notes !== nextItem.notes;

      if (changed) {
        result[existingIdx] = nextItem;
        updated += 1;
      }
    } else {
      const nextItem: UniDeadline = {
        id: stableId,
        title: cleanTitle,
        date: ev.dueDate,
        time,
        moduleTitle,
        kind,
        completed: false,
        notes,
      };
      indexById.set(stableId, result.length);
      result.push(nextItem);
      added += 1;
    }
  }

  return { deadlines: result, added, updated };
}
