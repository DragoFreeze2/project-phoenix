import type { PhoenixState } from '../types/phoenix';

export function getTodayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Clean-slate initial state — zero pre-populated dummy records across all 7 buildings.
 * Structural configuration only (Erbil prayer defaults, metric units, empty collections).
 */
export function createInitialState(): PhoenixState {
  return {
    promises: [],
    habits: [],
    reflections: {},
    skills: [],

    workouts: [],
    gymPlans: [],
    cardioEntries: [],
    exerciseNotes: {},
    pinnedCharts: [],
    healthSync: {
      appleHealthEnabled: false,
      stravaConnected: false,
      mcpBridgeEnabled: true,
    },
    dailySteps: {},
    measurements: [],
    gymGoals: [],
    progressPhotos: [],

    foodEntries: [],
    customStaples: [],
    dailyWater: {},
    nutritionTargets: {
      calories: 2400,
      protein: 170,
      carbs: 250,
      fat: 75,
      waterLiters: 3.0,
    },
    recipes: [],

    restaurantTasks: [],
    outreachContacts: [],
    salesRepsLogged: 0,

    dataCenterItems: [],
    aiProjects: [],

    prayerSettings: {
      cityLabel: 'Erbil, Kurdistan',
      latitude: 36.1911,
      longitude: 44.0092,
      timeZone: 'Asia/Baghdad',
      method: 'MuslimWorldLeague',
      madhab: 'shafi',
      offsets: {
        fajr: 0,
        sunrise: 0,
        dhuhr: 0,
        asr: 0,
        maghrib: 0,
        isha: 0,
      },
    },
    prayersCompleted: {},
    quranProgress: {
      lastPage: 1,
      lastSurah: 1,
      lastAyah: 1,
      bookmarks: [],
      memorizedSurahs: {},
      readingDays: [],
      dailyStats: {},
      mistakes: [],
    },
    azkarProgress: {},
    hadithFavorites: [],

    dojoSessions: [],
    kickUpMilestones: [],

    chatHistory: [],
    settings: {
      geminiApiKey: '',
      geminiModel: 'gemini-2.5-flash',
      timeOfDay: 'auto',
      stepGoal: 10000,
      show3DLabels: true,
      soundEnabled: true,
      autoOrbit: false,
    },
  };
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Safely merges partial persisted/imported state onto a fresh clean-slate baseline,
 * validating arrays/records and optionally preserving the live Gemini API key.
 */
export function mergePhoenixState(
  parsed: Partial<PhoenixState>,
  preserveGeminiApiKey?: string
): PhoenixState {
  const base = createInitialState();

  const incomingNutrition: Record<string, unknown> = isPlainRecord(parsed.nutritionTargets)
    ? parsed.nutritionTargets
    : {};
  const incomingPrayer: Record<string, unknown> = isPlainRecord(parsed.prayerSettings)
    ? parsed.prayerSettings
    : {};
  const incomingOffsets: Record<string, unknown> = isPlainRecord(incomingPrayer.offsets)
    ? incomingPrayer.offsets
    : {};
  const incomingSettings: Record<string, unknown> = isPlainRecord(parsed.settings)
    ? parsed.settings
    : {};
  const incomingHealthSync: Record<string, unknown> = isPlainRecord(parsed.healthSync)
    ? parsed.healthSync
    : {};
  const incomingQuran: Record<string, unknown> = isPlainRecord(parsed.quranProgress)
    ? parsed.quranProgress
    : {};

  const incomingKey =
    typeof incomingSettings.geminiApiKey === 'string' ? incomingSettings.geminiApiKey.trim() : '';
  const finalApiKey = incomingKey || (preserveGeminiApiKey?.trim() ?? '');

  const incomingTimeZone =
    typeof incomingPrayer.timeZone === 'string' && incomingPrayer.timeZone.trim()
      ? incomingPrayer.timeZone.trim()
      : base.prayerSettings.timeZone;

  const cleanRecords = <T,>(arr: unknown, fallback: T[]): T[] =>
    Array.isArray(arr) ? (arr.filter((item) => isPlainRecord(item)) as T[]) : fallback;

  return {
    promises: cleanRecords(parsed.promises, base.promises),
    habits: cleanRecords(parsed.habits, base.habits),
    reflections: isPlainRecord(parsed.reflections)
      ? (parsed.reflections as PhoenixState['reflections'])
      : base.reflections,
    skills: cleanRecords(parsed.skills, base.skills),

    workouts: cleanRecords(parsed.workouts, base.workouts),
    gymPlans: cleanRecords(parsed.gymPlans, base.gymPlans),
    cardioEntries: cleanRecords(parsed.cardioEntries, base.cardioEntries),
    exerciseNotes: isPlainRecord(parsed.exerciseNotes)
      ? (parsed.exerciseNotes as PhoenixState['exerciseNotes'])
      : base.exerciseNotes,
    pinnedCharts: cleanRecords(parsed.pinnedCharts, base.pinnedCharts),
    healthSync: {
      ...base.healthSync,
      ...(incomingHealthSync as Partial<PhoenixState['healthSync']>),
    },
    dailySteps: isPlainRecord(parsed.dailySteps)
      ? (parsed.dailySteps as PhoenixState['dailySteps'])
      : base.dailySteps,
    measurements: cleanRecords(parsed.measurements, base.measurements),
    gymGoals: cleanRecords(parsed.gymGoals, base.gymGoals),
    progressPhotos: cleanRecords(parsed.progressPhotos, base.progressPhotos),

    foodEntries: cleanRecords(parsed.foodEntries, base.foodEntries),
    customStaples: cleanRecords(parsed.customStaples, base.customStaples),
    dailyWater: isPlainRecord(parsed.dailyWater)
      ? (parsed.dailyWater as PhoenixState['dailyWater'])
      : base.dailyWater,
    nutritionTargets: {
      ...base.nutritionTargets,
      ...(incomingNutrition as Partial<PhoenixState['nutritionTargets']>),
    },
    recipes: cleanRecords(parsed.recipes, base.recipes),

    restaurantTasks: cleanRecords(parsed.restaurantTasks, base.restaurantTasks),
    outreachContacts: cleanRecords(parsed.outreachContacts, base.outreachContacts),
    salesRepsLogged:
      typeof parsed.salesRepsLogged === 'number' && Number.isFinite(parsed.salesRepsLogged) && parsed.salesRepsLogged >= 0
        ? parsed.salesRepsLogged
        : base.salesRepsLogged,

    dataCenterItems: cleanRecords(parsed.dataCenterItems, base.dataCenterItems),
    aiProjects: cleanRecords(parsed.aiProjects, base.aiProjects),

    prayerSettings: {
      ...base.prayerSettings,
      ...(incomingPrayer as Partial<PhoenixState['prayerSettings']>),
      timeZone: incomingTimeZone,
      offsets: {
        ...base.prayerSettings.offsets,
        ...(incomingOffsets as Partial<PhoenixState['prayerSettings']['offsets']>),
      },
    },
    prayersCompleted: isPlainRecord(parsed.prayersCompleted)
      ? (parsed.prayersCompleted as PhoenixState['prayersCompleted'])
      : base.prayersCompleted,
    quranProgress: {
      lastPage:
        typeof incomingQuran.lastPage === 'number' && incomingQuran.lastPage >= 1 && incomingQuran.lastPage <= 604
          ? incomingQuran.lastPage
          : base.quranProgress.lastPage,
      lastSurah:
        typeof incomingQuran.lastSurah === 'number' && incomingQuran.lastSurah >= 1 && incomingQuran.lastSurah <= 114
          ? incomingQuran.lastSurah
          : base.quranProgress.lastSurah,
      lastAyah:
        typeof incomingQuran.lastAyah === 'number' && incomingQuran.lastAyah >= 1
          ? incomingQuran.lastAyah
          : base.quranProgress.lastAyah,
      bookmarks: cleanRecords(incomingQuran.bookmarks, base.quranProgress.bookmarks),
      memorizedSurahs: isPlainRecord(incomingQuran.memorizedSurahs)
        ? (incomingQuran.memorizedSurahs as Record<number, number>)
        : base.quranProgress.memorizedSurahs,
      readingDays: Array.isArray(incomingQuran.readingDays)
        ? incomingQuran.readingDays.filter((d): d is string => typeof d === 'string')
        : base.quranProgress.readingDays,
      dailyStats: isPlainRecord(incomingQuran.dailyStats)
        ? (incomingQuran.dailyStats as PhoenixState['quranProgress']['dailyStats'])
        : base.quranProgress.dailyStats,
      mistakes: cleanRecords(incomingQuran.mistakes, base.quranProgress.mistakes),
    },
    azkarProgress: isPlainRecord(parsed.azkarProgress)
      ? (parsed.azkarProgress as PhoenixState['azkarProgress'])
      : base.azkarProgress,
    hadithFavorites: cleanRecords(parsed.hadithFavorites, base.hadithFavorites),

    dojoSessions: cleanRecords(parsed.dojoSessions, base.dojoSessions),
    kickUpMilestones: cleanRecords(parsed.kickUpMilestones, base.kickUpMilestones),

    chatHistory: cleanRecords(parsed.chatHistory, base.chatHistory),
    settings: {
      ...base.settings,
      ...(incomingSettings as Partial<PhoenixState['settings']>),
      geminiApiKey: finalApiKey,
    },
  };
}

export function parseAndMergeBackup(
  jsonStr: string,
  liveGeminiApiKey = ''
): { ok: true; state: PhoenixState } | { ok: false; error: string } {
  if (jsonStr.length > 2_000_000) {
    return { ok: false, error: 'Backup file exceeds 2 MB limit.' };
  }
  try {
    const parsed: unknown = JSON.parse(jsonStr, (key, val) =>
      key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : val
    );
    if (!isPlainRecord(parsed) || (!Array.isArray(parsed.workouts) && !Array.isArray(parsed.skills))) {
      return { ok: false, error: 'File does not look like a Project Phoenix backup.' };
    }
    const merged = mergePhoenixState(parsed as Partial<PhoenixState>, liveGeminiApiKey);
    return { ok: true, state: merged };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Invalid JSON file.' };
  }
}

export function computePhoenixMetrics(
  state: PhoenixState,
  todayKey: string
): {
  phoenixScore: number;
  buildingVitality: Record<PhoenixState['promises'][number]['category'], number>;
} {
  const todayPromises = state.promises.filter((p) => p.date === todayKey);
  const promisesRatio =
    todayPromises.length > 0
      ? todayPromises.filter((p) => p.status === 'kept').length / todayPromises.length
      : 0;

  const habitsDone = state.habits.filter((h) => h.completedDates.includes(todayKey)).length;
  const habitsRatio = state.habits.length > 0 ? habitsDone / state.habits.length : 0;
  const townhallRatio = Math.min(1, promisesRatio * 0.6 + habitsRatio * 0.4);

  const prayersDone = (state.prayersCompleted[todayKey] ?? []).length;
  const readQuranToday = state.quranProgress.readingDays.includes(todayKey);
  const masjidRatio = Math.min(1, (prayersDone / 5) * 0.8 + (readQuranToday ? 0.2 : 0));

  const stepsToday = state.dailySteps[todayKey] ?? 0;
  const workedOutToday = state.workouts.some((w) => w.date === todayKey);
  const todayFoods = state.foodEntries.filter((f) => f.date === todayKey);
  const protein = todayFoods.reduce((s, f) => s + f.protein, 0);
  const nutritionSub = Math.min(
    1,
    (protein / Math.max(1, state.nutritionTargets.protein)) * 0.7 + (todayFoods.length > 0 ? 0.3 : 0)
  );
  const gymRatio = Math.min(
    1,
    (stepsToday / Math.max(1, state.settings.stepGoal)) * 0.3 +
      (workedOutToday ? 0.4 : 0) +
      nutritionSub * 0.35
  );

  const doneRest = state.restaurantTasks.filter((t) => t.done).length;
  const taskRatio = state.restaurantTasks.length > 0 ? doneRest / state.restaurantTasks.length : 0;
  const repsRatio = Math.min(1, Math.max(0, state.salesRepsLogged) / 5);
  const activeOutreach = state.outreachContacts.filter((c) => c.status !== 'to-contact').length;
  const outreachRatio =
    state.outreachContacts.length > 0 ? Math.min(1, activeOutreach / state.outreachContacts.length) : 0;
  const restPracticedToday = state.skills.some((s) => s.track === 'restaurant' && s.lastPracticed === todayKey);
  const restaurantRatio = Math.min(
    1,
    taskRatio * 0.45 + repsRatio * 0.25 + outreachRatio * 0.15 + (restPracticedToday ? 0.25 : 0)
  );

  const processedDc = state.dataCenterItems.filter((d) => d.status === 'sent' || d.status === 'archived').length;
  const processedRatio = state.dataCenterItems.length > 0 ? processedDc / state.dataCenterItems.length : 0;
  const shippedProjectBonus = state.aiProjects.some((p) => p.status === 'shipped') ? 0.25 : 0;
  const datacenterRatio = Math.min(1, processedRatio * 0.75 + shippedProjectBonus);

  const dojoToday = state.dojoSessions.some((s) => s.date === todayKey);
  const kuDone = state.kickUpMilestones.filter((m) => m.done).length;
  const dojoRatio = Math.min(
    1,
    (dojoToday ? 0.6 : 0) +
      (state.kickUpMilestones.length > 0 ? (kuDone / state.kickUpMilestones.length) * 0.5 : 0)
  );

  const vitality = {
    townhall: townhallRatio,
    masjid: masjidRatio,
    gym: gymRatio,
    restaurant: restaurantRatio,
    datacenter: datacenterRatio,
    dojo: dojoRatio,
  };

  const score = Math.round(
    townhallRatio * 20 +
      masjidRatio * 28 +
      gymRatio * 28 +
      restaurantRatio * 10 +
      datacenterRatio * 8 +
      dojoRatio * 6
  );

  return { phoenixScore: Math.min(100, Math.max(0, score)), buildingVitality: vitality };
}
