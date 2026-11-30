import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  BookText,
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

  // Live 1-second tick for crisp HH:MM:SS countdown on the Masjid Home screen (IMG_3259)
  useEffect(() => {
    const id = window.setInterval(() => setLiveNow(new Date()), 1000);
    return () => window.clearInterval(id);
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
      const next = Math.max(-30, Math.min(30, (prev.prayerSettings.offsets[key] ?? 0) + delta));
      return {
        ...prev,
        prayerSettings: {
          ...prev.prayerSettings,
          offsets: { ...prev.prayerSettings.offsets, [key]: next },
        },
      };
    });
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
                      <span className="masjid-offset-tag">
                        {p.offsetMinutes > 0 ? `+${p.offsetMinutes}m` : `${p.offsetMinutes}m`}
                      </span>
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

          {/* Optional Collapsible Settings Drawer (Erbil Per-Prayer Minute Offsets & Method) */}
          {showSettings && (
            <div className="cal-card cal-stack" style={{ gap: 12 }}>
              <div className="cal-row-between">
                <h3 className="cal-card-title">Prayer Times &amp; Offsets</h3>
                <button type="button" className="cal-text-btn" onClick={() => setShowSettings(false)}>
                  Done
                </button>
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

              <div className="cal-hairline-list">
                {todaySchedule.prayers.map((p) => (
                  <div key={p.key} className="cal-hairline-row" style={{ padding: '7px 0' }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--cal-ink)' }}>{p.label}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="cal-soft-pill-btn"
                        aria-label={`Decrease ${p.label} offset`}
                        onClick={() => adjustOffset(p.key, -1)}
                      >
                        −1m
                      </button>
                      <span className="mono" style={{ minWidth: 40, textAlign: 'center', fontSize: 12.5, color: '#4ade80' }}>
                        {p.offsetMinutes > 0 ? `+${p.offsetMinutes}m` : `${p.offsetMinutes}m`}
                      </span>
                      <button
                        type="button"
                        className="cal-soft-pill-btn"
                        aria-label={`Increase ${p.label} offset`}
                        onClick={() => adjustOffset(p.key, 1)}
                      >
                        +1m
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
