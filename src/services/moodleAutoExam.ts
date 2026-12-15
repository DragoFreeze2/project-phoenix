import { DEFAULT_GEMINI_MODEL } from './gemini';
import type { MoodleAlert } from './moodleAiOverview';
import { saveMoodleAlertsForRag } from './phoenixRag';
import type { UniDeadline, UniDeadlineKind, UniversityState } from '../types/phoenix';
import { newId } from '../utils/safety';

const PROCESSED_ALERTS_KEY = 'phoenix_auto_exam_processed_v1';
const EXAM_SIGNAL_RE =
  /\b(exam|quiz|midterm|final|test|worksheet|assessment|deadline|due|submission|presentation|outline|bibliography|project)\b/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function loadProcessedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(PROCESSED_ALERTS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveProcessedIds(ids: Set<string>): void {
  try {
    const list = Array.from(ids).slice(-120);
    localStorage.setItem(PROCESSED_ALERTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota
  }
}

function normalizeKind(raw: unknown): UniDeadlineKind {
  const s = String(raw ?? 'homework').trim().toLowerCase();
  if (s === 'exam' || s === 'quiz' || s === 'test' || s === 'midterm' || s === 'final') return 'exam';
  if (s === 'project' || s === 'presentation') return 'project';
  if (s === 'event') return 'event';
  return 'homework';
}

function findMatchedMaterials(
  university: UniversityState,
  courseHint: string,
  title: string
): string[] {
  const matsByCourse = university.moodleMaterials ?? {};
  const needle = `${courseHint} ${title}`.toLowerCase();
  const matched: string[] = [];

  for (const [courseName, mats] of Object.entries(matsByCourse)) {
    const courseCode = courseName.split(/[\s:-]/)[0]?.toLowerCase() || '';
    const isCourseMatch =
      (courseCode.length >= 3 && needle.includes(courseCode)) ||
      (courseHint && courseName.toLowerCase().includes(courseHint.toLowerCase().replace(/^\/+/, '')));
    if (!isCourseMatch) continue;

    for (const m of mats) {
      if (m.type === 'pdf' || m.type === 'slides' || m.type === 'doc') {
        matched.push(m.title);
      }
      if (matched.length >= 4) break;
    }
    if (matched.length >= 4) break;
  }

  return matched;
}

function parseDeadlinesWithRegexFallback(alert: MoodleAlert): Array<{
  title: string;
  date: string;
  time?: string;
  kind: UniDeadlineKind;
  moduleTitle?: string;
  studySteps: string[];
}> {
  const text = `${alert.title}\n${alert.body}`;
  const out: Array<{
    title: string;
    date: string;
    time?: string;
    kind: UniDeadlineKind;
    moduleTitle?: string;
    studySteps: string[];
  }> = [];

  // Match DD/MM/YYYY dates (e.g. "Monday 14/12/2026" or "Tuesday 15/12/2026")
  const dateMatches = Array.from(text.matchAll(/(\d{1,2})\/(\d{1,2})\/(20\d{2})/g));
  const seenDates = new Set<string>();

  for (const m of dateMatches) {
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    const yyyy = m[3];
    const iso = `${yyyy}-${mm}-${dd}`;
    if (seenDates.has(iso)) continue;
    seenDates.add(iso);

    const idx = m.index ?? 0;
    const windowText = text.slice(Math.max(0, idx - 80), Math.min(text.length, idx + 80));
    const timeMatch = windowText.match(/\b(\d{1,2}:\d{2})\b/);
    const isExam = /\b(exam|quiz|midterm|final|test)\b/i.test(windowText);
    const isWorksheet = /\b(worksheet|pair)\b/i.test(windowText);
    const kind: UniDeadlineKind = isExam ? 'exam' : 'homework';
    const label = isExam
      ? `${alert.course || 'UKH'} Exam`
      : isWorksheet
        ? `${alert.course || 'UKH'} Worksheet`
        : alert.title.slice(0, 60);

    out.push({
      title: label.replace(/^\/+/, '').trim(),
      date: iso,
      time: timeMatch ? timeMatch[1].padStart(5, '0') : undefined,
      kind,
      moduleTitle: (alert.course || '').replace(/^\/+/, '').trim() || undefined,
      studySteps: isExam
        ? ['Review lecture slides & key formulas', 'Practice tutorial / worksheet problems', 'Do a timed self-quiz before exam']
        : ['Read instructions & requirements', 'Complete draft early', 'Review before class/submission'],
    });
  }

  return out;
}

async function extractDeadlinesAndStudyPlanWithGemini(params: {
  alert: MoodleAlert;
  apiKey: string;
  model: string;
  todayKey: string;
}): Promise<
  Array<{
    title: string;
    date: string;
    time?: string;
    kind: UniDeadlineKind;
    moduleTitle?: string;
    studySteps: string[];
  }>
> {
  const { alert, apiKey, model, todayKey } = params;
  const safeModel = (model || DEFAULT_GEMINI_MODEL).replace(/[^a-zA-Z0-9._-]/g, '');
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`;

  const prompt = [
    `Today's date: ${todayKey}.`,
    'Analyze this UKH University Moodle announcement/alert.',
    'Extract EVERY upcoming exam, quiz, worksheet, assignment, presentation, or graded assessment mentioned with a date (convert relative days like "Friday" or "Monday 14/12/2026" to YYYY-MM-DD using the announcement date).',
    'For each item, generate 3-4 short, concrete study steps / to-do items.',
    'Return ONLY valid JSON: {"items": [{"title": string, "date": "YYYY-MM-DD", "time": "optional HH:MM", "kind": "exam"|"homework"|"project"|"event", "moduleTitle": string, "studySteps": [string]}]}',
    'If no exam/deadline/assessment with a determinable date exists, return {"items": []}.',
    '',
    `Alert Created: ${alert.createdAt || todayKey}`,
    `Course: ${alert.course || 'UKH'}`,
    `Title: ${alert.title}`,
    `Body:\n${(alert.body || '').slice(0, 3500)}`,
  ].join('\n');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey.trim(),
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 420,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) return [];
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as { items?: unknown[] };
  if (!Array.isArray(parsed.items)) return [];

  const result: Array<{
    title: string;
    date: string;
    time?: string;
    kind: UniDeadlineKind;
    moduleTitle?: string;
    studySteps: string[];
  }> = [];

  for (const item of parsed.items) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const date = typeof obj.date === 'string' && ISO_DATE_RE.test(obj.date.trim()) ? obj.date.trim() : '';
    if (!title || !date) continue;

    result.push({
      title,
      date,
      time: typeof obj.time === 'string' && obj.time.trim() ? obj.time.trim() : undefined,
      kind: normalizeKind(obj.kind),
      moduleTitle:
        typeof obj.moduleTitle === 'string' && obj.moduleTitle.trim()
          ? obj.moduleTitle.trim().replace(/^\/+/, '')
          : (alert.course || '').replace(/^\/+/, '').trim() || undefined,
      studySteps: Array.isArray(obj.studySteps)
        ? obj.studySteps.map(String).filter((s) => s.trim().length > 0).slice(0, 4)
        : [],
    });
  }

  return result;
}

export async function syncMoodleAlertsToDeadlines(params: {
  workerUrl: string;
  geminiApiKey?: string;
  geminiModel?: string;
  university: UniversityState;
  todayKey: string;
}): Promise<{ addedDeadlines: UniDeadline[]; alertsCount: number }> {
  const cleanWorker = params.workerUrl.trim().replace(/\/+$/, '');
  if (!cleanWorker) return { addedDeadlines: [], alertsCount: 0 };

  let alerts: MoodleAlert[] = [];
  try {
    const res = await fetch(`${cleanWorker}/moodle/alerts`, { credentials: 'omit' });
    if (!res.ok) return { addedDeadlines: [], alertsCount: 0 };
    const data = (await res.json()) as { alerts?: MoodleAlert[]; items?: MoodleAlert[] };
    alerts = Array.isArray(data.alerts)
      ? data.alerts
      : Array.isArray(data.items)
        ? data.items
        : [];
  } catch {
    return { addedDeadlines: [], alertsCount: 0 };
  }

  // Feed all alerts into the RAG Vector DB cache
  saveMoodleAlertsForRag(alerts);

  const processed = loadProcessedIds();
  const addedDeadlines: UniDeadline[] = [];
  const existingKeys = new Set(
    params.university.deadlines.map(
      (d) => `${d.date}|${d.title.trim().toLowerCase().slice(0, 28)}`
    )
  );

  // Process up to 5 new relevant alerts per sync so startup stays snappy
  const candidates = alerts
    .filter((a) => a && a.id && !processed.has(a.id))
    .slice(0, 8);

  let aiCalls = 0;

  for (const alert of candidates) {
    const combined = `${alert.title} ${alert.body || ''}`;
    if (!EXAM_SIGNAL_RE.test(combined)) {
      processed.add(alert.id);
      continue;
    }

    let extracted: Array<{
      title: string;
      date: string;
      time?: string;
      kind: UniDeadlineKind;
      moduleTitle?: string;
      studySteps: string[];
    }> = [];

    // 1. Prefer worker pre-extracted deadlines if present
    if (alert.aiOverview?.detectedDeadlines && alert.aiOverview.detectedDeadlines.length > 0) {
      extracted = alert.aiOverview.detectedDeadlines.map((d) => ({
        title: d.title,
        date: d.date,
        time: d.time,
        kind: normalizeKind(d.kind),
        moduleTitle: d.moduleTitle || (alert.course || '').replace(/^\/+/, '').trim() || undefined,
        studySteps: alert.aiOverview?.nextStep ? [alert.aiOverview.nextStep] : [],
      }));
    } else if (params.geminiApiKey?.trim() && aiCalls < 4) {
      aiCalls += 1;
      try {
        extracted = await extractDeadlinesAndStudyPlanWithGemini({
          alert,
          apiKey: params.geminiApiKey,
          model: params.geminiModel || DEFAULT_GEMINI_MODEL,
          todayKey: params.todayKey,
        });
      } catch {
        extracted = parseDeadlinesWithRegexFallback(alert);
      }
    } else {
      extracted = parseDeadlinesWithRegexFallback(alert);
    }

    for (const item of extracted) {
      const dedupKey = `${item.date}|${item.title.trim().toLowerCase().slice(0, 28)}`;
      if (existingKeys.has(dedupKey)) continue;
      existingKeys.add(dedupKey);

      const matchedMats = findMatchedMaterials(
        params.university,
        item.moduleTitle || alert.course || '',
        item.title
      );

      const noteParts: string[] = [];
      if (item.studySteps.length > 0) {
        noteParts.push(
          'Study To-Do:\n' + item.studySteps.map((s, idx) => `${idx + 1}. ${s}`).join('\n')
        );
      }
      if (matchedMats.length > 0) {
        noteParts.push(`Study Materials: ${matchedMats.join(', ')}`);
      }
      noteParts.push(`Source: Moodle Announcement (${alert.title})`);

      addedDeadlines.push({
        id: newId('dl'),
        title: item.title,
        date: item.date,
        time: item.time,
        moduleTitle: item.moduleTitle,
        kind: item.kind,
        completed: false,
        notes: noteParts.join('\n\n'),
      });
    }

    processed.add(alert.id);
  }

  saveProcessedIds(processed);
  return { addedDeadlines, alertsCount: alerts.length };
}
