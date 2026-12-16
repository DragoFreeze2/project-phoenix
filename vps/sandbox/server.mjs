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

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request body too large (max 128 KB).'));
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
      uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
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
