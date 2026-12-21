import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8790);
const VPS_TOKEN = (process.env.VPS_TOKEN || '').trim();
const VPS_DOMAIN = (process.env.VPS_DOMAIN || '').trim();
const DATA_DIR = (process.env.DATA_DIR || '/data').trim();
const MOODLE_INTERNAL_URL = (process.env.MOODLE_INTERNAL_URL || 'http://moodle:8788').replace(/\/+$/, '');
const TELEGRAM_INTERNAL_URL = (process.env.TELEGRAM_INTERNAL_URL || 'http://telegram:8789').replace(/\/+$/, '');
const MCP_CLIENT_ID = (process.env.MCP_CLIENT_ID || 'phoenix-mcp-client').trim();
const MCP_CLIENT_SECRET = (process.env.MCP_CLIENT_SECRET || '').trim();

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB (supports full selective snapshot)
const MAX_COMMANDS_HISTORY = 200;
const AUTH_CODE_TTL_MS = 5 * 60 * 1000;
const ACCESS_TOKEN_TTL_SEC = 30 * 24 * 3600; // 30 days
const REFRESH_TOKEN_TTL_SEC = 180 * 24 * 3600; // 180 days
const STARTED_AT = Date.now();

if (!VPS_TOKEN) {
  console.error('[phoenix-mcp] FATAL: VPS_TOKEN env var is required.');
  process.exit(1);
}

fs.mkdirSync(DATA_DIR, { recursive: true });

const SNAPSHOT_FILE = path.join(DATA_DIR, 'snapshot.json');
const COMMANDS_FILE = path.join(DATA_DIR, 'commands.json');
const OAUTH_FILE = path.join(DATA_DIR, 'oauth.json');

function readJsonFile(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath, data) {
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

// Persistent state
let snapshotStore = readJsonFile(SNAPSHOT_FILE, null);
let commandsStore = readJsonFile(COMMANDS_FILE, []);
let oauthStore = readJsonFile(OAUTH_FILE, {
  clients: {},
  tokens: {},
  refreshTokens: {},
});
// In-memory short-lived authorization codes
const authCodes = new Map();

function saveSnapshot(snap) {
  snapshotStore = snap;
  writeJsonFile(SNAPSHOT_FILE, snapshotStore);
}

function saveCommands() {
  if (commandsStore.length > MAX_COMMANDS_HISTORY) {
    commandsStore = commandsStore.slice(-MAX_COMMANDS_HISTORY);
  }
  writeJsonFile(COMMANDS_FILE, commandsStore);
}

function saveOAuth() {
  const now = Date.now();
  for (const [tok, rec] of Object.entries(oauthStore.tokens || {})) {
    if (rec.expiresAt && rec.expiresAt < now) delete oauthStore.tokens[tok];
  }
  for (const [tok, rec] of Object.entries(oauthStore.refreshTokens || {})) {
    if (rec.expiresAt && rec.expiresAt < now) delete oauthStore.refreshTokens[tok];
  }
  writeJsonFile(OAUTH_FILE, oauthStore);
}

function safeTokenEquals(provided, expected) {
  const a = Buffer.from(String(provided || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function getPublicOrigin(req) {
  if (VPS_DOMAIN) {
    return VPS_DOMAIN.startsWith('http') ? VPS_DOMAIN.replace(/\/+$/, '') : `https://${VPS_DOMAIN}`;
  }
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}`;
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, WWW-Authenticate');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJson(res, status, data, extraHeaders = {}) {
  setCorsHeaders(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders });
  res.end(JSON.stringify(data));
}

function sendHtml(res, status, html) {
  setCorsHeaders(res);
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(html);
}

function readRawBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error(`Request body too large (max ${Math.round(maxBytes / 1024)} KB).`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  const raw = await readRawBody(req, maxBytes);
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON payload.');
  }
}

async function readFormOrJsonBody(req) {
  const raw = await readRawBody(req, 64 * 1024);
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (ct.includes('application/json')) {
    return raw.trim() ? JSON.parse(raw) : {};
  }
  const params = new URLSearchParams(raw);
  const out = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return out;
}

function extractBearer(req) {
  const auth = String(req.headers.authorization || '').trim();
  if (!auth.toLowerCase().startsWith('bearer ')) return '';
  return auth.slice(7).trim();
}

function isVpsTokenAuthorized(req) {
  const token = extractBearer(req);
  return Boolean(token) && safeTokenEquals(token, VPS_TOKEN);
}

function isMcpAuthorized(req) {
  const token = extractBearer(req);
  if (!token) return false;
  if (safeTokenEquals(token, VPS_TOKEN)) return true;
  const rec = oauthStore.tokens?.[token];
  if (!rec) return false;
  if (rec.expiresAt && rec.expiresAt < Date.now()) {
    delete oauthStore.tokens[token];
    saveOAuth();
    return false;
  }
  return true;
}

function requireMcpAuth(req, res) {
  if (isMcpAuthorized(req)) return true;
  const origin = getPublicOrigin(req);
  sendJson(
    res,
    401,
    { error: 'unauthorized', error_description: 'Valid Bearer token or OAuth access token required.' },
    {
      'WWW-Authenticate': `Bearer realm="project-phoenix-mcp", resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
    }
  );
  return false;
}

function verifyClientCredentials(clientId, clientSecret) {
  if (!clientId) return false;
  // Static configured client
  if (clientId === MCP_CLIENT_ID) {
    if (!MCP_CLIENT_SECRET) return true;
    return safeTokenEquals(clientSecret, MCP_CLIENT_SECRET);
  }
  // Dynamically registered client
  const reg = oauthStore.clients?.[clientId];
  if (!reg) return false;
  if (reg.client_secret) {
    return safeTokenEquals(clientSecret, reg.client_secret);
  }
  return true;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderAuthorizePage({ clientId, redirectUri, state, codeChallenge, codeChallengeMethod, scope, error }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Authorize Project Phoenix MCP</title>
  <style>
    body { margin:0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background:#0b0e14; color:#f3f4f6; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:16px; box-sizing:border-box; }
    .card { width:100%; max-width:420px; background:#141923; border:1px solid #263042; border-radius:16px; padding:24px; box-shadow:0 20px 50px rgba(0,0,0,.45); }
    h1 { margin:0 0 8px; font-size:20px; color:#fbbf24; }
    p { margin:0 0 16px; font-size:14px; color:#9ca3af; line-height:1.5; }
    .meta { background:#0e131b; border:1px solid #1f2937; border-radius:10px; padding:12px; font-size:12px; color:#d1d5db; margin-bottom:16px; word-break:break-all; }
    label { display:block; font-size:13px; margin-bottom:6px; color:#e5e7eb; }
    input[type=password] { width:100%; box-sizing:border-box; padding:12px; border-radius:10px; border:1px solid #374151; background:#0b0e14; color:#fff; font-size:15px; margin-bottom:14px; }
    button { width:100%; padding:12px; border:none; border-radius:10px; background:#f59e0b; color:#111827; font-weight:700; font-size:15px; cursor:pointer; }
    button:hover { background:#fbbf24; }
    .err { background:#3b141a; border:1px solid #991b1b; color:#fecaca; padding:10px 12px; border-radius:8px; font-size:13px; margin-bottom:14px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Project Phoenix MCP</h1>
    <p>An AI client wants to connect to your personal Project Phoenix MCP server. Enter your <strong>VPS_TOKEN</strong> to approve.</p>
    <div class="meta">
      <div><strong>Client:</strong> ${escapeHtml(clientId || 'Unknown')}</div>
      <div><strong>Scope:</strong> ${escapeHtml(scope || 'phoenix:read phoenix:write')}</div>
    </div>
    ${error ? `<div class="err">${escapeHtml(error)}</div>` : ''}
    <form method="POST" action="/mcp/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeHtml(clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri)}" />
      <input type="hidden" name="state" value="${escapeHtml(state)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(codeChallengeMethod)}" />
      <input type="hidden" name="scope" value="${escapeHtml(scope)}" />
      <label for="token">VPS Token</label>
      <input id="token" name="vps_token" type="password" autocomplete="current-password" placeholder="Paste your VPS_TOKEN" required autofocus />
      <button type="submit">Approve &amp; Connect</button>
    </form>
  </div>
</body>
</html>`;
}

// ---- Tool Definitions ----

const MCP_TOOLS = [
  {
    name: 'get_daily_summary',
    description:
      'Get a concise daily overview of Project Phoenix: today promises, habits, prayer completion, upcoming university deadlines, today calories/macros, and recent workouts.',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Optional YYYY-MM-DD date (defaults to today UTC/Erbil).' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'list_deadlines',
    description: 'List upcoming or all university/Moodle deadlines (quizzes, exams, worksheets, homework, projects).',
    inputSchema: {
      type: 'object',
      properties: {
        includeCompleted: { type: 'boolean', description: 'Include completed deadlines (default false).' },
        moduleFilter: { type: 'string', description: 'Optional substring filter on moduleTitle or title.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'list_tasks',
    description: 'List Daily Promises (Town Hall) and Restaurant HQ action tasks.',
    inputSchema: {
      type: 'object',
      properties: {
        includeCompleted: { type: 'boolean', description: 'Include kept/done tasks (default false).' },
        area: {
          type: 'string',
          enum: ['all', 'promises', 'restaurant'],
          description: 'Filter by task group (default all).',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'search_moodle_files',
    description:
      'Search indexed UKH Moodle course PDFs/slides/docs AND course-page quiz notices/section banners on the VPS to summarize lectures, find quiz dates/topics, or list available course files.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query (leave empty to list indexed files).' },
        course: { type: 'string', description: 'Optional course code/name filter (e.g. CSE102).' },
        limit: { type: 'number', description: 'Max snippets to return (default 8, max 20).' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'search_vault_media',
    description: 'Search saved reels, Telegram media, Cinema items, and Data Center AI links/recipes.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search keywords (leave empty to list recent items).' },
        limit: { type: 'number', description: 'Max items to return (default 10, max 25).' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'add_deadline',
    description: 'Queue adding a new university deadline (quiz, exam, homework, worksheet, project, event) to Project Phoenix.',
    inputSchema: {
      type: 'object',
      required: ['title', 'date'],
      properties: {
        title: { type: 'string', description: 'Title of the deadline (e.g. "Algorithms Quiz 2").' },
        date: { type: 'string', description: 'Due date in YYYY-MM-DD format.' },
        time: { type: 'string', description: 'Optional due time (e.g. "14:00" or "23:59").' },
        moduleTitle: { type: 'string', description: 'Optional course/module name (e.g. "CSE201 Data Structures").' },
        kind: {
          type: 'string',
          enum: ['exam', 'worksheet', 'project', 'homework', 'announcement', 'event'],
          description: 'Deadline kind (default "exam" for quizzes/exams, or "homework").',
        },
        notes: { type: 'string', description: 'Optional notes or syllabus topics.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'update_deadline',
    description: 'Queue updating or completing an existing university deadline by ID or title match.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Exact deadline ID if known.' },
        matchTitle: { type: 'string', description: 'Title substring to match if ID is not known.' },
        title: { type: 'string', description: 'New title.' },
        date: { type: 'string', description: 'New YYYY-MM-DD date.' },
        time: { type: 'string', description: 'New time string.' },
        completed: { type: 'boolean', description: 'Mark deadline completed or not.' },
        notes: { type: 'string', description: 'Updated notes.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'add_task',
    description: 'Queue adding a new Daily Promise (Town Hall) or Restaurant HQ task.',
    inputSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string', description: 'Task or promise text.' },
        target: {
          type: 'string',
          enum: ['promise', 'restaurant'],
          description: 'Where to add it (default "promise").',
        },
        date: { type: 'string', description: 'YYYY-MM-DD date for a daily promise (defaults to today).' },
        category: {
          type: 'string',
          enum: ['townhall', 'masjid', 'gym', 'restaurant', 'dojo', 'university', 'cinema', 'vault'],
          description: 'Building category for daily promise (default "townhall").',
        },
        area: {
          type: 'string',
          enum: ['marketing', 'sales', 'voice', 'ops'],
          description: 'Area if target is "restaurant" (default "ops").',
        },
        notes: { type: 'string', description: 'Optional notes for restaurant task.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'complete_task',
    description: 'Queue marking a Daily Promise as kept or a Restaurant task as done.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Task or promise ID if known.' },
        matchTitle: { type: 'string', description: 'Substring of the task/promise text to match.' },
        target: { type: 'string', enum: ['promise', 'restaurant'], description: 'Optional target hint.' },
        completed: { type: 'boolean', description: 'Set completed/kept (default true).' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'log_meal',
    description: 'Queue logging a food/meal entry into The Kitchen.',
    inputSchema: {
      type: 'object',
      required: ['name', 'calories'],
      properties: {
        name: { type: 'string', description: 'Food or meal name.' },
        meal: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'], description: 'Meal slot (default "lunch").' },
        date: { type: 'string', description: 'YYYY-MM-DD date (defaults to today).' },
        calories: { type: 'number', description: 'Total calories (kcal).' },
        protein: { type: 'number', description: 'Protein in grams (default 0).' },
        carbs: { type: 'number', description: 'Carbs in grams (default 0).' },
        fat: { type: 'number', description: 'Fat in grams (default 0).' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'log_workout',
    description: 'Queue logging a workout session into Iron Loft Gym.',
    inputSchema: {
      type: 'object',
      required: ['title'],
      properties: {
        title: { type: 'string', description: 'Workout title (e.g. "Push Day", "Boxing Sparring").' },
        date: { type: 'string', description: 'YYYY-MM-DD date (defaults to today).' },
        durationMinutes: { type: 'number', description: 'Duration in minutes (default 45).' },
        notes: { type: 'string', description: 'Optional workout notes/exercises summary.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'save_reel_link',
    description: 'Queue saving a useful URL/reel into Data Center (AI/tech/workflow) or Kitchen (recipe).',
    inputSchema: {
      type: 'object',
      required: ['title', 'url'],
      properties: {
        title: { type: 'string', description: 'Short descriptive title.' },
        url: { type: 'string', description: 'HTTP/HTTPS link.' },
        destination: {
          type: 'string',
          enum: ['datacenter', 'kitchen'],
          description: 'Destination building (default "datacenter").',
        },
        category: {
          type: 'string',
          enum: ['skill', 'prompt', 'connector', 'workflow', 'tool'],
          description: 'Category for Data Center item (default "tool").',
        },
        summary: { type: 'string', description: 'Short summary or notes.' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
];

function todayIso() {
  // Erbil is UTC+3
  const now = new Date(Date.now() + 3 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function enqueueCommand(tool, payload, source = 'mcp') {
  const cmd = {
    id: `mcp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    tool,
    payload,
    source,
    createdAt: new Date().toISOString(),
    status: 'pending',
  };
  commandsStore.push(cmd);
  saveCommands();
  return cmd;
}

async function fetchInternalJson(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${VPS_TOKEN}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const text = await res.text();
    let parsed;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text.slice(0, 2000) };
    }
    return { ok: res.ok, status: res.status, data: parsed };
  } catch (err) {
    return { ok: false, status: 502, data: { error: err instanceof Error ? err.message : String(err) } };
  } finally {
    clearTimeout(timeout);
  }
}

async function executeTool(name, args = {}) {
  const today = String(args.date || todayIso()).slice(0, 10);
  const snap = snapshotStore?.snapshot || null;

  switch (name) {
    case 'get_daily_summary': {
      if (!snap) {
        return {
          synced: false,
          message:
            'No Phoenix snapshot synced yet. Open the Project Phoenix PWA with your VPS Token configured in Settings so it pushes a snapshot.',
          pendingQueuedCommands: commandsStore.filter((c) => c.status === 'pending').length,
        };
      }
      const promisesToday = (snap.promises || []).filter((p) => p.date === today);
      const foodsToday = (snap.foodEntries || []).filter((f) => f.date === today);
      const totals = foodsToday.reduce(
        (acc, f) => ({
          calories: acc.calories + Number(f.calories || 0),
          protein: acc.protein + Number(f.protein || 0),
          carbs: acc.carbs + Number(f.carbs || 0),
          fat: acc.fat + Number(f.fat || 0),
        }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 }
      );
      const upcomingDeadlines = (snap.deadlines || [])
        .filter((d) => !d.completed && d.date >= today)
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .slice(0, 8);
      const openRestaurantTasks = (snap.restaurantTasks || []).filter((t) => !t.done);
      return {
        synced: true,
        snapshotUpdatedAt: snapshotStore.updatedAt,
        date: today,
        promisesToday,
        prayersCompletedToday: snap.prayersCompleted?.[today] || [],
        nutritionToday: {
          ...totals,
          waterLiters: snap.dailyWater?.[today] || 0,
          targets: snap.nutritionTargets || null,
          entriesCount: foodsToday.length,
        },
        upcomingDeadlines,
        openRestaurantTasksCount: openRestaurantTasks.length,
        recentWorkouts: (snap.workouts || []).slice(0, 3),
        pendingQueuedCommands: commandsStore.filter((c) => c.status === 'pending').length,
      };
    }

    case 'list_deadlines': {
      const includeCompleted = Boolean(args.includeCompleted);
      const filter = String(args.moduleFilter || '').trim().toLowerCase();
      let list = Array.isArray(snap?.deadlines) ? [...snap.deadlines] : [];
      if (!includeCompleted) list = list.filter((d) => !d.completed);
      if (filter) {
        list = list.filter(
          (d) =>
            String(d.title || '').toLowerCase().includes(filter) ||
            String(d.moduleTitle || '').toLowerCase().includes(filter)
        );
      }
      list.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      const pendingAdds = commandsStore.filter((c) => c.status === 'pending' && c.tool === 'add_deadline');
      return {
        snapshotUpdatedAt: snapshotStore?.updatedAt || null,
        count: list.length,
        deadlines: list,
        pendingQueuedAdditions: pendingAdds.map((c) => ({ commandId: c.id, ...c.payload })),
      };
    }

    case 'list_tasks': {
      const includeCompleted = Boolean(args.includeCompleted);
      const area = String(args.area || 'all');
      const result = { snapshotUpdatedAt: snapshotStore?.updatedAt || null };
      if (area === 'all' || area === 'promises') {
        let promises = Array.isArray(snap?.promises) ? [...snap.promises] : [];
        if (!includeCompleted) promises = promises.filter((p) => p.status === 'pending');
        result.promises = promises.slice(0, 30);
      }
      if (area === 'all' || area === 'restaurant') {
        let tasks = Array.isArray(snap?.restaurantTasks) ? [...snap.restaurantTasks] : [];
        if (!includeCompleted) tasks = tasks.filter((t) => !t.done);
        result.restaurantTasks = tasks.slice(0, 30);
      }
      return result;
    }

    case 'search_moodle_files': {
      const query = String(args.query || '').trim();
      const course = String(args.course || '').trim();
      const limit = Math.min(Math.max(Number(args.limit) || 8, 1), 20);
      if (!query) {
        const res = await fetchInternalJson(`${MOODLE_INTERNAL_URL}/moodle/files`);
        return { source: 'phoenix-moodle', ok: res.ok, ...(res.data || {}) };
      }
      const res = await fetchInternalJson(`${MOODLE_INTERNAL_URL}/moodle/search`, {
        method: 'POST',
        body: JSON.stringify({ query, course: course || undefined, limit }),
      });
      return { source: 'phoenix-moodle', ok: res.ok, ...(res.data || {}) };
    }

    case 'search_vault_media': {
      const query = String(args.query || '').trim();
      const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 25);
      const telegramRes = query
        ? await fetchInternalJson(`${TELEGRAM_INTERNAL_URL}/telegram/search`, {
            method: 'POST',
            body: JSON.stringify({ query, limit }),
          })
        : await fetchInternalJson(`${TELEGRAM_INTERNAL_URL}/media/items?limit=${limit}`);

      const qLower = query.toLowerCase();
      const dataCenter = (snap?.dataCenterItems || [])
        .filter(
          (i) =>
            !qLower ||
            String(i.title || '').toLowerCase().includes(qLower) ||
            String(i.summary || '').toLowerCase().includes(qLower)
        )
        .slice(0, limit);
      const recipes = (snap?.recipes || [])
        .filter(
          (r) =>
            !qLower ||
            String(r.title || '').toLowerCase().includes(qLower) ||
            String(r.notes || '').toLowerCase().includes(qLower)
        )
        .slice(0, limit);

      return {
        telegramMedia: telegramRes.ok ? telegramRes.data : { error: telegramRes.data?.error || 'Unavailable' },
        dataCenterItems: dataCenter,
        recipes,
      };
    }

    case 'add_deadline': {
      const title = String(args.title || '').trim();
      const date = String(args.date || '').trim();
      if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error('add_deadline requires title and date (YYYY-MM-DD).');
      }
      const validKinds = ['exam', 'worksheet', 'project', 'homework', 'announcement', 'event'];
      const kind = validKinds.includes(args.kind) ? args.kind : 'exam';
      const cmd = enqueueCommand('add_deadline', {
        title,
        date,
        time: args.time ? String(args.time).trim() : undefined,
        moduleTitle: args.moduleTitle ? String(args.moduleTitle).trim() : undefined,
        kind,
        notes: args.notes ? String(args.notes).trim() : undefined,
      });
      return {
        queued: true,
        commandId: cmd.id,
        message: `Queued deadline "${title}" (${kind}) for ${date}. It will apply automatically the next time Project Phoenix opens or syncs.`,
      };
    }

    case 'update_deadline': {
      if (!args.id && !args.matchTitle) {
        throw new Error('update_deadline requires either id or matchTitle.');
      }
      const cmd = enqueueCommand('update_deadline', {
        id: args.id ? String(args.id).trim() : undefined,
        matchTitle: args.matchTitle ? String(args.matchTitle).trim() : undefined,
        title: args.title ? String(args.title).trim() : undefined,
        date: args.date ? String(args.date).trim() : undefined,
        time: args.time ? String(args.time).trim() : undefined,
        completed: typeof args.completed === 'boolean' ? args.completed : undefined,
        notes: typeof args.notes === 'string' ? args.notes.trim() : undefined,
      });
      return { queued: true, commandId: cmd.id, message: 'Queued deadline update for Project Phoenix sync.' };
    }

    case 'add_task': {
      const title = String(args.title || '').trim();
      if (!title) throw new Error('add_task requires title.');
      const target = args.target === 'restaurant' ? 'restaurant' : 'promise';
      const cmd = enqueueCommand('add_task', {
        title,
        target,
        date: String(args.date || todayIso()).slice(0, 10),
        category: args.category || 'townhall',
        area: args.area || 'ops',
        notes: args.notes ? String(args.notes).trim() : undefined,
      });
      return {
        queued: true,
        commandId: cmd.id,
        message: `Queued ${target === 'restaurant' ? 'Restaurant HQ task' : 'Daily Promise'}: "${title}".`,
      };
    }

    case 'complete_task': {
      if (!args.id && !args.matchTitle) {
        throw new Error('complete_task requires either id or matchTitle.');
      }
      const cmd = enqueueCommand('complete_task', {
        id: args.id ? String(args.id).trim() : undefined,
        matchTitle: args.matchTitle ? String(args.matchTitle).trim() : undefined,
        target: args.target || undefined,
        completed: typeof args.completed === 'boolean' ? args.completed : true,
      });
      return { queued: true, commandId: cmd.id, message: 'Queued task completion for Project Phoenix sync.' };
    }

    case 'log_meal': {
      const mealName = String(args.name || '').trim();
      const calories = Number(args.calories);
      if (!mealName || !Number.isFinite(calories) || calories < 0) {
        throw new Error('log_meal requires name and non-negative numeric calories.');
      }
      const validMeals = ['breakfast', 'lunch', 'dinner', 'snack'];
      const cmd = enqueueCommand('log_meal', {
        name: mealName,
        meal: validMeals.includes(args.meal) ? args.meal : 'lunch',
        date: String(args.date || todayIso()).slice(0, 10),
        calories: Math.round(calories),
        protein: Math.max(0, Math.round(Number(args.protein) || 0)),
        carbs: Math.max(0, Math.round(Number(args.carbs) || 0)),
        fat: Math.max(0, Math.round(Number(args.fat) || 0)),
      });
      return { queued: true, commandId: cmd.id, message: `Queued meal "${mealName}" (${Math.round(calories)} kcal).` };
    }

    case 'log_workout': {
      const title = String(args.title || '').trim();
      if (!title) throw new Error('log_workout requires title.');
      const cmd = enqueueCommand('log_workout', {
        title,
        date: String(args.date || todayIso()).slice(0, 10),
        durationMinutes: Math.max(1, Math.round(Number(args.durationMinutes) || 45)),
        notes: args.notes ? String(args.notes).trim() : '',
      });
      return { queued: true, commandId: cmd.id, message: `Queued workout "${title}".` };
    }

    case 'save_reel_link': {
      const title = String(args.title || '').trim();
      const url = String(args.url || '').trim();
      if (!title || !/^https?:\/\//i.test(url)) {
        throw new Error('save_reel_link requires title and an http(s) url.');
      }
      const destination = args.destination === 'kitchen' ? 'kitchen' : 'datacenter';
      const cmd = enqueueCommand('save_reel_link', {
        title,
        url,
        destination,
        category: args.category || 'tool',
        summary: args.summary ? String(args.summary).trim() : '',
      });
      return { queued: true, commandId: cmd.id, message: `Queued link "${title}" for ${destination}.` };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// ---- JSON-RPC 2.0 MCP Handler ----

async function handleJsonRpcMessage(msg) {
  if (!msg || typeof msg !== 'object') {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }
  const { id, method, params } = msg;

  // Notifications have no id
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  try {
    if (method === 'initialize') {
      const requestedVersion = typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2025-03-26';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: requestedVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: 'project-phoenix',
            title: 'Project Phoenix',
            version: '1.0.0',
            icons: [
              {
                src: 'https://dragofreeze2.github.io/project-phoenix/icons/icon-192.png',
                mimeType: 'image/png',
                sizes: ['192x192'],
              },
              {
                src: 'https://dragofreeze2.github.io/project-phoenix/icons/icon-512.png',
                mimeType: 'image/png',
                sizes: ['512x512'],
              },
            ],
          },
        },
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
    }

    if (method === 'tools/call') {
      const toolName = String(params?.name || '');
      const toolArgs = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      try {
        const result = await executeTool(toolName, toolArgs);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            isError: false,
          },
        };
      } catch (toolErr) {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `Error: ${toolErr instanceof Error ? toolErr.message : String(toolErr)}` }],
            isError: true,
          },
        };
      }
    }

    if (method === 'resources/list') {
      return { jsonrpc: '2.0', id, result: { resources: [] } };
    }

    if (method === 'prompts/list') {
      return { jsonrpc: '2.0', id, result: { prompts: [] } };
    }

    return {
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
    };
  }
}

// ---- HTTP Server ----

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const safeLogPath = pathname.includes('/mcp/k/')
      ? pathname.replace(/\/mcp\/k\/[^/?#]+/, '/mcp/k/<redacted>')
      : pathname;
    console.log(`[phoenix-mcp] ${req.method} ${safeLogPath}`);

    if (req.method === 'OPTIONS') {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    const origin = getPublicOrigin(req);

    // ---- OAuth 2.1 Discovery Metadata (scoped to /mcp only so /mcp/k/<token> skips OAuth) ----
    if (
      req.method === 'GET' &&
      (pathname === '/.well-known/oauth-protected-resource/mcp' ||
        pathname === '/mcp/.well-known/oauth-protected-resource')
    ) {
      sendJson(res, 200, {
        resource: `${origin}/mcp`,
        authorization_servers: [`${origin}/mcp`],
        bearer_methods_supported: ['header'],
        scopes_supported: ['phoenix:read', 'phoenix:write'],
      });
      return;
    }

    if (
      req.method === 'GET' &&
      (pathname === '/.well-known/oauth-authorization-server/mcp' ||
        pathname === '/mcp/.well-known/oauth-authorization-server')
    ) {
      sendJson(res, 200, {
        issuer: `${origin}/mcp`,
        authorization_endpoint: `${origin}/mcp/oauth/authorize`,
        token_endpoint: `${origin}/mcp/oauth/token`,
        registration_endpoint: `${origin}/mcp/oauth/register`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256', 'plain'],
        token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic', 'none'],
        scopes_supported: ['phoenix:read', 'phoenix:write'],
      });
      return;
    }

    // ---- OAuth 2.1 Dynamic Client Registration ----
    if (req.method === 'POST' && pathname === '/mcp/oauth/register') {
      const body = await readJsonBody(req, 32 * 1024);
      const authMethod = String(body.token_endpoint_auth_method || 'client_secret_post');
      const isPublic = authMethod === 'none';
      const clientId = `dcr_${randomToken(12)}`;
      const clientSecret = isPublic ? '' : randomToken(24);
      const record = {
        client_id: clientId,
        client_secret: clientSecret,
        client_name: String(body.client_name || 'MCP Client').slice(0, 100),
        redirect_uris: Array.isArray(body.redirect_uris) ? body.redirect_uris.slice(0, 10) : [],
        grant_types: Array.isArray(body.grant_types) && body.grant_types.length > 0 ? body.grant_types : ['authorization_code', 'refresh_token'],
        response_types: Array.isArray(body.response_types) && body.response_types.length > 0 ? body.response_types : ['code'],
        token_endpoint_auth_method: authMethod,
        createdAt: Date.now(),
      };
      oauthStore.clients[clientId] = record;
      saveOAuth();
      console.log(`[phoenix-mcp] DCR registered client=${clientId} auth_method=${authMethod} redirects=${record.redirect_uris.length}`);
      const dcrResp = {
        client_id: record.client_id,
        client_id_issued_at: Math.floor(record.createdAt / 1000),
        client_name: record.client_name,
        redirect_uris: record.redirect_uris,
        grant_types: record.grant_types,
        response_types: record.response_types,
        token_endpoint_auth_method: record.token_endpoint_auth_method,
      };
      if (!isPublic) {
        dcrResp.client_secret = record.client_secret;
        dcrResp.client_secret_expires_at = 0;
      }
      sendJson(res, 201, dcrResp);
      return;
    }

    // ---- OAuth 2.1 Authorization Screen ----
    if (req.method === 'GET' && pathname === '/mcp/oauth/authorize') {
      const clientId = url.searchParams.get('client_id') || '';
      const redirectUri = url.searchParams.get('redirect_uri') || '';
      const state = url.searchParams.get('state') || '';
      const codeChallenge = url.searchParams.get('code_challenge') || '';
      const codeChallengeMethod = url.searchParams.get('code_challenge_method') || 'S256';
      const scope = url.searchParams.get('scope') || 'phoenix:read phoenix:write';
      if (!redirectUri) {
        sendJson(res, 400, { error: 'invalid_request', error_description: 'Missing redirect_uri' });
        return;
      }
      sendHtml(
        res,
        200,
        renderAuthorizePage({ clientId, redirectUri, state, codeChallenge, codeChallengeMethod, scope })
      );
      return;
    }

    if (req.method === 'POST' && pathname === '/mcp/oauth/authorize') {
      const form = await readFormOrJsonBody(req);
      const clientId = String(form.client_id || '');
      const redirectUri = String(form.redirect_uri || '');
      const state = String(form.state || '');
      const codeChallenge = String(form.code_challenge || '');
      const codeChallengeMethod = String(form.code_challenge_method || 'S256');
      const scope = String(form.scope || 'phoenix:read phoenix:write');
      const providedToken = String(form.vps_token || '').trim();

      if (!redirectUri) {
        sendJson(res, 400, { error: 'invalid_request', error_description: 'Missing redirect_uri' });
        return;
      }
      if (!safeTokenEquals(providedToken, VPS_TOKEN)) {
        console.log(`[phoenix-mcp] OAuth authorize REJECTED (invalid VPS_TOKEN) client=${clientId}`);
        sendHtml(
          res,
          401,
          renderAuthorizePage({
            clientId,
            redirectUri,
            state,
            codeChallenge,
            codeChallengeMethod,
            scope,
            error: 'Invalid VPS_TOKEN. Please try again.',
          })
        );
        return;
      }

      const code = randomToken(24);
      authCodes.set(code, {
        clientId,
        redirectUri,
        codeChallenge,
        codeChallengeMethod,
        scope,
        expiresAt: Date.now() + AUTH_CODE_TTL_MS,
      });

      const target = new URL(redirectUri);
      target.searchParams.set('code', code);
      if (state) target.searchParams.set('state', state);
      console.log(`[phoenix-mcp] OAuth authorize APPROVED (302) client=${clientId} redirect_host=${target.host}`);
      res.writeHead(302, { Location: target.toString(), 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    // ---- OAuth 2.1 Token Endpoint ----
    if (req.method === 'POST' && pathname === '/mcp/oauth/token') {
      const body = await readFormOrJsonBody(req);
      let clientId = String(body.client_id || '');
      let clientSecret = String(body.client_secret || '');

      const authHeader = String(req.headers.authorization || '');
      if (authHeader.toLowerCase().startsWith('basic ')) {
        const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8');
        const idx = decoded.indexOf(':');
        if (idx >= 0) {
          clientId = clientId || decoded.slice(0, idx);
          clientSecret = clientSecret || decoded.slice(idx + 1);
        }
      }

      const grantType = String(body.grant_type || '');

      if (grantType === 'authorization_code') {
        const code = String(body.code || '');
        const rec = authCodes.get(code);
        authCodes.delete(code);

        if (!rec || rec.expiresAt < Date.now()) {
          sendJson(res, 400, { error: 'invalid_grant', error_description: 'Invalid or expired authorization code.' });
          return;
        }
        if (rec.clientId && clientId && rec.clientId !== clientId) {
          sendJson(res, 400, { error: 'invalid_grant', error_description: 'client_id mismatch.' });
          return;
        }
        const effectiveClientId = clientId || rec.clientId;
        if (effectiveClientId && !verifyClientCredentials(effectiveClientId, clientSecret)) {
          // Allow public PKCE clients if code_challenge was used
          if (!rec.codeChallenge) {
            sendJson(res, 401, { error: 'invalid_client', error_description: 'Invalid client credentials.' });
            return;
          }
        }
        if (rec.codeChallenge) {
          const verifier = String(body.code_verifier || '');
          const computed =
            rec.codeChallengeMethod === 'plain'
              ? verifier
              : crypto.createHash('sha256').update(verifier).digest('base64url');
          if (!safeTokenEquals(computed, rec.codeChallenge)) {
            sendJson(res, 400, { error: 'invalid_grant', error_description: 'PKCE verification failed.' });
            return;
          }
        }

        const accessToken = `phx_at_${randomToken(28)}`;
        const refreshToken = `phx_rt_${randomToken(28)}`;
        oauthStore.tokens[accessToken] = {
          clientId: effectiveClientId,
          scope: rec.scope,
          expiresAt: Date.now() + ACCESS_TOKEN_TTL_SEC * 1000,
        };
        oauthStore.refreshTokens[refreshToken] = {
          clientId: effectiveClientId,
          scope: rec.scope,
          expiresAt: Date.now() + REFRESH_TOKEN_TTL_SEC * 1000,
        };
        saveOAuth();

        sendJson(
          res,
          200,
          {
            access_token: accessToken,
            token_type: 'Bearer',
            expires_in: ACCESS_TOKEN_TTL_SEC,
            refresh_token: refreshToken,
            scope: rec.scope,
          },
          { 'Cache-Control': 'no-store' }
        );
        return;
      }

      if (grantType === 'refresh_token') {
        const rt = String(body.refresh_token || '');
        const rec = oauthStore.refreshTokens?.[rt];
        if (!rec || rec.expiresAt < Date.now()) {
          sendJson(res, 400, { error: 'invalid_grant', error_description: 'Invalid or expired refresh_token.' });
          return;
        }
        const accessToken = `phx_at_${randomToken(28)}`;
        oauthStore.tokens[accessToken] = {
          clientId: rec.clientId,
          scope: rec.scope,
          expiresAt: Date.now() + ACCESS_TOKEN_TTL_SEC * 1000,
        };
        saveOAuth();
        sendJson(
          res,
          200,
          {
            access_token: accessToken,
            token_type: 'Bearer',
            expires_in: ACCESS_TOKEN_TTL_SEC,
            refresh_token: rt,
            scope: rec.scope,
          },
          { 'Cache-Control': 'no-store' }
        );
        return;
      }

      sendJson(res, 400, { error: 'unsupported_grant_type' });
      return;
    }

    // ---- Health Check ----
    if (req.method === 'GET' && pathname === '/mcp/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'phoenix-mcp',
        uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
        hasSnapshot: Boolean(snapshotStore),
        snapshotUpdatedAt: snapshotStore?.updatedAt || null,
        pendingCommands: commandsStore.filter((c) => c.status === 'pending').length,
        toolsCount: MCP_TOOLS.length,
      });
      return;
    }

    // ---- PWA Sync Endpoints (VPS_TOKEN required) ----
    if (pathname.startsWith('/mcp/sync/')) {
      if (!isVpsTokenAuthorized(req)) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: valid VPS_TOKEN required.' });
        return;
      }

      if (req.method === 'POST' && pathname === '/mcp/sync/snapshot') {
        const body = await readJsonBody(req, MAX_BODY_BYTES);
        if (!body || typeof body.snapshot !== 'object') {
          sendJson(res, 400, { ok: false, error: 'Missing snapshot object.' });
          return;
        }
        const updatedAt = new Date().toISOString();
        saveSnapshot({ updatedAt, snapshot: body.snapshot });
        sendJson(res, 200, {
          ok: true,
          updatedAt,
          pendingCommands: commandsStore.filter((c) => c.status === 'pending').length,
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/mcp/sync/commands') {
        const statusFilter = url.searchParams.get('status') || 'pending';
        const items =
          statusFilter === 'all'
            ? commandsStore.slice(-50)
            : commandsStore.filter((c) => c.status === statusFilter);
        sendJson(res, 200, { ok: true, commands: items });
        return;
      }

      if (req.method === 'POST' && pathname === '/mcp/sync/commands/ack') {
        const body = await readJsonBody(req, 64 * 1024);
        const ids = Array.isArray(body.ids) ? new Set(body.ids.map(String)) : new Set();
        const nextStatus = body.status === 'rejected' ? 'rejected' : 'applied';
        let updated = 0;
        for (const cmd of commandsStore) {
          if (ids.has(cmd.id) && cmd.status === 'pending') {
            cmd.status = nextStatus;
            cmd.ackedAt = new Date().toISOString();
            updated += 1;
          }
        }
        if (updated > 0) saveCommands();
        sendJson(res, 200, { ok: true, updated });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Unknown sync endpoint.' });
      return;
    }

    // ---- REST Mirror (for Gemini Tasks Skills / curl) ----
    if (pathname.startsWith('/mcp/api/')) {
      if (!requireMcpAuth(req, res)) return;

      if (req.method === 'GET' && pathname === '/mcp/api/tools') {
        sendJson(res, 200, { ok: true, tools: MCP_TOOLS });
        return;
      }

      if (req.method === 'GET' && pathname === '/mcp/api/summary') {
        const data = await executeTool('get_daily_summary', {
          date: url.searchParams.get('date') || undefined,
        });
        sendJson(res, 200, { ok: true, data });
        return;
      }

      if (req.method === 'POST' && pathname === '/mcp/api/call') {
        const body = await readJsonBody(req, 128 * 1024);
        const tool = String(body.tool || '').trim();
        const toolArgs = body.arguments && typeof body.arguments === 'object' ? body.arguments : {};
        const data = await executeTool(tool, toolArgs);
        sendJson(res, 200, { ok: true, tool, data });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Unknown MCP REST endpoint.' });
      return;
    }

    // ---- MCP Streamable HTTP Endpoint (/mcp and no-OAuth capability URL /mcp/k/<VPS_TOKEN>) ----
    const isCapabilityMcp = pathname.startsWith('/mcp/k/');
    if (pathname === '/mcp' || isCapabilityMcp) {
      if (isCapabilityMcp) {
        const pathToken = decodeURIComponent(pathname.slice('/mcp/k/'.length));
        if (!safeTokenEquals(pathToken, VPS_TOKEN)) {
          sendJson(res, 403, { ok: false, error: 'Forbidden' });
          return;
        }
      } else {
        if (!requireMcpAuth(req, res)) return;
      }

      if (req.method === 'DELETE') {
        setCorsHeaders(res);
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method === 'HEAD') {
        setCorsHeaders(res);
        res.writeHead(200);
        res.end();
        return;
      }

      if (req.method === 'GET') {
        sendJson(res, 405, {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32000, message: 'Use POST for Streamable HTTP JSON-RPC requests.' },
        });
        return;
      }

      if (req.method === 'POST') {
        const payload = await readJsonBody(req, 256 * 1024);
        const sessionId = String(req.headers['mcp-session-id'] || randomToken(16));

        if (Array.isArray(payload)) {
          console.log(`[phoenix-mcp] RPC batch (${payload.length}): ${payload.map((m) => m?.method).join(', ')}`);
          const responses = [];
          for (const item of payload) {
            const out = await handleJsonRpcMessage(item);
            if (out) responses.push(out);
          }
          if (responses.length === 0) {
            setCorsHeaders(res);
            res.writeHead(202, { 'Mcp-Session-Id': sessionId });
            res.end();
            return;
          }
          sendJson(res, 200, responses, { 'Mcp-Session-Id': sessionId });
          return;
        }

        console.log(`[phoenix-mcp] RPC method=${payload?.method || 'unknown'}`);
        const response = await handleJsonRpcMessage(payload);
        if (!response) {
          setCorsHeaders(res);
          res.writeHead(202, { 'Mcp-Session-Id': sessionId });
          res.end();
          return;
        }
        sendJson(res, 200, response, { 'Mcp-Session-Id': sessionId });
        return;
      }
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    console.error('[phoenix-mcp] Request error:', err);
    sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : 'Internal server error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[phoenix-mcp] Listening on :${PORT} (data: ${DATA_DIR}, tools: ${MCP_TOOLS.length})`);
});
