import type { ChatMessage, DataCenterItem, PhoenixState } from '../types/phoenix';

export interface ClassifiedLinkResult {
  destination: 'kitchen' | 'datacenter';
  title: string;
  summary: string;
  tags: string[];
  // Kitchen-specific
  ingredients?: string[];
  estimatedCalories?: number;
  estimatedProtein?: number;
  // Data Center-specific
  dataCategory?: DataCenterItem['category'];
  targetAgent?: DataCenterItem['targetAgent'];
  promptSnippet?: string;
  usedAI: boolean;
  /** Optional reason when Gemini API failed/rejected and local smart match was used instead */
  errorReason?: string;
}

export type ClassificationResult = ClassifiedLinkResult;

const VALID_DESTINATIONS = new Set<ClassifiedLinkResult['destination']>(['kitchen', 'datacenter']);
const VALID_DATA_CATEGORIES = new Set<DataCenterItem['category']>([
  'skill',
  'prompt',
  'connector',
  'workflow',
  'tool',
]);
const VALID_TARGET_AGENTS = new Set<DataCenterItem['targetAgent']>(['antigravity', 'ai-studio', 'both']);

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

const AI_KEYWORDS = [
  'ai',
  'prompt',
  'prompts',
  'claude',
  'gemini',
  'chatgpt',
  'gpt',
  'mcp',
  'connector',
  'connectors',
  'agent',
  'agents',
  'skill',
  'skills',
  'workflow',
  'workflows',
  'n8n',
  'cursor',
  'antigravity',
  'ai studio',
  'coding',
  'github',
  'api',
  'automation',
  'llm',
  'llms',
  'vercel',
  'react',
  'app',
  'saas',
  'typescript',
  'python',
  'openai',
  'anthropic',
  'notebooklm',
];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildWordBoundaryRegex(keyword: string): RegExp {
  // Match whole word/phrase bounded by non-alphanumeric characters so short tokens
  // like 'ai', 'app', 'api' never false-match inside 'thai', 'braised', 'apple', 'tilapia', 'dairy'.
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(keyword)}([^a-z0-9]|$)`, 'i');
}

const RECIPE_PATTERNS = RECIPE_KEYWORDS.map(buildWordBoundaryRegex);
const AI_PATTERNS = AI_KEYWORDS.map(buildWordBoundaryRegex);

const PROMPT_RE = buildWordBoundaryRegex('prompt');
const PROMPTS_RE = buildWordBoundaryRegex('prompts');
const MCP_RE = buildWordBoundaryRegex('mcp');
const CONNECTOR_RE = buildWordBoundaryRegex('connector');
const WORKFLOW_RE = buildWordBoundaryRegex('workflow');
const N8N_RE = buildWordBoundaryRegex('n8n');
const AUTOMATION_RE = buildWordBoundaryRegex('automation');
const TOOL_RE = buildWordBoundaryRegex('tool');
const AI_STUDIO_RE = buildWordBoundaryRegex('ai studio');
const ANTIGRAVITY_RE = buildWordBoundaryRegex('antigravity');

function heuristicClassify(url: string, note: string): ClassifiedLinkResult {
  const combined = `${url} ${note}`.toLowerCase();
  const recipeScore = RECIPE_PATTERNS.reduce((acc, re) => acc + (re.test(combined) ? 1 : 0), 0);
  const aiScore = AI_PATTERNS.reduce((acc, re) => acc + (re.test(combined) ? 1 : 0), 0);

  const isRecipe = recipeScore > aiScore;
  const cleanNote = note.trim();
  const fallbackTitle = cleanNote
    ? cleanNote.slice(0, 68)
    : url
        .replace(/^https?:\/\/(www\.)?/, '')
        .split('?')[0]
        .slice(0, 56);

  if (isRecipe) {
    return {
      destination: 'kitchen',
      title: fallbackTitle || 'Saved Video Recipe',
      summary: cleanNote || 'Imported from shared video link. Add ingredients and macros after watching.',
      tags: ['reel-recipe', 'high-protein'],
      ingredients: ['Add key ingredients from video'],
      usedAI: false,
    };
  }

  let dataCategory: DataCenterItem['category'] = 'skill';
  if (PROMPT_RE.test(combined) || PROMPTS_RE.test(combined)) dataCategory = 'prompt';
  else if (MCP_RE.test(combined) || CONNECTOR_RE.test(combined)) dataCategory = 'connector';
  else if (WORKFLOW_RE.test(combined) || N8N_RE.test(combined) || AUTOMATION_RE.test(combined))
    dataCategory = 'workflow';
  else if (TOOL_RE.test(combined)) dataCategory = 'tool';

  let targetAgent: DataCenterItem['targetAgent'] = 'both';
  if (AI_STUDIO_RE.test(combined) && !ANTIGRAVITY_RE.test(combined)) {
    targetAgent = 'ai-studio';
  } else if (ANTIGRAVITY_RE.test(combined) && !AI_STUDIO_RE.test(combined)) {
    targetAgent = 'antigravity';
  }

  return {
    destination: 'datacenter',
    title: fallbackTitle || 'Saved AI / Tech Video',
    summary: cleanNote || 'Queued in Data Center for Antigravity / AI Studio.',
    tags: ['ai-vault', dataCategory],
    dataCategory,
    targetAgent,
    promptSnippet: `Analyze this idea/video (${url || 'saved note'}) and help me apply "${fallbackTitle}" to my workflow or Project Phoenix.`,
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
  const safeModel = model.replace(/[^a-zA-Z0-9._-]/g, '') || 'gemini-2.5-flash';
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
  "destination": "kitchen" | "datacenter",
  "title": "short clean title",
  "summary": "1-2 sentence useful takeaway",
  "tags": ["tag1", "tag2"],
  "ingredients": ["optional ingredient list if destination is kitchen"],
  "estimatedCalories": 500,
  "estimatedProtein": 40,
  "dataCategory": "skill" | "prompt" | "connector" | "workflow" | "tool",
  "targetAgent": "antigravity" | "ai-studio" | "both",
  "promptSnippet": "ready-to-paste prompt for Antigravity or Google AI Studio if destination is datacenter"
}
Rules:
- Route food, cooking, meal prep, nutrition, or BBQ recipes to "kitchen".
- Route AI skills, prompts, MCP connectors, coding tricks, apps, or automation ideas to "datacenter".`;

  try {
    const raw = await callGemini(apiKey.trim(), model || 'gemini-2.5-flash', sys, [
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

    const rawCat = typeof obj.dataCategory === 'string' ? obj.dataCategory.trim().toLowerCase() : '';
    const dataCategory: DataCenterItem['category'] = VALID_DATA_CATEGORIES.has(
      rawCat as DataCenterItem['category']
    )
      ? (rawCat as DataCenterItem['category'])
      : (fallback.dataCategory ?? 'skill');

    const rawTarget =
      typeof obj.targetAgent === 'string'
        ? obj.targetAgent.trim().toLowerCase()
        : typeof obj.suggestedTarget === 'string'
          ? obj.suggestedTarget.trim().toLowerCase()
          : '';
    const targetAgent: DataCenterItem['targetAgent'] = VALID_TARGET_AGENTS.has(
      rawTarget as DataCenterItem['targetAgent']
    )
      ? (rawTarget as DataCenterItem['targetAgent'])
      : (fallback.targetAgent ?? 'both');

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
      dataCategory,
      targetAgent,
      promptSnippet:
        typeof obj.promptSnippet === 'string' && obj.promptSnippet.trim()
          ? obj.promptSnippet.trim()
          : fallback.promptSnippet,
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
  const inboxCount = state.dataCenterItems.filter((i) => i.status === 'inbox').length;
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
    `Data Center AI inbox items: ${inboxCount}`,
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
    return `Gemini API key isn't connected yet — open Settings (gear icon) and paste your free Google AI Studio key to unlock live Gemini coaching.\n\nMeanwhile, here's your live Project Phoenix snapshot:\n${context}\n\nTip: You can still copy any Data Center prompt snippet straight into Antigravity or Google AI Studio.`;
  }

  const sys = `You are Phoenix, the direct, grounded, no-fluff personal AI coach inside the user's 3D city app "Project Phoenix".
The user is rebuilding discipline and momentum ("getting back on my feet"). Be honest, concise, practical, and encouraging without cheesy clichés.
You know their active buildings: Gym (Caliber-style workouts + Casio GBD-H2000 steps), Kitchen (Cronometer-style macros + saved video recipes), Restaurant HQ (Ember Smoke & Flavor in Erbil — Marketing/Sales & Voice training), Data Center (AI skills/prompts/connectors for Antigravity & AI Studio), Masjid (prayer times with offsets), Dojo (boxing/martial arts/kick-up), and Town Hall (daily promises, habits, 10 selected skills).

Current live snapshot:
${context}`;

  const contents = sanitizeGeminiChatHistory(state.chatHistory, userPrompt);
  return callGemini(apiKey, state.settings.geminiModel || 'gemini-2.5-flash', sys, contents);
}
