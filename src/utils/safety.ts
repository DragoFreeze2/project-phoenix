const EXPLICIT_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const HTTP_SCHEME_RE = /^https?:\/\//i;
const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const VALID_TLD_RE = /^(?:[a-z]{2,}|xn--[a-z0-9-]{2,})$/;

function isValidHttpHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (!host) return false;
  if (host === 'localhost') return true;
  if (host.startsWith('[') && host.endsWith(']')) return true; // IPv6 literal
  if (IPV4_RE.test(host)) {
    return host.split('.').every((octet) => {
      const n = Number(octet);
      return Number.isInteger(n) && n >= 0 && n <= 255;
    });
  }
  if (!host.includes('.') || host.startsWith('.') || host.endsWith('.')) return false;
  const labels = host.split('.');
  if (labels.length < 2) return false;
  const tld = labels[labels.length - 1];
  if (!VALID_TLD_RE.test(tld)) return false;
  return labels.every((label) => label.length <= 63 && DOMAIN_LABEL_RE.test(label));
}

function hasControlOrWhitespace(str: string): boolean {
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** Validates external links so only http/https URLs with real hostnames can ever be opened or rendered in href. */
export function sanitizeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (hasControlOrWhitespace(trimmed)) return '';
  if (trimmed.startsWith('//')) return '';

  // Reject any explicit non-http(s) scheme (javascript:, data:, vbscript:, tel:, mailto:, file:, etc.)
  if (EXPLICIT_SCHEME_RE.test(trimmed) && !HTTP_SCHEME_RE.test(trimmed)) {
    return '';
  }

  try {
    const withProto = HTTP_SCHEME_RE.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (!isValidHttpHostname(parsed.hostname)) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export interface ExtractedUrlMatch {
  url: string;
  raw: string;
}

/** Extracts the first http/https URL along with its exact matched raw substring so callers can strip it cleanly. */
export function extractFirstUrlMatch(text: string): ExtractedUrlMatch | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return null;
  const raw = match[0].replace(/[.,;!?\]]+$/, '');
  const url = sanitizeHttpUrl(raw);
  if (!url) return null;
  return { url, raw };
}

/** Extracts the first http/https URL embedded inside a Telegram/Instagram/WhatsApp share text. */
export function extractFirstUrl(text: string): string {
  return extractFirstUrlMatch(text)?.url ?? '';
}

export function clampNumber(value: number, min: number, max: number, fallback = min): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function newId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
