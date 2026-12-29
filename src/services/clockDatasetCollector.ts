import type { ScannedPrayerClock } from './prayerClockScanner';
import { normalizeVpsBaseUrl } from './phoenixSandbox';

export type ClockSampleSource = 'offline_onnx' | 'gemini' | 'failed';

interface QueuedClockSample {
  id: string;
  imageBase64: string;
  mimeType: string;
  source: ClockSampleSource;
  times: ScannedPrayerClock['times'] | null;
  note?: string;
  capturedAt: string;
}

const DB_NAME = 'phoenix-clock-dataset-v1';
const STORE_NAME = 'samples';
const MAX_QUEUED_SAMPLES = 40;
const MAX_SAMPLE_DIM = 1280;

let flushingPromise: Promise<void> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function compressFileToJpegBase64(file: File): Promise<string | null> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return null;
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SAMPLE_DIM / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    const commaIdx = dataUrl.indexOf(',');
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}

async function putSampleInQueue(sample: QueuedClockSample): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(sample);

      // Keep local offline queue bounded
      const getAllReq = store.getAllKeys();
      getAllReq.onsuccess = () => {
        const keys = (getAllReq.result as string[]).sort();
        while (keys.length > MAX_QUEUED_SAMPLES) {
          const oldest = keys.shift();
          if (oldest) store.delete(oldest);
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } finally {
    db.close();
  }
}

async function getQueuedSamples(): Promise<QueuedClockSample[]> {
  const db = await openDb();
  if (!db) return [];
  try {
    return await new Promise<QueuedClockSample[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as QueuedClockSample[]) : []);
      req.onerror = () => resolve([]);
    });
  } finally {
    db.close();
  }
}

async function deleteQueuedSample(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

async function uploadOneSample(
  sample: QueuedClockSample,
  vpsUrl: string,
  vpsToken: string
): Promise<boolean> {
  const base = normalizeVpsBaseUrl(vpsUrl);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`${base}/media/clock-samples`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${vpsToken}`,
      },
      body: JSON.stringify({
        imageBase64: sample.imageBase64,
        mimeType: sample.mimeType,
        source: sample.source,
        times: sample.times,
        capturedAt: sample.capturedAt,
        ...(sample.note ? { note: sample.note } : {}),
      }),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Flushes any queued prayer-clock training photos to phoenix-vm.
 * Silent best-effort: never throws or interrupts the user.
 */
export function flushClockSampleQueue(vpsUrl?: string, vpsToken?: string): Promise<void> {
  const cleanToken = vpsToken?.trim() || '';
  if (!cleanToken) return Promise.resolve();
  if (typeof navigator !== 'undefined' && !navigator.onLine) return Promise.resolve();
  if (flushingPromise) return flushingPromise;

  flushingPromise = (async () => {
    const queued = await getQueuedSamples();
    if (queued.length === 0) return;
    for (const sample of queued) {
      const ok = await uploadOneSample(sample, vpsUrl || '', cleanToken);
      if (ok) {
        await deleteQueuedSample(sample.id);
      } else {
        // Stop on first network/404 failure so we don't spam retries while VPS is updating
        break;
      }
    }
  })()
    .catch(() => {})
    .finally(() => {
      flushingPromise = null;
    });

  return flushingPromise;
}

/**
 * Silently saves every prayer-clock scan photo + metadata (offline IndexedDB queue -> VPS archive).
 * Works in Airplane Mode and uploads automatically the next time the phone is online.
 */
export function saveClockSampleForTraining(opts: {
  file: File;
  source: ClockSampleSource;
  times: ScannedPrayerClock['times'] | null;
  note?: string;
  vpsUrl?: string;
  vpsToken?: string;
}): void {
  void (async () => {
    const imageBase64 = await compressFileToJpegBase64(opts.file);
    if (!imageBase64) return;
    const sample: QueuedClockSample = {
      id: `clk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      imageBase64,
      mimeType: 'image/jpeg',
      source: opts.source,
      times: opts.times,
      ...(opts.note ? { note: opts.note.slice(0, 240) } : {}),
      capturedAt: new Date().toISOString(),
    };
    await putSampleInQueue(sample);
    await flushClockSampleQueue(opts.vpsUrl, opts.vpsToken);
  })();
}
