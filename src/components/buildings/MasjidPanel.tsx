import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Compass, MapPin, RotateCcw } from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import {
  computePrayerSchedule,
  DEFAULT_PRAYER_TIMEZONE,
  formatTime12h,
  PRAYER_METHOD_LABELS,
} from '../../services/prayers';
import type { PrayerMethodKey, PrayerName } from '../../types/phoenix';
import { clampNumber } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';

export const MasjidPanel: React.FC<{ now: Date }> = ({ now }) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [locStatus, setLocStatus] = useState('');
  const [showSettings, setShowSettings] = useState(false);

  // Non-snapping local draft overrides for coordinates & IANA timezone
  const [latOverride, setLatDraft] = useState<string | null>(null);
  const [lonOverride, setLonDraft] = useState<string | null>(null);
  const [tzOverride, setTzDraft] = useState<string | null>(null);
  const latDraft = latOverride ?? String(state.prayerSettings.latitude);
  const lonDraft = lonOverride ?? String(state.prayerSettings.longitude);
  const tzDraft = tzOverride ?? (state.prayerSettings.timeZone ?? DEFAULT_PRAYER_TIMEZONE);

  const schedule = computePrayerSchedule(state.prayerSettings, now);
  const prayedToday = state.prayersCompleted[todayKey] ?? [];
  const activeTimeZone = schedule.timeZone;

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

  const commitLatitude = (raw: string) => {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      setLatDraft(null);
      return;
    }
    const clamped = Number(clampNumber(parsed, -90, 90, state.prayerSettings.latitude).toFixed(4));
    setLatDraft(null);
    updateState((prev) => ({
      ...prev,
      prayerSettings: { ...prev.prayerSettings, latitude: clamped },
    }));
  };

  const commitLongitude = (raw: string) => {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      setLonDraft(null);
      return;
    }
    const clamped = Number(clampNumber(parsed, -180, 180, state.prayerSettings.longitude).toFixed(4));
    setLonDraft(null);
    updateState((prev) => ({
      ...prev,
      prayerSettings: { ...prev.prayerSettings, longitude: clamped },
    }));
  };

  const commitTimeZone = (raw: string) => {
    const trimmed = raw.trim() || DEFAULT_PRAYER_TIMEZONE;
    setTzDraft(null);
    updateState((prev) => ({
      ...prev,
      prayerSettings: { ...prev.prayerSettings, timeZone: trimmed },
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
        const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_PRAYER_TIMEZONE;
        setLatDraft(String(lat));
        setLonDraft(String(lon));
        setTzDraft(detectedTz);
        updateState((prev) => ({
          ...prev,
          prayerSettings: {
            ...prev.prayerSettings,
            cityLabel: `GPS (${lat}, ${lon})`,
            latitude: lat,
            longitude: lon,
            timeZone: detectedTz,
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
    <div className="panel-stack">
      {/* Atmospheric Next Prayer Hero Card */}
      <div className="surface-block" style={{ borderColor: 'var(--b-accent-border)' }}>
        <div className="surface-row">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="meta-row" style={{ marginBottom: 6 }}>
              <span style={{ fontWeight: 600, color: 'var(--ink-secondary)' }}>{state.prayerSettings.cityLabel}</span>
              <span className="tag tag-accent mono">{activeTimeZone}</span>
            </div>
            <h3 style={{ fontSize: 'var(--text-xl)', lineHeight: 1.15 }}>
              {schedule.nextPrayer ? schedule.nextPrayer.label : 'Fajr'}
            </h3>
            <div className="meta-row" style={{ marginTop: 6 }}>
              <span className="mono" style={{ fontSize: 'var(--text-base)', fontWeight: 600, color: 'var(--ink-primary)' }}>
                {schedule.nextPrayer ? formatTime12h(schedule.nextPrayer.adjustedTime, activeTimeZone) : ''}
              </span>
              <span className="tag tag-accent mono">in {schedule.countdownLabel}</span>
            </div>
          </div>

          {/* Fully Tokenized Qibla SVG Compass */}
          <div className="row" style={{ gap: 'var(--sp-3)', flexShrink: 0 }}>
            <div style={{ textAlign: 'right' }}>
              <div className="mono" style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--b-accent-text)' }}>
                {schedule.qiblaDegrees}° {schedule.qiblaCardinal}
              </div>
              <div className="meta-row" style={{ justifyContent: 'flex-end', marginTop: 3 }}>
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>Qibla</span>
                <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>
                  {prayedToday.length}/5
                </span>
              </div>
            </div>
            <svg width="48" height="48" viewBox="0 0 48 48" aria-label={`Qibla bearing ${schedule.qiblaDegrees} degrees ${schedule.qiblaCardinal}`}>
              <circle cx="24" cy="24" r="21" fill="none" stroke="var(--b-accent-border)" strokeWidth="1.5" />
              <circle cx="24" cy="24" r="17" fill="none" stroke="var(--line-subtle)" strokeWidth="1" />
              <text x="24" y="9.5" textAnchor="middle" fill="var(--ink-muted)" fontSize="7" fontWeight="600">
                N
              </text>
              <g transform={`rotate(${schedule.qiblaDegrees} 24 24)`}>
                <polygon points="24,8 27.5,24 24,21.5 20.5,24" fill="var(--b-accent)" />
                <polygon points="24,40 26.5,24 24,26.5 21.5,24" fill="var(--line-strong)" />
              </g>
              <circle cx="24" cy="24" r="2.2" fill="var(--ink-primary)" />
            </svg>
          </div>
        </div>

        {/* 7-Day Prayer Consistency Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6, marginTop: 'var(--sp-4)' }}>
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
                    background: count === 5 ? 'var(--semantic-ok)' : count > 0 ? 'var(--b-accent)' : 'var(--bg-track)',
                    marginBottom: 4,
                  }}
                />
                <span
                  className="mono"
                  style={{
                    fontSize: 'var(--text-xs)',
                    color: key === todayKey ? 'var(--ink-primary)' : 'var(--ink-muted)',
                  }}
                >
                  {dayLabel} {count}/5
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Prayer Timetable Header */}
      <div className="surface-row">
        <span className="field-label">Today’s Timetable & Offsets</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={resetOffsets}>
          <RotateCcw size={13} aria-hidden="true" /> Reset offsets
        </button>
      </div>

      {/* 6-Row Prayer Timetable */}
      <div className="list-stack">
        {schedule.prayers.map((p) => {
          const isNext = schedule.nextPrayer?.key === p.key && !schedule.nextPrayer.label.includes('Tomorrow');
          const isDone = prayedToday.includes(p.key);
          const offsetStr = p.offsetMinutes === 0 ? '0m' : `${p.offsetMinutes > 0 ? '+' : ''}${p.offsetMinutes}m`;
          const adjustedText = formatTime12h(p.adjustedTime, activeTimeZone);
          const baseText = formatTime12h(p.baseTime, activeTimeZone);

          return (
            <div key={p.key} className={`prayer-row ${isNext ? 'next' : ''}`}>
              <div className="row" style={{ gap: 'var(--sp-2)', minWidth: 0, flex: 1 }}>
                {p.isObligatory ? (
                  <button
                    type="button"
                    className="check-hit"
                    aria-label={`Mark ${p.label} prayed`}
                    onClick={() => togglePrayed(p.key)}
                  >
                    <span className={`check-circle ${isDone ? 'checked' : ''}`}>
                      {isDone && <Check size={13} aria-hidden="true" />}
                    </span>
                  </button>
                ) : (
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      margin: '-9px 0 -9px -9px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--ink-muted)',
                      flexShrink: 0,
                    }}
                    aria-hidden="true"
                  >
                    <Compass size={16} />
                  </div>
                )}

                <div style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <span style={{ fontWeight: 600, fontSize: 'var(--text-base)', color: 'var(--ink-primary)' }}>
                      {p.label}
                    </span>
                    <span className="arabic-text" style={{ fontSize: 'var(--text-base)', color: 'var(--ink-muted)' }}>
                      {p.arabic}
                    </span>
                  </div>
                  <div className="meta-row" style={{ marginTop: 2 }}>
                    <span
                      className="mono"
                      style={{
                        fontSize: 'var(--text-sm)',
                        fontWeight: 600,
                        color: isNext ? 'var(--b-accent-text)' : 'var(--ink-secondary)',
                      }}
                    >
                      {adjustedText}
                    </span>
                    {p.offsetMinutes !== 0 && (
                      <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                        base {baseText}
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

      {/* Collapsible Location & Calculation Settings */}
      <div className="panel-section">
        <button
          type="button"
          className="disclosure-bar"
          aria-expanded={showSettings}
          onClick={() => setShowSettings((s) => !s)}
        >
          <span className="row">
            <MapPin size={15} color="var(--b-accent-text)" aria-hidden="true" />
            <span>Location & Calculation Settings</span>
          </span>
          {showSettings ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
        </button>

        {showSettings && (
          <div className="disclosure-body">
            <div className="surface-row">
              <span className="field-label">Coordinates & City</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={detectGps}>
                <MapPin size={14} aria-hidden="true" /> Use GPS
              </button>
            </div>
            {locStatus && <div style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>{locStatus}</div>}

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

            <div className="grid-2">
              <label className="field-group">
                <span className="field-label">Latitude</span>
                <input
                  type="number"
                  step="0.0001"
                  className="input mono"
                  value={latDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLatDraft(val);
                    const parsed = parseFloat(val);
                    if (Number.isFinite(parsed) && parsed >= -90 && parsed <= 90) {
                      updateState((prev) => ({
                        ...prev,
                        prayerSettings: { ...prev.prayerSettings, latitude: parsed },
                      }));
                    }
                  }}
                  onBlur={() => commitLatitude(latDraft)}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Longitude</span>
                <input
                  type="number"
                  step="0.0001"
                  className="input mono"
                  value={lonDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLonDraft(val);
                    const parsed = parseFloat(val);
                    if (Number.isFinite(parsed) && parsed >= -180 && parsed <= 180) {
                      updateState((prev) => ({
                        ...prev,
                        prayerSettings: { ...prev.prayerSettings, longitude: parsed },
                      }));
                    }
                  }}
                  onBlur={() => commitLongitude(lonDraft)}
                />
              </label>
            </div>

            <label className="field-group">
              <span className="field-label">Timezone (IANA)</span>
              <input
                className="input mono"
                placeholder={DEFAULT_PRAYER_TIMEZONE}
                value={tzDraft}
                onChange={(e) => setTzDraft(e.target.value)}
                onBlur={() => commitTimeZone(tzDraft)}
              />
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                Active zone: {activeTimeZone}
              </span>
            </label>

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
      </div>
    </div>
  );
};
