import type { PhoenixState } from '../types/phoenix';
import type { MoodleAlert } from './moodleAiOverview';

export interface RagChunk {
  id: string;
  source: string;
  category: string;
  text: string;
  hash: string;
  vector: number[];
  updatedAt: number;
}

export interface RagRetrievalResult {
  contextText: string;
  retrievedCount: number;
  totalChunks: number;
  retrievalMs: number;
  topSources: string[];
}

const DB_NAME = 'phoenix-rag-v1';
const STORE_NAME = 'chunks';
const VECTOR_DIM = 256;

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'should', 'can', 'could', 'may',
  'might', 'my', 'me', 'i', 'you', 'your', 'it', 'its', 'this', 'that', 'these',
  'those', 'what', 'when', 'where', 'who', 'how', 'please', 'just', 'about',
]);

// Domain synonyms so short queries ("prayers", "food", "exam", "slides") strongly hit relevant chunks
const SYNONYM_MAP: Record<string, string[]> = {
  exam: ['deadline', 'test', 'quiz', 'midterm', 'final', 'study', 'ukh', 'university'],
  quiz: ['exam', 'deadline', 'test', 'ukh', 'university'],
  assignment: ['deadline', 'homework', 'project', 'moodle', 'ukh'],
  due: ['deadline', 'exam', 'assignment', 'homework', 'moodle'],
  class: ['timetable', 'schedule', 'ukh', 'university', 'course', 'module'],
  slides: ['materials', 'pdf', 'moodle', 'lecture', 'ukh'],
  prayer: ['masjid', 'fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'fasting'],
  prayers: ['masjid', 'fajr', 'dhuhr', 'asr', 'maghrib', 'isha'],
  fast: ['fasting', 'masjid', 'ramadan', 'sunnah'],
  food: ['meal', 'nutrition', 'calories', 'protein', 'macros', 'gym'],
  meal: ['food', 'nutrition', 'calories', 'protein', 'macros', 'gym'],
  eat: ['food', 'meal', 'nutrition', 'calories', 'protein'],
  ate: ['food', 'meal', 'nutrition', 'calories', 'protein'],
  water: ['hydration', 'liters', 'nutrition', 'gym'],
  workout: ['gym', 'exercise', 'steps', 'weight', 'fitness'],
  task: ['promise', 'habit', 'townhall', 'todo'],
  boxing: ['dojo', 'training', 'rounds', 'sparring'],
  restaurant: ['esf', 'ember', 'smoke', 'sales', 'marketing'],
};

function fnv1aHash(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function quickContentHash(text: string): string {
  return `${text.length}:${fnv1aHash(text).toString(36)}`;
}

function tokenize(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  return words;
}

/**
 * Generates a normalized 256-dim dense semantic vector using signed feature hashing
 * over unigrams, character trigrams (for partial/course-code matches like MAT119),
 * bigrams, and domain synonym expansion. Runs in < 1ms locally with $0 API cost.
 */
export function embedTextLocal(text: string): number[] {
  const vec = new Float32Array(VECTOR_DIM);
  const tokens = tokenize(text);

  const addFeature = (feat: string, weight: number) => {
    const h = fnv1aHash(feat);
    const idx = h % VECTOR_DIM;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    addFeature(`w:${tok}`, 2.0);

    // Character trigrams for fuzzy & course-code matching (e.g. "cse102" <-> "cse")
    if (tok.length >= 4) {
      for (let j = 0; j <= tok.length - 3; j += 1) {
        addFeature(`c:${tok.slice(j, j + 3)}`, 0.45);
      }
    }

    // Word bigrams for phrase fidelity
    if (i + 1 < tokens.length) {
      addFeature(`b:${tok}_${tokens[i + 1]}`, 1.3);
    }

    // Domain synonyms
    const syns = SYNONYM_MAP[tok];
    if (syns) {
      for (const s of syns) {
        addFeature(`w:${s}`, 0.9);
      }
    }
  }

  // L2-normalize to unit length so dot product == cosine similarity
  let normSq = 0;
  for (let i = 0; i < VECTOR_DIM; i += 1) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  const out = new Array<number>(VECTOR_DIM);
  for (let i = 0; i < VECTOR_DIM; i += 1) {
    out[i] = Math.round((vec[i] / norm) * 10000) / 10000;
  }
  return out;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
  }
  return dot;
}

function openRagDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readAllStoredChunks(): Promise<Map<string, RagChunk>> {
  const map = new Map<string, RagChunk>();
  const db = await openRagDb();
  if (!db) return map;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as RagChunk[]) : [];
        for (const r of rows) {
          if (r && typeof r.id === 'string') map.set(r.id, r);
        }
        db.close();
        resolve(map);
      };
      req.onerror = () => {
        db.close();
        resolve(map);
      };
    } catch {
      db.close();
      resolve(map);
    }
  });
}

async function persistChangedChunks(toPut: RagChunk[], toDeleteIds: string[]): Promise<void> {
  if (toPut.length === 0 && toDeleteIds.length === 0) return;
  const db = await openRagDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const chunk of toPut) store.put(chunk);
      for (const id of toDeleteIds) store.delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export function buildRawChunksFromState(
  state: PhoenixState,
  todayKey: string,
  cachedAlerts: MoodleAlert[] = []
): Array<{ id: string; source: string; category: string; text: string }> {
  const chunks: Array<{ id: string; source: string; category: string; text: string }> = [];

  // 1. UKH University Deadlines & Exams
  const openDeadlines = state.university.deadlines
    .filter((d) => !d.completed)
    .sort((a, b) => a.date.localeCompare(b.date));
  chunks.push({
    id: 'uni_deadlines',
    source: 'UKH Deadlines & Exams',
    category: 'university',
    text:
      `UKH University Upcoming Deadlines, Exams, Quizzes & Assignments (${openDeadlines.length}):\n` +
      (openDeadlines.length > 0
        ? openDeadlines
            .slice(0, 18)
            .map(
              (d) =>
                `- ${d.date}${d.time ? ` ${d.time}` : ''} [${d.kind}] ${d.moduleTitle ? `${d.moduleTitle}: ` : ''}${d.title}${d.notes ? ` | Study/Notes: ${d.notes.slice(0, 220)}` : ''}`
            )
            .join('\n')
        : 'No upcoming deadlines.'),
  });

  // 2. UKH Timetable
  if (state.university.timetable.length > 0) {
    chunks.push({
      id: 'uni_timetable',
      source: 'UKH Timetable',
      category: 'university',
      text:
        `UKH Weekly Class Timetable (${state.university.currentYear} Sem ${state.university.currentSemester}):\n` +
        state.university.timetable
          .map(
            (slot) =>
              `- ${slot.day} ${slot.startTime}-${slot.endTime}: ${slot.moduleTitle}${slot.room ? ` (${slot.room})` : ''}${slot.kind ? ` · ${slot.kind}` : ''}`
          )
          .join('\n'),
    });
  }

  // 3. Per-Course Moodle Materials & Grades (separate chunk per course so RAG pulls only the asked course!)
  const matEntries = Object.entries(state.university.moodleMaterials ?? {});
  for (const [courseName, mats] of matEntries) {
    const rec = state.university.moduleRecords[courseName];
    const gradesTxt =
      rec && rec.items.length > 0
        ? `Grades: ${rec.items.map((g) => `${g.label} ${g.score}% (wt ${g.weight}%)`).join(', ')}. Attendance: ${rec.attended} attended / ${rec.missed} missed.`
        : '';
    chunks.push({
      id: `uni_course_${fnv1aHash(courseName).toString(36)}`,
      source: `UKH Course: ${courseName}`,
      category: 'university',
      text:
        `UKH Course ${courseName}\n${gradesTxt}\nMaterials (${mats.length}): ` +
        mats
          .slice(0, 25)
          .map((m) => `${m.title} [${m.type}, ${m.section}]`)
          .join('; '),
    });
  }

  // 4. Recent Moodle Announcements / Alerts (each alert as its own chunk)
  for (const alert of cachedAlerts.slice(0, 12)) {
    chunks.push({
      id: `uni_alert_${alert.id}`,
      source: `Moodle Alert: ${alert.course || 'UKH'}`,
      category: 'university',
      text: [
        `Moodle Announcement/Alert (${alert.course || 'UKH'} · ${alert.kind}): ${alert.title}`,
        alert.aiOverview?.summary ? `AI Summary: ${alert.aiOverview.summary}` : '',
        alert.body ? `Details: ${alert.body.slice(0, 700)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }

  // 5. Masjid (Prayers, Fasting, Quran)
  const prayersToday = state.prayersCompleted[todayKey] ?? [];
  const fastingToday = state.fastingLog?.[todayKey]?.type ?? 'none';
  chunks.push({
    id: 'masjid_today',
    source: 'The Masjid',
    category: 'masjid',
    text:
      `The Masjid (${todayKey}, ${state.prayerSettings.cityLabel}):\n` +
      `Prayers logged today (${prayersToday.length}/5): ${prayersToday.length > 0 ? prayersToday.join(', ') : 'none'}.\n` +
      `Fasting today: ${fastingToday}. Total fasting days logged: ${Object.keys(state.fastingLog ?? {}).length}.\n` +
      `Quran last page: ${state.quranProgress.lastPage}.`,
  });

  // 6. Nutrition & Hydration
  const todayFoods = state.foodEntries.filter((f) => f.date === todayKey);
  const cals = Math.round(todayFoods.reduce((s, f) => s + f.calories, 0));
  const protein = Math.round(todayFoods.reduce((s, f) => s + f.protein, 0));
  const carbs = Math.round(todayFoods.reduce((s, f) => s + f.carbs, 0));
  const fat = Math.round(todayFoods.reduce((s, f) => s + f.fat, 0));
  const water = Number((state.dailyWater[todayKey] ?? 0).toFixed(2));
  chunks.push({
    id: 'gym_nutrition',
    source: 'Gym Nutrition & Water',
    category: 'gym',
    text:
      `Nutrition & Food Today (${todayKey}):\n` +
      `Totals: ${cals}/${state.nutritionTargets.calories} kcal, Protein ${protein}/${state.nutritionTargets.protein}g, Carbs ${carbs}/${state.nutritionTargets.carbs}g, Fat ${fat}/${state.nutritionTargets.fat}g.\n` +
      `Water: ${water}/${state.nutritionTargets.waterLiters}L.\n` +
      `Meals today: ${todayFoods.length > 0 ? todayFoods.map((f) => `${f.name} (${f.meal}, ${f.calories}kcal, ${f.protein}g P)`).join('; ') : 'none'}.`,
  });

  // 7. Gym Workouts, Steps & Bodyweight
  const steps = state.dailySteps[todayKey] ?? 0;
  const latestWeight = state.measurements.find((m) => typeof m.weightKg === 'number')?.weightKg;
  const recentWorkouts = state.workouts
    .slice(0, 5)
    .map((w) => `${w.date}: ${w.title} (${w.exercises.length} exercises)`)
    .join('; ');
  chunks.push({
    id: 'gym_training',
    source: 'Phoenix Gym & Steps',
    category: 'gym',
    text:
      `Phoenix Gym & Fitness (${todayKey}):\n` +
      `Steps today: ${steps}/${state.settings.stepGoal}.${latestWeight ? ` Latest bodyweight: ${latestWeight}kg.` : ''}\n` +
      `Total workouts logged: ${state.workouts.length}. Recent: ${recentWorkouts || 'none'}.\n` +
      `Saved recipes: ${state.recipes.length}.`,
  });

  // 8. Town Hall (Promises, Habits, Skills)
  const todayPromises = state.promises.filter((p) => p.date === todayKey);
  chunks.push({
    id: 'townhall_today',
    source: 'Town Hall HQ',
    category: 'townhall',
    text:
      `Town Hall HQ (${todayKey}):\n` +
      `Promises today: ${todayPromises.length > 0 ? todayPromises.map((p) => `[${p.status}] ${p.text} (${p.category})`).join('; ') : 'none'}.\n` +
      `Habits: ${state.habits.length > 0 ? state.habits.map((h) => `${h.name}: ${h.completedDates.includes(todayKey) ? 'done' : 'pending'}`).join('; ') : 'none'}.\n` +
      `Top skills: ${state.skills.slice(0, 6).map((s) => `${s.name} (${(s.loggedMinutes / 60).toFixed(1)}h)`).join(', ')}.`,
  });

  // 9. Dojo & Ember Smoke & Flavor
  const recentDojo = state.dojoSessions
    .slice(0, 4)
    .map((d) => `${d.date}: ${d.style} ${d.rounds}rds (${d.focus})`)
    .join('; ');
  const openRestTasks = state.restaurantTasks
    .filter((t) => !t.done)
    .slice(0, 8)
    .map((t) => `[${t.area}] ${t.title}`)
    .join('; ');
  chunks.push({
    id: 'dojo_esf',
    source: 'Dojo & Ember Smoke & Flavor',
    category: 'dojo_esf',
    text:
      `The Dojo & Ember Smoke & Flavor HQ:\n` +
      `Dojo sessions (${state.dojoSessions.length}): ${recentDojo || 'none'}.\n` +
      `ESF open tasks: ${openRestTasks || 'none'}. Sales reps logged today: ${state.salesRepsLogged}.`,
  });

  return chunks;
}

const CACHED_ALERTS_LS_KEY = 'phoenix_rag_moodle_alerts_v1';

export function saveMoodleAlertsForRag(alerts: MoodleAlert[]): void {
  try {
    localStorage.setItem(CACHED_ALERTS_LS_KEY, JSON.stringify(alerts.slice(0, 15)));
  } catch {
    // Ignore storage quota
  }
}

export function loadMoodleAlertsForRag(): MoodleAlert[] {
  try {
    const raw = localStorage.getItem(CACHED_ALERTS_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MoodleAlert[]) : [];
  } catch {
    return [];
  }
}

/**
 * Syncs changed state chunks into the IndexedDB Vector DB and retrieves ONLY the
 * top-K most relevant chunks for `query`, reducing prompt tokens & Gemini latency.
 */
export async function retrieveRagContext(
  query: string,
  state: PhoenixState,
  todayKey: string,
  topK = 5
): Promise<RagRetrievalResult> {
  const start = performance.now();
  const cachedAlerts = loadMoodleAlertsForRag();
  const rawChunks = buildRawChunksFromState(state, todayKey, cachedAlerts);
  const storedMap = await readAllStoredChunks();

  const activeChunks: RagChunk[] = [];
  const toPut: RagChunk[] = [];
  const activeIds = new Set<string>();
  const now = Date.now();

  for (const raw of rawChunks) {
    activeIds.add(raw.id);
    const hash = quickContentHash(raw.text);
    const existing = storedMap.get(raw.id);
    if (existing && existing.hash === hash && Array.isArray(existing.vector)) {
      activeChunks.push(existing);
    } else {
      const created: RagChunk = {
        id: raw.id,
        source: raw.source,
        category: raw.category,
        text: raw.text,
        hash,
        vector: embedTextLocal(`${raw.source} ${raw.text}`),
        updatedAt: now,
      };
      activeChunks.push(created);
      toPut.push(created);
    }
  }

  const toDeleteIds: string[] = [];
  for (const oldId of storedMap.keys()) {
    if (!activeIds.has(oldId)) toDeleteIds.push(oldId);
  }

  // Persist updates asynchronously without blocking retrieval
  void persistChangedChunks(toPut, toDeleteIds);

  const qVec = embedTextLocal(query);
  const qLower = query.toLowerCase();
  const isBroadOverview =
    /\b(overview|today|day|summary|status|everything|plan|all)\b/i.test(qLower);

  const scored = activeChunks.map((chunk) => {
    let score = cosineSimilarity(qVec, chunk.vector);
    // Boost exact course code or keyword hits in source/text
    if (qLower.includes(chunk.category)) score += 0.25;
    if (isBroadOverview && ['uni_deadlines', 'masjid_today', 'gym_nutrition', 'townhall_today'].includes(chunk.id)) {
      score += 0.35;
    }
    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const picked = scored.slice(0, Math.min(topK, scored.length)).map((s) => s.chunk);

  const nowDate = new Date();
  const weekday = nowDate.toLocaleDateString('en-US', { weekday: 'long' });
  const localTime = nowDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  const contextText = [
    `Current Date & Time: ${weekday}, ${todayKey} ${localTime} (Erbil / Asia/Baghdad)`,
    `[RAG Vector DB: retrieved ${picked.length}/${activeChunks.length} relevant chunks]`,
    ...picked.map((c) => `### ${c.source}\n${c.text}`),
  ].join('\n\n');

  return {
    contextText,
    retrievedCount: picked.length,
    totalChunks: activeChunks.length,
    retrievalMs: Math.max(1, Math.round(performance.now() - start)),
    topSources: picked.map((c) => c.source),
  };
}
