import type { PhoenixState } from '../types/phoenix';

export function getTodayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createInitialState(): PhoenixState {
  const today = getTodayKey();

  return {
    promises: [
      {
        id: 'prom-1',
        date: today,
        text: 'Log all 5 prayers on time at the Masjid',
        status: 'pending',
        category: 'masjid',
      },
      {
        id: 'prom-2',
        date: today,
        text: 'Hit 8,000+ steps on GBD-H2000 or complete a Gym session',
        status: 'pending',
        category: 'gym',
      },
      {
        id: 'prom-3',
        date: today,
        text: '25 min daily deep voice & resonance routine (no strain)',
        status: 'pending',
        category: 'restaurant',
      },
      {
        id: 'prom-4',
        date: today,
        text: 'Zero doomscrolling — route useful Reels straight to Kitchen or Data Center',
        status: 'pending',
        category: 'datacenter',
      },
    ],
    habits: [
      { id: 'hab-1', name: 'Morning Box Breathing / Physiological Sigh', building: 'townhall', completedDates: [] },
      { id: 'hab-2', name: 'Log Nutrition & Protein Target', building: 'kitchen', completedDates: [] },
      { id: 'hab-3', name: 'Voice Resonance Routine (30m cap)', building: 'restaurant', completedDates: [] },
      { id: 'hab-4', name: 'Sync GBD-H2000 Steps / Movement', building: 'gym', completedDates: [] },
      { id: 'hab-5', name: 'Nightly Honest Review (Promises Kept)', building: 'townhall', completedDates: [] },
    ],
    reflections: {},
    skills: [
      /* ---- Professional / Restaurant Track (User's 2 Selected) ---- */
      {
        id: 'sk-marketing-sales',
        name: 'Marketing & Sales',
        track: 'restaurant',
        building: 'restaurant',
        summary: 'Ember Smoke & Flavor Instagram growth, influencer/reviewer outreach, and live sales reps.',
        dailyCapMinutes: 240,
        targetHours: 85,
        loggedMinutes: 0,
        subtopics: ['Restaurant Instagram growth', 'Influencer & reviewer outreach', 'Live upselling & pitching reps'],
      },
      {
        id: 'sk-voice',
        name: 'Voice Training',
        track: 'restaurant',
        building: 'restaurant',
        summary: 'Pace-limited daily routine: diaphragmatic breathing, humming/lip trills, lower-pitch read-aloud, resonance.',
        dailyCapMinutes: 30,
        targetHours: 45,
        loggedMinutes: 0,
        subtopics: ['Diaphragmatic breathing (5m)', 'Humming & lip trills (5m)', 'Resonance read-aloud & playback (15m)'],
      },

      /* ---- Personal / Wow Skills (User's 8 Selected) ---- */
      {
        id: 'sk-focus',
        name: 'Focus & Composure',
        track: 'personal',
        building: 'townhall',
        summary: 'Physiological sigh, box breathing, Deep Work ultradian focus cycles, and distraction blocking.',
        dailyCapMinutes: 120,
        targetHours: 14,
        loggedMinutes: 0,
        subtopics: ['Physiological sigh & box breathing', '90-min Ultradian Deep Work cycles', 'Router / app distraction blocking'],
      },
      {
        id: 'sk-git',
        name: 'Git & GitHub Fundamentals',
        track: 'personal',
        building: 'datacenter',
        summary: 'Understand commits, branches, merges, and the AI Studio / Antigravity → GitHub → Vercel pipeline.',
        dailyCapMinutes: 180,
        targetHours: 10,
        loggedMinutes: 0,
        subtopics: ['Commits, staging & history', 'Branches & pull requests', 'Debugging Vercel deploys'],
      },
      {
        id: 'sk-social',
        name: 'Social & Speaking',
        track: 'personal',
        building: 'townhall',
        summary: 'Tactical empathy, frame control, mirroring, networking, PREP impromptu speaking, and FM DJ voice.',
        dailyCapMinutes: 180,
        targetHours: 55,
        loggedMinutes: 0,
        subtopics: ['Chris Voss tactical empathy & labeling', 'Frame control & mirroring', 'PREP impromptu speaking', 'FM DJ voice layer'],
      },
      {
        id: 'sk-mental',
        name: 'Mental Skills',
        track: 'personal',
        building: 'datacenter',
        summary: 'Analytical problem-solving, pattern recognition, PAO mnemonic archiving, and Trachtenberg speed math.',
        dailyCapMinutes: 120,
        targetHours: 50,
        loggedMinutes: 0,
        subtopics: ['Analytical problem-solving', 'PAO mnemonic memory system', 'Trachtenberg speed math'],
      },
      {
        id: 'sk-crisis',
        name: 'Conflict De-escalation & Crisis Psych',
        track: 'personal',
        building: 'townhall',
        summary: 'Stay calm under heat, diffuse high-tension situations, and read stress responses accurately.',
        dailyCapMinutes: 90,
        targetHours: 28,
        loggedMinutes: 0,
        subtopics: ['Tactical de-escalation scripts', 'Crisis psychology fundamentals', 'High-pressure composure'],
      },
      {
        id: 'sk-dojo',
        name: 'Physical / Dojo (Boxing & Kick-Up)',
        track: 'personal',
        building: 'dojo',
        summary: 'Shadowboxing fundamentals, footwork rounds, martial arts drills, and bodyweight kick-up progression.',
        dailyCapMinutes: 60,
        targetHours: 40,
        loggedMinutes: 0,
        subtopics: ['Stance, guard & jab-cross mechanics', 'Footwork & head movement rounds', 'Technical get-up → full kick-up'],
      },
      {
        id: 'sk-kurdish',
        name: 'Conversational Sorani Kurdish',
        track: 'personal',
        building: 'restaurant',
        summary: 'Start with commerce/transactional Erbil fluency (20–30h), then steady background climb toward B2.',
        dailyCapMinutes: 60,
        targetHours: 30,
        loggedMinutes: 0,
        subtopics: ['Commercial & restaurant phrases', 'Daily conversation & tutor reps', 'Listening immersion'],
      },
      {
        id: 'sk-trauma',
        name: 'Emergency Trauma Care (MARCH)',
        track: 'personal',
        building: 'dojo',
        summary: 'MARCH protocol fundamentals and finding an in-person Stop the Bleed / first-responder session.',
        dailyCapMinutes: 60,
        targetHours: 10,
        loggedMinutes: 0,
        subtopics: ['Check local Stop the Bleed course', 'MARCH algorithm sequence', 'Tourniquet & airway basics'],
      },
    ],

    workouts: [],
    dailySteps: {},
    measurements: [],
    gymGoals: [
      { id: 'gg-1', title: 'Hit 10,000 steps/day (Casio GBD-H2000)', target: '10,000 steps', current: '0 today', completed: false },
      { id: 'gg-2', title: '4 strength workouts per week (Caliber style)', target: '4 / week', current: '0 / 4', completed: false },
    ],
    progressPhotos: [],

    foodEntries: [],
    customStaples: [
      { id: 'stp-1', name: '4 Whole Eggs', calories: 290, protein: 24, carbs: 2, fat: 20, meal: 'breakfast' },
      { id: 'stp-2', name: '250g Chicken Breast', calories: 410, protein: 76, carbs: 0, fat: 9, meal: 'lunch' },
      { id: 'stp-3', name: '200g Basmati Rice', calories: 260, protein: 5, carbs: 56, fat: 1, meal: 'lunch' },
      { id: 'stp-4', name: 'Whey Protein Shake', calories: 130, protein: 26, carbs: 3, fat: 2, meal: 'snack' },
      { id: 'stp-5', name: 'Smoked Brisket Plate (200g)', calories: 560, protein: 48, carbs: 4, fat: 38, meal: 'dinner' },
    ],
    dailyWater: {},
    nutritionTargets: {
      calories: 2400,
      protein: 170,
      carbs: 240,
      fat: 75,
      waterLiters: 3.0,
    },
    recipes: [
      {
        id: 'rec-1',
        title: 'High-Protein Smoked Chicken Bowl',
        sourceUrl: '',
        tags: ['high-protein', 'meal-prep', 'smoke'],
        ingredients: ['250g smoked chicken breast', '200g basmati rice', 'Garlic yogurt sauce', 'Pickled onions & sumac'],
        notes: 'Quick post-gym staple. Share any Instagram Reel or TikTok recipe link to auto-save here.',
        calories: 640,
        protein: 58,
        createdAt: today,
      },
    ],

    restaurantTasks: [
      {
        id: 'rt-1',
        title: 'List 15 Erbil food reviewers & local pages for Ember Smoke & Flavor outreach',
        area: 'marketing',
        done: false,
        notes: 'Reverse-engineer top BBQ accounts before pitching.',
      },
      {
        id: 'rt-2',
        title: 'Practice 5 live sales / upsell conversations (family, friends, customers)',
        area: 'sales',
        done: false,
        notes: 'Apply Chris Voss labeling + calm voice pacing.',
      },
      {
        id: 'rt-3',
        title: 'Record 60-sec voiceover describing what real wood-smoking is',
        area: 'voice',
        done: false,
      },
    ],
    outreachContacts: [
      {
        id: 'oc-1',
        name: 'Erbil Food Explorer (Sample)',
        handle: '@erbilfood',
        role: 'reviewer',
        status: 'to-contact',
        notes: 'Invite for smoked brisket tasting reel.',
      },
    ],
    salesRepsLogged: 0,

    dataCenterItems: [
      {
        id: 'dc-1',
        title: 'Share Reels & Telegram saves straight into Phoenix',
        url: 'https://aistudio.google.com/',
        category: 'workflow',
        targetAgent: 'both',
        summary: 'Install Phoenix as a PWA on your phone. Next time you see an AI skill, prompt, or connector Reel, tap Share → Phoenix to route it here.',
        promptSnippet: 'Review my saved Data Center inbox and turn the top AI workflow into a concrete skill I can use this week.',
        status: 'inbox',
        createdAt: today,
      },
    ],
    aiProjects: [
      {
        id: 'proj-1',
        name: 'Project Phoenix — 3D City OS',
        platform: 'github',
        url: 'https://github.com/DragoFreeze2/project-phoenix',
        status: 'active',
        notes: 'Live PWA on GitHub Pages — auto-deploys on push to main.',
      },
      {
        id: 'proj-2',
        name: 'Ember Smoke & Flavor (ESF)',
        platform: 'github',
        url: 'https://github.com/DragoFreeze2/esf',
        status: 'active',
        notes: 'Restaurant web presence & marketing tools for ESF Erbil.',
      },
      {
        id: 'proj-3',
        name: 'Google AI Studio Workspace',
        platform: 'ai-studio',
        url: 'https://aistudio.google.com/',
        status: 'active',
        notes: 'Prompt prototyping & free Gemini API key console.',
      },
    ],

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

    dojoSessions: [],
    kickUpMilestones: [
      { id: 'ku-1', title: 'Technical get-up (controlled floor-to-stance)', done: false },
      { id: 'ku-2', title: 'Bridge & shoulder mobility warm-up (5 sessions)', done: false },
      { id: 'ku-3', title: 'Candle roll to explosive hip snap on mat', done: false },
      { id: 'ku-4', title: 'Hands-assisted kip-up landing in squat', done: false },
      { id: 'ku-5', title: 'Clean standing kick-up (3 reps in a row)', done: false },
    ],

    chatHistory: [
      {
        id: 'msg-welcome',
        role: 'assistant',
        content:
          "Welcome back to Project Phoenix. Your city is built — 7 buildings, your 10 chosen skills, Erbil prayer times with per-prayer offsets, and a live link router for Reels.\n\nStart small today: keep one promise in Town Hall, check off your next prayer in the Masjid, or drop a Reel link in the Quick Share button up top.",
        timestamp: new Date().toISOString(),
      },
    ],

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
 * Safely merges partial persisted/imported state onto a fresh baseline, validating arrays/records,
 * safely merging nutritionTargets & prayerSettings, and optionally preserving the live Gemini API key.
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

  const incomingKey =
    typeof incomingSettings.geminiApiKey === 'string' ? incomingSettings.geminiApiKey.trim() : '';
  const finalApiKey = incomingKey || (preserveGeminiApiKey?.trim() ?? '');

  const incomingTimeZone =
    typeof incomingPrayer.timeZone === 'string' && incomingPrayer.timeZone.trim()
      ? incomingPrayer.timeZone.trim()
      : base.prayerSettings.timeZone;

  const cleanRecords = <T,>(arr: unknown, fallback: T[]): T[] =>
    Array.isArray(arr) ? (arr.filter((item) => isPlainRecord(item)) as T[]) : fallback;

  const incomingSkills = cleanRecords<PhoenixState['skills'][number]>(parsed.skills, []);

  return {
    promises: cleanRecords(parsed.promises, base.promises),
    habits: cleanRecords(parsed.habits, base.habits),
    reflections: isPlainRecord(parsed.reflections)
      ? (parsed.reflections as PhoenixState['reflections'])
      : base.reflections,
    skills: incomingSkills.length > 0 ? incomingSkills : base.skills,

    workouts: cleanRecords(parsed.workouts, base.workouts),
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
    if (!isPlainRecord(parsed) || !Array.isArray(parsed.skills)) {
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
  const masjidRatio = Math.min(1, prayersDone / 5);

  const stepsToday = state.dailySteps[todayKey] ?? 0;
  const workedOutToday = state.workouts.some((w) => w.date === todayKey);
  const gymRatio = Math.min(
    1,
    (stepsToday / Math.max(1, state.settings.stepGoal)) * 0.6 + (workedOutToday ? 0.5 : 0)
  );

  const todayFoods = state.foodEntries.filter((f) => f.date === todayKey);
  const protein = todayFoods.reduce((s, f) => s + f.protein, 0);
  const kitchenRatio = Math.min(
    1,
    (protein / Math.max(1, state.nutritionTargets.protein)) * 0.7 + (todayFoods.length > 0 ? 0.3 : 0)
  );

  // Restaurant HQ: tasks + sales reps + Erbil outreach engagement + voice/restaurant skill practice
  const doneRest = state.restaurantTasks.filter((t) => t.done).length;
  const taskRatio = state.restaurantTasks.length > 0 ? doneRest / state.restaurantTasks.length : 0;
  const repsRatio = Math.min(1, Math.max(0, state.salesRepsLogged) / 5);
  const activeOutreach = state.outreachContacts.filter((c) => c.status !== 'to-contact').length;
  const outreachRatio =
    state.outreachContacts.length > 0 ? Math.min(1, activeOutreach / state.outreachContacts.length) : 0;
  const voiceSkill = state.skills.find((s) => s.id === 'sk-voice');
  const restPracticedToday = state.skills.some((s) => s.track === 'restaurant' && s.lastPracticed === todayKey);
  const voiceRatio = restPracticedToday ? 1 : Math.min(1, (voiceSkill?.loggedMinutes ?? 0) / 30);
  const restaurantRatio = Math.min(
    1,
    taskRatio * 0.45 + repsRatio * 0.25 + outreachRatio * 0.15 + voiceRatio * 0.25
  );

  // Data Center: sent/archived inbox items + routed items + shipped AI projects
  const processedDc = state.dataCenterItems.filter((d) => d.status === 'sent' || d.status === 'archived').length;
  const processedRatio = state.dataCenterItems.length > 0 ? processedDc / state.dataCenterItems.length : 0;
  const userRoutedBonus = Math.min(1, Math.max(0, state.dataCenterItems.length - 1) / 3) * 0.35;
  const shippedProjectBonus = state.aiProjects.some((p) => p.status === 'shipped') ? 0.25 : 0;
  const datacenterRatio = Math.min(1, processedRatio * 0.65 + userRoutedBonus + shippedProjectBonus);

  const dojoToday = state.dojoSessions.some((s) => s.date === todayKey);
  const kuDone = state.kickUpMilestones.filter((m) => m.done).length;
  const dojoRatio = Math.min(
    1,
    (dojoToday ? 0.6 : 0) + (kuDone / Math.max(1, state.kickUpMilestones.length)) * 0.5
  );

  const vitality = {
    townhall: townhallRatio,
    masjid: masjidRatio,
    gym: gymRatio,
    kitchen: kitchenRatio,
    restaurant: restaurantRatio,
    datacenter: datacenterRatio,
    dojo: dojoRatio,
  };

  // All 7 buildings contribute to the 0-100 Phoenix momentum score (weights sum to 100)
  const score = Math.round(
    townhallRatio * 25 +
      masjidRatio * 23 +
      gymRatio * 14 +
      kitchenRatio * 13 +
      restaurantRatio * 10 +
      datacenterRatio * 8 +
      dojoRatio * 7
  );

  return { phoenixScore: Math.min(100, Math.max(0, score)), buildingVitality: vitality };
}
