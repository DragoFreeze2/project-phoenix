import type { PrayerName, PrayerSettings } from '../types/phoenix';
import { DEFAULT_GEMINI_MODEL } from './gemini.ts';
import { computePrayerSchedule } from './prayers.ts';

export interface ScannedPrayerClock {
  date: string | null; // YYYY-MM-DD if visible on clock/timetable, else null
  times: {
    fajr: string;    // "HH:MM" 24-hour
    sunrise: string; // "HH:MM" 24-hour
    dhuhr: string;   // "HH:MM" 24-hour
    asr: string;     // "HH:MM" 24-hour
    maghrib: string; // "HH:MM" 24-hour
    isha: string;    // "HH:MM" 24-hour
  };
  note?: string;
}

const PRAYER_KEYS: PrayerName[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

const CLOCK_SCAN_PROMPT = `Read this mosque LED prayer clock or prayer timetable photo (Arabic or English labels: الفجر/Fajr, الشروق/Sunrise, الظهر/Dhuhr, العصر/Asr, المغرب/Maghrib, العشاء/Isha).

Return strict JSON matching this exact schema:
{
  "date": "YYYY-MM-DD" | null,
  "times": {
    "fajr": "HH:MM",
    "sunrise": "HH:MM",
    "dhuhr": "HH:MM",
    "asr": "HH:MM",
    "maghrib": "HH:MM",
    "isha": "HH:MM"
  }
}

IMPORTANT RULES:
- Mosque LED clocks display 12-hour times without AM/PM next to each prayer — ALWAYS convert to 24-hour "HH:MM":
  - fajr & sunrise are morning 03:00–08:59
  - dhuhr is 11:00–14:59
  - asr is afternoon 13:00–18:59 (e.g. 2:34 -> "14:34")
  - maghrib is evening 16:00–20:59 (e.g. 4:55 -> "16:55")
  - isha is night 17:30–23:59 (e.g. 6:10 -> "18:10")
- Ignore the current live clock at the very top and temperature at the bottom; read ONLY the 6 prayer rows and the Gregorian date if shown (convert DD/MM/YYYY or DD-MM-YYYY to YYYY-MM-DD, otherwise null).
- Output ONLY valid JSON.`;

function toAsciiDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function normalizeScannedDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const ascii = toAsciiDigits(raw).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ascii);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function normalizePrayerTime(raw: unknown, prayer: PrayerName): string {
  if (typeof raw !== 'string') {
    throw new Error(`Could not read ${prayer} time from the photo.`);
  }
  const ascii = toAsciiDigits(raw).trim();
  const match = /(\d{1,2})\s*[:.]\s*(\d{2})(?:\s*(AM|PM))?/i.exec(ascii);
  if (!match) {
    throw new Error(`Invalid ${prayer} time format ("${raw}").`);
  }

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();

  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    throw new Error(`Out-of-range ${prayer} time ("${raw}").`);
  }

  if (meridiem === 'PM' && hour < 12) {
    hour += 12;
  } else if (meridiem === 'AM' && hour === 12) {
    hour = 0;
  }

  // Defensively convert 12-hour LED afternoon/evening prayers to 24-hour
  if ((prayer === 'asr' || prayer === 'maghrib' || prayer === 'isha') && hour < 12) {
    hour += 12;
  } else if (prayer === 'dhuhr' && hour >= 1 && hour <= 3) {
    hour += 12;
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export async function resizeImageToJpegBase64(file: File, maxDim = 1280): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not decode image file. Try a JPEG or PNG photo.'));
      image.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error('Selected image has empty dimensions.');
    }

    const maxSide = Math.max(naturalW, naturalH);
    const scale = maxSide > maxDim ? maxDim / maxSide : 1;
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const prefix = 'data:image/jpeg;base64,';
    if (dataUrl.startsWith(prefix)) {
      return dataUrl.slice(prefix.length);
    }
    const commaIdx = dataUrl.indexOf(',');
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function scanPrayerClockPhoto(opts: {
  file: File;
  apiKey: string;
  model?: string;
  onStatus?: (status: string) => void;
}): Promise<ScannedPrayerClock> {
  const apiKey = opts.apiKey.trim();
  if (!apiKey) {
    throw new Error('Add your Gemini API key in Settings (Phoenix | % → ⚙) first.');
  }

  // Smaller 960px JPEG uploads much faster on weak masjid LTE while keeping LED digits crisp
  const base64 = await resizeImageToJpegBase64(opts.file, 960);
  const safeModel =
    (opts.model || DEFAULT_GEMINI_MODEL).replace(/[^a-zA-Z0-9._-]/g, '') || DEFAULT_GEMINI_MODEL;

  const cascade: string[] = [];
  for (const m of [
    safeModel,
    'gemini-helium',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
  ]) {
    if (m && !cascade.includes(m)) cascade.push(m);
  }

  let res: Response | null = null;
  let lastErrMsg = '';
  for (let i = 0; i < cascade.length; i += 1) {
    const candidate = cascade[i];
    opts.onStatus?.(`Checking with Gemini (${candidate})…`);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:generateContent`;
      res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: CLOCK_SCAN_PROMPT },
                {
                  inline_data: {
                    mime_type: 'image/jpeg',
                    data: base64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.0,
            responseMimeType: 'application/json',
          },
        }),
      });
    } catch (err) {
      res = null;
      lastErrMsg = err instanceof Error && err.name === 'AbortError'
        ? `Gemini (${candidate}) timed out`
        : err instanceof Error
          ? err.message
          : 'Network error contacting Gemini';
      continue;
    } finally {
      window.clearTimeout(timer);
    }

    if (res.ok) break;

    const errText = await res.text().catch(() => '');
    lastErrMsg = `Gemini API ${res.status}: ${res.statusText}`;
    try {
      const parsedErr = JSON.parse(errText) as { error?: { message?: string } };
      if (parsedErr?.error?.message) {
        lastErrMsg = `Gemini API ${res.status}: ${parsedErr.error.message}`;
      }
    } catch {
      if (errText.trim()) {
        lastErrMsg = `Gemini API ${res.status}: ${errText.slice(0, 180)}`;
      }
    }

    const retryable = res.status === 404 || res.status === 429 || res.status >= 500;
    if (!retryable) {
      throw new Error(lastErrMsg);
    }
    if (i < cascade.length - 1) {
      await new Promise((r) => window.setTimeout(r, 150));
    }
  }

  if (!res || !res.ok) {
    throw new Error(lastErrMsg || 'Gemini servers are temporarily busy. Please try again.');
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const rawText =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
  if (!rawText) {
    throw new Error('Gemini Vision returned an empty response. Try a clearer photo.');
  }

  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Could not parse prayer times from photo. Try a closer shot of the clock.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Unexpected response format from Gemini Vision.');
  }

  const obj = parsed as Record<string, unknown>;
  const rawTimes =
    obj.times && typeof obj.times === 'object' && !Array.isArray(obj.times)
      ? (obj.times as Record<string, unknown>)
      : obj;

  const times = {
    fajr: normalizePrayerTime(rawTimes.fajr, 'fajr'),
    sunrise: normalizePrayerTime(rawTimes.sunrise, 'sunrise'),
    dhuhr: normalizePrayerTime(rawTimes.dhuhr, 'dhuhr'),
    asr: normalizePrayerTime(rawTimes.asr, 'asr'),
    maghrib: normalizePrayerTime(rawTimes.maghrib, 'maghrib'),
    isha: normalizePrayerTime(rawTimes.isha, 'isha'),
  };

  const note = typeof obj.note === 'string' && obj.note.trim() ? obj.note.trim() : undefined;

  return {
    date: normalizeScannedDate(obj.date),
    times,
    ...(note ? { note } : {}),
  };
}

function dateKeyToNoonUtc(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return new Date();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function parseHHMMToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function getMinutesInTimeZone(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? date.getHours());
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? date.getMinutes());
  return (hour % 24) * 60 + minute;
}

export function computeCalibratedOffsets(
  scanned: ScannedPrayerClock,
  prayerSettings: PrayerSettings,
  fallbackDateKey: string
): Record<PrayerName, number> {
  const targetDateKey = normalizeScannedDate(scanned.date) ?? fallbackDateKey;
  const targetDate = dateKeyToNoonUtc(targetDateKey);

  const zeroOffsetSettings: PrayerSettings = {
    ...prayerSettings,
    offsets: {
      fajr: 0,
      sunrise: 0,
      dhuhr: 0,
      asr: 0,
      maghrib: 0,
      isha: 0,
    },
  };

  const baseSchedule = computePrayerSchedule(zeroOffsetSettings, targetDate);

  const result: Record<PrayerName, number> = {
    fajr: 0,
    sunrise: 0,
    dhuhr: 0,
    asr: 0,
    maghrib: 0,
    isha: 0,
  };

  for (const key of PRAYER_KEYS) {
    const basePrayer = baseSchedule.prayers.find((p) => p.key === key);
    if (!basePrayer) continue;
    const baseMinutes = getMinutesInTimeZone(basePrayer.baseTime, baseSchedule.timeZone);
    const scannedMinutes = parseHHMMToMinutes(scanned.times[key]);
    let diff = scannedMinutes - baseMinutes;
    if (diff < -720) diff += 1440;
    if (diff > 720) diff -= 1440;
    result[key] = Math.max(-60, Math.min(60, Math.round(diff)));
  }

  return result;
}
