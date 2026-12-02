import React, { useEffect, useMemo, useRef } from 'react';
import {
  Building2,
  ChevronRight,
  Dumbbell,
  Flame,
  Landmark,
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
    const loggedSkills = [...state.skills]
      .filter((s) => s.loggedMinutes > 0)
      .sort((a, b) => b.loggedMinutes - a.loggedMinutes);
    const topSkill = loggedSkills[0] ?? null;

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

    return {
      todayPromisesCount: todayPromises.length,
      keptToday,
      bestHabitStreak,
      totalSkillHours,
      loggedSkills,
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
    };
  }, [state, todayKey]);

  if (!open) return null;

  const ringRadius = 35;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedScore = Math.min(100, Math.max(0, phoenixScore));
  const ringDashOffset = ringCircumference * (1 - clampedScore / 100);

  const handleOpenBuilding = (id: 'townhall' | 'masjid' | 'gym' | 'dojo' | 'restaurant') => {
    onSelectBuilding(id);
  };

  const buildings: Array<{
    id: 'townhall' | 'masjid' | 'gym' | 'dojo' | 'restaurant';
    name: string;
    ratio: number;
    accentColor: string;
    badgeBg: string;
    badgeBorder: string;
    icon: React.ReactNode;
    metricsContent: React.ReactNode;
  }> = [
    {
      id: 'townhall',
      name: 'Town Hall',
      ratio: buildingVitality.townhall ?? 0,
      accentColor: '#fbbf24',
      badgeBg: 'rgba(245, 158, 11, 0.14)',
      badgeBorder: 'rgba(245, 158, 11, 0.28)',
      icon: <Building2 size={17} aria-hidden="true" />,
      metricsContent: (
        <>
          <span>
            Promises <strong className="mono">{metrics.keptToday}/{metrics.todayPromisesCount}</strong>{' '}
            · Habits <strong className="mono">{state.habits.length}</strong> · Best{' '}
            <strong className="mono">{metrics.bestHabitStreak}d</strong>
          </span>
          {metrics.topSkill && (
            <span>
              Top skill{' '}
              <strong>
                {metrics.topSkill.name} ({(metrics.topSkill.loggedMinutes / 60).toFixed(1)}h)
              </strong>
            </span>
          )}
        </>
      ),
    },
    {
      id: 'masjid',
      name: 'Masjid',
      ratio: buildingVitality.masjid ?? 0,
      accentColor: '#34d399',
      badgeBg: 'rgba(52, 211, 153, 0.14)',
      badgeBorder: 'rgba(52, 211, 153, 0.28)',
      icon: <Landmark size={17} aria-hidden="true" />,
      metricsContent: (
        <>
          <span>
            Prayers today <strong className="mono">{metrics.todayPrayersCount}/5</strong>
          </span>
          <span>
            Quran <strong className="mono">p.{state.quranProgress.lastPage}/604</strong> (
            <strong className="mono">{metrics.quranDaysCount}d</strong>) · Adhkar{' '}
            <strong className="mono">{metrics.adhkarTodayCount}</strong>
          </span>
        </>
      ),
    },
    {
      id: 'gym',
      name: 'Gym',
      ratio: buildingVitality.gym ?? 0,
      accentColor: '#5ea0ff',
      badgeBg: 'rgba(94, 160, 255, 0.14)',
      badgeBorder: 'rgba(94, 160, 255, 0.28)',
      icon: <Dumbbell size={17} aria-hidden="true" />,
      metricsContent: (
        <>
          <span>
            Workouts <strong className="mono">{state.workouts.length}</strong> · This week{' '}
            <strong className="mono">{metrics.workoutsThisWeek}</strong>
          </span>
          <span>
            Today <strong className="mono">{Math.round(metrics.todayCalories)}</strong> kcal ·{' '}
            <strong className="mono">{metrics.todayWater.toFixed(1)}L</strong> water
          </span>
        </>
      ),
    },
    {
      id: 'dojo',
      name: 'Dojo',
      ratio: metrics.dojoLessonRatio,
      accentColor: '#f45b69',
      badgeBg: 'rgba(244, 67, 72, 0.14)',
      badgeBorder: 'rgba(244, 67, 72, 0.28)',
      icon: <Swords size={17} aria-hidden="true" />,
      metricsContent: (
        <>
          <span>
            Lessons <strong className="mono">{metrics.completedLessonsCount}/{TOTAL_DOJO_LESSONS}</strong>
          </span>
          <span>
            Sessions <strong className="mono">{state.dojoSessions.length}</strong> · Kick-Up{' '}
            <strong className="mono">
              {metrics.kickUpDone}/{state.kickUpMilestones.length}
            </strong>
          </span>
        </>
      ),
    },
    {
      id: 'restaurant',
      name: 'ESF Restaurant',
      ratio: buildingVitality.restaurant ?? 0,
      accentColor: '#fb923c',
      badgeBg: 'rgba(249, 115, 22, 0.14)',
      badgeBorder: 'rgba(249, 115, 22, 0.28)',
      icon: <Flame size={17} aria-hidden="true" />,
      metricsContent: (
        <>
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
        </>
      ),
    },
  ];

  return (
    <div
      className="prog-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prog-modal-title"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="prog-shell"
        style={{ background: '#0b0e16', overflowX: 'hidden' }}
      >
        <div
          className="prog-scroll"
          style={{
            padding: '0 0 calc(28px + env(safe-area-inset-bottom, 0px))',
            gap: 14,
            overflowX: 'hidden',
          }}
        >
          {/* Warm Gold/Amber Top Accent Hero (Header + Phoenix Score Card) */}
          <section
            aria-label="Phoenix Score summary"
            style={{
              background:
                'linear-gradient(180deg, rgba(245, 158, 11, 0.14) 0%, rgba(11, 14, 22, 0) 100%)',
              padding: '12px 14px 4px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <header
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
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
                      boxShadow: '0 0 8px rgba(245, 158, 11, 0.75)',
                      flexShrink: 0,
                    }}
                  />
                  <span>PHOENIX CITADEL</span>
                </div>
                <h2
                  id="prog-modal-title"
                  style={{
                    margin: '3px 0 0',
                    fontSize: 20,
                    fontWeight: 700,
                    letterSpacing: '-0.02em',
                    color: '#f2f5fc',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  City Progress
                </h2>
                <span style={{ fontSize: 12, color: '#8693b0' }}>
                  {formatTodayHeading(todayKey)}
                </span>
              </div>

              <div className="prog-header-actions">
                <button
                  type="button"
                  className="cal-circle-btn prog-header-btn"
                  style={{
                    width: 44,
                    height: 44,
                    background: 'rgba(21, 26, 39, 0.88)',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    color: '#c7d1e6',
                  }}
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  aria-label="Open City Settings"
                >
                  <Settings size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="cal-circle-btn prog-header-btn"
                  style={{
                    width: 44,
                    height: 44,
                    background: 'rgba(21, 26, 39, 0.88)',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    color: '#c7d1e6',
                  }}
                  onClick={onClose}
                  aria-label="Close City Progress"
                >
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
            </header>

            {/* Elevated Phoenix Score Hero Card */}
            <div
              style={{
                background:
                  'radial-gradient(circle at 0% 0%, rgba(245, 158, 11, 0.09), transparent 55%), #151a27',
                border: '1px solid rgba(245, 158, 11, 0.22)',
                borderRadius: 16,
                padding: 16,
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                boxShadow:
                  '0 12px 28px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(251, 191, 36, 0.08)',
                minWidth: 0,
              }}
            >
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
                    <linearGradient id="prog-phoenix-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#fde68a" />
                      <stop offset="50%" stopColor="#fbbf24" />
                      <stop offset="100%" stopColor="#f59e0b" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="43"
                    cy="43"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(245, 158, 11, 0.13)"
                    strokeWidth="7"
                  />
                  <circle
                    cx="43"
                    cy="43"
                    r={ringRadius}
                    fill="none"
                    stroke="url(#prog-phoenix-ring-grad)"
                    strokeWidth="7"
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
                    style={{ fontSize: 18, fontWeight: 800, color: '#fbbf24', lineHeight: 1.1 }}
                  >
                    {clampedScore}%
                  </span>
                  <span
                    style={{
                      fontSize: 8.5,
                      fontWeight: 700,
                      letterSpacing: '0.09em',
                      color: '#8693b0',
                    }}
                  >
                    SCORE
                  </span>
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
                  <span className="prog-hero-stat-val mono" style={{ color: '#34d399' }}>
                    {metrics.bestHabitStreak}d
                  </span>
                </div>
                <div className="prog-hero-stat">
                  <span className="prog-hero-stat-lbl">Skill Hours</span>
                  <span className="prog-hero-stat-val mono" style={{ color: '#fbbf24' }}>
                    {metrics.totalSkillHours.toFixed(1)}h
                  </span>
                </div>
              </div>
            </div>
          </section>

          <div
            style={{
              padding: '0 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              minWidth: 0,
            }}
          >
            {/* 7-Day Activity Strip */}
            <section
              aria-label="7-day combined activity"
              style={{
                background: '#151a27',
                border: '1px solid rgba(255, 255, 255, 0.075)',
                borderRadius: 16,
                padding: '14px 14px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                minWidth: 0,
              }}
            >
              <div className="prog-card-head">
                <span className="prog-section-label">7-DAY ACTIVITY</span>
                <span
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: '#fbbf24',
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.24)',
                    borderRadius: 999,
                    padding: '2px 8px',
                  }}
                >
                  {metrics.total7DayActions} actions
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
                {metrics.activityDays.map((day) => {
                  const ratio = day.total > 0 ? day.total / metrics.maxDayActivity : 0;
                  const heightPct = day.total > 0 ? Math.max(18, Math.round(ratio * 100)) : 8;
                  const isActive = day.total > 0;
                  return (
                    <div
                      key={day.key}
                      title={`${day.key}: ${day.total} actions (${day.promisesKept} promises, ${day.workouts} workouts, ${day.dojo} dojo, ${day.prayers} prayers)`}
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
                          color: day.isToday
                            ? '#fbbf24'
                            : isActive
                              ? '#c7d1e6'
                              : '#586480',
                        }}
                      >
                        {day.total}
                      </span>

                      <div
                        style={{
                          width: 14,
                          height: 60,
                          borderRadius: 999,
                          padding: 2,
                          background: day.isToday
                            ? 'rgba(245, 158, 11, 0.10)'
                            : 'rgba(255, 255, 255, 0.045)',
                          border: day.isToday
                            ? '1px solid rgba(245, 158, 11, 0.28)'
                            : '1px solid rgba(255, 255, 255, 0.04)',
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
                                ? 'linear-gradient(180deg, #fde68a 0%, #f59e0b 100%)'
                                : 'rgba(245, 158, 11, 0.45)'
                              : isActive
                                ? 'linear-gradient(180deg, #7db5ff 0%, #3b82f6 100%)'
                                : 'rgba(255, 255, 255, 0.14)',
                            boxShadow: day.isToday
                              ? '0 0 10px rgba(245, 158, 11, 0.55)'
                              : 'none',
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
                            color: day.isToday ? '#fbbf24' : '#8693b0',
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
                            boxShadow: day.isToday ? '0 0 6px rgba(251, 191, 36, 0.9)' : 'none',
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
                  color: '#6d7a96',
                  textAlign: 'center',
                  letterSpacing: '0.02em',
                }}
              >
                Promises · Workouts · Dojo · Prayers
              </div>
            </section>

            {/* 5 Buildings List (Town Hall, Masjid, Gym, Dojo, ESF Restaurant) */}
            <section className="prog-section" aria-label="All buildings progress">
              <div className="prog-card-head" style={{ paddingInline: 2 }}>
                <span className="prog-section-label">BUILDINGS</span>
                <span className="prog-section-meta">Tap to open</span>
              </div>

              <div className="prog-buildings-list">
                {buildings.map((b) => {
                  const clampedRatio = Math.min(1, Math.max(0, b.ratio));
                  return (
                    <button
                      key={b.id}
                      type="button"
                      className="prog-building-card"
                      onClick={() => handleOpenBuilding(b.id)}
                      style={{
                        padding: 14,
                        borderRadius: 14,
                        background: '#151a27',
                        border: '1px solid rgba(255, 255, 255, 0.075)',
                        gap: 10,
                        minHeight: 74,
                      }}
                    >
                      <div className="prog-b-top">
                        <div className="prog-b-title-row" style={{ gap: 11 }}>
                          <span
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 10,
                              background: b.badgeBg,
                              border: `1px solid ${b.badgeBorder}`,
                              color: b.accentColor,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {b.icon}
                          </span>
                          <span className="prog-b-name" style={{ fontSize: 14.5 }}>
                            {b.name}
                          </span>
                        </div>
                        <div className="prog-b-right">
                          <span
                            className="prog-b-vital mono"
                            style={{ color: b.accentColor, fontSize: 12.5 }}
                          >
                            {Math.round(clampedRatio * 100)}%
                          </span>
                          <ChevronRight size={16} className="prog-b-chev" aria-hidden="true" />
                        </div>
                      </div>

                      <div className="prog-bar-track" style={{ height: 3.5 }}>
                        <div
                          className="prog-bar-fill"
                          style={{
                            background: b.accentColor,
                            transform: `scaleX(${clampedRatio})`,
                          }}
                        />
                      </div>

                      <div className="prog-b-metrics" style={{ minWidth: 0 }}>
                        {b.metricsContent}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Skills Breakdown — Only shown if at least 1 skill has >0m logged */}
            {metrics.loggedSkills.length > 0 && (
              <section
                className="prog-card"
                aria-label="Skills breakdown"
                style={{
                  background: '#151a27',
                  border: '1px solid rgba(255, 255, 255, 0.075)',
                  borderRadius: 16,
                  padding: 14,
                }}
              >
                <div className="prog-card-head">
                  <span className="prog-section-label">SKILLS BREAKDOWN</span>
                  <span className="prog-section-meta mono" style={{ color: '#fbbf24' }}>
                    {metrics.totalSkillHours.toFixed(1)}h total
                  </span>
                </div>
                <div className="prog-skills-list">
                  {metrics.loggedSkills.map((skill) => {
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
                        <div className="prog-bar-track" style={{ height: 3.5 }}>
                          <div
                            className="prog-bar-fill"
                            style={{
                              background: 'linear-gradient(90deg, #f59e0b, #fbbf24)',
                              transform: `scaleX(${ratio})`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
