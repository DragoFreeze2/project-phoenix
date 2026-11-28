import type { PhoenixState } from '../types/phoenix';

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
  dataCategory?: 'skill' | 'prompt' | 'connector' | 'workflow' | 'tool';
  targetAgent?: 'antigravity' | 'ai-studio' | 'both';
  promptSnippet?: string;
  usedAI: boolean;
}

const RECIPE_KEYWORDS = [
  'recipe',
  'cook',
  'kitchen',
  'chicken',
  'beef',
  'steak',
  'brisket',
  'bbq',
  'smoke',
  'protein',
  'pasta',
  'rice',
  'meal prep',
  'calories',
  'macro',
  'bake',
  'sauce',
  'marinade',
  'food',
  'breakfast',
  'dinner',
  'salad',
  'wrap',
  'burger',
  'smoothie',
  'oats',
];

const AI_KEYWORDS = [
  'ai',
  'prompt',
  'claude',
  'gemini',
  'chatgpt',
  'gpt',
  'mcp',
  'connector',
  'agent',
  'skill',
  'workflow',
  'n8n',
  'cursor',
  'antigravity',
  'ai studio',
  'coding',
  'github',
  'api',
  'automation',
  'llm',
  'vercel',
  'react',
  'app',
  'saas',
];

function heuristicClassify(url: string, note: string): ClassifiedLinkResult {
  const combined = `${url} ${note}`.toLowerCase();
  const recipeScore = RECIPE_KEYWORDS.reduce((acc, kw) => acc + (combined.includes(kw) ? 1 : 0), 0);
  const aiScore = AI_KEYWORDS.reduce((acc, kw) => acc + (combined.includes(kw) ? 1 : 0), 0);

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

  let dataCategory: ClassifiedLinkResult['dataCategory'] = 'skill';
  if (combined.includes('prompt')) dataCategory = 'prompt';
  else if (combined.includes('mcp') || combined.includes('connector')) dataCategory = 'connector';
  else if (combined.includes('workflow') || combined.includes('n8n') || combined.includes('automation'))
    dataCategory = 'workflow';

  return {
    destination: 'datacenter',
    title: fallbackTitle || 'Saved AI / Tech Video',
    summary: cleanNote || 'Queued in Data Center for Antigravity / AI Studio.',
    tags: ['ai-vault', dataCategory],
    dataCategory,
    targetAgent: combined.includes('ai studio') ? 'ai-studio' : 'both',
    promptSnippet: `Analyze this idea/video (${url || 'saved note'}) and help me apply "${fallbackTitle}" to my workflow or Project Phoenix.`,
    usedAI: false,
  };
}

export function classifyLinkHeuristic(url: string, note: string): ClassifiedLinkResult {
  return heuristicClassify(url, note);
}

async function callGemini(
  apiKey: string,
  model: string,
  systemInstruction: string,
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>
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
    const parsed = JSON.parse(cleaned);
    return {
      destination: parsed.destination === 'kitchen' ? 'kitchen' : 'datacenter',
      title: String(parsed.title || fallback.title),
      summary: String(parsed.summary || fallback.summary),
      tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).slice(0, 5) : fallback.tags,
      ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients.map(String) : fallback.ingredients,
      estimatedCalories: typeof parsed.estimatedCalories === 'number' ? parsed.estimatedCalories : undefined,
      estimatedProtein: typeof parsed.estimatedProtein === 'number' ? parsed.estimatedProtein : undefined,
      dataCategory: parsed.dataCategory || fallback.dataCategory,
      targetAgent: parsed.targetAgent || 'both',
      promptSnippet: parsed.promptSnippet || fallback.promptSnippet,
      usedAI: true,
    };
  } catch {
    return fallback;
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

  // Include recent conversation memory (last 8 turns) for real multi-turn coaching
  const recent = state.chatHistory
    .slice(-8)
    .filter((m) => m.id !== 'msg-welcome')
    .map((m) => ({
      role: (m.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
      parts: [{ text: m.content }],
    }));

  return callGemini(apiKey, state.settings.geminiModel || 'gemini-2.5-flash', sys, [
    ...recent,
    { role: 'user', parts: [{ text: userPrompt }] },
  ]);
}
