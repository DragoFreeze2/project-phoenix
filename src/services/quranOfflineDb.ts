import type { MushafPageData, QuranSearchHit } from './masjidApi';

const QURAN_DB_NAME = 'phoenix-quran-offline-v1';
const QURAN_DB_VERSION = 1;
const PAGES_STORE = 'pages';
const VERSE_PAGES_STORE = 'versePages';

export const QURAN_FONT_CACHE_NAME = 'phoenix-quran-fonts-v1';
export const QURAN_TOTAL_PAGES = 604;
export const UTHMANI_FALLBACK_FONT_URL =
  'https://verses.quran.foundation/fonts/quran/hafs/uthmanic_hafs/UthmanicHafs1Ver18.woff2';

export interface OfflineQuranStatus {
  cachedPages: number;
  totalPages: number;
  cachedTajweedFonts: number;
  cachedPlainFonts: number;
  hasFallbackFont: boolean;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openQuranDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(QURAN_DB_NAME, QURAN_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PAGES_STORE)) {
          db.createObjectStore(PAGES_STORE, { keyPath: 'page' });
        }
        if (!db.objectStoreNames.contains(VERSE_PAGES_STORE)) {
          db.createObjectStore(VERSE_PAGES_STORE, { keyPath: 'verseKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function isValidMushafPage(data: unknown): data is MushafPageData {
  if (!data || typeof data !== 'object') return false;
  const p = data as MushafPageData;
  return (
    typeof p.page === 'number' &&
    p.page >= 1 &&
    p.page <= QURAN_TOTAL_PAGES &&
    Array.isArray(p.ayahs) &&
    p.ayahs.length > 0 &&
    Array.isArray(p.ayahs[0].words) &&
    typeof p.ayahs[0].words[0]?.codeV2 === 'string' &&
    p.ayahs[0].words[0].codeV2.length > 0
  );
}

export async function getOfflineMushafPage(page: number): Promise<MushafPageData | null> {
  const db = await openQuranDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PAGES_STORE, 'readonly');
      const req = tx.objectStore(PAGES_STORE).get(page);
      req.onsuccess = () => {
        const val = req.result;
        resolve(isValidMushafPage(val) ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveOfflineMushafPage(data: MushafPageData): Promise<void> {
  const db = await openQuranDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([PAGES_STORE, VERSE_PAGES_STORE], 'readwrite');
      tx.objectStore(PAGES_STORE).put(data);
      const vpStore = tx.objectStore(VERSE_PAGES_STORE);
      for (const ayah of data.ayahs) {
        if (ayah.verseKey) {
          vpStore.put({ verseKey: ayah.verseKey, page: data.page });
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getOfflineVersePage(verseKey: string): Promise<number | null> {
  const db = await openQuranDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VERSE_PAGES_STORE, 'readonly');
      const req = tx.objectStore(VERSE_PAGES_STORE).get(verseKey);
      req.onsuccess = () => {
        const res = req.result as { verseKey: string; page: number } | undefined;
        if (res && typeof res.page === 'number' && res.page >= 1 && res.page <= QURAN_TOTAL_PAGES) {
          resolve(res.page);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getOfflineCachedPageNumbers(): Promise<Set<number>> {
  const db = await openQuranDb();
  if (!db) return new Set();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PAGES_STORE, 'readonly');
      const req = tx.objectStore(PAGES_STORE).getAllKeys();
      req.onsuccess = () => {
        const set = new Set<number>();
        for (const k of req.result ?? []) {
          const n = Number(k);
          if (Number.isFinite(n) && n >= 1 && n <= QURAN_TOTAL_PAGES) {
            set.add(n);
          }
        }
        resolve(set);
      };
      req.onerror = () => resolve(new Set());
    } catch {
      resolve(new Set());
    }
  });
}

export async function getOfflineCachedFontPages(mode: 'tajweed' | 'plain'): Promise<Set<number>> {
  const set = new Set<number>();
  if (typeof caches === 'undefined') return set;
  try {
    const cache = await caches.open(QURAN_FONT_CACHE_NAME);
    const keys = await cache.keys();
    const re =
      mode === 'tajweed'
        ? /\/v4\/colrv1\/woff2\/p(\d+)\.woff2$/i
        : /\/v2\/woff2\/p(\d+)\.woff2$/i;
    for (const req of keys) {
      const m = req.url.match(re);
      if (m) {
        const p = Number(m[1]);
        if (p >= 1 && p <= QURAN_TOTAL_PAGES) set.add(p);
      }
    }
  } catch {
    // Cache Storage unavailable
  }
  return set;
}

export async function getOfflineQuranStatus(): Promise<OfflineQuranStatus> {
  const [pages, tajweedFonts, plainFonts] = await Promise.all([
    getOfflineCachedPageNumbers(),
    getOfflineCachedFontPages('tajweed'),
    getOfflineCachedFontPages('plain'),
  ]);

  let hasFallbackFont = false;
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(QURAN_FONT_CACHE_NAME);
      const match = await cache.match(UTHMANI_FALLBACK_FONT_URL);
      hasFallbackFont = Boolean(match);
    } catch {
      hasFallbackFont = false;
    }
  }

  return {
    cachedPages: pages.size,
    totalPages: QURAN_TOTAL_PAGES,
    cachedTajweedFonts: tajweedFonts.size,
    cachedPlainFonts: plainFonts.size,
    hasFallbackFont,
  };
}

export async function searchOfflineQuranPages(
  normalizedQuery: string,
  normalizeFn: (text: string) => string,
  limit = 25
): Promise<QuranSearchHit[]> {
  if (normalizedQuery.length < 2) return [];
  const db = await openQuranDb();
  if (!db) return [];

  return new Promise((resolve) => {
    const hits: QuranSearchHit[] = [];
    const seen = new Set<string>();
    try {
      const tx = db.transaction(PAGES_STORE, 'readonly');
      const req = tx.objectStore(PAGES_STORE).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || hits.length >= limit) {
          resolve(hits);
          return;
        }
        const pageData = cursor.value as MushafPageData;
        if (pageData && Array.isArray(pageData.ayahs)) {
          for (const ayah of pageData.ayahs) {
            if (hits.length >= limit) break;
            if (seen.has(ayah.verseKey)) continue;
            const norm = normalizeFn(ayah.plainArabic);
            if (norm.includes(normalizedQuery)) {
              seen.add(ayah.verseKey);
              hits.push({
                verseKey: ayah.verseKey,
                surahNumber: ayah.surahNumber,
                ayahNumber: ayah.numberInSurah,
                surahNameAr: ayah.surahNameAr,
                surahNameEn: ayah.surahNameEn,
                page: pageData.page,
                textAr: ayah.plainArabic,
              });
            }
          }
        }
        cursor.continue();
      };
      req.onerror = () => resolve(hits);
    } catch {
      resolve(hits);
    }
  });
}

export async function clearOfflineQuranStorage(): Promise<void> {
  const db = await openQuranDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction([PAGES_STORE, VERSE_PAGES_STORE], 'readwrite');
        tx.objectStore(PAGES_STORE).clear();
        tx.objectStore(VERSE_PAGES_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  if (typeof caches !== 'undefined') {
    try {
      await caches.delete(QURAN_FONT_CACHE_NAME);
    } catch {
      // Ignore cache delete errors
    }
  }
}
