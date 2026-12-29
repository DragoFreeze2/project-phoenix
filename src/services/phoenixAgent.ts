import {
  deleteCinemaItem,
  ingestCinemaUrl,
  listCinemaItems,
  searchCinemaItems,
  syncCinemaTelegram,
  toLightweightMediaCard,
  updateCinemaItem,
} from './cinemaApi';
import { DEFAULT_GEMINI_MODEL, sanitizeGeminiChatHistory } from './gemini';
import { checkDevInboxOnWorker } from './devBridge';
import { retrieveRagContext, type RagRetrievalResult } from './phoenixRag';
import {
  normalizeVpsBaseUrl,
  runCodeInVpsSandbox,
  runJsInSandbox,
  searchVpsMoodleSlides,
  searchVpsTelegramIgLinks,
  triggerVpsTelegramSync,
  visitWebsiteViaWorker,
  watchYouTubeVideoWithGemini,
  type VpsSandboxLanguage,
} from './phoenixSandbox';
import type {
  BuildingId,
  ChatActionLog,
  ChatRichCard,
  CinemaMediaItem,
  FastingType,
  FoodEntry,
  PhoenixState,
  PrayerName,
  RestaurantTask,
  UniDeadlineKind,
  VaultCurrency,
  VaultIou,
  VaultState,
  VaultTransaction,
} from '../types/phoenix';
import { newId } from '../utils/safety';
import {
  applyIouPayment,
  computeVaultTotals,
  formatMoney,
  getIouPaidAmount,
  getIouRemainingAmount,
  roundMoney,
  toggleIouPaid,
} from '../utils/vaultHelpers';

export interface PhoenixProgressStep {
  id: string;
  label: string;
  status: 'running' | 'done' | 'error';
  kind?: 'spin' | 'think' | 'tool';
}

export interface PendingDevTicket {
  title: string;
  userFeedback: string;
  aiSummary: string;
  includeScreenshot: boolean;
  attachedScreenshotDataUrl?: string | null;
}

export interface PhoenixAgentResult {
  reply: string;
  actions: ChatActionLog[];
  ragStats?: Pick<RagRetrievalResult, 'retrievedCount' | 'totalChunks' | 'retrievalMs' | 'topSources'>;
  pendingDevTicket?: PendingDevTicket;
  mediaCards?: ChatRichCard[];
}

export interface MoodleAlertAiSummary {
  tldr: string;
  keyPoints: string[];
  actionItems: string[];
  detectedDeadlines: Array<{
    title: string;
    date: string;
    time?: string;
    kind: UniDeadlineKind;
    moduleTitle?: string;
  }>;
}

const VALID_PRAYERS = new Set<PrayerName>(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
const VALID_MEALS = new Set<FoodEntry['meal']>(['breakfast', 'lunch', 'dinner', 'snack']);
const VALID_DEADLINE_KINDS = new Set<UniDeadlineKind>([
  'exam',
  'project',
  'homework',
  'announcement',
  'event',
]);

function normalizeDeadlineKind(raw: unknown): UniDeadlineKind {
  const s = String(raw ?? 'homework').trim().toLowerCase();
  if (s === 'quiz' || s === 'test' || s === 'midterm' || s === 'final') return 'exam';
  if (s === 'assignment' || s === 'tutorial' || s === 'lab' || s === 'report') return 'homework';
  return VALID_DEADLINE_KINDS.has(s as UniDeadlineKind) ? (s as UniDeadlineKind) : 'homework';
}
const VALID_BUILDINGS = new Set<BuildingId>([
  'townhall',
  'masjid',
  'gym',
  'restaurant',
  'dojo',
  'university',
  'cinema',
  'vault',
]);
const VALID_FASTING_TYPES = new Set<FastingType>([
  'voluntary',
  'sunnah',
  'qada',
  'ramadan',
  'white-days',
]);
const VALID_REST_AREAS = new Set<RestaurantTask['area']>(['marketing', 'sales', 'voice', 'ops']);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function safeDate(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && DATE_RE.test(raw.trim())) {
    return raw.trim();
  }
  return fallback;
}

function safeNum(raw: unknown, fallback = 0): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function buildFullAppContext(state: PhoenixState, todayKey: string): string {
  const now = new Date();
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
  const localTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  const todayPromises = state.promises.filter((p) => p.date === todayKey);
  const promisesSummary =
    todayPromises.length > 0
      ? todayPromises.map((p) => `[${p.status}] ${p.text} (${p.category})`).join('; ')
      : 'none';

  const habitsSummary =
    state.habits.length > 0
      ? state.habits
          .map((h) => `${h.name}: ${h.completedDates.includes(todayKey) ? 'done' : 'pending'}`)
          .join('; ')
      : 'none';

  const prayersToday = state.prayersCompleted[todayKey] ?? [];
  const fastingToday = state.fastingLog?.[todayKey]?.type ?? 'none';

  const todayFoods = state.foodEntries.filter((f) => f.date === todayKey);
  const cals = Math.round(todayFoods.reduce((s, f) => s + f.calories, 0));
  const protein = Math.round(todayFoods.reduce((s, f) => s + f.protein, 0));
  const carbs = Math.round(todayFoods.reduce((s, f) => s + f.carbs, 0));
  const fat = Math.round(todayFoods.reduce((s, f) => s + f.fat, 0));
  const water = Number((state.dailyWater[todayKey] ?? 0).toFixed(2));
  const steps = state.dailySteps[todayKey] ?? 0;
  const latestWeight = state.measurements.find((m) => typeof m.weightKg === 'number')?.weightKg;

  const upcomingDeadlines = state.university.deadlines
    .filter((d) => !d.completed)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 12)
    .map(
      (d) =>
        `${d.date}${d.time ? ` ${d.time}` : ''} [${d.kind}] ${d.moduleTitle ? `${d.moduleTitle}: ` : ''}${d.title}`
    );

  const moodleCourses = Object.keys(state.university.moodleMaterials ?? {});
  const openRestTasks = state.restaurantTasks
    .filter((t) => !t.done)
    .slice(0, 8)
    .map((t) => `[${t.area}] ${t.title}`);

  const recentDojo = state.dojoSessions[0]
    ? `${state.dojoSessions[0].date} ${state.dojoSessions[0].style} (${state.dojoSessions[0].rounds} rds)`
    : 'none';

  return [
    `Current Date & Time: ${weekday}, ${todayKey} ${localTime} (Erbil / Asia/Baghdad)`,
    `--- UKH UNIVERSITY (${state.university.currentYear} Sem ${state.university.currentSemester}) ---`,
    `Active Courses: ${moodleCourses.length > 0 ? moodleCourses.join(', ') : 'CSE102, CSE109, ENG103, MAT119m'}`,
    `Upcoming Deadlines (${upcomingDeadlines.length}): ${upcomingDeadlines.length > 0 ? upcomingDeadlines.join(' | ') : 'none'}`,
    `--- MASJID ---`,
    `Prayers logged today (${prayersToday.length}/5): ${prayersToday.length > 0 ? prayersToday.join(', ') : 'none'}`,
    `Fasting today: ${fastingToday}`,
    `--- GYM & NUTRITION ---`,
    `Nutrition today: ${cals}/${state.nutritionTargets.calories} kcal | P ${protein}/${state.nutritionTargets.protein}g | C ${carbs}/${state.nutritionTargets.carbs}g | F ${fat}/${state.nutritionTargets.fat}g`,
    `Meals logged today: ${todayFoods.length > 0 ? todayFoods.map((f) => `${f.name} (${f.calories}kcal, ${f.protein}g P)`).join('; ') : 'none'}`,
    `Water today: ${water}/${state.nutritionTargets.waterLiters}L | Steps: ${steps}/${state.settings.stepGoal}${latestWeight ? ` | Weight: ${latestWeight}kg` : ''}`,
    `Workouts logged total: ${state.workouts.length}`,
    `--- TOWN HALL ---`,
    `Today's Promises: ${promisesSummary}`,
    `Habits: ${habitsSummary}`,
    `--- DOJO & EMBER SMOKE & FLAVOR ---`,
    `Dojo sessions: ${state.dojoSessions.length} (last: ${recentDojo})`,
    `ESF open tasks (${openRestTasks.length}): ${openRestTasks.length > 0 ? openRestTasks.join('; ') : 'none'} | Sales reps today: ${state.salesRepsLogged}`,
  ].join('\n');
}

const PHOENIX_FUNCTION_DECLARATIONS = [
  {
    name: 'add_uni_deadline',
    description:
      'Add a new exam, quiz, assignment, project, homework, announcement, or event to UKH University deadlines.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Short clear title (e.g. "Chapter 2 Exam" or "Tutorial 7")' },
        date: { type: 'STRING', description: 'Due date in YYYY-MM-DD format' },
        time: { type: 'STRING', description: 'Optional time in HH:MM 24h format (e.g. "11:00")' },
        moduleTitle: { type: 'STRING', description: 'Optional course code/name (e.g. "MAT119m", "CSE102", "ENG103", "CSE109")' },
        kind: {
          type: 'STRING',
          description: 'One of: exam, quiz, assignment, project, homework, announcement, event',
        },
        notes: { type: 'STRING', description: 'Optional short notes' },
      },
      required: ['title', 'date', 'kind'],
    },
  },
  {
    name: 'complete_uni_deadline',
    description: 'Mark an existing university deadline/exam/quiz as completed or incomplete by matching its title.',
    parameters: {
      type: 'OBJECT',
      properties: {
        titleQuery: { type: 'STRING', description: 'Part of the deadline title to match' },
        completed: { type: 'BOOLEAN', description: 'True to mark done, false to reopen (default true)' },
      },
      required: ['titleQuery'],
    },
  },
  {
    name: 'log_prayer',
    description: 'Log or unlog one of the 5 daily prayers (fajr, dhuhr, asr, maghrib, isha) in The Masjid.',
    parameters: {
      type: 'OBJECT',
      properties: {
        prayer: { type: 'STRING', description: 'One of: fajr, dhuhr, asr, maghrib, isha' },
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD date (defaults to today)' },
        completed: { type: 'BOOLEAN', description: 'True to mark prayed, false to unmark (default true)' },
      },
      required: ['prayer'],
    },
  },
  {
    name: 'log_fasting',
    description: 'Log a fasting day in The Masjid fasting log.',
    parameters: {
      type: 'OBJECT',
      properties: {
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD date (defaults to today)' },
        type: { type: 'STRING', description: 'One of: voluntary, sunnah, qada, ramadan, white-days (default voluntary)' },
      },
    },
  },
  {
    name: 'log_food',
    description:
      'Log a meal or food item in Phoenix Gym Nutrition. Estimate realistic calories, protein, carbs, and fat if the user does not specify exact numbers.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Food or meal name (e.g. "3 Boiled Eggs & Toast")' },
        meal: { type: 'STRING', description: 'One of: breakfast, lunch, dinner, snack' },
        calories: { type: 'NUMBER', description: 'Total kcal' },
        protein: { type: 'NUMBER', description: 'Protein in grams' },
        carbs: { type: 'NUMBER', description: 'Carbs in grams' },
        fat: { type: 'NUMBER', description: 'Fat in grams' },
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD date (defaults to today)' },
      },
      required: ['name', 'meal', 'calories', 'protein'],
    },
  },
  {
    name: 'log_water',
    description: 'Add water intake in liters to today (e.g. 0.5 for 500ml, 1 for 1L).',
    parameters: {
      type: 'OBJECT',
      properties: {
        liters: { type: 'NUMBER', description: 'Amount of water in liters to add (e.g. 0.5)' },
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD date (defaults to today)' },
      },
      required: ['liters'],
    },
  },
  {
    name: 'log_bodyweight',
    description: 'Log a body weight measurement in kg.',
    parameters: {
      type: 'OBJECT',
      properties: {
        weightKg: { type: 'NUMBER', description: 'Body weight in kilograms' },
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD date (defaults to today)' },
      },
      required: ['weightKg'],
    },
  },
  {
    name: 'add_promise',
    description: 'Add a daily promise / task to Town Hall HQ.',
    parameters: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING', description: 'The promise or task description' },
        category: {
          type: 'STRING',
          description: 'Optional building category: townhall, masjid, gym, restaurant, dojo, university, cinema, vault',
        },
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD date (defaults to today)' },
      },
      required: ['text'],
    },
  },
  {
    name: 'toggle_promise',
    description: 'Update status of an existing Town Hall promise (kept, pending, missed).',
    parameters: {
      type: 'OBJECT',
      properties: {
        textQuery: { type: 'STRING', description: 'Part of the promise text to match' },
        status: { type: 'STRING', description: 'One of: kept, pending, missed' },
      },
      required: ['textQuery', 'status'],
    },
  },
  {
    name: 'toggle_habit',
    description: 'Mark an existing Town Hall habit done or undone for today (or a specified date).',
    parameters: {
      type: 'OBJECT',
      properties: {
        nameQuery: { type: 'STRING', description: 'Part of the habit name to match' },
        completed: { type: 'BOOLEAN', description: 'True for done, false for undone (default true)' },
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD date (defaults to today)' },
      },
      required: ['nameQuery'],
    },
  },
  {
    name: 'log_dojo_session',
    description: 'Log a martial arts / boxing training session in The Dojo.',
    parameters: {
      type: 'OBJECT',
      properties: {
        style: { type: 'STRING', description: 'e.g. Boxing, Muay Thai, Shadowboxing, Kick-up' },
        rounds: { type: 'NUMBER', description: 'Number of rounds' },
        roundSeconds: { type: 'NUMBER', description: 'Seconds per round (default 180)' },
        focus: { type: 'STRING', description: 'Main focus or drill' },
        notes: { type: 'STRING', description: 'Optional notes' },
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD date (defaults to today)' },
      },
      required: ['style', 'rounds', 'focus'],
    },
  },
  {
    name: 'add_restaurant_task',
    description: 'Add a task to Ember Smoke & Flavor HQ.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Task title' },
        area: { type: 'STRING', description: 'One of: marketing, sales, voice, ops' },
      },
      required: ['title', 'area'],
    },
  },
  {
    name: 'watch_youtube_video',
    description:
      'Watch a YouTube video (visuals + audio) natively with Gemini to summarize lectures, extract code/formulas, pull timestamps, or analyze recipes/macros.',
    parameters: {
      type: 'OBJECT',
      properties: {
        url: {
          type: 'STRING',
          description: 'YouTube URL (youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/...)',
        },
        question: {
          type: 'STRING',
          description: 'Optional specific question or focus for watching the video',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'visit_website',
    description:
      'Fetch and read the text content of a public http/https webpage (articles, docs, product listings, UKH pages).',
    parameters: {
      type: 'OBJECT',
      properties: {
        url: { type: 'STRING', description: 'Public http/https URL to visit and read' },
      },
      required: ['url'],
    },
  },
  {
    name: 'run_js_sandbox',
    description:
      'Run JavaScript inside an isolated no-network Web Worker sandbox (3s timeout) for quick calculations or logic checks in-browser. Return a value or use console.log.',
    parameters: {
      type: 'OBJECT',
      properties: {
        code: {
          type: 'STRING',
          description: 'JavaScript function body to execute (e.g. "let s=0; for(let i=1;i<=10;i++) s+=i; return s;")',
        },
      },
      required: ['code'],
    },
  },
  {
    name: 'run_vps_sandbox',
    description:
      'Run real Python 3.12, Java 21 (auto-compiles & runs public class for UKH CSE102!), Node.js 22, or Bash code inside an isolated Docker container on the user\'s Azure VPS (phoenix-vm). Use this for Python scripts, Java compilation/testing, math/stats, algorithm checks, or anything needing a real Linux runtime.',
    parameters: {
      type: 'OBJECT',
      properties: {
        language: {
          type: 'STRING',
          description: 'One of: python, java, node, bash',
        },
        code: {
          type: 'STRING',
          description: 'Full source code to run (for Java, include a class with public static void main)',
        },
        timeoutMs: {
          type: 'NUMBER',
          description: 'Optional timeout in milliseconds (default 12000, max 20000)',
        },
      },
      required: ['language', 'code'],
    },
  },
  {
    name: 'search_moodle_slides',
    description:
      'Full-text search across every page and slide of the user\'s downloaded UKH Moodle PDFs, PPTX slides, and DOCX worksheets indexed 24/7 on phoenix-vm. ALWAYS call this whenever the user asks about lecture content, exam topics, formulas, definitions, slides, or wants a quiz/summary from a UKH course (CSE102, CSE109, ENG103, MAT119m).',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Search keywords or topic (e.g. "inheritance polymorphism", "eigenvalues", "logic gates")',
        },
        course: {
          type: 'STRING',
          description: 'Optional course code filter (e.g. "CSE102", "MAT119m", "CSE109", "ENG103")',
        },
        limit: {
          type: 'NUMBER',
          description: 'Max excerpts to return (default 8, max 15)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'search_saved_ig_links',
    description:
      'Search, filter, or list the user\'s sorted Instagram Reels/posts pulled from their Telegram Saved Messages on phoenix-vm. Use this whenever the user asks about their saved Instagram links, categories (Gym & Fitness, Coding & AI, Food & Cooking, Deen & Motivation, Business & Marketing, University & Study, Tech & Gear, Style & Lifestyle, Funny & Memes), or wants to find a specific saved Reel.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Optional search keywords (leave empty to list recent or by category)',
        },
        category: {
          type: 'STRING',
          description: 'Optional category filter (e.g. "Gym & Fitness", "Coding & AI", "Food & Cooking")',
        },
        limit: {
          type: 'NUMBER',
          description: 'Max links to return (default 15, max 40)',
        },
      },
    },
  },
  {
    name: 'sync_telegram_ig_links',
    description:
      'Trigger an immediate scan of the user\'s Telegram Saved Messages on phoenix-vm to fetch and categorize newly saved Instagram links.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'send_to_dev_ai',
    description:
      'Send a structured UI feedback, bug report, or feature request—along with an automatic screenshot of the app screen, viewport info, active building, and diagnostic logs—directly to the Antigravity Dev Inbox so Antigravity can inspect it and fix the app.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Short descriptive title of the issue or change request' },
        userFeedback: { type: 'STRING', description: 'What the user said they dislike or want changed' },
        aiSummary: {
          type: 'STRING',
          description: 'Technical summary for Antigravity (which building/screen, what looks wrong, suggested fix)',
        },
        includeScreenshot: {
          type: 'BOOLEAN',
          description: 'Whether to auto-capture a screenshot of the current app screen (default true)',
        },
      },
      required: ['title', 'userFeedback', 'aiSummary'],
    },
  },
  {
    name: 'search_cinema_media',
    description:
      'Search, filter, or list the user\'s saved videos & reels in The Cinema (Instagram, YouTube, TikTok) stored on phoenix-vm. Returns summaries, transcripts, likely save reasons, and user notes, and attaches playable video cards directly in chat.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Search keywords (leave empty to list recent items)',
        },
        category: {
          type: 'STRING',
          description: 'Optional category filter (e.g. "Gym & Fitness", "Coding & AI", "Food & Cooking")',
        },
        platform: {
          type: 'STRING',
          description: 'Optional platform filter: instagram, youtube, tiktok, or other',
        },
        limit: {
          type: 'NUMBER',
          description: 'Max items to return (default 6, max 20)',
        },
      },
    },
  },
  {
    name: 'ingest_cinema_media',
    description:
      'Save a video/reel URL (Instagram, YouTube, TikTok) into The Cinema on phoenix-vm, analyze it with Gemini, and attach a playable video card in chat.',
    parameters: {
      type: 'OBJECT',
      properties: {
        url: { type: 'STRING', description: 'The video or reel URL to save' },
        note: { type: 'STRING', description: 'Optional user note explaining why it was saved' },
        category: { type: 'STRING', description: 'Optional category override' },
      },
      required: ['url'],
    },
  },
  {
    name: 'update_cinema_media',
    description:
      'Update metadata for an existing saved video in The Cinema (userNote, category, title, saveReason).',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING', description: 'The Cinema media item ID' },
        userNote: { type: 'STRING', description: 'Updated personal note' },
        category: { type: 'STRING', description: 'Updated category' },
        title: { type: 'STRING', description: 'Updated title' },
        saveReason: { type: 'STRING', description: 'Updated reason the video was saved' },
      },
      required: ['id'],
    },
  },
  {
    name: 'delete_cinema_media',
    description: 'Permanently delete a saved video/reel from The Cinema on phoenix-vm.',
    parameters: {
      type: 'OBJECT',
      properties: {
        id: { type: 'STRING', description: 'The Cinema media item ID to delete' },
      },
      required: ['id'],
    },
  },
  {
    name: 'sync_cinema_telegram',
    description:
      'Trigger an immediate scan of Telegram Saved Messages on phoenix-vm to pull and analyze newly saved Instagram, YouTube, and TikTok links.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'get_vault_summary',
    description:
      'Get the user\'s Vault financial summary: IQD & USD income/expenses/net/savings, combined net, open IOU counts/totals, recent 5 transactions, and open IOUs. Attaches a Vault summary card in chat.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'add_vault_transaction',
    description: 'Record an income or expense transaction in The Vault (IQD or USD).',
    parameters: {
      type: 'OBJECT',
      properties: {
        type: { type: 'STRING', description: 'Transaction type: income or expense' },
        amount: { type: 'NUMBER', description: 'Positive numeric amount' },
        currency: { type: 'STRING', description: 'Currency: IQD or USD' },
        category: { type: 'STRING', description: 'Category (e.g. Food & Dining, Salary, Shopping, Other)' },
        note: { type: 'STRING', description: 'Optional note or description' },
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD date (defaults to today)' },
      },
      required: ['type', 'amount', 'currency', 'category'],
    },
  },
  {
    name: 'list_vault_ious',
    description: 'List IOUs in The Vault (people who owe the user or people the user owes) with paid and remaining amounts.',
    parameters: {
      type: 'OBJECT',
      properties: {
        direction: { type: 'STRING', description: 'Optional filter: owed_to_me or i_owe' },
        includePaid: { type: 'BOOLEAN', description: 'Whether to include already-paid IOUs (default false)' },
      },
    },
  },
  {
    name: 'add_vault_iou',
    description: 'Create a new IOU in The Vault (owed_to_me or i_owe) in IQD or USD.',
    parameters: {
      type: 'OBJECT',
      properties: {
        direction: { type: 'STRING', description: 'owed_to_me or i_owe' },
        personName: { type: 'STRING', description: 'Name of the other person' },
        amount: { type: 'NUMBER', description: 'Positive numeric amount' },
        currency: { type: 'STRING', description: 'Currency: IQD or USD' },
        note: { type: 'STRING', description: 'Optional note describing the IOU' },
        dueDate: { type: 'STRING', description: 'Optional YYYY-MM-DD due date' },
        date: { type: 'STRING', description: 'Optional YYYY-MM-DD date (defaults to today)' },
      },
      required: ['direction', 'personName', 'amount', 'currency'],
    },
  },
  {
    name: 'record_iou_payment',
    description: 'Record a partial or full payment on an existing IOU in The Vault, or toggle it paid.',
    parameters: {
      type: 'OBJECT',
      properties: {
        iouId: { type: 'STRING', description: 'IOU ID (if known)' },
        personName: { type: 'STRING', description: 'Person name to match if iouId is omitted' },
        amount: { type: 'NUMBER', description: 'Positive payment amount (optional if markPaid is true)' },
        note: { type: 'STRING', description: 'Optional payment note' },
        markPaid: { type: 'BOOLEAN', description: 'If true, mark the IOU fully paid' },
      },
    },
  },
  {
    name: 'check_dev_inbox',
    description:
      'Check the live Antigravity Dev Inbox (/dev/inbox) to see which feedback/bug tickets are still open vs already cleared/resolved. Use this whenever the user asks "is it fixed?", "so?", "did Antigravity see it?", or asks about ticket status—NEVER file a duplicate ticket with send_to_dev_ai on status follow-ups.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
];

function summarizeCinemaItemForAgent(item: CinemaMediaItem): Record<string, unknown> {
  return {
    id: item.id,
    platform: item.platform,
    url: item.url,
    creator: item.creator,
    title: item.title,
    category: item.category,
    summary: item.summary,
    transcript: item.transcript.slice(0, 1200),
    saveReason: item.saveReason,
    userNote: item.userNote,
    caption: item.caption.slice(0, 400),
    tags: item.tags,
    savedAt: item.savedAt,
  };
}

function buildVaultSummaryCard(vault: VaultState): ChatRichCard {
  const totals = computeVaultTotals(vault);
  return {
    kind: 'vault_summary',
    iqdNet: totals.iqd.net,
    usdNet: totals.usd.net,
    owedToMeCount: totals.owedToMe.count,
    iOweCount: totals.iOwe.count,
  };
}

function normalizeVaultCurrencyArg(raw: unknown): VaultCurrency {
  return String(raw ?? 'IQD').trim().toUpperCase() === 'USD' ? 'USD' : 'IQD';
}

async function executePhoenixTool(
  name: string,
  args: Record<string, unknown>,
  todayKey: string,
  updateState: (updater: (prev: PhoenixState) => PhoenixState) => void,
  runtime: {
    apiKey: string;
    model: string;
    workerUrl: string;
    vpsUrl: string;
    vpsToken: string;
    attachedScreenshotDataUrl?: string | null;
    onQueueDevTicket: (ticket: PendingDevTicket) => void;
    onAttachMediaCards?: (cards: ChatRichCard[]) => void;
    getVault: () => VaultState;
    updateVault: (updater: (prev: VaultState) => VaultState) => VaultState;
  }
): Promise<{ log: ChatActionLog; result: Record<string, unknown> }> {
  if (name === 'check_dev_inbox') {
    const res = await checkDevInboxOnWorker(runtime.workerUrl);
    if (!res.ok) {
      return {
        log: { tool: name, label: `Dev Inbox check failed: ${res.error || 'error'}`, ok: false },
        result: { ok: false, error: res.error },
      };
    }
    return {
      log: {
        tool: name,
        label:
          res.count === 0
            ? 'Dev Inbox empty (0 open tickets)'
            : `Dev Inbox: ${res.count} open ${res.count === 1 ? 'ticket' : 'tickets'}`,
        ok: true,
      },
      result: {
        ok: true,
        openCount: res.count,
        openTickets: res.items,
        note:
          res.count === 0
            ? 'Inbox is empty—previous tickets were cleared/resolved by Antigravity. Tell the user to force-close and reopen the PWA if a new version was deployed, and be honest that you cannot directly see live GitHub deploys.'
            : 'These tickets are still sitting in /dev/inbox waiting for Antigravity to pick them up in the next session.',
      },
    };
  }

  if (name === 'send_to_dev_ai') {
    const title = String(args.title ?? 'App Feedback').trim() || 'App Feedback';
    const userFeedback = String(args.userFeedback ?? '').trim();
    const aiSummary = String(args.aiSummary ?? '').trim();
    const includeScreenshot = args.includeScreenshot !== false;

    runtime.onQueueDevTicket({
      title,
      userFeedback,
      aiSummary,
      includeScreenshot,
      attachedScreenshotDataUrl: runtime.attachedScreenshotDataUrl,
    });

    return {
      log: {
        tool: name,
        label: `Drafted ticket for Antigravity: ${title} (awaiting confirmation)`,
        ok: true,
      },
      result: {
        ok: true,
        awaitingUserConfirmation: true,
        title,
        aiSummary,
        includeScreenshot,
        note: 'Do NOT say it was sent yet. A confirmation card with Send / Cancel buttons is now displayed to the user—tell them briefly to review and tap Send to Antigravity to confirm.',
      },
    };
  }

  if (name === 'watch_youtube_video') {
    const url = String(args.url ?? '').trim();
    const question = typeof args.question === 'string' ? args.question : undefined;
    const res = await watchYouTubeVideoWithGemini({
      url,
      question,
      apiKey: runtime.apiKey,
      model: runtime.model,
    });
    if (!res.ok) {
      return {
        log: { tool: name, label: `Video watch failed: ${res.error || 'error'}`, ok: false },
        result: { ok: false, error: res.error },
      };
    }
    return {
      log: { tool: name, label: `Watched YouTube video (${res.normalizedUrl})`, ok: true },
      result: { ok: true, url: res.normalizedUrl, analysis: res.analysis },
    };
  }

  if (name === 'visit_website') {
    const url = String(args.url ?? '').trim();
    const res = await visitWebsiteViaWorker(url, runtime.workerUrl);
    if (!res.ok) {
      return {
        log: { tool: name, label: `Failed to visit ${url}`, ok: false },
        result: { ok: false, error: res.error },
      };
    }
    return {
      log: { tool: name, label: `Visited ${res.title || url}`, ok: true },
      result: { ok: true, url: res.url, title: res.title, text: res.text },
    };
  }

  if (name === 'run_js_sandbox') {
    const code = String(args.code ?? '');
    if (!code.trim()) {
      return {
        log: { tool: name, label: 'Empty sandbox code', ok: false },
        result: { ok: false, error: 'Missing code' },
      };
    }
    const res = await runJsInSandbox(code, 3000);
    if (!res.ok) {
      return {
        log: { tool: name, label: `Sandbox error: ${res.error || 'failed'}`, ok: false },
        result: { ok: false, error: res.error, logs: res.logs, durationMs: res.durationMs },
      };
    }
    return {
      log: { tool: name, label: `Ran JS sandbox (${res.durationMs}ms)`, ok: true },
      result: { ok: true, result: res.result, logs: res.logs, durationMs: res.durationMs },
    };
  }

  if (name === 'run_vps_sandbox') {
    const rawLang = String(args.language ?? 'python').trim().toLowerCase();
    const langMap: Record<string, VpsSandboxLanguage> = {
      python: 'python',
      py: 'python',
      python3: 'python',
      node: 'node',
      js: 'node',
      javascript: 'node',
      bash: 'bash',
      sh: 'bash',
      java: 'java',
    };
    const language = langMap[rawLang];
    const code = String(args.code ?? '');
    const timeoutMs = typeof args.timeoutMs === 'number' ? args.timeoutMs : undefined;

    if (!language) {
      return {
        log: { tool: name, label: `Unsupported sandbox language: ${rawLang}`, ok: false },
        result: { ok: false, error: 'Use one of: python, java, node, bash' },
      };
    }
    if (!code.trim()) {
      return {
        log: { tool: name, label: 'Empty VPS sandbox code', ok: false },
        result: { ok: false, error: 'Missing code' },
      };
    }

    const res = await runCodeInVpsSandbox({
      vpsUrl: runtime.vpsUrl,
      vpsToken: runtime.vpsToken,
      language,
      code,
      timeoutMs,
    });

    if (!res.ok) {
      return {
        log: {
          tool: name,
          label: `VPS ${language} sandbox failed (${res.durationMs}ms)`,
          ok: false,
        },
        result: {
          ok: false,
          language: res.language,
          exitCode: res.exitCode,
          stdout: res.stdout,
          stderr: res.stderr,
          timedOut: res.timedOut,
          durationMs: res.durationMs,
          error: res.error,
        },
      };
    }

    return {
      log: {
        tool: name,
        label: `Ran ${language} on VPS sandbox (${res.durationMs}ms)`,
        ok: true,
      },
      result: {
        ok: true,
        language: res.language,
        exitCode: res.exitCode,
        stdout: res.stdout,
        stderr: res.stderr,
        durationMs: res.durationMs,
      },
    };
  }

  if (name === 'search_moodle_slides') {
    const query = String(args.query ?? '').trim();
    const course = typeof args.course === 'string' ? args.course.trim() : '';
    const limit = typeof args.limit === 'number' ? args.limit : 8;
    if (!query) {
      return {
        log: { tool: name, label: 'Empty slide search query', ok: false },
        result: { ok: false, error: 'Missing search query' },
      };
    }

    const res = await searchVpsMoodleSlides({
      vpsUrl: runtime.vpsUrl,
      vpsToken: runtime.vpsToken,
      query,
      course,
      limit,
    });

    if (!res.ok) {
      return {
        log: { tool: name, label: `Slide search failed: ${res.error || 'error'}`, ok: false },
        result: { ok: false, error: res.error },
      };
    }

    return {
      log: {
        tool: name,
        label: `Searched UKH slides ("${query}") → ${res.count} ${res.count === 1 ? 'match' : 'matches'}`,
        ok: true,
      },
      result: {
        ok: true,
        query: res.query,
        course: res.course,
        filesIndexed: res.filesIndexed,
        count: res.count,
        hits: res.hits,
      },
    };
  }

  if (name === 'search_saved_ig_links') {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const category = typeof args.category === 'string' ? args.category.trim() : '';
    const limit = typeof args.limit === 'number' ? args.limit : 15;
    const res = await searchVpsTelegramIgLinks({
      vpsUrl: runtime.vpsUrl,
      vpsToken: runtime.vpsToken,
      query,
      category,
      limit,
    });
    if (!res.ok) {
      return {
        log: { tool: name, label: `Saved IG search failed: ${res.error || 'error'}`, ok: false },
        result: { ok: false, error: res.error },
      };
    }
    return {
      log: {
        tool: name,
        label: `Found ${res.count} saved IG ${res.count === 1 ? 'link' : 'links'}${category ? ` in ${category}` : ''}`,
        ok: true,
      },
      result: {
        ok: true,
        loggedIn: res.loggedIn,
        totalLinks: res.totalLinks,
        categories: res.categories,
        count: res.count,
        links: res.links,
      },
    };
  }

  if (name === 'sync_telegram_ig_links') {
    const res = await triggerVpsTelegramSync({
      vpsUrl: runtime.vpsUrl,
      vpsToken: runtime.vpsToken,
    });
    if (!res.ok) {
      return {
        log: { tool: name, label: `Telegram sync failed: ${res.error || 'error'}`, ok: false },
        result: { ok: false, error: res.error },
      };
    }
    return {
      log: {
        tool: name,
        label: `Started Telegram Saved Messages sync (${res.totalLinks ?? 0} links indexed)`,
        ok: true,
      },
      result: { ok: true, loggedIn: res.loggedIn, totalLinks: res.totalLinks },
    };
  }

  if (name === 'search_cinema_media') {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const category = typeof args.category === 'string' ? args.category.trim() : '';
    const platform = typeof args.platform === 'string' ? args.platform.trim().toLowerCase() : '';
    const rawLimit = typeof args.limit === 'number' && Number.isFinite(args.limit) ? args.limit : 6;
    const limit = Math.max(1, Math.min(20, Math.floor(rawLimit)));

    const res = query
      ? await searchCinemaItems(runtime.vpsUrl, runtime.vpsToken, query, {
          category: category || undefined,
          platform: platform || undefined,
          limit,
        })
      : await listCinemaItems(runtime.vpsUrl, runtime.vpsToken, {
          category: category || undefined,
          platform: platform || undefined,
          limit,
        });

    if (!res.ok) {
      return {
        log: { tool: name, label: `Cinema search failed: ${res.error || 'error'}`, ok: false },
        result: { ok: false, error: res.error },
      };
    }

    if (res.items.length > 0) {
      runtime.onAttachMediaCards?.(res.items.slice(0, 6).map(toLightweightMediaCard));
    }

    return {
      log: {
        tool: name,
        label: `Found ${res.items.length} Cinema ${res.items.length === 1 ? 'item' : 'items'}${category ? ` in ${category}` : ''}`,
        ok: true,
      },
      result: {
        ok: true,
        total: res.total,
        count: res.items.length,
        items: res.items.map(summarizeCinemaItemForAgent),
      },
    };
  }

  if (name === 'ingest_cinema_media') {
    const url = typeof args.url === 'string' ? args.url.trim() : '';
    const note = typeof args.note === 'string' ? args.note.trim() : '';
    const category = typeof args.category === 'string' ? args.category.trim() : '';
    if (!url) {
      return {
        log: { tool: name, label: 'Missing video URL', ok: false },
        result: { ok: false, error: 'Please provide a valid URL.' },
      };
    }
    const res = await ingestCinemaUrl(runtime.vpsUrl, runtime.vpsToken, {
      url,
      note: note || undefined,
      category: category || undefined,
      source: 'manual',
      analyze: true,
    });
    if (!res.ok || !res.item) {
      return {
        log: { tool: name, label: `Failed to save video: ${res.error || 'error'}`, ok: false },
        result: { ok: false, error: res.error || 'Failed to save video.' },
      };
    }
    runtime.onAttachMediaCards?.([toLightweightMediaCard(res.item)]);
    return {
      log: {
        tool: name,
        label: `Saved to The Cinema: ${res.item.title || res.item.platform}`,
        ok: true,
      },
      result: {
        ok: true,
        created: res.created,
        analysisError: res.analysisError,
        item: summarizeCinemaItemForAgent(res.item),
      },
    };
  }

  if (name === 'update_cinema_media') {
    const id = typeof args.id === 'string' ? args.id.trim() : '';
    if (!id) {
      return {
        log: { tool: name, label: 'Missing Cinema item ID', ok: false },
        result: { ok: false, error: 'Item ID is required.' },
      };
    }
    const patch: { userNote?: string; category?: string; title?: string; saveReason?: string } = {};
    if (typeof args.userNote === 'string') patch.userNote = args.userNote;
    if (typeof args.category === 'string') patch.category = args.category;
    if (typeof args.title === 'string') patch.title = args.title;
    if (typeof args.saveReason === 'string') patch.saveReason = args.saveReason;

    const res = await updateCinemaItem(runtime.vpsUrl, runtime.vpsToken, id, patch);
    if (!res.ok || !res.item) {
      return {
        log: { tool: name, label: `Failed to update Cinema item: ${res.error || 'error'}`, ok: false },
        result: { ok: false, error: res.error || 'Failed to update item.' },
      };
    }
    runtime.onAttachMediaCards?.([toLightweightMediaCard(res.item)]);
    return {
      log: { tool: name, label: `Updated Cinema item: ${res.item.title || id}`, ok: true },
      result: { ok: true, item: summarizeCinemaItemForAgent(res.item) },
    };
  }

  if (name === 'delete_cinema_media') {
    const id = typeof args.id === 'string' ? args.id.trim() : '';
    if (!id) {
      return {
        log: { tool: name, label: 'Missing Cinema item ID', ok: false },
        result: { ok: false, error: 'Item ID is required.' },
      };
    }
    const res = await deleteCinemaItem(runtime.vpsUrl, runtime.vpsToken, id);
    if (!res.ok) {
      return {
        log: { tool: name, label: `Failed to delete Cinema item: ${res.error || 'error'}`, ok: false },
        result: { ok: false, error: res.error || 'Failed to delete item.' },
      };
    }
    return {
      log: { tool: name, label: `Deleted Cinema item (${id})`, ok: true },
      result: { ok: true, deleted: true, id },
    };
  }

  if (name === 'sync_cinema_telegram') {
    const res = await syncCinemaTelegram(runtime.vpsUrl, runtime.vpsToken);
    if (!res.ok) {
      return {
        log: { tool: name, label: `Cinema Telegram sync failed: ${res.error || 'error'}`, ok: false },
        result: { ok: false, error: res.error || 'Sync failed.' },
      };
    }
    return {
      log: { tool: name, label: 'Started Cinema Telegram sync', ok: true },
      result: { ok: true, started: res.started ?? true },
    };
  }

  if (name === 'get_vault_summary') {
    const vault = runtime.getVault();
    const totals = computeVaultTotals(vault);
    runtime.onAttachMediaCards?.([buildVaultSummaryCard(vault)]);
    const recentTransactions = [...vault.transactions]
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))
      .slice(0, 5);
    const openIous = vault.ious
      .filter((i) => !i.paid)
      .map((i) => ({
        id: i.id,
        direction: i.direction,
        personName: i.personName,
        amount: i.amount,
        currency: i.currency,
        paidAmount: getIouPaidAmount(i),
        remainingAmount: getIouRemainingAmount(i),
        date: i.date,
        dueDate: i.dueDate,
        note: i.note,
      }));
    return {
      log: {
        tool: name,
        label: `Vault: ${formatMoney(totals.iqd.net, 'IQD')} · ${formatMoney(totals.usd.net, 'USD')}`,
        ok: true,
      },
      result: {
        ok: true,
        usdToIqdRate: vault.usdToIqdRate,
        defaultCurrency: vault.defaultCurrency,
        totals,
        recentTransactions,
        openIous,
      },
    };
  }

  if (name === 'add_vault_transaction') {
    const type = String(args.type ?? '').trim().toLowerCase() === 'income' ? 'income' : 'expense';
    const rawAmount = typeof args.amount === 'number' ? args.amount : Number(args.amount);
    const currency = normalizeVaultCurrencyArg(args.currency);
    const amount = roundMoney(rawAmount, currency);
    const category = String(args.category ?? 'Other').trim() || 'Other';
    const note = typeof args.note === 'string' ? args.note.trim().slice(0, 400) : '';
    const date = safeDate(args.date, todayKey);
    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        log: { tool: name, label: 'Invalid transaction amount', ok: false },
        result: { ok: false, error: 'Amount must be a positive number.' },
      };
    }
    const tx: VaultTransaction = {
      id: newId('vtx'),
      type,
      amount,
      currency,
      category: category.slice(0, 80),
      note,
      date,
      createdAt: new Date().toISOString(),
    };
    const nextVault = runtime.updateVault((prev) => ({
      ...prev,
      transactions: [tx, ...prev.transactions],
    }));
    runtime.onAttachMediaCards?.([buildVaultSummaryCard(nextVault)]);
    return {
      log: {
        tool: name,
        label: `Logged ${type}: ${formatMoney(amount, currency)} (${tx.category})`,
        ok: true,
      },
      result: { ok: true, transaction: tx, totals: computeVaultTotals(nextVault) },
    };
  }

  if (name === 'list_vault_ious') {
    const vault = runtime.getVault();
    const dirRaw = typeof args.direction === 'string' ? args.direction.trim() : '';
    const direction = dirRaw === 'owed_to_me' || dirRaw === 'i_owe' ? dirRaw : null;
    const includePaid = Boolean(args.includePaid);
    const items = vault.ious
      .filter((i) => (includePaid || !i.paid) && (!direction || i.direction === direction))
      .map((i) => ({
        id: i.id,
        direction: i.direction,
        personName: i.personName,
        amount: i.amount,
        currency: i.currency,
        paidAmount: getIouPaidAmount(i),
        remainingAmount: getIouRemainingAmount(i),
        paid: i.paid,
        date: i.date,
        dueDate: i.dueDate,
        note: i.note,
      }));
    return {
      log: {
        tool: name,
        label: `Found ${items.length} ${includePaid ? '' : 'open '}${items.length === 1 ? 'IOU' : 'IOUs'}`,
        ok: true,
      },
      result: { ok: true, count: items.length, ious: items },
    };
  }

  if (name === 'add_vault_iou') {
    const dirRaw = String(args.direction ?? '').trim();
    if (dirRaw !== 'owed_to_me' && dirRaw !== 'i_owe') {
      return {
        log: { tool: name, label: 'Invalid IOU direction', ok: false },
        result: { ok: false, error: 'direction must be owed_to_me or i_owe.' },
      };
    }
    const personName = String(args.personName ?? '').trim().slice(0, 120);
    const rawAmount = typeof args.amount === 'number' ? args.amount : Number(args.amount);
    const currency = normalizeVaultCurrencyArg(args.currency);
    const amount = roundMoney(rawAmount, currency);
    const note = typeof args.note === 'string' ? args.note.trim().slice(0, 400) : '';
    const date = safeDate(args.date, todayKey);
    const dueDate =
      typeof args.dueDate === 'string' && DATE_RE.test(args.dueDate.trim())
        ? args.dueDate.trim()
        : undefined;
    if (!personName) {
      return {
        log: { tool: name, label: 'Missing person name', ok: false },
        result: { ok: false, error: 'personName is required.' },
      };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        log: { tool: name, label: 'Invalid IOU amount', ok: false },
        result: { ok: false, error: 'amount must be a positive number.' },
      };
    }
    const iou: VaultIou = {
      id: newId('iou'),
      direction: dirRaw,
      personName,
      amount,
      currency,
      date,
      ...(dueDate ? { dueDate } : {}),
      note,
      payments: [],
      paid: false,
      createdAt: new Date().toISOString(),
    };
    const nextVault = runtime.updateVault((prev) => ({
      ...prev,
      ious: [iou, ...prev.ious],
    }));
    runtime.onAttachMediaCards?.([buildVaultSummaryCard(nextVault)]);
    const dirLabel = dirRaw === 'owed_to_me' ? `${personName} owes you` : `You owe ${personName}`;
    return {
      log: {
        tool: name,
        label: `Added IOU: ${dirLabel} ${formatMoney(amount, currency)}`,
        ok: true,
      },
      result: { ok: true, iou, totals: computeVaultTotals(nextVault) },
    };
  }

  if (name === 'record_iou_payment') {
    const vault = runtime.getVault();
    const iouId = typeof args.iouId === 'string' ? args.iouId.trim() : '';
    const personName = typeof args.personName === 'string' ? args.personName.trim().toLowerCase() : '';
    const markPaid = Boolean(args.markPaid);
    const rawAmount = typeof args.amount === 'number' ? args.amount : Number(args.amount);
    const note = typeof args.note === 'string' ? args.note.trim().slice(0, 200) : undefined;

    const target = iouId
      ? vault.ious.find((i) => i.id === iouId)
      : personName
        ? vault.ious.find((i) => !i.paid && i.personName.toLowerCase().includes(personName)) ??
          vault.ious.find((i) => i.personName.toLowerCase().includes(personName))
        : undefined;

    if (!target) {
      return {
        log: { tool: name, label: 'Matching IOU not found', ok: false },
        result: { ok: false, error: 'Could not find a matching IOU by iouId or personName.' },
      };
    }

    const nowIso = new Date().toISOString();
    const paymentId = newId('ipay');
    let updatedIou: VaultIou = target;

    if (Number.isFinite(rawAmount) && rawAmount > 0) {
      updatedIou = applyIouPayment(
        target,
        { id: paymentId, amount: rawAmount, date: todayKey, note },
        nowIso
      );
      if (markPaid && !updatedIou.paid) {
        updatedIou = toggleIouPaid(updatedIou, nowIso);
      }
    } else if (markPaid) {
      updatedIou = target.paid ? target : toggleIouPaid(target, nowIso);
    } else {
      return {
        log: { tool: name, label: 'Missing payment amount', ok: false },
        result: { ok: false, error: 'Provide a positive amount or set markPaid: true.' },
      };
    }

    const nextVault = runtime.updateVault((prev) => ({
      ...prev,
      ious: prev.ious.map((i) => (i.id === target.id ? updatedIou : i)),
    }));
    runtime.onAttachMediaCards?.([buildVaultSummaryCard(nextVault)]);
    const remaining = getIouRemainingAmount(updatedIou);
    return {
      log: {
        tool: name,
        label: updatedIou.paid
          ? `IOU settled: ${updatedIou.personName}`
          : `Recorded payment for ${updatedIou.personName} (${formatMoney(remaining, updatedIou.currency)} left)`,
        ok: true,
      },
      result: {
        ok: true,
        iou: updatedIou,
        paidAmount: getIouPaidAmount(updatedIou),
        remainingAmount: remaining,
        totals: computeVaultTotals(nextVault),
      },
    };
  }

  switch (name) {
    case 'add_uni_deadline': {
      const title = String(args.title ?? '').trim();
      const date = safeDate(args.date, todayKey);
      const time = typeof args.time === 'string' && args.time.trim() ? args.time.trim() : undefined;
      const moduleTitle =
        typeof args.moduleTitle === 'string' && args.moduleTitle.trim()
          ? args.moduleTitle.trim()
          : undefined;
      const kind: UniDeadlineKind = normalizeDeadlineKind(args.kind);
      const notes =
        typeof args.notes === 'string' && args.notes.trim() ? args.notes.trim() : undefined;

      if (!title) {
        return {
          log: { tool: name, label: 'Skipped empty deadline title', ok: false },
          result: { ok: false, error: 'Missing title' },
        };
      }

      updateState((prev) => ({
        ...prev,
        university: {
          ...prev.university,
          deadlines: [
            {
              id: newId('dl'),
              title,
              date,
              time,
              moduleTitle,
              kind,
              completed: false,
              notes,
            },
            ...prev.university.deadlines,
          ],
        },
      }));

      const label = `Added ${kind}: ${moduleTitle ? `${moduleTitle} — ` : ''}${title} (${date}${time ? ` ${time}` : ''})`;
      return {
        log: { tool: name, label, ok: true },
        result: { ok: true, title, date, time, moduleTitle, kind },
      };
    }

    case 'complete_uni_deadline': {
      const query = String(args.titleQuery ?? '').trim().toLowerCase();
      const completed = args.completed !== false;
      let matchedTitle = '';

      updateState((prev) => ({
        ...prev,
        university: {
          ...prev.university,
          deadlines: prev.university.deadlines.map((d) => {
            if (
              !matchedTitle &&
              (d.title.toLowerCase().includes(query) ||
                (d.moduleTitle ?? '').toLowerCase().includes(query))
            ) {
              matchedTitle = d.title;
              return { ...d, completed };
            }
            return d;
          }),
        },
      }));

      if (!matchedTitle) {
        return {
          log: { tool: name, label: `No deadline matching "${query}"`, ok: false },
          result: { ok: false, error: 'No matching deadline found' },
        };
      }
      return {
        log: {
          tool: name,
          label: `${completed ? 'Completed' : 'Reopened'} deadline: ${matchedTitle}`,
          ok: true,
        },
        result: { ok: true, title: matchedTitle, completed },
      };
    }

    case 'log_prayer': {
      const rawPrayer = String(args.prayer ?? '').trim().toLowerCase() as PrayerName;
      if (!VALID_PRAYERS.has(rawPrayer)) {
        return {
          log: { tool: name, label: `Invalid prayer "${String(args.prayer)}"`, ok: false },
          result: { ok: false, error: 'Prayer must be fajr, dhuhr, asr, maghrib, or isha' },
        };
      }
      const date = safeDate(args.date, todayKey);
      const completed = args.completed !== false;

      updateState((prev) => {
        const existing = prev.prayersCompleted[date] ?? [];
        const next = completed
          ? Array.from(new Set([...existing, rawPrayer]))
          : existing.filter((p) => p !== rawPrayer);
        return {
          ...prev,
          prayersCompleted: {
            ...prev.prayersCompleted,
            [date]: next,
          },
        };
      });

      const pretty = rawPrayer.charAt(0).toUpperCase() + rawPrayer.slice(1);
      return {
        log: {
          tool: name,
          label: `${completed ? 'Logged' : 'Unlogged'} ${pretty} prayer (${date})`,
          ok: true,
        },
        result: { ok: true, prayer: rawPrayer, date, completed },
      };
    }

    case 'log_fasting': {
      const date = safeDate(args.date, todayKey);
      const rawType = String(args.type ?? 'voluntary').trim().toLowerCase() as FastingType;
      const type: FastingType = VALID_FASTING_TYPES.has(rawType) ? rawType : 'voluntary';

      updateState((prev) => ({
        ...prev,
        fastingLog: {
          ...(prev.fastingLog ?? {}),
          [date]: { type, loggedAt: Date.now() },
        },
      }));

      return {
        log: { tool: name, label: `Logged ${type} fast (${date})`, ok: true },
        result: { ok: true, date, type },
      };
    }

    case 'log_food': {
      const foodName = String(args.name ?? '').trim();
      const rawMeal = String(args.meal ?? 'snack').trim().toLowerCase() as FoodEntry['meal'];
      const meal: FoodEntry['meal'] = VALID_MEALS.has(rawMeal) ? rawMeal : 'snack';
      const calories = Math.max(0, Math.round(safeNum(args.calories, 0)));
      const protein = Math.max(0, Math.round(safeNum(args.protein, 0)));
      const carbs = Math.max(0, Math.round(safeNum(args.carbs, 0)));
      const fat = Math.max(0, Math.round(safeNum(args.fat, 0)));
      const date = safeDate(args.date, todayKey);

      if (!foodName) {
        return {
          log: { tool: name, label: 'Skipped empty food entry', ok: false },
          result: { ok: false, error: 'Missing food name' },
        };
      }

      updateState((prev) => ({
        ...prev,
        foodEntries: [
          {
            id: newId('food'),
            date,
            meal,
            name: foodName,
            calories,
            protein,
            carbs,
            fat,
          },
          ...prev.foodEntries,
        ],
      }));

      return {
        log: {
          tool: name,
          label: `Logged ${foodName} (${calories} kcal · ${protein}g P · ${meal})`,
          ok: true,
        },
        result: { ok: true, name: foodName, meal, calories, protein, carbs, fat, date },
      };
    }

    case 'log_water': {
      const liters = Math.max(0, Number(safeNum(args.liters, 0).toFixed(2)));
      const date = safeDate(args.date, todayKey);
      if (liters <= 0) {
        return {
          log: { tool: name, label: 'Invalid water amount', ok: false },
          result: { ok: false, error: 'Liters must be positive' },
        };
      }

      updateState((prev) => {
        const cur = prev.dailyWater[date] ?? 0;
        return {
          ...prev,
          dailyWater: {
            ...prev.dailyWater,
            [date]: Number((cur + liters).toFixed(2)),
          },
        };
      });

      return {
        log: { tool: name, label: `Added +${liters}L water (${date})`, ok: true },
        result: { ok: true, addedLiters: liters, date },
      };
    }

    case 'log_bodyweight': {
      const weightKg = Number(safeNum(args.weightKg, 0).toFixed(1));
      const date = safeDate(args.date, todayKey);
      if (weightKg <= 20 || weightKg > 300) {
        return {
          log: { tool: name, label: `Invalid weight: ${weightKg}kg`, ok: false },
          result: { ok: false, error: 'Weight out of reasonable range' },
        };
      }

      updateState((prev) => ({
        ...prev,
        measurements: [
          { id: newId('meas'), date, weightKg, source: 'manual' },
          ...prev.measurements,
        ],
      }));

      return {
        log: { tool: name, label: `Logged bodyweight ${weightKg} kg (${date})`, ok: true },
        result: { ok: true, weightKg, date },
      };
    }

    case 'add_promise': {
      const text = String(args.text ?? '').trim();
      const rawCat = String(args.category ?? 'townhall').trim().toLowerCase() as BuildingId;
      const category: BuildingId = VALID_BUILDINGS.has(rawCat) ? rawCat : 'townhall';
      const date = safeDate(args.date, todayKey);
      if (!text) {
        return {
          log: { tool: name, label: 'Skipped empty promise', ok: false },
          result: { ok: false, error: 'Missing text' },
        };
      }

      updateState((prev) => ({
        ...prev,
        promises: [
          { id: newId('prom'), date, text, status: 'pending', category },
          ...prev.promises,
        ],
      }));

      return {
        log: { tool: name, label: `Added promise: ${text}`, ok: true },
        result: { ok: true, text, category, date },
      };
    }

    case 'toggle_promise': {
      const query = String(args.textQuery ?? '').trim().toLowerCase();
      const rawStatus = String(args.status ?? 'kept').trim().toLowerCase();
      const status: 'kept' | 'pending' | 'missed' =
        rawStatus === 'pending' || rawStatus === 'missed' ? rawStatus : 'kept';
      let matched = '';

      updateState((prev) => ({
        ...prev,
        promises: prev.promises.map((p) => {
          if (!matched && p.text.toLowerCase().includes(query)) {
            matched = p.text;
            return { ...p, status };
          }
          return p;
        }),
      }));

      if (!matched) {
        return {
          log: { tool: name, label: `No promise matching "${query}"`, ok: false },
          result: { ok: false, error: 'No matching promise found' },
        };
      }
      return {
        log: { tool: name, label: `Promise "${matched}" → ${status}`, ok: true },
        result: { ok: true, text: matched, status },
      };
    }

    case 'toggle_habit': {
      const query = String(args.nameQuery ?? '').trim().toLowerCase();
      const completed = args.completed !== false;
      const date = safeDate(args.date, todayKey);
      let matched = '';

      updateState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => {
          if (!matched && h.name.toLowerCase().includes(query)) {
            matched = h.name;
            const dates = completed
              ? Array.from(new Set([...h.completedDates, date]))
              : h.completedDates.filter((d) => d !== date);
            return { ...h, completedDates: dates };
          }
          return h;
        }),
      }));

      if (!matched) {
        return {
          log: { tool: name, label: `No habit matching "${query}"`, ok: false },
          result: { ok: false, error: 'No matching habit found' },
        };
      }
      return {
        log: { tool: name, label: `Habit "${matched}" ${completed ? 'done' : 'undone'}`, ok: true },
        result: { ok: true, habit: matched, completed, date },
      };
    }

    case 'log_dojo_session': {
      const style = String(args.style ?? 'Boxing').trim() || 'Boxing';
      const rounds = Math.max(1, Math.round(safeNum(args.rounds, 3)));
      const roundSeconds = Math.max(30, Math.round(safeNum(args.roundSeconds, 180)));
      const focus = String(args.focus ?? 'General training').trim() || 'General training';
      const notes = String(args.notes ?? '').trim();
      const date = safeDate(args.date, todayKey);

      updateState((prev) => ({
        ...prev,
        dojoSessions: [
          { id: newId('dojo'), date, style, rounds, roundSeconds, focus, notes },
          ...prev.dojoSessions,
        ],
      }));

      return {
        log: { tool: name, label: `Logged Dojo: ${style} · ${rounds} rds (${focus})`, ok: true },
        result: { ok: true, style, rounds, roundSeconds, focus, date },
      };
    }

    case 'add_restaurant_task': {
      const title = String(args.title ?? '').trim();
      const rawArea = String(args.area ?? 'ops').trim().toLowerCase() as RestaurantTask['area'];
      const area: RestaurantTask['area'] = VALID_REST_AREAS.has(rawArea) ? rawArea : 'ops';
      if (!title) {
        return {
          log: { tool: name, label: 'Skipped empty ESF task', ok: false },
          result: { ok: false, error: 'Missing title' },
        };
      }

      updateState((prev) => ({
        ...prev,
        restaurantTasks: [{ id: newId('rt'), title, area, done: false }, ...prev.restaurantTasks],
      }));

      return {
        log: { tool: name, label: `Added ESF task [${area}]: ${title}`, ok: true },
        result: { ok: true, title, area },
      };
    }

    default:
      return {
        log: { tool: name, label: `Unknown action: ${name}`, ok: false },
        result: { ok: false, error: 'Unknown tool' },
      };
  }
}

interface GeminiStreamCallbacks {
  onStreamText?: (accumulatedText: string) => void;
  onThought?: (summary: string) => void;
  onStatus?: (status: string) => void;
  vpsRelay?: {
    vpsUrl: string;
    vpsToken: string;
    prompt: string;
  };
}

const STREAM_CHUNK_TIMEOUT_MS = 22000;
const BACKGROUND_NETWORK_ERR_RE =
  /load failed|network connection was lost|failed to fetch|networkerror|internet connection appears to be offline/i;

function getModelTimeoutMs(modelName: string): number {
  if (modelName === 'gemini-helium' || modelName === 'gemini-4-hydrogen' || modelName === 'gemini-4-carbon') return 30000;
  if (modelName === 'gemini-3.8-flash' || modelName === 'gemini-3.6-flash') return 24000;
  return 18000;
}

function isLikelyBackgroundNetworkError(err: unknown): boolean {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return BACKGROUND_NETWORK_ERR_RE.test(msg);
}

function waitForForeground(maxWaitMs = 60000): Promise<void> {
  if (typeof document === 'undefined' || document.visibilityState === 'visible') {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    let done = false;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (done) return;
      done = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearTimeout(maxTimer);
      if (settleTimer !== null) clearTimeout(settleTimer);
      resolve();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        settleTimer = setTimeout(finish, 450);
      }
    };
    const maxTimer = setTimeout(finish, maxWaitMs);
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (document.visibilityState === 'visible') {
      onVisibilityChange();
    }
  });
}

function extractThoughtSummary(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const boldMatches = Array.from(trimmed.matchAll(/\*\*([^*\n]{2,120})\*\*/g));
  if (boldMatches.length > 0) {
    const latest = boldMatches[boldMatches.length - 1][1].replace(/\s+/g, ' ').trim();
    if (latest) {
      return latest.length > 85 ? `${latest.slice(0, 82).trimEnd()}…` : latest;
    }
  }

  const segments = trimmed
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[\s\-*#>`]+/, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 3);
  if (segments.length === 0) return '';
  const last = segments[segments.length - 1];
  return last.length > 85 ? `${last.slice(0, 82).trimEnd()}…` : last;
}

function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

const PENDING_AI_JOB_STORAGE_KEY = 'phoenix_pending_ai_job_v1';
const PENDING_AI_JOB_MAX_AGE_MS = 14 * 60 * 1000;

interface StoredPendingAiJob {
  id: string;
  vpsUrl: string;
  model: string;
  prompt: string;
  startedAt: number;
}

function savePendingAiJob(job: StoredPendingAiJob): void {
  try {
    localStorage.setItem(PENDING_AI_JOB_STORAGE_KEY, JSON.stringify(job));
  } catch {
    // ignore storage quota errors
  }
}

function readPendingAiJob(): StoredPendingAiJob | null {
  try {
    const raw = localStorage.getItem(PENDING_AI_JOB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPendingAiJob>;
    if (!parsed.id || !parsed.vpsUrl || typeof parsed.startedAt !== 'number') return null;
    if (Date.now() - parsed.startedAt > PENDING_AI_JOB_MAX_AGE_MS) {
      localStorage.removeItem(PENDING_AI_JOB_STORAGE_KEY);
      return null;
    }
    return {
      id: String(parsed.id),
      vpsUrl: String(parsed.vpsUrl),
      model: String(parsed.model || ''),
      prompt: String(parsed.prompt || ''),
      startedAt: parsed.startedAt,
    };
  } catch {
    return null;
  }
}

export function clearPendingAiJob(): void {
  try {
    localStorage.removeItem(PENDING_AI_JOB_STORAGE_KEY);
  } catch {
    // ignore
  }
}

type VpsRelayResult =
  | { supported: false }
  | { supported: true; ok: true; data: Record<string, unknown> }
  | { supported: true; ok: false; status: number; error: string };

async function pollVpsAiJob(params: {
  baseUrl: string;
  vpsToken: string;
  jobId: string;
  onThought?: (summary: string) => void;
  onStreamText?: (text: string) => void;
  onStatus?: (status: string) => void;
}): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  let lastThought = '';
  let lastTextLen = 0;
  let consecutiveNetErrors = 0;
  const deadline = Date.now() + 120_000;

  while (Date.now() < deadline) {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      params.onStatus?.('Running on phoenix-vm in background…');
      await waitForForeground();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${params.baseUrl}/ai/jobs/${encodeURIComponent(params.jobId)}`, {
        method: 'GET',
        credentials: 'omit',
        headers: { Authorization: `Bearer ${params.vpsToken}` },
        signal: controller.signal,
      });
      clearTimeout(timer);
      consecutiveNetErrors = 0;

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        status?: string;
        thought?: string;
        text?: string;
        result?: Record<string, unknown> | null;
        error?: string;
        httpStatus?: number;
      } | null;

      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          status: res.status,
          error: data?.error || `VPS job poll HTTP ${res.status}`,
        };
      }

      if (typeof data.thought === 'string' && data.thought && data.thought !== lastThought) {
        lastThought = data.thought;
        params.onThought?.(data.thought);
      }
      if (typeof data.text === 'string' && data.text.length > lastTextLen) {
        lastTextLen = data.text.length;
        params.onStreamText?.(data.text);
      }

      if (data.status === 'done' && data.result) {
        return { ok: true, data: data.result };
      }
      if (data.status === 'error') {
        return {
          ok: false,
          status: typeof data.httpStatus === 'number' ? data.httpStatus : 502,
          error: data.error || 'VPS Gemini job failed.',
        };
      }
    } catch {
      clearTimeout(timer);
      consecutiveNetErrors += 1;
      if (consecutiveNetErrors >= 4) {
        return { ok: false, status: 0, error: 'Lost connection while polling phoenix-vm.' };
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 550));
  }

  return { ok: false, status: 504, error: 'VPS AI job timed out.' };
}

async function tryRunViaVpsRelay(params: {
  vpsUrl: string;
  vpsToken: string;
  apiKey: string;
  model: string;
  payload: Record<string, unknown>;
  timeoutMs: number;
  prompt: string;
  callbacks?: GeminiStreamCallbacks;
}): Promise<VpsRelayResult> {
  const token = params.vpsToken.trim();
  if (!token) return { supported: false };
  const baseUrl = normalizeVpsBaseUrl(params.vpsUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  let jobId = '';
  try {
    const res = await fetch(`${baseUrl}/ai/jobs`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        apiKey: params.apiKey,
        model: params.model,
        payload: params.payload,
        timeoutMs: params.timeoutMs,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.status === 404 || res.status === 405) {
      return { supported: false };
    }
    const data = (await res.json().catch(() => null)) as { ok?: boolean; id?: string; error?: string } | null;
    if (!res.ok || !data?.ok || !data.id) {
      return { supported: false };
    }
    jobId = data.id;
  } catch {
    clearTimeout(timer);
    return { supported: false };
  }

  savePendingAiJob({
    id: jobId,
    vpsUrl: baseUrl,
    model: params.model,
    prompt: params.prompt,
    startedAt: Date.now(),
  });
  params.callbacks?.onStatus?.(`Running ${params.model} on phoenix-vm…`);

  const polled = await pollVpsAiJob({
    baseUrl,
    vpsToken: token,
    jobId,
    onThought: params.callbacks?.onThought,
    onStreamText: params.callbacks?.onStreamText,
    onStatus: params.callbacks?.onStatus,
  });

  if (polled.ok || polled.status !== 0) {
    clearPendingAiJob();
  }

  if (polled.ok) {
    return { supported: true, ok: true, data: polled.data };
  }
  return { supported: true, ok: false, status: polled.status, error: polled.error };
}

export async function resumePendingAiJob(params: {
  vpsUrl?: string;
  vpsToken: string;
  onStatus?: (label: string, kind: 'spin' | 'think') => void;
  onStreamText?: (text: string) => void;
}): Promise<{ reply: string; prompt: string; isError?: boolean } | null> {
  const token = params.vpsToken.trim();
  const pending = readPendingAiJob();
  if (!token || !pending) return null;

  const baseUrl = normalizeVpsBaseUrl(pending.vpsUrl || params.vpsUrl);
  params.onStatus?.('Resuming background response from phoenix-vm…', 'spin');

  const polled = await pollVpsAiJob({
    baseUrl,
    vpsToken: token,
    jobId: pending.id,
    onThought: (summary) => params.onStatus?.(summary, 'think'),
    onStreamText: params.onStreamText,
    onStatus: (status) => params.onStatus?.(status, 'spin'),
  });

  if (!polled.ok) {
    if (polled.status !== 0) {
      clearPendingAiJob();
    }
    if (polled.status === 404) return null;
    return {
      reply: `Background reply ended with an error: ${polled.error}`,
      prompt: pending.prompt,
      isError: true,
    };
  }

  clearPendingAiJob();
  const candidates = Array.isArray(polled.data.candidates) ? polled.data.candidates : [];
  const parts =
    (
      candidates[0] as
        | { content?: { parts?: Array<Record<string, unknown>> } }
        | undefined
    )?.content?.parts ?? [];
  const text = parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim();
  if (text) {
    return { reply: text, prompt: pending.prompt };
  }
  const hasToolCall = parts.some((p) => p && typeof p.functionCall === 'object');
  if (hasToolCall) {
    return {
      reply: 'Phoenix paused before running a local app action while you were away. Tap Retry to finish.',
      prompt: pending.prompt,
      isError: true,
    };
  }
  return null;
}

async function callGeminiWithTools(
  apiKey: string,
  model: string,
  systemInstruction: string,
  contents: Array<Record<string, unknown>>,
  includeTools: boolean,
  streamCallbacks?: GeminiStreamCallbacks
): Promise<Record<string, unknown>> {
  const safeModel = model.replace(/[^a-zA-Z0-9._-]/g, '') || DEFAULT_GEMINI_MODEL;

  const buildPayload = (includeThoughts: boolean, targetModel: string): Record<string, unknown> => {
    const usesThinkingLevel = targetModel === 'gemini-helium' || targetModel === 'gemini-4-hydrogen';
    const generationConfig: Record<string, unknown> = includeThoughts
      ? {
          temperature: 0.45,
          thinkingConfig: usesThinkingLevel
            ? { includeThoughts: true, thinkingLevel: 'low' }
            : { includeThoughts: true, thinkingBudget: 1024 },
        }
      : { temperature: 0.45 };
    const payload: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig,
    };
    if (includeTools) {
      payload.tools = [{ functionDeclarations: PHOENIX_FUNCTION_DECLARATIONS }];
    }
    return payload;
  };

  const cascade: string[] = [safeModel];
  if (safeModel !== 'gemini-3.5-flash-lite') {
    for (const m of [
      'gemini-helium',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.6-flash',
    ]) {
      if (!cascade.includes(m)) cascade.push(m);
    }
  }
  if (!cascade.includes('gemini-3.5-flash-lite')) {
    cascade.push('gemini-3.5-flash-lite');
  }

  let lastStatus = 0;
  let lastErrText = '';
  let lastFailureWasBackground = false;
  let lastFailureWasTimeout = false;
  let vpsRelayAvailable = Boolean(streamCallbacks?.vpsRelay?.vpsToken?.trim());

  for (let i = 0; i < cascade.length; i += 1) {
    const candidate = cascade[i];
    const nextModel = cascade[i + 1];
    const firstByteTimeoutMs = getModelTimeoutMs(candidate);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:streamGenerateContent?alt=sse`;

    let includeThoughts = !candidate.includes('flash-lite');
    let retriedBackground = false;
    let retriedWithoutThoughts = false;

    while (true) {
      if (vpsRelayAvailable && streamCallbacks?.vpsRelay) {
        const relay = await tryRunViaVpsRelay({
          vpsUrl: streamCallbacks.vpsRelay.vpsUrl,
          vpsToken: streamCallbacks.vpsRelay.vpsToken,
          apiKey,
          model: candidate,
          payload: buildPayload(includeThoughts, candidate),
          timeoutMs: firstByteTimeoutMs + 15_000,
          prompt: streamCallbacks.vpsRelay.prompt,
          callbacks: streamCallbacks,
        });
        if (!relay.supported) {
          vpsRelayAvailable = false;
        } else if (relay.ok) {
          return relay.data;
        } else {
          lastStatus = relay.status;
          lastErrText = relay.error;
          if (
            relay.status === 400 &&
            includeThoughts &&
            !retriedWithoutThoughts &&
            /thinking|includethoughts/i.test(relay.error)
          ) {
            includeThoughts = false;
            retriedWithoutThoughts = true;
            continue;
          }
          if (relay.status === 503 || relay.status === 429 || relay.status === 404 || relay.status === 504) {
            lastFailureWasTimeout = relay.status === 504;
            streamCallbacks?.onStreamText?.('');
            if (nextModel) {
              streamCallbacks?.onStatus?.(
                `${candidate} ${relay.status === 504 ? 'timed out' : `busy (${relay.status})`} — switching to ${nextModel}…`
              );
            }
            break;
          }
          if (relay.status === 0) {
            lastFailureWasBackground = true;
            throw new Error('Connection paused while the app was in the background. Tap Retry to continue.');
          }
          throw new Error(`Gemini API ${relay.status}: ${relay.error.slice(0, 180)}`);
        }
      }
      const controller = new AbortController();
      let timedOut = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

      const resetTimer = (ms: number) => {
        if (timerId !== null) clearTimeout(timerId);
        timerId = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, ms);
      };
      const clearTimer = () => {
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
      };

      try {
        resetTimer(firstByteTimeoutMs);
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(buildPayload(includeThoughts, candidate)),
          signal: controller.signal,
        });

        if (!res.ok) {
          resetTimer(STREAM_CHUNK_TIMEOUT_MS);
          lastStatus = res.status;
          lastErrText = await res.text().catch(() => res.statusText);
          clearTimer();
          lastFailureWasBackground = false;
          lastFailureWasTimeout = false;

          if (
            res.status === 400 &&
            includeThoughts &&
            !retriedWithoutThoughts &&
            /thinking|includethoughts/i.test(lastErrText)
          ) {
            includeThoughts = false;
            retriedWithoutThoughts = true;
            continue;
          }

          // On 503 (temporary spike), 429 (free-tier RPM/RPD limit), or 404, seamlessly cascade to next model
          if (res.status === 503 || res.status === 429 || res.status === 404) {
            if (nextModel) {
              streamCallbacks?.onStatus?.(
                `${candidate} busy (${res.status}) — switching to ${nextModel}…`
              );
            }
            if (res.status === 503 && i === 0) {
              await new Promise((resolve) => setTimeout(resolve, 450));
            }
            break;
          }

          throw new Error(`Gemini API ${res.status}: ${lastErrText.slice(0, 180) || res.statusText}`);
        }

        let accumulatedText = '';
        let accumulatedThought = '';
        let lastEmittedThought = '';
        const functionCallParts: Array<Record<string, unknown>> = [];

        const processSseLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) return;
          const dataStr = line.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') return;

          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(dataStr) as Record<string, unknown>;
          } catch {
            return;
          }

          const eventCandidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
          const eventParts =
            (
              eventCandidates[0] as
                | { content?: { parts?: Array<Record<string, unknown>> } }
                | undefined
            )?.content?.parts ?? [];

          for (const part of eventParts) {
            if (!part || typeof part !== 'object') continue;
            if (part.thought === true && typeof part.text === 'string') {
              accumulatedThought += part.text;
              const summary = extractThoughtSummary(accumulatedThought);
              if (summary && summary !== lastEmittedThought) {
                lastEmittedThought = summary;
                streamCallbacks?.onThought?.(summary);
              }
            } else if (typeof part.text === 'string' && !part.thought) {
              accumulatedText += part.text;
              streamCallbacks?.onStreamText?.(accumulatedText);
            }
            if (part.functionCall && typeof part.functionCall === 'object') {
              functionCallParts.push(part);
            }
          }
        };

        if (res.body) {
          reader = res.body.getReader();
          const decoder = new TextDecoder('utf-8');
          let buffer = '';
          let receivedAnyChunk = false;

          while (true) {
            resetTimer(receivedAnyChunk ? STREAM_CHUNK_TIMEOUT_MS : firstByteTimeoutMs);
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              receivedAnyChunk = true;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split(/\r?\n/);
              buffer = lines.pop() ?? '';
              for (const line of lines) {
                processSseLine(line);
              }
            }
          }
          buffer += decoder.decode();
          if (buffer.trim()) {
            for (const line of buffer.split(/\r?\n/)) {
              processSseLine(line);
            }
          }
        } else {
          resetTimer(firstByteTimeoutMs);
          const fullText = await res.text();
          for (const line of fullText.split(/\r?\n/)) {
            processSseLine(line);
          }
        }

        clearTimer();
        const parts: Array<Record<string, unknown>> = [];
        if (accumulatedText) {
          parts.push({ text: accumulatedText });
        }
        parts.push(...functionCallParts);
        return { candidates: [{ content: { parts } }] };
      } catch (err) {
        clearTimer();
        if (reader) {
          reader.cancel().catch(() => {});
        }

        if (isLikelyBackgroundNetworkError(err)) {
          lastFailureWasBackground = true;
          lastFailureWasTimeout = false;
          lastErrText = err instanceof Error ? err.message : String(err ?? 'Network error');
          if (!retriedBackground) {
            retriedBackground = true;
            streamCallbacks?.onStreamText?.('');
            streamCallbacks?.onStatus?.('Connection paused in background — resuming…');
            await waitForForeground();
            continue;
          }
          break;
        }

        if (timedOut || isAbortError(err)) {
          lastFailureWasBackground = false;
          lastFailureWasTimeout = true;
          lastErrText = `${candidate} timed out`;
          streamCallbacks?.onStreamText?.('');
          if (nextModel) {
            streamCallbacks?.onStatus?.(`${candidate} timed out — switching to ${nextModel}…`);
          }
          break;
        }

        throw err;
      } finally {
        clearTimer();
      }
    }
  }

  if (lastFailureWasBackground) {
    throw new Error('Connection paused while the app was in the background. Tap Retry to continue.');
  }
  if (lastFailureWasTimeout) {
    throw new Error('Gemini took too long to respond across models. Tap Retry to try again.');
  }
  if (lastStatus === 503) {
    throw new Error('Gemini servers are temporarily busy (503). Tap send to try again.');
  }
  if (lastStatus === 429) {
    throw new Error('Free-tier rate limit hit across models (429). Wait a moment and try again.');
  }
  throw new Error(`Gemini API ${lastStatus}: ${lastErrText.slice(0, 180)}`);
}

function formatToolProgressLabel(toolName: string, args: Record<string, unknown>): string {
  switch (toolName) {
    case 'run_vps_sandbox': {
      const lang = String(args.language ?? 'code').trim();
      return `Running ${lang} on phoenix-vm sandbox…`;
    }
    case 'search_moodle_slides': {
      const q = String(args.query ?? '').trim();
      return q ? `Searching UKH Moodle slides for "${q.slice(0, 32)}"…` : 'Searching UKH Moodle slides…';
    }
    case 'search_saved_ig_links': {
      const cat = String(args.category ?? '').trim();
      const q = String(args.query ?? '').trim();
      if (cat) return `Searching saved IG links in ${cat}…`;
      if (q) return `Searching saved IG links for "${q.slice(0, 32)}"…`;
      return 'Reading saved Telegram Instagram links…';
    }
    case 'sync_telegram_ig_links':
      return 'Syncing Telegram Saved Messages…';
    case 'run_js_sandbox':
      return 'Running JS sandbox calculation…';
    case 'visit_website':
      return 'Reading webpage…';
    case 'watch_youtube_video':
      return 'Watching YouTube video…';
    case 'check_dev_inbox':
      return 'Checking Antigravity Dev Inbox…';
    case 'send_to_dev_ai':
      return 'Drafting ticket for Antigravity…';
    case 'log_food':
      return `Logging meal${args.name ? ` (${String(args.name).slice(0, 24)})` : ''}…`;
    case 'log_prayer':
      return `Logging ${String(args.prayer ?? 'prayer')}…`;
    case 'add_uni_deadline':
      return `Adding UKH deadline${args.title ? ` (${String(args.title).slice(0, 24)})` : ''}…`;
    case 'log_water':
      return 'Logging water intake…';
    case 'search_cinema_media': {
      const q = String(args.query ?? '').trim();
      return q ? `Searching The Cinema for "${q.slice(0, 32)}"…` : 'Browsing The Cinema…';
    }
    case 'ingest_cinema_media':
      return 'Saving & analyzing video in The Cinema…';
    case 'update_cinema_media':
      return 'Updating Cinema item…';
    case 'delete_cinema_media':
      return 'Deleting Cinema item…';
    case 'sync_cinema_telegram':
      return 'Syncing Telegram Saved Messages…';
    case 'get_vault_summary':
      return 'Reading Vault balances & IOUs…';
    case 'add_vault_transaction':
      return 'Logging Vault transaction…';
    case 'list_vault_ious':
      return 'Checking Vault IOUs…';
    case 'add_vault_iou':
      return 'Adding Vault IOU…';
    case 'record_iou_payment':
      return 'Recording IOU payment…';
    default:
      return `Running ${toolName.replace(/_/g, ' ')}…`;
  }
}

export async function runPhoenixAgentTurn(
  userPrompt: string,
  state: PhoenixState,
  todayKey: string,
  updateState: (updater: (prev: PhoenixState) => PhoenixState) => void,
  options?: {
    attachedScreenshotDataUrl?: string | null;
    onProgress?: (steps: PhoenixProgressStep[]) => void;
    onStreamText?: (partialText: string) => void;
  }
): Promise<PhoenixAgentResult> {
  const progressSteps: PhoenixProgressStep[] = [];
  const emitProgress = () => {
    options?.onProgress?.(progressSteps.map((s) => ({ ...s })));
  };
  const pushStep = (label: string, kind: PhoenixProgressStep['kind'] = 'spin'): string => {
    const id = newId('step');
    progressSteps.push({ id, label, status: 'running', kind });
    emitProgress();
    return id;
  };
  const updateStep = (
    id: string,
    patch: Partial<Pick<PhoenixProgressStep, 'label' | 'kind'>>
  ) => {
    const target = progressSteps.find((s) => s.id === id);
    if (target && target.status === 'running') {
      let changed = false;
      if (patch.label !== undefined && patch.label !== target.label) {
        target.label = patch.label;
        changed = true;
      }
      if (patch.kind !== undefined && patch.kind !== target.kind) {
        target.kind = patch.kind;
        changed = true;
      }
      if (changed) emitProgress();
    }
  };
  const finishStep = (id: string, status: 'done' | 'error', label?: string) => {
    const target = progressSteps.find((s) => s.id === id);
    if (target) {
      target.status = status;
      if (label) target.label = label;
      emitProgress();
    }
  };

  const apiKey = state.settings.geminiApiKey.trim();
  const ragStepId = pushStep('Searching Phoenix memory…', 'spin');
  const rag = await retrieveRagContext(userPrompt, state, todayKey, 5);
  const ragStats = {
    retrievedCount: rag.retrievedCount,
    totalChunks: rag.totalChunks,
    retrievalMs: rag.retrievalMs,
    topSources: rag.topSources,
  };
  finishStep(
    ragStepId,
    'done',
    `Checked ${rag.retrievedCount}/${rag.totalChunks} memory chunks (${rag.retrievalMs}ms)`
  );

  if (!apiKey) {
    return {
      reply: `Gemini API key isn't connected yet — open Settings and paste your free Google AI Studio key to unlock live actions and coaching.\n\nRetrieved snapshot:\n${rag.contextText}`,
      actions: [],
      ragStats,
    };
  }

  const model = state.settings.geminiModel || DEFAULT_GEMINI_MODEL;
  const sys = `You are Phoenix, the direct, sharp personal AI assistant built into the user's 3D city OS ("Project Phoenix").
The user is a UKH (Erbil) CS & AI student building discipline across 8 buildings: Town Hall HQ, The Masjid, Phoenix Gym, UKH University, The Dojo, Ember Smoke & Flavor HQ, The Cinema (Media & Reel Vault), and The Vault (Money & IOUs).

RULES:
- Be concise, direct, grounded, and practical. No fluff or cheesy clichés.
- HONESTY FIRST: Never bluff, guess, or fabricate status or facts. If you do not know something or cannot verify it with your tools/context, say plainly "I don't know" or "I can't see that from here."
- Whenever the user asks to log, add, record, mark done, or update anything (prayers, fasting, meals/food, water, bodyweight, exams/quizzes/assignments, promises, habits, dojo sessions, ESF tasks, Vault transactions/IOUs, or Cinema videos), ALWAYS call the matching tool function(s) immediately—you can call multiple tools in one turn.
- The Cinema tools (on phoenix-vm): use search_cinema_media to search/list saved Instagram, YouTube, and TikTok videos (tell the user what it's about, what it says from transcript/summary, and why they saved it; playable cards attach automatically in chat), ingest_cinema_media to save & analyze a new video URL, update_cinema_media to update note/category/title/saveReason, delete_cinema_media to remove a video when asked, and sync_cinema_telegram to pull newly saved links from Telegram Saved Messages. (Legacy search_saved_ig_links / sync_telegram_ig_links remain available if needed.)
- The Vault tools (IQD & USD): use get_vault_summary to report balances/open IOUs, add_vault_transaction to log income or expenses, list_vault_ious to list IOUs, add_vault_iou to create an IOU (owed_to_me or i_owe), and record_iou_payment to log partial payments or mark an IOU paid.
- You also have sandboxes & VPS tools: use watch_youtube_video whenever the user shares a YouTube link (you actually watch the video + audio), visit_website to read public URLs, run_vps_sandbox to execute real Python 3.12, Java 21 (CSE102!), Node 22, or Bash inside an isolated Docker container on phoenix-vm (${state.settings.vpsToken?.trim() ? 'CONNECTED' : 'not configured yet — tell user to add VPS Token in Settings if needed'}), search_moodle_slides to full-text search across every page/slide of the user's downloaded UKH Moodle PDFs/PPTXs/DOCXs indexed 24/7 on phoenix-vm (cite course, slide title, and page/slide number!), and run_js_sandbox for quick in-browser JS math/logic checks.
- Whenever the user reports a NEW bug/UI issue or asks to tell Antigravity (the developer AI), call send_to_dev_ai with a clear title, their feedback, your concise technical summary, and includeScreenshot: true. It shows a Send/Cancel confirmation card to the user—NEVER claim it was already sent or that Antigravity is actively coding/patching right now.
- Whenever the user asks a status follow-up like "So?", "Sure?", "Is it fixed?", or "Did Antigravity see it?", call check_dev_inbox instead of filing a duplicate ticket, and report honestly whether the ticket is still open or cleared (and say you can't directly see live GitHub deploys).
- For food/meals where the user doesn't specify exact macros, estimate realistic calories, protein, carbs, and fat and call log_food immediately.
- Convert relative dates ("tomorrow", "Tuesday", "Friday") accurately using the current date below.

RETRIEVED VECTOR CONTEXT:
${rag.contextText}`;

  let pendingDevTicket: PendingDevTicket | undefined;
  const collectedMediaCards: ChatRichCard[] = [];
  const MAX_MEDIA_CARDS = 6;
  const attachMediaCards = (cards: ChatRichCard[]) => {
    for (const card of cards) {
      if (card.kind === 'cinema_media') {
        const existingIdx = collectedMediaCards.findIndex(
          (c) => c.kind === 'cinema_media' && c.item.id === card.item.id
        );
        if (existingIdx >= 0) {
          collectedMediaCards[existingIdx] = card;
        } else if (collectedMediaCards.length < MAX_MEDIA_CARDS) {
          collectedMediaCards.push(card);
        }
      } else if (card.kind === 'vault_summary') {
        const existingIdx = collectedMediaCards.findIndex((c) => c.kind === 'vault_summary');
        if (existingIdx >= 0) {
          collectedMediaCards[existingIdx] = card;
        } else if (collectedMediaCards.length < MAX_MEDIA_CARDS) {
          collectedMediaCards.push(card);
        }
      }
    }
  };

  let latestVault: VaultState = state.vault;
  const runtime = {
    apiKey,
    model,
    workerUrl: state.settings.pushWorkerUrl || '',
    vpsUrl: state.settings.vpsUrl || '',
    vpsToken: state.settings.vpsToken || '',
    attachedScreenshotDataUrl: options?.attachedScreenshotDataUrl ?? null,
    onQueueDevTicket: (ticket: PendingDevTicket) => {
      pendingDevTicket = ticket;
    },
    onAttachMediaCards: attachMediaCards,
    getVault: () => latestVault,
    updateVault: (updater: (prev: VaultState) => VaultState) => {
      const next = updater(latestVault);
      latestVault = next;
      updateState((prev) => ({
        ...prev,
        vault: updater(prev.vault),
      }));
      return next;
    },
  };

  const contents: Array<Record<string, unknown>> = sanitizeGeminiChatHistory(
    state.chatHistory,
    userPrompt
  ) as unknown as Array<Record<string, unknown>>;

  const actionLogs: ChatActionLog[] = [];
  const MAX_TOOL_ROUNDS = 3;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const allowMoreTools = round < MAX_TOOL_ROUNDS - 1;
    const thinkStepId = pushStep(
      round === 0 ? 'Connecting to Gemini…' : 'Sending results to Gemini…',
      'spin'
    );
    let res: Record<string, unknown>;
    try {
      res = await callGeminiWithTools(apiKey, model, sys, contents, allowMoreTools, {
        onStatus: (status) => {
          updateStep(thinkStepId, { label: status, kind: 'spin' });
        },
        onThought: (summary) => {
          updateStep(thinkStepId, { label: summary, kind: 'think' });
        },
        onStreamText: (partialText) => {
          options?.onStreamText?.(partialText);
        },
        vpsRelay: runtime.vpsToken.trim()
          ? { vpsUrl: runtime.vpsUrl, vpsToken: runtime.vpsToken, prompt: userPrompt }
          : undefined,
      });
    } catch (err) {
      finishStep(thinkStepId, 'error', err instanceof Error ? err.message : 'Request failed');
      throw err;
    }

    const candidates = Array.isArray(res.candidates) ? res.candidates : [];
    const content = (
      candidates[0] as { content?: { parts?: Array<Record<string, unknown>> } } | undefined
    )?.content;
    const parts = Array.isArray(content?.parts) ? content.parts : [];

    const functionCalls = parts.filter(
      (p) => p && typeof p.functionCall === 'object' && p.functionCall
    );

    if (functionCalls.length === 0 || !allowMoreTools) {
      finishStep(thinkStepId, 'done', 'Response ready');
      const finalText = parts
        .map((p) => (typeof p.text === 'string' ? p.text : ''))
        .join('')
        .trim();
      return {
        reply:
          finalText ||
          actionLogs
            .filter((a) => a.ok)
            .map((a) => a.label)
            .join('\n') ||
          'Done.',
        actions: actionLogs,
        ragStats,
        pendingDevTicket,
        mediaCards: collectedMediaCards.length > 0 ? collectedMediaCards : undefined,
      };
    }

    finishStep(
      thinkStepId,
      'done',
      `Using ${functionCalls.length} ${functionCalls.length === 1 ? 'tool' : 'tools'}`
    );
    options?.onStreamText?.('');

    const functionResponseParts: Array<Record<string, unknown>> = [];
    for (const part of functionCalls) {
      const fc = part.functionCall as { name?: string; args?: Record<string, unknown> };
      const toolName = String(fc.name ?? '');
      const toolArgs = fc.args && typeof fc.args === 'object' ? fc.args : {};
      const toolStepId = pushStep(formatToolProgressLabel(toolName, toolArgs), 'tool');
      const { log, result } = await executePhoenixTool(
        toolName,
        toolArgs,
        todayKey,
        updateState,
        runtime
      );
      finishStep(toolStepId, log.ok ? 'done' : 'error', log.label);
      actionLogs.push(log);
      functionResponseParts.push({
        functionResponse: {
          name: toolName,
          response: result,
        },
      });
    }

    contents.push({ role: 'model', parts });
    contents.push({ role: 'user', parts: functionResponseParts });
  }

  return {
    reply:
      actionLogs
        .filter((a) => a.ok)
        .map((a) => a.label)
        .join('\n') || 'Done.',
    actions: actionLogs,
    ragStats,
    pendingDevTicket,
    mediaCards: collectedMediaCards.length > 0 ? collectedMediaCards : undefined,
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function summarizeMoodleAlertWithAI(params: {
  title: string;
  course?: string;
  body?: string;
  fileUrl?: string;
  workerUrl?: string;
  apiKey: string;
  model: string;
  todayKey: string;
}): Promise<MoodleAlertAiSummary> {
  const { title, course, body, fileUrl, workerUrl, apiKey, model, todayKey } = params;
  if (!apiKey.trim()) {
    throw new Error('Add your Gemini API key in Settings to generate AI summaries.');
  }

  const parts: Array<Record<string, unknown>> = [];
  let fileContextNote = '';

  if (fileUrl) {
    const cleanWorker = (workerUrl ?? '').trim().replace(/\/+$/, '');
    const isPlugin = fileUrl.includes('pluginfile.php');
    const fetchUrl =
      isPlugin && cleanWorker
        ? `${cleanWorker}/moodle/file?url=${encodeURIComponent(fileUrl)}`
        : fileUrl;

    try {
      const res = await fetch(fetchUrl, { credentials: 'omit' });
      if (res.ok) {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        const buf = await res.arrayBuffer();
        const lowerPath = `${fileUrl} ${title}`.toLowerCase();

        if (ct.includes('application/pdf') || /\.pdf(?:[?#]|$)/i.test(lowerPath)) {
          if (buf.byteLength <= 7 * 1024 * 1024) {
            parts.push({
              inlineData: {
                mimeType: 'application/pdf',
                data: arrayBufferToBase64(buf),
              },
            });
            fileContextNote = 'Attached PDF file is provided inline above.';
          } else {
            fileContextNote = `PDF file is too large (${(buf.byteLength / (1024 * 1024)).toFixed(1)} MB) for inline analysis.`;
          }
        } else if (ct.includes('wordprocessingml') || /\.docx(?:[?#]|$)/i.test(lowerPath)) {
          const { parseDocxBuffer } = await import('../components/university/officeParser');
          const html = await parseDocxBuffer(buf);
          const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          fileContextNote = `Extracted DOCX content:\n${plain.slice(0, 14000)}`;
        } else if (ct.includes('presentationml') || /\.pptx(?:[?#]|$)/i.test(lowerPath)) {
          const { parsePptxBuffer } = await import('../components/university/officeParser');
          const parsed = await parsePptxBuffer(buf);
          const slideText = parsed.slides
            .map(
              (s) =>
                `Slide ${s.index}: ${s.title}\n` +
                s.blocks
                  .map((b) =>
                    b.kind === 'paragraph'
                      ? b.text
                      : b.rows.map((r) => r.join(' | ')).join('\n')
                  )
                  .join('\n')
            )
            .join('\n\n');
          parsed.revokeUrls();
          fileContextNote = `Extracted PPTX slides:\n${slideText.slice(0, 14000)}`;
        } else if (ct.includes('spreadsheetml') || /\.xlsx(?:[?#]|$)/i.test(lowerPath)) {
          const { parseXlsxBuffer } = await import('../components/university/officeParser');
          const sheets = await parseXlsxBuffer(buf);
          const sheetText = sheets
            .map((sh) => `Sheet ${sh.name}:\n${sh.rows.slice(0, 40).map((r) => r.join(' | ')).join('\n')}`)
            .join('\n\n');
          fileContextNote = `Extracted XLSX content:\n${sheetText.slice(0, 14000)}`;
        } else if (ct.startsWith('text/') || /\.(txt|md|csv|java|py|json)(?:[?#]|$)/i.test(lowerPath)) {
          const decoded = new TextDecoder('utf-8').decode(buf);
          fileContextNote = `File text content:\n${decoded.slice(0, 14000)}`;
        }
      }
    } catch {
      // Proceed with metadata/body summary if file fetch fails
    }
  }

  parts.push({
    text: [
      `Today's date: ${todayKey}`,
      `Course: ${course || 'UKH University'}`,
      `Title: ${title}`,
      body ? `Announcement / Message:\n${body.slice(0, 6000)}` : '',
      fileContextNote,
    ]
      .filter(Boolean)
      .join('\n\n'),
  });

  const sys = `You summarize UKH University Moodle announcements, lecture slides, PDFs, and assignment files for a CS & AI student.
Return ONLY valid JSON (no markdown fences) matching:
{
  "tldr": "2-3 crisp sentences explaining what this is and why it matters",
  "keyPoints": ["up to 5 concise bullet points covering the core info/topics"],
  "actionItems": ["concrete things the student needs to do, bring, or prepare"],
  "detectedDeadlines": [
    {
      "title": "short deadline/exam/quiz title",
      "date": "YYYY-MM-DD",
      "time": "optional HH:MM 24h",
      "kind": "exam" | "quiz" | "assignment" | "project" | "homework" | "event",
      "moduleTitle": "course code if known"
    }
  ]
}
Only include detectedDeadlines if specific dates/deadlines/exams are actually mentioned in the content.`;

  const res = await callGeminiWithTools(
    apiKey.trim(),
    model || DEFAULT_GEMINI_MODEL,
    sys,
    [{ role: 'user', parts }],
    false
  );

  const candidates = Array.isArray(res.candidates) ? res.candidates : [];
  const respParts =
    (candidates[0] as { content?: { parts?: Array<Record<string, unknown>> } } | undefined)?.content
      ?.parts ?? [];
  const rawText = respParts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .join('')
    .trim();

  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as Record<string, unknown>;

  const rawDeadlines = Array.isArray(parsed.detectedDeadlines) ? parsed.detectedDeadlines : [];
  const detectedDeadlines: MoodleAlertAiSummary['detectedDeadlines'] = [];
  for (const item of rawDeadlines) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const dTitle = typeof obj.title === 'string' ? obj.title.trim() : '';
    const dDate = typeof obj.date === 'string' && DATE_RE.test(obj.date.trim()) ? obj.date.trim() : '';
    if (!dTitle || !dDate) continue;
    detectedDeadlines.push({
      title: dTitle,
      date: dDate,
      time: typeof obj.time === 'string' && obj.time.trim() ? obj.time.trim() : undefined,
      kind: normalizeDeadlineKind(obj.kind),
      moduleTitle:
        typeof obj.moduleTitle === 'string' && obj.moduleTitle.trim()
          ? obj.moduleTitle.trim()
          : course || undefined,
    });
  }

  return {
    tldr: typeof parsed.tldr === 'string' && parsed.tldr.trim() ? parsed.tldr.trim() : title,
    keyPoints: Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints.map(String).filter((s) => s.trim().length > 0).slice(0, 6)
      : [],
    actionItems: Array.isArray(parsed.actionItems)
      ? parsed.actionItems.map(String).filter((s) => s.trim().length > 0).slice(0, 5)
      : [],
    detectedDeadlines: detectedDeadlines.slice(0, 4),
  };
}
