export type BuildingId =
  | 'townhall'
  | 'gym'
  | 'kitchen'
  | 'restaurant'
  | 'datacenter'
  | 'masjid'
  | 'dojo';

export type TimeOfDayMode = 'auto' | 'day' | 'dusk' | 'night';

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
}

/* ---- Gym: Workouts, Measurements, Steps (Casio GBD-H2000), Goals, Photos ---- */

export interface WorkoutSet {
  reps: number;
  weightKg: number;
}

export interface WorkoutExercise {
  id: string;
  name: string;
  sets: WorkoutSet[];
}

export interface WorkoutLog {
  id: string;
  date: string;
  title: string;
  source: 'manual' | 'casio-gbdh2000';
  durationMinutes: number;
  notes: string;
  exercises: WorkoutExercise[];
}

export interface BodyMeasurement {
  id: string;
  date: string;
  weightKg?: number;
  bodyFatPct?: number;
  waistCm?: number;
  chestCm?: number;
  armCm?: number;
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
  note: string;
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

/* ---- Data Center: Saved AI Reels, Prompts, Skills & Projects ---- */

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

/* ---- AI Chat & Settings ---- */

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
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
}

/* ---- Root Persisted State ---- */

export interface PhoenixState {
  promises: DailyPromise[];
  habits: Habit[];
  reflections: Record<string, DailyReflection>;
  skills: SkillItem[];

  workouts: WorkoutLog[];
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

  dataCenterItems: DataCenterItem[];
  aiProjects: AIProjectLink[];

  prayerSettings: PrayerSettings;
  prayersCompleted: Record<string, PrayerName[]>; // YYYY-MM-DD -> prayers prayed

  dojoSessions: DojoSession[];
  kickUpMilestones: KickUpMilestone[];

  chatHistory: ChatMessage[];
  settings: AppSettings;
}
