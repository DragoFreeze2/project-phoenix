import React, { useState } from 'react';
import { Check, Compass, MapPin, RotateCcw } from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import {
  computePrayerSchedule,
  formatTime12h,
  PRAYER_METHOD_LABELS,
} from '../../services/prayers';
import type { PrayerMethodKey, PrayerName } from '../../types/phoenix';
import { clampNumber } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';

export const MasjidPanel: React.FC<{ now: Date }> = ({ now }) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [locStatus, setLocStatus] = useState<string>('');
  const [showSettings, setShowSettings] = useState(false);

  const schedule = computePrayerSchedule(state.prayerSettings, now);
  const prayedToday = state.prayersCompleted[todayKey] ?? [];

  const togglePrayed = (key: PrayerName) => {
    const wasDone = prayedToday.includes(key);
    if (!wasDone) playWarmChime(state.settings.soundEnabled);
    updateState((prev) => {
      const current = prev.prayersCompleted[todayKey] ?? [];
      const exists = current.includes(key);
      return {
        ...prev,
        prayersCompleted: {
          ...prev.prayersCompleted,
          [todayKey]: exists ? current.filter((p) => p !== key) : [...current, key],
        },
      };
    });
  };

  const adjustOffset = (key: PrayerName, delta: number) => {
    updateState((prev) => {
      const nextVal = clampNumber((prev.prayerSettings.offsets[key] ?? 0) + delta, -60, 60, 0);
      return {
        ...prev,
        prayerSettings: {
          ...prev.prayerSettings,
          offsets: {
            ...prev.prayerSettings.offsets,
            [key]: nextVal,
          },
        },
      };
    });
  };

  const resetOffsets = () => {
    updateState((prev) => ({
      ...prev,
      prayerSettings: {
        ...prev.prayerSettings,
        offsets: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
      },
    }));
  };

  const detectGps = () => {
    if (!navigator.geolocation) {
      setLocStatus('Geolocation is unavailable in this browser.');
      return;
    }
    setLocStatus('Detecting GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        updateState((prev) => ({
          ...prev,
          prayerSettings: {
            ...prev.prayerSettings,
            cityLabel: `GPS (${lat}, ${lon})`,
            latitude: lat,
            longitude: lon,
          },
        }));
        setLocStatus('Location updated to your current GPS.');
      },
      () => {
        setLocStatus('Location permission denied — using saved coordinates.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  return (
    <>
      <div className="surface-block">
        <div className="surface-row">
          <div>
            <div className="section-label" style={{ marginBottom: 4 }}>
              Next prayer · {state.prayerSettings.cityLabel}
            </div>
            <h3 style={{ fontSize: 22 }}>
              {schedule.nextPrayer ? schedule.nextPrayer.label : 'Fajr'}
            </h3>
            <div className="list-item-meta">
              {schedule.nextPrayer ? formatTime12h(schedule.nextPrayer.adjustedTime) : ''} · in{' '}
              <span className="mono" style={{ color: 'var(--brass-text)' }}>
                {schedule.countdownLabel}
              </span>
            </div>
          </div>

          {/* Crisp SVG Qibla Compass Dial */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ textAlign: 'right' }}>
              <div className="mono" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--brass-text)' }}>
                {schedule.qiblaDegrees}° {schedule.qiblaCardinal}
              </div>
              <div className="list-item-meta">Qibla · {prayedToday.length}/5</div>
            </div>
            <svg width="46" height="46" viewBox="0 0 46 46" aria-label={`Qibla bearing ${schedule.qiblaDegrees} degrees`}>
              <circle cx="23" cy="23" r="20" fill="none" stroke="rgba(210,162,88,0.28)" strokeWidth="1.5" />
              <text x="23" y="9" textAnchor="middle" fill="#988e82" fontSize="7" fontWeight="600">
                N
              </text>
              <g transform={`rotate(${schedule.qiblaDegrees} 23 23)`}>
                <polygon points="23,7 26.5,23 23,20.5 19.5,23" fill="#d2a258" />
                <polygon points="23,39 25.5,23 23,25.5 20.5,23" fill="rgba(244,238,230,0.22)" />
              </g>
              <circle cx="23" cy="23" r="2.2" fill="#f4eee6" />
            </svg>
          </div>
        </div>

        {/* 7-Day Prayer Consistency Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, marginTop: 12 }}>
          {Array.from({ length: 7 }, (_, i) => {
            const d = new Date(`${todayKey}T12:00:00`);
            d.setDate(d.getDate() - (6 - i));
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const count = (state.prayersCompleted[key] ?? []).length;
            const dayLabel = d.toLocaleDateString([], { weekday: 'narrow' });
            return (
              <div key={key} style={{ textAlign: 'center' }} title={`${key}: ${count}/5 prayers`}>
                <div
                  style={{
                    height: 6,
                    borderRadius: 4,
                    background: count === 5 ? 'var(--sage)' : count > 0 ? 'var(--brass)' : 'var(--bg-track)',
                    marginBottom: 4,
                  }}
                />
                <span className="mono" style={{ fontSize: 10.5, color: key === todayKey ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                  {dayLabel} {count}/5
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="surface-row">
        <div className="section-label" style={{ marginBottom: 0 }}>
          Today’s times & per-prayer minute offsets
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={resetOffsets}>
          <RotateCcw size={13} /> Reset offsets
        </button>
      </div>

      <div className="list-stack">
        {schedule.prayers.map((p) => {
          const isNext = schedule.nextPrayer?.key === p.key && !schedule.nextPrayer.label.includes('Tomorrow');
          const isDone = prayedToday.includes(p.key);
          const offsetStr = p.offsetMinutes === 0 ? '0m' : `${p.offsetMinutes > 0 ? '+' : ''}${p.offsetMinutes}m`;

          return (
            <div key={p.key} className={`prayer-row ${isNext ? 'next' : ''}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                {p.isObligatory ? (
                  <button
                    type="button"
                    aria-label={`Mark ${p.label} prayed`}
                    className={`check-circle ${isDone ? 'checked' : ''}`}
                    onClick={() => togglePrayed(p.key)}
                  >
                    {isDone && <Check size={14} />}
                  </button>
                ) : (
                  <div style={{ width: 26, display: 'flex', justifyContent: 'center', color: 'var(--text-muted)' }}>
                    <Compass size={16} />
                  </div>
                )}

                <div>
                  <div style={{ fontWeight: 600, fontSize: 15 }}>
                    {p.label}{' '}
                    <span style={{ color: 'var(--text-muted)', fontWeight: 400, marginLeft: 4 }}>{p.arabic}</span>
                  </div>
                  <div className="mono" style={{ fontSize: 14, color: isNext ? 'var(--brass-text)' : 'var(--text-secondary)' }}>
                    {formatTime12h(p.adjustedTime)}
                    {p.offsetMinutes !== 0 && (
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginLeft: 6 }}>
                        (base {formatTime12h(p.baseTime)})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="offset-stepper" aria-label={`${p.label} minute offset`}>
                <button
                  type="button"
                  className="offset-btn"
                  aria-label={`Decrease ${p.label} by 1 minute`}
                  onClick={() => adjustOffset(p.key, -1)}
                >
                  −
                </button>
                <span className="offset-val">{offsetStr}</span>
                <button
                  type="button"
                  className="offset-btn"
                  aria-label={`Increase ${p.label} by 1 minute`}
                  onClick={() => adjustOffset(p.key, 1)}
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => setShowSettings((s) => !s)}
      >
        <MapPin size={16} />
        {showSettings ? 'Hide Location & Calculation Method' : 'Location & Calculation Settings'}
      </button>

      {showSettings && (
        <div className="surface-block field-group">
          <div className="surface-row">
            <span className="field-label">Coordinates & City</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={detectGps}>
              <MapPin size={14} /> Use GPS
            </button>
          </div>
          {locStatus && <div className="list-item-meta">{locStatus}</div>}

          <label className="field-group">
            <span className="field-label">City Label</span>
            <input
              className="input"
              value={state.prayerSettings.cityLabel}
              onChange={(e) =>
                updateState((prev) => ({
                  ...prev,
                  prayerSettings: { ...prev.prayerSettings, cityLabel: e.target.value },
                }))
              }
            />
          </label>

          <div className="input-grid-2">
            <label className="field-group">
              <span className="field-label">Latitude</span>
              <input
                type="number"
                step="0.0001"
                className="input mono"
                value={state.prayerSettings.latitude}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    prayerSettings: {
                      ...prev.prayerSettings,
                      latitude: clampNumber(parseFloat(e.target.value), -90, 90, prev.prayerSettings.latitude),
                    },
                  }))
                }
              />
            </label>
            <label className="field-group">
              <span className="field-label">Longitude</span>
              <input
                type="number"
                step="0.0001"
                className="input mono"
                value={state.prayerSettings.longitude}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    prayerSettings: {
                      ...prev.prayerSettings,
                      longitude: clampNumber(parseFloat(e.target.value), -180, 180, prev.prayerSettings.longitude),
                    },
                  }))
                }
              />
            </label>
          </div>

          <label className="field-group">
            <span className="field-label">Calculation Method</span>
            <select
              className="select"
              value={state.prayerSettings.method}
              onChange={(e) =>
                updateState((prev) => ({
                  ...prev,
                  prayerSettings: { ...prev.prayerSettings, method: e.target.value as PrayerMethodKey },
                }))
              }
            >
              {(Object.keys(PRAYER_METHOD_LABELS) as PrayerMethodKey[]).map((k) => (
                <option key={k} value={k}>
                  {PRAYER_METHOD_LABELS[k]}
                </option>
              ))}
            </select>
          </label>

          <label className="field-group">
            <span className="field-label">Asr Madhab</span>
            <select
              className="select"
              value={state.prayerSettings.madhab}
              onChange={(e) =>
                updateState((prev) => ({
                  ...prev,
                  prayerSettings: { ...prev.prayerSettings, madhab: e.target.value as 'shafi' | 'hanafi' },
                }))
              }
            >
              <option value="shafi">Standard (Shafi / Maliki / Hanbali)</option>
              <option value="hanafi">Hanafi</option>
            </select>
          </label>
        </div>
      )}
    </>
  );
};
