import type {
  BuildingId,
  DataCenterItem,
  DailyPromise,
  FoodEntry,
  PhoenixState,
  RecipeItem,
  RestaurantTask,
  UniDeadline,
  UniDeadlineKind,
  WorkoutLog,
} from '../types/phoenix';
import { sanitizeHttpUrl } from '../utils/safety';
import { normalizeVpsBaseUrl } from './phoenixSandbox';

export interface McpCommand {
  id: string;
  tool: string;
  payload: Record<string, unknown>;
  source?: string;
  createdAt: string;
  status: 'pending' | 'applied' | 'rejected';
}

export interface McpSnapshotPayload {
  promises: DailyPromise[];
  habits: PhoenixState['habits'];
  deadlines: UniDeadline[];
  restaurantTasks: RestaurantTask[];
  foodEntries: FoodEntry[];
  dailyWater: Record<string, number>;
  nutritionTargets: PhoenixState['nutritionTargets'];
  workouts: WorkoutLog[];
  recipes: RecipeItem[];
  dataCenterItems: DataCenterItem[];
  prayersCompleted: PhoenixState['prayersCompleted'];
}

function recentDateRecord<T>(rec: Record<string, T> | undefined, maxKeys = 14): Record<string, T> {
  if (!rec) return {};
  const keys = Object.keys(rec).sort().slice(-maxKeys);
  const out: Record<string, T> = {};
  for (const k of keys) out[k] = rec[k];
  return out;
}

/**
 * Extracts a selective, non-sensitive snapshot for the VPS MCP server.
 * Strictly excludes settings (API keys/tokens), progressPhotos, and personal reflections.
 */
export function buildMcpSnapshot(state: PhoenixState): McpSnapshotPayload {
  return {
    promises: (state.promises || []).slice(-60),
    habits: state.habits || [],
    deadlines: state.university?.deadlines || [],
    restaurantTasks: state.restaurantTasks || [],
    foodEntries: (state.foodEntries || []).slice(-60),
    dailyWater: recentDateRecord(state.dailyWater, 14),
    nutritionTargets: state.nutritionTargets,
    workouts: (state.workouts || []).slice(0, 20),
    recipes: (state.recipes || []).slice(0, 50),
    dataCenterItems: (state.dataCenterItems || []).slice(0, 80),
    prayersCompleted: recentDateRecord(state.prayersCompleted, 14),
  };
}

export async function pushMcpSnapshot(
  vpsUrl: string | undefined,
  vpsToken: string,
  state: PhoenixState
): Promise<{ ok: boolean; pendingCommands: number }> {
  const token = vpsToken.trim();
  if (!token) return { ok: false, pendingCommands: 0 };
  const base = normalizeVpsBaseUrl(vpsUrl);
  const res = await fetch(`${base}/mcp/sync/snapshot`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ snapshot: buildMcpSnapshot(state) }),
  });
  if (!res.ok) return { ok: false, pendingCommands: 0 };
  const data = (await res.json()) as { ok?: boolean; pendingCommands?: number };
  return { ok: Boolean(data.ok), pendingCommands: Number(data.pendingCommands || 0) };
}

export async function fetchPendingMcpCommands(
  vpsUrl: string | undefined,
  vpsToken: string
): Promise<McpCommand[]> {
  const token = vpsToken.trim();
  if (!token) return [];
  const base = normalizeVpsBaseUrl(vpsUrl);
  const res = await fetch(`${base}/mcp/sync/commands?status=pending`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { ok?: boolean; commands?: McpCommand[] };
  return Array.isArray(data.commands) ? data.commands : [];
}

export async function ackMcpCommands(
  vpsUrl: string | undefined,
  vpsToken: string,
  ids: string[],
  status: 'applied' | 'rejected' = 'applied'
): Promise<boolean> {
  const token = vpsToken.trim();
  if (!token || ids.length === 0) return false;
  const base = normalizeVpsBaseUrl(vpsUrl);
  const res = await fetch(`${base}/mcp/sync/commands/ack`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ ids, status }),
  });
  return res.ok;
}

const VALID_DEADLINE_KINDS = new Set<UniDeadlineKind>([
  'exam',
  'worksheet',
  'project',
  'homework',
  'announcement',
  'event',
]);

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

/**
 * Pure reducer that applies queued MCP commands into PhoenixState.
 * Returns the updated state, applied command IDs, and human-readable summaries for the toast.
 */
export function applyMcpCommands(
  prev: PhoenixState,
  commands: McpCommand[]
): { nextState: PhoenixState; appliedIds: string[]; descriptions: string[] } {
  let state = prev;
  const appliedIds: string[] = [];
  const descriptions: string[] = [];

  for (const cmd of commands) {
    const p = cmd.payload || {};

    switch (cmd.tool) {
      case 'add_deadline': {
        const title = String(p.title || '').trim();
        const date = String(p.date || '').trim();
        if (!title || !date) break;
        const kindRaw = String(p.kind || 'exam') as UniDeadlineKind;
        const kind: UniDeadlineKind = VALID_DEADLINE_KINDS.has(kindRaw) ? kindRaw : 'exam';
        const existing = state.university.deadlines || [];
        const dup = existing.some((d) => d.id === cmd.id);
        if (!dup) {
          const item: UniDeadline = {
            id: cmd.id,
            title,
            date,
            time: p.time ? String(p.time).trim() : undefined,
            moduleTitle: p.moduleTitle ? String(p.moduleTitle).trim() : undefined,
            kind,
            completed: false,
            notes: p.notes ? String(p.notes).trim() : undefined,
          };
          state = {
            ...state,
            university: {
              ...state.university,
              deadlines: [item, ...existing],
            },
          };
        }
        appliedIds.push(cmd.id);
        descriptions.push(`Added deadline: ${title} (${date})`);
        break;
      }

      case 'update_deadline': {
        const targetId = p.id ? String(p.id).trim() : '';
        const matchTitle = p.matchTitle ? String(p.matchTitle).trim().toLowerCase() : '';
        const existing = state.university.deadlines || [];
        let matchedTitle = '';
        const updated = existing.map((d) => {
          const isMatch =
            (targetId && d.id === targetId) ||
            (!targetId && matchTitle && d.title.toLowerCase().includes(matchTitle));
          if (!isMatch || matchedTitle) return d;
          matchedTitle = d.title;
          return {
            ...d,
            title: p.title ? String(p.title).trim() : d.title,
            date: p.date ? String(p.date).trim() : d.date,
            time: p.time !== undefined ? String(p.time).trim() : d.time,
            completed: typeof p.completed === 'boolean' ? p.completed : d.completed,
            notes: typeof p.notes === 'string' ? p.notes.trim() : d.notes,
          };
        });
        if (matchedTitle) {
          state = { ...state, university: { ...state.university, deadlines: updated } };
          descriptions.push(`Updated deadline: ${matchedTitle}`);
        }
        appliedIds.push(cmd.id);
        break;
      }

      case 'add_task': {
        const title = String(p.title || '').trim();
        if (!title) break;
        if (p.target === 'restaurant') {
          const validAreas = new Set(['marketing', 'sales', 'voice', 'ops']);
          const area = validAreas.has(String(p.area)) ? (String(p.area) as RestaurantTask['area']) : 'ops';
          const task: RestaurantTask = {
            id: cmd.id,
            title,
            area,
            done: false,
            notes: p.notes ? String(p.notes).trim() : undefined,
          };
          if (!state.restaurantTasks.some((t) => t.id === cmd.id)) {
            state = { ...state, restaurantTasks: [task, ...state.restaurantTasks] };
          }
          descriptions.push(`Added ESF task: ${title}`);
        } else {
          const catRaw = String(p.category || 'townhall') as BuildingId;
          const category: BuildingId = VALID_BUILDINGS.has(catRaw) ? catRaw : 'townhall';
          const promise: DailyPromise = {
            id: cmd.id,
            date: String(p.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
            text: title,
            status: 'pending',
            category,
          };
          if (!state.promises.some((pr) => pr.id === cmd.id)) {
            state = { ...state, promises: [promise, ...state.promises] };
          }
          descriptions.push(`Added promise: ${title}`);
        }
        appliedIds.push(cmd.id);
        break;
      }

      case 'complete_task': {
        const targetId = p.id ? String(p.id).trim() : '';
        const matchTitle = p.matchTitle ? String(p.matchTitle).trim().toLowerCase() : '';
        const completed = typeof p.completed === 'boolean' ? p.completed : true;
        let matched = '';

        if (p.target !== 'restaurant') {
          const nextPromises = state.promises.map((pr) => {
            const isMatch =
              (targetId && pr.id === targetId) ||
              (!targetId && matchTitle && pr.text.toLowerCase().includes(matchTitle));
            if (!isMatch || matched) return pr;
            matched = pr.text;
            return { ...pr, status: completed ? ('kept' as const) : ('pending' as const) };
          });
          if (matched) {
            state = { ...state, promises: nextPromises };
          }
        }

        if (!matched && p.target !== 'promise') {
          const nextTasks = state.restaurantTasks.map((t) => {
            const isMatch =
              (targetId && t.id === targetId) ||
              (!targetId && matchTitle && t.title.toLowerCase().includes(matchTitle));
            if (!isMatch || matched) return t;
            matched = t.title;
            return { ...t, done: completed };
          });
          if (matched) {
            state = { ...state, restaurantTasks: nextTasks };
          }
        }

        if (matched) descriptions.push(`${completed ? 'Completed' : 'Reopened'}: ${matched}`);
        appliedIds.push(cmd.id);
        break;
      }

      case 'log_meal': {
        const name = String(p.name || '').trim();
        const calories = Number(p.calories);
        if (!name || !Number.isFinite(calories)) break;
        const validMeals = new Set(['breakfast', 'lunch', 'dinner', 'snack']);
        const meal = validMeals.has(String(p.meal)) ? (String(p.meal) as FoodEntry['meal']) : 'lunch';
        const entry: FoodEntry = {
          id: cmd.id,
          date: String(p.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
          meal,
          name,
          calories: Math.max(0, Math.round(calories)),
          protein: Math.max(0, Math.round(Number(p.protein) || 0)),
          carbs: Math.max(0, Math.round(Number(p.carbs) || 0)),
          fat: Math.max(0, Math.round(Number(p.fat) || 0)),
        };
        if (!state.foodEntries.some((f) => f.id === cmd.id)) {
          state = { ...state, foodEntries: [entry, ...state.foodEntries] };
        }
        appliedIds.push(cmd.id);
        descriptions.push(`Logged meal: ${name} (${entry.calories} kcal)`);
        break;
      }

      case 'log_workout': {
        const title = String(p.title || '').trim();
        if (!title) break;
        const workout: WorkoutLog = {
          id: cmd.id,
          date: String(p.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
          title,
          source: 'manual',
          durationMinutes: Math.max(1, Math.round(Number(p.durationMinutes) || 45)),
          notes: p.notes ? String(p.notes).trim() : '',
          exercises: [],
        };
        if (!state.workouts.some((w) => w.id === cmd.id)) {
          state = { ...state, workouts: [workout, ...state.workouts] };
        }
        appliedIds.push(cmd.id);
        descriptions.push(`Logged workout: ${title}`);
        break;
      }

      case 'save_reel_link': {
        const title = String(p.title || '').trim();
        const safeUrl = sanitizeHttpUrl(String(p.url || '').trim());
        if (!title || !safeUrl) break;
        if (p.destination === 'kitchen') {
          const recipe: RecipeItem = {
            id: cmd.id,
            title,
            sourceUrl: safeUrl,
            tags: ['mcp'],
            ingredients: [],
            notes: p.summary ? String(p.summary).trim() : '',
            createdAt: cmd.createdAt || new Date().toISOString(),
          };
          if (!state.recipes.some((r) => r.id === cmd.id)) {
            state = { ...state, recipes: [recipe, ...state.recipes] };
          }
          descriptions.push(`Saved recipe: ${title}`);
        } else {
          const validCats = new Set(['skill', 'prompt', 'connector', 'workflow', 'tool']);
          const category = validCats.has(String(p.category))
            ? (String(p.category) as DataCenterItem['category'])
            : 'tool';
          const item: DataCenterItem = {
            id: cmd.id,
            title,
            url: safeUrl,
            category,
            targetAgent: 'both',
            summary: p.summary ? String(p.summary).trim() : '',
            promptSnippet: '',
            status: 'inbox',
            createdAt: cmd.createdAt || new Date().toISOString(),
          };
          const existing = state.dataCenterItems || [];
          if (!existing.some((i) => i.id === cmd.id)) {
            state = { ...state, dataCenterItems: [item, ...existing] };
          }
          descriptions.push(`Saved link: ${title}`);
        }
        appliedIds.push(cmd.id);
        break;
      }

      default:
        appliedIds.push(cmd.id);
        break;
    }
  }

  return { nextState: state, appliedIds, descriptions };
}
