import React, { useMemo, useRef, useState } from 'react';
import { Button as GlassButton } from 'glisse';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clapperboard,
  Dumbbell,
  Edit3,
  Flame,
  GraduationCap,
  Landmark,
  MoreHorizontal,
  Plus,
  Settings,
  Swords,
  Trash2,
  Vault,
  X,
} from 'lucide-react';
import { DOJO_CURRICULUM } from '../../data/dojoCurriculum';
import { triggerHaptic } from '../../services/haptics';
import { usePhoenix } from '../../store/phoenixContext';
import type { DailyPromise, Habit } from '../../types/phoenix';
import { newId } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';
import { computeVaultTotals, formatMoney } from '../../utils/vaultHelpers';
import {
  calcHabitStreak,
  formatCarryOverLabel,
  formatTodayHeading,
} from '../townhall/townHallTimers';

type DistrictBuildingId = 'masjid' | 'gym' | 'dojo' | 'restaurant' | 'university' | 'cinema' | 'vault';

interface TownHallPanelProps {
  onClose?: () => void;
  onSelectBuilding?: (id: DistrictBuildingId) => void;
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

  // City-wide report metrics (Executive hero, 7-day pulse, 4 districts)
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

    // UKH University
    const uniPending = state.university.deadlines.filter((d) => !d.completed).length;
    const uniClasses = state.university.timetable.length;

    // The Vault
    const vaultTotals = computeVaultTotals(state.vault);
    const vaultOpenIous = vaultTotals.owedToMe.count + vaultTotals.iOwe.count;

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
      uniPending,
      uniClasses,
      vaultTotals,
      vaultOpenIous,
    };
  }, [state, todayKey]);

  const districts: Array<{
    id: DistrictBuildingId;
    name: string;
    summary: string;
    ratio: number;
    accentColor: string;
    badgeBg: string;
    badgeBorder: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'masjid',
      name: 'Masjid',
      summary: `Prayers ${report.todayPrayersCount}/5 · Quran p.${state.quranProgress.lastPage}/604`,
      ratio: buildingVitality.masjid ?? 0,
      accentColor: '#34d399',
      badgeBg: 'rgba(52, 211, 153, 0.14)',
      badgeBorder: 'rgba(52, 211, 153, 0.28)',
      icon: <Landmark size={18} aria-hidden="true" />,
    },
    {
      id: 'gym',
      name: 'Gym',
      summary: `${report.workoutsThisWeek} ${report.workoutsThisWeek === 1 ? 'workout' : 'workouts'} this wk · ${Math.round(report.todayCalories)} kcal · ${report.todayWater.toFixed(1)}L`,
      ratio: buildingVitality.gym ?? 0,
      accentColor: '#5ea0ff',
      badgeBg: 'rgba(94, 160, 255, 0.14)',
      badgeBorder: 'rgba(94, 160, 255, 0.28)',
      icon: <Dumbbell size={18} aria-hidden="true" />,
    },
    {
      id: 'dojo',
      name: 'Dojo',
      summary: `Day ${report.currentDojoDay}/${report.totalDojoLessons} (${report.completedDojoLessons} done) · Kick-Up ${report.kickUpDone}/${report.kickUpTotal}`,
      ratio: report.dojoLessonRatio,
      accentColor: '#f45b69',
      badgeBg: 'rgba(244, 67, 72, 0.14)',
      badgeBorder: 'rgba(244, 67, 72, 0.28)',
      icon: <Swords size={18} aria-hidden="true" />,
    },
    {
      id: 'restaurant',
      name: 'ESF Restaurant',
      summary: report.hasAnySocialCheckIn
        ? `${formatCompact(report.totalFollowers)} followers${report.mapsRating > 0 ? ` · ${report.mapsRating.toFixed(1)}★` : ''} · ${state.reelScripts.length} ${state.reelScripts.length === 1 ? 'reel' : 'reels'}`
        : `${state.socialChannels.length} pages linked · ${state.reelScripts.length} reel ${state.reelScripts.length === 1 ? 'script' : 'scripts'}`,
      ratio: buildingVitality.restaurant ?? 0,
      accentColor: '#fb923c',
      badgeBg: 'rgba(249, 115, 22, 0.14)',
      badgeBorder: 'rgba(249, 115, 22, 0.28)',
      icon: <Flame size={18} aria-hidden="true" />,
    },
    {
      id: 'university',
      name: 'UKH Uni',
      summary: `${state.university.currentYear} S${state.university.currentSemester} · ${report.uniClasses} ${report.uniClasses === 1 ? 'class' : 'classes'} · ${report.uniPending > 0 ? `${report.uniPending} due` : 'All caught up'}`,
      ratio: buildingVitality.university ?? 0,
      accentColor: '#d4a84b',
      badgeBg: 'rgba(212, 168, 75, 0.14)',
      badgeBorder: 'rgba(212, 168, 75, 0.28)',
      icon: <GraduationCap size={18} aria-hidden="true" />,
    },
    {
      id: 'cinema',
      name: 'The Cinema',
      summary: 'Media & Reel Vault · IG, YouTube & TikTok',
      ratio: buildingVitality.cinema ?? 0,
      accentColor: '#e11d48',
      badgeBg: 'rgba(225, 29, 72, 0.14)',
      badgeBorder: 'rgba(225, 29, 72, 0.28)',
      icon: <Clapperboard size={18} aria-hidden="true" />,
    },
    {
      id: 'vault',
      name: 'The Vault',
      summary: `${formatMoney(report.vaultTotals.iqd.net, 'IQD')} · ${formatMoney(report.vaultTotals.usd.net, 'USD')}${report.vaultOpenIous > 0 ? ` · ${report.vaultOpenIous} open ${report.vaultOpenIous === 1 ? 'IOU' : 'IOUs'}` : ''}`,
      ratio: buildingVitality.vault ?? 0,
      accentColor: '#059669',
      badgeBg: 'rgba(5, 150, 105, 0.14)',
      badgeBorder: 'rgba(5, 150, 105, 0.28)',
      icon: <Vault size={18} aria-hidden="true" />,
    },
  ];

  // Quick add handler
  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickText.trim();
    if (!clean) return;
    triggerHaptic('medium');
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
      if (nextStatus === 'kept') {
        triggerHaptic('success');
        playWarmChime(state.settings.soundEnabled);
      } else {
        triggerHaptic('light');
      }
      updateState((prev) => ({
        ...prev,
        promises: prev.promises.map((p) => (p.id === item.id ? { ...p, status: nextStatus } : p)),
      }));
    } else {
      const exists = item.raw.completedDates.includes(todayKey);
      if (!exists) {
        triggerHaptic('success');
        playWarmChime(state.settings.soundEnabled);
      } else {
        triggerHaptic('light');
      }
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
    triggerHaptic('light');
    updateState((prev) => ({
      ...prev,
      promises: prev.promises.map((p) =>
        p.id === id ? { ...p, status: p.status === 'missed' ? 'pending' : 'missed' } : p
      ),
    }));
  };

  const deleteItem = (target: MenuTarget) => {
    triggerHaptic('light');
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
    triggerHaptic('light');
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
      triggerHaptic('medium');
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
    triggerHaptic('success');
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

  const ringRadius = 35;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - clampedScore / 100);
  const keptRatio = totalTodayCount > 0 ? Math.min(1, keptTodayCount / totalTodayCount) : 0;

  return (
    <div
      className="caliber-app th-cal-app townhall-oled"
      style={{ background: '#000000', overflowX: 'hidden', maxWidth: '100%' }}
    >
      {/* Main scrolling body on Pitch-Black OLED Canvas */}
      <div
        className="cal-scroll-body"
        style={{
          background: '#000000',
          padding: '0 0 calc(28px + env(safe-area-inset-bottom, 0px))',
          gap: 14,
          overflowX: 'hidden',
        }}
      >
        {/* 1. Minimal Pitch-Black Top Header + Executive Score Hero Card */}
        <section
          aria-label="Town Hall City HQ summary"
          style={{
            background: '#000000',
            padding: '10px 14px 4px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          {/* Clean Header: TOWN HALL · CITY HQ, today's date, 44x44 Settings & Close */}
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              minWidth: 0,
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 10.5,
                  fontWeight: 700,
                  letterSpacing: '0.09em',
                  color: '#fbbf24',
                  textTransform: 'uppercase',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: '#f59e0b',
                    flexShrink: 0,
                  }}
                />
                <span>TOWN HALL · CITY HQ</span>
              </div>
              <h2
                style={{
                  margin: '3px 0 0',
                  fontSize: 20,
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: '#f5f5f7',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {formatTodayHeading(todayKey)}
              </h2>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexShrink: 0,
              }}
            >
              {onOpenSettings && (
                <GlassButton
                  variant="glass"
                  size="lg"
                  tint="#f4f1ea"
                  icon={<Settings size={17} aria-hidden="true" />}
                  style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
                  aria-label="Open City Settings"
                  onClick={() => {
                    triggerHaptic('light');
                    onOpenSettings();
                  }}
                />
              )}

              {onClose && (
                <GlassButton
                  variant="glass"
                  size="lg"
                  tint="#f4f1ea"
                  icon={<X size={17} aria-hidden="true" />}
                  style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
                  aria-label="Close Town Hall"
                  onClick={() => {
                    triggerHaptic('light');
                    onClose();
                  }}
                />
              )}
            </div>
          </header>

          {/* Elevated OLED Executive Score Hero Card */}
          <div
            style={{
              background: '#0c0c0e',
              border: '1px solid rgba(245, 158, 11, 0.22)',
              borderRadius: 16,
              padding: 16,
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              minWidth: 0,
            }}
          >
            {/* Circular SVG Phoenix Score Ring */}
            <div
              style={{
                position: 'relative',
                width: 86,
                height: 86,
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg width="86" height="86" viewBox="0 0 86 86" aria-hidden="true">
                <defs>
                  <linearGradient id="th-phoenix-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#fbbf24" />
                    <stop offset="100%" stopColor="#f59e0b" />
                  </linearGradient>
                </defs>
                <circle
                  cx="43"
                  cy="43"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.08)"
                  strokeWidth="6.5"
                />
                <circle
                  cx="43"
                  cy="43"
                  r={ringRadius}
                  fill="none"
                  stroke="url(#th-phoenix-ring-grad)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringDashOffset}
                  transform="rotate(-90 43 43)"
                  style={{ transition: 'stroke-dashoffset 0.4s cubic-bezier(0.22, 1, 0.36, 1)' }}
                />
              </svg>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 1,
                }}
              >
                <span
                  className="mono"
                  style={{
                    fontSize: 18,
                    fontWeight: 800,
                    color: '#fbbf24',
                    lineHeight: 1.1,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {clampedScore}%
                </span>
                <span
                  style={{
                    fontSize: 8.5,
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    color: '#636366',
                  }}
                >
                  PHOENIX
                </span>
              </div>
            </div>

            {/* Kept Today & Best Streak Stats */}
            <div
              style={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  paddingBottom: 10,
                  borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 500, color: '#8e8e93' }}>
                    Kept Today
                  </span>
                  <span
                    className="mono"
                    style={{
                      fontSize: 15,
                      fontWeight: 700,
                      color: '#f5f5f7',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {keptTodayCount}/{totalTodayCount}
                  </span>
                </div>
                <div
                  style={{
                    width: '100%',
                    height: 3.5,
                    borderRadius: 999,
                    background: 'rgba(255, 255, 255, 0.08)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: 999,
                      background: '#f59e0b',
                      transformOrigin: 'left center',
                      transform: `scaleX(${keptRatio})`,
                      transition: 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  />
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 500, color: '#8e8e93' }}>
                  Best Streak
                </span>
                <span
                  className="mono"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 15,
                    fontWeight: 700,
                    color: '#fbbf24',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <Flame size={13} color="#f59e0b" aria-hidden="true" />
                  <span>{report.bestStreak}d</span>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Scrollable Content Stack */}
        <div
          style={{
            padding: '0 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            minWidth: 0,
          }}
        >
          {/* 2. Elevated 7-Day Activity Pulse */}
          <section
            aria-label="7-Day Activity Pulse"
            style={{
              background: '#0c0c0e',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 16,
              padding: '14px 14px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              minWidth: 0,
            }}
          >
            <div className="th-section-head">
              <span className="th-section-label" style={{ color: '#636366' }}>
                7-DAY ACTIVITY PULSE
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: '#fbbf24',
                  background: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.24)',
                  borderRadius: 999,
                  padding: '2px 8px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {report.total7DayActions} actions
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                gap: 6,
                alignItems: 'end',
              }}
            >
              {report.activityDays.map((day) => {
                const ratio = day.total > 0 ? day.total / report.maxDayActivity : 0;
                const heightPct = day.total > 0 ? Math.max(18, Math.round(ratio * 100)) : 8;
                const isActive = day.total > 0;
                return (
                  <div
                    key={day.key}
                    title={`${day.key}: ${day.total} actions (${day.promisesKept} promises, ${day.prayers} prayers, ${day.workouts} workouts, ${day.dojo} dojo)`}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 6,
                      minWidth: 0,
                    }}
                  >
                    <span
                      className="mono"
                      style={{
                        fontSize: 10.5,
                        lineHeight: 1,
                        fontWeight: day.isToday ? 700 : 500,
                        fontVariantNumeric: 'tabular-nums',
                        color: day.isToday
                          ? '#fbbf24'
                          : isActive
                            ? '#f5f5f7'
                            : '#636366',
                      }}
                    >
                      {day.total}
                    </span>

                    <div
                      style={{
                        width: 14,
                        height: 62,
                        borderRadius: 999,
                        padding: 2,
                        background: day.isToday
                          ? 'rgba(245, 158, 11, 0.10)'
                          : '#111114',
                        border: day.isToday
                          ? '1px solid rgba(245, 158, 11, 0.28)'
                          : '1px solid rgba(255, 255, 255, 0.06)',
                        display: 'flex',
                        alignItems: 'flex-end',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          height: `${heightPct}%`,
                          borderRadius: 999,
                          background: day.isToday
                            ? isActive
                              ? '#f59e0b'
                              : 'rgba(245, 158, 11, 0.4)'
                            : isActive
                              ? 'rgba(245, 158, 11, 0.45)'
                              : 'rgba(255, 255, 255, 0.1)',
                          transition: 'height 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      />
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 3,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: day.isToday ? 700 : 600,
                          color: day.isToday ? '#fbbf24' : '#8e8e93',
                          lineHeight: 1,
                        }}
                      >
                        {day.label}
                      </span>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 4,
                          height: 4,
                          borderRadius: '50%',
                          background: day.isToday ? '#fbbf24' : 'transparent',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div
              style={{
                fontSize: 11,
                color: '#636366',
                textAlign: 'center',
                letterSpacing: '0.02em',
              }}
            >
              Promises · Prayers · Workouts · Dojo
            </div>
          </section>

          {/* 3. Elevated 6 Districts Cards */}
          <section
            aria-label="City Districts"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              minWidth: 0,
            }}
          >
            <div className="th-section-head" style={{ paddingInline: 2 }}>
              <span className="th-section-label" style={{ color: '#636366' }}>
                CITY DISTRICTS
              </span>
              <span className="th-section-count" style={{ color: '#636366' }}>
                Tap to open
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {districts.map((d) => {
                const clampedRatio = Math.min(1, Math.max(0, d.ratio));
                return (
                  <button
                    key={d.id}
                    type="button"
                    className="th-district-btn"
                    onClick={() => {
                      triggerHaptic('light');
                      onSelectBuilding?.(d.id);
                    }}
                    style={{
                      width: '100%',
                      minHeight: 72,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: 14,
                      background: '#0c0c0e',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      borderRadius: 14,
                      textAlign: 'left',
                      color: 'inherit',
                      cursor: 'pointer',
                      minWidth: 0,
                      transition: 'background-color 0.15s ease, border-color 0.15s ease',
                    }}
                  >
                    <span
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        background: d.badgeBg,
                        border: `1px solid ${d.badgeBorder}`,
                        color: d.accentColor,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {d.icon}
                    </span>

                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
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
                            fontSize: 14.5,
                            fontWeight: 600,
                            color: '#f5f5f7',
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
                            fontSize: 12,
                            fontWeight: 700,
                            color: d.accentColor,
                            flexShrink: 0,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {Math.round(clampedRatio * 100)}%
                        </span>
                      </span>

                      <span
                        style={{
                          fontSize: 12,
                          color: '#8e8e93',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {d.summary}
                      </span>

                      <span
                        style={{
                          width: '100%',
                          height: 3,
                          borderRadius: 999,
                          background: 'rgba(255, 255, 255, 0.08)',
                          overflow: 'hidden',
                          display: 'block',
                        }}
                      >
                        <span
                          style={{
                            display: 'block',
                            width: '100%',
                            height: '100%',
                            borderRadius: 999,
                            background: d.accentColor,
                            transformOrigin: 'left center',
                            transform: `scaleX(${clampedRatio})`,
                            transition: 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                        />
                      </span>
                    </span>

                    <ChevronRight
                      size={16}
                      style={{ color: '#636366', flexShrink: 0 }}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. Today's Promises & Habits (Quick-Add + List) */}
          <form
            className="th-quick-form"
            onSubmit={handleQuickAdd}
            style={{
              background: '#0c0c0e',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: 14,
            }}
          >
            <input
              type="text"
              className="th-quick-input"
              style={{ minHeight: 44, color: '#f5f5f7' }}
              aria-label={isDailyHabit ? 'Add recurring daily habit' : 'Add promise for today'}
              placeholder={
                isDailyHabit ? 'New daily habit (repeats daily)...' : 'Add promise for today...'
              }
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
            />
            <button
              type="button"
              className={`th-daily-toggle ${isDailyHabit ? 'active' : ''}`}
              style={{
                minHeight: 44,
                ...(isDailyHabit
                  ? {
                      background: 'rgba(245, 158, 11, 0.14)',
                      borderColor: 'rgba(245, 158, 11, 0.4)',
                      color: '#fbbf24',
                    }
                  : {
                      background: '#111114',
                      borderColor: 'rgba(255, 255, 255, 0.08)',
                      color: '#8e8e93',
                    }),
              }}
              aria-pressed={isDailyHabit}
              onClick={() => {
                triggerHaptic('light');
                setIsDailyHabit((v) => !v);
              }}
              title="Toggle between one-off promise and recurring daily habit"
            >
              Daily
            </button>
            <button
              type="submit"
              className="th-add-btn"
              style={{
                width: 44,
                height: 44,
                background: '#f59e0b',
                color: '#000000',
              }}
              aria-label="Add"
            >
              <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </form>

          <section
            className="cal-card th-section-card"
            aria-label="Today's promises and habits"
            style={{
              background: '#0c0c0e',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 16,
              padding: 14,
            }}
          >
            <div className="th-section-head">
              <span className="th-section-label" style={{ color: '#636366' }}>
                TODAY&apos;S PROMISES &amp; HABITS
              </span>
              <span
                className="th-section-count mono"
                style={{ color: '#8e8e93', fontVariantNumeric: 'tabular-nums' }}
              >
                {keptTodayCount} of {totalTodayCount}
              </span>
            </div>

            {unifiedItems.length === 0 ? (
              <div className="th-empty" style={{ color: '#8e8e93' }}>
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
                          <span className={`th-row-title ${item.done ? 'done' : ''}`}>
                            {item.title}
                          </span>
                          <span className="th-row-meta">
                            {item.kind === 'habit' ? (
                              <span className="th-badge-habit">
                                <Flame size={11} color="#fbbf24" aria-hidden="true" />
                                <span className="mono">{item.streak}d</span>
                              </span>
                            ) : item.carriedOver && item.originLabel ? (
                              <span className="th-badge-carry" style={{ color: '#fbbf24' }}>
                                {item.originLabel}
                              </span>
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
                        style={{ width: 44, height: 44, color: '#636366' }}
                        aria-label={`Options for ${item.title}`}
                        onClick={() => {
                          triggerHaptic('light');
                          setMenuTarget(targetObj);
                        }}
                      >
                        <MoreHorizontal size={16} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 5. Evening Review (Collapsed by default; auto-opens after 18:00 if unfilled) */}
          <section
            className="cal-card th-section-card"
            aria-label="Evening Review"
            style={{
              background: '#0c0c0e',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 16,
              padding: 14,
            }}
          >
            <button
              type="button"
              className="th-collapse-btn"
              style={{ minHeight: 44 }}
              aria-expanded={reviewOpen}
              onClick={() => {
                triggerHaptic('light');
                setReviewOpen((v) => !v);
              }}
            >
              <span className="th-collapse-left">
                <BookOpen size={16} color="#fbbf24" aria-hidden="true" />
                <span style={{ color: '#f5f5f7' }}>Evening Review</span>
                {reflectionFilledToday && <span className="th-pill-done">Saved</span>}
              </span>
              {reviewOpen ? (
                <ChevronUp size={16} color="#8e8e93" aria-hidden="true" />
              ) : (
                <ChevronDown size={16} color="#8e8e93" aria-hidden="true" />
              )}
            </button>

            {reviewOpen && (
              <form className="th-collapse-body" onSubmit={saveEveningReview}>
                <label className="cal-field">
                  <span className="cal-field-label" style={{ color: '#8e8e93' }}>
                    Win
                  </span>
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
                  <span className="cal-field-label" style={{ color: '#8e8e93' }}>
                    Slipped
                  </span>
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
                  <span className="cal-field-label" style={{ color: '#8e8e93' }}>
                    Tomorrow’s Focus
                  </span>
                  <input
                    type="text"
                    className="cal-input th-single-input"
                    style={{ minHeight: 44 }}
                    placeholder="One non-negotiable for tomorrow"
                    value={reviewTomorrow}
                    onChange={(e) => setReviewTomorrow(e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="cal-blue-btn"
                  style={{
                    minHeight: 44,
                    background: '#f59e0b',
                    color: '#000000',
                    fontWeight: 700,
                  }}
                >
                  {reviewSavedToast ? 'Saved ✓' : 'Save Review'}
                </button>
              </form>
            )}
          </section>
        </div>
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
                triggerHaptic('light');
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
              <span className="cal-card-title" style={{ color: '#f5f5f7' }}>
                Edit {editingTarget.kind === 'promise' ? 'Promise' : 'Habit'}
              </span>
              <button
                type="button"
                className="cal-icon-quiet"
                style={{ width: 44, height: 44 }}
                aria-label="Cancel edit"
                onClick={() => {
                  triggerHaptic('light');
                  setEditingTarget(null);
                }}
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
            <button
              type="submit"
              className="cal-blue-btn"
              style={{
                minHeight: 44,
                background: '#f59e0b',
                color: '#000000',
                fontWeight: 700,
              }}
            >
              Save Changes
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
