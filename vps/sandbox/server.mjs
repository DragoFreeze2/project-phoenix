import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';

const PORT = Number(process.env.PORT || 8787);
const VPS_TOKEN = (process.env.VPS_TOKEN || '').trim();
const MAX_BODY_BYTES = 128 * 1024;
const MAX_OUTPUT_BYTES = 12 * 1024;
const DEFAULT_TIMEOUT_MS = 12_000;
const MAX_TIMEOUT_MS = 20_000;
const STARTED_AT = Date.now();

if (!VPS_TOKEN) {
  console.error('[phoenix-sandbox] FATAL: VPS_TOKEN env var is required.');
  process.exit(1);
}

const LANGUAGE_CONFIG = {
  python: {
    image: 'python:3.12-slim',
    memory: '256m',
    pids: '64',
    args: ['python3', '-'],
  },
  node: {
    image: 'node:22-alpine',
    memory: '256m',
    pids: '64',
    args: ['node', '-'],
  },
  bash: {
    image: 'alpine:3.20',
    memory: '128m',
    pids: '64',
    args: ['sh', '-s'],
  },
  java: {
    image: 'eclipse-temurin:21-jdk-alpine',
    memory: '384m',
    pids: '128',
    args: null, // handled dynamically to detect public class name
  },
};

function normalizeLanguage(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'py' || s === 'python3') return 'python';
  if (s === 'js' || s === 'javascript' || s === 'nodejs') return 'node';
  if (s === 'sh' || s === 'shell') return 'bash';
  if (s === 'python' || s === 'node' || s === 'bash' || s === 'java') return s;
  return null;
}

function safeTokenEquals(provided, expected) {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJson(res, status, data) {
  setCorsHeaders(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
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
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

function buildDockerArgs(language, code, containerName) {
  const cfg = LANGUAGE_CONFIG[language];
  const base = [
    'run',
    '--rm',
    '-i',
    '--name',
    containerName,
    '--network=none',
    `--memory=${cfg.memory}`,
    `--memory-swap=${cfg.memory}`,
    '--cpus=1',
    `--pids-limit=${cfg.pids}`,
    '--read-only',
    '--tmpfs',
    '/tmp:rw,nosuid,size=64m',
    '-e',
    'HOME=/tmp',
    '-e',
    'PYTHONDONTWRITEBYTECODE=1',
    cfg.image,
  ];

  if (language === 'java') {
    const match = code.match(/\bpublic\s+class\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
    const className = match ? match[1] : 'Main';
    const script = [
      `cat > /tmp/${className}.java`,
      `javac /tmp/${className}.java`,
      `java -Xmx256m -cp /tmp ${className}`,
    ].join(' && ');
    return [...base, 'sh', '-c', script];
  }

  return [...base, ...cfg.args];
}

function runInDockerSandbox({ language, code, timeoutMs }) {
  return new Promise((resolve) => {
    const start = Date.now();
    const clampedTimeout = Math.min(
      Math.max(Number(timeoutMs) || DEFAULT_TIMEOUT_MS, 1000),
      MAX_TIMEOUT_MS
    );
    const containerName = `phx-sbx-${crypto.randomBytes(6).toString('hex')}`;
    const dockerArgs = buildDockerArgs(language, code, containerName);

    const child = spawn('docker', dockerArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let stdoutTruncated = false;
    let stderrTruncated = false;
    let timedOut = false;
    let settled = false;

    const finish = (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: !timedOut && exitCode === 0,
        language,
        exitCode: exitCode ?? -1,
        stdout: stdoutTruncated ? `${stdout}\n...[stdout truncated]` : stdout,
        stderr: stderrTruncated ? `${stderr}\n...[stderr truncated]` : stderr,
        timedOut,
        durationMs: Date.now() - start,
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      execFile('docker', ['rm', '-f', containerName], () => {});
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      finish(124);
    }, clampedTimeout);

    child.stdout.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf8').slice(0, MAX_OUTPUT_BYTES - stdout.length);
      } else {
        stdoutTruncated = true;
      }
    });

    child.stderr.on('data', (chunk) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf8').slice(0, MAX_OUTPUT_BYTES - stderr.length);
      } else {
        stderrTruncated = true;
      }
    });

    child.on('error', (err) => {
      stderr += `\n${err.message}`;
      finish(1);
    });

    child.on('close', (codeVal) => {
      finish(codeVal);
    });

    child.stdin.on('error', () => {
      // ignore EPIPE if container exited early
    });
    child.stdin.end(code);
  });
}

const MAX_AI_BODY_BYTES = 512 * 1024;
const AI_JOB_TTL_MS = 15 * 60 * 1000;
const MAX_AI_JOBS = 24;
const aiJobs = new Map();

function pruneAiJobs() {
  const now = Date.now();
  for (const [id, job] of aiJobs.entries()) {
    if (now - job.updatedAt > AI_JOB_TTL_MS) {
      aiJobs.delete(id);
    }
  }
  while (aiJobs.size > MAX_AI_JOBS) {
    const oldestKey = aiJobs.keys().next().value;
    if (!oldestKey) break;
    aiJobs.delete(oldestKey);
  }
}

function extractThoughtSummaryServer(rawThought) {
  const trimmed = String(rawThought || '').trim();
  if (!trimmed) return '';
  const boldMatches = Array.from(trimmed.matchAll(/\*\*([^*\n]{2,120})\*\*/g));
  if (boldMatches.length > 0) {
    const latest = boldMatches[boldMatches.length - 1][1].replace(/\s+/g, ' ').trim();
    if (latest) return latest.length > 85 ? `${latest.slice(0, 82).trimEnd()}…` : latest;
  }
  const segments = trimmed
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[\s\-*#>`]+/, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 3);
  if (segments.length === 0) return '';
  const last = segments[segments.length - 1];
  return last.length > 85 ? `${last.slice(0, 82).trimEnd()}…` : last;
}

async function runGeminiJobAsync(job, { model, payload, apiKey, timeoutMs }) {
  const safeModel = String(model || 'gemini-3.5-flash-lite').replace(/[^a-zA-Z0-9._-]/g, '');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:streamGenerateContent?alt=sse`;
  const maxMs = Math.min(Math.max(Number(timeoutMs) || 35_000, 8_000), 60_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), maxMs);

  let accumulatedThought = '';
  const functionCallParts = [];

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => res.statusText);
      job.status = 'error';
      job.httpStatus = res.status;
      job.error = errTxt.slice(0, 260) || `HTTP ${res.status}`;
      job.updatedAt = Date.now();
      return;
    }

    const processLine = (rawLine) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') return;
      let parsed;
      try {
        parsed = JSON.parse(dataStr);
      } catch {
        return;
      }
      const parts = parsed?.candidates?.[0]?.content?.parts;
      if (!Array.isArray(parts)) return;
      for (const part of parts) {
        if (!part || typeof part !== 'object') continue;
        if (part.thought === true && typeof part.text === 'string') {
          accumulatedThought += part.text;
          const summary = extractThoughtSummaryServer(accumulatedThought);
          if (summary) job.thought = summary;
        } else if (typeof part.text === 'string' && !part.thought) {
          job.text += part.text;
        } else if (part.functionCall && typeof part.functionCall === 'object') {
          functionCallParts.push(part);
        }
      }
      job.updatedAt = Date.now();
    };

    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const l of lines) processLine(l);
      }
      if (buffer.trim()) processLine(buffer);
    } else {
      const full = await res.text();
      for (const l of full.split('\n')) processLine(l);
    }

    const finalParts = [];
    if (job.text) finalParts.push({ text: job.text });
    for (const fc of functionCallParts) finalParts.push(fc);

    job.result = { candidates: [{ content: { parts: finalParts } }] };
    job.status = 'done';
    job.updatedAt = Date.now();
  } catch (err) {
    job.status = 'error';
    job.httpStatus = err && err.name === 'AbortError' ? 504 : 502;
    job.error =
      err && err.name === 'AbortError'
        ? `${safeModel} timed out on VPS`
        : err instanceof Error
          ? err.message
          : 'VPS relay error';
    job.updatedAt = Date.now();
  } finally {
    clearTimeout(timer);
  }
}

function isAuthorized(req) {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return Boolean(token) && safeTokenEquals(token, VPS_TOKEN);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      service: 'phoenix-vps-sandbox',
      languages: Object.keys(LANGUAGE_CONFIG),
      aiRelay: true,
      uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/ai/jobs') {
    if (!isAuthorized(req)) {
      sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid or missing VPS token.' });
      return;
    }
    let body;
    try {
      body = await readJsonBody(req, MAX_AI_BODY_BYTES);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Bad request' });
      return;
    }
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const model = typeof body.model === 'string' ? body.model.trim() : '';
    const payload = body.payload && typeof body.payload === 'object' ? body.payload : null;
    if (!apiKey || !model || !payload) {
      sendJson(res, 400, { ok: false, error: 'Missing apiKey, model, or payload.' });
      return;
    }
    pruneAiJobs();
    const id = crypto.randomBytes(10).toString('hex');
    const now = Date.now();
    const job = {
      id,
      model,
      status: 'running',
      thought: '',
      text: '',
      result: null,
      error: '',
      httpStatus: 200,
      createdAt: now,
      updatedAt: now,
    };
    aiJobs.set(id, job);
    void runGeminiJobAsync(job, { model, payload, apiKey, timeoutMs: body.timeoutMs });
    sendJson(res, 202, { ok: true, id, status: 'running' });
    return;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/ai/jobs/')) {
    if (!isAuthorized(req)) {
      sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid or missing VPS token.' });
      return;
    }
    pruneAiJobs();
    const id = url.pathname.slice('/ai/jobs/'.length).trim();
    const job = aiJobs.get(id);
    if (!job) {
      sendJson(res, 404, { ok: false, error: 'Job not found or expired.' });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      id: job.id,
      model: job.model,
      status: job.status,
      thought: job.thought,
      text: job.text,
      result: job.status === 'done' ? job.result : null,
      error: job.error,
      httpStatus: job.httpStatus,
      updatedAt: job.updatedAt,
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/sandbox/run') {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !safeTokenEquals(token, VPS_TOKEN)) {
      sendJson(res, 401, { ok: false, error: 'Unauthorized: invalid or missing VPS token.' });
      return;
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : 'Bad request' });
      return;
    }

    const language = normalizeLanguage(body.language);
    if (!language) {
      sendJson(res, 400, {
        ok: false,
        error: 'Unsupported language. Use one of: python, node, bash, java.',
      });
      return;
    }

    const code = typeof body.code === 'string' ? body.code : '';
    if (!code.trim()) {
      sendJson(res, 400, { ok: false, error: 'Missing code to execute.' });
      return;
    }

    const result = await runInDockerSandbox({
      language,
      code,
      timeoutMs: body.timeoutMs,
    });
    sendJson(res, 200, result);
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[phoenix-sandbox] Listening on :${PORT} (languages: ${Object.keys(LANGUAGE_CONFIG).join(', ')})`);
});
