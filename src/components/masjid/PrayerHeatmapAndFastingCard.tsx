import React, { useMemo, useState } from 'react';
import { Check, Flame, Moon, Sparkles } from 'lucide-react';
import { triggerHaptic } from '../../services/haptics';
import type { FastingLogEntry, FastingType, PrayerName } from '../../types/phoenix';
import { playWarmChime } from '../../utils/sound';

const OBLIGATORY_PRAYERS: ReadonlySet<PrayerName> = new Set<PrayerName>([
  'fajr',
  'dhuhr',
  'asr',
  'maghrib',
  'isha',
]);

const FASTING_TYPE_OPTIONS: ReadonlyArray<{ id: FastingType; label: string }> = [
  { id: 'voluntary', label: 'Voluntary' },
  { id: 'sunnah', label: 'Sunnah' },
  { id: 'qada', label: 'Qada' },
  { id: 'ramadan', label: 'Ramadan' },
  { id: 'white-days', label: 'White Days' },
];

const FASTING_TYPE_LABELS: Record<FastingType, string> = {
  voluntary: 'Voluntary',
  sunnah: 'Sunnah',
  qada: 'Qada',
  ramadan: 'Ramadan',
  'white-days': 'White Days',
};

const WEEKDAY_LABELS = ['', 'M', '', 'W', '', 'F', ''] as const;

interface PrayerHeatmapAndFastingCardProps {
  todayKey: string;
  viewedDateKey: string;
  prayersCompleted: Record<string, PrayerName[]>;
  fastingLog: Record<string, FastingLogEntry>;
  soundEnabled: boolean;
  onToggleFast: (dateKey: string, type: FastingType) => void;
  onUpdateFastType: (dateKey: string, type: FastingType) => void;
}

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

function toDateKeyLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, delta: number): Date {
  const next = new Date(base);
  next.setDate(next.getDate() + delta);
  return next;
}

function countObligatoryPrayers(list: PrayerName[] | undefined): number {
  if (!list || list.length === 0) return 0;
  let count = 0;
  const seen = new Set<PrayerName>();
  for (const p of list) {
    if (OBLIGATORY_PRAYERS.has(p) && !seen.has(p)) {
      seen.add(p);
      count++;
    }
  }
  return count;
}

function getHeatmapCellStyle(count: number): { background: string; border: string; boxShadow?: string } {
  switch (count) {
    case 5:
      return {
        background: '#10b981',
        border: '1px solid rgba(52, 211, 153, 0.7)',
        boxShadow: '0 0 8px rgba(16, 185, 129, 0.32)',
      };
    case 4:
      return {
        background: 'rgba(16, 185, 129, 0.76)',
        border: '1px solid rgba(16, 185, 129, 0.5)',
      };
    case 3:
      return {
        background: 'rgba(16, 185, 129, 0.54)',
        border: '1px solid rgba(16, 185, 129, 0.36)',
      };
    case 2:
      return {
        background: 'rgba(16, 185, 129, 0.34)',
        border: '1px solid rgba(16, 185, 129, 0.24)',
      };
    case 1:
      return {
        background: 'rgba(16, 185, 129, 0.18)',
        border: '1px solid rgba(16, 185, 129, 0.16)',
      };
    default:
      return {
        background: '#151518',
        border: '1px solid rgba(255, 255, 255, 0.05)',
      };
  }
}

function formatShortReadableDate(dateKey: string): string {
  const d = parseDateKeyLocal(dateKey);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function getHijriContextBadge(date: Date): { label: string; isSpecial: boolean } {
  let hijriDay = 0;
  let hijriMonth = '';
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
    }).formatToParts(date);
    hijriDay = Number(parts.find((p) => p.type === 'day')?.value ?? '0');
    hijriMonth = parts.find((p) => p.type === 'month')?.value ?? '';
  } catch {
    // Fallback if Hijri calendar locale is unavailable
  }

  const weekday = date.getDay(); // 0=Sun, 1=Mon, 4=Thu
  if (hijriMonth.toLowerCase().includes('ramadan') && hijriDay > 0) {
    return { label: `Ramadan · Day ${hijriDay}`, isSpecial: true };
  }
  if (hijriDay === 13 || hijriDay === 14 || hijriDay === 15) {
    return { label: `White Day · ${hijriDay} ${hijriMonth}`, isSpecial: true };
  }
  if (weekday === 1) {
    return { label: 'Monday · Sunnah info', isSpecial: true };
  }
  if (weekday === 4) {
    return { label: 'Thursday · Sunnah info', isSpecial: true };
  }
  if (hijriDay > 0 && hijriMonth) {
    return { label: `${hijriDay} ${hijriMonth}`, isSpecial: false };
  }
  return { label: 'Any day welcome', isSpecial: false };
}

export const PrayerHeatmapAndFastingCard: React.FC<PrayerHeatmapAndFastingCardProps> = ({
  todayKey,
  viewedDateKey,
  prayersCompleted,
  fastingLog,
  soundEnabled,
  onToggleFast,
  onUpdateFastType,
}) => {
  const todayDate = useMemo(() => parseDateKeyLocal(todayKey), [todayKey]);
  const [selectedHeatmapDay, setSelectedHeatmapDay] = useState<string | null>(null);
  const [preferredType, setPreferredType] = useState<FastingType>('voluntary');

  // 12-week (84-slot) Sun..Sat contribution grid ending on the current week
  const heatmapData = useMemo(() => {
    const todayWeekday = todayDate.getDay(); // 0=Sun .. 6=Sat
    const currentWeekSunday = addDays(todayDate, -todayWeekday);
    const gridStart = addDays(currentWeekSunday, -11 * 7);

    const weeks: Array<Array<{ dateKey: string; count: number; isFuture: boolean; isToday: boolean }>> = [];
    for (let w = 0; w < 12; w++) {
      const col: Array<{ dateKey: string; count: number; isFuture: boolean; isToday: boolean }> = [];
      for (let d = 0; d < 7; d++) {
        const cellDate = addDays(gridStart, w * 7 + d);
        const key = toDateKeyLocal(cellDate);
        const isFuture = key > todayKey;
        col.push({
          dateKey: key,
          count: isFuture ? 0 : countObligatoryPrayers(prayersCompleted[key]),
          isFuture,
          isToday: key === todayKey,
        });
      }
      weeks.push(col);
    }

    // Current 5/5 obligatory prayer streak (with today-in-progress grace via yesterday)
    let streak = 0;
    const todayCount = countObligatoryPrayers(prayersCompleted[todayKey]);
    const startOffset = todayCount === 5 ? 0 : 1;
    for (let i = startOffset; i < 365; i++) {
      const key = toDateKeyLocal(addDays(todayDate, -i));
      if (countObligatoryPrayers(prayersCompleted[key]) === 5) {
        streak++;
      } else {
        break;
      }
    }

    // 30-day completion rate (obligatory prayers completed / 150)
    let prayersLast30 = 0;
    for (let i = 0; i < 30; i++) {
      const key = toDateKeyLocal(addDays(todayDate, -i));
      prayersLast30 += countObligatoryPrayers(prayersCompleted[key]);
    }
    const rate30d = Math.round((prayersLast30 / 150) * 100);

    return { weeks, streak, rate30d };
  }, [todayDate, todayKey, prayersCompleted]);

  // Fasting stats & recent 7-day strip (ending with today, including yesterday)
  const fastingStats = useMemo(() => {
    const monthPrefix = todayKey.slice(0, 7);
    const keys = Object.keys(fastingLog);
    let thisMonth = 0;
    for (const k of keys) {
      if (k.startsWith(monthPrefix)) thisMonth++;
    }
    return { thisMonth, allTime: keys.length };
  }, [fastingLog, todayKey]);

  const recent7Days = useMemo(() => {
    const items: Array<{ dateKey: string; topLabel: string; dayNum: string; isToday: boolean }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(todayDate, -i);
      const key = toDateKeyLocal(d);
      const topLabel =
        i === 0
          ? 'Today'
          : i === 1
            ? 'Yest'
            : d.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
      items.push({
        dateKey: key,
        topLabel,
        dayNum: String(d.getDate()),
        isToday: i === 0,
      });
    }
    return items;
  }, [todayDate]);

  const hijriContext = useMemo(() => getHijriContextBadge(todayDate), [todayDate]);

  const todayFastEntry = fastingLog[todayKey];
  const isFastingToday = Boolean(todayFastEntry);
  const activeDisplayType: FastingType = todayFastEntry?.type ?? preferredType;

  const isViewedDateOutsideStrip =
    viewedDateKey <= todayKey && !recent7Days.some((item) => item.dateKey === viewedDateKey);
  const viewedDateFastEntry = fastingLog[viewedDateKey];

  const handleToggleDayFast = (dateKey: string) => {
    const alreadyFasted = Boolean(fastingLog[dateKey]);
    triggerHaptic(alreadyFasted ? 'light' : 'success');
    playWarmChime(soundEnabled);
    onToggleFast(dateKey, preferredType);
  };

  const handleSelectTypePill = (nextType: FastingType) => {
    triggerHaptic('light');
    setPreferredType(nextType);
    if (isFastingToday && todayFastEntry?.type !== nextType) {
      onUpdateFastType(todayKey, nextType);
    }
  };

  const inspectedCount = selectedHeatmapDay
    ? countObligatoryPrayers(prayersCompleted[selectedHeatmapDay])
    : null;
  const inspectedFasted = selectedHeatmapDay ? Boolean(fastingLog[selectedHeatmapDay]) : false;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: '100%', minWidth: 0 }}>
      {/* =====================================================================
          CARD 1: 12-WEEK PRAYER CONSISTENCY HEATMAP
         ===================================================================== */}
      <section
        aria-label="Prayer consistency heatmap"
        style={{
          background: '#0c0c0e',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 16,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          width: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span
              style={{
                width: 28,
                height: 28,
                borderRadius: 9,
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                color: '#10b981',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Flame size={15} aria-hidden="true" />
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', lineHeight: 1.2 }}>
                Prayer Consistency
              </span>
              <span style={{ fontSize: 11.5, color: 'rgba(255, 255, 255, 0.52)', lineHeight: 1.25 }}>
                12-week obligatory log
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <div
              style={{
                padding: '4px 9px',
                borderRadius: 9,
                background: '#000000',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                display: 'flex',
                alignItems: 'baseline',
                gap: 4,
              }}
            >
              <span className="mono" style={{ fontSize: 13, fontWeight: 800, color: '#10b981' }}>
                {heatmapData.streak}d
              </span>
              <span style={{ fontSize: 10.5, fontWeight: 600, color: 'rgba(255, 255, 255, 0.55)' }}>
                5/5
              </span>
            </div>
            <div
              style={{
                padding: '4px 9px',
                borderRadius: 9,
                background: '#000000',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                display: 'flex',
                alignItems: 'baseline',
                gap: 4,
              }}
            >
              <span className="mono" style={{ fontSize: 13, fontWeight: 800, color: '#f8fafc' }}>
                {heatmapData.rate30d}%
              </span>
              <span style={{ fontSize: 10.5, fontWeight: 600, color: 'rgba(255, 255, 255, 0.55)' }}>
                30d
              </span>
            </div>
          </div>
        </div>

        {/* 12-week x 7-day Emerald Grid — fits 390px and 844px with zero horizontal overflow */}
        <div style={{ width: '100%', maxWidth: 440, minWidth: 0 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '14px repeat(12, minmax(0, 1fr))',
              gap: 4,
              alignItems: 'center',
              width: '100%',
            }}
          >
            {[0, 1, 2, 3, 4, 5, 6].map((rowIdx) => (
              <React.Fragment key={rowIdx}>
                <span
                  style={{
                    fontSize: 9.5,
                    fontWeight: 700,
                    color: 'rgba(255, 255, 255, 0.36)',
                    textAlign: 'left',
                    lineHeight: '16px',
                    userSelect: 'none',
                  }}
                >
                  {WEEKDAY_LABELS[rowIdx]}
                </span>
                {heatmapData.weeks.map((week, colIdx) => {
                  const cell = week[rowIdx];
                  if (cell.isFuture) {
                    return (
                      <div
                        key={`${colIdx}-${rowIdx}`}
                        aria-hidden="true"
                        style={{
                          width: '100%',
                          height: 16,
                          borderRadius: 4,
                          background: 'transparent',
                        }}
                      />
                    );
                  }
                  const tone = getHeatmapCellStyle(cell.count);
                  const isSelected = selectedHeatmapDay === cell.dateKey;
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedHeatmapDay((cur) => (cur === cell.dateKey ? null : cell.dateKey));
                      }}
                      aria-label={`${formatShortReadableDate(cell.dateKey)}: ${cell.count} of 5 prayers`}
                      aria-pressed={isSelected}
                      title={`${formatShortReadableDate(cell.dateKey)} · ${cell.count}/5`}
                      style={{
                        width: '100%',
                        height: 16,
                        padding: 0,
                        borderRadius: 4,
                        background: tone.background,
                        border: tone.border,
                        boxShadow: tone.boxShadow,
                        outline: isSelected
                          ? '1.5px solid #f8fafc'
                          : cell.isToday
                            ? '1.5px solid #34d399'
                            : 'none',
                        outlineOffset: 1,
                        cursor: 'pointer',
                        minWidth: 0,
                      }}
                    />
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Footer: Inspected Day Readout + 0..5 Intensity Legend */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
            paddingTop: 2,
          }}
        >
          <span
            style={{
              fontSize: 11.5,
              color: selectedHeatmapDay ? '#d1fae5' : 'rgba(255, 255, 255, 0.45)',
              fontWeight: selectedHeatmapDay ? 600 : 500,
              minWidth: 0,
            }}
          >
            {selectedHeatmapDay && inspectedCount !== null
              ? `${formatShortReadableDate(selectedHeatmapDay)} · ${inspectedCount}/5${inspectedFasted ? ' · Fasted' : ''}`
              : 'Tap any square to inspect'}
          </span>

          <div
            aria-label="Intensity scale 0 to 5 prayers"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}
          >
            <span style={{ fontSize: 10, color: 'rgba(255, 255, 255, 0.42)', marginRight: 2 }}>
              0
            </span>
            {[0, 1, 2, 3, 4, 5].map((lvl) => {
              const s = getHeatmapCellStyle(lvl);
              return (
                <span
                  key={lvl}
                  aria-hidden="true"
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 2.5,
                    background: s.background,
                    border: s.border,
                    display: 'inline-block',
                  }}
                />
              );
            })}
            <span style={{ fontSize: 10, color: 'rgba(255, 255, 255, 0.42)', marginLeft: 2 }}>
              5
            </span>
          </div>
        </div>
      </section>

      {/* =====================================================================
          CARD 2: FLEXIBLE ANY-DAY FASTING TRACKER
         ===================================================================== */}
      <section
        aria-label="Flexible any-day fasting tracker"
        style={{
          background: '#0c0c0e',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 16,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          width: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
        }}
      >
        {/* Header + Subtle Hijri Info Pill (Informational Only — NEVER restricts fasting!) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span
              style={{
                width: 28,
                height: 28,
                borderRadius: 9,
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                color: '#10b981',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Moon size={15} aria-hidden="true" />
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', lineHeight: 1.2 }}>
                Fasting Tracker
              </span>
              <span style={{ fontSize: 11.5, color: 'rgba(255, 255, 255, 0.52)', lineHeight: 1.25 }}>
                Log any day in 1 tap
              </span>
            </div>
          </div>

          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 9px',
              borderRadius: 999,
              background: hijriContext.isSpecial
                ? 'rgba(16, 185, 129, 0.12)'
                : 'rgba(255, 255, 255, 0.04)',
              border: hijriContext.isSpecial
                ? '1px solid rgba(16, 185, 129, 0.3)'
                : '1px solid rgba(255, 255, 255, 0.08)',
              color: hijriContext.isSpecial ? '#6ee7b7' : 'rgba(255, 255, 255, 0.62)',
              fontSize: 11,
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            {hijriContext.isSpecial && <Sparkles size={11} aria-hidden="true" />}
            <span>{hijriContext.label}</span>
          </span>
        </div>

        {/* 1-Tap Today Fasting Toggle Button (>=44px, works on ANY day of the year) */}
        <button
          type="button"
          onClick={() => handleToggleDayFast(todayKey)}
          aria-pressed={isFastingToday}
          style={{
            width: '100%',
            minHeight: 48,
            padding: '10px 14px',
            borderRadius: 13,
            background: isFastingToday
              ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.24), rgba(5, 150, 105, 0.16))'
              : '#000000',
            border: isFastingToday
              ? '1px solid rgba(52, 211, 153, 0.55)'
              : '1px solid rgba(255, 255, 255, 0.12)',
            color: isFastingToday ? '#ecfdf5' : '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            cursor: 'pointer',
            transition: 'background-color 0.15s ease, border-color 0.15s ease',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span
              style={{
                width: 24,
                height: 24,
                borderRadius: 7,
                background: isFastingToday ? '#10b981' : 'transparent',
                border: isFastingToday
                  ? '1.5px solid #10b981'
                  : '1.5px solid rgba(16, 185, 129, 0.55)',
                color: '#04140c',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {isFastingToday && <Check size={14} strokeWidth={3} aria-hidden="true" />}
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', minWidth: 0 }}>
              <span style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.2 }}>
                {isFastingToday ? 'Fasted Today' : 'Fasting Today'}
              </span>
              <span
                style={{
                  fontSize: 11.5,
                  color: isFastingToday ? '#a7f3d0' : 'rgba(255, 255, 255, 0.52)',
                  lineHeight: 1.25,
                }}
              >
                {isFastingToday
                  ? `${FASTING_TYPE_LABELS[activeDisplayType]} · Tap to undo`
                  : `Tap to log (${FASTING_TYPE_LABELS[preferredType]})`}
              </span>
            </div>
          </div>

          <span
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              padding: '4px 9px',
              borderRadius: 8,
              background: isFastingToday ? 'rgba(16, 185, 129, 0.25)' : 'rgba(16, 185, 129, 0.12)',
              color: isFastingToday ? '#6ee7b7' : '#34d399',
              flexShrink: 0,
            }}
          >
            {isFastingToday ? 'Logged' : '+ Log'}
          </span>
        </button>

        {/* Optional Fast Type Selector Pills */}
        <div
          role="group"
          aria-label="Optional fast type"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            width: '100%',
          }}
        >
          {FASTING_TYPE_OPTIONS.map((opt) => {
            const isActive = activeDisplayType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectTypePill(opt.id)}
                style={{
                  minHeight: 34,
                  padding: '0 11px',
                  borderRadius: 999,
                  background: isActive ? 'rgba(16, 185, 129, 0.18)' : '#000000',
                  border: isActive
                    ? '1px solid rgba(52, 211, 153, 0.5)'
                    : '1px solid rgba(255, 255, 255, 0.09)',
                  color: isActive ? '#6ee7b7' : 'rgba(255, 255, 255, 0.65)',
                  fontSize: 12,
                  fontWeight: isActive ? 700 : 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Recent 7-Day Quick Toggle Strip (includes Yesterday & past days) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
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
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                color: 'rgba(255, 255, 255, 0.48)',
              }}
            >
              Quick Toggle · Recent Days
            </span>
            <span style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.45)' }}>
              <strong className="mono" style={{ color: '#10b981' }}>
                {fastingStats.thisMonth}
              </strong>{' '}
              this mo ·{' '}
              <strong className="mono" style={{ color: '#f8fafc' }}>
                {fastingStats.allTime}
              </strong>{' '}
              total
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gap: 5,
              width: '100%',
            }}
          >
            {recent7Days.map((day) => {
              const entry = fastingLog[day.dateKey];
              const isFasted = Boolean(entry);
              return (
                <button
                  key={day.dateKey}
                  type="button"
                  onClick={() => handleToggleDayFast(day.dateKey)}
                  aria-pressed={isFasted}
                  aria-label={`${isFasted ? 'Remove' : 'Log'} fast for ${formatShortReadableDate(day.dateKey)}`}
                  style={{
                    minHeight: 48,
                    padding: '5px 2px',
                    borderRadius: 11,
                    background: isFasted ? 'rgba(16, 185, 129, 0.16)' : '#000000',
                    border: isFasted
                      ? '1px solid rgba(52, 211, 153, 0.48)'
                      : day.isToday
                        ? '1px solid rgba(255, 255, 255, 0.18)'
                        : '1px solid rgba(255, 255, 255, 0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                    cursor: 'pointer',
                    minWidth: 0,
                  }}
                >
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: isFasted
                        ? '#6ee7b7'
                        : day.isToday
                          ? '#f8fafc'
                          : 'rgba(255, 255, 255, 0.48)',
                      lineHeight: 1.1,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {day.topLabel}
                  </span>
                  <span
                    className="mono"
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: isFasted ? '#ecfdf5' : 'rgba(255, 255, 255, 0.78)',
                      lineHeight: 1.1,
                    }}
                  >
                    {day.dayNum}
                  </span>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 999,
                      background: isFasted ? '#10b981' : 'rgba(255, 255, 255, 0.12)',
                      marginTop: 1,
                    }}
                  />
                </button>
              );
            })}
          </div>

          {/* If navigated to an older date via Masjid date picker, allow 1-tap toggle for that date too */}
          {isViewedDateOutsideStrip && (
            <button
              type="button"
              onClick={() => handleToggleDayFast(viewedDateKey)}
              aria-pressed={Boolean(viewedDateFastEntry)}
              style={{
                marginTop: 2,
                width: '100%',
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 11,
                background: viewedDateFastEntry ? 'rgba(16, 185, 129, 0.16)' : '#000000',
                border: viewedDateFastEntry
                  ? '1px solid rgba(52, 211, 153, 0.45)'
                  : '1px solid rgba(255, 255, 255, 0.1)',
                color: viewedDateFastEntry ? '#a7f3d0' : 'rgba(255, 255, 255, 0.8)',
                fontSize: 12.5,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                cursor: 'pointer',
              }}
            >
              <span>
                {viewedDateFastEntry
                  ? `Fasted on ${formatShortReadableDate(viewedDateKey)}`
                  : `Log fast for ${formatShortReadableDate(viewedDateKey)}`}
              </span>
              <span style={{ color: '#10b981', fontWeight: 700 }}>
                {viewedDateFastEntry ? '✓ Logged' : '+ Log'}
              </span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
