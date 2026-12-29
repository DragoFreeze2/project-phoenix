import type {
  BuildingId,
  KickUpMilestone,
  PhoenixState,
  ReelScriptItem,
  SkillItem,
  SocialChannel,
  SocialSnapshot,
  UniDay,
  UniDeadline,
  UniDeadlineKind,
  UniGradeItem,
  UniModuleRecord,
  UniMoodleMaterial,
  UniMoodleMaterialType,
  UniProjectStatus,
  UniTimetableSlot,
  UniYear,
  UniversityState,
  VaultCurrency,
  VaultIou,
  VaultIouPayment,
  VaultSavingsGoal,
  VaultState,
  VaultTransaction,
} from '../types/phoenix';
import { DEFAULT_GEMINI_MODEL } from '../services/gemini.ts';
import { UKH_UG1_G2_DEFAULT_TIMETABLE } from '../data/universityData.ts';

export function getTodayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultSkills(): SkillItem[] {
  return [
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
      building: 'townhall',
      summary: 'Understand commits, branches, merges, and the AI Studio / Antigravity → GitHub → Pages pipeline.',
      dailyCapMinutes: 180,
      targetHours: 10,
      loggedMinutes: 0,
      subtopics: ['Commits, staging & history', 'Branches & pull requests', 'Debugging deploys'],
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
      building: 'townhall',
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
  ];
}

export function createDefaultKickUpMilestones(): KickUpMilestone[] {
  return [
    { id: 'ku-10', title: '10 consecutive juggles (controlled touches)', done: false },
    { id: 'ku-25', title: '25 consecutive juggles (both feet alternating)', done: false },
    { id: 'ku-50', title: '50 consecutive juggles (waist-height rhythm)', done: false },
    { id: 'ku-100', title: '100 consecutive juggles (zero drops)', done: false },
    { id: 'ku-200', title: '200 consecutive juggles (weak-foot & thigh control)', done: false },
    { id: 'ku-500', title: '500 consecutive juggles (lock-in mastery)', done: false },
  ];
}

export function createDefaultSocialChannels(): SocialChannel[] {
  return [
    {
      id: 'instagram',
      name: 'Instagram',
      handle: '@esf.erbil',
      url: 'https://www.instagram.com/esf.erbil',
      followers: 0,
      posts: 0,
      views: 0,
      history: [],
    },
    {
      id: 'tiktok',
      name: 'TikTok',
      handle: '@ember.smoke.flavor',
      url: 'https://www.tiktok.com/@ember.smoke.flavor',
      followers: 0,
      posts: 0,
      views: 0,
      history: [],
    },
    {
      id: 'facebook',
      name: 'Facebook',
      handle: 'Ember Smoke & Flavor',
      url: 'https://www.facebook.com/share/1AB97WTkPc/?mibextid=wwXIfr',
      followers: 0,
      posts: 0,
      views: 0,
      history: [],
    },
    {
      id: 'google_maps',
      name: 'Google Maps',
      handle: 'ESF · 32 Park, Erbil',
      url: 'https://maps.app.goo.gl/BAbDKDu5uQqgdJ25A?g_st=ic',
      followers: 0,
      posts: 0,
      views: 0,
      rating: 0,
      reviews: 0,
      history: [],
    },
  ];
}

export function createDefaultUniversityState(): UniversityState {
  return {
    currentYear: 'UG-1',
    currentSemester: 1,
    timetable: UKH_UG1_G2_DEFAULT_TIMETABLE.map((slot) => ({ ...slot })),
    deadlines: [],
    moduleRecords: {},
    completedResourceIds: [],
    projectStatuses: {},
  };
}

export function createDefaultVaultState(): VaultState {
  return {
    transactions: [],
    savingsGoals: [],
    ious: [],
    usdToIqdRate: 1500,
    defaultCurrency: 'IQD',
  };
}

/**
 * Initial state — structural defaults, 10 core skills, and 6 progressive kick-up milestones.
 */
export function createInitialState(): PhoenixState {
  const today = getTodayKey();
  return {
    promises: [],
    habits: [],
    reflections: {},
    skills: createDefaultSkills(),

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
    salesRepsDate: today,
    socialChannels: createDefaultSocialChannels(),
    reelScripts: [],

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
    kickUpMilestones: createDefaultKickUpMilestones(),
    dojoCompletedLessons: {},

    university: createDefaultUniversityState(),
    vault: createDefaultVaultState(),

    chatHistory: [],
    settings: {
      geminiApiKey: '',
      geminiModel: DEFAULT_GEMINI_MODEL,
      timeOfDay: 'auto',
      stepGoal: 10000,
      show3DLabels: true,
      soundEnabled: true,
      autoOrbit: false,
      visualMode: 'citadel',
      pushWorkerUrl: '',
      pushEnabled: false,
      vpsUrl: 'https://158.158.106.124.sslip.io',
      vpsToken: '',
    },
  };
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function getTodaySalesReps(state: Pick<PhoenixState, 'salesRepsLogged' | 'salesRepsDate'>, todayKey: string): number {
  if (state.salesRepsDate !== todayKey) return 0;
  return Math.max(0, state.salesRepsLogged);
}

/**
 * Safely merges partial persisted/imported state onto a fresh baseline,
 * validating arrays/records, migrating empty skills / kick-up milestones,
 * resetting stale daily sales reps on a new day, and optionally preserving the live Gemini API key.
 */
export function mergePhoenixState(
  parsed: Partial<PhoenixState>,
  preserveGeminiApiKey?: string
): PhoenixState {
  const base = createInitialState();
  const today = getTodayKey();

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

  const rawGeminiModel =
    typeof incomingSettings.geminiModel === 'string' ? incomingSettings.geminiModel.trim() : '';
  const migratedGeminiModel =
    !rawGeminiModel || /^gemini-(1\.5|2\.0|2\.5)-/i.test(rawGeminiModel)
      ? DEFAULT_GEMINI_MODEL
      : rawGeminiModel;

  const incomingTimeZone =
    typeof incomingPrayer.timeZone === 'string' && incomingPrayer.timeZone.trim()
      ? incomingPrayer.timeZone.trim()
      : base.prayerSettings.timeZone;

  const cleanRecords = <T,>(arr: unknown, fallback: T[]): T[] =>
    Array.isArray(arr) ? (arr.filter((item) => isPlainRecord(item)) as T[]) : fallback;

  const normalizeBuildingId = (val: unknown): BuildingId =>
    val === 'townhall' ||
    val === 'gym' ||
    val === 'restaurant' ||
    val === 'masjid' ||
    val === 'dojo' ||
    val === 'university' ||
    val === 'cinema' ||
    val === 'vault'
      ? val
      : 'townhall';

  const incomingSkills = cleanRecords<SkillItem>(parsed.skills, []).map((s) => ({
    ...s,
    building: normalizeBuildingId(s.building),
  }));
  const seededSkills = createDefaultSkills();
  let finalSkills: SkillItem[];
  if (incomingSkills.length === 0) {
    finalSkills = seededSkills;
  } else {
    // Preserve all existing user skills and merge in any missing required seed skills (e.g. sk-voice)
    const existingIds = new Set(incomingSkills.map((s) => s.id));
    const missingSeeds = seededSkills.filter((s) => !existingIds.has(s.id));
    finalSkills = [...incomingSkills, ...missingSeeds];
  }

  const incomingMilestones = cleanRecords<KickUpMilestone>(parsed.kickUpMilestones, []);
  const finalMilestones =
    incomingMilestones.length > 0 ? incomingMilestones : createDefaultKickUpMilestones();

  const rawSalesDate = typeof parsed.salesRepsDate === 'string' ? parsed.salesRepsDate : '';
  const rawSalesCount =
    typeof parsed.salesRepsLogged === 'number' &&
    Number.isFinite(parsed.salesRepsLogged) &&
    parsed.salesRepsLogged >= 0
      ? parsed.salesRepsLogged
      : 0;
  const salesRepsDate = rawSalesDate === today ? today : today;
  const salesRepsLogged = rawSalesDate === today ? rawSalesCount : 0;

  const incomingChannels = cleanRecords<Partial<SocialChannel>>(parsed.socialChannels, []);
  const defaultChannels = createDefaultSocialChannels();
  const finalSocialChannels: SocialChannel[] = defaultChannels.map((def) => {
    const found = incomingChannels.find((c) => c.id === def.id);
    if (!found) return def;
    return {
      ...def,
      name: typeof found.name === 'string' && found.name.trim() ? found.name : def.name,
      handle: typeof found.handle === 'string' && found.handle.trim() ? found.handle : def.handle,
      url: typeof found.url === 'string' && found.url.trim() ? found.url : def.url,
      followers:
        typeof found.followers === 'number' && Number.isFinite(found.followers) && found.followers >= 0
          ? found.followers
          : def.followers,
      posts:
        typeof found.posts === 'number' && Number.isFinite(found.posts) && found.posts >= 0
          ? found.posts
          : def.posts,
      views:
        typeof found.views === 'number' && Number.isFinite(found.views) && found.views >= 0
          ? found.views
          : def.views,
      rating:
        typeof found.rating === 'number' && Number.isFinite(found.rating)
          ? found.rating
          : def.rating,
      reviews:
        typeof found.reviews === 'number' && Number.isFinite(found.reviews) && found.reviews >= 0
          ? found.reviews
          : def.reviews,
      placeId: typeof found.placeId === 'string' ? found.placeId : undefined,
      updatedAt: typeof found.updatedAt === 'string' ? found.updatedAt : undefined,
      history: cleanRecords<SocialSnapshot>(found.history, []),
    };
  });

  const finalDojoLessons: Record<string, string> = {};
  if (isPlainRecord(parsed.dojoCompletedLessons)) {
    for (const [k, v] of Object.entries(parsed.dojoCompletedLessons)) {
      if (typeof v === 'string' && v.trim()) {
        finalDojoLessons[k] = v;
      }
    }
  }

  const incomingUni: Record<string, unknown> = isPlainRecord(parsed.university)
    ? parsed.university
    : {};
  const normalizeUniYear = (val: unknown): UniYear =>
    val === 'UG-1' || val === 'UG-2' || val === 'UG-3' || val === 'UG-4' ? val : 'UG-1';
  const normalizeUniDay = (val: unknown): UniDay =>
    val === 'Sat' ||
    val === 'Sun' ||
    val === 'Mon' ||
    val === 'Tue' ||
    val === 'Wed' ||
    val === 'Thu'
      ? val
      : 'Sat';
  const normalizeSlotKind = (val: unknown): UniTimetableSlot['kind'] =>
    val === 'lecture' || val === 'lab' || val === 'tutorial' ? val : 'lecture';
  const normalizeDeadlineKind = (val: unknown): UniDeadlineKind =>
    val === 'exam' ||
    val === 'worksheet' ||
    val === 'project' ||
    val === 'homework' ||
    val === 'announcement' ||
    val === 'event'
      ? val
      : 'homework';

  const resolvedYear = normalizeUniYear(incomingUni.currentYear);
  const resolvedSemester: 1 | 2 = incomingUni.currentSemester === 2 ? 2 : 1;

  const parsedTimetable: UniTimetableSlot[] = cleanRecords<Partial<UniTimetableSlot>>(
    incomingUni.timetable,
    []
  )
    .filter((slot) => typeof slot.moduleTitle === 'string' && slot.moduleTitle.trim().length > 0)
    .map((slot, idx) => ({
      id: typeof slot.id === 'string' && slot.id.trim() ? slot.id : `slot-${idx}`,
      day: normalizeUniDay(slot.day),
      startTime: typeof slot.startTime === 'string' ? slot.startTime : '09:00',
      endTime: typeof slot.endTime === 'string' ? slot.endTime : '10:30',
      moduleTitle: String(slot.moduleTitle).trim(),
      room: typeof slot.room === 'string' ? slot.room : '',
      kind: normalizeSlotKind(slot.kind),
    }));

  const finalTimetable: UniTimetableSlot[] =
    parsedTimetable.length === 0 && resolvedYear === 'UG-1' && resolvedSemester === 1
      ? UKH_UG1_G2_DEFAULT_TIMETABLE.map((slot) => ({ ...slot }))
      : parsedTimetable;

  const finalDeadlines: UniDeadline[] = cleanRecords<Partial<UniDeadline>>(
    incomingUni.deadlines,
    base.university.deadlines
  )
    .filter((d) => typeof d.title === 'string' && d.title.trim().length > 0)
    .map((d, idx) => ({
      id: typeof d.id === 'string' && d.id.trim() ? d.id : `dl-${idx}`,
      title: String(d.title).trim(),
      date: typeof d.date === 'string' && d.date.trim() ? d.date : today,
      ...(typeof d.time === 'string' && d.time.trim() ? { time: d.time } : {}),
      ...(typeof d.moduleTitle === 'string' && d.moduleTitle.trim()
        ? { moduleTitle: d.moduleTitle }
        : {}),
      kind: normalizeDeadlineKind(d.kind),
      completed: Boolean(d.completed),
      ...(typeof d.notes === 'string' && d.notes.trim() ? { notes: d.notes } : {}),
    }));

  const finalModuleRecords: Record<string, UniModuleRecord> = {};
  if (isPlainRecord(incomingUni.moduleRecords)) {
    for (const [modKey, rawRec] of Object.entries(incomingUni.moduleRecords)) {
      if (!isPlainRecord(rawRec)) continue;
      const items = cleanRecords<Partial<UniGradeItem>>(rawRec.items, [])
        .filter((it) => typeof it.label === 'string' && it.label.trim().length > 0)
        .map((it, idx) => ({
          id: typeof it.id === 'string' && it.id.trim() ? it.id : `gi-${idx}`,
          label: String(it.label).trim(),
          weight:
            typeof it.weight === 'number' && Number.isFinite(it.weight)
              ? Math.min(100, Math.max(0, it.weight))
              : 0,
          score:
            typeof it.score === 'number' && Number.isFinite(it.score)
              ? Math.min(100, Math.max(0, it.score))
              : 0,
        }));
      const attended =
        typeof rawRec.attended === 'number' && Number.isFinite(rawRec.attended) && rawRec.attended >= 0
          ? rawRec.attended
          : 0;
      const missed =
        typeof rawRec.missed === 'number' && Number.isFinite(rawRec.missed) && rawRec.missed >= 0
          ? rawRec.missed
          : 0;
      finalModuleRecords[modKey] = { items, attended, missed };
    }
  }

  const finalCompletedResources = Array.isArray(incomingUni.completedResourceIds)
    ? incomingUni.completedResourceIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : base.university.completedResourceIds;

  const finalProjectStatuses: Record<string, UniProjectStatus> = {};
  if (isPlainRecord(incomingUni.projectStatuses)) {
    for (const [projId, st] of Object.entries(incomingUni.projectStatuses)) {
      if (st === 'planned' || st === 'building' || st === 'shipped') {
        finalProjectStatuses[projId] = st;
      }
    }
  }

  const normalizeMaterialType = (val: unknown): UniMoodleMaterialType =>
    val === 'pdf' || val === 'slides' || val === 'doc' || val === 'link' || val === 'file'
      ? val
      : 'file';

  const finalMoodleMaterials: Record<string, UniMoodleMaterial[]> = {};
  if (isPlainRecord(incomingUni.moodleMaterials)) {
    for (const [modKey, rawList] of Object.entries(incomingUni.moodleMaterials)) {
      const cleaned = cleanRecords<Partial<UniMoodleMaterial>>(rawList, [])
        .filter(
          (m) =>
            typeof m.title === 'string' &&
            m.title.trim().length > 0 &&
            typeof m.fileUrl === 'string' &&
            /^https?:\/\//i.test(m.fileUrl.trim())
        )
        .map((m, idx) => ({
          id: typeof m.id === 'string' && m.id.trim() ? m.id.trim() : `mat-${idx}`,
          title: String(m.title).trim(),
          section: typeof m.section === 'string' ? m.section.trim() : '',
          type: normalizeMaterialType(m.type),
          fileUrl: String(m.fileUrl).trim(),
          ...(typeof m.isPluginFile === 'boolean' ? { isPluginFile: m.isPluginFile } : {}),
        }));
      if (cleaned.length > 0) {
        finalMoodleMaterials[modKey] = cleaned;
      }
    }
  }

  const finalCompletedPathwayNodes: Record<string, string[]> = {};
  if (isPlainRecord(incomingUni.completedPathwayNodes)) {
    for (const [modKey, rawList] of Object.entries(incomingUni.completedPathwayNodes)) {
      if (!Array.isArray(rawList)) continue;
      const cleaned = Array.from(
        new Set(
          rawList
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .map((id) => id.trim())
        )
      );
      if (cleaned.length > 0) {
        finalCompletedPathwayNodes[modKey] = cleaned;
      }
    }
  }

  const finalUniversity: UniversityState = {
    currentYear: resolvedYear,
    currentSemester: resolvedSemester,
    timetable: finalTimetable,
    deadlines: finalDeadlines,
    moduleRecords: finalModuleRecords,
    completedResourceIds: finalCompletedResources,
    projectStatuses: finalProjectStatuses,
    ...(Object.keys(finalMoodleMaterials).length > 0
      ? { moodleMaterials: finalMoodleMaterials }
      : {}),
    ...(Object.keys(finalCompletedPathwayNodes).length > 0
      ? { completedPathwayNodes: finalCompletedPathwayNodes }
      : {}),
  };

  // Legacy `parsed.neural` is intentionally ignored on load/import.
  const incomingVault: Record<string, unknown> = isPlainRecord(parsed.vault) ? parsed.vault : {};
  const cleanVaultStr = (val: unknown, maxLen: number): string =>
    typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
  const normalizeVaultCurrency = (val: unknown): VaultCurrency => (val === 'USD' ? 'USD' : 'IQD');
  const cleanPositiveVaultAmt = (val: unknown): number | null => {
    if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return null;
    return Math.min(1e12, val);
  };
  const cleanNonNegVaultAmt = (val: unknown): number => {
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return 0;
    return Math.min(1e12, val);
  };
  const cleanVaultDate = (val: unknown, fallback: string): string => {
    const s = cleanVaultStr(val, 40);
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : fallback;
  };
  const cleanVaultIso = (val: unknown, fallback: string): string => {
    const s = cleanVaultStr(val, 40);
    return s || fallback;
  };
  const nowIso = new Date().toISOString();

  const finalVaultTransactions: VaultTransaction[] = [];
  for (const rawTx of cleanRecords<Record<string, unknown>>(incomingVault.transactions, []).slice(0, 2000)) {
    const amount = cleanPositiveVaultAmt(rawTx.amount);
    if (amount === null) continue;
    const type = rawTx.type === 'income' ? 'income' : rawTx.type === 'expense' ? 'expense' : null;
    if (!type) continue;
    const id = cleanVaultStr(rawTx.id, 80) || `vtx-${finalVaultTransactions.length}`;
    finalVaultTransactions.push({
      id,
      type,
      amount,
      currency: normalizeVaultCurrency(rawTx.currency),
      category: cleanVaultStr(rawTx.category, 60) || 'Other',
      note: cleanVaultStr(rawTx.note, 400),
      date: cleanVaultDate(rawTx.date, today),
      createdAt: cleanVaultIso(rawTx.createdAt, nowIso),
    });
  }

  const finalVaultGoals: VaultSavingsGoal[] = [];
  for (const rawGoal of cleanRecords<Record<string, unknown>>(incomingVault.savingsGoals, []).slice(0, 200)) {
    const title = cleanVaultStr(rawGoal.title, 120);
    const targetAmount = cleanPositiveVaultAmt(rawGoal.targetAmount);
    if (!title || targetAmount === null) continue;
    const id = cleanVaultStr(rawGoal.id, 80) || `vg-${finalVaultGoals.length}`;
    const deadline = cleanVaultStr(rawGoal.deadline, 40);
    const note = cleanVaultStr(rawGoal.note, 400);
    finalVaultGoals.push({
      id,
      title,
      targetAmount,
      currentAmount: cleanNonNegVaultAmt(rawGoal.currentAmount),
      currency: normalizeVaultCurrency(rawGoal.currency),
      ...(/^\d{4}-\d{2}-\d{2}/.test(deadline) ? { deadline: deadline.slice(0, 10) } : {}),
      ...(note ? { note } : {}),
      createdAt: cleanVaultIso(rawGoal.createdAt, nowIso),
    });
  }

  const finalVaultIous: VaultIou[] = [];
  for (const rawIou of cleanRecords<Record<string, unknown>>(incomingVault.ious, []).slice(0, 500)) {
    const personName = cleanVaultStr(rawIou.personName, 120);
    const amount = cleanPositiveVaultAmt(rawIou.amount);
    const direction =
      rawIou.direction === 'owed_to_me'
        ? 'owed_to_me'
        : rawIou.direction === 'i_owe'
          ? 'i_owe'
          : null;
    if (!personName || amount === null || !direction) continue;
    const id = cleanVaultStr(rawIou.id, 80) || `viou-${finalVaultIous.length}`;
    const payments: VaultIouPayment[] = [];
    for (const rawPay of cleanRecords<Record<string, unknown>>(rawIou.payments, []).slice(0, 200)) {
      const pAmt = cleanPositiveVaultAmt(rawPay.amount);
      if (pAmt === null) continue;
      const pNote = cleanVaultStr(rawPay.note, 200);
      payments.push({
        id: cleanVaultStr(rawPay.id, 80) || `vpay-${payments.length}`,
        amount: pAmt,
        date: cleanVaultDate(rawPay.date, today),
        ...(pNote ? { note: pNote } : {}),
      });
    }
    const dueDate = cleanVaultStr(rawIou.dueDate, 40);
    const paid = Boolean(rawIou.paid);
    const paidAt = paid ? cleanVaultStr(rawIou.paidAt, 40) : '';
    finalVaultIous.push({
      id,
      direction,
      personName,
      amount,
      currency: normalizeVaultCurrency(rawIou.currency),
      date: cleanVaultDate(rawIou.date, today),
      ...(/^\d{4}-\d{2}-\d{2}/.test(dueDate) ? { dueDate: dueDate.slice(0, 10) } : {}),
      note: cleanVaultStr(rawIou.note, 400),
      payments,
      paid,
      ...(paidAt ? { paidAt } : {}),
      createdAt: cleanVaultIso(rawIou.createdAt, nowIso),
    });
  }

  const rawRate = incomingVault.usdToIqdRate;
  const usdToIqdRate =
    typeof rawRate === 'number' && Number.isFinite(rawRate)
      ? Math.min(100_000, Math.max(100, rawRate))
      : base.vault.usdToIqdRate;

  let cashStash: VaultState['cashStash'] = undefined;
  if (isPlainRecord(incomingVault.cashStash)) {
    const rawStash = incomingVault.cashStash;
    const cleanBillMap = (raw: unknown, allowed: readonly number[]): Record<string, number> => {
      const out: Record<string, number> = {};
      if (!isPlainRecord(raw)) return out;
      for (const denom of allowed) {
        const key = String(denom);
        const val = raw[key];
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
          out[key] = Math.min(1_000_000, Math.floor(val));
        }
      }
      return out;
    };
    const iqdBills = cleanBillMap(rawStash.iqdBills, [250, 500, 1000, 5000, 10000, 25000, 50000]);
    const usdBills = cleanBillMap(rawStash.usdBills, [1, 2, 5, 10, 20, 50, 100]);
    const iqdExtra =
      typeof rawStash.iqdExtra === 'number' && Number.isFinite(rawStash.iqdExtra) && rawStash.iqdExtra > 0
        ? Math.min(100_000_000_000, Math.round(rawStash.iqdExtra))
        : 0;
    const usdExtra =
      typeof rawStash.usdExtra === 'number' && Number.isFinite(rawStash.usdExtra) && rawStash.usdExtra > 0
        ? Math.min(100_000_000, Math.round(rawStash.usdExtra * 100) / 100)
        : 0;
    const note = cleanVaultStr(rawStash.note, 200);
    const updatedAt = typeof rawStash.updatedAt === 'string' && rawStash.updatedAt.trim()
      ? rawStash.updatedAt.trim().slice(0, 40)
      : undefined;
    cashStash = {
      iqdBills,
      usdBills,
      iqdExtra,
      usdExtra,
      ...(note ? { note } : {}),
      ...(updatedAt ? { updatedAt } : {}),
    };
  }

  const finalVault: VaultState = {
    transactions: finalVaultTransactions,
    savingsGoals: finalVaultGoals,
    ious: finalVaultIous,
    usdToIqdRate,
    defaultCurrency: normalizeVaultCurrency(incomingVault.defaultCurrency),
    ...(cashStash ? { cashStash } : {}),
  };

  return {
    promises: cleanRecords<PhoenixState['promises'][number]>(parsed.promises, base.promises).map((p) => ({
      ...p,
      category: normalizeBuildingId(p.category),
    })),
    habits: cleanRecords<PhoenixState['habits'][number]>(parsed.habits, base.habits).map((h) => ({
      ...h,
      building: normalizeBuildingId(h.building),
    })),
    reflections: isPlainRecord(parsed.reflections)
      ? (parsed.reflections as PhoenixState['reflections'])
      : base.reflections,
    skills: finalSkills,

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
    salesRepsLogged,
    salesRepsDate,
    socialChannels: finalSocialChannels,
    reelScripts: cleanRecords<ReelScriptItem>(parsed.reelScripts, base.reelScripts),

    ...(Array.isArray(parsed.dataCenterItems)
      ? { dataCenterItems: cleanRecords(parsed.dataCenterItems, []) }
      : {}),
    ...(Array.isArray(parsed.aiProjects)
      ? { aiProjects: cleanRecords(parsed.aiProjects, []) }
      : {}),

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
    kickUpMilestones: finalMilestones,
    dojoCompletedLessons: finalDojoLessons,

    university: finalUniversity,
    vault: finalVault,

    chatHistory: cleanRecords(parsed.chatHistory, base.chatHistory),
    settings: {
      ...base.settings,
      ...(incomingSettings as Partial<PhoenixState['settings']>),
      geminiApiKey: finalApiKey,
      geminiModel: migratedGeminiModel,
      visualMode: incomingSettings.visualMode === 'minecraft' ? 'minecraft' : 'citadel',
      pushWorkerUrl:
        typeof incomingSettings.pushWorkerUrl === 'string'
          ? incomingSettings.pushWorkerUrl.trim()
          : base.settings.pushWorkerUrl,
      pushEnabled:
        typeof incomingSettings.pushEnabled === 'boolean'
          ? incomingSettings.pushEnabled
          : base.settings.pushEnabled,
      vpsUrl:
        typeof incomingSettings.vpsUrl === 'string' && incomingSettings.vpsUrl.trim()
          ? incomingSettings.vpsUrl.trim()
          : base.settings.vpsUrl,
      vpsToken:
        typeof incomingSettings.vpsToken === 'string'
          ? incomingSettings.vpsToken.trim()
          : base.settings.vpsToken,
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
  const todayPromises = state.promises.filter((p) => p.date === todayKey || p.status === 'pending');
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
  const repsToday = getTodaySalesReps(state, todayKey);
  const repsRatio = Math.min(1, Math.max(0, repsToday) / 5);
  const activeOutreach = state.outreachContacts.filter((c) => c.status !== 'to-contact').length;
  const outreachRatio =
    state.outreachContacts.length > 0 ? Math.min(1, activeOutreach / state.outreachContacts.length) : 0;
  const restPracticedToday = state.skills.some((s) => s.track === 'restaurant' && s.lastPracticed === todayKey);
  const restaurantRatio = Math.min(
    1,
    taskRatio * 0.45 + repsRatio * 0.25 + outreachRatio * 0.15 + (restPracticedToday ? 0.25 : 0)
  );

  const dojoToday = state.dojoSessions.some((s) => s.date === todayKey);
  const kuDone = state.kickUpMilestones.filter((m) => m.done).length;
  const dojoRatio = Math.min(
    1,
    (dojoToday ? 0.6 : 0) +
      (state.kickUpMilestones.length > 0 ? (kuDone / state.kickUpMilestones.length) * 0.5 : 0)
  );

  const uni = state.university;
  const deadlinesSub =
    uni.deadlines.length > 0
      ? uni.deadlines.filter((d) => d.completed).length / uni.deadlines.length
      : 0;
  const moduleRecords = Object.values(uni.moduleRecords);
  const totalAttended = moduleRecords.reduce((s, r) => s + Math.max(0, r.attended), 0);
  const totalMissed = moduleRecords.reduce((s, r) => s + Math.max(0, r.missed), 0);
  const totalSessions = totalAttended + totalMissed;
  const attendanceRate = totalSessions > 0 ? totalAttended / totalSessions : 0;
  const gradedModules = moduleRecords.filter((r) => r.items.length > 0).length;
  const recordsSub = Math.min(1, (gradedModules / 4) * 0.5 + attendanceRate * 0.5);
  const resourcesSub = Math.min(1, uni.completedResourceIds.length / 8);
  const projectPoints = Object.values(uni.projectStatuses).reduce(
    (s, status) => s + (status === 'shipped' ? 1 : status === 'building' ? 0.5 : 0),
    0
  );
  const projectsSub = Math.min(1, projectPoints / 5);
  const universityRatio = Math.min(
    1,
    deadlinesSub * 0.3 + recordsSub * 0.3 + resourcesSub * 0.2 + projectsSub * 0.2
  );

  const cinemaPromises = todayPromises.filter((p) => p.category === 'cinema');
  const cinemaPromisesSub =
    cinemaPromises.length > 0
      ? cinemaPromises.filter((p) => p.status === 'kept').length / cinemaPromises.length
      : 0;
  const cinemaHabits = state.habits.filter((h) => h.building === 'cinema');
  const cinemaHabitsSub =
    cinemaHabits.length > 0
      ? cinemaHabits.filter((h) => h.completedDates.includes(todayKey)).length / cinemaHabits.length
      : 0;
  const cinemaSkillToday = state.skills.some((s) => s.building === 'cinema' && s.lastPracticed === todayKey);
  const cinemaRatio = Math.min(
    1,
    cinemaPromisesSub * 0.5 + cinemaHabitsSub * 0.3 + (cinemaSkillToday ? 0.4 : 0)
  );

  const vault = state.vault;
  const vaultTxSub = Math.min(1, vault.transactions.length / 10);
  const validGoals = vault.savingsGoals.filter((g) => g.targetAmount > 0);
  const vaultGoalsSub =
    validGoals.length > 0
      ? validGoals.reduce((sum, g) => sum + Math.min(1, Math.max(0, g.currentAmount) / g.targetAmount), 0) /
        validGoals.length
      : 0;
  const vaultIousSub =
    vault.ious.length > 0 ? vault.ious.filter((i) => i.paid).length / vault.ious.length : 0;
  const vaultRatio = Math.min(1, vaultTxSub * 0.35 + vaultGoalsSub * 0.35 + vaultIousSub * 0.3);

  const vitality: Record<BuildingId, number> = {
    townhall: townhallRatio,
    masjid: masjidRatio,
    gym: gymRatio,
    restaurant: restaurantRatio,
    dojo: dojoRatio,
    university: universityRatio,
    cinema: cinemaRatio,
    vault: vaultRatio,
  };

  // Weights sum to 100: 16 + 20 + 20 + 12 + 10 + 8 + 8 + 6 = 100
  const score = Math.round(
    townhallRatio * 16 +
      masjidRatio * 20 +
      gymRatio * 20 +
      universityRatio * 12 +
      vaultRatio * 10 +
      restaurantRatio * 8 +
      dojoRatio * 8 +
      cinemaRatio * 6
  );

  return { phoenixScore: Math.min(100, Math.max(0, score)), buildingVitality: vitality };
}
