import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button as GlassButton } from 'glisse';
import {
  AlertCircle,
  Bell,
  BookOpen,
  BookText,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  HandHeart,
  MapPin,
  Moon,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  X,
} from 'lucide-react';
import { triggerHaptic } from '../../services/haptics';
import { formatHijriDate } from '../../services/masjidApi';
import { DEFAULT_IQAMA_OFFSETS, computePrayerSchedule, resolvePrayerTimeZone } from '../../services/prayers';
import { readPrayerClockOffline } from '../../services/offlineClockReader';
import {
  flushClockSampleQueue,
  saveClockSampleForTraining,
} from '../../services/clockDatasetCollector';
import {
  computeCalibratedOffsets,
  scanPrayerClockPhoto,
  type ScannedPrayerClock,
} from '../../services/prayerClockScanner';
import { syncPrayerPushSchedule } from '../../services/pushNotifications';
import { usePhoenix } from '../../store/phoenixContext';
import type { FastingType, PrayerName, PrayerSettings } from '../../types/phoenix';
import { playWarmChime } from '../../utils/sound';
import { AzkarView } from '../masjid/AzkarView';
import { HadithLibraryView } from '../masjid/HadithLibraryView';
import { PrayerClockCameraModal } from '../masjid/PrayerClockCameraModal';
import { PrayerHeatmapAndFastingCard } from '../masjid/PrayerHeatmapAndFastingCard';
import { QiblaCompassView } from '../masjid/QiblaCompassView';
import { QuranMushafView } from '../masjid/QuranMushafView';

interface MasjidPanelProps {
  now: Date;
  onClose?: () => void;
}

type MasjidScreen = 'home' | 'quran' | 'azkar' | 'qibla' | 'hadith';

const PRAYER_ICONS: Record<PrayerName, React.FC<{ size?: number; className?: string }>> = {
  fajr: Sunrise,
  sunrise: Sun,
  dhuhr: Sun,
  asr: Sun,
  maghrib: Sunset,
  isha: Moon,
};

const PRAYER_META: Array<{ key: PrayerName; label: string }> = [
  { key: 'fajr', label: 'Fajr' },
  { key: 'sunrise', label: 'Sunrise' },
  { key: 'dhuhr', label: 'Dhuhr' },
  { key: 'asr', label: 'Asr' },
  { key: 'maghrib', label: 'Maghrib' },
  { key: 'isha', label: 'Isha' },
];

function formatOffsetBadge(offset: number): string {
  if (offset > 0) return `+${offset}m`;
  return `${offset}m`;
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatHmsCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const chunks: string[] = [line.slice(0, 75)];
  let idx = 75;
  while (idx < line.length) {
    chunks.push(` ${line.slice(idx, idx + 74)}`);
    idx += 74;
  }
  return chunks.join('\r\n');
}

function buildPrayerAlertsIcs(settings: PrayerSettings, startDate: Date, days = 30): string {
  const timeZone = resolvePrayerTimeZone(settings.timeZone);
  const cityShort = settings.cityLabel.split(',')[0].trim() || 'Erbil';
  const dtStamp = formatIcsUtc(new Date());

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Project Phoenix//Masjid Prayer Alerts//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    foldIcsLine(`X-WR-CALNAME:${escapeIcsText(`Phoenix Prayer Times (${cityShort})`)}`),
    foldIcsLine(`X-WR-TIMEZONE:${timeZone}`),
  ];

  for (let i = 0; i < days; i++) {
    const dayDate = new Date(startDate);
    dayDate.setDate(dayDate.getDate() + i);
    const dayKey = toDateKey(dayDate);
    const schedule = computePrayerSchedule(settings, dayDate);
    const obligatory = schedule.prayers.filter((p) => p.isObligatory);

    for (const prayer of obligatory) {
      const startUtc = formatIcsUtc(prayer.adjustedTime);
      const endUtc = formatIcsUtc(new Date(prayer.adjustedTime.getTime() + 15 * 60_000));
      const offsetNote =
        prayer.offsetMinutes !== 0 ? ` (offset ${formatOffsetBadge(prayer.offsetMinutes)})` : '';
      const summary = `${prayer.label} Prayer (${cityShort})`;
      const description = `${prayer.label} (${prayer.arabic}) at ${prayer.adjustedTimeFormatted}${offsetNote} — ${settings.cityLabel}`;

      lines.push(
        'BEGIN:VEVENT',
        foldIcsLine(`UID:phoenix-prayer-${dayKey}-${prayer.key}@project-phoenix.app`),
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${startUtc}`,
        `DTEND:${endUtc}`,
        foldIcsLine(`SUMMARY:${escapeIcsText(summary)}`),
        foldIcsLine(`DESCRIPTION:${escapeIcsText(description)}`),
        foldIcsLine(`LOCATION:${escapeIcsText(settings.cityLabel)}`),
        'STATUS:CONFIRMED',
        'TRANSP:TRANSPARENT',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        foldIcsLine(`DESCRIPTION:${escapeIcsText(`${prayer.label} in 10 minutes`)}`),
        'TRIGGER:-PT10M',
        'END:VALARM',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        foldIcsLine(`DESCRIPTION:${escapeIcsText(`${prayer.label} prayer time`)}`),
        'TRIGGER:-PT0M',
        'END:VALARM',
        'END:VEVENT'
      );
    }
  }

  lines.push('END:VCALENDAR', '');
  return lines.join('\r\n');
}

export const MasjidPanel: React.FC<MasjidPanelProps> = ({ now, onClose }) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [screen, setScreen] = useState<MasjidScreen>('home');
  const [dayOffset, setDayOffset] = useState(0);
  const [editingPrayer, setEditingPrayer] = useState<PrayerName | null>(null);
  const [liveNow, setLiveNow] = useState(() => now);

  // Clock / Timetable OCR Scanner state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('Reading masjid clock…');
  const [scanError, setScanError] = useState<string | null>(null);
  const [showApiKeyBanner, setShowApiKeyBanner] = useState(false);
  const [scannedClock, setScannedClock] = useState<ScannedPrayerClock | null>(null);
  const [calibrationToast, setCalibrationToast] = useState<string | null>(null);

  // Live 1-second tick for crisp HH:MM:SS countdown on the Masjid Home screen (IMG_3259)
  useEffect(() => {
    const id = window.setInterval(() => setLiveNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const pushSyncSignatureRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const prayerOffsetsKey = JSON.stringify(state.prayerSettings.offsets);
  const { pushEnabled, pushWorkerUrl } = state.settings;
  const { method: prayerMethod, madhab: prayerMadhab } = state.prayerSettings;

  useEffect(() => {
    const cleanWorkerUrl = pushWorkerUrl.trim();
    if (!pushEnabled || !cleanWorkerUrl) {
      pushSyncSignatureRef.current = null;
      return;
    }
    const signature = `${cleanWorkerUrl}|${prayerOffsetsKey}|${prayerMethod}|${prayerMadhab}`;
    if (pushSyncSignatureRef.current === signature) return;
    pushSyncSignatureRef.current = signature;
    void syncPrayerPushSchedule(cleanWorkerUrl, state.prayerSettings);
  }, [pushEnabled, pushWorkerUrl, prayerOffsetsKey, prayerMethod, prayerMadhab, state.prayerSettings]);

  const viewedDate = useMemo(() => {
    const d = new Date(liveNow);
    d.setDate(d.getDate() + dayOffset);
    return d;
  }, [liveNow, dayOffset]);

  const viewedDateKey = toDateKey(viewedDate);
  const hijriLabel = useMemo(() => formatHijriDate(viewedDate), [viewedDate]);
  const resolvedTz = resolvePrayerTimeZone(state.prayerSettings.timeZone);
  const gregorianShortLabel = useMemo(() => {
    try {
      return viewedDate.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        timeZone: resolvedTz,
      });
    } catch {
      return viewedDate.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
    }
  }, [viewedDate, resolvedTz]);

  const todaySchedule = useMemo(
    () => computePrayerSchedule(state.prayerSettings, liveNow),
    [state.prayerSettings, liveNow]
  );

  const viewedSchedule = useMemo(
    () => (dayOffset === 0 ? todaySchedule : computePrayerSchedule(state.prayerSettings, viewedDate)),
    [dayOffset, todaySchedule, state.prayerSettings, viewedDate]
  );

  const calibratedOffsets = useMemo(() => {
    if (!scannedClock) return null;
    return computeCalibratedOffsets(scannedClock, state.prayerSettings, todayKey);
  }, [scannedClock, state.prayerSettings, todayKey]);

  const hasGeminiKey = Boolean(state.settings.geminiApiKey?.trim());

  const nextPrayer = todaySchedule.nextPrayer;
  const activeIqama = todaySchedule.activeIqama;
  const countdownHms = nextPrayer
    ? formatHmsCountdown(nextPrayer.adjustedTime.getTime() - liveNow.getTime())
    : '00:00:00';
  const iqamaCountdownHms =
    activeIqama && activeIqama.iqamaTime
      ? formatHmsCountdown(activeIqama.iqamaTime.getTime() - liveNow.getTime())
      : null;

  const completedForDay = state.prayersCompleted[viewedDateKey] ?? [];
  const cityShort = state.prayerSettings.cityLabel.split(',')[0].trim() || 'Erbil';

  const showToast = (message: string, durationMs = 4500) => {
    setCalibrationToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setCalibrationToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  };

  const handleDownloadPrayerAlerts = () => {
    playWarmChime(state.settings.soundEnabled);
    const icsContent = buildPrayerAlertsIcs(state.prayerSettings, liveNow, 30);
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'phoenix-prayer-alerts-30d.ics';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('30-day prayer alerts ready — tap Open to add to iPhone Calendar', 5500);
  };

  const togglePrayer = (key: PrayerName) => {
    if (key === 'sunrise') return;
    const isCurrentlyDone = completedForDay.includes(key);
    triggerHaptic(isCurrentlyDone ? 'light' : 'success');
    playWarmChime(state.settings.soundEnabled);
    updateState((prev) => {
      const list = prev.prayersCompleted[viewedDateKey] ?? [];
      const exists = list.includes(key);
      const updated = exists ? list.filter((x) => x !== key) : [...list, key];
      return {
        ...prev,
        prayersCompleted: { ...prev.prayersCompleted, [viewedDateKey]: updated },
      };
    });
  };

  const handleToggleFast = (dateKey: string, type: FastingType) => {
    updateState((prev) => {
      const nextLog = { ...(prev.fastingLog ?? {}) };
      if (nextLog[dateKey]) {
        delete nextLog[dateKey];
      } else {
        nextLog[dateKey] = { type, loggedAt: Date.now() };
      }
      return {
        ...prev,
        fastingLog: nextLog,
      };
    });
  };

  const handleUpdateFastType = (dateKey: string, type: FastingType) => {
    updateState((prev) => {
      const existing = prev.fastingLog?.[dateKey];
      if (!existing) return prev;
      return {
        ...prev,
        fastingLog: {
          ...(prev.fastingLog ?? {}),
          [dateKey]: { ...existing, type },
        },
      };
    });
  };

  const formatDateToHHMM = (d: Date): string => {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: state.prayerSettings.timeZone || 'Asia/Baghdad',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(d);
      const hh = parts.find((part) => part.type === 'hour')?.value ?? '00';
      const mm = parts.find((part) => part.type === 'minute')?.value ?? '00';
      return `${hh === '24' ? '00' : hh}:${mm}`;
    } catch {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  };

  const handleManualTimeChange = (key: PrayerName, hhmm: string, baseTime: Date) => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
    if (!match) return;
    const targetMins = Number(match[1]) * 60 + Number(match[2]);
    const baseParts = formatDateToHHMM(baseTime).split(':');
    const baseMins = Number(baseParts[0]) * 60 + Number(baseParts[1]);
    let diff = targetMins - baseMins;
    if (diff > 720) diff -= 1440;
    if (diff < -720) diff += 1440;
    const clamped = Math.max(-120, Math.min(120, diff));
    updateState((prev) => ({
      ...prev,
      prayerSettings: {
        ...prev.prayerSettings,
        offsets: { ...prev.prayerSettings.offsets, [key]: clamped },
      },
    }));
  };

  const nudgePrayerOffset = (key: PrayerName, delta: number) => {
    updateState((prev) => {
      const next = Math.max(-120, Math.min(120, (prev.prayerSettings.offsets[key] ?? 0) + delta));
      return {
        ...prev,
        prayerSettings: {
          ...prev.prayerSettings,
          offsets: { ...prev.prayerSettings.offsets, [key]: next },
        },
      };
    });
  };

  const nudgeIqamaOffset = (key: PrayerName, delta: number) => {
    updateState((prev) => {
      const current = prev.prayerSettings.iqamaOffsets?.[key] ?? DEFAULT_IQAMA_OFFSETS[key] ?? 15;
      const next = Math.max(0, Math.min(60, current + delta));
      return {
        ...prev,
        prayerSettings: {
          ...prev.prayerSettings,
          iqamaOffsets: { ...(prev.prayerSettings.iqamaOffsets ?? {}), [key]: next },
        },
      };
    });
  };

  // Silently flush any prayer-clock training photos queued while offline
  useEffect(() => {
    const vpsUrl = state.settings.vpsUrl;
    const vpsToken = state.settings.vpsToken;
    if (!vpsToken?.trim()) return;
    void flushClockSampleQueue(vpsUrl, vpsToken);
    const onOnline = () => void flushClockSampleQueue(vpsUrl, vpsToken);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [state.settings.vpsUrl, state.settings.vpsToken]);

  const scanClockFile = async (file: File) => {
    setScanError(null);
    setShowApiKeyBanner(false);
    setIsScanning(true);
    setScanStatus('Trying offline reader…');
    const vpsUrl = state.settings.vpsUrl;
    const vpsToken = state.settings.vpsToken;

    try {
      // 1. Try 100% offline 7-segment LED reader first (0 Gemini tokens, works in airplane mode)
      const offline = await readPrayerClockOffline(file);
      if (offline) {
        saveClockSampleForTraining({
          file,
          source: 'offline_onnx',
          times: offline.times,
          note: offline.note ?? undefined,
          vpsUrl,
          vpsToken,
        });
        triggerHaptic('success');
        setScannedClock(offline);
        return;
      }

      // 2. Fallback to Gemini Vision if glare / angle / printed timetable tripped offline reader
      const apiKey = state.settings.geminiApiKey?.trim() ?? '';
      if (!apiKey) {
        saveClockSampleForTraining({ file, source: 'failed', times: null, note: 'no_api_key', vpsUrl, vpsToken });
        setScanError(
          'Could not read the LED clock offline. Hold steady closer to the clock, or add a Gemini API key in Settings for AI fallback.'
        );
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        saveClockSampleForTraining({ file, source: 'failed', times: null, note: 'offline_no_hit', vpsUrl, vpsToken });
        setScanError(
          'Could not read the LED clock offline, and you have no internet connection for AI fallback. Try stepping closer or zooming in.'
        );
        return;
      }

      setScanStatus('Offline unsure — checking Gemini…');
      const result = await scanPrayerClockPhoto({
        file,
        apiKey,
        model: state.settings.geminiModel,
        onStatus: setScanStatus,
      });
      saveClockSampleForTraining({
        file,
        source: 'gemini',
        times: result.times,
        note: result.note ?? undefined,
        vpsUrl,
        vpsToken,
      });
      setScannedClock(result);
    } catch (err) {
      saveClockSampleForTraining({
        file,
        source: 'failed',
        times: null,
        note: err instanceof Error ? err.message.slice(0, 120) : 'scan_error',
        vpsUrl,
        vpsToken,
      });
      setScanError(err instanceof Error ? err.message : 'Failed to read masjid clock photo.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleScanButtonClick = () => {
    if (isScanning) return;
    setScanError(null);
    setShowApiKeyBanner(false);
    setCameraOpen(true);
  };

  const handleClockPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await scanClockFile(file);
  };

  const handleScannedTimeEdit = (key: PrayerName, nextVal: string) => {
    if (!/^\d{2}:\d{2}$/.test(nextVal)) return;
    setScannedClock((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        times: {
          ...prev.times,
          [key]: nextVal,
        },
      };
    });
  };

  const handleApplyOffsets = () => {
    if (!calibratedOffsets) return;
    playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      prayerSettings: {
        ...prev.prayerSettings,
        offsets: calibratedOffsets,
      },
    }));
    setScannedClock(null);
    setScanError(null);
    showToast('Prayer times calibrated to your masjid clock!');
  };

  /* ---------------- Sub-Screens (ONLY the 4 GREEN items from IMG_3259!) ---------------- */

  if (screen === 'quran') {
    return (
      <QuranMushafView
        todayKey={todayKey}
        progress={state.quranProgress}
        onUpdateProgress={(updater) =>
          updateState((prev) => ({
            ...prev,
            quranProgress: updater(prev.quranProgress),
          }))
        }
        onBack={() => setScreen('home')}
      />
    );
  }

  if (screen === 'azkar') {
    return (
      <AzkarView
        todayProgress={state.azkarProgress[todayKey] ?? {}}
        onIncrement={(dhikrId, target) => {
          updateState((prev) => {
            const dayMap = prev.azkarProgress[todayKey] ?? {};
            const nextVal = Math.min(target, (dayMap[dhikrId] ?? 0) + 1);
            return {
              ...prev,
              azkarProgress: {
                ...prev.azkarProgress,
                [todayKey]: { ...dayMap, [dhikrId]: nextVal },
              },
            };
          });
        }}
        onResetCategory={(ids) => {
          updateState((prev) => {
            const dayMap = { ...(prev.azkarProgress[todayKey] ?? {}) };
            for (const id of ids) delete dayMap[id];
            return {
              ...prev,
              azkarProgress: { ...prev.azkarProgress, [todayKey]: dayMap },
            };
          });
        }}
        onBack={() => setScreen('home')}
      />
    );
  }

  if (screen === 'qibla') {
    return (
      <QiblaCompassView
        cityLabel={state.prayerSettings.cityLabel}
        qiblaDegrees={todaySchedule.qiblaDegrees}
        onBack={() => setScreen('home')}
      />
    );
  }

  if (screen === 'hadith') {
    return (
      <HadithLibraryView
        favorites={state.hadithFavorites}
        onToggleFavorite={(fav) => {
          updateState((prev) => {
            const exists = prev.hadithFavorites.some((f) => f.id === fav.id);
            return {
              ...prev,
              hadithFavorites: exists
                ? prev.hadithFavorites.filter((f) => f.id !== fav.id)
                : [fav, ...prev.hadithFavorites],
            };
          });
        }}
        onBack={() => setScreen('home')}
      />
    );
  }

  /* =========================================================================
     MASJID HOME SCREEN (Exact IMG_3259 GREEN elements — ZERO ad/bloat items!)
     ========================================================================= */
  return (
    <div className="cal-shell masjid-shell">
      <div className="cal-screen masjid-screen" style={{ overflowY: 'auto' }}>
        {/* Emerald Deep Gradient Prayer Hero (IMG_3259) */}
        <section className="masjid-hero">
          <div className="masjid-hero-bar">
            <span className="masjid-loc-pill">
              <MapPin size={13} aria-hidden="true" />
              <span>{cityShort}</span>
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {onClose && (
                <GlassButton
                  variant="glass"
                  size="lg"
                  tint="#f4f1ea"
                  icon={<X size={17} aria-hidden="true" />}
                  aria-label="Return to 3D city"
                  onClick={onClose}
                  style={{ width: 42, height: 42, minWidth: 42, minHeight: 42 }}
                />
              )}
            </div>
          </div>

          <div className="masjid-hero-center">
            <span className="masjid-next-label">
              {activeIqama
                ? `${activeIqama.label} Iqama`
                : nextPrayer
                  ? nextPrayer.label.replace(' (Tomorrow)', '')
                  : 'Fajr'}
            </span>
            <strong className="masjid-next-time">
              {activeIqama && activeIqama.iqamaTimeFormatted
                ? activeIqama.iqamaTimeFormatted
                : nextPrayer
                  ? nextPrayer.adjustedTimeFormatted
                  : '--:--'}
            </strong>
            <span className="masjid-next-countdown">
              {activeIqama && iqamaCountdownHms ? (
                <>
                  Iqama in <span className="mono" style={{ color: '#4ade80' }}>{iqamaCountdownHms}</span>
                </>
              ) : (
                <>
                  Next prayer in <span className="mono">{countdownHms}</span>
                </>
              )}
            </span>
            {!activeIqama && nextPrayer?.isObligatory && nextPrayer.iqamaTimeFormatted && (
              <span
                style={{
                  marginTop: 4,
                  fontSize: 12,
                  color: 'rgba(244, 241, 234, 0.72)',
                  fontWeight: 500,
                }}
              >
                Iqama <span className="mono">{nextPrayer.iqamaTimeFormatted}</span> (+{nextPrayer.iqamaOffsetMinutes}m)
              </span>
            )}
          </div>
        </section>

        {/* Main Obsidian Content Body */}
        <div className="masjid-home-body">
          {/* Hijri + Gregorian Date Navigator Bar */}
          <div className="masjid-hijri-bar">
            <button
              type="button"
              className="masjid-hijri-nav"
              aria-label="Previous day"
              onClick={() => setDayOffset((d) => d - 1)}
              style={{ width: 40, height: 40, flexShrink: 0, borderRadius: 11 }}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (dayOffset !== 0) setDayOffset(0);
              }}
              aria-label={
                dayOffset === 0
                  ? `${hijriLabel}, Today ${gregorianShortLabel}`
                  : `${hijriLabel}, ${gregorianShortLabel}. Tap to return to Today`
              }
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 44,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                padding: '5px 10px',
                borderRadius: 12,
                background: dayOffset !== 0 ? 'rgba(34, 197, 94, 0.08)' : 'var(--cal-card)',
                border:
                  dayOffset !== 0
                    ? '1px solid rgba(74, 222, 128, 0.3)'
                    : '1px solid var(--cal-line)',
                cursor: dayOffset !== 0 ? 'pointer' : 'default',
                textAlign: 'center',
              }}
            >
              <span
                className="masjid-hijri-text"
                style={{
                  fontSize: 13.5,
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '100%',
                }}
              >
                {hijriLabel}
              </span>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: dayOffset !== 0 ? 700 : 500,
                  color: dayOffset !== 0 ? '#4ade80' : 'var(--cal-muted)',
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                }}
              >
                {dayOffset === 0
                  ? `Today · ${gregorianShortLabel}`
                  : `${gregorianShortLabel} · Tap for Today`}
              </span>
            </button>

            <button
              type="button"
              className="masjid-hijri-nav"
              aria-label="Next day"
              onClick={() => setDayOffset((d) => d + 1)}
              style={{ width: 40, height: 40, flexShrink: 0, borderRadius: 11 }}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          {/* Prayer Times Header + 30-Day Alerts (.ics) + Scan Masjid Clock CTA */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'var(--cal-muted)',
                flexShrink: 0,
              }}
            >
              Prayer Times
            </span>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              aria-label="Upload or capture masjid clock photo"
              style={{ display: 'none' }}
              onChange={handleClockPhotoChange}
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <button
                type="button"
                onClick={handleDownloadPrayerAlerts}
                aria-label="Download 30-day iPhone Calendar prayer alerts"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  minHeight: 42,
                  padding: '0 12px',
                  borderRadius: 12,
                  background: 'var(--cal-card)',
                  border: '1px solid rgba(74, 222, 128, 0.3)',
                  color: '#d1fae5',
                  fontSize: 13,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                }}
              >
                <Bell size={15} style={{ color: '#4ade80' }} aria-hidden="true" />
                <span>Alerts</span>
              </button>

              <button
                type="button"
                onClick={handleScanButtonClick}
                disabled={isScanning}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  minHeight: 42,
                  padding: '0 12px',
                  borderRadius: 12,
                  background: 'rgba(34, 197, 94, 0.14)',
                  border: '1px solid rgba(74, 222, 128, 0.36)',
                  color: '#4ade80',
                  fontSize: 13,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  cursor: isScanning ? 'wait' : 'pointer',
                  opacity: isScanning ? 0.7 : 1,
                }}
              >
                <Camera size={15} aria-hidden="true" />
                <span>Scan Clock</span>
              </button>
            </div>
          </div>

          {/* Missing Gemini API Key Banner */}
          {showApiKeyBanner && !hasGeminiKey && (
            <div
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 12,
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(251, 191, 36, 0.34)',
                color: '#fde68a',
                fontSize: 12.5,
                lineHeight: 1.4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <AlertCircle size={16} style={{ flexShrink: 0, color: '#fbbf24' }} aria-hidden="true" />
                <span>
                  Add your free Gemini API key in Settings (<strong style={{ color: '#fef3c7' }}>Phoenix | % → ⚙</strong>) to scan a masjid clock or timetable.
                </span>
              </div>
              <button
                type="button"
                aria-label="Dismiss API key notice"
                onClick={() => setShowApiKeyBanner(false)}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  margin: '-6px -6px -6px 0',
                  borderRadius: 8,
                  background: 'transparent',
                  border: 'none',
                  color: '#fde68a',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Scanning Spinner Pill */}
          {isScanning && (
            <div
              role="status"
              aria-live="polite"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                alignSelf: 'flex-start',
                gap: 8,
                minHeight: 38,
                padding: '6px 14px',
                borderRadius: 8,
                background: 'rgba(34, 197, 94, 0.16)',
                border: '1px solid rgba(74, 222, 128, 0.36)',
                color: '#4ade80',
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9" stroke="rgba(74, 222, 128, 0.25)" strokeWidth="3" />
                <path d="M12 3a9 9 0 0 1 9 9" stroke="#4ade80" strokeWidth="3" strokeLinecap="round">
                  <animateTransform
                    attributeName="transform"
                    type="rotate"
                    from="0 12 12"
                    to="360 12 12"
                    dur="0.8s"
                    repeatCount="indefinite"
                  />
                </path>
              </svg>
              <span>{scanStatus}</span>
            </div>
          )}

          {/* Scan Error Banner */}
          {scanError && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 12,
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(248, 113, 113, 0.34)',
                color: '#fecaca',
                fontSize: 12.5,
                lineHeight: 1.4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <AlertCircle size={16} style={{ flexShrink: 0, color: '#f87171' }} aria-hidden="true" />
                <span>{scanError}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss scan error"
                onClick={() => setScanError(null)}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  margin: '-6px -6px -6px 0',
                  borderRadius: 8,
                  background: 'transparent',
                  border: 'none',
                  color: '#fecaca',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Calibration Success Toast */}
          {calibrationToast && (
            <div
              role="status"
              aria-live="polite"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 12,
                background: 'rgba(34, 197, 94, 0.16)',
                border: '1px solid rgba(74, 222, 128, 0.4)',
                color: '#dcfce7',
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Check size={16} style={{ color: '#4ade80', flexShrink: 0 }} aria-hidden="true" />
                <span>{calibrationToast}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss confirmation"
                onClick={() => setCalibrationToast(null)}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  margin: '-6px -6px -6px 0',
                  borderRadius: 8,
                  background: 'transparent',
                  border: 'none',
                  color: '#86efac',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Inline Confirm Scanned Times Card */}
          {scannedClock && calibratedOffsets && (
            <div
              style={{
                background: 'var(--cal-card)',
                border: '1px solid rgba(74, 222, 128, 0.36)',
                borderRadius: 16,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: 'var(--cal-ink)' }}>
                    Confirm Scanned Times
                  </h3>
                  <span style={{ fontSize: 12, color: 'var(--cal-muted)' }}>
                    Review or adjust any time before calibrating offsets
                  </span>
                </div>
                <span className="masjid-emerald-badge mono">
                  {scannedClock.date ?? 'Today'}
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 8,
                }}
              >
                {PRAYER_META.map(({ key, label }) => {
                  const offsetVal = calibratedOffsets[key];
                  return (
                    <label
                      key={key}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        padding: '8px 10px',
                        borderRadius: 12,
                        background: 'var(--cal-input)',
                        border: '1px solid var(--cal-line)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--cal-ink-soft)' }}>
                          {label}
                        </span>
                        <span
                          className="mono"
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: 6,
                            background:
                              offsetVal === 0 ? 'rgba(255, 255, 255, 0.06)' : 'rgba(74, 222, 128, 0.14)',
                            color: offsetVal === 0 ? 'var(--cal-muted)' : '#4ade80',
                          }}
                        >
                          {formatOffsetBadge(offsetVal)}
                        </span>
                      </div>
                      <input
                        type="time"
                        aria-label={`${label} scanned time`}
                        value={scannedClock.times[key]}
                        onChange={(e) => handleScannedTimeEdit(key, e.target.value)}
                        style={{
                          width: '100%',
                          minHeight: 40,
                          padding: '4px 8px',
                          borderRadius: 9,
                          border: '1px solid var(--cal-line-strong)',
                          background: 'var(--cal-card)',
                          color: 'var(--cal-ink)',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 14.5,
                          fontWeight: 700,
                          colorScheme: 'dark',
                        }}
                      />
                    </label>
                  );
                })}
              </div>

              {scannedClock.note && (
                <p style={{ margin: 0, fontSize: 12, color: 'var(--cal-muted)' }}>{scannedClock.note}</p>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="masjid-primary-btn"
                  onClick={handleApplyOffsets}
                  style={{ flex: 1, minHeight: 44 }}
                >
                  <Check size={16} strokeWidth={2.6} aria-hidden="true" />
                  <span>Apply Offsets</span>
                </button>
                <button
                  type="button"
                  onClick={() => setScannedClock(null)}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 12,
                    border: '1px solid var(--cal-line)',
                    background: 'var(--cal-soft)',
                    color: 'var(--cal-ink-soft)',
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* 6-Row Prayer Schedule with Right-Side 1-Tap Checkboxes (IMG_3259 GREEN!) */}
          <div className="masjid-prayer-list">
            {viewedSchedule.prayers.map((p) => {
              const Icon = PRAYER_ICONS[p.key];
              const isSunrise = p.key === 'sunrise';
              const isDone = completedForDay.includes(p.key);
              const isUpcoming =
                dayOffset === 0 &&
                (activeIqama
                  ? activeIqama.key === p.key
                  : Boolean(nextPrayer && nextPrayer.key === p.key && !nextPrayer.label.includes('Tomorrow')));

              const isEditing = editingPrayer === p.key;

              return (
                <div key={p.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div
                    className={`masjid-prayer-row ${isUpcoming ? 'upcoming' : ''} ${isDone ? 'done' : ''}`}
                  >
                    <div className="masjid-prayer-left">
                      <span className={`masjid-prayer-icon ${p.key}`}>
                        <Icon size={18} />
                      </span>
                      <span className="masjid-prayer-name">{p.label}</span>
                      {!isSunrise && (
                        <Volume2 size={13} style={{ color: '#22c55e', opacity: 0.75 }} aria-hidden="true" />
                      )}
                    </div>

                    <div className="masjid-prayer-right">
                      <button
                        type="button"
                        className="masjid-prayer-time mono"
                        aria-label={`Edit ${p.label} time`}
                        aria-expanded={isEditing}
                        onClick={() => setEditingPrayer((cur) => (cur === p.key ? null : p.key))}
                        style={{
                          background: isEditing ? 'rgba(34, 197, 94, 0.14)' : 'transparent',
                          border: isEditing ? '1px solid rgba(74, 222, 128, 0.42)' : '1px solid transparent',
                          borderRadius: 10,
                          padding: '4px 8px',
                          minHeight: 44,
                          cursor: 'pointer',
                          color: isEditing ? '#4ade80' : undefined,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-end',
                          justifyContent: 'center',
                          lineHeight: 1.15,
                        }}
                      >
                        <span>{p.adjustedTimeFormatted}</span>
                        {p.isObligatory && p.iqamaTimeFormatted && (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 600,
                              color: 'rgba(134, 239, 172, 0.78)',
                              marginTop: 2,
                            }}
                          >
                            Iqama {p.iqamaTimeFormatted}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isSunrise}
                        className={`masjid-prayer-check ${isDone ? 'checked' : ''} ${isSunrise ? 'disabled' : ''}`}
                        aria-label={isSunrise ? 'Sunrise time' : `Mark ${p.label} as prayed`}
                        aria-pressed={isDone}
                        onClick={() => togglePrayer(p.key)}
                      >
                        <span className="masjid-prayer-check-box">
                          {isDone && <Check size={13} strokeWidth={3} aria-hidden="true" />}
                        </span>
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        padding: '10px 12px',
                        borderRadius: 12,
                        background: '#0f1612',
                        border: '1px solid rgba(74, 222, 128, 0.25)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 8,
                        }}
                      >
                        <input
                          type="time"
                          aria-label={`Set ${p.label} time`}
                          value={formatDateToHHMM(p.adjustedTime)}
                          onChange={(e) => handleManualTimeChange(p.key, e.target.value, p.baseTime)}
                          style={{
                            minHeight: 44,
                            padding: '6px 10px',
                            borderRadius: 10,
                            background: '#080c0a',
                            border: '1px solid rgba(255, 255, 255, 0.12)',
                            color: '#f3f5f8',
                            fontSize: 15,
                            fontWeight: 700,
                            fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                          }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            className="cal-soft-pill-btn"
                            style={{ minWidth: 44, minHeight: 44 }}
                            aria-label={`Decrease ${p.label} by 1 minute`}
                            onClick={() => nudgePrayerOffset(p.key, -1)}
                          >
                            −1m
                          </button>
                          <button
                            type="button"
                            className="cal-soft-pill-btn"
                            style={{ minWidth: 44, minHeight: 44 }}
                            aria-label={`Increase ${p.label} by 1 minute`}
                            onClick={() => nudgePrayerOffset(p.key, 1)}
                          >
                            +1m
                          </button>
                          {p.offsetMinutes !== 0 && (
                            <button
                              type="button"
                              className="cal-text-btn"
                              style={{ minHeight: 44, padding: '0 8px', color: 'var(--cal-muted)', fontSize: 12.5 }}
                              onClick={() =>
                                updateState((prev) => ({
                                  ...prev,
                                  prayerSettings: {
                                    ...prev.prayerSettings,
                                    offsets: { ...prev.prayerSettings.offsets, [p.key]: 0 },
                                  },
                                }))
                              }
                            >
                              Reset
                            </button>
                          )}
                          <button
                            type="button"
                            className="cal-text-btn"
                            style={{ minHeight: 44, padding: '0 8px', color: '#4ade80', fontWeight: 700, fontSize: 13 }}
                            onClick={() => setEditingPrayer(null)}
                          >
                            Done
                          </button>
                        </div>
                      </div>

                      {p.isObligatory && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 8,
                            paddingTop: 8,
                            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                          }}
                        >
                          <span style={{ fontSize: 12.5, color: 'rgba(243, 245, 248, 0.84)', fontWeight: 600 }}>
                            Iqama: <span className="mono" style={{ color: '#4ade80' }}>+{p.iqamaOffsetMinutes}m</span>
                            {p.iqamaTimeFormatted ? ` (${p.iqamaTimeFormatted})` : ' (Off)'}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              className="cal-soft-pill-btn"
                              style={{ minWidth: 44, minHeight: 44 }}
                              aria-label={`Decrease ${p.label} Iqama by 5 minutes`}
                              onClick={() => nudgeIqamaOffset(p.key, -5)}
                            >
                              −5m
                            </button>
                            <button
                              type="button"
                              className="cal-soft-pill-btn"
                              style={{ minWidth: 44, minHeight: 44 }}
                              aria-label={`Decrease ${p.label} Iqama by 1 minute`}
                              onClick={() => nudgeIqamaOffset(p.key, -1)}
                            >
                              −1m
                            </button>
                            <button
                              type="button"
                              className="cal-soft-pill-btn"
                              style={{ minWidth: 44, minHeight: 44 }}
                              aria-label={`Increase ${p.label} Iqama by 1 minute`}
                              onClick={() => nudgeIqamaOffset(p.key, 1)}
                            >
                              +1m
                            </button>
                            <button
                              type="button"
                              className="cal-soft-pill-btn"
                              style={{ minWidth: 44, minHeight: 44 }}
                              aria-label={`Increase ${p.label} Iqama by 5 minutes`}
                              onClick={() => nudgeIqamaOffset(p.key, 5)}
                            >
                              +5m
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* ONLY the 4 GREEN Feature Tiles from IMG_3259: Quran, Azkar, Qibla, Hadith */}
          <div className="masjid-feature-grid">
            <button
              type="button"
              className="masjid-feature-tile"
              onClick={() => {
                triggerHaptic('light');
                setScreen('quran');
              }}
            >
              <span className="masjid-tile-icon quran">
                <BookOpen size={22} aria-hidden="true" />
              </span>
              <span className="masjid-tile-label">Quran</span>
            </button>

            <button
              type="button"
              className="masjid-feature-tile"
              onClick={() => {
                triggerHaptic('light');
                setScreen('azkar');
              }}
            >
              <span className="masjid-tile-icon azkar">
                <HandHeart size={22} aria-hidden="true" />
              </span>
              <span className="masjid-tile-label">Azkar</span>
            </button>

            <button
              type="button"
              className="masjid-feature-tile"
              onClick={() => {
                triggerHaptic('light');
                setScreen('qibla');
              }}
            >
              <span className="masjid-tile-icon qibla">
                <Compass size={22} aria-hidden="true" />
              </span>
              <span className="masjid-tile-label">Qibla</span>
            </button>

            <button
              type="button"
              className="masjid-feature-tile"
              onClick={() => {
                triggerHaptic('light');
                setScreen('hadith');
              }}
            >
              <span className="masjid-tile-icon hadith">
                <BookText size={22} aria-hidden="true" />
              </span>
              <span className="masjid-tile-label">Hadith</span>
            </button>
          </div>

          <PrayerHeatmapAndFastingCard
            todayKey={todayKey}
            viewedDateKey={viewedDateKey}
            prayersCompleted={state.prayersCompleted}
            fastingLog={state.fastingLog ?? {}}
            soundEnabled={state.settings.soundEnabled}
            onToggleFast={handleToggleFast}
            onUpdateFastType={handleUpdateFastType}
          />
        </div>
      </div>

      {cameraOpen && (
        <PrayerClockCameraModal
          open={cameraOpen}
          onClose={() => setCameraOpen(false)}
          onCaptureFile={(file) => void scanClockFile(file)}
          onPickFromLibrary={() => {
            window.setTimeout(() => fileInputRef.current?.click(), 80);
          }}
        />
      )}
    </div>
  );
};
