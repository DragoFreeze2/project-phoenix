/**
 * Project Phoenix — Zero-Dependency Cloudflare Worker for Web Push Prayer Notifications
 *
 * Pure Web Crypto API (crypto.subtle) implementation:
 *   - VAPID ES256 JWT signing (RFC 8292)
 *   - RFC 8291 + RFC 8188 `aes128gcm` payload encryption (ECDH P-256 + HKDF-SHA-256 + AES-128-GCM)
 *   - Compatible with Apple APNs (web.push.apple.com), Chrome FCM, and Firefox Autopush
 *
 * Expected Environment Bindings:
 *   - env.VAPID_PUBLIC_KEY  : 65-byte uncompressed P-256 public key (base64url)
 *   - env.VAPID_PRIVATE_KEY : 32-byte P-256 private scalar `d` (base64url, store as secret!)
 *   - env.VAPID_SUBJECT     : Optional mailto:/https: contact URI
 *   - env.PHOENIX_KV        : Cloudflare KV Namespace binding
 *   - env.MOODLE_ICS_URL    : Optional private Moodle iCalendar (.ics) subscription URL secret
 */

const DEFAULT_VAPID_SUBJECT = 'mailto:phoenix@dragofreeze2.github.io';
const DEFAULT_VAPID_PUBLIC_KEY =
  'BI2zSMuq17UQItZExqmBF3E9iu_Auwf4H1zE4_kA7V3fomZvjo0bzrhvgUntT1hLWEFvzlGiGpJ56K9RxuGCqO8';

function getVapidPublicKey(env) {
  return (env && typeof env.VAPID_PUBLIC_KEY === 'string' && env.VAPID_PUBLIC_KEY.trim()) || DEFAULT_VAPID_PUBLIC_KEY;
}
const SUBSCRIPTION_KV_KEY = 'phoenix:sub:default';
const HEALTH_KV_KEY = 'phoenix:health:v1';
const HEALTH_MAX_DAYS = 30;
const SENT_TTL_SECONDS = 300;
const VAPID_EXPIRY_SECONDS = 12 * 3600;
const RECORD_SIZE = 4096;

const MOODLE_USERID_KV_KEY = 'moodle:userid';
const MOODLE_SEEN_BELL_KV_KEY = 'moodle:seen_bell';
const MOODLE_SEEN_ITEMS_KV_KEY = 'moodle:seen_items';
const MOODLE_RECENT_ALERTS_KV_KEY = 'moodle:recent_alerts';
const MOODLE_ALERT_TTL_SECONDS = 7 * 24 * 3600;
const MOODLE_MAX_PUSHES_PER_CYCLE = 3;
const MOODLE_MAX_SEEN_BELL = 100;
const MOODLE_MAX_SEEN_ITEMS = 500;
const MOODLE_MAX_RECENT_ALERTS = 20;
const MOODLE_DEADLINE_REMINDED_KV_KEY = 'moodle:deadline_reminded_v1';
const MOODLE_DEADLINE_PRUNE_MS = 7 * 24 * 3600_000;
const MOODLE_DEADLINE_24H_MIN_MS = 20 * 3600_000;
const MOODLE_DEADLINE_24H_MAX_MS = 26 * 3600_000;
const MOODLE_DEADLINE_2H_MIN_MS = 30 * 60_000;
const MOODLE_DEADLINE_2H_MAX_MS = 2.5 * 3600_000;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const textEncoder = new TextEncoder();

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

function base64UrlDecode(str) {
  const normalized = str.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padding = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padding);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function base64UrlEncode(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function concatBytes(...arrays) {
  let totalLength = 0;
  for (const arr of arrays) {
    totalLength += arr.length;
  }
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const arr of arrays) {
    result.set(arr, offset);
    offset += arr.length;
  }
  return result;
}

async function hmacSha256(keyBytes, dataBytes) {
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', hmacKey, dataBytes);
  return new Uint8Array(signature);
}

/**
 * Generates the RFC 8292 VAPID Authorization header (`vapid t=<jwt>, k=<publicKey>`).
 */
export async function createVapidAuthHeader(
  endpoint,
  vapidPublicKey,
  vapidPrivateKey,
  subject = DEFAULT_VAPID_SUBJECT
) {
  const pubBytes = base64UrlDecode(vapidPublicKey);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('VAPID_PUBLIC_KEY must be a 65-byte uncompressed P-256 point');
  }

  const privBytes = base64UrlDecode(vapidPrivateKey);
  if (privBytes.length !== 32) {
    throw new Error('VAPID_PRIVATE_KEY must be a 32-byte P-256 private scalar');
  }

  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: base64UrlEncode(pubBytes.subarray(1, 33)),
    y: base64UrlEncode(pubBytes.subarray(33, 65)),
    d: base64UrlEncode(privBytes),
  };

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const origin = new URL(endpoint).origin;
  const nowSeconds = Math.floor(Date.now() / 1000);

  const headerB64 = base64UrlEncode(textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadB64 = base64UrlEncode(
    textEncoder.encode(
      JSON.stringify({
        aud: origin,
        exp: nowSeconds + VAPID_EXPIRY_SECONDS,
        sub: subject || DEFAULT_VAPID_SUBJECT,
      })
    )
  );

  const signingInput = `${headerB64}.${payloadB64}`;
  // Web Crypto ECDSA returns 64-byte IEEE P1363 (r || s), matching JWT ES256 directly.
  const rawSignature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    textEncoder.encode(signingInput)
  );

  const jwt = `${signingInput}.${base64UrlEncode(rawSignature)}`;
  return `vapid t=${jwt}, k=${base64UrlEncode(pubBytes)}`;
}

/**
 * Encrypts a UTF-8 payload according to RFC 8291 (Web Push) and RFC 8188 (`aes128gcm`).
 */
export async function encryptWebPushPayload(subscription, payload) {
  if (!subscription || !subscription.keys || !subscription.keys.p256dh || !subscription.keys.auth) {
    throw new Error('Invalid push subscription: missing keys.p256dh or keys.auth');
  }

  const uaPublicBytes = base64UrlDecode(subscription.keys.p256dh);
  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Invalid subscription p256dh key: expected 65-byte uncompressed P-256 point');
  }

  const authSecret = base64UrlDecode(subscription.keys.auth);
  if (authSecret.length !== 16) {
    throw new Error('Invalid subscription auth secret: expected 16 bytes');
  }

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));
  const salt = crypto.getRandomValues(new Uint8Array(16));

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      asKeyPair.privateKey,
      256
    )
  );

  // RFC 8291 Section 3.3 Key Derivation
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(
    textEncoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );
  const ikm = await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([0x01])));

  // RFC 8188 Section 2.2 & 2.3 Content Encryption Key and Nonce
  const prk = await hmacSha256(salt, ikm);
  const cek = (
    await hmacSha256(prk, concatBytes(textEncoder.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([0x01])))
  ).subarray(0, 16);
  const nonce = (
    await hmacSha256(prk, concatBytes(textEncoder.encode('Content-Encoding: nonce\0'), new Uint8Array([0x01])))
  ).subarray(0, 12);

  const plaintextBytes = typeof payload === 'string'
    ? textEncoder.encode(payload)
    : textEncoder.encode(JSON.stringify(payload));

  // Append RFC 8188 final record padding delimiter (0x02)
  const paddedPlaintext = concatBytes(plaintextBytes, new Uint8Array([0x02]));

  const cekKey = await crypto.subtle.importKey(
    'raw',
    cek,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, tagLength: 128 },
      cekKey,
      paddedPlaintext
    )
  );

  // RFC 8188 Header: salt (16B) || rs=4096 (4B BE) || idlen=65 (1B) || keyid/as_public (65B)
  const header = new Uint8Array(16 + 4 + 1 + asPublicBytes.length);
  header.set(salt, 0);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(16, RECORD_SIZE, false);
  header[20] = asPublicBytes.length;
  header.set(asPublicBytes, 21);

  return concatBytes(header, ciphertext);
}

/**
 * Encrypts and sends a Web Push message to a subscriber's push endpoint.
 */
export async function sendWebPush(subscription, payloadObj, env) {
  if (!subscription || !subscription.endpoint) {
    throw new Error('Invalid push subscription: missing endpoint');
  }
  const vapidPublicKey = getVapidPublicKey(env);
  if (!vapidPublicKey || !env.VAPID_PRIVATE_KEY) {
    throw new Error('Missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY');
  }

  const subject = env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT;
  const [authorization, body] = await Promise.all([
    createVapidAuthHeader(subscription.endpoint, vapidPublicKey, env.VAPID_PRIVATE_KEY, subject),
    encryptWebPushPayload(subscription, JSON.stringify(payloadObj)),
  ]);

  return fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      TTL: String(SENT_TTL_SECONDS),
      Urgency: 'high',
      Authorization: authorization,
    },
    body,
  });
}

async function readStoredState(kv) {
  const raw = await kv.get(SUBSCRIPTION_KV_KEY);
  if (!raw) return null;
  return JSON.parse(raw);
}

async function handleSubscribe(request, env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request body' }, 400);
  }

  const subscription = body && body.subscription;
  if (
    !subscription ||
    typeof subscription.endpoint !== 'string' ||
    !subscription.keys ||
    typeof subscription.keys.p256dh !== 'string' ||
    typeof subscription.keys.auth !== 'string'
  ) {
    return jsonResponse(
      { ok: false, error: 'Body must include valid subscription { endpoint, keys: { p256dh, auth } }' },
      400
    );
  }

  const events = Array.isArray(body.events)
    ? body.events.filter(
        (ev) => ev && typeof ev.id === 'string' && typeof ev.fireAtMs === 'number' && Number.isFinite(ev.fireAtMs)
      )
    : [];

  await env.PHOENIX_KV.put(
    SUBSCRIPTION_KV_KEY,
    JSON.stringify({
      subscription,
      events,
      updatedAt: Date.now(),
    })
  );

  return jsonResponse({ ok: true, eventCount: events.length });
}

async function handleTest(request, env) {
  if (!getVapidPublicKey(env) || !env.VAPID_PRIVATE_KEY) {
    return jsonResponse({ ok: false, error: 'VAPID keys are not configured' }, 500);
  }

  let body = null;
  const rawText = await request.text();
  if (rawText.trim().length > 0) {
    try {
      body = JSON.parse(rawText);
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON request body' }, 400);
    }
  }

  let subscription = body && body.subscription ? body.subscription : null;
  if (!subscription) {
    if (!env.PHOENIX_KV) {
      return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
    }
    const stored = await readStoredState(env.PHOENIX_KV);
    subscription = stored && stored.subscription ? stored.subscription : null;
  }

  if (!subscription) {
    return jsonResponse({ ok: false, error: 'No subscription found in body or PHOENIX_KV' }, 404);
  }

  try {
    const pushRes = await sendWebPush(
      subscription,
      {
        title: 'Project Phoenix',
        body: 'Prayer push notifications are live on your iPhone!',
        tag: 'phoenix-test',
      },
      env
    );

    return jsonResponse({
      ok: pushRes.ok,
      status: pushRes.status,
      statusText: pushRes.statusText,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        status: 500,
        statusText: err instanceof Error ? err.message : 'Push delivery failed',
      },
      500
    );
  }
}

function extractHealthTokens(value, out = []) {
  if (typeof value === 'number') {
    if (Number.isFinite(value)) {
      out.push(value);
    }
    return out;
  }
  if (typeof value === 'string') {
    const matches = value.match(/-?\d+(?:,\d{3})*(?:\.\d+)?/g);
    if (matches) {
      for (const token of matches) {
        const parsed = Number(token.replace(/,/g, ''));
        if (Number.isFinite(parsed)) {
          out.push(parsed);
        }
      }
    }
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      extractHealthTokens(item, out);
    }
    return out;
  }
  return out;
}

export function parseHealthNumber(value, { sumList = false, isPercent = false } = {}) {
  const nums = extractHealthTokens(value);
  if (nums.length === 0) return undefined;

  let val = sumList ? nums.reduce((acc, n) => acc + n, 0) : nums[nums.length - 1];
  if (!Number.isFinite(val)) return undefined;

  if (isPercent && val > 0 && val < 1) {
    val = Math.round(val * 1_000_000) / 10_000;
  }

  return val;
}

function appendBodyField(target, key, val) {
  if (!key) return;
  if (Object.prototype.hasOwnProperty.call(target, key)) {
    target[key] = Array.isArray(target[key]) ? [...target[key], val] : [target[key], val];
  } else {
    target[key] = val;
  }
}

async function parseHealthRequestBody(request) {
  const url = new URL(request.url);
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  let body = {};

  if (contentType.includes('multipart/form-data')) {
    try {
      const formData = await request.formData();
      for (const [k, v] of formData.entries()) {
        if (typeof v === 'string') {
          appendBodyField(body, k, v);
        }
      }
    } catch {
      return { ok: false, error: 'Invalid multipart form request body' };
    }
  } else {
    const rawText = await request.text();
    const trimmed = rawText.trim();

    if (trimmed.length > 0) {
      if (contentType.includes('application/x-www-form-urlencoded')) {
        const params = new URLSearchParams(trimmed);
        for (const [k, v] of params.entries()) {
          appendBodyField(body, k, v);
        }
      } else {
        try {
          const parsed = JSON.parse(trimmed);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return { ok: false, error: 'Body must be a JSON object' };
          }
          body = parsed;
        } catch {
          if (trimmed.includes('=')) {
            const params = new URLSearchParams(trimmed);
            for (const [k, v] of params.entries()) {
              appendBodyField(body, k, v);
            }
          } else {
            return { ok: false, error: 'Invalid JSON request body' };
          }
        }
      }
    }
  }

  for (const [k, v] of url.searchParams.entries()) {
    if (body[k] === undefined || body[k] === null || body[k] === '') {
      appendBodyField(body, k, v);
    }
  }

  return { ok: true, body };
}

function normalizeHealthDate(rawDate) {
  if (typeof rawDate === 'string') {
    const trimmed = rawDate.trim();
    const match = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(trimmed);
    if (match) {
      return `${match[1]}-${match[2]}-${match[3]}`;
    }
  }
  return new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
}

async function readStoredHealth(kv) {
  const raw = await kv.get(HEALTH_KV_KEY);
  if (!raw) return { updatedAt: 0, days: {} };
  try {
    const parsed = JSON.parse(raw);
    const days = parsed && typeof parsed.days === 'object' && !Array.isArray(parsed.days) ? parsed.days : {};
    const updatedAt =
      parsed && typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
        ? parsed.updatedAt
        : 0;
    return { updatedAt, days };
  } catch {
    return { updatedAt: 0, days: {} };
  }
}

export async function handleHealthPost(request, env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }

  const parsedBody = await parseHealthRequestBody(request);
  if (!parsedBody.ok) {
    return jsonResponse({ ok: false, error: parsedBody.error }, 400);
  }

  const body = parsedBody.body;
  const receivedKeys = Object.keys(body);

  const date = normalizeHealthDate(body.date);
  const rawSteps = parseHealthNumber(body.steps, { sumList: true });
  const rawWeight = parseHealthNumber(body.weightKg) ?? parseHealthNumber(body.weight);
  const rawBodyFat =
    parseHealthNumber(body.bodyFatPct, { isPercent: true }) ??
    parseHealthNumber(body.bodyFat, { isPercent: true }) ??
    parseHealthNumber(body.bf, { isPercent: true });
  const rawActiveKcal =
    parseHealthNumber(body.activeKcal, { sumList: true }) ??
    parseHealthNumber(body.calories, { sumList: true });

  const steps = rawSteps !== undefined && rawSteps >= 0 ? Math.round(rawSteps) : undefined;
  const weightKg = rawWeight !== undefined && rawWeight > 0 ? Math.round(rawWeight * 100) / 100 : undefined;
  const bodyFatPct = rawBodyFat !== undefined && rawBodyFat > 0 ? Math.round(rawBodyFat * 100) / 100 : undefined;
  const activeKcal = rawActiveKcal !== undefined && rawActiveKcal >= 0 ? Math.round(rawActiveKcal) : undefined;

  const existing = await readStoredHealth(env.PHOENIX_KV);
  const prevDay =
    existing.days[date] && typeof existing.days[date] === 'object' && !Array.isArray(existing.days[date])
      ? existing.days[date]
      : {};

  const now = Date.now();
  const saved = {
    ...prevDay,
    date,
    ...(steps !== undefined ? { steps } : {}),
    ...(weightKg !== undefined ? { weightKg } : {}),
    ...(bodyFatPct !== undefined ? { bodyFatPct } : {}),
    ...(activeKcal !== undefined ? { activeKcal } : {}),
    updatedAt: now,
  };

  const mergedDays = {
    ...existing.days,
    [date]: saved,
  };

  const recentKeys = Object.keys(mergedDays)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, HEALTH_MAX_DAYS);
  const trimmedDays = {};
  for (const key of recentKeys) {
    trimmedDays[key] = mergedDays[key];
  }

  await env.PHOENIX_KV.put(
    HEALTH_KV_KEY,
    JSON.stringify({
      updatedAt: now,
      days: trimmedDays,
    })
  );

  return jsonResponse({ ok: true, date, saved, receivedKeys });
}

async function handleHealthGet(env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }

  const stored = await readStoredHealth(env.PHOENIX_KV);
  return jsonResponse({
    ok: true,
    updatedAt: stored.updatedAt,
    days: stored.days,
  });
}

const BAGHDAD_OFFSET_MS = 3 * 3600_000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function unescapeIcalText(value) {
  if (!value) return '';
  return value.replace(/\\([nN,;\\])/g, (_, ch) => (ch === 'n' || ch === 'N' ? '\n' : ch));
}

function parseIcalDateTime(rawValue) {
  if (!rawValue) return null;
  const trimmed = rawValue.trim();

  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    return {
      date: `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`,
      time: undefined,
    };
  }

  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i.exec(trimmed);
  if (!dateTime) return null;

  const year = Number(dateTime[1]);
  const month = Number(dateTime[2]);
  const day = Number(dateTime[3]);
  const hour = Number(dateTime[4]);
  const minute = Number(dateTime[5]);
  const second = dateTime[6] ? Number(dateTime[6]) : 0;
  const isUtc = Boolean(dateTime[7]);

  if (isUtc) {
    const shifted = new Date(Date.UTC(year, month - 1, day, hour, minute, second) + BAGHDAD_OFFSET_MS);
    return {
      date: `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`,
      time: `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`,
    };
  }

  return {
    date: `${dateTime[1]}-${dateTime[2]}-${dateTime[3]}`,
    time: `${dateTime[4]}:${dateTime[5]}`,
  };
}

function matchMoodleKindText(text) {
  if (!text) return null;
  if (/\b(exam|midterm|final|quiz|test)\b/i.test(text)) return 'exam';
  if (/\b(worksheet|lab|tutorial)\b/i.test(text)) return 'worksheet';
  if (/\b(project|presentation|report)\b/i.test(text)) return 'project';
  if (/\b(homework|assignment|hw|submission|due)\b|\bis due\b/i.test(text)) return 'homework';
  return null;
}

export function inferMoodleEventKind(summary, description = '') {
  return matchMoodleKindText(summary) || matchMoodleKindText(description) || 'event';
}

export function parseMoodleIcs(icsText) {
  if (typeof icsText !== 'string' || !icsText.trim()) return [];

  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const events = [];
  let inEvent = false;
  let inAlarm = false;
  let current = null;
  let index = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const upper = line.toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      inEvent = true;
      inAlarm = false;
      current = {};
      continue;
    }
    if (upper === 'END:VEVENT') {
      if (inEvent && current) {
        const start = parseIcalDateTime(current.DTSTART);
        const end = parseIcalDateTime(current.DTEND);
        const title = unescapeIcalText(current.SUMMARY || '').trim();
        const isAttendanceNoise =
          /^attendance\b/i.test(title) ||
          /\battendance\s*[-–:|]/i.test(title) ||
          /\battendance$/i.test(title) ||
          /\bregular\s+class\s+session\b/i.test(title);
        if (start && title && !isAttendanceNoise) {
          const description = unescapeIcalText(current.DESCRIPTION || '').trim();
          const courseHint = unescapeIcalText(current.CATEGORIES || '').trim();
          const uid = (current.UID || '').trim() || `evt-${start.date}-${index}`;
          const ev = {
            uid,
            title,
            description,
            courseHint,
            dueDate: start.date,
            ...(start.time ? { dueTime: start.time } : {}),
            ...(end ? { endDate: end.date } : {}),
            ...(end && end.time ? { endTime: end.time } : {}),
            kind: inferMoodleEventKind(title, description),
          };
          events.push(ev);
          index += 1;
        }
      }
      inEvent = false;
      inAlarm = false;
      current = null;
      continue;
    }

    if (!inEvent || !current) continue;

    if (upper === 'BEGIN:VALARM') {
      inAlarm = true;
      continue;
    }
    if (upper === 'END:VALARM') {
      inAlarm = false;
      continue;
    }
    if (inAlarm) continue;

    const colonIdx = rawLine.indexOf(':');
    if (colonIdx <= 0) continue;

    const propSpec = rawLine.slice(0, colonIdx);
    const propValue = rawLine.slice(colonIdx + 1);
    const semiIdx = propSpec.indexOf(';');
    const propName = (semiIdx >= 0 ? propSpec.slice(0, semiIdx) : propSpec).trim().toUpperCase();

    if (
      propName === 'UID' ||
      propName === 'SUMMARY' ||
      propName === 'DESCRIPTION' ||
      propName === 'CATEGORIES' ||
      propName === 'DTSTART' ||
      propName === 'DTEND'
    ) {
      if (propName === 'CATEGORIES' && current.CATEGORIES) {
        current.CATEGORIES = `${current.CATEGORIES}, ${propValue}`;
      } else {
        current[propName] = propValue;
      }
    }
  }

  events.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99');
  });

  return events;
}

async function fetchMoodleCalendarEvents(env) {
  const icsUrl = typeof env.MOODLE_ICS_URL === 'string' ? env.MOODLE_ICS_URL.trim() : '';
  if (!icsUrl) {
    return {
      ok: false,
      configured: false,
      error: 'MOODLE_ICS_URL secret not configured',
      events: [],
    };
  }

  try {
    const res = await fetch(icsUrl, {
      method: 'GET',
      headers: {
        Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.8',
      },
    });
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        error: `Moodle ICS upstream returned HTTP ${res.status}`,
        events: [],
      };
    }

    const icsText = await res.text();
    const events = parseMoodleIcs(icsText);
    return {
      ok: true,
      configured: true,
      events,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to fetch Moodle calendar',
      events: [],
    };
  }
}

export async function handleMoodleCalendarGet(env) {
  const result = await fetchMoodleCalendarEvents(env);
  if (!result.configured) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        error: result.error,
        events: [],
      },
      200
    );
  }

  if (!result.ok) {
    return jsonResponse(
      {
        ok: false,
        configured: true,
        error: result.error,
        events: [],
      },
      502
    );
  }

  return jsonResponse(
    {
      ok: true,
      configured: true,
      fetchedAt: new Date().toISOString(),
      count: result.events.length,
      events: result.events,
    },
    200
  );
}

const DEFAULT_MOODLE_BASE_URL = 'https://moodle.ukh.edu.krd';

function getMoodleBaseUrl(env) {
  const raw =
    typeof env.MOODLE_BASE_URL === 'string' && env.MOODLE_BASE_URL.trim()
      ? env.MOODLE_BASE_URL.trim()
      : DEFAULT_MOODLE_BASE_URL;
  return raw.replace(/\/+$/, '');
}

/**
 * Extracts a raw Moodle Web Services token (`wstoken`) from either:
 *   - a `moodlemobile://token=<BASE64>` launch URI (base64 decodes to `<passport>:::<wstoken>[:::<privatetoken>]`)
 *   - a raw hex token string
 */
export function extractMoodleToken(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (/^moodlemobile:\/\//i.test(trimmed)) {
    const match = /token=([^&#\s]+)/i.exec(trimmed);
    if (!match || !match[1]) return '';
    let payload = match[1].trim();
    try {
      payload = decodeURIComponent(payload);
    } catch {
      // Keep raw payload if not percent-encoded
    }
    try {
      const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padLen = (4 - (normalized.length % 4)) % 4;
      const decoded = atob(normalized + '='.repeat(padLen));
      const parts = decoded.split(':::');
      return (parts[1] || '').trim();
    } catch {
      return '';
    }
  }

  return trimmed;
}

export function decodeHtmlEntities(str) {
  if (typeof str !== 'string' || !str.includes('&')) return typeof str === 'string' ? str : '';
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function stripMoodleTokenFromUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    u.searchParams.delete('token');
    u.searchParams.delete('wstoken');
    return u.toString();
  } catch {
    return rawUrl;
  }
}

function parseMoodleWeight(weightFormatted) {
  if (typeof weightFormatted === 'number' && Number.isFinite(weightFormatted) && weightFormatted > 0) {
    return Math.min(100, Math.round(weightFormatted * 10) / 10);
  }
  if (typeof weightFormatted !== 'string' || !weightFormatted.trim()) return 10;
  const stripped = weightFormatted.replace(/<[^>]*>/g, ' ');
  const match = /\d+(?:\.\d+)?/.exec(stripped);
  if (!match) return 10;
  const parsed = Number(match[0]);
  if (!Number.isFinite(parsed) || parsed <= 0) return 10;
  return Math.min(100, Math.round(parsed * 10) / 10);
}

function classifyMoodleMaterialType(fileName, mimeType, isExternalLink) {
  if (isExternalLink) return 'link';
  const name = (fileName || '').toLowerCase();
  const mime = (mimeType || '').toLowerCase();
  if (name.endsWith('.pdf') || mime.includes('pdf')) return 'pdf';
  if (
    /\.(pptx?|key|odp|ppsx?)$/.test(name) ||
    mime.includes('presentation') ||
    mime.includes('powerpoint')
  ) {
    return 'slides';
  }
  if (
    /\.(docx?|odt|rtf|txt|md)$/.test(name) ||
    mime.includes('word') ||
    mime.includes('document') ||
    mime.startsWith('text/plain')
  ) {
    return 'doc';
  }
  return 'file';
}

async function callMoodleWs(baseUrl, wstoken, wsfunction, params = {}) {
  const qs = new URLSearchParams({
    wstoken,
    wsfunction,
    moodlewsrestformat: 'json',
  });
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) {
      qs.set(k, String(v));
    }
  }

  const res = await fetch(`${baseUrl}/webservice/rest/server.php?${qs.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`Moodle WS ${wsfunction} returned HTTP ${res.status}`);
  }

  const data = await res.json();
  if (data && typeof data === 'object' && !Array.isArray(data) && (data.exception || data.errorcode)) {
    throw new Error(data.message || data.errorcode || data.exception || `Moodle WS ${wsfunction} error`);
  }
  return data;
}

function stripHtml(str) {
  if (typeof str !== 'string' || !str) return '';
  return str
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

export function getErbilTimeParts(nowMs = Date.now()) {
  const d = new Date(nowMs + BAGHDAD_OFFSET_MS);
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const totalMinutes = hour * 60 + minute;
  return {
    hour,
    minute,
    inActiveWindow: totalMinutes >= 3 * 60 && totalMinutes <= 23 * 60 + 55,
  };
}

async function getActiveSubscriptions(kv) {
  const stored = await readStoredState(kv);
  if (!stored) return [];
  const subs = [];
  if (stored.subscription && typeof stored.subscription.endpoint === 'string') {
    subs.push(stored.subscription);
  }
  if (Array.isArray(stored.subscriptions)) {
    for (const s of stored.subscriptions) {
      if (s && typeof s.endpoint === 'string' && !subs.some((x) => x.endpoint === s.endpoint)) {
        subs.push(s);
      }
    }
  }
  return subs;
}

async function getCachedMoodleUserId(env, baseUrl, wstoken) {
  if (env.PHOENIX_KV) {
    const cached = await env.PHOENIX_KV.get(MOODLE_USERID_KV_KEY);
    if (cached) {
      const parsed = Number(cached);
      if (Number.isInteger(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }
  const siteInfo = await callMoodleWs(baseUrl, wstoken, 'core_webservice_get_site_info');
  const userid = siteInfo && typeof siteInfo.userid === 'number' ? siteInfo.userid : null;
  if (userid && env.PHOENIX_KV) {
    await env.PHOENIX_KV.put(MOODLE_USERID_KV_KEY, String(userid));
  }
  return userid;
}

async function readJsonArrayFromKv(kv, key) {
  const raw = await kv.get(key);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function storeMoodleAlertInKv(kv, alert) {
  await kv.put(`moodle:alert:${alert.id}`, JSON.stringify(alert), {
    expirationTtl: MOODLE_ALERT_TTL_SECONDS,
  });

  const existingRecent = (await readJsonArrayFromKv(kv, MOODLE_RECENT_ALERTS_KV_KEY)) || [];
  const nextRecent = [alert, ...existingRecent.filter((a) => a && a.id !== alert.id)].slice(
    0,
    MOODLE_MAX_RECENT_ALERTS
  );
  await kv.put(MOODLE_RECENT_ALERTS_KV_KEY, JSON.stringify(nextRecent));
}

export async function triggerCallMeBotCall(env, messageText) {
  const rawUser = typeof env.CALLMEBOT_USER === 'string' ? env.CALLMEBOT_USER.trim() : '';
  if (!rawUser) {
    return { ok: false, skipped: true, reason: 'CALLMEBOT_USER secret not configured' };
  }

  const user = rawUser.startsWith('@') || rawUser.startsWith('+') ? rawUser : `@${rawUser}`;
  const cleanText = String(messageText || 'Project Phoenix alert')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 250);

  const callUrl =
    `https://api.callmebot.com/start.php?user=${encodeURIComponent(user)}` +
    `&text=${encodeURIComponent(cleanText)}` +
    `&lang=en-US-Standard-B&rpt=2&cc=yes`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(callUrl, { method: 'GET', signal: controller.signal });
    const bodyText = (await res.text()).slice(0, 300);
    return { ok: res.ok, status: res.status, body: bodyText };
  } catch (err) {
    console.error('CallMeBot trigger error:', err);
    return { ok: false, error: err instanceof Error ? err.message : 'CallMeBot request failed' };
  } finally {
    clearTimeout(timeoutId);
  }
}

function arrayBufferToBase64Worker(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function enrichMoodleAlertWithAI(alert, env) {
  const apiKey = env && typeof env.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
  if (!apiKey || !alert) return alert;

  const model =
    (env && typeof env.GEMINI_MODEL === 'string' && env.GEMINI_MODEL.trim()) ||
    'gemini-2.5-flash';
  const parts = [];
  let analyzedFile = false;

  // If this alert links to a Moodle PDF upload (<= 4 MB), fetch and send inline to Gemini
  const rawUrl = typeof alert.url === 'string' ? alert.url.trim() : '';
  const isMoodlePdf =
    rawUrl.includes('pluginfile.php') &&
    (/\.pdf(?:[?#]|$)/i.test(rawUrl) || /\.pdf$/i.test(String(alert.title || '')));

  if (isMoodlePdf && env.MOODLE_TOKEN) {
    const fileCtrl = new AbortController();
    const fileTimeout = setTimeout(() => fileCtrl.abort(), 7000);
    try {
      const target = new URL(rawUrl);
      if (!target.searchParams.has('token')) {
        target.searchParams.set('token', env.MOODLE_TOKEN);
      }
      const fRes = await fetch(target.toString(), { signal: fileCtrl.signal });
      if (fRes.ok) {
        const ct = (fRes.headers.get('content-type') || '').toLowerCase();
        const buf = await fRes.arrayBuffer();
        if (
          buf.byteLength > 0 &&
          buf.byteLength <= 4 * 1024 * 1024 &&
          (ct.includes('application/pdf') || ct.includes('octet-stream'))
        ) {
          parts.push({
            inlineData: {
              mimeType: 'application/pdf',
              data: arrayBufferToBase64Worker(buf),
            },
          });
          analyzedFile = true;
        }
      }
    } catch {
      // Proceed with metadata/body summary if PDF fetch fails or times out
    } finally {
      clearTimeout(fileTimeout);
    }
  }

  parts.push({
    text: [
      'You summarize UKH University Moodle announcements and uploaded files before a push notification is sent.',
      'Return ONLY valid JSON with keys: {"pushPreview": string, "summary": string, "impact": string, "nextStep": string, "detectedDeadlines": [{"title": string, "date": "YYYY-MM-DD", "time": "optional HH:MM", "kind": "exam"|"homework"|"project"|"event", "moduleTitle": string}]}.',
      'Rules:',
      '- pushPreview: <= 115 chars, crisp lock-screen preview of the key takeaway or deadline.',
      '- summary: 2-3 tight sentences explaining what this announcement or file contains.',
      '- impact: 1-2 sentences on why it matters (deadlines, exam weight, attendance, etc.).',
      '- nextStep: 1 concrete study/prep action for the student.',
      '- detectedDeadlines: extract any announced exam, quiz, worksheet, assignment, or presentation with a date (else []).',
      '',
      `Today: ${new Date().toISOString().slice(0, 10)}`,
      `Course: ${alert.course || 'UKH Moodle'}`,
      `Kind: ${alert.kind || 'announcement'}`,
      `Title: ${alert.title || ''}`,
      alert.body ? `Body:\n${String(alert.body).slice(0, 4000)}` : '',
      analyzedFile ? 'The attached PDF file is provided inline above. Summarize its actual contents.' : '',
    ]
      .filter(Boolean)
      .join('\n'),
  });

  const aiCtrl = new AbortController();
  const aiTimeout = setTimeout(() => aiCtrl.abort(), 9000);
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 420,
          responseMimeType: 'application/json',
        },
      }),
      signal: aiCtrl.signal,
    });
    if (!res.ok) return alert;

    const data = await res.json();
    const rawText =
      data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object') return alert;

    const pushPreview =
      typeof parsed.pushPreview === 'string' && parsed.pushPreview.trim()
        ? parsed.pushPreview.trim().slice(0, 140)
        : '';
    const summary =
      typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : '';
    const impact =
      typeof parsed.impact === 'string' && parsed.impact.trim() ? parsed.impact.trim() : '';
    const nextStep =
      typeof parsed.nextStep === 'string' && parsed.nextStep.trim() ? parsed.nextStep.trim() : '';
    const detectedDeadlines = Array.isArray(parsed.detectedDeadlines)
      ? parsed.detectedDeadlines
          .filter(
            (d) =>
              d &&
              typeof d === 'object' &&
              typeof d.title === 'string' &&
              d.title.trim() &&
              typeof d.date === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(d.date.trim())
          )
          .slice(0, 4)
      : [];

    if (pushPreview) alert.aiPreview = pushPreview;
    if (summary) {
      alert.aiOverview = {
        summary,
        impact: impact || 'Review this update in UKH Uni.',
        nextStep: nextStep || 'Open the file or announcement to check details.',
        usedGemini: true,
        analyzedFile,
        detectedDeadlines,
      };
    }
  } catch {
    // Never block or delay push notifications if AI fails
  } finally {
    clearTimeout(aiTimeout);
  }

  return alert;
}

async function sendMoodleAlertPush(subscriptions, alert, env) {
  const payload = {
    title: alert.course ? `UKH · ${alert.course}` : 'UKH Moodle',
    body: alert.aiPreview || alert.title,
    tag: `moodle-${alert.id}`,
    url: `./?building=university&moodleAlert=${encodeURIComponent(alert.id)}`,
  };

  if (env && env.CALLMEBOT_USER) {
    const spoken = `U K H Moodle alert. ${alert.course ? `${alert.course}. ` : ''}${alert.aiPreview || alert.title}`;
    await triggerCallMeBotCall(env, spoken);
  }

  let lastStatus = 0;
  let lastStatusText = '';
  let anyOk = false;

  for (const sub of subscriptions) {
    try {
      const res = await sendWebPush(sub, payload, env);
      lastStatus = res.status;
      lastStatusText = res.statusText;
      if (res.ok) {
        anyOk = true;
      } else {
        console.error(`Moodle Web Push failed for alert ${alert.id}: ${res.status} ${res.statusText}`);
      }
    } catch (err) {
      lastStatus = 500;
      lastStatusText = err instanceof Error ? err.message : 'Push delivery failed';
      console.error(`Error sending Moodle Web Push for alert ${alert.id}:`, err);
    }
  }

  return { ok: anyOk, status: lastStatus, statusText: lastStatusText };
}

async function fetchMoodleCoursesData(baseUrl, wstoken, userid) {
  const rawCourses = await callMoodleWs(baseUrl, wstoken, 'core_enrol_get_users_courses', {
    userid,
  });
  const courseList = Array.isArray(rawCourses) ? rawCourses : [];

  const settledCourses = await Promise.allSettled(
    courseList.map(async (course) => {
      const courseid = course.id;
      const [gradesRes, contentsRes, assignsRes] = await Promise.allSettled([
        callMoodleWs(baseUrl, wstoken, 'gradereport_user_get_grade_items', { courseid, userid }),
        callMoodleWs(baseUrl, wstoken, 'core_course_get_contents', { courseid }),
        callMoodleWs(baseUrl, wstoken, 'mod_assign_get_assignments', { 'courseids[0]': courseid }),
      ]);

      const grades = [];
      if (gradesRes.status === 'fulfilled' && gradesRes.value) {
        const userGrades = Array.isArray(gradesRes.value.usergrades)
          ? gradesRes.value.usergrades
          : [];
        const gradeItems =
          userGrades[0] && Array.isArray(userGrades[0].gradeitems)
            ? userGrades[0].gradeitems
            : [];

        for (const item of gradeItems) {
          if (!item || item.itemtype === 'course') continue;
          if (typeof item.graderaw !== 'number' || !Number.isFinite(item.graderaw)) continue;
          if (typeof item.grademax !== 'number' || !Number.isFinite(item.grademax) || item.grademax <= 0) {
            continue;
          }
          const scorePct = Math.round((item.graderaw / item.grademax) * 1000) / 10;
          grades.push({
            id: item.id,
            name:
              typeof item.itemname === 'string' && item.itemname.trim()
                ? decodeHtmlEntities(item.itemname.trim())
                : 'Assessment',
            scorePct,
            raw: item.graderaw,
            max: item.grademax,
            weight: parseMoodleWeight(item.weightformatted),
          });
        }
      }

      const materials = [];
      const notices = [];
      const seenMaterialUrls = new Set();
      if (contentsRes.status === 'fulfilled' && Array.isArray(contentsRes.value)) {
        for (const section of contentsRes.value) {
          if (!section) continue;
          const sectionName =
            typeof section.name === 'string' ? decodeHtmlEntities(section.name.trim()) : '';

          if (typeof section.summary === 'string' && section.summary.trim()) {
            const summaryText = decodeHtmlEntities(stripHtml(section.summary))
              .replace(/\s+/g, ' ')
              .trim();
            if (summaryText.length >= 10) {
              notices.push({
                id: `section-${section.id ?? sectionName}`,
                section: sectionName || 'Course Overview',
                title: sectionName ? `${sectionName} (Notice)` : 'Course Overview Notice',
                kind: 'section_summary',
                text: summaryText.slice(0, 4000),
              });
            }
          }

          if (!Array.isArray(section.modules)) continue;

          for (const mod of section.modules) {
            if (!mod) continue;
            const modId = String(mod.id ?? '');
            const modName =
              typeof mod.name === 'string' ? decodeHtmlEntities(mod.name.trim()) : '';
            const contents = Array.isArray(mod.contents) ? mod.contents : [];

            if (typeof mod.description === 'string' && mod.description.trim()) {
              const descText = decodeHtmlEntities(stripHtml(mod.description))
                .replace(/\s+/g, ' ')
                .trim();
              if (descText.length >= 10) {
                notices.push({
                  id: `mod-${modId}`,
                  section: sectionName || 'Course Overview',
                  title:
                    modName ||
                    (mod.modname === 'label' ? 'Course Notice' : `${mod.modname || 'Module'} Info`),
                  kind: typeof mod.modname === 'string' ? mod.modname : 'label',
                  text: descText.slice(0, 4000),
                });
              }
            }

            if (contents.length > 0) {
              contents.forEach((item, idx) => {
                if (!item || typeof item.fileurl !== 'string' || !item.fileurl.trim()) return;
                const isFile = item.type === 'file';
                const isUrlMod = mod.modname === 'url';
                if (!isFile && !isUrlMod) return;

                const fileUrl = stripMoodleTokenFromUrl(item.fileurl.trim());
                seenMaterialUrls.add(fileUrl);
                const fileName =
                  typeof item.filename === 'string' ? decodeHtmlEntities(item.filename.trim()) : '';
                const mimeType = typeof item.mimetype === 'string' ? item.mimetype.trim() : '';
                const title = decodeHtmlEntities(
                  isUrlMod
                    ? modName || fileName || 'Link'
                    : contents.length === 1 && modName
                      ? modName
                      : fileName || modName || 'File'
                );

                materials.push({
                  id: `${modId}-${idx}`,
                  title,
                  section: sectionName,
                  fileName,
                  mimeType,
                  type: classifyMoodleMaterialType(fileName, mimeType, isUrlMod && !isFile),
                  fileUrl,
                  isPluginFile: fileUrl.includes('pluginfile.php'),
                });
              });
            } else if (mod.modname === 'url' && typeof mod.url === 'string' && mod.url.trim()) {
              const fileUrl = stripMoodleTokenFromUrl(mod.url.trim());
              seenMaterialUrls.add(fileUrl);
              materials.push({
                id: `${modId}-0`,
                title: modName || 'Link',
                section: sectionName,
                fileName: '',
                mimeType: '',
                type: 'link',
                fileUrl,
                isPluginFile: fileUrl.includes('pluginfile.php'),
              });
            }
          }
        }
      }

      if (assignsRes.status === 'fulfilled' && assignsRes.value && Array.isArray(assignsRes.value.courses)) {
        for (const aCourse of assignsRes.value.courses) {
          const assignments = Array.isArray(aCourse && aCourse.assignments) ? aCourse.assignments : [];
          for (const assign of assignments) {
            if (!assign) continue;
            const assignName =
              typeof assign.name === 'string' ? decodeHtmlEntities(assign.name.trim()) : 'Assignment';
            const attachments = Array.isArray(assign.introattachments) ? assign.introattachments : [];
            attachments.forEach((att, idx) => {
              if (!att || typeof att.fileurl !== 'string' || !att.fileurl.trim()) return;
              const fileUrl = stripMoodleTokenFromUrl(att.fileurl.trim());
              if (seenMaterialUrls.has(fileUrl)) return;
              seenMaterialUrls.add(fileUrl);
              const fileName =
                typeof att.filename === 'string' ? decodeHtmlEntities(att.filename.trim()) : '';
              const mimeType = typeof att.mimetype === 'string' ? att.mimetype.trim() : '';
              materials.push({
                id: `assign-${assign.id}-${idx}`,
                title: fileName || `${assignName} Attachment`,
                section: `Assignment · ${assignName}`,
                fileName,
                mimeType,
                type: classifyMoodleMaterialType(fileName, mimeType, false),
                fileUrl,
                isPluginFile: fileUrl.includes('pluginfile.php'),
              });
            });
          }
        }
      }

      return {
        id: courseid,
        shortname:
          typeof course.shortname === 'string' ? decodeHtmlEntities(course.shortname.trim()) : '',
        fullname:
          typeof course.fullname === 'string' ? decodeHtmlEntities(course.fullname.trim()) : '',
        grades,
        materials,
        notices,
      };
    })
  );

  return settledCourses.filter((r) => r.status === 'fulfilled').map((r) => r.value);
}

async function runMoodleBellCheck(env, subscriptions, baseUrl, wstoken) {
  const userid = await getCachedMoodleUserId(env, baseUrl, wstoken);
  if (!userid) return { seeded: false, sent: 0 };

  const popupRes = await callMoodleWs(baseUrl, wstoken, 'message_popup_get_popup_notifications', {
    useridto: userid,
    limit: 10,
    newestfirst: 1,
  });

  const notifications = Array.isArray(popupRes && popupRes.notifications)
    ? popupRes.notifications
    : [];
  const currentIds = notifications
    .filter((n) => n && n.id !== undefined && n.id !== null)
    .map((n) => String(n.id));

  const seenList = await readJsonArrayFromKv(env.PHOENIX_KV, MOODLE_SEEN_BELL_KV_KEY);
  if (seenList === null) {
    // First-run seeding: record current bell notification IDs silently without spamming pushes
    await env.PHOENIX_KV.put(
      MOODLE_SEEN_BELL_KV_KEY,
      JSON.stringify(currentIds.slice(0, MOODLE_MAX_SEEN_BELL))
    );
    return { seeded: true, sent: 0 };
  }

  const seenSet = new Set(seenList.map(String));
  const unseen = notifications.filter(
    (n) => n && n.id !== undefined && n.id !== null && !seenSet.has(String(n.id))
  );
  if (unseen.length === 0) {
    return { seeded: false, sent: 0 };
  }

  const toProcess = unseen.slice(0, MOODLE_MAX_PUSHES_PER_CYCLE);
  let sent = 0;

  for (const n of toProcess) {
    const alert = {
      id: `bell-${n.id}`,
      kind: 'announcement',
      title:
        decodeHtmlEntities(n.subject || n.shortenedsubject || 'New Moodle Alert').trim() ||
        'New Moodle Alert',
      course: decodeHtmlEntities(n.contexturlname || '').trim(),
      body: decodeHtmlEntities(stripHtml(n.fullmessage || n.smallmessage || '')).trim(),
      url: typeof n.contexturl === 'string' ? n.contexturl.trim() : '',
      createdAt: new Date().toISOString(),
    };

    await enrichMoodleAlertWithAI(alert, env);
    await storeMoodleAlertInKv(env.PHOENIX_KV, alert);
    if (subscriptions.length > 0 && getVapidPublicKey(env) && env.VAPID_PRIVATE_KEY) {
      const pushRes = await sendMoodleAlertPush(subscriptions, alert, env);
      if (pushRes.ok) sent += 1;
    }
  }

  const nextSeen = Array.from(new Set([...currentIds, ...seenList.map(String)])).slice(
    0,
    MOODLE_MAX_SEEN_BELL
  );
  await env.PHOENIX_KV.put(MOODLE_SEEN_BELL_KV_KEY, JSON.stringify(nextSeen));

  return { seeded: false, sent };
}

async function runMoodleContentDiff(env, subscriptions, baseUrl, wstoken) {
  const userid = await getCachedMoodleUserId(env, baseUrl, wstoken);
  if (!userid) return { seeded: false, sent: 0 };

  const courses = await fetchMoodleCoursesData(baseUrl, wstoken, userid);
  const currentEntries = [];

  for (const course of courses) {
    const courseLabel = course.shortname || course.fullname || '';

    for (const g of course.grades) {
      const key = `grade:${course.id}:${g.id}:${g.raw}`;
      currentEntries.push({
        key,
        alert: {
          id: `grade-${course.id}-${g.id}-${Math.round(g.raw * 100)}`,
          kind: 'grade',
          title: `${g.name}: ${g.scorePct}% (${g.raw}/${g.max})`,
          course: courseLabel,
          body: `Grade posted for ${g.name}: ${g.raw}/${g.max} (${g.scorePct}%, weight ${g.weight}%).`,
          url: `${baseUrl}/grade/report/user/index.php?id=${course.id}`,
          createdAt: new Date().toISOString(),
        },
      });
    }

    for (const m of course.materials) {
      const key = `file:${course.id}:${m.id}`;
      currentEntries.push({
        key,
        alert: {
          id: `file-${course.id}-${m.id}`,
          kind: 'material',
          title: m.title || m.fileName || 'New Course Material',
          course: courseLabel,
          body: m.section
            ? `New ${String(m.type || 'file').toUpperCase()} in ${m.section}: ${m.title}`
            : `New ${String(m.type || 'file').toUpperCase()} uploaded: ${m.title}`,
          url: m.fileUrl || '',
          createdAt: new Date().toISOString(),
        },
      });
    }
  }

  const currentKeys = currentEntries.map((e) => e.key);
  const seenItems = await readJsonArrayFromKv(env.PHOENIX_KV, MOODLE_SEEN_ITEMS_KV_KEY);

  if (seenItems === null) {
    // First-run seeding: record current grades & files silently without spamming pushes
    await env.PHOENIX_KV.put(
      MOODLE_SEEN_ITEMS_KV_KEY,
      JSON.stringify(currentKeys.slice(0, MOODLE_MAX_SEEN_ITEMS))
    );
    return { seeded: true, sent: 0 };
  }

  const seenSet = new Set(seenItems.map(String));
  const unseenEntries = currentEntries.filter((e) => !seenSet.has(e.key));
  if (unseenEntries.length === 0) {
    return { seeded: false, sent: 0 };
  }

  const toProcess = unseenEntries.slice(0, MOODLE_MAX_PUSHES_PER_CYCLE);
  let sent = 0;

  for (const entry of toProcess) {
    await enrichMoodleAlertWithAI(entry.alert, env);
    await storeMoodleAlertInKv(env.PHOENIX_KV, entry.alert);
    if (subscriptions.length > 0 && getVapidPublicKey(env) && env.VAPID_PRIVATE_KEY) {
      const pushRes = await sendMoodleAlertPush(subscriptions, entry.alert, env);
      if (pushRes.ok) sent += 1;
    }
  }

  const nextSeenItems = Array.from(new Set([...currentKeys, ...seenItems.map(String)])).slice(
    0,
    MOODLE_MAX_SEEN_ITEMS
  );
  await env.PHOENIX_KV.put(MOODLE_SEEN_ITEMS_KV_KEY, JSON.stringify(nextSeenItems));

  return { seeded: false, sent };
}

export function getMoodleEventDueMs(ev) {
  if (!ev || typeof ev.dueDate !== 'string') return null;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ev.dueDate.trim());
  if (!dateMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  let hour = 23;
  let minute = 59;
  if (typeof ev.dueTime === 'string' && ev.dueTime.trim()) {
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(ev.dueTime.trim());
    if (!timeMatch) return null;
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  }

  const utcMs = Date.UTC(year, month - 1, day, hour, minute, 0) - BAGHDAD_OFFSET_MS;
  return Number.isFinite(utcMs) ? utcMs : null;
}

function formatErbilClock(utcMs) {
  const d = new Date(utcMs + BAGHDAD_OFFSET_MS);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

function formatShortDuration(ms) {
  const totalMins = Math.max(1, Math.round(ms / 60_000));
  if (totalMins < 60) {
    return `${totalMins}m`;
  }
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function evaluateMoodleDeadlineReminders(events, remindedMap, nowMs = Date.now()) {
  if (!Array.isArray(events) || events.length === 0) return [];
  const seen = remindedMap && typeof remindedMap === 'object' && !Array.isArray(remindedMap) ? remindedMap : {};
  const queuedKeys = new Set();
  const dueReminders = [];

  for (const ev of events) {
    if (!ev || typeof ev.uid !== 'string' || !ev.uid.trim() || typeof ev.title !== 'string' || !ev.title.trim()) {
      continue;
    }

    const dueMs = getMoodleEventDueMs(ev);
    if (dueMs === null || dueMs <= nowMs) {
      continue;
    }

    const msUntilDue = dueMs - nowMs;
    let windowKind = null;
    if (msUntilDue >= MOODLE_DEADLINE_24H_MIN_MS && msUntilDue <= MOODLE_DEADLINE_24H_MAX_MS) {
      windowKind = '24h';
    } else if (msUntilDue >= MOODLE_DEADLINE_2H_MIN_MS && msUntilDue <= MOODLE_DEADLINE_2H_MAX_MS) {
      windowKind = '2h';
    }

    if (!windowKind) continue;

    const dedupKey = `${ev.uid}:${windowKind}`;
    if (Object.prototype.hasOwnProperty.call(seen, dedupKey) || queuedKeys.has(dedupKey)) {
      continue;
    }
    queuedKeys.add(dedupKey);

    const courseLabel = (ev.courseHint || '').trim() || 'Moodle';
    const erbilTime = formatErbilClock(dueMs);
    const title =
      windowKind === '24h'
        ? `Due Tomorrow · ${courseLabel}`
        : `Due Soon · ${courseLabel}`;
    const body =
      windowKind === '24h'
        ? `${ev.title} — due in ~${Math.round(msUntilDue / 3600_000)}h (${erbilTime})`
        : `${ev.title} — due in ${formatShortDuration(msUntilDue)} (${erbilTime})`;

    dueReminders.push({
      uid: ev.uid,
      windowKind,
      dedupKey,
      dueMs,
      msUntilDue,
      payload: {
        title,
        body,
        tag: `moodle-deadline-${dedupKey}`,
        url: './?building=university',
      },
    });
  }

  return dueReminders;
}

function pruneDeadlineRemindedMap(remindedMap, nowMs) {
  const pruned = {};
  if (!remindedMap || typeof remindedMap !== 'object' || Array.isArray(remindedMap)) {
    return pruned;
  }
  for (const [key, ts] of Object.entries(remindedMap)) {
    if (typeof ts === 'number' && Number.isFinite(ts) && nowMs - ts <= MOODLE_DEADLINE_PRUNE_MS) {
      pruned[key] = ts;
    }
  }
  return pruned;
}

export async function runMoodleDeadlineReminders(env, subscriptions, nowMs = Date.now()) {
  if (
    !env ||
    !env.MOODLE_ICS_URL ||
    !env.PHOENIX_KV ||
    !Array.isArray(subscriptions) ||
    subscriptions.length === 0 ||
    !getVapidPublicKey(env) ||
    !env.VAPID_PRIVATE_KEY
  ) {
    return { checked: 0, sent: 0 };
  }

  const fetched = await fetchMoodleCalendarEvents(env);
  if (!fetched.ok) {
    throw new Error(fetched.error || 'Failed to fetch Moodle ICS calendar');
  }

  const events = fetched.events;
  if (events.length === 0) {
    return { checked: 0, sent: 0 };
  }

  // Skip KV read completely when no deadline is currently inside a 24h or 2h window
  const candidates = evaluateMoodleDeadlineReminders(events, null, nowMs);
  if (candidates.length === 0) {
    return { checked: events.length, sent: 0 };
  }

  let remindedMap = {};
  const rawReminded = await env.PHOENIX_KV.get(MOODLE_DEADLINE_REMINDED_KV_KEY);
  if (rawReminded) {
    try {
      const parsed = JSON.parse(rawReminded);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        remindedMap = parsed;
      }
    } catch {
      remindedMap = {};
    }
  }

  const dueReminders = candidates.filter(
    (r) => !Object.prototype.hasOwnProperty.call(remindedMap, r.dedupKey)
  );
  if (dueReminders.length === 0) {
    return { checked: events.length, sent: 0 };
  }

  let sent = 0;
  for (const reminder of dueReminders) {
    let anyOk = false;
    for (const sub of subscriptions) {
      try {
        const res = await sendWebPush(sub, reminder.payload, env);
        if (res.ok) {
          anyOk = true;
        } else {
          console.error(
            `Moodle deadline Web Push failed for ${reminder.dedupKey}: ${res.status} ${res.statusText}`
          );
        }
      } catch (err) {
        console.error(`Error sending Moodle deadline Web Push for ${reminder.dedupKey}:`, err);
      }
    }

    if (anyOk) {
      remindedMap[reminder.dedupKey] = nowMs;
      sent += 1;
    }
  }

  if (sent > 0) {
    const prunedMap = pruneDeadlineRemindedMap(remindedMap, nowMs);
    await env.PHOENIX_KV.put(MOODLE_DEADLINE_REMINDED_KV_KEY, JSON.stringify(prunedMap));
  }

  return { checked: events.length, sent };
}

export async function runScheduledMoodleWatcher(env, subscriptions, nowMs) {
  if (!env.PHOENIX_KV || !Array.isArray(subscriptions) || subscriptions.length === 0) {
    return;
  }

  const erbil = getErbilTimeParts(nowMs);
  if (!erbil.inActiveWindow) {
    return;
  }

  const shouldCheckBell = erbil.minute % 5 === 0;
  const shouldDiffContent = erbil.minute % 30 === 0;
  if (!shouldCheckBell && !shouldDiffContent) {
    return;
  }

  if (env.MOODLE_TOKEN) {
    const wstoken = extractMoodleToken(env.MOODLE_TOKEN);
    if (wstoken) {
      const baseUrl = getMoodleBaseUrl(env);

      if (shouldCheckBell) {
        try {
          await runMoodleBellCheck(env, subscriptions, baseUrl, wstoken);
        } catch (err) {
          console.error('Moodle 5-min bell check failed:', err);
        }
      }

      if (shouldDiffContent) {
        try {
          await runMoodleContentDiff(env, subscriptions, baseUrl, wstoken);
        } catch (err) {
          console.error('Moodle 30-min content diff failed:', err);
        }
      }
    }
  }

  if (shouldDiffContent && env.MOODLE_ICS_URL) {
    try {
      await runMoodleDeadlineReminders(env, subscriptions, nowMs);
    } catch (err) {
      console.error('Moodle 30-min deadline reminder check failed:', err);
    }
  }
}

export async function handleMoodleAlertGet(request, env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }

  const reqUrl = new URL(request.url);
  const id = (reqUrl.searchParams.get('id') || '').trim();
  if (!id) {
    return jsonResponse({ ok: false, error: 'Missing alert id' }, 400);
  }

  const raw = await env.PHOENIX_KV.get(`moodle:alert:${id}`);
  if (!raw) {
    return jsonResponse({ ok: false, error: 'Alert not found' }, 404);
  }

  try {
    const alert = JSON.parse(raw);
    return jsonResponse({ ok: true, alert }, 200);
  } catch {
    return jsonResponse({ ok: false, error: 'Corrupted alert record' }, 500);
  }
}

export async function handleMoodleAlertsGet(env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }

  const alerts = (await readJsonArrayFromKv(env.PHOENIX_KV, MOODLE_RECENT_ALERTS_KV_KEY)) || [];
  return jsonResponse({ ok: true, alerts }, 200);
}

export async function handleMoodleWebhookPost(request, env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }

  let body = {};
  const rawText = await request.text();
  if (rawText.trim().length > 0) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed;
      }
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON request body' }, 400);
    }
  }

  const subscriptions = await getActiveSubscriptions(env.PHOENIX_KV);

  // If no explicit title/body provided, trigger an immediate bell-icon check
  if (!body.title && !body.body) {
    if (!env.MOODLE_TOKEN) {
      return jsonResponse({ ok: false, error: 'MOODLE_TOKEN secret not configured' }, 400);
    }
    const wstoken = extractMoodleToken(env.MOODLE_TOKEN);
    if (!wstoken) {
      return jsonResponse({ ok: false, error: 'Invalid MOODLE_TOKEN format' }, 500);
    }
    try {
      const result = await runMoodleBellCheck(env, subscriptions, getMoodleBaseUrl(env), wstoken);
      return jsonResponse({ ok: true, mode: 'bell-check', ...result }, 200);
    } catch (err) {
      return jsonResponse(
        { ok: false, error: err instanceof Error ? err.message : 'Bell check failed' },
        502
      );
    }
  }

  const alert = {
    id: `hook-${Date.now()}`,
    kind: typeof body.kind === 'string' && body.kind.trim() ? body.kind.trim() : 'announcement',
    title:
      decodeHtmlEntities(String(body.title || 'New Moodle Update')).trim() || 'New Moodle Update',
    course: decodeHtmlEntities(String(body.course || '')).trim(),
    body: decodeHtmlEntities(stripHtml(String(body.body || ''))).trim(),
    url: typeof body.url === 'string' ? body.url.trim() : '',
    createdAt: new Date().toISOString(),
  };

  await enrichMoodleAlertWithAI(alert, env);
  await storeMoodleAlertInKv(env.PHOENIX_KV, alert);

  let push = { ok: false, status: 0, statusText: 'No active subscription' };
  if (subscriptions.length > 0 && getVapidPublicKey(env) && env.VAPID_PRIVATE_KEY) {
    push = await sendMoodleAlertPush(subscriptions, alert, env);
  }

  return jsonResponse({ ok: true, alert, push }, 200);
}

export async function handleMoodleTestAlertPost(request, env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }
  if (!getVapidPublicKey(env) || !env.VAPID_PRIVATE_KEY) {
    return jsonResponse({ ok: false, error: 'VAPID keys are not configured' }, 500);
  }

  let body = null;
  const rawText = await request.text();
  if (rawText.trim().length > 0) {
    try {
      body = JSON.parse(rawText);
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON request body' }, 400);
    }
  }

  let subscriptions = [];
  if (body && body.subscription && typeof body.subscription.endpoint === 'string') {
    subscriptions = [body.subscription];
  } else {
    subscriptions = await getActiveSubscriptions(env.PHOENIX_KV);
  }

  if (subscriptions.length === 0) {
    return jsonResponse({ ok: false, error: 'No subscription found in body or PHOENIX_KV' }, 404);
  }

  const alert = {
    id: `test-${Date.now()}`,
    kind: 'announcement',
    title: 'Week 5 Slides & Quiz 2 Reminder: K-Maps & Combinational Logic',
    course: 'CSE109 · Computer Fundamentals & Digital Logic',
    body: 'Week 5 lecture slides (Karnaugh Maps & Combinational Logic Circuits) have been uploaded to Moodle. Quiz 2 covers Weeks 3–4 Boolean Algebra & Logic Gates next week (20% quizzes pool).',
    url: `${getMoodleBaseUrl(env)}/my/`,
    createdAt: new Date().toISOString(),
  };

  await storeMoodleAlertInKv(env.PHOENIX_KV, alert);
  const push = await sendMoodleAlertPush(subscriptions, alert, env);

  return jsonResponse({
    ok: push.ok,
    alert,
    status: push.status,
    statusText: push.statusText,
  });
}

export async function handleMoodleSyncGet(env) {
  const rawToken = typeof env.MOODLE_TOKEN === 'string' ? env.MOODLE_TOKEN.trim() : '';
  if (!rawToken) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        error: 'MOODLE_TOKEN secret not configured',
        courses: [],
      },
      200
    );
  }

  const wstoken = extractMoodleToken(rawToken);
  if (!wstoken) {
    return jsonResponse(
      {
        ok: false,
        configured: true,
        error: 'Invalid MOODLE_TOKEN format',
        courses: [],
      },
      500
    );
  }

  const baseUrl = getMoodleBaseUrl(env);

  try {
    const siteInfo = await callMoodleWs(baseUrl, wstoken, 'core_webservice_get_site_info');
    const userid = siteInfo && typeof siteInfo.userid === 'number' ? siteInfo.userid : null;
    const fullname = siteInfo && typeof siteInfo.fullname === 'string' ? siteInfo.fullname : '';

    if (!userid) {
      return jsonResponse(
        {
          ok: false,
          configured: true,
          error: 'Could not resolve Moodle user id from site info',
          courses: [],
        },
        502
      );
    }

    if (env.PHOENIX_KV) {
      await env.PHOENIX_KV.put(MOODLE_USERID_KV_KEY, String(userid));
    }

    const courses = await fetchMoodleCoursesData(baseUrl, wstoken, userid);

    return jsonResponse(
      {
        ok: true,
        configured: true,
        fetchedAt: new Date().toISOString(),
        user: { id: userid, name: fullname },
        courses,
      },
      200
    );
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : 'Failed to sync Moodle API',
        courses: [],
      },
      502
    );
  }
}

export async function handleMoodleFileGet(request, env) {
  const rawToken = typeof env.MOODLE_TOKEN === 'string' ? env.MOODLE_TOKEN.trim() : '';
  if (!rawToken) {
    return jsonResponse({ ok: false, error: 'MOODLE_TOKEN secret not configured' }, 500);
  }

  const wstoken = extractMoodleToken(rawToken);
  if (!wstoken) {
    return jsonResponse({ ok: false, error: 'Invalid MOODLE_TOKEN format' }, 500);
  }

  const reqUrl = new URL(request.url);
  const targetRaw = (reqUrl.searchParams.get('url') || '').trim();
  const baseUrl = getMoodleBaseUrl(env);

  if (!targetRaw || !targetRaw.startsWith(`${baseUrl}/`)) {
    return jsonResponse({ ok: false, error: 'Invalid or disallowed Moodle file URL' }, 403);
  }

  let targetUrl;
  let baseOrigin;
  try {
    targetUrl = new URL(targetRaw);
    baseOrigin = new URL(baseUrl).origin;
  } catch {
    return jsonResponse({ ok: false, error: 'Malformed Moodle file URL' }, 400);
  }

  if (targetUrl.origin !== baseOrigin) {
    return jsonResponse({ ok: false, error: 'Cross-origin Moodle file URL rejected' }, 403);
  }

  const pathSegment = targetUrl.pathname.split('/').pop() || '';
  let safeFileName = '';
  try {
    safeFileName = decodeURIComponent(pathSegment).replace(/["\r\n\\]/g, '_').trim();
  } catch {
    safeFileName = pathSegment.replace(/["\r\n\\]/g, '_').trim();
  }
  const disposition = safeFileName ? `inline; filename="${safeFileName}"` : 'inline';

  const lowerName = safeFileName.toLowerCase();
  const inferredContentType = lowerName.endsWith('.pdf')
    ? 'application/pdf'
    : lowerName.endsWith('.pptx')
      ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      : lowerName.endsWith('.ppt')
        ? 'application/vnd.ms-powerpoint'
        : lowerName.endsWith('.docx')
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : lowerName.endsWith('.doc')
            ? 'application/msword'
            : '';

  // Fast-path HEAD probe from iOS Safari PDF viewer without double-hitting UKH Moodle
  if (request.method === 'HEAD' && inferredContentType) {
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': inferredContentType,
        'Content-Disposition': disposition,
        'Cache-Control': 'private, max-age=86400',
        ...CORS_HEADERS,
      },
    });
  }

  // Free Cloudflare Cache API lookup (0 KV cost)
  const edgeCache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const cacheKey = new Request(reqUrl.toString(), { method: 'GET' });
  if (edgeCache && request.method === 'GET') {
    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      return cached;
    }
  }

  targetUrl.searchParams.delete('forcedownload');
  targetUrl.searchParams.set('token', wstoken);

  try {
    const upstream = await fetch(targetUrl.toString(), { method: 'GET' });
    if (!upstream.ok) {
      return jsonResponse(
        { ok: false, error: `Moodle file upstream returned HTTP ${upstream.status}` },
        upstream.status === 404 ? 404 : 502
      );
    }

    const contentType =
      upstream.headers.get('content-type') || inferredContentType || 'application/octet-stream';

    const response = new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': disposition,
        'Cache-Control': 'private, max-age=86400',
        ...CORS_HEADERS,
      },
    });

    if (edgeCache && request.method === 'GET') {
      try {
        await edgeCache.put(cacheKey, response.clone());
      } catch {
        // Ignore edge cache put errors on workers.dev
      }
    }

    return response;
  } catch (err) {
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to fetch Moodle file' },
      502
    );
  }
}

const VAULT_ID_RE = /^[a-f0-9]{64}$/;
const VAULT_MAX_BYTES = 512 * 1024;

async function handleBackupPush(request, env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request body' }, 400);
  }

  const vaultId = body && typeof body.vaultId === 'string' ? body.vaultId : '';
  if (!VAULT_ID_RE.test(vaultId)) {
    return jsonResponse({ ok: false, error: 'Invalid vaultId' }, 400);
  }

  const payload = body && body.payload;
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload) ||
    payload.v !== 1 ||
    typeof payload.salt !== 'string' ||
    payload.salt.length === 0 ||
    typeof payload.iv !== 'string' ||
    payload.iv.length === 0 ||
    typeof payload.ct !== 'string' ||
    payload.ct.length === 0 ||
    typeof payload.updatedAt !== 'number' ||
    !Number.isFinite(payload.updatedAt)
  ) {
    return jsonResponse({ ok: false, error: 'Invalid encrypted backup payload' }, 400);
  }

  const cleanPayload = {
    v: 1,
    salt: payload.salt,
    iv: payload.iv,
    ct: payload.ct,
    updatedAt: payload.updatedAt,
  };

  const serialized = JSON.stringify(cleanPayload);
  const bytes = textEncoder.encode(serialized).byteLength;
  if (bytes > VAULT_MAX_BYTES) {
    return jsonResponse({ ok: false, error: 'Backup payload exceeds 512 KB limit' }, 413);
  }

  await env.PHOENIX_KV.put(`vault:${vaultId}`, serialized);
  return jsonResponse({ ok: true, updatedAt: cleanPayload.updatedAt, bytes }, 200);
}

async function handleBackupPull(url, env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }

  const vaultId = url.searchParams.get('vault') || '';
  if (!VAULT_ID_RE.test(vaultId)) {
    return jsonResponse({ ok: false, error: 'Invalid vault ID' }, 400);
  }

  const raw = await env.PHOENIX_KV.get(`vault:${vaultId}`);
  if (!raw) {
    return jsonResponse({ error: 'Not found' }, 404);
  }

  try {
    const payload = JSON.parse(raw);
    return jsonResponse({ ok: true, payload }, 200);
  } catch {
    return jsonResponse({ ok: false, error: 'Corrupted vault entry' }, 500);
  }
}

const WIDGET_APP_URL = 'https://dragofreeze2.github.io/project-phoenix/';
const WIDGET_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WIDGET_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WIDGET_PRAYER_ORDER = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const WIDGET_ALADHAN_URL = 'https://api.aladhan.com/v1/timingsByCity?city=Erbil&country=Iraq&method=3';
const WIDGET_OPEN_METEO_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=36.1911&longitude=44.0092&current=temperature_2m,weather_code&timezone=Asia%2FBaghdad';

// Exact UKH Fall 2026 UG-1 Group 2 timetable (mirrors src/data/universityData.ts)
const WIDGET_UKH_TIMETABLE = [
  {
    day: 'Sat',
    dayOfWeek: 6,
    startTime: '11:00',
    endTime: '12:30',
    code: 'CSE109',
    name: 'Computer Fundamentals & Digital Logic',
    room: 'T24',
  },
  {
    day: 'Sat',
    dayOfWeek: 6,
    startTime: '13:00',
    endTime: '14:30',
    code: 'ENG103',
    name: 'Public Speaking',
    room: 'S15',
  },
  {
    day: 'Mon',
    dayOfWeek: 1,
    startTime: '09:00',
    endTime: '10:30',
    code: 'CSE109',
    name: 'Computer Fundamentals & Digital Logic',
    room: 'F11',
  },
  {
    day: 'Mon',
    dayOfWeek: 1,
    startTime: '11:00',
    endTime: '12:30',
    code: 'MAT119',
    name: 'Mathematics for AI',
    room: 'F16',
  },
  {
    day: 'Mon',
    dayOfWeek: 1,
    startTime: '13:00',
    endTime: '14:30',
    code: 'CSE102',
    name: 'Problem Solving Techniques',
    room: 'F23',
  },
  {
    day: 'Mon',
    dayOfWeek: 1,
    startTime: '15:00',
    endTime: '16:30',
    code: 'ENG103',
    name: 'Public Speaking',
    room: 'S15',
  },
  {
    day: 'Tue',
    dayOfWeek: 2,
    startTime: '11:00',
    endTime: '12:30',
    code: 'MAT119',
    name: 'Mathematics for AI',
    room: 'W8',
  },
  {
    day: 'Tue',
    dayOfWeek: 2,
    startTime: '13:00',
    endTime: '14:30',
    code: 'CSE102',
    name: 'Problem Solving Techniques',
    room: 'G15',
  },
];

function parseClockMinutes(hhmm) {
  if (typeof hhmm !== 'string') return null;
  const match = hhmm.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return {
    minutes: h * 60 + m,
    formatted: `${pad2(h)}:${pad2(m)}`,
  };
}

function formatWidgetMinutesInText(minutesUntil) {
  const mins = Math.max(1, Math.round(minutesUntil));
  if (mins < 60) {
    return `in ${mins}m`;
  }
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `in ${h}h ${m}m` : `in ${h}h`;
}

function formatWidgetDeadlineInText(msUntilDue) {
  const totalMins = Math.max(1, Math.round(msUntilDue / 60_000));
  if (totalMins < 60) {
    return `in ${totalMins}m`;
  }
  const totalHours = Math.floor(totalMins / 60);
  if (totalHours < 6) {
    const remMins = totalMins % 60;
    return remMins > 0 ? `in ${totalHours}h ${remMins}m` : `in ${totalHours}h`;
  }
  if (totalHours < 48) {
    return `in ${Math.round(totalMins / 60)}h`;
  }
  return `in ${Math.round(totalHours / 24)}d`;
}

function wmoWeatherLabel(code) {
  if (typeof code !== 'number' || !Number.isFinite(code)) return 'Clear';
  if (code === 0) return 'Clear';
  if (code === 1 || code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code >= 85 && code <= 86) return 'Snow Showers';
  if (code >= 95) return 'Storm';
  return 'Clear';
}

function computeNextUkhClass(erbilDateObj) {
  const todayDow = erbilDateObj.getUTCDay();
  const currentMinutes = erbilDateObj.getUTCHours() * 60 + erbilDateObj.getUTCMinutes();

  let best = null;
  let bestDelta = Infinity;

  for (const slot of WIDGET_UKH_TIMETABLE) {
    const startParsed = parseClockMinutes(slot.startTime);
    const endParsed = parseClockMinutes(slot.endTime);
    if (!startParsed || !endParsed) continue;

    let dayOffset = (slot.dayOfWeek - todayDow + 7) % 7;
    if (dayOffset === 0 && endParsed.minutes <= currentMinutes) {
      dayOffset = 7;
    }

    const delta = dayOffset * 1440 + startParsed.minutes - currentMinutes;
    if (delta < bestDelta) {
      bestDelta = delta;
      best = {
        code: slot.code,
        name: slot.name,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
        isToday: dayOffset === 0,
      };
    }
  }

  return best;
}

async function fetchCachedJson(cacheKeyUrl, upstreamUrl, maxAgeSeconds) {
  const edgeCache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  const cacheReq = new Request(cacheKeyUrl, { method: 'GET' });

  if (edgeCache) {
    try {
      const hit = await edgeCache.match(cacheReq);
      if (hit && hit.ok) {
        return await hit.json();
      }
    } catch {
      // Ignore edge cache read errors
    }
  }

  const fetchInit = {
    method: 'GET',
    headers: { Accept: 'application/json' },
  };
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    fetchInit.signal = AbortSignal.timeout(5000);
  }

  const res = await fetch(upstreamUrl, fetchInit);
  if (!res.ok) {
    return null;
  }

  const data = await res.json();

  if (edgeCache) {
    try {
      await edgeCache.put(
        cacheReq,
        new Response(JSON.stringify(data), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${maxAgeSeconds}`,
          },
        })
      );
    } catch {
      // Ignore edge cache put errors
    }
  }

  return data;
}

const WIDGET_PRAYER_LABELS = {
  fajr: 'Fajr',
  dhuhr: 'Dhuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha',
};

const WIDGET_IQAMA_OFFSETS_MIN = {
  fajr: 20,
  dhuhr: 15,
  asr: 15,
  maghrib: 10,
  isha: 15,
};

async function fetchNextSyncedPrayerFromKv(env, nowMs) {
  if (!env || !env.PHOENIX_KV) return null;
  try {
    const stored = await readStoredState(env.PHOENIX_KV);
    if (!stored || !Array.isArray(stored.events) || stored.events.length === 0) {
      return null;
    }

    let nearest = null;
    for (const ev of stored.events) {
      if (!ev || typeof ev.id !== 'string' || typeof ev.fireAtMs !== 'number') continue;
      const match = ev.id.match(/^phoenix-(fajr|dhuhr|asr|maghrib|isha)-at-/i);
      if (!match) continue;
      const key = match[1].toLowerCase();
      const iqamaOffsetMin = WIDGET_IQAMA_OFFSETS_MIN[key] || 0;
      const iqamaAtMs = ev.fireAtMs + iqamaOffsetMin * 60000;
      // Stay on this prayer until its Iqama finishes
      if (iqamaAtMs <= nowMs) continue;
      const isIqama = ev.fireAtMs <= nowMs && nowMs < iqamaAtMs;
      const targetMs = isIqama ? iqamaAtMs : ev.fireAtMs;
      if (!nearest || targetMs < nearest.targetMs) {
        nearest = { key, fireAtMs: ev.fireAtMs, iqamaAtMs, targetMs, isIqama };
      }
    }

    if (!nearest) return null;

    const adhanAt = new Date(nearest.fireAtMs + BAGHDAD_OFFSET_MS);
    const iqamaAt = new Date(nearest.iqamaAtMs + BAGHDAD_OFFSET_MS);
    const adhanTime = `${pad2(adhanAt.getUTCHours())}:${pad2(adhanAt.getUTCMinutes())}`;
    const iqamaTime = `${pad2(iqamaAt.getUTCHours())}:${pad2(iqamaAt.getUTCMinutes())}`;
    const minutesUntil = Math.max(1, Math.round((nearest.targetMs - nowMs) / 60000));
    return {
      name: WIDGET_PRAYER_LABELS[nearest.key] || nearest.key,
      time: nearest.isIqama ? iqamaTime : adhanTime,
      adhanTime,
      iqamaTime,
      isIqama: nearest.isIqama,
      inText: formatWidgetMinutesInText(minutesUntil),
      minutesUntil,
    };
  } catch {
    return null;
  }
}

async function fetchErbilNextPrayer(erbilDateObj, env, nowMs) {
  const fromKv = await fetchNextSyncedPrayerFromKv(env, nowMs);
  if (fromKv) {
    return fromKv;
  }

  try {
    const isoDate = `${erbilDateObj.getUTCFullYear()}-${pad2(erbilDateObj.getUTCMonth() + 1)}-${pad2(erbilDateObj.getUTCDate())}`;
    const cacheKey = `https://phoenix-widget-cache.internal/aladhan/erbil/${isoDate}`;
    const payload = await fetchCachedJson(cacheKey, WIDGET_ALADHAN_URL, 21600);
    const timings = payload && payload.data && payload.data.timings;
    if (!timings || typeof timings !== 'object') {
      return null;
    }

    const currentMinutes = erbilDateObj.getUTCHours() * 60 + erbilDateObj.getUTCMinutes();
    const parsedPrayers = [];
    for (const name of WIDGET_PRAYER_ORDER) {
      const parsed = parseClockMinutes(timings[name]);
      if (parsed) {
        parsedPrayers.push({ name, minutes: parsed.minutes, time: parsed.formatted });
      }
    }
    if (parsedPrayers.length === 0) {
      return null;
    }

    for (const p of parsedPrayers) {
      const key = p.name.toLowerCase();
      const iqamaOffset = WIDGET_IQAMA_OFFSETS_MIN[key] || 0;
      const iqamaMinutes = p.minutes + iqamaOffset;
      if (currentMinutes < iqamaMinutes) {
        const isIqama = currentMinutes >= p.minutes && iqamaOffset > 0;
        const iqamaTotal = iqamaMinutes % (24 * 60);
        const iqamaTime = `${pad2(Math.floor(iqamaTotal / 60))}:${pad2(iqamaTotal % 60)}`;
        const minutesUntil = Math.max(1, (isIqama ? iqamaMinutes : p.minutes) - currentMinutes);
        return {
          name: p.name,
          time: isIqama ? iqamaTime : p.time,
          adhanTime: p.time,
          iqamaTime: iqamaOffset > 0 ? iqamaTime : null,
          isIqama,
          inText: formatWidgetMinutesInText(minutesUntil),
          minutesUntil,
        };
      }
    }

    const tomorrowFajr = parsedPrayers[0];
    const minutesUntil = 24 * 60 - currentMinutes + tomorrowFajr.minutes;
    return {
      name: tomorrowFajr.name,
      time: tomorrowFajr.time,
      inText: formatWidgetMinutesInText(minutesUntil),
      minutesUntil,
    };
  } catch {
    return null;
  }
}

async function fetchErbilWeather() {
  try {
    const cacheKey = 'https://phoenix-widget-cache.internal/open-meteo/erbil';
    const payload = await fetchCachedJson(cacheKey, WIDGET_OPEN_METEO_URL, 1800);
    const current = payload && payload.current;
    if (!current || typeof current.temperature_2m !== 'number' || !Number.isFinite(current.temperature_2m)) {
      return null;
    }
    return {
      tempC: Math.round(current.temperature_2m),
      label: wmoWeatherLabel(current.weather_code),
    };
  } catch {
    return null;
  }
}

async function fetchNextMoodleDeadline(env, nowMs) {
  try {
    const result = await fetchMoodleCalendarEvents(env);
    if (!result || !result.ok || !Array.isArray(result.events) || result.events.length === 0) {
      return null;
    }

    let nearest = null;
    let nearestDueMs = Infinity;

    for (const ev of result.events) {
      if (!ev || typeof ev.title !== 'string' || !ev.title.trim()) continue;
      const dueMs = getMoodleEventDueMs(ev);
      if (dueMs === null || dueMs <= nowMs) continue;
      if (dueMs < nearestDueMs) {
        nearestDueMs = dueMs;
        nearest = ev;
      }
    }

    if (!nearest) {
      return null;
    }

    const msUntilDue = nearestDueMs - nowMs;
    return {
      title: nearest.title,
      dueDate: nearest.dueDate,
      dueTime: nearest.dueTime || null,
      inText: formatWidgetDeadlineInText(msUntilDue),
      isUrgent: msUntilDue <= 48 * 3600_000,
    };
  } catch {
    return null;
  }
}

export async function handleWidgetSummaryGet(env, nowMs = Date.now()) {
  const erbilNow = new Date(nowMs + BAGHDAD_OFFSET_MS);
  const erbilDate = `${WIDGET_WEEKDAYS[erbilNow.getUTCDay()]}, ${WIDGET_MONTHS[erbilNow.getUTCMonth()]} ${erbilNow.getUTCDate()}`;
  const nextClass = computeNextUkhClass(erbilNow);

  const [nextPrayer, nextDeadline, weather] = await Promise.all([
    fetchErbilNextPrayer(erbilNow, env, nowMs),
    fetchNextMoodleDeadline(env, nowMs),
    fetchErbilWeather(),
  ]);

  const body = {
    erbilDate,
    nextPrayer,
    nextClass,
    nextDeadline,
    weather,
    appUrl: WIDGET_APP_URL,
    updatedAt: nowMs,
  };

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=180',
      ...CORS_HEADERS,
    },
  });
}

function isPrivateOrBlockedHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost')
  ) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^0\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (/^(fc|fd|fe80)/i.test(h)) return true;
  return false;
}

async function handleAiFetchGet(workerUrl) {
  const rawTarget = (workerUrl.searchParams.get('url') || '').trim();
  if (!rawTarget) {
    return jsonResponse({ ok: false, error: 'Missing url query parameter' }, 400);
  }

  let target;
  try {
    target = new URL(rawTarget);
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid URL' }, 400);
  }

  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    return jsonResponse({ ok: false, error: 'Only http/https URLs are allowed' }, 400);
  }
  if (isPrivateOrBlockedHost(target.hostname)) {
    return jsonResponse({ ok: false, error: 'Private or local addresses are blocked' }, 403);
  }

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(target.toString(), {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; ProjectPhoenixBot/1.0; +https://dragofreeze2.github.io/project-phoenix/)',
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5',
      },
      signal: ctrl.signal,
    });

    if (!res.ok) {
      return jsonResponse(
        { ok: false, status: res.status, error: `Upstream HTTP ${res.status}` },
        502
      );
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const rawText = (await res.text()).slice(0, 300_000);

    let title = '';
    let text = rawText;

    if (contentType.includes('text/html') || /<html[\s>]/i.test(rawText.slice(0, 500))) {
      const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (titleMatch && titleMatch[1]) {
        title = decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim());
      }
      const cleanedHtml = rawText
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');
      text = decodeHtmlEntities(stripHtml(cleanedHtml)).replace(/\s+/g, ' ').trim();
    } else {
      text = rawText.trim();
    }

    return jsonResponse({
      ok: true,
      url: res.url || target.toString(),
      title: title || target.hostname,
      contentType,
      text: text.slice(0, 12_000),
    });
  } catch (err) {
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Fetch failed' },
      502
    );
  } finally {
    clearTimeout(timeout);
  }
}

const DEV_INBOX_KV_KEY = 'dev:inbox:list';
const DEV_INBOX_TTL_SECONDS = 14 * 24 * 3600;
const DEV_INBOX_MAX_ITEMS = 12;

async function createGitHubIssueForDevTicket(ticket, origin, env) {
  const token =
    env && typeof env.GITHUB_TOKEN === 'string' ? env.GITHUB_TOKEN.trim() : '';
  if (!token) return null;

  const repo =
    (env && typeof env.GITHUB_REPO === 'string' && env.GITHUB_REPO.trim()) ||
    'DragoFreeze2/project-phoenix';

  const ctx = ticket.context && typeof ticket.context === 'object' ? ticket.context : {};
  const screenshotUrl = ticket.hasScreenshot
    ? `${origin}/dev/screenshot?id=${encodeURIComponent(ticket.id)}`
    : '';
  const recentLogs = Array.isArray(ctx.recentLogs) ? ctx.recentLogs : [];

  const bodyLines = [
    `## User Feedback`,
    ticket.userFeedback || '_No raw feedback provided._',
    '',
    `## Phoenix AI Diagnosis`,
    ticket.aiSummary || '_No diagnosis provided._',
    '',
    `## App Context`,
    `- **Ticket ID:** \`${ticket.id}\``,
    ctx.openBuilding ? `- **Screen / Building:** \`${ctx.openBuilding}\`${ctx.heading ? ` (${ctx.heading})` : ''}` : '',
    ctx.viewport ? `- **Viewport:** \`${ctx.viewport}\` (${ctx.orientation || 'unknown'})` : '',
    typeof ctx.standalone === 'boolean' ? `- **Standalone PWA/IPA:** \`${ctx.standalone}\`` : '',
    ctx.url ? `- **URL:** ${ctx.url}` : '',
    '',
    screenshotUrl ? `## Screenshot\n![App Screenshot](${screenshotUrl})\n` : '',
    recentLogs.length > 0
      ? `## Recent Diagnostic Logs\n\`\`\`\n${recentLogs.join('\n')}\n\`\`\`\n`
      : '',
    `_Created automatically by Phoenix AI at ${ticket.createdAt}_`,
  ].filter((line) => line !== '');

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'ProjectPhoenix-Worker/1.0',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        title: `[Phoenix AI] ${ticket.title}`,
        body: bodyLines.join('\n'),
        labels: ['phoenix-ai'],
      }),
      signal: ctrl.signal,
    });

    if (!res.ok) return null;
    const data = await res.json();
    if (data && typeof data.number === 'number' && typeof data.html_url === 'string') {
      return { issueNumber: data.number, issueUrl: data.html_url };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function handleDevInboxPost(request, env, origin) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400);
  }
  if (!body || typeof body !== 'object') {
    return jsonResponse({ ok: false, error: 'Missing JSON payload' }, 400);
  }

  const id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const title = String(body.title || 'App Feedback').trim().slice(0, 140) || 'App Feedback';
  const userFeedback = String(body.userFeedback || '').trim().slice(0, 4000);
  const aiSummary = String(body.aiSummary || '').trim().slice(0, 4000);
  const context =
    body.context && typeof body.context === 'object' ? body.context : {};
  const createdAt = new Date().toISOString();

  let hasScreenshot = false;
  const rawShot = typeof body.screenshotDataUrl === 'string' ? body.screenshotDataUrl.trim() : '';
  if (
    rawShot.startsWith('data:image/') &&
    rawShot.includes(';base64,') &&
    rawShot.length <= 2_200_000
  ) {
    await env.PHOENIX_KV.put(`dev:shot:${id}`, rawShot, {
      expirationTtl: DEV_INBOX_TTL_SECONDS,
    });
    hasScreenshot = true;
  }

  const ticket = {
    id,
    title,
    userFeedback,
    aiSummary,
    context,
    hasScreenshot,
    createdAt,
  };

  const ghIssue = await createGitHubIssueForDevTicket(ticket, origin, env);
  if (ghIssue) {
    ticket.githubIssueNumber = ghIssue.issueNumber;
    ticket.githubIssueUrl = ghIssue.issueUrl;
  }

  let existing = [];
  try {
    const raw = await env.PHOENIX_KV.get(DEV_INBOX_KV_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) existing = parsed;
    }
  } catch {
    existing = [];
  }

  const nextList = [ticket, ...existing].slice(0, DEV_INBOX_MAX_ITEMS);
  await env.PHOENIX_KV.put(DEV_INBOX_KV_KEY, JSON.stringify(nextList), {
    expirationTtl: DEV_INBOX_TTL_SECONDS,
  });

  return jsonResponse(
    {
      ok: true,
      id,
      hasScreenshot,
      issueNumber: ghIssue?.issueNumber ?? null,
      issueUrl: ghIssue?.issueUrl ?? null,
      ticket,
    },
    200
  );
}

async function handleDevInboxGet(url, env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }
  let items = [];
  try {
    const raw = await env.PHOENIX_KV.get(DEV_INBOX_KV_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) items = parsed;
    }
  } catch {
    items = [];
  }

  const origin = url.origin;
  const enriched = items.map((t) => ({
    ...t,
    screenshotUrl: t.hasScreenshot
      ? `${origin}/dev/screenshot?id=${encodeURIComponent(t.id)}`
      : null,
  }));

  return jsonResponse({ ok: true, count: enriched.length, items: enriched }, 200);
}

async function handleDevScreenshotGet(url, env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }
  const id = (url.searchParams.get('id') || '').trim();
  if (!id || !/^dev-[a-z0-9-]+$/i.test(id)) {
    return jsonResponse({ ok: false, error: 'Invalid screenshot id' }, 400);
  }
  const dataUrl = await env.PHOENIX_KV.get(`dev:shot:${id}`);
  if (!dataUrl) {
    return jsonResponse({ ok: false, error: 'Screenshot not found' }, 404);
  }

  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return jsonResponse({ ok: false, error: 'Corrupt screenshot data' }, 500);
  }
  const mimeType = match[1];
  const binaryStr = atob(match[2]);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i += 1) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Cache-Control': 'private, max-age=3600',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

async function handleDevInboxDelete(url, env) {
  if (!env.PHOENIX_KV) {
    return jsonResponse({ ok: false, error: 'PHOENIX_KV binding is not configured' }, 500);
  }
  const id = (url.searchParams.get('id') || '').trim();
  if (!id) {
    await env.PHOENIX_KV.delete(DEV_INBOX_KV_KEY);
    return jsonResponse({ ok: true, cleared: 'all' }, 200);
  }

  let items = [];
  try {
    const raw = await env.PHOENIX_KV.get(DEV_INBOX_KV_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) items = parsed;
    }
  } catch {
    items = [];
  }

  const filtered = items.filter((t) => t && t.id !== id);
  await env.PHOENIX_KV.put(DEV_INBOX_KV_KEY, JSON.stringify(filtered), {
    expirationTtl: DEV_INBOX_TTL_SECONDS,
  });
  await env.PHOENIX_KV.delete(`dev:shot:${id}`);
  return jsonResponse({ ok: true, removed: id, remaining: filtered.length }, 200);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/') {
      return jsonResponse({
        ok: true,
        service: 'phoenix-prayer-push',
        hasKeys: Boolean(getVapidPublicKey(env) && env.VAPID_PRIVATE_KEY),
        hasVapidPublic: Boolean(getVapidPublicKey(env)),
        hasVapidPrivate: Boolean(env.VAPID_PRIVATE_KEY),
        hasKv: Boolean(env.PHOENIX_KV),
        hasMoodle: Boolean(env.MOODLE_ICS_URL),
        hasMoodleApi: Boolean(env.MOODLE_TOKEN),
        hasCallMeBot: Boolean(env.CALLMEBOT_USER),
        hasGemini: Boolean(env.GEMINI_API_KEY),
        hasGitHubIssues: Boolean(env.GITHUB_TOKEN),
      });
    }

    if (request.method === 'GET' && url.pathname === '/widget/summary') {
      return handleWidgetSummaryGet(env);
    }

    if (request.method === 'POST' && url.pathname === '/subscribe') {
      return handleSubscribe(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/test') {
      return handleTest(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/health') {
      return handleHealthPost(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      return handleHealthGet(env);
    }

    if (request.method === 'POST' && url.pathname === '/backup/push') {
      return handleBackupPush(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/backup/pull') {
      return handleBackupPull(url, env);
    }

    if (request.method === 'GET' && url.pathname === '/moodle/calendar') {
      return handleMoodleCalendarGet(env);
    }

    if (request.method === 'GET' && url.pathname === '/moodle/sync') {
      return handleMoodleSyncGet(env);
    }

    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/moodle/file') {
      return handleMoodleFileGet(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/moodle/alert') {
      return handleMoodleAlertGet(request, env);
    }

    if (request.method === 'GET' && url.pathname === '/moodle/alerts') {
      return handleMoodleAlertsGet(env);
    }

    if (request.method === 'POST' && url.pathname === '/moodle/webhook') {
      return handleMoodleWebhookPost(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/moodle/test-alert') {
      return handleMoodleTestAlertPost(request, env);
    }

    if (request.method === 'POST' && url.pathname === '/callmebot/test') {
      let text = 'Project Phoenix test call. Your Telegram call alerts are working.';
      try {
        const body = await request.json();
        if (body && typeof body.text === 'string' && body.text.trim()) {
          text = body.text.trim();
        }
      } catch {
        // Optional JSON body
      }
      const result = await triggerCallMeBotCall(env, text);
      return jsonResponse(result, result.skipped ? 400 : result.ok ? 200 : 502);
    }

    if (request.method === 'GET' && url.pathname === '/ai/fetch') {
      return handleAiFetchGet(url);
    }

    if (request.method === 'POST' && url.pathname === '/dev/inbox') {
      return handleDevInboxPost(request, env, url.origin);
    }

    if (request.method === 'GET' && url.pathname === '/dev/inbox') {
      return handleDevInboxGet(url, env);
    }

    if (request.method === 'GET' && url.pathname === '/dev/screenshot') {
      return handleDevScreenshotGet(url, env);
    }

    if (request.method === 'DELETE' && url.pathname === '/dev/inbox') {
      return handleDevInboxDelete(url, env);
    }

    return jsonResponse({ ok: false, error: 'Not Found' }, 404);
  },

  async scheduled(event, env) {
    if (!env.PHOENIX_KV || !getVapidPublicKey(env) || !env.VAPID_PRIVATE_KEY) {
      return;
    }

    const stored = await readStoredState(env.PHOENIX_KV);
    if (!stored || !stored.subscription) {
      return;
    }

    const nowMs =
      event && typeof event.scheduledTime === 'number' && Number.isFinite(event.scheduledTime)
        ? event.scheduledTime
        : Date.now();

    // 1. Prayer push notifications (highest priority — never disrupted by Moodle watcher)
    if (Array.isArray(stored.events)) {
      const currentMinute = Math.floor(nowMs / 60000);

      for (const ev of stored.events) {
        if (!ev || typeof ev.id !== 'string' || typeof ev.fireAtMs !== 'number') {
          continue;
        }
        if (Math.floor(ev.fireAtMs / 60000) !== currentMinute) {
          continue;
        }

        const sentKey = `sent:${ev.id}`;
        const alreadySent = await env.PHOENIX_KV.get(sentKey);
        if (alreadySent) {
          continue;
        }

        try {
          const res = await sendWebPush(
            stored.subscription,
            {
              title: ev.title || 'Project Phoenix',
              body: ev.body || '',
              tag: ev.tag || ev.id,
            },
            env
          );

          if (res.ok) {
            await env.PHOENIX_KV.put(sentKey, '1', { expirationTtl: SENT_TTL_SECONDS });
          } else {
            console.error(`Web Push failed for event ${ev.id}: ${res.status} ${res.statusText}`);
          }

          if (env.CALLMEBOT_USER) {
            const spoken = `${ev.title || 'Prayer time'}. ${ev.body || ''}`.trim();
            await triggerCallMeBotCall(env, spoken);
          }
        } catch (err) {
          console.error(`Error sending Web Push for event ${ev.id}:`, err);
        }
      }
    }

    // 2. Moodle 5-minute Bell-Icon Watcher + 30-minute Silent Grade/File Diff
    try {
      const subscriptions = await getActiveSubscriptions(env.PHOENIX_KV);
      await runScheduledMoodleWatcher(env, subscriptions, nowMs);
    } catch (err) {
      console.error('Scheduled Moodle watcher error:', err);
    }
  },
};
