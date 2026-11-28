import { CalculationMethod, Coordinates, Madhab, PrayerTimes, Qibla } from 'adhan';
import type { PrayerMethodKey, PrayerName, PrayerSettings } from '../types/phoenix';

export interface ComputedPrayer {
  key: PrayerName;
  label: string;
  arabic: string;
  baseTime: Date;
  adjustedTime: Date;
  offsetMinutes: number;
  isObligatory: boolean;
}

export interface PrayerSchedule {
  prayers: ComputedPrayer[];
  nextPrayer: ComputedPrayer | null;
  minutesToNext: number;
  countdownLabel: string;
  solarPhase: 'night' | 'dawn' | 'day' | 'dusk';
  qiblaDegrees: number;
  qiblaCardinal: string;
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

export function formatTime12h(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatCountdown(totalMinutes: number): string {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(clamped / 60);
  const mins = clamped % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export function computePrayerSchedule(settings: PrayerSettings, now: Date = new Date()): PrayerSchedule {
  const coords = new Coordinates(settings.latitude, settings.longitude);
  const params = getParams(settings.method, settings.madhab);
  const raw = new PrayerTimes(coords, now, params);

  const defs: Array<{ key: PrayerName; label: string; arabic: string; base: Date; obligatory: boolean }> = [
    { key: 'fajr', label: 'Fajr', arabic: 'الفجر', base: raw.fajr, obligatory: true },
    { key: 'sunrise', label: 'Sunrise', arabic: 'الشروق', base: raw.sunrise, obligatory: false },
    { key: 'dhuhr', label: 'Dhuhr', arabic: 'الظهر', base: raw.dhuhr, obligatory: true },
    { key: 'asr', label: 'Asr', arabic: 'العصر', base: raw.asr, obligatory: true },
    { key: 'maghrib', label: 'Maghrib', arabic: 'المغرب', base: raw.maghrib, obligatory: true },
    { key: 'isha', label: 'Isha', arabic: 'العشاء', base: raw.isha, obligatory: true },
  ];

  const prayers: ComputedPrayer[] = defs.map((d) => {
    const offset = settings.offsets[d.key] ?? 0;
    return {
      key: d.key,
      label: d.label,
      arabic: d.arabic,
      baseTime: d.base,
      adjustedTime: addMinutes(d.base, offset),
      offsetMinutes: offset,
      isObligatory: d.obligatory,
    };
  });

  // Determine next upcoming prayer (including tomorrow's Fajr if past Isha)
  let nextPrayer = prayers.find((p) => p.adjustedTime.getTime() > now.getTime()) ?? null;
  let minutesToNext = 0;

  if (nextPrayer) {
    minutesToNext = (nextPrayer.adjustedTime.getTime() - now.getTime()) / 60_000;
  } else {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowRaw = new PrayerTimes(coords, tomorrow, params);
    const fajrOffset = settings.offsets.fajr ?? 0;
    const tomorrowFajr = addMinutes(tomorrowRaw.fajr, fajrOffset);
    nextPrayer = {
      key: 'fajr',
      label: 'Fajr (Tomorrow)',
      arabic: 'الفجر',
      baseTime: tomorrowRaw.fajr,
      adjustedTime: tomorrowFajr,
      offsetMinutes: fajrOffset,
      isObligatory: true,
    };
    minutesToNext = (tomorrowFajr.getTime() - now.getTime()) / 60_000;
  }

  // Compute solar phase for the 3D City lighting
  const fajrMs = prayers[0].adjustedTime.getTime();
  const sunriseMs = prayers[1].adjustedTime.getTime();
  const asrMs = prayers[3].adjustedTime.getTime();
  const maghribMs = prayers[4].adjustedTime.getTime();
  const ishaMs = prayers[5].adjustedTime.getTime();
  const nowMs = now.getTime();

  let solarPhase: PrayerSchedule['solarPhase'] = 'night';
  if (nowMs >= fajrMs && nowMs < sunriseMs + 40 * 60_000) {
    solarPhase = 'dawn';
  } else if (nowMs >= sunriseMs + 40 * 60_000 && nowMs < asrMs + 45 * 60_000) {
    solarPhase = 'day';
  } else if (nowMs >= asrMs + 45 * 60_000 && nowMs < ishaMs) {
    solarPhase = 'dusk';
  } else if (nowMs >= maghribMs && nowMs < ishaMs) {
    solarPhase = 'dusk';
  }

  const qiblaDegrees = Number(Qibla(coords).toFixed(1));

  return {
    prayers,
    nextPrayer,
    minutesToNext,
    countdownLabel: formatCountdown(minutesToNext),
    solarPhase,
    qiblaDegrees,
    qiblaCardinal: degreesToCardinal(qiblaDegrees),
  };
}
