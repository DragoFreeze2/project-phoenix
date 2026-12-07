import { newId } from '../utils/safety';

export type FlashcardMastery = 'new' | 'learning' | 'mastered';

export interface StudyFlashcard {
  id: string;
  front: string;
  back: string;
  mastery: FlashcardMastery;
  isCustom?: boolean;
}

export interface StudyQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StudyPack {
  id: string;
  courseCode: string;
  sourceTitle: string;
  generatedAt: number;
  cheatSheet: string[];
  flashcards: StudyFlashcard[];
  quiz: StudyQuizQuestion[];
}

export interface GenerateStudyPackParams {
  apiKey?: string;
  courseCode: string;
  courseName: string;
  sourceId?: string;
  sourceTitle: string;
  syllabusContext?: string;
  assessmentContext?: string;
}

export type GenerateStudyPackResult =
  | { ok: true; pack: StudyPack }
  | {
      ok: false;
      error: string;
      code: 'missing_key' | 'offline' | 'api_error' | 'parse_error';
    };

export interface CourseStudyStats {
  packCount: number;
  totalCards: number;
  masteredCards: number;
}

const STORAGE_KEY = 'phoenix_ukh_study_packs_v1';
const GEMINI_STUDY_MODEL = 'gemini-3.5-flash-lite';

function normalizeCourseCode(courseCode: string): string {
  return courseCode.trim().toUpperCase() || 'UKH';
}

export function makeStudyPackKey(courseCode: string, sourceId: string): string {
  return `${normalizeCourseCode(courseCode)}::${sourceId.trim()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function sanitizeMastery(value: unknown): FlashcardMastery {
  if (value === 'learning' || value === 'mastered') return value;
  return 'new';
}

function sanitizeStoredPack(raw: unknown): StudyPack | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
  const courseCode =
    typeof raw.courseCode === 'string' && raw.courseCode.trim()
      ? normalizeCourseCode(raw.courseCode)
      : '';
  const sourceTitle =
    typeof raw.sourceTitle === 'string' && raw.sourceTitle.trim() ? raw.sourceTitle.trim() : '';
  if (!id || !courseCode || !sourceTitle) return null;

  const generatedAt =
    typeof raw.generatedAt === 'number' && Number.isFinite(raw.generatedAt)
      ? raw.generatedAt
      : Date.now();

  const cheatSheet = Array.isArray(raw.cheatSheet)
    ? raw.cheatSheet
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : [];

  const flashcards: StudyFlashcard[] = Array.isArray(raw.flashcards)
    ? raw.flashcards
        .filter((item): item is Record<string, unknown> => isRecord(item))
        .map((item, idx) => {
          const front = typeof item.front === 'string' ? item.front.trim() : '';
          const back = typeof item.back === 'string' ? item.back.trim() : '';
          if (!front || !back) return null;
          const card: StudyFlashcard = {
            id:
              typeof item.id === 'string' && item.id.trim()
                ? item.id.trim()
                : `fc-${idx + 1}`,
            front,
            back,
            mastery: sanitizeMastery(item.mastery),
            ...(item.isCustom === true ? { isCustom: true } : {}),
          };
          return card;
        })
        .filter((card): card is StudyFlashcard => card !== null)
    : [];

  const quiz: StudyQuizQuestion[] = Array.isArray(raw.quiz)
    ? raw.quiz
        .filter((item): item is Record<string, unknown> => isRecord(item))
        .map((item, idx) => {
          const question = typeof item.question === 'string' ? item.question.trim() : '';
          const options = Array.isArray(item.options)
            ? item.options
                .filter((opt): opt is string => typeof opt === 'string' && opt.trim().length > 0)
                .map((opt) => opt.trim())
            : [];
          const explanation =
            typeof item.explanation === 'string' && item.explanation.trim()
              ? item.explanation.trim()
              : 'Review the lecture concept and verify the key definition.';
          if (!question || options.length < 2) return null;
          const rawIdx = typeof item.correctIndex === 'number' ? Math.floor(item.correctIndex) : 0;
          const correctIndex =
            rawIdx >= 0 && rawIdx < options.length ? rawIdx : 0;
          return {
            id:
              typeof item.id === 'string' && item.id.trim()
                ? item.id.trim()
                : `qz-${idx + 1}`,
            question,
            options,
            correctIndex,
            explanation,
          };
        })
        .filter((q): q is StudyQuizQuestion => q !== null)
    : [];

  return {
    id,
    courseCode,
    sourceTitle,
    generatedAt,
    cheatSheet,
    flashcards,
    quiz,
  };
}

export function loadAllStudyPacks(): Record<string, StudyPack> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const result: Record<string, StudyPack> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const clean = sanitizeStoredPack(value);
      if (clean) {
        result[key] = clean;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function persistAllStudyPacks(packs: Record<string, StudyPack>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(packs));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function getStudyPack(courseCode: string, sourceId: string): StudyPack | null {
  const all = loadAllStudyPacks();
  const key = makeStudyPackKey(courseCode, sourceId);
  return all[key] ?? null;
}

export function getCourseStudyPacks(courseCode: string): Record<string, StudyPack> {
  const normalized = normalizeCourseCode(courseCode);
  const prefix = `${normalized}::`;
  const all = loadAllStudyPacks();
  const out: Record<string, StudyPack> = {};
  for (const [key, pack] of Object.entries(all)) {
    if (key.startsWith(prefix)) {
      const sourceId = key.slice(prefix.length);
      out[sourceId] = pack;
    }
  }
  return out;
}

export function getCourseStudyStats(courseCode: string): CourseStudyStats {
  const coursePacks = Object.values(getCourseStudyPacks(courseCode));
  let totalCards = 0;
  let masteredCards = 0;
  for (const pack of coursePacks) {
    totalCards += pack.flashcards.length;
    for (const card of pack.flashcards) {
      if (card.mastery === 'mastered') {
        masteredCards += 1;
      }
    }
  }
  return {
    packCount: coursePacks.length,
    totalCards,
    masteredCards,
  };
}

export function saveStudyPack(
  courseCode: string,
  sourceId: string,
  pack: StudyPack,
  preserveCustomCards = true
): StudyPack {
  const all = loadAllStudyPacks();
  const key = makeStudyPackKey(courseCode, sourceId);
  const existing = all[key];

  let mergedFlashcards = pack.flashcards;
  if (preserveCustomCards && existing) {
    const existingCustom = existing.flashcards.filter((c) => c.isCustom);
    if (existingCustom.length > 0) {
      const incomingIds = new Set(pack.flashcards.map((c) => c.id));
      const preserved = existingCustom.filter((c) => !incomingIds.has(c.id));
      mergedFlashcards = [...pack.flashcards, ...preserved];
    }
  }

  const nextPack: StudyPack = {
    ...pack,
    id: key,
    courseCode: normalizeCourseCode(courseCode),
    flashcards: mergedFlashcards,
  };

  all[key] = nextPack;
  persistAllStudyPacks(all);
  return nextPack;
}

export function updateFlashcardMastery(
  courseCode: string,
  sourceId: string,
  cardId: string,
  mastery: FlashcardMastery
): StudyPack | null {
  const all = loadAllStudyPacks();
  const key = makeStudyPackKey(courseCode, sourceId);
  const existing = all[key];
  if (!existing) return null;

  const updated: StudyPack = {
    ...existing,
    flashcards: existing.flashcards.map((card) =>
      card.id === cardId ? { ...card, mastery } : card
    ),
  };
  all[key] = updated;
  persistAllStudyPacks(all);
  return updated;
}

export function addCustomFlashcard(
  courseCode: string,
  sourceId: string,
  sourceTitle: string,
  front: string,
  back: string
): StudyPack {
  const all = loadAllStudyPacks();
  const key = makeStudyPackKey(courseCode, sourceId);
  const existing = all[key];

  const newCard: StudyFlashcard = {
    id: newId('fc'),
    front: front.trim(),
    back: back.trim(),
    mastery: 'new',
    isCustom: true,
  };

  const nextPack: StudyPack = existing
    ? {
        ...existing,
        flashcards: [...existing.flashcards, newCard],
      }
    : {
        id: key,
        courseCode: normalizeCourseCode(courseCode),
        sourceTitle: sourceTitle.trim(),
        generatedAt: Date.now(),
        cheatSheet: [],
        flashcards: [newCard],
        quiz: [],
      };

  all[key] = nextPack;
  persistAllStudyPacks(all);
  return nextPack;
}

export function deleteCustomFlashcard(
  courseCode: string,
  sourceId: string,
  cardId: string
): StudyPack | null {
  const all = loadAllStudyPacks();
  const key = makeStudyPackKey(courseCode, sourceId);
  const existing = all[key];
  if (!existing) return null;

  const updated: StudyPack = {
    ...existing,
    flashcards: existing.flashcards.filter((c) => c.id !== cardId),
  };
  all[key] = updated;
  persistAllStudyPacks(all);
  return updated;
}

function parseGeminiStudyPackJson(
  rawText: string,
  packId: string,
  courseCode: string,
  sourceTitle: string
): StudyPack | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonStart = cleaned.indexOf('{');
  const jsonEnd = cleaned.lastIndexOf('}');
  if (jsonStart < 0 || jsonEnd <= jsonStart) return null;

  try {
    const parsed: unknown = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));
    if (!isRecord(parsed)) return null;

    const cheatSheet = Array.isArray(parsed.cheatSheet)
      ? parsed.cheatSheet
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
          .slice(0, 8)
      : [];

    const flashcards: StudyFlashcard[] = Array.isArray(parsed.flashcards)
      ? parsed.flashcards
          .filter((item): item is Record<string, unknown> => isRecord(item))
          .map((item): StudyFlashcard | null => {
            const front = typeof item.front === 'string' ? item.front.trim() : '';
            const back = typeof item.back === 'string' ? item.back.trim() : '';
            if (!front || !back) return null;
            return {
              id: newId('fc'),
              front,
              back,
              mastery: 'new',
            };
          })
          .filter((c): c is StudyFlashcard => c !== null)
          .slice(0, 12)
      : [];

    const quiz: StudyQuizQuestion[] = Array.isArray(parsed.quiz)
      ? parsed.quiz
          .filter((item): item is Record<string, unknown> => isRecord(item))
          .map((item) => {
            const question = typeof item.question === 'string' ? item.question.trim() : '';
            const options = Array.isArray(item.options)
              ? item.options
                  .filter((opt): opt is string => typeof opt === 'string' && opt.trim().length > 0)
                  .map((opt) => opt.trim())
                  .slice(0, 4)
              : [];
            const explanation =
              typeof item.explanation === 'string' && item.explanation.trim()
                ? item.explanation.trim()
                : 'Review the core concept from this lecture.';
            if (!question || options.length < 4) return null;
            const rawIdx =
              typeof item.correctIndex === 'number' ? Math.floor(item.correctIndex) : 0;
            const correctIndex = rawIdx >= 0 && rawIdx < options.length ? rawIdx : 0;
            return {
              id: newId('qz'),
              question,
              options,
              correctIndex,
              explanation,
            };
          })
          .filter((q): q is StudyQuizQuestion => q !== null)
          .slice(0, 5)
      : [];

    if (flashcards.length === 0 && quiz.length === 0 && cheatSheet.length === 0) {
      return null;
    }

    return {
      id: packId,
      courseCode: normalizeCourseCode(courseCode),
      sourceTitle: sourceTitle.trim(),
      generatedAt: Date.now(),
      cheatSheet,
      flashcards,
      quiz,
    };
  } catch {
    return null;
  }
}

export async function generateStudyPackWithGemini({
  apiKey,
  courseCode,
  courseName,
  sourceId,
  sourceTitle,
  syllabusContext,
  assessmentContext,
}: GenerateStudyPackParams): Promise<GenerateStudyPackResult> {
  const trimmedKey = (apiKey ?? '').trim();
  if (!trimmedKey) {
    return {
      ok: false,
      code: 'missing_key',
      error:
        'No Gemini API key configured. Add your key in Settings to generate AI study packs, or create custom flashcards offline right now.',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      code: 'offline',
      error:
        'You appear to be offline. Cached study packs remain available, and you can add custom flashcards offline anytime.',
    };
  }

  const normalizedCode = normalizeCourseCode(courseCode);
  const resolvedSourceId =
    sourceId?.trim() ||
    sourceTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
    'source';
  const packId = makeStudyPackKey(normalizedCode, resolvedSourceId);

  const prompt = [
    'You are an expert university exam-prep tutor for a UKH (University of Kurdistan Hewler) BSc Computer Science & AI student.',
    'Generate a high-yield study pack for the given course topic and return ONLY valid JSON matching this exact schema:',
    '{',
    '  "cheatSheet": [string],',
    '  "flashcards": [{ "front": string, "back": string }],',
    '  "quiz": [{ "question": string, "options": [string, string, string, string], "correctIndex": number, "explanation": string }]',
    '}',
    '',
    'Strict requirements:',
    '- cheatSheet: 5 to 7 crisp, high-yield exam bullet points (formulas, rules, key distinctions, common exam traps). No leading bullet symbols.',
    '- flashcards: 8 to 10 focused active-recall Q&A cards (concise prompt on front, clear direct answer on back).',
    '- quiz: exactly 5 university-level multiple-choice questions, each with 4 plausible options, 0-based correctIndex (0..3), and a concise 1-sentence explanation.',
    '- No markdown code fences, no extra prose outside the JSON object.',
    '',
    `Course: ${normalizedCode} — ${courseName}`,
    `Topic / Source: ${sourceTitle}`,
    syllabusContext ? `Syllabus Context: ${syllabusContext}` : '',
    assessmentContext ? `Assessment Context: ${assessmentContext}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_STUDY_MODEL}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 2400,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      let detail = `Gemini API error (HTTP ${res.status})`;
      if (res.status === 401 || res.status === 403) {
        detail = 'Gemini API key was rejected. Check your key in Settings, or add manual flashcards offline.';
      } else if (res.status === 429) {
        detail = 'Gemini rate limit reached. Try again in a moment, or review cached packs & custom flashcards.';
      }
      return { ok: false, code: 'api_error', error: detail };
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText =
      data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    const parsed = parseGeminiStudyPackJson(rawText, packId, normalizedCode, sourceTitle);

    if (!parsed) {
      return {
        ok: false,
        code: 'parse_error',
        error: 'Gemini returned an unexpected format. Tap Regenerate to try again, or add custom cards offline.',
      };
    }

    const saved = saveStudyPack(normalizedCode, resolvedSourceId, parsed, true);
    return { ok: true, pack: saved };
  } catch {
    return {
      ok: false,
      code: 'offline',
      error:
        'Could not reach Gemini (network offline or blocked). You can still open cached packs or add custom flashcards offline.',
    };
  }
}
