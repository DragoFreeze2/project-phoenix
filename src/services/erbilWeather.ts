const ERBIL_WEATHER_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=36.1911&longitude=44.0092&current=temperature_2m,weather_code,is_day,cloud_cover,precipitation&timezone=Asia%2FBaghdad';

const CACHE_KEY = 'phoenix_erbil_weather_v1';
const CACHE_TTL_MS = 30 * 60_000;
const FETCH_TIMEOUT_MS = 8_000;

export type ErbilWeatherCondition = 'clear' | 'cloudy' | 'rain' | 'storm';

export type ErbilWeatherSnapshot = {
  tempC: number;
  condition: ErbilWeatherCondition;
  label: string;
  isDay: boolean;
  cloudCover: number;
  fetchedAt: number;
};

interface OpenMeteoCurrentResponse {
  current?: {
    temperature_2m?: unknown;
    weather_code?: unknown;
    is_day?: unknown;
    cloud_cover?: unknown;
    precipitation?: unknown;
  };
}

function isValidCondition(value: unknown): value is ErbilWeatherCondition {
  return value === 'clear' || value === 'cloudy' || value === 'rain' || value === 'storm';
}

function mapWmoWeatherCode(
  code: number,
  cloudCover: number,
  precipitation: number
): { condition: ErbilWeatherCondition; label: string } {
  if (code === 0) {
    return { condition: 'clear', label: 'Clear' };
  }
  if (code === 1) {
    return { condition: 'clear', label: 'Mostly Clear' };
  }
  if (code === 2) {
    return { condition: 'cloudy', label: 'Partly Cloudy' };
  }
  if (code === 3) {
    return { condition: 'cloudy', label: 'Overcast' };
  }
  if (code >= 45 && code <= 48) {
    return { condition: 'cloudy', label: 'Foggy' };
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return { condition: 'rain', label: code <= 57 ? 'Drizzle' : 'Rain' };
  }
  if (code >= 95 && code <= 99) {
    return { condition: 'storm', label: 'Storm' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { condition: 'cloudy', label: 'Snow' };
  }
  if (precipitation > 0.2) {
    return { condition: 'rain', label: 'Rain' };
  }
  if (cloudCover >= 50) {
    return { condition: 'cloudy', label: 'Cloudy' };
  }
  return { condition: 'clear', label: 'Clear' };
}

function readCachedWeather(): ErbilWeatherSnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ErbilWeatherSnapshot> | null;
    if (
      !parsed ||
      typeof parsed.tempC !== 'number' ||
      !Number.isFinite(parsed.tempC) ||
      !isValidCondition(parsed.condition) ||
      typeof parsed.label !== 'string' ||
      typeof parsed.isDay !== 'boolean' ||
      typeof parsed.cloudCover !== 'number' ||
      !Number.isFinite(parsed.cloudCover) ||
      typeof parsed.fetchedAt !== 'number' ||
      !Number.isFinite(parsed.fetchedAt)
    ) {
      return null;
    }
    return {
      tempC: parsed.tempC,
      condition: parsed.condition,
      label: parsed.label,
      isDay: parsed.isDay,
      cloudCover: parsed.cloudCover,
      fetchedAt: parsed.fetchedAt,
    };
  } catch {
    return null;
  }
}

function writeCachedWeather(snapshot: ErbilWeatherSnapshot): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export async function fetchErbilWeather(): Promise<ErbilWeatherSnapshot | null> {
  const cached = readCachedWeather();
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached;
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(ERBIL_WEATHER_URL, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return cached;
    }
    const data = (await res.json()) as OpenMeteoCurrentResponse;
    const current = data?.current;
    if (!current || typeof current.temperature_2m !== 'number' || !Number.isFinite(current.temperature_2m)) {
      return cached;
    }

    const weatherCode =
      typeof current.weather_code === 'number' && Number.isFinite(current.weather_code)
        ? Math.round(current.weather_code)
        : 0;
    const cloudCover =
      typeof current.cloud_cover === 'number' && Number.isFinite(current.cloud_cover)
        ? Math.max(0, Math.min(100, Math.round(current.cloud_cover)))
        : 0;
    const precipitation =
      typeof current.precipitation === 'number' && Number.isFinite(current.precipitation)
        ? Math.max(0, current.precipitation)
        : 0;
    const isDay = current.is_day === 1 || current.is_day === true;
    const mapped = mapWmoWeatherCode(weatherCode, cloudCover, precipitation);

    const snapshot: ErbilWeatherSnapshot = {
      tempC: Math.round(current.temperature_2m * 10) / 10,
      condition: mapped.condition,
      label: mapped.label,
      isDay,
      cloudCover,
      fetchedAt: Date.now(),
    };

    writeCachedWeather(snapshot);
    return snapshot;
  } catch {
    return cached;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
