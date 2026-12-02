import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Dumbbell,
  Edit3,
  Flame,
  Landmark,
  MoreHorizontal,
  Plus,
  Server,
  Settings,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { DOJO_CURRICULUM } from '../../data/dojoCurriculum';
import { usePhoenix } from '../../store/phoenixContext';
import type { BuildingId, DailyPromise, Habit } from '../../types/phoenix';
import { newId } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';
import {
  calcHabitStreak,
  formatCarryOverLabel,
  formatTodayHeading,
} from '../townhall/townHallTimers';

interface TownHallPanelProps {
  onClose?: () => void;
  onSelectBuilding?: (id: BuildingId) => void;
  onOpenSettings?: () => void;
}

type TodayListItem =
  | {
      kind: 'promise';
      id: string;
      title: string;
      done: boolean;
      missed: boolean;
      carriedOver: boolean;
      originLabel?: string;
      raw: DailyPromise;
    }
  | {
      kind: 'habit';
      id: string;
      title: string;
      done: boolean;
      streak: number;
      raw: Habit;
    };

type MenuTarget =
  | { kind: 'promise'; item: DailyPromise }
  | { kind: 'habit'; item: Habit };

function shiftDateKey(baseKey: string, deltaDays: number): string {
  const parts = baseKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return baseKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getShortWeekday(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
}

function formatCompact(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(n));
}

export const TownHallPanel: React.FC<TownHallPanelProps> = ({
  onClose,
  onSelectBuilding,
  onOpenSettings,
}) => {
  const { state, todayKey, updateState, updatePromiseText, phoenixScore, buildingVitality } =
    usePhoenix();

  // Quick-add state
  const [quickText, setQuickText] = useState('');
  const [isDailyHabit, setIsDailyHabit] = useState(false);

  // Action menu & inline edit sheet
  const [menuTarget, setMenuTarget] = useState<MenuTarget | null>(null);
  const [editingTarget, setEditingTarget] = useState<{
    kind: 'promise' | 'habit';
    id: string;
    text: string;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  // Evening review (collapsed by default; auto-expands after 18:00 local if unfilled)
  const todayReflection = state.reflections[todayKey] ?? {
    date: todayKey,
    wins: '',
    slipped: '',
    tomorrowFocus: '',
  };
  const reflectionFilledToday = Boolean(
    todayReflection.wins.trim() ||
      todayReflection.slipped.trim() ||
      todayReflection.tomorrowFocus.trim()
  );
  const [reviewOpen, setReviewOpen] = useState(
    () => new Date().getHours() >= 18 && !reflectionFilledToday
  );
  const [reviewWins, setReviewWins] = useState(todayReflection.wins);
  const [reviewSlipped, setReviewSlipped] = useState(todayReflection.slipped);
  const [reviewTomorrow, setReviewTomorrow] = useState(todayReflection.tomorrowFocus);
  const [reviewSavedToast, setReviewSavedToast] = useState(false);

  // Promises visible today: today's promises + unfinished (pending) promises carried over
  const visiblePromises = useMemo(() => {
    return state.promises.filter((p) => p.date === todayKey || p.status === 'pending');
  }, [state.promises, todayKey]);

  const unifiedItems: TodayListItem[] = useMemo(() => {
    const habitItems: TodayListItem[] = state.habits.map((h) => ({
      kind: 'habit',
      id: h.id,
      title: h.name,
      done: h.completedDates.includes(todayKey),
      streak: calcHabitStreak(h.completedDates, todayKey),
      raw: h,
    }));

    const promiseItems: TodayListItem[] = visiblePromises.map((p) => ({
      kind: 'promise',
      id: p.id,
      title: p.text,
      done: p.status === 'kept',
      missed: p.status === 'missed',
      carriedOver: p.date < todayKey && p.status === 'pending',
      originLabel: p.date < todayKey ? formatCarryOverLabel(p.date) : undefined,
      raw: p,
    }));

    const combined = [...promiseItems, ...habitItems];
    return combined.sort((a, b) => {
      const aDone = a.done || (a.kind === 'promise' && a.missed);
      const bDone = b.done || (b.kind === 'promise' && b.missed);
      if (aDone !== bDone) return aDone ? 1 : -1;
      return 0;
    });
  }, [state.habits, visiblePromises, todayKey]);

  const totalTodayCount = unifiedItems.length;
  const keptTodayCount = unifiedItems.filter((i) => i.done).length;
  const clampedScore = Math.min(100, Math.max(0, phoenixScore));

  // City-wide report metrics (Executive strip, 7-day pulse, all districts)
  const report = useMemo(() => {
    let bestStreak = 0;
    for (const h of state.habits) {
      const s = calcHabitStreak(h.completedDates, todayKey);
      if (s > bestStreak) bestStreak = s;
    }
    const fullPrayerDates = Object.keys(state.prayersCompleted).filter(
      (dateKey) => (state.prayersCompleted[dateKey]?.length ?? 0) >= 5
    );
    const prayerStreak = calcHabitStreak(fullPrayerDates, todayKey);
    if (prayerStreak > bestStreak) bestStreak = prayerStreak;

    // 7-day combined activity pulse
    const last7Keys: string[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      last7Keys.push(shiftDateKey(todayKey, -i));
    }
    const last7Set = new Set(last7Keys);

    const activityDays = last7Keys.map((key) => {
      const promisesKept = state.promises.filter(
        (p) => p.date === key && p.status === 'kept'
      ).length;
      const prayers = (state.prayersCompleted[key] ?? []).length;
      const workouts = state.workouts.filter((w) => w.date === key).length;
      const dojo = state.dojoSessions.filter((s) => s.date === key).length;
      const total = promisesKept + prayers + workouts + dojo;
      return {
        key,
        label: getShortWeekday(key),
        isToday: key === todayKey,
        total,
        promisesKept,
        prayers,
        workouts,
        dojo,
      };
    });

    const maxDayActivity = Math.max(1, ...activityDays.map((d) => d.total));
    const total7DayActions = activityDays.reduce((sum, d) => sum + d.total, 0);

    // Masjid
    const todayPrayersCount = (state.prayersCompleted[todayKey] ?? []).length;

    // Gym
    const workoutsThisWeek = state.workouts.filter((w) => last7Set.has(w.date)).length;
    const todayCalories = state.foodEntries
      .filter((f) => f.date === todayKey)
      .reduce((sum, f) => sum + f.calories, 0);
    const todayWater = state.dailyWater[todayKey] ?? 0;

    // Dojo
    const totalDojoLessons = DOJO_CURRICULUM.length;
    const completedMap = state.dojoCompletedLessons ?? {};
    const completedDojoLessons = DOJO_CURRICULUM.filter((l) => Boolean(completedMap[l.id])).length;
    const nextOpenLesson = DOJO_CURRICULUM.find((l) => !completedMap[l.id]);
    const currentDojoDay =
      (nextOpenLesson ?? DOJO_CURRICULUM[totalDojoLessons - 1])?.day ?? 1;
    const dojoLessonRatio =
      totalDojoLessons > 0 ? Math.min(1, completedDojoLessons / totalDojoLessons) : 0;
    const kickUpDone = state.kickUpMilestones.filter((m) => m.done).length;
    const kickUpTotal = state.kickUpMilestones.length;

    // ESF Restaurant
    const hasAnySocialCheckIn = state.socialChannels.some(
      (c) =>
        c.history.length > 0 ||
        c.followers > 0 ||
        c.posts > 0 ||
        (c.rating ?? 0) > 0 ||
        (c.reviews ?? 0) > 0
    );
    const totalFollowers = state.socialChannels
      .filter((c) => c.id !== 'google_maps')
      .reduce((sum, c) => sum + (c.followers || 0), 0);
    const mapsRating =
      state.socialChannels.find((c) => c.id === 'google_maps')?.rating ?? 0;

    return {
      bestStreak,
      activityDays,
      maxDayActivity,
      total7DayActions,
      todayPrayersCount,
      workoutsThisWeek,
      todayCalories,
      todayWater,
      totalDojoLessons,
      completedDojoLessons,
      currentDojoDay,
      dojoLessonRatio,
      kickUpDone,
      kickUpTotal,
      hasAnySocialCheckIn,
      totalFollowers,
      mapsRating,
    };
  }, [state, todayKey]);

  const districts: Array<{
    id: BuildingId;
    name: string;
    summary: string;
    ratio: number;
    barTone?: 'ok' | 'warn';
    icon: React.ReactNode;
  }> = [
    {
      id: 'masjid',
      name: 'Masjid',
      summary: `Prayers ${report.todayPrayersCount}/5 · Quran p.${state.quranProgress.lastPage}/604`,
      ratio: buildingVitality.masjid ?? 0,
      barTone: 'ok',
      icon: <Landmark size={16} aria-hidden="true" />,
    },
    {
      id: 'gym',
      name: 'Gym',
      summary: `${report.workoutsThisWeek} ${report.workoutsThisWeek === 1 ? 'workout' : 'workouts'} this wk · Today ${Math.round(report.todayCalories)} kcal · ${report.todayWater.toFixed(1)}L water`,
      ratio: buildingVitality.gym ?? 0,
      icon: <Dumbbell size={16} aria-hidden="true" />,
    },
    {
      id: 'dojo',
      name: 'Dojo',
      summary: `Day ${report.currentDojoDay}/${report.totalDojoLessons} (${report.completedDojoLessons}/${report.totalDojoLessons} done) · Kick-Up ${report.kickUpDone}/${report.kickUpTotal}`,
      ratio: report.dojoLessonRatio,
      icon: <Swords size={16} aria-hidden="true" />,
    },
    {
      id: 'restaurant',
      name: 'ESF Restaurant',
      summary: report.hasAnySocialCheckIn
        ? `${formatCompact(report.totalFollowers)} followers${report.mapsRating > 0 ? ` · ${report.mapsRating.toFixed(1)}★` : ''} · ${state.reelScripts.length} reel ${state.reelScripts.length === 1 ? 'script' : 'scripts'}`
        : `${state.socialChannels.length} pages linked · ${state.reelScripts.length} reel ${state.reelScripts.length === 1 ? 'script' : 'scripts'}`,
      ratio: buildingVitality.restaurant ?? 0,
      barTone: 'warn',
      icon: <Flame size={16} aria-hidden="true" />,
    },
    {
      id: 'datacenter',
      name: 'Data Center',
      summary: `${state.dataCenterItems.length} vault ${state.dataCenterItems.length === 1 ? 'item' : 'items'} · ${state.aiProjects.length} AI ${state.aiProjects.length === 1 ? 'project' : 'projects'}`,
      ratio: buildingVitality.datacenter ?? 0,
      icon: <Server size={16} aria-hidden="true" />,
    },
  ];

  // Quick add handler
  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickText.trim();
    if (!clean) return;
    if (isDailyHabit) {
      updateState((prev) => ({
        ...prev,
        habits: [
          ...prev.habits,
          { id: newId('hab'), name: clean, building: 'townhall', completedDates: [] },
        ],
      }));
    } else {
      updateState((prev) => ({
        ...prev,
        promises: [
          { id: newId('prom'), date: todayKey, text: clean, status: 'pending', category: 'townhall' },
          ...prev.promises,
        ],
      }));
    }
    setQuickText('');
  };

  const toggleItem = (item: TodayListItem) => {
    if (item.kind === 'promise') {
      const nextStatus = item.raw.status === 'kept' ? 'pending' : 'kept';
      if (nextStatus === 'kept') playWarmChime(state.settings.soundEnabled);
      updateState((prev) => ({
        ...prev,
        promises: prev.promises.map((p) => (p.id === item.id ? { ...p, status: nextStatus } : p)),
      }));
    } else {
      const exists = item.raw.completedDates.includes(todayKey);
      if (!exists) playWarmChime(state.settings.soundEnabled);
      updateState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => {
          if (h.id !== item.id) return h;
          return {
            ...h,
            completedDates: exists
              ? h.completedDates.filter((d) => d !== todayKey)
              : [...h.completedDates, todayKey],
          };
        }),
      }));
    }
  };

  const markPromiseMissed = (id: string) => {
    updateState((prev) => ({
      ...prev,
      promises: prev.promises.map((p) =>
        p.id === id ? { ...p, status: p.status === 'missed' ? 'pending' : 'missed' } : p
      ),
    }));
  };

  const deleteItem = (target: MenuTarget) => {
    if (target.kind === 'promise') {
      updateState((prev) => ({
        ...prev,
        promises: prev.promises.filter((p) => p.id !== target.item.id),
      }));
    } else {
      updateState((prev) => ({
        ...prev,
        habits: prev.habits.filter((h) => h.id !== target.item.id),
      }));
    }
  };

  const commitEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTarget) return;
    const clean = editingTarget.text.trim();
    if (!clean) return;
    if (editingTarget.kind === 'promise') {
      updatePromiseText(editingTarget.id, clean);
    } else {
      updateState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => (h.id === editingTarget.id ? { ...h, name: clean } : h)),
      }));
    }
    setEditingTarget(null);
  };

  // Long-press support on rows for mobile convenience
  const startLongPress = (target: MenuTarget) => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      setMenuTarget(target);
      longPressTimerRef.current = null;
    }, 480);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const saveEveningReview = (e: React.FormEvent) => {
    e.preventDefault();
    playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      reflections: {
        ...prev.reflections,
        [todayKey]: {
          date: todayKey,
          wins: reviewWins.trim(),
          slipped: reviewSlipped.trim(),
          tomorrowFocus: reviewTomorrow.trim(),
        },
      },
    }));
    setReviewSavedToast(true);
    window.setTimeout(() => setReviewSavedToast(false), 2200);
  };

  return (
    <div className="caliber-app th-cal-app">
      {/* 1. Header: TOWN HALL · CITY REPORT, today's date, Phoenix Score pill, Settings & Close */}
      <header className="th-header">
        <div className="th-header-left">
          <div className="th-eyebrow">TOWN HALL · CITY REPORT</div>
          <h2 className="th-date-title">{formatTodayHeading(todayKey)}</h2>
        </div>

        <div className="th-header-right" style={{ gap: 6 }}>
          <div className="th-score-pill" title="Phoenix Score">
            <Flame size={13} color="#fbbf24" aria-hidden="true" />
            <span className="mono">{clampedScore}%</span>
          </div>

          {onOpenSettings && (
            <button
              type="button"
              className="cal-circle-btn"
              style={{ width: 44, height: 44 }}
              aria-label="Open City Settings"
              onClick={onOpenSettings}
            >
              <Settings size={17} aria-hidden="true" />
            </button>
          )}

          {onClose && (
            <button
              type="button"
              className="cal-circle-btn"
              style={{ width: 44, height: 44 }}
              aria-label="Close Town Hall"
              onClick={onClose}
            >
              <X size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {/* Main scrolling body */}
      <div className="cal-scroll-body th-scroll">
        {/* 2. Daily Executive Summary Strip */}
        <section className="cal-grid-3" style={{ gap: 8 }} aria-label="Daily Executive Summary">
          <div
            style={{
              background: 'var(--cal-card)',
              border: '1px solid var(--cal-line)',
              borderRadius: 14,
              padding: '11px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: 'var(--cal-muted)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              Phoenix Score
            </span>
            <span
              className="mono"
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: '#fbbf24',
                lineHeight: 1.15,
              }}
            >
              {clampedScore}%
            </span>
          </div>

          <div
            style={{
              background: 'var(--cal-card)',
              border: '1px solid var(--cal-line)',
              borderRadius: 14,
              padding: '11px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: 'var(--cal-muted)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              Kept Today
            </span>
            <span
              className="mono"
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: 'var(--cal-blue)',
                lineHeight: 1.15,
              }}
            >
              {keptTodayCount}/{totalTodayCount}
            </span>
          </div>

          <div
            style={{
              background: 'var(--cal-card)',
              border: '1px solid var(--cal-line)',
              borderRadius: 14,
              padding: '11px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: 'var(--cal-muted)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              Best Streak
            </span>
            <span
              className="mono"
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: '#34d399',
                lineHeight: 1.15,
              }}
            >
              {report.bestStreak}d
            </span>
          </div>
        </section>

        {/* 3. 7-Day Activity Pulse */}
        <section className="cal-card th-section-card" aria-label="7-Day Activity Pulse">
          <div className="th-section-head">
            <span className="th-section-label">7-DAY ACTIVITY PULSE</span>
            <span className="th-section-count mono">{report.total7DayActions} actions</span>
          </div>

          <div className="prog-strip">
            {report.activityDays.map((day) => {
              const ratio = day.total > 0 ? day.total / report.maxDayActivity : 0;
              const heightPct = day.total > 0 ? Math.max(16, Math.round(ratio * 100)) : 6;
              return (
                <div
                  key={day.key}
                  className={`prog-strip-col ${day.isToday ? 'today' : ''}`}
                  title={`${day.key}: ${day.total} actions (${day.promisesKept} promises, ${day.prayers} prayers, ${day.workouts} workouts, ${day.dojo} dojo)`}
                >
                  <span className="prog-strip-count mono">{day.total}</span>
                  <div className="prog-strip-track">
                    <div
                      className={`prog-strip-bar ${day.total > 0 ? 'active' : ''}`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="prog-strip-day">{day.label}</span>
                </div>
              );
            })}
          </div>
          <div className="prog-strip-legend">Promises · Prayers · Workouts · Dojo</div>
        </section>

        {/* 4. All-Districts Report */}
        <section className="cal-card th-section-card" aria-label="All-Districts Report">
          <div className="th-section-head">
            <span className="th-section-label">ALL DISTRICTS</span>
            <span className="th-section-count">Tap to open</span>
          </div>

          <div className="th-list">
            {districts.map((d, idx) => {
              const clampedRatio = Math.min(1, Math.max(0, d.ratio));
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectBuilding?.(d.id)}
                  style={{
                    width: '100%',
                    minHeight: 56,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 11,
                    padding: '10px 2px',
                    background: 'transparent',
                    border: 'none',
                    borderTop: idx === 0 ? 'none' : '1px solid var(--cal-line)',
                    textAlign: 'left',
                    color: 'inherit',
                    cursor: 'pointer',
                    minWidth: 0,
                  }}
                >
                  <span className={`prog-b-icon ${d.id}`} style={{ width: 32, height: 32 }}>
                    {d.icon}
                  </span>

                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          color: 'var(--cal-ink)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {d.name}
                      </span>
                      <span
                        className="mono"
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: 'var(--cal-ink-soft)',
                          flexShrink: 0,
                        }}
                      >
                        {Math.round(clampedRatio * 100)}%
                      </span>
                    </span>

                    <span
                      style={{
                        fontSize: 12,
                        color: 'var(--cal-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {d.summary}
                    </span>

                    <span className="prog-bar-track" style={{ height: 3 }}>
                      <span
                        className={`prog-bar-fill ${d.barTone ?? ''}`}
                        style={{
                          display: 'block',
                          transform: `scaleX(${clampedRatio})`,
                        }}
                      />
                    </span>
                  </span>

                  <ChevronRight
                    size={16}
                    style={{ color: 'var(--cal-muted)', flexShrink: 0 }}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. Today's Promises & Habits (Compact) */}
        <form className="th-quick-form" onSubmit={handleQuickAdd}>
          <input
            type="text"
            className="th-quick-input"
            style={{ minHeight: 44 }}
            aria-label={isDailyHabit ? 'Add recurring daily habit' : 'Add promise for today'}
            placeholder={isDailyHabit ? 'New daily habit (repeats every day)...' : 'Add promise for today...'}
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
          />
          <button
            type="button"
            className={`th-daily-toggle ${isDailyHabit ? 'active' : ''}`}
            style={{ minHeight: 44 }}
            aria-pressed={isDailyHabit}
            onClick={() => setIsDailyHabit((v) => !v)}
            title="Toggle between one-off promise and recurring daily habit"
          >
            Daily
          </button>
          <button
            type="submit"
            className="th-add-btn"
            style={{ width: 44, height: 44 }}
            aria-label="Add"
          >
            <Plus size={17} aria-hidden="true" />
          </button>
        </form>

        <section className="cal-card th-section-card" aria-label="Today's promises and habits">
          <div className="th-section-head">
            <span className="th-section-label">TODAY&apos;S PROMISES &amp; HABITS</span>
            <span className="th-section-count mono">
              {keptTodayCount} of {totalTodayCount}
            </span>
          </div>

          {unifiedItems.length === 0 ? (
            <div className="th-empty">
              Add a promise for today or toggle <strong>Daily</strong> for a recurring habit.
            </div>
          ) : (
            <div className="th-list">
              {unifiedItems.map((item) => {
                const isMissed = item.kind === 'promise' && item.missed;
                const isDimmed = item.done || isMissed;
                const targetObj: MenuTarget =
                  item.kind === 'promise'
                    ? { kind: 'promise', item: item.raw }
                    : { kind: 'habit', item: item.raw };

                return (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className={`th-row ${isDimmed ? 'dimmed' : ''}`}
                    onPointerDown={() => startLongPress(targetObj)}
                    onPointerUp={cancelLongPress}
                    onPointerLeave={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                  >
                    <button
                      type="button"
                      className="th-row-tap"
                      style={{ minHeight: 48 }}
                      onClick={() => toggleItem(item)}
                      aria-label={`Toggle ${item.title}`}
                    >
                      <span
                        className={`th-check ${item.done ? 'checked' : isMissed ? 'missed' : ''}`}
                      >
                        {item.done && <Check size={13} strokeWidth={2.6} aria-hidden="true" />}
                        {isMissed && <X size={13} strokeWidth={2.6} aria-hidden="true" />}
                      </span>

                      <span className="th-row-content">
                        <span className={`th-row-title ${item.done ? 'done' : ''}`}>{item.title}</span>
                        <span className="th-row-meta">
                          {item.kind === 'habit' ? (
                            <span className="th-badge-habit">
                              <Flame size={11} color="#fbbf24" aria-hidden="true" />
                              <span className="mono">{item.streak}d</span>
                            </span>
                          ) : item.carriedOver && item.originLabel ? (
                            <span className="th-badge-carry">{item.originLabel}</span>
                          ) : isMissed ? (
                            <span className="th-badge-missed">missed</span>
                          ) : (
                            <span className="th-badge-promise">today</span>
                          )}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      className="cal-icon-quiet th-more-btn"
                      style={{ width: 44, height: 44 }}
                      aria-label={`Options for ${item.title}`}
                      onClick={() => setMenuTarget(targetObj)}
                    >
                      <MoreHorizontal size={16} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 6. Evening Review (Collapsed by default; auto-opens after 18:00 if unfilled) */}
        <section className="cal-card th-section-card" aria-label="Evening Review">
          <button
            type="button"
            className="th-collapse-btn"
            style={{ minHeight: 44 }}
            aria-expanded={reviewOpen}
            onClick={() => setReviewOpen((v) => !v)}
          >
            <span className="th-collapse-left">
              <BookOpen size={15} color="#5ea0ff" aria-hidden="true" />
              <span>Evening Review</span>
              {reflectionFilledToday && <span className="th-pill-done">Saved</span>}
            </span>
            {reviewOpen ? (
              <ChevronUp size={16} aria-hidden="true" />
            ) : (
              <ChevronDown size={16} aria-hidden="true" />
            )}
          </button>

          {reviewOpen && (
            <form className="th-collapse-body" onSubmit={saveEveningReview}>
              <label className="cal-field">
                <span className="cal-field-label">Win</span>
                <input
                  type="text"
                  className="cal-input th-single-input"
                  style={{ minHeight: 44 }}
                  placeholder="What I followed through on today"
                  value={reviewWins}
                  onChange={(e) => setReviewWins(e.target.value)}
                />
              </label>
              <label className="cal-field">
                <span className="cal-field-label">Slipped</span>
                <input
                  type="text"
                  className="cal-input th-single-input"
                  style={{ minHeight: 44 }}
                  placeholder="Where I slipped or lost focus"
                  value={reviewSlipped}
                  onChange={(e) => setReviewSlipped(e.target.value)}
                />
              </label>
              <label className="cal-field">
                <span className="cal-field-label">Tomorrow’s Focus</span>
                <input
                  type="text"
                  className="cal-input th-single-input"
                  style={{ minHeight: 44 }}
                  placeholder="One non-negotiable for tomorrow"
                  value={reviewTomorrow}
                  onChange={(e) => setReviewTomorrow(e.target.value)}
                />
              </label>
              <button type="submit" className="cal-blue-btn" style={{ minHeight: 44 }}>
                {reviewSavedToast ? 'Saved ✓' : 'Save Review'}
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Trailing / Long-Press Action Sheet */}
      {menuTarget && (
        <div className="cal-modal-backdrop" onClick={() => setMenuTarget(null)}>
          <div className="cal-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" />
            <button
              type="button"
              className="cal-sheet-row-btn"
              style={{ minHeight: 48 }}
              onClick={() => {
                setEditingTarget({
                  kind: menuTarget.kind,
                  id: menuTarget.item.id,
                  text: menuTarget.kind === 'promise' ? menuTarget.item.text : menuTarget.item.name,
                });
                setMenuTarget(null);
              }}
            >
              <Edit3 size={16} aria-hidden="true" />
              <span>Edit text</span>
            </button>
            {menuTarget.kind === 'promise' && (
              <button
                type="button"
                className="cal-sheet-row-btn"
                style={{ minHeight: 48 }}
                onClick={() => {
                  markPromiseMissed(menuTarget.item.id);
                  setMenuTarget(null);
                }}
              >
                <X size={16} aria-hidden="true" />
                <span>{menuTarget.item.status === 'missed' ? 'Restore to pending' : 'Mark missed'}</span>
              </button>
            )}
            <button
              type="button"
              className="cal-sheet-row-btn danger"
              style={{ minHeight: 48 }}
              onClick={() => {
                deleteItem(menuTarget);
                setMenuTarget(null);
              }}
            >
              <Trash2 size={16} aria-hidden="true" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* Inline Edit Sheet */}
      {editingTarget && (
        <div className="cal-modal-backdrop" onClick={() => setEditingTarget(null)}>
          <form
            className="cal-modal-sheet"
            style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={commitEdit}
          >
            <div className="cal-sheet-grabber" />
            <div className="cal-row-between">
              <span className="cal-card-title">
                Edit {editingTarget.kind === 'promise' ? 'Promise' : 'Habit'}
              </span>
              <button
                type="button"
                className="cal-icon-quiet"
                style={{ width: 44, height: 44 }}
                aria-label="Cancel edit"
                onClick={() => setEditingTarget(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <input
              type="text"
              className="cal-input"
              style={{ minHeight: 44 }}
              autoFocus
              value={editingTarget.text}
              onChange={(e) =>
                setEditingTarget((prev) => (prev ? { ...prev, text: e.target.value } : null))
              }
            />
            <button type="submit" className="cal-blue-btn" style={{ minHeight: 44 }}>
              Save Changes
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
