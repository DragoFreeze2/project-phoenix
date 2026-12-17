import { DEFAULT_GEMINI_MODEL, sanitizeGeminiChatHistory } from './gemini';
import { checkDevInboxOnWorker } from './devBridge';
import { retrieveRagContext, type RagRetrievalResult } from './phoenixRag';
import {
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
  FastingType,
  FoodEntry,
  PhoenixState,
  PrayerName,
  RestaurantTask,
  UniDeadlineKind,
} from '../types/phoenix';
import { newId } from '../utils/safety';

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
  'neural',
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
          description: 'Optional building category: townhall, masjid, gym, restaurant, dojo, university, neural',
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
    name: 'check_dev_inbox',
    description:
      'Check the live Antigravity Dev Inbox (/dev/inbox) to see which feedback/bug tickets are still open vs already cleared/resolved. Use this whenever the user asks "is it fixed?", "so?", "did Antigravity see it?", or asks about ticket status—NEVER file a duplicate ticket with send_to_dev_ai on status follow-ups.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
];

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
}

const STREAM_CHUNK_TIMEOUT_MS = 12000;
const BACKGROUND_NETWORK_ERR_RE =
  /load failed|network connection was lost|failed to fetch|networkerror|internet connection appears to be offline/i;

function getModelTimeoutMs(modelName: string): number {
  if (modelName === 'gemini-4-hydrogen' || modelName === 'gemini-4-carbon') return 18000;
  if (modelName === 'gemini-3.8-flash' || modelName === 'gemini-3.6-flash') return 14000;
  return 10000;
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

async function callGeminiWithTools(
  apiKey: string,
  model: string,
  systemInstruction: string,
  contents: Array<Record<string, unknown>>,
  includeTools: boolean,
  streamCallbacks?: GeminiStreamCallbacks
): Promise<Record<string, unknown>> {
  const safeModel = model.replace(/[^a-zA-Z0-9._-]/g, '') || DEFAULT_GEMINI_MODEL;

  const buildPayload = (includeThoughts: boolean): Record<string, unknown> => {
    const generationConfig: Record<string, unknown> = includeThoughts
      ? { temperature: 0.45, thinkingConfig: { includeThoughts: true } }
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
  if (!cascade.includes('gemini-3.8-flash') && safeModel !== 'gemini-3.5-flash-lite') {
    cascade.push('gemini-3.8-flash');
  }
  if (!cascade.includes('gemini-3.6-flash') && safeModel !== 'gemini-3.5-flash-lite') {
    cascade.push('gemini-3.6-flash');
  }
  if (!cascade.includes('gemini-3.5-flash-lite')) {
    cascade.push('gemini-3.5-flash-lite');
  }

  let lastStatus = 0;
  let lastErrText = '';
  let lastFailureWasBackground = false;
  let lastFailureWasTimeout = false;

  for (let i = 0; i < cascade.length; i += 1) {
    const candidate = cascade[i];
    const nextModel = cascade[i + 1];
    const firstByteTimeoutMs = getModelTimeoutMs(candidate);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:streamGenerateContent?alt=sse`;

    let includeThoughts = true;
    let retriedBackground = false;
    let retriedWithoutThoughts = false;

    while (true) {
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
          body: JSON.stringify(buildPayload(includeThoughts)),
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
The user is a UKH (Erbil) CS & AI student building discipline across 7 buildings: Town Hall HQ, The Masjid, Phoenix Gym, UKH University, The Dojo, Ember Smoke & Flavor HQ, and Neural Lab.

RULES:
- Be concise, direct, grounded, and practical. No fluff or cheesy clichés.
- HONESTY FIRST: Never bluff, guess, or fabricate status or facts. If you do not know something or cannot verify it with your tools/context, say plainly "I don't know" or "I can't see that from here."
- Whenever the user asks to log, add, record, mark done, or update anything (prayers, fasting, meals/food, water, bodyweight, exams/quizzes/assignments, promises, habits, dojo sessions, ESF tasks), ALWAYS call the matching tool function(s) immediately—you can call multiple tools in one turn.
- You also have sandboxes & VPS tools: use watch_youtube_video whenever the user shares a YouTube link (you actually watch the video + audio), visit_website to read public URLs, run_vps_sandbox to execute real Python 3.12, Java 21 (CSE102!), Node 22, or Bash inside an isolated Docker container on phoenix-vm (${state.settings.vpsToken?.trim() ? 'CONNECTED' : 'not configured yet — tell user to add VPS Token in Settings if needed'}), search_moodle_slides to full-text search across every page/slide of the user's downloaded UKH Moodle PDFs/PPTXs/DOCXs indexed 24/7 on phoenix-vm (cite course, slide title, and page/slide number!), search_saved_ig_links / sync_telegram_ig_links to search or sync the user's sorted Instagram links from Telegram Saved Messages, and run_js_sandbox for quick in-browser JS math/logic checks.
- Whenever the user reports a NEW bug/UI issue or asks to tell Antigravity (the developer AI), call send_to_dev_ai with a clear title, their feedback, your concise technical summary, and includeScreenshot: true. It shows a Send/Cancel confirmation card to the user—NEVER claim it was already sent or that Antigravity is actively coding/patching right now.
- Whenever the user asks a status follow-up like "So?", "Sure?", "Is it fixed?", or "Did Antigravity see it?", call check_dev_inbox instead of filing a duplicate ticket, and report honestly whether the ticket is still open or cleared (and say you can't directly see live GitHub deploys).
- For food/meals where the user doesn't specify exact macros, estimate realistic calories, protein, carbs, and fat and call log_food immediately.
- Convert relative dates ("tomorrow", "Tuesday", "Friday") accurately using the current date below.

RETRIEVED VECTOR CONTEXT:
${rag.contextText}`;

  let pendingDevTicket: PendingDevTicket | undefined;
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
