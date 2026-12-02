import type { ChatMessage, PhoenixState, RestaurantTask } from '../types/phoenix';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export interface ClassifiedLinkResult {
  destination: 'gym' | 'restaurant' | 'townhall';
  title: string;
  summary: string;
  tags: string[];
  // Nutrition/Recipe-specific
  ingredients?: string[];
  estimatedCalories?: number;
  estimatedProtein?: number;
  // Restaurant-specific
  taskArea?: RestaurantTask['area'];
  usedAI: boolean;
  /** Optional reason when Gemini API failed/rejected and local smart match was used instead */
  errorReason?: string;
}

export type ClassificationResult = ClassifiedLinkResult;
export type ShareRouteResult = ClassifiedLinkResult;

const VALID_DESTINATIONS = new Set<ClassifiedLinkResult['destination']>(['gym', 'restaurant', 'townhall']);
const VALID_TASK_AREAS = new Set<RestaurantTask['area']>(['marketing', 'sales', 'voice', 'ops']);

const RECIPE_KEYWORDS = [
  'recipe',
  'recipes',
  'cook',
  'cooking',
  'kitchen',
  'chicken',
  'beef',
  'steak',
  'brisket',
  'lamb',
  'meat',
  'salmon',
  'tuna',
  'tilapia',
  'shrimp',
  'fish',
  'egg',
  'eggs',
  'turkey',
  'shawarma',
  'kabab',
  'kebab',
  'bbq',
  'smoke',
  'smoked',
  'grill',
  'grilled',
  'braise',
  'braised',
  'roast',
  'roasted',
  'protein',
  'pasta',
  'rice',
  'taco',
  'tacos',
  'meal',
  'meal prep',
  'calories',
  'macro',
  'macros',
  'nutrition',
  'ingredients',
  'bake',
  'baking',
  'sauce',
  'marinade',
  'seasoning',
  'rub',
  'food',
  'breakfast',
  'lunch',
  'dinner',
  'snack',
  'salad',
  'wrap',
  'burger',
  'smoothie',
  'oats',
  'oatmeal',
  'apple',
  'dairy',
  'thai',
  'soup',
  'sandwich',
  'air fryer',
];

const RESTAURANT_KEYWORDS = [
  'marketing',
  'sales',
  'outreach',
  'influencer',
  'restaurant',
  'smokehouse',
  'menu',
  'promo',
  'erbil',
  'pitch',
  'hook',
  'viral',
  'customer',
  'upsell',
  'catering',
  'voice training',
  'esf',
  'ember',
];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildWordBoundaryRegex(keyword: string): RegExp {
  // Match whole word/phrase bounded by non-alphanumeric characters so short tokens
  // never false-match inside unrelated words like 'thai', 'braised', 'apple', 'tilapia', 'dairy'.
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(keyword)}([^a-z0-9]|$)`, 'i');
}

const RECIPE_PATTERNS = RECIPE_KEYWORDS.map(buildWordBoundaryRegex);
const RESTAURANT_PATTERNS = RESTAURANT_KEYWORDS.map(buildWordBoundaryRegex);

const VOICE_RE = buildWordBoundaryRegex('voice');
const SALES_RE = buildWordBoundaryRegex('sales');
const PITCH_RE = buildWordBoundaryRegex('pitch');
const OPS_RE = buildWordBoundaryRegex('ops');
const MENU_RE = buildWordBoundaryRegex('menu');

function heuristicClassify(url: string, note: string): ClassifiedLinkResult {
  const combined = `${url} ${note}`.toLowerCase();
  const recipeScore = RECIPE_PATTERNS.reduce((acc, re) => acc + (re.test(combined) ? 1 : 0), 0);
  const restScore = RESTAURANT_PATTERNS.reduce((acc, re) => acc + (re.test(combined) ? 1 : 0), 0);

  const cleanNote = note.trim();
  const fallbackTitle = cleanNote
    ? cleanNote.slice(0, 68)
    : url
        .replace(/^https?:\/\/(www\.)?/, '')
        .split('?')[0]
        .slice(0, 56);

  if (recipeScore > 0 && recipeScore >= restScore) {
    return {
      destination: 'gym',
      title: fallbackTitle || 'Saved Video Recipe',
      summary: cleanNote || 'Imported from shared video link. Add ingredients and macros after watching.',
      tags: ['reel-recipe', 'high-protein'],
      ingredients: ['Add key ingredients from video'],
      usedAI: false,
    };
  }

  if (restScore > 0) {
    let taskArea: RestaurantTask['area'] = 'marketing';
    if (VOICE_RE.test(combined)) taskArea = 'voice';
    else if (SALES_RE.test(combined) || PITCH_RE.test(combined)) taskArea = 'sales';
    else if (OPS_RE.test(combined) || MENU_RE.test(combined)) taskArea = 'ops';

    return {
      destination: 'restaurant',
      title: fallbackTitle || 'ESF Growth Idea',
      summary: cleanNote || 'Saved to Ember Smoke & Flavor HQ.',
      tags: ['esf', taskArea],
      taskArea,
      usedAI: false,
    };
  }

  return {
    destination: 'townhall',
    title: fallbackTitle || 'Saved Action / Skill Note',
    summary: cleanNote || 'Queued as an action item in Town Hall HQ.',
    tags: ['townhall', 'skill'],
    usedAI: false,
  };
}

export function classifyLinkHeuristic(url: string, note: string): ClassifiedLinkResult {
  return heuristicClassify(url, note);
}

export interface GeminiContentTurn {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

/**
 * Sanitizes persisted Phoenix chat history for Gemini REST multi-turn payloads:
 * - Drops welcome message, empty turns, and persisted error/offline notices.
 * - Ensures conversation strictly begins with a 'user' turn.
 * - Merges consecutive same-role turns so roles strictly alternate ('user' <-> 'model')
 *   and ends cleanly with the new user prompt.
 */
export function sanitizeGeminiChatHistory(
  chatHistory: ChatMessage[],
  userPrompt: string
): GeminiContentTurn[] {
  const cleanPrompt = userPrompt.trim();
  const filtered = chatHistory
    .filter((m) => {
      if (m.id === 'msg-welcome') return false;
      const text = m.content.trim();
      if (!text) return false;
      if (m.role === 'assistant') {
        if (/^Error talking to Gemini:/i.test(text)) return false;
        if (/^Gemini API key isn't connected yet/i.test(text)) return false;
      }
      return true;
    })
    .slice(-12);

  const turns: GeminiContentTurn[] = [];
  for (const msg of filtered) {
    const role: 'user' | 'model' = msg.role === 'assistant' ? 'model' : 'user';
    const text = msg.content.trim();
    if (turns.length === 0 && role !== 'user') {
      // Drop leading model turns so payload strictly begins with 'user'
      continue;
    }
    const last = turns[turns.length - 1];
    if (last && last.role === role) {
      last.parts[0].text = `${last.parts[0].text}\n\n${text}`;
    } else {
      turns.push({ role, parts: [{ text }] });
    }
  }

  // Keep at most the last 8 turns while still starting on a 'user' turn
  let bounded = turns.slice(-8);
  while (bounded.length > 0 && bounded[0].role !== 'user') {
    bounded = bounded.slice(1);
  }

  if (cleanPrompt) {
    const last = bounded[bounded.length - 1];
    if (last && last.role === 'user') {
      if (last.parts[0].text !== cleanPrompt) {
        last.parts[0].text = `${last.parts[0].text}\n\n${cleanPrompt}`;
      }
    } else {
      bounded.push({ role: 'user', parts: [{ text: cleanPrompt }] });
    }
  }

  return bounded;
}

async function callGemini(
  apiKey: string,
  model: string,
  systemInstruction: string,
  contents: GeminiContentTurn[]
): Promise<string> {
  const safeModel = model.replace(/[^a-zA-Z0-9._-]/g, '') || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents,
      generationConfig: {
        temperature: 0.5,
      },
    }),
  });

  if (res.status === 404 && safeModel !== DEFAULT_GEMINI_MODEL) {
    return callGemini(apiKey, DEFAULT_GEMINI_MODEL, systemInstruction, contents);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 180) || res.statusText}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
  if (!text) throw new Error('Gemini returned an empty response.');
  return text.trim();
}

export async function classifySharedVideo(
  url: string,
  note: string,
  apiKey: string,
  model: string
): Promise<ClassifiedLinkResult> {
  const fallback = heuristicClassify(url, note);
  if (!apiKey.trim()) return fallback;

  const sys = `You route shared social video links (Instagram Reels, TikTok, YouTube, Telegram saves) for a personal app called Project Phoenix.
Return ONLY valid JSON with no markdown fences matching this schema:
{
  "destination": "gym" | "restaurant" | "townhall",
  "title": "short clean title",
  "summary": "1-2 sentence useful takeaway",
  "tags": ["tag1", "tag2"],
  "ingredients": ["optional ingredient list if destination is gym"],
  "estimatedCalories": 500,
  "estimatedProtein": 40,
  "taskArea": "marketing" | "sales" | "voice" | "ops"
}
Rules:
- Route food, cooking, meal prep, nutrition, or recipes to "gym".
- Route restaurant marketing, BBQ promos, social hooks, outreach, or sales ideas to "restaurant".
- Route skills, AI prompts, workflows, focus, or general personal action items to "townhall".`;

  try {
    const raw = await callGemini(apiKey.trim(), model || DEFAULT_GEMINI_MODEL, sys, [
      { role: 'user', parts: [{ text: `URL: ${url || '(none)'}\nUser caption/notes: ${note || '(none)'}` }] },
    ]);
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed: unknown = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Gemini returned non-object JSON.');
    }
    const obj = parsed as Record<string, unknown>;

    const rawDest = typeof obj.destination === 'string' ? obj.destination.trim().toLowerCase() : '';
    const destination: ClassifiedLinkResult['destination'] = VALID_DESTINATIONS.has(
      rawDest as ClassifiedLinkResult['destination']
    )
      ? (rawDest as ClassifiedLinkResult['destination'])
      : fallback.destination;

    const rawArea = typeof obj.taskArea === 'string' ? obj.taskArea.trim().toLowerCase() : '';
    const taskArea: RestaurantTask['area'] = VALID_TASK_AREAS.has(rawArea as RestaurantTask['area'])
      ? (rawArea as RestaurantTask['area'])
      : (fallback.taskArea ?? 'marketing');

    const estimatedCalories =
      typeof obj.estimatedCalories === 'number' && Number.isFinite(obj.estimatedCalories) && obj.estimatedCalories >= 0
        ? Math.round(obj.estimatedCalories)
        : undefined;
    const estimatedProtein =
      typeof obj.estimatedProtein === 'number' && Number.isFinite(obj.estimatedProtein) && obj.estimatedProtein >= 0
        ? Math.round(obj.estimatedProtein)
        : undefined;

    return {
      destination,
      title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : fallback.title,
      summary: typeof obj.summary === 'string' && obj.summary.trim() ? obj.summary.trim() : fallback.summary,
      tags: Array.isArray(obj.tags)
        ? obj.tags.map(String).filter((t) => t.trim().length > 0).slice(0, 5)
        : fallback.tags,
      ingredients: Array.isArray(obj.ingredients)
        ? obj.ingredients.map(String).filter((i) => i.trim().length > 0)
        : fallback.ingredients,
      estimatedCalories,
      estimatedProtein,
      taskArea,
      usedAI: true,
    };
  } catch (err) {
    return {
      ...fallback,
      errorReason: err instanceof Error ? err.message : 'Gemini request failed — fell back to local smart match.',
    };
  }
}

export function buildCityContextSummary(state: PhoenixState, todayKey: string): string {
  const todayPromises = state.promises.filter((p) => p.date === todayKey);
  const kept = todayPromises.filter((p) => p.status === 'kept').length;
  const steps = state.dailySteps[todayKey] ?? 0;
  const todayFoods = state.foodEntries.filter((f) => f.date === todayKey);
  const cals = todayFoods.reduce((s, f) => s + f.calories, 0);
  const protein = todayFoods.reduce((s, f) => s + f.protein, 0);
  const prayersDone = state.prayersCompleted[todayKey]?.length ?? 0;
  const openRestTasks = state.restaurantTasks.filter((t) => !t.done).length;
  const topSkills = state.skills
    .slice(0, 6)
    .map((s) => `${s.name} (${(s.loggedMinutes / 60).toFixed(1)}/${s.targetHours}h)`)
    .join(', ');

  return [
    `Date: ${todayKey}`,
    `Promises today: ${kept}/${todayPromises.length} kept`,
    `Prayers logged today: ${prayersDone}/5`,
    `Steps (Casio GBD-H2000): ${steps}/${state.settings.stepGoal}`,
    `Nutrition today: ${cals}/${state.nutritionTargets.calories} kcal, ${protein}/${state.nutritionTargets.protein}g protein`,
    `Ember Smoke & Flavor open tasks: ${openRestTasks}, sales reps logged: ${state.salesRepsLogged}`,
    `Active skills: ${topSkills}`,
    `Saved recipes: ${state.recipes.length}, Workouts logged: ${state.workouts.length}, Dojo sessions: ${state.dojoSessions.length}`,
  ].join('\n');
}

export async function askPhoenixAI(
  userPrompt: string,
  state: PhoenixState,
  todayKey: string
): Promise<string> {
  const apiKey = state.settings.geminiApiKey.trim();
  const context = buildCityContextSummary(state, todayKey);

  if (!apiKey) {
    return `Gemini API key isn't connected yet — open Settings (gear icon) and paste your free Google AI Studio key to unlock live Gemini coaching.\n\nMeanwhile, here's your live Project Phoenix snapshot:\n${context}`;
  }

  const sys = `You are Phoenix, the direct, grounded, no-fluff personal AI coach inside the user's 3D city app "Project Phoenix".
The user is rebuilding discipline and momentum ("getting back on my feet"). Be honest, concise, practical, and encouraging without cheesy clichés.
You know their 5 active buildings: Town Hall HQ (daily promises, habits, 10 selected skills), The Masjid (prayer times with offsets, Tajweed Mushaf, Azkar, Qibla & Hadith), Iron Loft Gym (Caliber-style workouts, Cronometer-style macros, saved recipes & Casio GBD-H2000 steps), Ember Smoke & Flavor HQ (Erbil restaurant socials, Reel Agent, sales reps & outreach), and The Dojo (boxing, martial arts & kick-up).

Current live snapshot:
${context}`;

  const contents = sanitizeGeminiChatHistory(state.chatHistory, userPrompt);
  return callGemini(apiKey, state.settings.geminiModel || DEFAULT_GEMINI_MODEL, sys, contents);
}
