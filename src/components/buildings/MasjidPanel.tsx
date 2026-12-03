import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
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
  SlidersHorizontal,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  X,
} from 'lucide-react';
import { formatHijriDate } from '../../services/masjidApi';
import { computePrayerSchedule } from '../../services/prayers';
import {
  computeCalibratedOffsets,
  scanPrayerClockPhoto,
  type ScannedPrayerClock,
} from '../../services/prayerClockScanner';
import { usePhoenix } from '../../store/phoenixContext';
import type { PrayerMethodKey, PrayerName } from '../../types/phoenix';
import { playWarmChime } from '../../utils/sound';
import { AzkarView } from '../masjid/AzkarView';
import { HadithLibraryView } from '../masjid/HadithLibraryView';
import { QiblaCompassView } from '../masjid/QiblaCompassView';
import { QuranMushafView } from '../masjid/QuranMushafView';

interface MasjidPanelProps {
  now: Date;
  onClose?: () => void;
}

type MasjidScreen = 'home' | 'quran' | 'azkar' | 'qibla' | 'hadith';

const METHODS: Array<{ key: PrayerMethodKey; label: string }> = [
  { key: 'MuslimWorldLeague', label: 'Muslim World League (Erbil / Iraq)' },
  { key: 'UmmAlQura', label: 'Umm Al-Qura (Makkah)' },
  { key: 'Egyptian', label: 'Egyptian General Authority' },
  { key: 'Turkey', label: 'Diyanet (Turkey)' },
  { key: 'Dubai', label: 'Dubai / Gulf' },
  { key: 'Karachi', label: 'Karachi' },
  { key: 'NorthAmerica', label: 'ISNA (North America)' },
];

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

export const MasjidPanel: React.FC<MasjidPanelProps> = ({ now, onClose }) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [screen, setScreen] = useState<MasjidScreen>('home');
  const [dayOffset, setDayOffset] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [liveNow, setLiveNow] = useState(() => now);

  // Clock / Timetable OCR Scanner state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [showApiKeyBanner, setShowApiKeyBanner] = useState(false);
  const [scannedClock, setScannedClock] = useState<ScannedPrayerClock | null>(null);
  const [calibrationToast, setCalibrationToast] = useState<string | null>(null);

  // Live 1-second tick for crisp HH:MM:SS countdown on the Masjid Home screen (IMG_3259)
  useEffect(() => {
    const id = window.setInterval(() => setLiveNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const viewedDate = useMemo(() => {
    const d = new Date(liveNow);
    d.setDate(d.getDate() + dayOffset);
    return d;
  }, [liveNow, dayOffset]);

  const viewedDateKey = toDateKey(viewedDate);
  const hijriLabel = useMemo(() => formatHijriDate(viewedDate), [viewedDate]);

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
  const countdownHms = nextPrayer
    ? formatHmsCountdown(nextPrayer.adjustedTime.getTime() - liveNow.getTime())
    : '00:00:00';

  const completedForDay = state.prayersCompleted[viewedDateKey] ?? [];
  const cityShort = state.prayerSettings.cityLabel.split(',')[0].trim() || 'Erbil';

  const togglePrayer = (key: PrayerName) => {
    if (key === 'sunrise') return;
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

  const adjustOffset = (key: PrayerName, delta: number) => {
    updateState((prev) => {
      const next = Math.max(-60, Math.min(60, (prev.prayerSettings.offsets[key] ?? 0) + delta));
      return {
        ...prev,
        prayerSettings: {
          ...prev.prayerSettings,
          offsets: { ...prev.prayerSettings.offsets, [key]: next },
        },
      };
    });
  };

  const handleScanButtonClick = () => {
    if (isScanning) return;
    setScanError(null);
    if (!hasGeminiKey) {
      setShowApiKeyBanner(true);
      return;
    }
    setShowApiKeyBanner(false);
    fileInputRef.current?.click();
  };

  const handleClockPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const apiKey = state.settings.geminiApiKey?.trim() ?? '';
    if (!apiKey) {
      setShowApiKeyBanner(true);
      return;
    }

    setScanError(null);
    setShowApiKeyBanner(false);
    setIsScanning(true);

    try {
      const result = await scanPrayerClockPhoto({
        file,
        apiKey,
        model: state.settings.geminiModel,
      });
      setScannedClock(result);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to read masjid clock photo.');
    } finally {
      setIsScanning(false);
    }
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
    setCalibrationToast('Prayer times calibrated to your masjid clock!');
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setCalibrationToast(null);
      toastTimerRef.current = null;
    }, 4500);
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
              <button
                type="button"
                className="cal-navy-close"
                aria-label="Prayer calculation and minute offsets"
                aria-pressed={showSettings}
                style={
                  showSettings
                    ? { background: 'rgba(34, 197, 94, 0.25)', borderColor: 'rgba(74, 222, 128, 0.55)', color: '#4ade80' }
                    : undefined
                }
                onClick={() => setShowSettings((v) => !v)}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />
              </button>
              {onClose && (
                <button
                  type="button"
                  className="cal-navy-close"
                  aria-label="Return to 3D city"
                  onClick={onClose}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="masjid-hero-center">
            <span className="masjid-next-label">
              {nextPrayer ? nextPrayer.label.replace(' (Tomorrow)', '') : 'Fajr'}
            </span>
            <strong className="masjid-next-time">
              {nextPrayer ? nextPrayer.adjustedTimeFormatted : '--:--'}
            </strong>
            <span className="masjid-next-countdown">
              Next prayer in <span className="mono">{countdownHms}</span>
            </span>
          </div>
        </section>

        {/* Main Obsidian Content Body */}
        <div className="masjid-home-body">
          {/* Hijri Date Navigator Bar (IMG_3259) */}
          <div className="masjid-hijri-bar">
            <button
              type="button"
              className="masjid-hijri-nav"
              aria-label="Previous day"
              onClick={() => setDayOffset((d) => d - 1)}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="masjid-hijri-text">{hijriLabel}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {dayOffset !== 0 && (
                <button
                  type="button"
                  className="masjid-today-pill"
                  onClick={() => setDayOffset(0)}
                >
                  Today
                </button>
              )}
              <button
                type="button"
                className="masjid-hijri-nav"
                aria-label="Next day"
                onClick={() => setDayOffset((d) => d + 1)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Prayer Times Header + Scan Masjid Clock CTA */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'var(--cal-muted)',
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

            <button
              type="button"
              onClick={handleScanButtonClick}
              disabled={isScanning}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 12,
                background: 'rgba(34, 197, 94, 0.14)',
                border: '1px solid rgba(74, 222, 128, 0.36)',
                color: '#4ade80',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: isScanning ? 'wait' : 'pointer',
                opacity: isScanning ? 0.7 : 1,
              }}
            >
              <Camera size={16} aria-hidden="true" />
              <span>Scan Clock</span>
            </button>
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
                borderRadius: 999,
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
              <span>Reading masjid clock...</span>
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

          {/* Collapsible Settings Drawer (Erbil Per-Prayer Minute Offsets & Method) — directly in view */}
          {showSettings && (
            <div className="cal-card cal-stack" style={{ gap: 12 }}>
              <div className="cal-row-between">
                <h3 className="cal-card-title">Prayer Times &amp; Offsets</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    className="cal-text-btn"
                    style={{ minHeight: 44, padding: '0 8px', color: 'var(--cal-muted)' }}
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        prayerSettings: {
                          ...prev.prayerSettings,
                          offsets: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
                        },
                      }))
                    }
                  >
                    Reset 0m
                  </button>
                  <button
                    type="button"
                    className="cal-text-btn"
                    style={{ minHeight: 44, padding: '0 8px', color: '#4ade80', fontWeight: 700 }}
                    onClick={() => setShowSettings(false)}
                  >
                    Done
                  </button>
                </div>
              </div>

              <div className="cal-hairline-list">
                {todaySchedule.prayers.map((p) => (
                  <div key={p.key} className="cal-hairline-row" style={{ padding: '6px 0' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--cal-ink)' }}>{p.label}</span>
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--cal-muted)' }}>
                        {p.adjustedTimeFormatted}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="cal-soft-pill-btn"
                        style={{ minWidth: 48, minHeight: 44 }}
                        aria-label={`Decrease ${p.label} offset`}
                        onClick={() => adjustOffset(p.key, -1)}
                      >
                        −1m
                      </button>
                      <span
                        className="mono"
                        style={{ minWidth: 42, textAlign: 'center', fontSize: 13, fontWeight: 700, color: '#4ade80' }}
                      >
                        {p.offsetMinutes > 0 ? `+${p.offsetMinutes}m` : `${p.offsetMinutes}m`}
                      </span>
                      <button
                        type="button"
                        className="cal-soft-pill-btn"
                        style={{ minWidth: 48, minHeight: 44 }}
                        aria-label={`Increase ${p.label} offset`}
                        onClick={() => adjustOffset(p.key, 1)}
                      >
                        +1m
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <label className="cal-field">
                <span className="cal-field-label">Calculation Method</span>
                <select
                  className="cal-input"
                  value={state.prayerSettings.method}
                  onChange={(e) =>
                    updateState((prev) => ({
                      ...prev,
                      prayerSettings: {
                        ...prev.prayerSettings,
                        method: e.target.value as PrayerMethodKey,
                      },
                    }))
                  }
                >
                  {METHODS.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="cal-seg-row">
                <button
                  type="button"
                  className={`cal-seg-btn ${state.prayerSettings.madhab === 'shafi' ? 'active' : ''}`}
                  style={{ minHeight: 44 }}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      prayerSettings: { ...prev.prayerSettings, madhab: 'shafi' },
                    }))
                  }
                >
                  Shafi&apos;i Asr
                </button>
                <button
                  type="button"
                  className={`cal-seg-btn ${state.prayerSettings.madhab === 'hanafi' ? 'active' : ''}`}
                  style={{ minHeight: 44 }}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      prayerSettings: { ...prev.prayerSettings, madhab: 'hanafi' },
                    }))
                  }
                >
                  Hanafi Asr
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
                dayOffset === 0 && nextPrayer && nextPrayer.key === p.key && !nextPrayer.label.includes('Tomorrow');

              return (
                <div
                  key={p.key}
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
                    {p.offsetMinutes !== 0 && (
                      <button
                        type="button"
                        className="masjid-offset-tag"
                        aria-label={`Edit ${p.label} minute offset`}
                        style={{ cursor: 'pointer', border: 'none' }}
                        onClick={() => setShowSettings(true)}
                      >
                        {p.offsetMinutes > 0 ? `+${p.offsetMinutes}m` : `${p.offsetMinutes}m`}
                      </button>
                    )}
                  </div>

                  <div className="masjid-prayer-right">
                    <span className="masjid-prayer-time mono">{p.adjustedTimeFormatted}</span>
                    <button
                      type="button"
                      disabled={isSunrise}
                      className={`masjid-prayer-check ${isDone ? 'checked' : ''} ${isSunrise ? 'disabled' : ''}`}
                      aria-label={isSunrise ? 'Sunrise time' : `Mark ${p.label} as prayed`}
                      aria-pressed={isDone}
                      onClick={() => togglePrayer(p.key)}
                    >
                      {isDone && <Check size={13} strokeWidth={3} aria-hidden="true" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* ONLY the 4 GREEN Feature Tiles from IMG_3259: Quran, Azkar, Qibla, Hadith */}
          <div className="masjid-feature-grid">
            <button type="button" className="masjid-feature-tile" onClick={() => setScreen('quran')}>
              <span className="masjid-tile-icon quran">
                <BookOpen size={22} aria-hidden="true" />
              </span>
              <span className="masjid-tile-label">Quran</span>
            </button>

            <button type="button" className="masjid-feature-tile" onClick={() => setScreen('azkar')}>
              <span className="masjid-tile-icon azkar">
                <HandHeart size={22} aria-hidden="true" />
              </span>
              <span className="masjid-tile-label">Azkar</span>
            </button>

            <button type="button" className="masjid-feature-tile" onClick={() => setScreen('qibla')}>
              <span className="masjid-tile-icon qibla">
                <Compass size={22} aria-hidden="true" />
              </span>
              <span className="masjid-tile-label">Qibla</span>
            </button>

            <button type="button" className="masjid-feature-tile" onClick={() => setScreen('hadith')}>
              <span className="masjid-tile-icon hadith">
                <BookText size={22} aria-hidden="true" />
              </span>
              <span className="masjid-tile-label">Hadith</span>
            </button>
          </div>

        </div>
      </div>
    </div>
  );
};
