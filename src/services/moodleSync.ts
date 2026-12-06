import { UKH_CS_AI_CURRICULUM, type UkhModule } from '../data/universityData.ts';
import type {
  UniDeadline,
  UniDeadlineKind,
  UniGradeItem,
  UniModuleRecord,
  UniMoodleMaterial,
  UniMoodleMaterialType,
  UniversityState,
} from '../types/phoenix';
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
      /\bcse\s*-?\s*109[a-z]?\b/i,
      /\bcomputer\s+fundamentals\b/i,
      /\bdigital\s+logic\b/i,
      /\bcfdl\b/i,
    ],
  },
  {
    moduleId: 'ukh-ug1-s1-pst',
    patterns: [
      /\bcse\s*-?\s*102[a-z]?\b/i,
      /\bproblem\s+solving\b/i,
      /\bpst\b/i,
    ],
  },
  {
    moduleId: 'ukh-ug1-s1-emai',
    patterns: [
      /\bmat\s*-?\s*119[a-z]?\b/i,
      /\bmathematics\s+for\s+ai\b/i,
      /\bmath\s+for\s+ai\b/i,
      /\bemai\b/i,
    ],
  },
  {
    moduleId: 'ukh-ug1-s1-eng1',
    patterns: [
      /\beng\s*-?\s*103[a-z]?\b/i,
      /\bpublic\s+speaking\b/i,
    ],
  },
];

export function decodeHtmlEntities(str: string): string {
  if (!str || !str.includes('&')) return str;
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function normalizeWorkerUrl(workerUrl: string): string {
  const safe = sanitizeHttpUrl(workerUrl);
  return safe ? safe.replace(/\/+$/, '') : '';
}

function normalizeMatchText(text: string): string {
  return decodeHtmlEntities(text)
    .toLowerCase()
    .replace(/[_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanMoodleEventTitle(rawTitle: string): string {
  const decoded = decodeHtmlEntities(rawTitle);
  const cleaned = decoded
    .replace(/\s+is\s+due\.?$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || decoded.trim();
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

    const courseHint =
      typeof obj.courseHint === 'string' ? decodeHtmlEntities(obj.courseHint.trim()) : '';
    const description =
      typeof obj.description === 'string' ? decodeHtmlEntities(obj.description.trim()) : '';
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

export function isMoodleAttendanceNoise(title: string, description?: string): boolean {
  const t = title.trim();
  if (!t) return false;
  if (/^attendance\b/i.test(t) || /\battendance\s*[-–:|]/i.test(t) || /\battendance$/i.test(t)) {
    return true;
  }
  if (/\bregular\s+class\s+session\b/i.test(t)) {
    return true;
  }
  if (description && /\bregular\s+class\s+session\b/i.test(description) && /attendance/i.test(t)) {
    return true;
  }
  return false;
}

export function mergeMoodleDeadlines(
  existing: UniDeadline[],
  moodleEvents: MoodleCalendarEvent[]
): { deadlines: UniDeadline[]; added: number; updated: number } {
  const result = existing.filter(
    (d) => !(d.id.startsWith('moodle-') && isMoodleAttendanceNoise(d.title, d.notes))
  );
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
    if (!cleanTitle || isMoodleAttendanceNoise(cleanTitle, ev.description)) continue;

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

export interface MoodleSyncedGrade {
  id: string | number;
  name: string;
  scorePct: number;
  raw: number;
  max: number;
  weight: number;
}

export interface MoodleSyncedCourse {
  id: number;
  shortname: string;
  fullname: string;
  grades: MoodleSyncedGrade[];
  materials: UniMoodleMaterial[];
}

export interface MoodleApiSyncResult {
  ok: boolean;
  configured: boolean;
  fetchedAt?: string;
  user?: { id: number; name: string };
  courses: MoodleSyncedCourse[];
  error?: string;
}

const VALID_MATERIAL_TYPES = new Set<UniMoodleMaterialType>([
  'pdf',
  'slides',
  'doc',
  'link',
  'file',
]);

function normalizeMaterialType(raw: unknown): UniMoodleMaterialType {
  if (typeof raw === 'string' && VALID_MATERIAL_TYPES.has(raw as UniMoodleMaterialType)) {
    return raw as UniMoodleMaterialType;
  }
  return 'file';
}

function parseWorkerMoodleCourses(rawCourses: unknown): MoodleSyncedCourse[] {
  if (!Array.isArray(rawCourses)) return [];
  const parsed: MoodleSyncedCourse[] = [];

  for (const item of rawCourses) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'number' && Number.isFinite(obj.id) ? obj.id : null;
    if (id === null) continue;

    const shortname =
      typeof obj.shortname === 'string' ? decodeHtmlEntities(obj.shortname.trim()) : '';
    const fullname =
      typeof obj.fullname === 'string' ? decodeHtmlEntities(obj.fullname.trim()) : '';

    const grades: MoodleSyncedGrade[] = [];
    if (Array.isArray(obj.grades)) {
      for (const rawG of obj.grades) {
        if (!rawG || typeof rawG !== 'object' || Array.isArray(rawG)) continue;
        const g = rawG as Record<string, unknown>;
        const gId =
          typeof g.id === 'number' || typeof g.id === 'string' ? g.id : null;
        const name = typeof g.name === 'string' ? decodeHtmlEntities(g.name.trim()) : '';
        const scorePct =
          typeof g.scorePct === 'number' && Number.isFinite(g.scorePct) ? g.scorePct : null;
        if (gId === null || !name || scorePct === null) continue;

        const raw = typeof g.raw === 'number' && Number.isFinite(g.raw) ? g.raw : scorePct;
        const max = typeof g.max === 'number' && Number.isFinite(g.max) && g.max > 0 ? g.max : 100;
        const weight =
          typeof g.weight === 'number' && Number.isFinite(g.weight) && g.weight > 0
            ? Math.min(100, Math.round(g.weight * 10) / 10)
            : 10;

        grades.push({
          id: gId,
          name,
          scorePct: Math.min(100, Math.max(0, Math.round(scorePct * 10) / 10)),
          raw,
          max,
          weight,
        });
      }
    }

    const materials: UniMoodleMaterial[] = [];
    if (Array.isArray(obj.materials)) {
      for (let i = 0; i < obj.materials.length; i += 1) {
        const rawM = obj.materials[i];
        if (!rawM || typeof rawM !== 'object' || Array.isArray(rawM)) continue;
        const m = rawM as Record<string, unknown>;
        const title = typeof m.title === 'string' ? decodeHtmlEntities(m.title.trim()) : '';
        const safeUrl = typeof m.fileUrl === 'string' ? sanitizeHttpUrl(m.fileUrl) : '';
        if (!title || !safeUrl) continue;

        materials.push({
          id: typeof m.id === 'string' && m.id.trim() ? m.id.trim() : `${id}-mat-${i}`,
          title,
          section: typeof m.section === 'string' ? decodeHtmlEntities(m.section.trim()) : '',
          type: normalizeMaterialType(m.type),
          fileUrl: safeUrl,
          isPluginFile:
            typeof m.isPluginFile === 'boolean'
              ? m.isPluginFile
              : safeUrl.includes('pluginfile.php'),
        });
      }
    }

    parsed.push({
      id,
      shortname,
      fullname,
      grades,
      materials,
    });
  }

  return parsed;
}

export async function syncMoodleApiFromWorker(
  workerUrl: string
): Promise<MoodleApiSyncResult> {
  const cleanUrl = normalizeWorkerUrl(workerUrl);
  if (!cleanUrl) {
    logDiag('moodle-sync', 'warn', 'Moodle API sync skipped: invalid Push Worker URL');
    return {
      ok: false,
      configured: false,
      courses: [],
      error: 'Invalid Worker URL',
    };
  }

  const endpoint = `${cleanUrl}/moodle/sync`;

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
        courses: [],
        error: errMsg,
      };
    }

    if (!data) {
      logDiag('moodle-sync', 'error', `GET ${endpoint} -> invalid JSON response`);
      return {
        ok: false,
        configured: true,
        courses: [],
        error: 'Invalid JSON response from Worker',
      };
    }

    if (data.configured === false) {
      const errMsg =
        typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : 'MOODLE_TOKEN secret not configured';
      logDiag('moodle-sync', 'warn', 'Moodle API not configured on Worker', errMsg);
      return {
        ok: false,
        configured: false,
        courses: [],
        error: errMsg,
      };
    }

    if (data.ok !== true) {
      const errMsg =
        typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : 'Moodle API sync failed';
      logDiag('moodle-sync', 'error', `GET ${endpoint} returned ok=false`, errMsg);
      return {
        ok: false,
        configured: true,
        courses: [],
        error: errMsg,
      };
    }

    const courses = parseWorkerMoodleCourses(data.courses);
    const fetchedAt =
      typeof data.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString();
    const rawUser =
      data.user && typeof data.user === 'object' && !Array.isArray(data.user)
        ? (data.user as Record<string, unknown>)
        : null;
    const user =
      rawUser && typeof rawUser.id === 'number'
        ? {
            id: rawUser.id,
            name: typeof rawUser.name === 'string' ? rawUser.name : '',
          }
        : undefined;

    const totalGrades = courses.reduce((sum, c) => sum + c.grades.length, 0);
    const totalFiles = courses.reduce((sum, c) => sum + c.materials.length, 0);

    logDiag(
      'moodle-sync',
      'info',
      `GET ${endpoint} -> HTTP ${response.status}`,
      `Fetched ${courses.length} course(s), ${totalGrades} grade(s), ${totalFiles} file(s)`
    );

    return {
      ok: true,
      configured: true,
      fetchedAt,
      user,
      courses,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Network error';
    logDiag('moodle-sync', 'error', `GET ${endpoint} failed`, errMsg);
    return {
      ok: false,
      configured: true,
      courses: [],
      error: errMsg,
    };
  }
}

export function mergeMoodleApiData(
  prev: UniversityState,
  courses: MoodleSyncedCourse[]
): { university: UniversityState; gradesSynced: number; filesSynced: number } {
  let nextModuleRecords: Record<string, UniModuleRecord> | null = null;
  let nextMaterials: Record<string, UniMoodleMaterial[]> | null = null;
  let gradesSynced = 0;
  let filesSynced = 0;

  for (const course of courses) {
    const matchedMod = matchMoodleCourseModule(course.shortname, course.fullname);
    if (!matchedMod) continue;

    const moduleId = matchedMod.id;

    if (course.grades.length > 0) {
      const recordsSource = nextModuleRecords ?? prev.moduleRecords;
      const existingRec: UniModuleRecord = recordsSource[moduleId] ?? {
        items: [],
        attended: 0,
        missed: 0,
      };
      const items = existingRec.items.slice();
      const indexById = new Map<string, number>();
      for (let i = 0; i < items.length; i += 1) {
        indexById.set(items[i].id, i);
      }

      for (const g of course.grades) {
        const stableId = `moodle-grade-${course.id}-${g.id}`;
        const nextGrade: UniGradeItem = {
          id: stableId,
          label: g.name,
          score: Math.min(100, Math.max(0, Math.round(g.scorePct * 10) / 10)),
          weight: Math.min(100, Math.max(1, Math.round(g.weight * 10) / 10)),
        };
        const existingIdx = indexById.get(stableId);
        if (existingIdx !== undefined) {
          items[existingIdx] = nextGrade;
        } else {
          indexById.set(stableId, items.length);
          items.push(nextGrade);
        }
        gradesSynced += 1;
      }

      if (!nextModuleRecords) {
        nextModuleRecords = { ...prev.moduleRecords };
      }
      nextModuleRecords[moduleId] = {
        ...existingRec,
        items,
      };
    }

    if (course.materials.length > 0) {
      if (!nextMaterials) {
        nextMaterials = { ...(prev.moodleMaterials ?? {}) };
      }
      nextMaterials[moduleId] = course.materials.slice();
      filesSynced += course.materials.length;
    }
  }

  if (!nextModuleRecords && !nextMaterials) {
    return { university: prev, gradesSynced: 0, filesSynced: 0 };
  }

  return {
    university: {
      ...prev,
      ...(nextModuleRecords ? { moduleRecords: nextModuleRecords } : {}),
      ...(nextMaterials ? { moodleMaterials: nextMaterials } : {}),
    },
    gradesSynced,
    filesSynced,
  };
}
