import { UKH_MDH_WEEKLY_PLAN } from '../data/universityData';
import { decodeHtmlEntities, matchMoodleCourseModule } from './moodleSync';
import { sanitizeHttpUrl } from '../utils/safety';

export interface MoodleAlert {
  id: string;
  kind: 'announcement' | 'grade' | 'material' | string;
  title: string;
  course: string;
  body: string;
  url: string;
  createdAt: string;
}

export interface MoodleAlertOverview {
  summary: string;
  impact: string;
  nextStep: string;
  usedGemini: boolean;
}

export interface GenerateMoodleOverviewParams {
  alert: MoodleAlert;
  geminiApiKey?: string;
  mdhContext?: string;
}

export interface FetchMoodleAlertResult {
  ok: boolean;
  alert?: MoodleAlert;
  error?: string;
}

const GEMINI_OVERVIEW_MODEL = 'gemini-3.5-flash-lite';

export function buildMdhContextForAlert(alert: MoodleAlert): string {
  const matchedMod = matchMoodleCourseModule(alert.course, `${alert.title} ${alert.body}`);
  const lines: string[] = [
    'UKH Rules: 60% minimum pass mark per module; 80% minimum attendance required (dropping below 80% risks exam debarment).',
  ];

  if (matchedMod) {
    lines.push(`Matched Module: ${matchedMod.title} (${matchedMod.year} Semester ${matchedMod.semester}).`);
    const mdhPlan = UKH_MDH_WEEKLY_PLAN[matchedMod.id];
    if (mdhPlan && mdhPlan.assessmentsSummary.length > 0) {
      const weights = mdhPlan.assessmentsSummary
        .map((a) => `${a.title} ${a.weightPct}% (${a.dueWeek})`)
        .join(', ');
      lines.push(`MDH Grading Weights: ${weights}.`);
    }
  }

  return lines.join(' ');
}

export async function fetchMoodleAlertFromWorker(
  workerUrl: string,
  alertId: string
): Promise<FetchMoodleAlertResult> {
  const safeBase = sanitizeHttpUrl(workerUrl).replace(/\/+$/, '');
  const cleanId = alertId.trim();
  if (!safeBase) {
    return { ok: false, error: 'Push Worker URL is not configured in Settings.' };
  }
  if (!cleanId) {
    return { ok: false, error: 'Missing Moodle alert ID.' };
  }

  try {
    const res = await fetch(`${safeBase}/moodle/alert?id=${encodeURIComponent(cleanId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    let data: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = await res.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      // Non-JSON response
    }

    if (!res.ok || !data || data.ok !== true || !data.alert || typeof data.alert !== 'object') {
      const errMsg =
        (data && typeof data.error === 'string' && data.error.trim()) ||
        (res.status === 404 ? 'This Moodle alert has expired or was not found.' : `Worker error (HTTP ${res.status})`);
      return { ok: false, error: errMsg };
    }

    const raw = data.alert as Record<string, unknown>;
    const alert: MoodleAlert = {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : cleanId,
      kind: typeof raw.kind === 'string' && raw.kind.trim() ? raw.kind.trim() : 'announcement',
      title: decodeHtmlEntities(typeof raw.title === 'string' ? raw.title.trim() : 'Moodle Update'),
      course: decodeHtmlEntities(typeof raw.course === 'string' ? raw.course.trim() : ''),
      body: decodeHtmlEntities(typeof raw.body === 'string' ? raw.body.trim() : ''),
      url: typeof raw.url === 'string' ? sanitizeHttpUrl(raw.url.trim()) : '',
      createdAt:
        typeof raw.createdAt === 'string' && raw.createdAt.trim()
          ? raw.createdAt.trim()
          : new Date().toISOString(),
    };

    return { ok: true, alert };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Push Worker.',
    };
  }
}

function buildOfflineOverview(alert: MoodleAlert, mdhContext?: string): MoodleAlertOverview {
  const coursePrefix = alert.course ? `${alert.course}: ` : '';
  const bodySnippet = alert.body
    ? alert.body.length > 150
      ? `${alert.body.slice(0, 147).trimEnd()}…`
      : alert.body
    : alert.title;

  const matchedMod = matchMoodleCourseModule(alert.course, `${alert.title} ${alert.body}`);
  const mdhPlan = matchedMod ? UKH_MDH_WEEKLY_PLAN[matchedMod.id] : undefined;
  const weightsLine =
    mdhPlan && mdhPlan.assessmentsSummary.length > 0
      ? mdhPlan.assessmentsSummary.map((a) => `${a.title} ${a.weightPct}%`).join(' · ')
      : '';

  if (alert.kind === 'grade') {
    return {
      summary: `${coursePrefix}${alert.title}.`,
      impact: weightsLine
        ? `Counts toward ${weightsLine} (UKH pass mark: 60%).`
        : 'Updates your running module average toward the 60% UKH pass mark.',
      nextStep: 'Review feedback on Moodle and log any weak topics before the next assessment.',
      usedGemini: false,
    };
  }

  if (alert.kind === 'material') {
    return {
      summary: `${coursePrefix}New course file posted — ${alert.title}.`,
      impact: weightsLine
        ? `Relevant to ${weightsLine}. Stay current with weekly topics.`
        : 'New study material added for this module.',
      nextStep: alert.url
        ? 'Open the file below and skim the key headings before your next lecture.'
        : 'Review this file in the Subject Hub before your next class.',
      usedGemini: false,
    };
  }

  const lower = `${alert.title} ${alert.body}`.toLowerCase();
  const isAssessment = /\b(quiz|exam|midterm|final|assignment|due|submission|project)\b/.test(lower);
  const isAttendance = /\b(attendance|absent|session|cancel|reschedule|room)\b/.test(lower);

  let impact = 'Keep track of this update for your current semester progress.';
  if (isAttendance) {
    impact = 'Affects class schedule or UKH 80% attendance requirement.';
  } else if (isAssessment && weightsLine) {
    impact = `Tied to module grading (${weightsLine}; UKH pass mark 60%).`;
  } else if (isAssessment) {
    impact = 'Directly impacts your module grade (UKH pass mark: 60%).';
  } else if (mdhContext && weightsLine) {
    impact = `Module weights: ${weightsLine}.`;
  }

  const nextStep = alert.url
    ? 'Open Moodle below to verify details and add any deadline to your tracker.'
    : 'Check your Subject Hub to align this update with your weekly plan.';

  return {
    summary: bodySnippet !== alert.title ? `${coursePrefix}${bodySnippet}` : `${coursePrefix}${alert.title}.`,
    impact,
    nextStep,
    usedGemini: false,
  };
}

function parseGeminiOverviewJson(rawText: string): { summary: string; impact: string; nextStep: string } | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonStart = cleaned.indexOf('{');
  const jsonEnd = cleaned.lastIndexOf('}');
  if (jsonStart < 0 || jsonEnd <= jsonStart) return null;

  try {
    const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1)) as Record<string, unknown>;
    const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
    const impact = typeof parsed.impact === 'string' ? parsed.impact.trim() : '';
    const nextStep = typeof parsed.nextStep === 'string' ? parsed.nextStep.trim() : '';
    if (!summary || !impact || !nextStep) return null;
    return { summary, impact, nextStep };
  } catch {
    return null;
  }
}

export async function generateMoodleAlertOverview({
  alert,
  geminiApiKey,
  mdhContext,
}: GenerateMoodleOverviewParams): Promise<MoodleAlertOverview> {
  const resolvedContext = mdhContext ?? buildMdhContextForAlert(alert);
  const trimmedKey = (geminiApiKey ?? '').trim();

  if (!trimmedKey) {
    return buildOfflineOverview(alert, resolvedContext);
  }

  const prompt = [
    'You are an academic assistant for a UKH (University of Kurdistan Hewler) CS & AI student.',
    'Analyze this Moodle alert and return ONLY valid JSON with exact keys: {"summary": string, "impact": string, "nextStep": string}.',
    'Constraints:',
    '- Max ~60 words total across all 3 fields combined.',
    '- Tight, direct, student-friendly tone. No markdown, no bullet symbols.',
    '- Reference the course MDH grading weights or UKH 60% pass / 80% attendance rules ONLY when directly relevant.',
    '',
    `Course: ${alert.course || 'Unknown'}`,
    `Kind: ${alert.kind}`,
    `Title: ${alert.title}`,
    `Details: ${alert.body || '(none)'}`,
    `Academic Context: ${resolvedContext}`,
  ].join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_OVERVIEW_MODEL}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 220,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      return buildOfflineOverview(alert, resolvedContext);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    const parsed = parseGeminiOverviewJson(rawText);
    if (!parsed) {
      return buildOfflineOverview(alert, resolvedContext);
    }

    return {
      ...parsed,
      usedGemini: true,
    };
  } catch {
    return buildOfflineOverview(alert, resolvedContext);
  }
}
