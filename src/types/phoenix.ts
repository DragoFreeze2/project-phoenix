export type BuildingId =
  | 'townhall'
  | 'gym'
  | 'restaurant'
  | 'masjid'
  | 'dojo'
  | 'university'
  | 'cinema'
  | 'vault';

export type TimeOfDayMode = 'auto' | 'day' | 'dusk' | 'night';

export type VisualMode = 'citadel' | 'minecraft';

/* ---- Town Hall: Daily Promises, Habits & 10-Skill Academy ---- */

export interface DailyPromise {
  id: string;
  date: string; // YYYY-MM-DD
  text: string;
  status: 'pending' | 'kept' | 'missed';
  category: BuildingId;
}

export interface Habit {
  id: string;
  name: string;
  building: BuildingId;
  completedDates: string[]; // YYYY-MM-DD[]
}

export interface DailyReflection {
  date: string;
  wins: string;
  slipped: string;
  tomorrowFocus: string;
}

export interface SkillItem {
  id: string;
  name: string;
  track: 'restaurant' | 'personal';
  building: BuildingId;
  summary: string;
  dailyCapMinutes: number;
  targetHours: number;
  loggedMinutes: number;
  subtopics: string[];
  lastPracticed?: string;
  dailyMinutesByDate?: Record<string, number>;
}

/* ---- Gym: Caliber-Grade Plans, Workouts, Muscle Maps, Synced Body/Steps, Photos ---- */

export type MuscleGroup =
  | 'upper-chest'
  | 'mid-chest'
  | 'front-shoulders'
  | 'mid-shoulders'
  | 'rear-shoulders'
  | 'biceps'
  | 'brachialis'
  | 'triceps'
  | 'forearms'
  | 'lats'
  | 'rhomboids'
  | 'teres-major'
  | 'traps'
  | 'erector-spinae'
  | 'abs'
  | 'obliques'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves';

export type WorkoutDifficulty =
  | 'effortless'
  | 'easy'
  | 'somewhat-difficult'
  | 'hard'
  | 'exhausting';

export interface ExerciseVideoChapter {
  label: string;
  time: string;
}

export interface GymPlanExercise {
  id: string;
  name: string;
  targetSets: number;
  repRange: string; // e.g. "6-8"
  restSeconds: number; // e.g. 120
  primaryMuscles: MuscleGroup[];
  secondaryMuscles: MuscleGroup[];
  instructions?: string;
  videoUrl?: string;
  videoChapters?: ExerciseVideoChapter[];
  keyTakeaways?: string[];
}

export interface GymPlanWorkout {
  id: string;
  name: string; // e.g. "Upper A"
  exercises: GymPlanExercise[];
}

export interface GymPlan {
  id: string;
  name: string; // e.g. "Gemini's plan"
  locationType: 'gym' | 'home';
  workouts: GymPlanWorkout[];
  createdAt: string;
}

export interface WorkoutSet {
  reps: number;
  weightKg: number;
  completed?: boolean;
}

export interface WorkoutExercise {
  id: string;
  name: string;
  sets: WorkoutSet[];
  primaryMuscles?: MuscleGroup[];
  secondaryMuscles?: MuscleGroup[];
  repRange?: string;
  restSeconds?: number;
}

export interface WorkoutLog {
  id: string;
  date: string;
  title: string;
  planId?: string;
  planWorkoutId?: string;
  source: 'manual' | 'casio-gbdh2000' | 'strava';
  durationMinutes: number;
  difficulty?: WorkoutDifficulty;
  notes: string;
  exercises: WorkoutExercise[];
}

export interface CardioEntry {
  id: string;
  date: string;
  activity: string; // e.g. "Walking", "Cycling", "Boxing"
  durationSeconds: number;
  distanceKm?: number;
  source: 'apple-health' | 'casio-gbdh2000' | 'strava';
}

export interface BodyMeasurement {
  id: string;
  date: string;
  weightKg?: number;
  bodyFatPct?: number;
  waistCm?: number;
  chestCm?: number;
  armCm?: number;
  source?: 'eufy-apple-health' | 'manual';
}

export interface GymGoal {
  id: string;
  title: string;
  target: string;
  current: string;
  completed: boolean;
}

export interface ProgressPhotoMeta {
  id: string;
  date: string;
  weightKg?: number;
  pose?: 'front' | 'side' | 'back';
  note: string;
}

export type ProgressChartCategory = 'exercises' | 'cardio' | 'nutrition' | 'body-stats' | 'habits';

export interface ProgressChartPin {
  id: string;
  category: ProgressChartCategory;
  metricKey: string; // exercise name | cardio activity | 'protein'|'fat'|'calories'|'carbs' | 'weightKg'|'bodyFatPct'|'waistCm' | 'steps'
  label: string;
}

export interface HealthSyncSettings {
  appleHealthEnabled: boolean;
  lastSyncedAt?: string;
  lastSyncSummary?: string;
  syncEndpointUrl?: string;
  stravaConnected: boolean;
  stravaAccessToken?: string;
  mcpBridgeEnabled: boolean;
}

/* ---- Kitchen: Nutrition (Cronometer-style) + Personal Recipes ---- */

export interface FoodEntry {
  id: string;
  date: string;
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface NutritionTargets {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  waterLiters: number;
}

export interface RecipeItem {
  id: string;
  title: string;
  sourceUrl: string;
  tags: string[];
  ingredients: string[];
  notes: string;
  calories?: number;
  protein?: number;
  createdAt: string;
}

/* ---- Restaurant HQ: Ember Smoke & Flavor ---- */

export interface RestaurantTask {
  id: string;
  title: string;
  area: 'marketing' | 'sales' | 'voice' | 'ops';
  done: boolean;
  notes?: string;
}

export interface OutreachContact {
  id: string;
  name: string;
  handle: string;
  role: 'influencer' | 'reviewer' | 'local-page' | 'customer';
  status: 'to-contact' | 'pitched' | 'booked' | 'posted';
  notes: string;
}

export type SocialPlatform = 'instagram' | 'tiktok' | 'facebook' | 'google_maps';

export interface SocialSnapshot {
  date: string;
  followers: number;
  posts: number;
  views?: number;
  rating?: number;
  reviews?: number;
  note?: string;
}

export interface SocialChannel {
  id: SocialPlatform;
  name: string;
  handle: string;
  url: string;
  followers: number;
  posts: number;
  views: number;
  rating?: number;
  reviews?: number;
  placeId?: string;
  updatedAt?: string;
  history: SocialSnapshot[];
}

export interface ReelScriptItem {
  id: string;
  date: string;
  platform: 'instagram' | 'tiktok' | 'facebook';
  idea: string;
  hookFormula: string;
  hookText: string;
  onScreenHook: string;
  hookScore: number;
  script: string;
  durationSec: number;
  beatsCount: number;
  status: 'draft' | 'shot' | 'posted';
}

/* ---- Legacy Data Center Types (retained optional for persisted localStorage migration) ---- */

export interface DataCenterItem {
  id: string;
  title: string;
  url: string;
  category: 'skill' | 'prompt' | 'connector' | 'workflow' | 'tool';
  targetAgent: 'antigravity' | 'ai-studio' | 'both';
  summary: string;
  promptSnippet: string;
  status: 'inbox' | 'sent' | 'archived';
  createdAt: string;
}

export interface AIProjectLink {
  id: string;
  name: string;
  platform: 'antigravity' | 'ai-studio' | 'github' | 'vercel';
  url: string;
  status: 'active' | 'idea' | 'shipped';
  notes: string;
}

/* ---- Masjid: Prayer Times + Per-Prayer Minute Offsets ---- */

export type PrayerName = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export type PrayerMethodKey =
  | 'MuslimWorldLeague'
  | 'UmmAlQura'
  | 'Egyptian'
  | 'Karachi'
  | 'NorthAmerica'
  | 'Turkey'
  | 'Dubai';

export interface PrayerSettings {
  cityLabel: string;
  latitude: number;
  longitude: number;
  timeZone?: string;
  method: PrayerMethodKey;
  madhab: 'shafi' | 'hanafi';
  offsets: Record<PrayerName, number>; // minutes offset per prayer
  iqamaOffsets?: Partial<Record<PrayerName, number>>; // minutes after adhan until iqama
}

export type FastingType = 'voluntary' | 'sunnah' | 'qada' | 'ramadan' | 'white-days';

export interface FastingLogEntry {
  type: FastingType;
  loggedAt: number;
}

export interface QuranBookmark {
  id: string;
  page: number;
  surah: number;
  ayah: number;
  label: string;
  createdAt: string;
}

export interface QuranMistake {
  id: string;
  surah: number;
  ayah: number;
  page: number;
  note: string;
  createdAt: string;
}

export interface QuranDailyStat {
  seconds: number;
  verses: number;
  letters: number;
}

export interface QuranProgressState {
  lastPage: number;
  lastSurah: number;
  lastAyah: number;
  bookmarks: QuranBookmark[];
  /** surahNumber (1..114) -> number of memorized ayahs */
  memorizedSurahs: Record<number, number>;
  /** YYYY-MM-DD dates with Quran reading or recitation activity */
  readingDays: string[];
  /** YYYY-MM-DD -> daily stats (seconds, verses, letters) */
  dailyStats: Record<string, QuranDailyStat>;
  mistakes: QuranMistake[];
}

export interface HadithFavorite {
  id: string;
  bookSlug: string;
  bookTitleAr: string;
  hadithNumber: number;
  textAr: string;
}

/* ---- Dojo: Boxing / Martial Arts & Kick-Up ---- */

export interface DojoSession {
  id: string;
  date: string;
  style: string;
  rounds: number;
  roundSeconds: number;
  focus: string;
  notes: string;
}

export interface KickUpMilestone {
  id: string;
  title: string;
  done: boolean;
}

/* ---- University: UKH BSc CS & AI + AI SecOps ---- */

export type UniYear = 'UG-1' | 'UG-2' | 'UG-3' | 'UG-4';

export type UniDay = 'Sat' | 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu';

export interface UniTimetableSlot {
  id: string;
  day: UniDay;
  startTime: string;
  endTime: string;
  moduleTitle: string;
  room: string;
  kind: 'lecture' | 'lab' | 'tutorial';
}

export type UniDeadlineKind =
  | 'exam'
  | 'worksheet'
  | 'project'
  | 'homework'
  | 'announcement'
  | 'event';

export interface UniDeadline {
  id: string;
  title: string;
  date: string;
  time?: string;
  moduleTitle?: string;
  kind: UniDeadlineKind;
  completed: boolean;
  notes?: string;
}

export interface UniGradeItem {
  id: string;
  label: string;
  weight: number; // 0-100
  score: number; // 0-100
}

export interface UniModuleRecord {
  items: UniGradeItem[];
  attended: number;
  missed: number;
}

export type UniProjectStatus = 'planned' | 'building' | 'shipped';

export type UniMoodleMaterialType = 'pdf' | 'slides' | 'doc' | 'link' | 'file';

export interface UniMoodleMaterial {
  id: string;
  title: string;
  section: string;
  type: UniMoodleMaterialType;
  fileUrl: string;
  isPluginFile?: boolean;
}

export interface UniversityState {
  currentYear: UniYear;
  currentSemester: 1 | 2;
  timetable: UniTimetableSlot[];
  deadlines: UniDeadline[];
  moduleRecords: Record<string, UniModuleRecord>;
  completedResourceIds: string[];
  projectStatuses: Record<string, UniProjectStatus>;
  moodleMaterials?: Record<string, UniMoodleMaterial[]>;
  completedPathwayNodes?: Record<string, string[]>;
}

/* ---- The Cinema: VPS-Backed Saved Media & Reel Vault ---- */

export type MediaPlatform = 'instagram' | 'youtube' | 'tiktok' | 'other';

export type CinemaMediaSource = 'telegram' | 'manual' | 'shortcut' | 'share_target';

export interface CinemaMediaItem {
  id: string;
  platform: MediaPlatform;
  url: string;
  creator: string;
  title: string;
  caption: string;
  summary: string;
  transcript: string;
  saveReason: string;
  userNote: string;
  category: string;
  tags: string[];
  durationSec: number | null;
  hasThumb: boolean;
  hasVideo: boolean;
  source: CinemaMediaSource;
  messageId: number | null;
  savedAt: string;
  indexedAt: string;
  analyzedAt: string | null;
}

/* ---- The Vault: Money, Expenses, Savings Goals & IOUs ---- */

export type VaultCurrency = 'IQD' | 'USD';

export interface VaultTransaction {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  currency: VaultCurrency;
  category: string;
  note: string;
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO
}

export interface VaultSavingsGoal {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  currency: VaultCurrency;
  deadline?: string; // YYYY-MM-DD
  note?: string;
  createdAt: string;
}

export interface VaultIouPayment {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface VaultIou {
  id: string;
  direction: 'owed_to_me' | 'i_owe';
  personName: string;
  amount: number;
  currency: VaultCurrency;
  date: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  note: string;
  payments: VaultIouPayment[];
  paid: boolean;
  paidAt?: string;
  createdAt: string;
}

export interface VaultCashStash {
  iqdBills: Record<string, number>;
  usdBills: Record<string, number>;
  iqdExtra: number;
  usdExtra: number;
  note?: string;
  updatedAt?: string; // ISO
}

export interface VaultState {
  transactions: VaultTransaction[];
  savingsGoals: VaultSavingsGoal[];
  ious: VaultIou[];
  usdToIqdRate: number; // default 1500, user-editable
  defaultCurrency: VaultCurrency; // default 'IQD'
  cashStash?: VaultCashStash; // cash currently tucked away / on hand (separate from income)
}

/* ---- AI Chat & Settings ---- */

export interface ChatActionLog {
  tool: string;
  label: string;
  ok: boolean;
}

export interface ChatMediaCard {
  kind: 'cinema_media';
  item: CinemaMediaItem;
}

export interface ChatVaultCard {
  kind: 'vault_summary';
  iqdNet: number;
  usdNet: number;
  owedToMeCount: number;
  iOweCount: number;
}

export type ChatRichCard = ChatMediaCard | ChatVaultCard;

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  actions?: ChatActionLog[];
  mediaCards?: ChatRichCard[];
}

export interface FoodStaple {
  id: string;
  name: string;
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface AppSettings {
  geminiApiKey: string;
  geminiModel: string;
  timeOfDay: TimeOfDayMode;
  stepGoal: number;
  show3DLabels: boolean;
  soundEnabled: boolean;
  autoOrbit: boolean;
  visualMode: VisualMode;
  pushWorkerUrl: string;
  pushEnabled: boolean;
  vpsUrl: string;
  vpsToken: string;
}

/* ---- Root Persisted State ---- */

export interface PhoenixState {
  promises: DailyPromise[];
  habits: Habit[];
  reflections: Record<string, DailyReflection>;
  skills: SkillItem[];

  workouts: WorkoutLog[];
  gymPlans: GymPlan[];
  cardioEntries: CardioEntry[];
  exerciseNotes: Record<string, string>;
  pinnedCharts: ProgressChartPin[];
  healthSync: HealthSyncSettings;
  dailySteps: Record<string, number>;
  measurements: BodyMeasurement[];
  gymGoals: GymGoal[];
  progressPhotos: ProgressPhotoMeta[];

  foodEntries: FoodEntry[];
  customStaples: FoodStaple[];
  dailyWater: Record<string, number>; // liters
  nutritionTargets: NutritionTargets;
  recipes: RecipeItem[];

  restaurantTasks: RestaurantTask[];
  outreachContacts: OutreachContact[];
  salesRepsLogged: number;
  salesRepsDate: string;
  socialChannels: SocialChannel[];
  reelScripts: ReelScriptItem[];

  dataCenterItems?: DataCenterItem[];
  aiProjects?: AIProjectLink[];

  prayerSettings: PrayerSettings;
  prayersCompleted: Record<string, PrayerName[]>; // YYYY-MM-DD -> prayers prayed
  fastingLog?: Record<string, FastingLogEntry>; // YYYY-MM-DD -> fast logged
  quranProgress: QuranProgressState;
  azkarProgress: Record<string, Record<string, number>>; // YYYY-MM-DD -> dhikrId -> count
  hadithFavorites: HadithFavorite[];

  dojoSessions: DojoSession[];
  kickUpMilestones: KickUpMilestone[];
  dojoCompletedLessons: Record<string, string>; // lessonId -> YYYY-MM-DD

  university: UniversityState;
  vault: VaultState;

  chatHistory: ChatMessage[];
  settings: AppSettings;
}
