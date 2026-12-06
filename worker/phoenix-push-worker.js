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
const SUBSCRIPTION_KV_KEY = 'phoenix:sub:default';
const HEALTH_KV_KEY = 'phoenix:health:v1';
const HEALTH_MAX_DAYS = 30;
const SENT_TTL_SECONDS = 300;
const VAPID_EXPIRY_SECONDS = 12 * 3600;
const RECORD_SIZE = 4096;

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
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    throw new Error('Missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY');
  }

  const subject = env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT;
  const [authorization, body] = await Promise.all([
    createVapidAuthHeader(subscription.endpoint, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, subject),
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
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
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
        if (start && title) {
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

export async function handleMoodleCalendarGet(env) {
  const icsUrl = typeof env.MOODLE_ICS_URL === 'string' ? env.MOODLE_ICS_URL.trim() : '';
  if (!icsUrl) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        error: 'MOODLE_ICS_URL secret not configured',
        events: [],
      },
      200
    );
  }

  try {
    const res = await fetch(icsUrl, {
      method: 'GET',
      headers: {
        Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.8',
      },
    });
    if (!res.ok) {
      return jsonResponse(
        {
          ok: false,
          configured: true,
          error: `Moodle ICS upstream returned HTTP ${res.status}`,
          events: [],
        },
        502
      );
    }

    const icsText = await res.text();
    const events = parseMoodleIcs(icsText);
    return jsonResponse(
      {
        ok: true,
        configured: true,
        fetchedAt: new Date().toISOString(),
        count: events.length,
        events,
      },
      200
    );
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : 'Failed to fetch Moodle calendar',
        events: [],
      },
      502
    );
  }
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
        hasKeys: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
        hasKv: Boolean(env.PHOENIX_KV),
        hasMoodle: Boolean(env.MOODLE_ICS_URL),
      });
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

    if (request.method === 'GET' && url.pathname === '/moodle/calendar') {
      return handleMoodleCalendarGet(env);
    }

    return jsonResponse({ ok: false, error: 'Not Found' }, 404);
  },

  async scheduled(_controller, env) {
    if (!env.PHOENIX_KV || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
      return;
    }

    const stored = await readStoredState(env.PHOENIX_KV);
    if (!stored || !stored.subscription || !Array.isArray(stored.events)) {
      return;
    }

    const currentMinute = Math.floor(Date.now() / 60000);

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
      } catch (err) {
        console.error(`Error sending Web Push for event ${ev.id}:`, err);
      }
    }
  },
};
