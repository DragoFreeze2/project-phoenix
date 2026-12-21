import { CalculationMethod, Coordinates, Madhab, PrayerTimes, Qibla } from 'adhan';
import type { PrayerMethodKey, PrayerName, PrayerSettings } from '../types/phoenix';

export const DEFAULT_PRAYER_TIMEZONE = 'Asia/Baghdad';

export const DEFAULT_IQAMA_OFFSETS: Record<PrayerName, number> = {
  fajr: 20,
  sunrise: 0,
  dhuhr: 15,
  asr: 15,
  maghrib: 10,
  isha: 15,
};

export interface ComputedPrayer {
  key: PrayerName;
  label: string;
  arabic: string;
  baseTime: Date;
  adjustedTime: Date;
  baseTimeFormatted: string;
  adjustedTimeFormatted: string;
  offsetMinutes: number;
  isObligatory: boolean;
  iqamaOffsetMinutes: number;
  iqamaTime: Date | null;
  iqamaTimeFormatted: string | null;
}

export interface PrayerSchedule {
  prayers: ComputedPrayer[];
  nextPrayer: ComputedPrayer | null;
  activeIqama: ComputedPrayer | null;
  minutesToNext: number;
  countdownLabel: string;
  solarPhase: 'night' | 'dawn' | 'day' | 'dusk';
  qiblaDegrees: number;
  qiblaCardinal: string;
  timeZone: string;
}

function degreesToCardinal(deg: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

export const PRAYER_METHOD_LABELS: Record<PrayerMethodKey, string> = {
  MuslimWorldLeague: 'Muslim World League (MWL)',
  UmmAlQura: 'Umm al-Qura (Makkah)',
  Egyptian: 'Egyptian General Authority',
  Turkey: 'Diyanet (Turkey / Region)',
  Dubai: 'Dubai / Gulf',
  Karachi: 'University of Karachi',
  NorthAmerica: 'ISNA (North America)',
};

export function resolvePrayerTimeZone(timeZone?: string): string {
  const candidate = timeZone?.trim();
  if (candidate) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate });
      return candidate;
    } catch {
      // Invalid IANA timezone string — fall back safely to Erbil / Baghdad
    }
  }
  return DEFAULT_PRAYER_TIMEZONE;
}

function getCalendarDateInTimeZone(now: Date, timeZone: string, dayOffset = 0): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === 'year')?.value ?? now.getFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? now.getMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? now.getDate());
  return new Date(year, month - 1, day + dayOffset);
}

function getParams(method: PrayerMethodKey, madhab: 'shafi' | 'hanafi') {
  const params = (() => {
    switch (method) {
      case 'UmmAlQura':
        return CalculationMethod.UmmAlQura();
      case 'Egyptian':
        return CalculationMethod.Egyptian();
      case 'Turkey':
        return CalculationMethod.Turkey();
      case 'Dubai':
        return CalculationMethod.Dubai();
      case 'Karachi':
        return CalculationMethod.Karachi();
      case 'NorthAmerica':
        return CalculationMethod.NorthAmerica();
      case 'MuslimWorldLeague':
      default:
        return CalculationMethod.MuslimWorldLeague();
    }
  })();

  params.madhab = madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  return params;
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function formatTime12h(date: Date, timeZone?: string): string {
  const resolvedTz = resolvePrayerTimeZone(timeZone);
  try {
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: resolvedTz,
    });
  } catch {
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  }
}

export function formatCountdown(totalMinutes: number): string {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(clamped / 60);
  const mins = clamped % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export function computePrayerSchedule(settings: PrayerSettings, now: Date = new Date()): PrayerSchedule {
  const timeZone = resolvePrayerTimeZone(settings.timeZone);
  const coords = new Coordinates(settings.latitude, settings.longitude);
  const params = getParams(settings.method, settings.madhab);
  const localCalendarDate = getCalendarDateInTimeZone(now, timeZone, 0);
  const raw = new PrayerTimes(coords, localCalendarDate, params);

  const defs: Array<{ key: PrayerName; label: string; arabic: string; base: Date; obligatory: boolean }> = [
    { key: 'fajr', label: 'Fajr', arabic: 'الفجر', base: raw.fajr, obligatory: true },
    { key: 'sunrise', label: 'Sunrise', arabic: 'الشروق', base: raw.sunrise, obligatory: false },
    { key: 'dhuhr', label: 'Dhuhr', arabic: 'الظهر', base: raw.dhuhr, obligatory: true },
    { key: 'asr', label: 'Asr', arabic: 'العصر', base: raw.asr, obligatory: true },
    { key: 'maghrib', label: 'Maghrib', arabic: 'المغرب', base: raw.maghrib, obligatory: true },
    { key: 'isha', label: 'Isha', arabic: 'العشاء', base: raw.isha, obligatory: true },
  ];

  const resolveIqamaOffset = (key: PrayerName, obligatory: boolean): number => {
    if (!obligatory) return 0;
    const custom = settings.iqamaOffsets?.[key];
    if (typeof custom === 'number' && Number.isFinite(custom)) {
      return Math.max(0, Math.min(60, Math.round(custom)));
    }
    return DEFAULT_IQAMA_OFFSETS[key] ?? 15;
  };

  const prayers: ComputedPrayer[] = defs.map((d) => {
    const offset = settings.offsets[d.key] ?? 0;
    const adjustedTime = addMinutes(d.base, offset);
    const iqamaOffsetMinutes = resolveIqamaOffset(d.key, d.obligatory);
    const iqamaTime = d.obligatory && iqamaOffsetMinutes > 0 ? addMinutes(adjustedTime, iqamaOffsetMinutes) : null;
    return {
      key: d.key,
      label: d.label,
      arabic: d.arabic,
      baseTime: d.base,
      adjustedTime,
      baseTimeFormatted: formatTime12h(d.base, timeZone),
      adjustedTimeFormatted: formatTime12h(adjustedTime, timeZone),
      offsetMinutes: offset,
      isObligatory: d.obligatory,
      iqamaOffsetMinutes,
      iqamaTime,
      iqamaTimeFormatted: iqamaTime ? formatTime12h(iqamaTime, timeZone) : null,
    };
  });

  // Active Iqama window: an obligatory prayer's adhan just passed, and iqama hasn't started yet
  const activeIqama =
    prayers.find(
      (p) =>
        p.isObligatory &&
        p.iqamaTime !== null &&
        now.getTime() >= p.adjustedTime.getTime() &&
        now.getTime() < p.iqamaTime.getTime()
    ) ?? null;

  // Determine next upcoming prayer (including tomorrow's Fajr if past Isha)
  let nextPrayer = prayers.find((p) => p.adjustedTime.getTime() > now.getTime()) ?? null;
  let minutesToNext = 0;

  if (nextPrayer) {
    minutesToNext = (nextPrayer.adjustedTime.getTime() - now.getTime()) / 60_000;
  } else {
    const tomorrowDate = getCalendarDateInTimeZone(now, timeZone, 1);
    const tomorrowRaw = new PrayerTimes(coords, tomorrowDate, params);
    const fajrOffset = settings.offsets.fajr ?? 0;
    const tomorrowFajr = addMinutes(tomorrowRaw.fajr, fajrOffset);
    const fajrIqamaOffset = resolveIqamaOffset('fajr', true);
    const tomorrowFajrIqama = fajrIqamaOffset > 0 ? addMinutes(tomorrowFajr, fajrIqamaOffset) : null;
    nextPrayer = {
      key: 'fajr',
      label: 'Fajr (Tomorrow)',
      arabic: 'الفجر',
      baseTime: tomorrowRaw.fajr,
      adjustedTime: tomorrowFajr,
      baseTimeFormatted: formatTime12h(tomorrowRaw.fajr, timeZone),
      adjustedTimeFormatted: formatTime12h(tomorrowFajr, timeZone),
      offsetMinutes: fajrOffset,
      isObligatory: true,
      iqamaOffsetMinutes: fajrIqamaOffset,
      iqamaTime: tomorrowFajrIqama,
      iqamaTimeFormatted: tomorrowFajrIqama ? formatTime12h(tomorrowFajrIqama, timeZone) : null,
    };
    minutesToNext = (tomorrowFajr.getTime() - now.getTime()) / 60_000;
  }

  // Compute mathematically clean, non-overlapping 4-phase solar cycle for the 3D City lighting:
  //   dawn:  [Fajr, Sunrise + 40m)
  //   day:   [Sunrise + 40m, Maghrib - 45m)
  //   dusk:  [Maghrib - 45m, Isha)
  //   night: < Fajr or >= Isha
  const fajrMs = prayers[0].adjustedTime.getTime();
  const sunriseMs = prayers[1].adjustedTime.getTime();
  const maghribMs = prayers[4].adjustedTime.getTime();
  const ishaMs = prayers[5].adjustedTime.getTime();
  const nowMs = now.getTime();

  const dawnStart = fajrMs;
  const dayStart = Math.max(dawnStart, sunriseMs + 40 * 60_000);
  const duskStart = Math.max(dayStart, maghribMs - 45 * 60_000);
  const nightStart = Math.max(duskStart, ishaMs);

  let solarPhase: PrayerSchedule['solarPhase'] = 'night';
  if (nowMs >= dawnStart && nowMs < dayStart) {
    solarPhase = 'dawn';
  } else if (nowMs >= dayStart && nowMs < duskStart) {
    solarPhase = 'day';
  } else if (nowMs >= duskStart && nowMs < nightStart) {
    solarPhase = 'dusk';
  } else {
    solarPhase = 'night';
  }

  const qiblaDegrees = Number(Qibla(coords).toFixed(1));

  return {
    prayers,
    nextPrayer,
    activeIqama,
    minutesToNext,
    countdownLabel: formatCountdown(minutesToNext),
    solarPhase,
    qiblaDegrees,
    qiblaCardinal: degreesToCardinal(qiblaDegrees),
    timeZone,
  };
}
