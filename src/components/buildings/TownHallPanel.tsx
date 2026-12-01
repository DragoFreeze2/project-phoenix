import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  Flame,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Wind,
  X,
} from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import type { DailyPromise, Habit, SkillItem } from '../../types/phoenix';
import { newId } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';
import {
  calcHabitStreak,
  formatCarryOverLabel,
  formatMmSsFromMs,
  formatTodayHeading,
  getSkillTodayMinutes,
  readPersistedBreathTimer,
  readPersistedFocusTimer,
  readPersistedSkillTimer,
  writePersistedBreathTimer,
  writePersistedFocusTimer,
  writePersistedSkillTimer,
  type PersistedBreathingState,
  type PersistedFocusTimer,
  type PersistedSkillTimer,
} from '../townhall/townHallTimers';

interface TownHallPanelProps {
  onClose?: () => void;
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

export const TownHallPanel: React.FC<TownHallPanelProps> = ({ onClose }) => {
  const { state, todayKey, updateState, updatePromiseText, phoenixScore } = usePhoenix();

  // Quick-add state
  const [quickText, setQuickText] = useState('');
  const [isDailyHabit, setIsDailyHabit] = useState(false);

  // Action menu & inline edit modal/sheet
  const [menuTarget, setMenuTarget] = useState<MenuTarget | null>(null);
  const [editingTarget, setEditingTarget] = useState<{ kind: 'promise' | 'habit'; id: string; text: string } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  // Collapsible sections
  const [focusOpen, setFocusOpen] = useState(false);
  const todayReflection = state.reflections[todayKey] ?? {
    date: todayKey,
    wins: '',
    slipped: '',
    tomorrowFocus: '',
  };
  const reflectionFilledToday = Boolean(
    todayReflection.wins.trim() || todayReflection.slipped.trim() || todayReflection.tomorrowFocus.trim()
  );
  const [reviewOpen, setReviewOpen] = useState(() => new Date().getHours() >= 18 && !reflectionFilledToday);
  const [reviewWins, setReviewWins] = useState(todayReflection.wins);
  const [reviewSlipped, setReviewSlipped] = useState(todayReflection.slipped);
  const [reviewTomorrow, setReviewTomorrow] = useState(todayReflection.tomorrowFocus);
  const [reviewSavedToast, setReviewSavedToast] = useState(false);

  // Wall-clock anchored timers (persisted in localStorage)
  const [skillTimer, setSkillTimer] = useState<PersistedSkillTimer | null>(readPersistedSkillTimer);
  const [focusTimer, setFocusTimer] = useState<PersistedFocusTimer>(readPersistedFocusTimer);
  const [breathState, setBreathState] = useState<PersistedBreathingState>(readPersistedBreathTimer);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const soundEnabledRef = useRef(state.settings.soundEnabled);
  const focusCompletedFiredRef = useRef<number | null>(null);

  useEffect(() => {
    soundEnabledRef.current = state.settings.soundEnabled;
  }, [state.settings.soundEnabled]);

  const anyTimerRunning = Boolean(skillTimer || focusTimer.startedAt !== null || breathState.startedAt !== null);

  // 1s tick only when a timer is active — updates wall-clock timestamp for smooth derived countdown/elapsed
  useEffect(() => {
    if (!anyTimerRunning) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);

      // Check focus completion without calling synchronous setState on mount
      if (focusTimer.startedAt !== null) {
        const rem = focusTimer.durationMs - (t - focusTimer.startedAt);
        if (rem <= 0 && focusCompletedFiredRef.current !== focusTimer.startedAt) {
          focusCompletedFiredRef.current = focusTimer.startedAt;
          playWarmChime(soundEnabledRef.current);
          const finished: PersistedFocusTimer = {
            startedAt: null,
            durationMs: focusTimer.durationMs,
            pausedRemainingMs: 0,
          };
          setFocusTimer(finished);
          writePersistedFocusTimer(finished);
        }
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [anyTimerRunning, focusTimer.startedAt, focusTimer.durationMs]);

  // Promises visible today: today's promises + unfinished (pending) promises carried over from earlier days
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
    // Incomplete items first (carried-over or active), completed/missed sink to bottom
    return combined.sort((a, b) => {
      const aDone = a.done || (a.kind === 'promise' && a.missed);
      const bDone = b.done || (b.kind === 'promise' && b.missed);
      if (aDone !== bDone) return aDone ? 1 : -1;
      return 0;
    });
  }, [state.habits, visiblePromises, todayKey]);

  const totalTodayCount = unifiedItems.length;
  const keptTodayCount = unifiedItems.filter((i) => i.done).length;
  const ringPct = totalTodayCount > 0 ? keptTodayCount / totalTodayCount : 0;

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

  // Skill logging with daily cap enforcement
  const logSkillMinutesCapped = useCallback(
    (skillId: string, deltaMin: number) => {
      if (deltaMin <= 0) return;
      updateState((prev) => ({
        ...prev,
        skills: prev.skills.map((s) => {
          if (s.id !== skillId) return s;
          const todayLogged = getSkillTodayMinutes(s, todayKey);
          const remainingCap = Math.max(0, s.dailyCapMinutes - todayLogged);
          const applied = Math.min(deltaMin, remainingCap);
          if (applied <= 0) return s;
          playWarmChime(prev.settings.soundEnabled);
          return {
            ...s,
            loggedMinutes: s.loggedMinutes + applied,
            lastPracticed: todayKey,
            dailyMinutesByDate: {
              ...(s.dailyMinutesByDate ?? {}),
              [todayKey]: todayLogged + applied,
            },
          };
        }),
      }));
    },
    [todayKey, updateState]
  );

  const toggleSkillTimer = (sk: SkillItem) => {
    const t = Date.now();
    if (skillTimer && skillTimer.skillId === sk.id) {
      // Stop and log elapsed minutes (minimum 1m if >= 15s, else at least 1m if cap allows)
      const elapsedMs = Math.max(0, t - skillTimer.startedAt);
      const mins = Math.max(1, Math.round(elapsedMs / 60_000));
      logSkillMinutesCapped(sk.id, mins);
      setSkillTimer(null);
      writePersistedSkillTimer(null);
      return;
    }
    // If another skill timer was running, log it first
    if (skillTimer) {
      const elapsedMs = Math.max(0, t - skillTimer.startedAt);
      const mins = Math.round(elapsedMs / 60_000);
      if (mins > 0) logSkillMinutesCapped(skillTimer.skillId, mins);
    }
    const nextTimer: PersistedSkillTimer = { skillId: sk.id, startedAt: t };
    setNowMs(t);
    setSkillTimer(nextTimer);
    writePersistedSkillTimer(nextTimer);
  };

  // Focus timer controls (wall-clock anchored)
  const focusRemainingMs =
    focusTimer.startedAt !== null
      ? Math.max(0, focusTimer.durationMs - (nowMs - focusTimer.startedAt))
      : (focusTimer.pausedRemainingMs ?? focusTimer.durationMs);
  const focusRunning = focusTimer.startedAt !== null && focusRemainingMs > 0;
  const focusPresetMin = Math.round(focusTimer.durationMs / 60_000);

  const selectFocusPreset = (mins: number) => {
    const dur = mins * 60_000;
    const next: PersistedFocusTimer = { startedAt: null, durationMs: dur, pausedRemainingMs: dur };
    focusCompletedFiredRef.current = null;
    setFocusTimer(next);
    writePersistedFocusTimer(next);
  };

  const toggleFocusTimer = () => {
    const t = Date.now();
    setNowMs(t);
    if (focusRunning) {
      const rem = Math.max(0, focusTimer.durationMs - (t - (focusTimer.startedAt ?? t)));
      const next: PersistedFocusTimer = {
        startedAt: null,
        durationMs: focusTimer.durationMs,
        pausedRemainingMs: rem,
      };
      setFocusTimer(next);
      writePersistedFocusTimer(next);
    } else {
      const baseRem =
        focusRemainingMs <= 0 ? focusTimer.durationMs : focusRemainingMs;
      const virtualStart = t - (focusTimer.durationMs - baseRem);
      focusCompletedFiredRef.current = null;
      const next: PersistedFocusTimer = {
        startedAt: virtualStart,
        durationMs: focusTimer.durationMs,
        pausedRemainingMs: null,
      };
      setFocusTimer(next);
      writePersistedFocusTimer(next);
    }
  };

  const resetFocusTimer = () => {
    const next: PersistedFocusTimer = {
      startedAt: null,
      durationMs: focusTimer.durationMs,
      pausedRemainingMs: focusTimer.durationMs,
    };
    focusCompletedFiredRef.current = null;
    setFocusTimer(next);
    writePersistedFocusTimer(next);
  };

  // Breathing pacer (wall-clock anchored)
  const breathCycle =
    breathState.mode === 'sigh'
      ? [
          { label: 'Inhale (Nose)', secs: 3, scale: 1.16 },
          { label: 'Top-Up Sip', secs: 1, scale: 1.28 },
          { label: 'Long Exhale', secs: 6, scale: 0.86 },
        ]
      : [
          { label: 'Inhale', secs: 4, scale: 1.22 },
          { label: 'Hold Full', secs: 4, scale: 1.22 },
          { label: 'Exhale', secs: 4, scale: 0.86 },
          { label: 'Hold Empty', secs: 4, scale: 0.86 },
        ];
  const breathTotalSec = breathCycle.reduce((s, p) => s + p.secs, 0);
  const breathElapsedSec =
    breathState.startedAt !== null ? Math.max(0, Math.floor((nowMs - breathState.startedAt) / 1000)) : 0;
  let modSec = breathElapsedSec % breathTotalSec;
  let activeBreathPhase = breathCycle[0];
  let phaseCountdown = activeBreathPhase.secs;
  for (const ph of breathCycle) {
    if (modSec < ph.secs) {
      activeBreathPhase = ph;
      phaseCountdown = ph.secs - modSec;
      break;
    }
    modSec -= ph.secs;
  }

  const toggleBreath = () => {
    const t = Date.now();
    setNowMs(t);
    const next: PersistedBreathingState =
      breathState.startedAt !== null
        ? { ...breathState, startedAt: null }
        : { ...breathState, startedAt: t };
    setBreathState(next);
    writePersistedBreathTimer(next);
  };

  const setBreathMode = (mode: 'sigh' | 'box') => {
    const next: PersistedBreathingState = { mode, startedAt: null };
    setBreathState(next);
    writePersistedBreathTimer(next);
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

  // Ring geometry
  const ringR = 16;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - ringPct);

  const activeSkillElapsedMs = skillTimer ? Math.max(0, nowMs - skillTimer.startedAt) : 0;
  const activeSkillObj = skillTimer ? state.skills.find((s) => s.id === skillTimer.skillId) ?? null : null;

  return (
    <div className="caliber-app th-cal-app">
      {/* 1. Header: Today's date + Kept/Total ring + Phoenix Score */}
      <header className="th-header">
        <div className="th-header-left">
          <div className="th-eyebrow">TOWN HALL · TODAY</div>
          <h2 className="th-date-title">{formatTodayHeading(todayKey)}</h2>
        </div>

        <div className="th-header-right">
          <div className="th-ring-pill" title="Kept / Total for today">
            <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
              <circle
                cx="20"
                cy="20"
                r={ringR}
                fill="none"
                stroke="rgba(255,255,255,0.09)"
                strokeWidth="3.5"
              />
              <circle
                cx="20"
                cy="20"
                r={ringR}
                fill="none"
                stroke="#5ea0ff"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={ringC}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 20 20)"
              />
            </svg>
            <div className="th-ring-meta">
              <span className="th-ring-frac mono">
                {keptTodayCount}/{totalTodayCount}
              </span>
              <span className="th-ring-sub">Kept</span>
            </div>
          </div>

          <div className="th-score-pill" title="Phoenix Score">
            <Flame size={13} color="#fbbf24" aria-hidden="true" />
            <span className="mono">{phoenixScore}%</span>
          </div>

          {onClose && (
            <button
              type="button"
              className="cal-circle-btn th-close-btn"
              aria-label="Close Town Hall"
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {/* Main single scrolling screen */}
      <div className="cal-scroll-body th-scroll">
        {/* 2. Quick-Add Input + Daily Toggle */}
        <form className="th-quick-form" onSubmit={handleQuickAdd}>
          <input
            type="text"
            className="th-quick-input"
            aria-label={isDailyHabit ? 'Add recurring daily habit' : 'Add promise for today'}
            placeholder={isDailyHabit ? 'New daily habit (repeats every day)...' : 'Add promise for today...'}
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
          />
          <button
            type="button"
            className={`th-daily-toggle ${isDailyHabit ? 'active' : ''}`}
            aria-pressed={isDailyHabit}
            onClick={() => setIsDailyHabit((v) => !v)}
            title="Toggle between one-off promise and recurring daily habit"
          >
            Daily
          </button>
          <button type="submit" className="th-add-btn" aria-label="Add">
            <Plus size={16} aria-hidden="true" />
          </button>
        </form>

        {/* 3. Unified Today List (Promises + Habits) */}
        <section className="cal-card th-section-card" aria-label="Today's promises and habits">
          <div className="th-section-head">
            <span className="th-section-label">TODAY</span>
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

        {/* 4. Skills Section (Compact, all 10 skills) */}
        <section className="cal-card th-section-card" aria-label="10 Skills">
          <div className="th-section-head">
            <span className="th-section-label">SKILLS</span>
            <span className="th-section-count mono">
              {(state.skills.reduce((a, s) => a + s.loggedMinutes, 0) / 60).toFixed(1)}h total
            </span>
          </div>

          {activeSkillObj && (
            <div className="th-active-skill-bar">
              <div className="th-active-skill-info">
                <span className="th-live-dot" aria-hidden="true" />
                <span className="th-active-skill-name">{activeSkillObj.name}</span>
                <span className="th-active-skill-time mono">
                  {formatMmSsFromMs(activeSkillElapsedMs)}
                </span>
              </div>
              <button
                type="button"
                className="th-stop-btn"
                onClick={() => toggleSkillTimer(activeSkillObj)}
              >
                <Square size={11} fill="currentColor" aria-hidden="true" />
                <span>Stop & Log</span>
              </button>
            </div>
          )}

          <div className="th-list">
            {state.skills.map((sk) => {
              const todayMin = getSkillTodayMinutes(sk, todayKey);
              const totalHours = sk.loggedMinutes / 60;
              const isTiming = skillTimer?.skillId === sk.id;
              const capReached = todayMin >= sk.dailyCapMinutes;

              return (
                <div key={sk.id} className={`th-skill-row ${isTiming ? 'timing' : ''}`}>
                  <button
                    type="button"
                    className="th-skill-tap"
                    onClick={() => toggleSkillTimer(sk)}
                    aria-label={isTiming ? `Stop timer for ${sk.name}` : `Start timer for ${sk.name}`}
                  >
                    <span className={`th-skill-play ${isTiming ? 'active' : ''}`}>
                      {isTiming ? (
                        <Square size={11} fill="currentColor" aria-hidden="true" />
                      ) : (
                        <Play size={11} fill="currentColor" aria-hidden="true" />
                      )}
                    </span>
                    <span className="th-skill-main">
                      <span className="th-skill-name">{sk.name}</span>
                      <span className="th-skill-sub mono">
                        {isTiming
                          ? `Live ${formatMmSsFromMs(activeSkillElapsedMs)}`
                          : `${todayMin}m today · ${totalHours.toFixed(1)}/${sk.targetHours}h`}
                        {capReached ? ' · Cap reached' : ''}
                      </span>
                    </span>
                  </button>

                  <div className="th-skill-actions">
                    <button
                      type="button"
                      className="th-min-btn"
                      disabled={capReached}
                      onClick={() => logSkillMinutesCapped(sk.id, 15)}
                      title={capReached ? `Daily cap ${sk.dailyCapMinutes}m reached` : 'Log +15 minutes'}
                    >
                      +15
                    </button>
                    <button
                      type="button"
                      className="th-min-btn"
                      disabled={capReached}
                      onClick={() => logSkillMinutesCapped(sk.id, 30)}
                      title={capReached ? `Daily cap ${sk.dailyCapMinutes}m reached` : 'Log +30 minutes'}
                    >
                      +30
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 5. Focus (Collapsed by default) */}
        <section className="cal-card th-section-card" aria-label="Focus tools">
          <button
            type="button"
            className="th-collapse-btn"
            aria-expanded={focusOpen}
            onClick={() => setFocusOpen((v) => !v)}
          >
            <span className="th-collapse-left">
              <Wind size={15} color="#5ea0ff" aria-hidden="true" />
              <span>Focus</span>
              {focusRunning && (
                <span className="th-pill-running mono">{formatMmSsFromMs(focusRemainingMs)}</span>
              )}
            </span>
            {focusOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </button>

          {focusOpen && (
            <div className="th-collapse-body">
              {/* Breathing Pacer */}
              <div className="th-focus-block">
                <div className="cal-row-between">
                  <span className="th-sub-label">Breathing Pacer</span>
                  <div className="th-seg">
                    <button
                      type="button"
                      className={`th-seg-btn ${breathState.mode === 'sigh' ? 'active' : ''}`}
                      onClick={() => setBreathMode('sigh')}
                    >
                      Phys. Sigh
                    </button>
                    <button
                      type="button"
                      className={`th-seg-btn ${breathState.mode === 'box' ? 'active' : ''}`}
                      onClick={() => setBreathMode('box')}
                    >
                      Box 4-4-4-4
                    </button>
                  </div>
                </div>

                <div className="th-breath-row">
                  <div
                    className="th-breath-orb mono"
                    style={{
                      transform: `scale(${breathState.startedAt !== null ? activeBreathPhase.scale : 1})`,
                    }}
                  >
                    {breathState.startedAt !== null ? `${phaseCountdown}s` : 'Ready'}
                  </div>
                  <div className="th-breath-info">
                    <div className="th-breath-cue">
                      {breathState.startedAt !== null
                        ? activeBreathPhase.label
                        : breathState.mode === 'sigh'
                          ? 'Double nose inhale, long exhale'
                          : '4s inhale · 4s hold · 4s exhale · 4s hold'}
                    </div>
                    <button type="button" className="th-pill-btn" onClick={toggleBreath}>
                      {breathState.startedAt !== null ? (
                        <Pause size={13} aria-hidden="true" />
                      ) : (
                        <Play size={13} aria-hidden="true" />
                      )}
                      <span>{breathState.startedAt !== null ? 'Pause' : 'Start'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="th-divider" />

              {/* 25/45/90 Focus Timer */}
              <div className="th-focus-block">
                <div className="cal-row-between">
                  <span className="th-sub-label">Deep Work Timer</span>
                  <span className="th-focus-clock mono">{formatMmSsFromMs(focusRemainingMs)}</span>
                </div>

                <div className="cal-grid-3">
                  {[25, 45, 90].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`th-preset-btn mono ${focusPresetMin === m ? 'active' : ''}`}
                      onClick={() => selectFocusPreset(m)}
                    >
                      {m}m
                    </button>
                  ))}
                </div>

                <div className="th-focus-actions">
                  <button type="button" className="cal-blue-btn th-focus-start" onClick={toggleFocusTimer}>
                    {focusRunning ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
                    <span>{focusRunning ? 'Pause' : focusRemainingMs === 0 ? 'Restart' : 'Start Focus'}</span>
                  </button>
                  <button
                    type="button"
                    className="cal-circle-btn"
                    aria-label="Reset focus timer"
                    onClick={resetFocusTimer}
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 6. Evening Review (Collapsed; auto-expanded after 18:00 local if unfilled) */}
        <section className="cal-card th-section-card" aria-label="Evening Review">
          <button
            type="button"
            className="th-collapse-btn"
            aria-expanded={reviewOpen}
            onClick={() => setReviewOpen((v) => !v)}
          >
            <span className="th-collapse-left">
              <BookOpen size={15} color="#5ea0ff" aria-hidden="true" />
              <span>Evening Review</span>
              {reflectionFilledToday && <span className="th-pill-done">Saved</span>}
            </span>
            {reviewOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </button>

          {reviewOpen && (
            <form className="th-collapse-body" onSubmit={saveEveningReview}>
              <label className="cal-field">
                <span className="cal-field-label">Win</span>
                <input
                  type="text"
                  className="cal-input th-single-input"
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
                  placeholder="One non-negotiable for tomorrow"
                  value={reviewTomorrow}
                  onChange={(e) => setReviewTomorrow(e.target.value)}
                />
              </label>
              <button type="submit" className="cal-blue-btn">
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
                aria-label="Cancel edit"
                onClick={() => setEditingTarget(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <input
              type="text"
              className="cal-input"
              autoFocus
              value={editingTarget.text}
              onChange={(e) =>
                setEditingTarget((prev) => (prev ? { ...prev, text: e.target.value } : null))
              }
            />
            <button type="submit" className="cal-blue-btn">
              Save Changes
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
