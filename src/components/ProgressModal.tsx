import React, { useEffect, useMemo, useRef } from 'react';
import {
  Building2,
  ChevronRight,
  Dumbbell,
  Flame,
  Landmark,
  Server,
  Settings,
  Swords,
  X,
} from 'lucide-react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { usePhoenix } from '../store/phoenixContext';
import type { BuildingId } from '../types/phoenix';
import { calcHabitStreak, formatTodayHeading } from './townhall/townHallTimers';

interface ProgressModalProps {
  open: boolean;
  onClose: () => void;
  onSelectBuilding: (id: BuildingId) => void;
  onOpenSettings: () => void;
}

const TOTAL_DOJO_LESSONS = 25;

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

export const ProgressModal: React.FC<ProgressModalProps> = ({
  open,
  onClose,
  onSelectBuilding,
  onOpenSettings,
}) => {
  const { state, todayKey, phoenixScore, buildingVitality } = usePhoenix();
  const dialogRef = useRef<HTMLDivElement>(null);

  useModalFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const metrics = useMemo(() => {
    // Town Hall
    const todayPromises = state.promises.filter(
      (p) => p.date === todayKey || p.status === 'pending'
    );
    const keptToday = todayPromises.filter((p) => p.status === 'kept').length;

    let bestHabitStreak = 0;
    for (const h of state.habits) {
      const s = calcHabitStreak(h.completedDates, todayKey);
      if (s > bestHabitStreak) bestHabitStreak = s;
    }

    const totalSkillMinutes = state.skills.reduce((sum, s) => sum + s.loggedMinutes, 0);
    const totalSkillHours = totalSkillMinutes / 60;
    const sortedSkills = [...state.skills].sort((a, b) => b.loggedMinutes - a.loggedMinutes);
    const topSkill = sortedSkills[0] && sortedSkills[0].loggedMinutes > 0 ? sortedSkills[0] : null;

    // 7-Day Activity Strip
    const last7Keys: string[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      last7Keys.push(shiftDateKey(todayKey, -i));
    }
    const last7Set = new Set(last7Keys);

    const activityDays = last7Keys.map((key) => {
      const promisesKept = state.promises.filter(
        (p) => p.date === key && p.status === 'kept'
      ).length;
      const workouts = state.workouts.filter((w) => w.date === key).length;
      const dojo = state.dojoSessions.filter((s) => s.date === key).length;
      const prayers = (state.prayersCompleted[key] ?? []).length;
      const total = promisesKept + workouts + dojo + prayers;
      return {
        key,
        label: getShortWeekday(key),
        isToday: key === todayKey,
        total,
        promisesKept,
        workouts,
        dojo,
        prayers,
      };
    });

    const maxDayActivity = Math.max(1, ...activityDays.map((d) => d.total));
    const total7DayActions = activityDays.reduce((sum, d) => sum + d.total, 0);

    // Gym
    const workoutsThisWeek = state.workouts.filter((w) => last7Set.has(w.date)).length;
    const todayCalories = state.foodEntries
      .filter((f) => f.date === todayKey)
      .reduce((sum, f) => sum + f.calories, 0);
    const todayWater = state.dailyWater[todayKey] ?? 0;

    // Masjid
    const todayPrayersCount = (state.prayersCompleted[todayKey] ?? []).length;
    const quranDaysCount = state.quranProgress.readingDays.length;
    const todayAzkarMap = state.azkarProgress[todayKey] ?? {};
    const adhkarTodayCount = Object.values(todayAzkarMap).reduce(
      (sum, v) => sum + (Number.isFinite(v) ? v : 0),
      0
    );

    // Dojo
    const completedLessonsCount = Object.keys(state.dojoCompletedLessons ?? {}).length;
    const dojoLessonRatio = Math.min(1, completedLessonsCount / TOTAL_DOJO_LESSONS);
    const kickUpDone = state.kickUpMilestones.filter((m) => m.done).length;

    // ESF Restaurant
    const channelMap = new Map(state.socialChannels.map((c) => [c.id, c]));
    const igCh = channelMap.get('instagram');
    const ttCh = channelMap.get('tiktok');
    const fbCh = channelMap.get('facebook');
    const mapsCh = channelMap.get('google_maps');
    const igFollowers = igCh?.followers ?? 0;
    const ttFollowers = ttCh?.followers ?? 0;
    const fbFollowers = fbCh?.followers ?? 0;
    const igLogged = Boolean(igCh && (igCh.history.length > 0 || igCh.followers > 0 || igCh.posts > 0));
    const ttLogged = Boolean(ttCh && (ttCh.history.length > 0 || ttCh.followers > 0 || ttCh.posts > 0));
    const fbLogged = Boolean(fbCh && (fbCh.history.length > 0 || fbCh.followers > 0 || fbCh.posts > 0));
    const mapsRating = mapsCh?.rating ?? 0;
    const mapsLogged = Boolean(
      mapsCh &&
        (mapsCh.history.length > 0 ||
          mapsCh.followers > 0 ||
          mapsCh.posts > 0 ||
          (mapsCh.rating ?? 0) > 0 ||
          (mapsCh.reviews ?? 0) > 0)
    );
    const hasAnySocialCheckIn = igLogged || ttLogged || fbLogged || mapsLogged;
    const reelsDrafted = state.reelScripts.filter((r) => r.status === 'draft').length;
    const reelsPosted = state.reelScripts.filter((r) => r.status === 'posted').length;

    // Data Center
    const vaultQueued = state.dataCenterItems.filter((i) => i.status === 'inbox').length;
    const aiActive = state.aiProjects.filter((p) => p.status === 'active').length;
    const aiShipped = state.aiProjects.filter((p) => p.status === 'shipped').length;

    return {
      todayPromisesCount: todayPromises.length,
      keptToday,
      bestHabitStreak,
      totalSkillHours,
      topSkill,
      activityDays,
      maxDayActivity,
      total7DayActions,
      workoutsThisWeek,
      todayCalories,
      todayWater,
      todayPrayersCount,
      quranDaysCount,
      adhkarTodayCount,
      completedLessonsCount,
      dojoLessonRatio,
      kickUpDone,
      igFollowers,
      ttFollowers,
      fbFollowers,
      igLogged,
      ttLogged,
      fbLogged,
      mapsRating,
      hasAnySocialCheckIn,
      reelsDrafted,
      reelsPosted,
      vaultQueued,
      aiActive,
      aiShipped,
    };
  }, [state, todayKey]);

  if (!open) return null;

  const ringRadius = 36;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedScore = Math.min(100, Math.max(0, phoenixScore));
  const ringDashOffset = ringCircumference * (1 - clampedScore / 100);

  const handleOpenBuilding = (id: BuildingId) => {
    onSelectBuilding(id);
  };

  return (
    <div
      className="prog-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prog-modal-title"
    >
      <div ref={dialogRef} tabIndex={-1} className="prog-shell">
        <header className="prog-header">
          <div className="prog-header-left">
            <h2 id="prog-modal-title" className="prog-title">
              City Progress
            </h2>
            <span className="prog-date-sub">{formatTodayHeading(todayKey)}</span>
          </div>
          <div className="prog-header-actions">
            <button
              type="button"
              className="cal-circle-btn prog-header-btn"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              aria-label="Open City Settings"
            >
              <Settings size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="cal-circle-btn prog-header-btn"
              onClick={onClose}
              aria-label="Close City Progress"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="prog-scroll">
          {/* Top Hero: Phoenix Score Ring + Key Stats */}
          <section className="prog-card prog-hero-card" aria-label="Phoenix Score summary">
            <div className="prog-ring-wrap">
              <svg width="88" height="88" viewBox="0 0 88 88" aria-hidden="true">
                <circle
                  cx="44"
                  cy="44"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.08)"
                  strokeWidth="7"
                />
                <circle
                  cx="44"
                  cy="44"
                  r={ringRadius}
                  fill="none"
                  stroke="#5ea0ff"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringDashOffset}
                  transform="rotate(-90 44 44)"
                />
              </svg>
              <div className="prog-ring-center">
                <span className="prog-ring-val mono">{clampedScore}%</span>
                <span className="prog-ring-lbl">SCORE</span>
              </div>
            </div>

            <div className="prog-hero-stats">
              <div className="prog-hero-stat">
                <span className="prog-hero-stat-lbl">Kept Today</span>
                <span className="prog-hero-stat-val mono">
                  {metrics.keptToday}/{metrics.todayPromisesCount}
                </span>
              </div>
              <div className="prog-hero-stat">
                <span className="prog-hero-stat-lbl">Best Streak</span>
                <span className="prog-hero-stat-val mono">{metrics.bestHabitStreak}d</span>
              </div>
              <div className="prog-hero-stat">
                <span className="prog-hero-stat-lbl">Skill Hours</span>
                <span className="prog-hero-stat-val mono">
                  {metrics.totalSkillHours.toFixed(1)}h
                </span>
              </div>
            </div>
          </section>

          {/* 7-Day Activity Strip */}
          <section className="prog-card" aria-label="7-day combined activity">
            <div className="prog-card-head">
              <span className="prog-section-label">7-DAY ACTIVITY</span>
              <span className="prog-section-meta mono">{metrics.total7DayActions} actions</span>
            </div>
            <div className="prog-strip">
              {metrics.activityDays.map((day) => {
                const ratio = day.total > 0 ? day.total / metrics.maxDayActivity : 0;
                const heightPct = day.total > 0 ? Math.max(16, Math.round(ratio * 100)) : 6;
                return (
                  <div
                    key={day.key}
                    className={`prog-strip-col ${day.isToday ? 'today' : ''}`}
                    title={`${day.key}: ${day.total} actions (${day.promisesKept} promises, ${day.workouts} workouts, ${day.dojo} dojo, ${day.prayers} prayers)`}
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
            <div className="prog-strip-legend">
              Promises · Workouts · Dojo · Prayers
            </div>
          </section>

          {/* All 6 Buildings Grid/List */}
          <section className="prog-section" aria-label="All buildings progress">
            <div className="prog-card-head">
              <span className="prog-section-label">BUILDINGS</span>
              <span className="prog-section-meta">Tap to open</span>
            </div>

            <div className="prog-buildings-list">
              {/* Town Hall */}
              <button
                type="button"
                className="prog-building-card"
                onClick={() => handleOpenBuilding('townhall')}
              >
                <div className="prog-b-top">
                  <div className="prog-b-title-row">
                    <span className="prog-b-icon townhall">
                      <Building2 size={15} aria-hidden="true" />
                    </span>
                    <span className="prog-b-name">Town Hall</span>
                  </div>
                  <div className="prog-b-right">
                    <span className="prog-b-vital mono">
                      {Math.round((buildingVitality.townhall ?? 0) * 100)}%
                    </span>
                    <ChevronRight size={15} className="prog-b-chev" aria-hidden="true" />
                  </div>
                </div>
                <div className="prog-bar-track">
                  <div
                    className="prog-bar-fill"
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0, buildingVitality.townhall ?? 0))})`,
                    }}
                  />
                </div>
                <div className="prog-b-metrics">
                  <span>
                    Promises <strong className="mono">{metrics.keptToday}/{metrics.todayPromisesCount}</strong>
                  </span>
                  <span>
                    Habits <strong className="mono">{state.habits.length}</strong> · Best{' '}
                    <strong className="mono">{metrics.bestHabitStreak}d</strong>
                  </span>
                  <span>
                    Top skill{' '}
                    <strong>
                      {metrics.topSkill
                        ? `${metrics.topSkill.name} (${(metrics.topSkill.loggedMinutes / 60).toFixed(1)}h)`
                        : '0.0h logged'}
                    </strong>
                  </span>
                </div>
              </button>

              {/* Gym */}
              <button
                type="button"
                className="prog-building-card"
                onClick={() => handleOpenBuilding('gym')}
              >
                <div className="prog-b-top">
                  <div className="prog-b-title-row">
                    <span className="prog-b-icon gym">
                      <Dumbbell size={15} aria-hidden="true" />
                    </span>
                    <span className="prog-b-name">Gym</span>
                  </div>
                  <div className="prog-b-right">
                    <span className="prog-b-vital mono">
                      {Math.round((buildingVitality.gym ?? 0) * 100)}%
                    </span>
                    <ChevronRight size={15} className="prog-b-chev" aria-hidden="true" />
                  </div>
                </div>
                <div className="prog-bar-track">
                  <div
                    className="prog-bar-fill"
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0, buildingVitality.gym ?? 0))})`,
                    }}
                  />
                </div>
                <div className="prog-b-metrics">
                  <span>
                    Workouts <strong className="mono">{state.workouts.length}</strong> · This week{' '}
                    <strong className="mono">{metrics.workoutsThisWeek}</strong>
                  </span>
                  <span>
                    Today <strong className="mono">{Math.round(metrics.todayCalories)}</strong> kcal ·{' '}
                    <strong className="mono">{metrics.todayWater.toFixed(1)}L</strong> water
                  </span>
                </div>
              </button>

              {/* Masjid */}
              <button
                type="button"
                className="prog-building-card"
                onClick={() => handleOpenBuilding('masjid')}
              >
                <div className="prog-b-top">
                  <div className="prog-b-title-row">
                    <span className="prog-b-icon masjid">
                      <Landmark size={15} aria-hidden="true" />
                    </span>
                    <span className="prog-b-name">Masjid</span>
                  </div>
                  <div className="prog-b-right">
                    <span className="prog-b-vital mono">
                      {Math.round((buildingVitality.masjid ?? 0) * 100)}%
                    </span>
                    <ChevronRight size={15} className="prog-b-chev" aria-hidden="true" />
                  </div>
                </div>
                <div className="prog-bar-track">
                  <div
                    className="prog-bar-fill ok"
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0, buildingVitality.masjid ?? 0))})`,
                    }}
                  />
                </div>
                <div className="prog-b-metrics">
                  <span>
                    Prayers today <strong className="mono">{metrics.todayPrayersCount}/5</strong>
                  </span>
                  <span>
                    Quran <strong className="mono">p.{state.quranProgress.lastPage}/604</strong> (
                    <strong className="mono">{metrics.quranDaysCount}d</strong>) · Adhkar{' '}
                    <strong className="mono">{metrics.adhkarTodayCount}</strong>
                  </span>
                </div>
              </button>

              {/* Dojo */}
              <button
                type="button"
                className="prog-building-card"
                onClick={() => handleOpenBuilding('dojo')}
              >
                <div className="prog-b-top">
                  <div className="prog-b-title-row">
                    <span className="prog-b-icon dojo">
                      <Swords size={15} aria-hidden="true" />
                    </span>
                    <span className="prog-b-name">Dojo</span>
                  </div>
                  <div className="prog-b-right">
                    <span className="prog-b-vital mono">
                      {Math.round((buildingVitality.dojo ?? 0) * 100)}%
                    </span>
                    <ChevronRight size={15} className="prog-b-chev" aria-hidden="true" />
                  </div>
                </div>
                <div className="prog-bar-track">
                  <div
                    className="prog-bar-fill"
                    style={{
                      transform: `scaleX(${metrics.dojoLessonRatio})`,
                    }}
                  />
                </div>
                <div className="prog-b-metrics">
                  <span>
                    Lessons <strong className="mono">{metrics.completedLessonsCount}/{TOTAL_DOJO_LESSONS}</strong>
                  </span>
                  <span>
                    Sessions <strong className="mono">{state.dojoSessions.length}</strong> · Kick-Up{' '}
                    <strong className="mono">
                      {metrics.kickUpDone}/{state.kickUpMilestones.length}
                    </strong>
                  </span>
                </div>
              </button>

              {/* ESF Restaurant */}
              <button
                type="button"
                className="prog-building-card"
                onClick={() => handleOpenBuilding('restaurant')}
              >
                <div className="prog-b-top">
                  <div className="prog-b-title-row">
                    <span className="prog-b-icon restaurant">
                      <Flame size={15} aria-hidden="true" />
                    </span>
                    <span className="prog-b-name">ESF Restaurant</span>
                  </div>
                  <div className="prog-b-right">
                    <span className="prog-b-vital mono">
                      {Math.round((buildingVitality.restaurant ?? 0) * 100)}%
                    </span>
                    <ChevronRight size={15} className="prog-b-chev" aria-hidden="true" />
                  </div>
                </div>
                <div className="prog-bar-track">
                  <div
                    className="prog-bar-fill warn"
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0, buildingVitality.restaurant ?? 0))})`,
                    }}
                  />
                </div>
                <div className="prog-b-metrics">
                  {metrics.hasAnySocialCheckIn ? (
                    <span>
                      IG{' '}
                      <strong className="mono">
                        {metrics.igLogged ? formatCompact(metrics.igFollowers) : '—'}
                      </strong>{' '}
                      · TT{' '}
                      <strong className="mono">
                        {metrics.ttLogged ? formatCompact(metrics.ttFollowers) : '—'}
                      </strong>{' '}
                      · FB{' '}
                      <strong className="mono">
                        {metrics.fbLogged ? formatCompact(metrics.fbFollowers) : '—'}
                      </strong>{' '}
                      · Maps{' '}
                      <strong className="mono">
                        {metrics.mapsRating > 0 ? `${metrics.mapsRating.toFixed(1)}★` : '—'}
                      </strong>
                    </span>
                  ) : (
                    <span>4 pages linked · Tap to log stats</span>
                  )}
                  <span>
                    Reels <strong className="mono">{metrics.reelsDrafted}</strong> drafted ·{' '}
                    <strong className="mono">{metrics.reelsPosted}</strong> posted
                  </span>
                </div>
              </button>

              {/* Data Center */}
              <button
                type="button"
                className="prog-building-card"
                onClick={() => handleOpenBuilding('datacenter')}
              >
                <div className="prog-b-top">
                  <div className="prog-b-title-row">
                    <span className="prog-b-icon datacenter">
                      <Server size={15} aria-hidden="true" />
                    </span>
                    <span className="prog-b-name">Data Center</span>
                  </div>
                  <div className="prog-b-right">
                    <span className="prog-b-vital mono">
                      {Math.round((buildingVitality.datacenter ?? 0) * 100)}%
                    </span>
                    <ChevronRight size={15} className="prog-b-chev" aria-hidden="true" />
                  </div>
                </div>
                <div className="prog-bar-track">
                  <div
                    className="prog-bar-fill"
                    style={{
                      transform: `scaleX(${Math.min(1, Math.max(0, buildingVitality.datacenter ?? 0))})`,
                    }}
                  />
                </div>
                <div className="prog-b-metrics">
                  <span>
                    Vault queued <strong className="mono">{metrics.vaultQueued}</strong> (
                    <strong className="mono">{state.dataCenterItems.length}</strong> total)
                  </span>
                  <span>
                    AI projects <strong className="mono">{metrics.aiActive}</strong> active ·{' '}
                    <strong className="mono">{metrics.aiShipped}</strong> shipped
                  </span>
                </div>
              </button>
            </div>
          </section>

          {/* Skills Breakdown */}
          <section className="prog-card" aria-label="Skills breakdown">
            <div className="prog-card-head">
              <span className="prog-section-label">SKILLS BREAKDOWN</span>
              <span className="prog-section-meta mono">
                {metrics.totalSkillHours.toFixed(1)}h total
              </span>
            </div>
            <div className="prog-skills-list">
              {state.skills.map((skill) => {
                const hours = skill.loggedMinutes / 60;
                const target = Math.max(1, skill.targetHours);
                const ratio = Math.min(1, Math.max(0, hours / target));
                return (
                  <div key={skill.id} className="prog-skill-row">
                    <div className="prog-skill-top">
                      <span className="prog-skill-name">{skill.name}</span>
                      <span className="prog-skill-hrs mono">
                        {hours.toFixed(1)}h / {skill.targetHours}h
                      </span>
                    </div>
                    <div className="prog-bar-track">
                      <div
                        className="prog-bar-fill"
                        style={{ transform: `scaleX(${ratio})` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
