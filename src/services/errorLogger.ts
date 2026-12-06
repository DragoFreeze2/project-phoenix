export type DiagLevel = 'info' | 'warn' | 'error';

export interface DiagEntry {
  id: string;
  ts: string; // ISO timestamp
  level: DiagLevel;
  scope: string; // e.g. 'runtime', 'health-sync', 'push', 'masjid'
  message: string;
  detail?: string;
}

const DIAG_STORAGE_KEY = 'phoenix_diag_log_v1';
const MAX_DIAG_ENTRIES = 80;

const listeners = new Set<() => void>();
let entriesCache: DiagEntry[] | null = null;
let globalLoggerInstalled = false;
let seqCounter = 0;

function nextEntryId(): string {
  seqCounter = (seqCounter + 1) % 1_000_000;
  return `diag-${Date.now().toString(36)}-${seqCounter.toString(36)}`;
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function safeFormatUnknown(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) {
    return value.message ? `${value.name}: ${value.message}` : value.name;
  }
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

function isValidEntry(raw: unknown): raw is DiagEntry {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.ts === 'string' &&
    (obj.level === 'info' || obj.level === 'warn' || obj.level === 'error') &&
    typeof obj.scope === 'string' &&
    typeof obj.message === 'string' &&
    (obj.detail === undefined || typeof obj.detail === 'string')
  );
}

function loadEntriesFromStorage(): DiagEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DIAG_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidEntry).slice(0, MAX_DIAG_ENTRIES);
  } catch {
    return [];
  }
}

function persistEntries(entries: DiagEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(DIAG_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_DIAG_ENTRIES)));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

function ensureLoaded(): DiagEntry[] {
  if (entriesCache === null) {
    entriesCache = loadEntriesFromStorage();
  }
  return entriesCache;
}

function notifyListeners(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Isolate listener errors
    }
  }
}

export function logDiag(scope: string, level: DiagLevel, message: string, detail?: string): void {
  const cleanScope = truncateText(scope || 'app', 32) || 'app';
  const cleanMsg = truncateText(message || '(empty message)', 280) || '(empty message)';
  const cleanDetail = detail && detail.trim() ? truncateText(detail, 700) : undefined;

  const entry: DiagEntry = {
    id: nextEntryId(),
    ts: new Date().toISOString(),
    level,
    scope: cleanScope,
    message: cleanMsg,
    ...(cleanDetail ? { detail: cleanDetail } : {}),
  };

  const current = ensureLoaded();
  const next = [entry, ...current].slice(0, MAX_DIAG_ENTRIES);
  entriesCache = next;
  persistEntries(next);
  notifyListeners();
}

export function getDiagLog(): DiagEntry[] {
  return [...ensureLoaded()];
}

export function clearDiagLog(): void {
  entriesCache = [];
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(DIAG_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  notifyListeners();
}

export function subscribeDiagLog(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function formatDiagLogText(): string {
  const entries = ensureLoaded();
  if (entries.length === 0) {
    return 'Project Phoenix Diagnostics Log — 0 entries.';
  }
  const lines = entries.map((e) => {
    const levelTag = e.level.toUpperCase().padEnd(5, ' ');
    const base = `${e.ts} [${levelTag}] [${e.scope}] ${e.message}`;
    return e.detail ? `${base}\n    ${e.detail.replace(/\r?\n/g, '\n    ')}` : base;
  });
  return `Project Phoenix Diagnostics Log (${entries.length} entries, newest first)\n${lines.join('\n')}`;
}

export function installGlobalErrorLogger(): void {
  if (globalLoggerInstalled || typeof window === 'undefined') return;
  globalLoggerInstalled = true;

  window.addEventListener('error', (event: ErrorEvent) => {
    const errObj = event.error instanceof Error ? event.error : null;
    const message = event.message || errObj?.message || 'Uncaught runtime error';
    const location =
      event.filename
        ? `${event.filename}:${event.lineno || 0}:${event.colno || 0}`
        : '';
    const stack = errObj?.stack ? errObj.stack : '';
    const detail = [location, stack].filter(Boolean).join('\n') || undefined;
    logDiag('runtime', 'error', message, detail);
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    if (reason instanceof Error) {
      logDiag(
        'runtime',
        'error',
        `Unhandled rejection: ${reason.message || reason.name}`,
        reason.stack || undefined
      );
      return;
    }
    logDiag('runtime', 'error', `Unhandled rejection: ${safeFormatUnknown(reason)}`);
  });

  if (typeof console !== 'undefined' && typeof console.error === 'function') {
    const originalConsoleError = console.error.bind(console);
    let inConsoleError = false;

    console.error = (...args: unknown[]) => {
      originalConsoleError(...args);
      if (inConsoleError) return;
      inConsoleError = true;
      try {
        const firstErr = args.find((a): a is Error => a instanceof Error);
        const message = args.length > 0 ? args.map(safeFormatUnknown).join(' ') : 'console.error()';
        const detail = firstErr?.stack || undefined;
        logDiag('console', 'error', message, detail);
      } catch {
        // Never allow diagnostic logging to break console.error
      } finally {
        inConsoleError = false;
      }
    };
  }
}
