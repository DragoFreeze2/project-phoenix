import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronRight,
  Dumbbell,
  GraduationCap,
  Landmark,
  Moon,
  Sparkles,
  Sunrise,
  Swords,
  X,
} from 'lucide-react';
import { UKH_UG1_G2_DEFAULT_TIMETABLE } from '../data/universityData';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { triggerHaptic } from '../services/haptics';
import { computePrayerSchedule } from '../services/prayers';
import { usePhoenix } from '../store/phoenixContext';
import type { BuildingId, PrayerName, UniDay, UniDeadline, UniTimetableSlot } from '../types/phoenix';

export interface BriefingModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateBuilding: (id: BuildingId) => void;
  onOpenPhoenixAI?: (prompt?: string) => void;
}

type BriefingMode = 'morning' | 'night';
type TimetableWeekday = UniDay | 'Fri';

const OBLIGATORY_PRAYERS = new Set<PrayerName>(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);

const JS_WEEKDAY_TO_DAY: Record<number, TimetableWeekday> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

const WEEKDAY_CYCLE: TimetableWeekday[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const WEEKDAY_FULL_NAMES: Record<TimetableWeekday, string> = {
  Sun: 'Sunday',
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
};

function parseDateKey(dateKey: string): Date | null {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
}

function diffDays(fromKey: string, toKey: string): number {
  const a = parseDateKey(fromKey);
  const b = parseDateKey(toKey);
  if (!a || !b) return Number.NaN;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

function formatDateHeading(dateKey: string): string {
  const d = parseDateKey(dateKey) ?? new Date();
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatShortCourse(title: string): { code: string | null; name: string } {
  const idx = title.indexOf(' · ');
  if (idx > 0 && idx <= 12) {
    return {
      code: title.slice(0, idx).trim(),
      name: title.slice(idx + 3).trim(),
    };
  }
  return { code: null, name: title.trim() };
}

function formatDeadlineDelta(deltaDays: number): string {
  if (deltaDays <= 0) return 'Today';
  if (deltaDays === 1) return 'Tomorrow';
  return `In ${deltaDays}d`;
}

export const BriefingModal: React.FC<BriefingModalProps> = ({
  open,
  onClose,
  onNavigateBuilding,
  onOpenPhoenixAI,
}) => {
  const { state, todayKey, updateState } = usePhoenix();
  const dialogRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<BriefingMode>(() =>
    new Date().getHours() >= 20 ? 'night' : 'morning'
  );
  const [now, setNow] = useState<Date>(() => new Date());
  const [reflectionText, setReflectionText] = useState<string>(
    () => state.reflections[todayKey]?.wins ?? ''
  );

  useModalFocusTrap(dialogRef, open);

  // Live 30s clock tick while open so prayer countdown stays accurate
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, [open]);

  // Escape key closes modal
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

  const prayerSchedule = useMemo(
    () => computePrayerSchedule(state.prayerSettings, now),
    [state.prayerSettings, now]
  );

  const prayersDoneToday = useMemo(() => {
    const list = state.prayersCompleted[todayKey] ?? [];
    const unique = new Set(list.filter((p) => OBLIGATORY_PRAYERS.has(p)));
    return unique.size;
  }, [state.prayersCompleted, todayKey]);

  const todayPromises = useMemo(
    () => state.promises.filter((p) => p.date === todayKey || p.status === 'pending'),
    [state.promises, todayKey]
  );

  const keptPromisesCount = useMemo(
    () => todayPromises.filter((p) => p.status === 'kept').length,
    [todayPromises]
  );

  const uniSummary = useMemo(() => {
    const timetable: UniTimetableSlot[] =
      state.university.timetable.length > 0
        ? state.university.timetable
        : UKH_UG1_G2_DEFAULT_TIMETABLE;

    const todayWeekday = JS_WEEKDAY_TO_DAY[now.getDay()] ?? 'Sun';
    const todaySlots = timetable
      .filter((slot) => slot.day === todayWeekday)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    let nextClassInfo: { dayName: string; count: number; firstTime: string } | null = null;
    if (todaySlots.length === 0 && timetable.length > 0) {
      const startIdx = WEEKDAY_CYCLE.indexOf(todayWeekday);
      for (let offset = 1; offset <= 7; offset += 1) {
        const candidateDay = WEEKDAY_CYCLE[(startIdx + offset) % 7];
        const slots = timetable
          .filter((s) => s.day === candidateDay)
          .sort((a, b) => a.startTime.localeCompare(b.startTime));
        if (slots.length > 0) {
          nextClassInfo = {
            dayName: WEEKDAY_FULL_NAMES[candidateDay],
            count: slots.length,
            firstTime: slots[0].startTime,
          };
          break;
        }
      }
    }

    const upcomingDeadlines: Array<{ deadline: UniDeadline; delta: number }> = state.university.deadlines
      .filter((d) => !d.completed)
      .map((d) => ({ deadline: d, delta: diffDays(todayKey, d.date) }))
      .filter((item) => Number.isFinite(item.delta) && item.delta >= 0 && item.delta <= 7)
      .sort((a, b) => {
        if (a.delta !== b.delta) return a.delta - b.delta;
        return (a.deadline.time ?? '23:59').localeCompare(b.deadline.time ?? '23:59');
      });

    const totalAttended = Object.values(state.university.moduleRecords).reduce(
      (sum, rec) => sum + Math.max(0, Math.round(rec.attended || 0)),
      0
    );

    return {
      todayWeekday,
      todaySlots,
      nextClassInfo,
      nearestDeadline: upcomingDeadlines[0] ?? null,
      upcomingCount: upcomingDeadlines.length,
      totalAttended,
    };
  }, [state.university.timetable, state.university.deadlines, state.university.moduleRecords, now, todayKey]);

  const trainingSummary = useMemo(() => {
    const todayWorkouts = state.workouts.filter((w) => w.date === todayKey);
    const todayDojo = state.dojoSessions.filter((s) => s.date === todayKey);
    const done = todayWorkouts.length > 0 || todayDojo.length > 0;
    return {
      todayWorkouts,
      todayDojo,
      done,
    };
  }, [state.workouts, state.dojoSessions, todayKey]);

  const handleTogglePromise = (promiseId: string, currentStatus: 'pending' | 'kept' | 'missed') => {
    const nextStatus = currentStatus === 'kept' ? 'pending' : 'kept';
    if (nextStatus === 'kept') {
      triggerHaptic('success');
    } else {
      triggerHaptic('light');
    }
    updateState((prev) => ({
      ...prev,
      promises: prev.promises.map((p) => (p.id === promiseId ? { ...p, status: nextStatus } : p)),
    }));
  };

  const handleLockInGoodnight = (e: React.FormEvent) => {
    e.preventDefault();
    triggerHaptic('success');
    const clean = reflectionText.trim();
    updateState((prev) => {
      const existing = prev.reflections[todayKey];
      return {
        ...prev,
        reflections: {
          ...prev.reflections,
          [todayKey]: {
            date: todayKey,
            wins: clean,
            slipped: existing?.slipped ?? '',
            tomorrowFocus: existing?.tomorrowFocus ?? '',
          },
        },
      };
    });
    onClose();
  };

  const handleSwitchMode = (nextMode: BriefingMode) => {
    if (nextMode === mode) return;
    triggerHaptic('light');
    setMode(nextMode);
  };

  const handleJump = (id: BuildingId) => {
    triggerHaptic('light');
    onNavigateBuilding(id);
  };

  if (!open) return null;

  const cardStyle: React.CSSProperties = {
    background: '#0c0c0e',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: 16,
    padding: 14,
    width: '100%',
    boxSizing: 'border-box',
    minWidth: 0,
  };

  const interactiveCardStyle: React.CSSProperties = {
    ...cardStyle,
    textAlign: 'left',
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    cursor: 'pointer',
    color: '#f5f5f7',
    minHeight: 44,
    transition: 'border-color 0.15s ease, background-color 0.15s ease',
  };

  const tabularStyle: React.CSSProperties = {
    fontVariantNumeric: 'tabular-nums',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="briefing-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          triggerHaptic('light');
          onClose();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 95,
        background: 'rgba(0, 0, 0, 0.82)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: 0,
        boxSizing: 'border-box',
        overflowX: 'hidden',
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        style={{
          width: '100%',
          maxWidth: 520,
          maxHeight: '94dvh',
          background: '#000000',
          borderTop: '1px solid rgba(255, 255, 255, 0.1)',
          borderLeft: '1px solid rgba(255, 255, 255, 0.06)',
          borderRight: '1px solid rgba(255, 255, 255, 0.06)',
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxSizing: 'border-box',
          color: '#f5f5f7',
        }}
      >
        {/* Sticky Top Header + Segmented Pill Switch */}
        <div
          style={{
            padding: '14px 16px 12px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            flexShrink: 0,
            background: '#000000',
          }}
        >
          <div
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
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: '#8e8e93',
                }}
              >
                <Sparkles size={12} color="#fbbf24" aria-hidden="true" />
                <span>{formatDateHeading(todayKey)}</span>
              </div>
              <h2
                id="briefing-modal-title"
                style={{
                  margin: '2px 0 0',
                  fontSize: 20,
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: '#f5f5f7',
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {mode === 'morning' ? 'Morning Briefing' : 'Night Debrief'}
              </h2>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              {onOpenPhoenixAI && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onOpenPhoenixAI();
                  }}
                  aria-label="Open Phoenix AI"
                  title="Chat with Phoenix AI"
                  style={{
                    height: 44,
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 10,
                    background: 'rgba(212, 168, 75, 0.14)',
                    border: '1px solid rgba(212, 168, 75, 0.35)',
                    color: '#f4f1ea',
                    fontSize: 12.5,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <Bot size={16} aria-hidden="true" />
                  <span>AI</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                }}
                aria-label="Close daily briefing"
                style={{
                  width: 44,
                  height: 44,
                  minWidth: 44,
                  minHeight: 44,
                  borderRadius: 10,
                  background: '#0c0c0e',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  color: '#f5f5f7',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  cursor: 'pointer',
                }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Segmented Pill Switch */}
          <div
            role="tablist"
            aria-label="Briefing mode"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 4,
              padding: 4,
              borderRadius: 14,
              background: '#0c0c0e',
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'morning'}
              onClick={() => handleSwitchMode('morning')}
              style={{
                minHeight: 44,
                borderRadius: 10,
                border: 'none',
                background: mode === 'morning' ? '#1c1c1f' : 'transparent',
                color: mode === 'morning' ? '#f5f5f7' : '#8e8e93',
                fontWeight: 600,
                fontSize: 13.5,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                cursor: 'pointer',
                padding: '0 10px',
                minWidth: 0,
              }}
            >
              <Sunrise size={15} color={mode === 'morning' ? '#fbbf24' : '#8e8e93'} aria-hidden="true" />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                Morning Briefing
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'night'}
              onClick={() => handleSwitchMode('night')}
              style={{
                minHeight: 44,
                borderRadius: 10,
                border: 'none',
                background: mode === 'night' ? '#1c1c1f' : 'transparent',
                color: mode === 'night' ? '#f5f5f7' : '#8e8e93',
                fontWeight: 600,
                fontSize: 13.5,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                cursor: 'pointer',
                padding: '0 10px',
                minWidth: 0,
              }}
            >
              <Moon size={15} color={mode === 'night' ? '#a78bfa' : '#8e8e93'} aria-hidden="true" />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                Night Debrief
              </span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            overflowX: 'hidden',
            WebkitOverflowScrolling: 'touch',
            padding: '14px 16px calc(24px + env(safe-area-inset-bottom, 0px))',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            boxSizing: 'border-box',
          }}
        >
          {mode === 'morning' ? (
            <>
              {/* 1. Next Erbil Prayer Card */}
              <button
                type="button"
                onClick={() => handleJump('masjid')}
                aria-label="Open Masjid for Erbil prayer times"
                style={interactiveCardStyle}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    width: '100%',
                    minWidth: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <span
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        background: 'rgba(52, 211, 153, 0.12)',
                        border: '1px solid rgba(52, 211, 153, 0.25)',
                        color: '#34d399',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Landmark size={16} aria-hidden="true" />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, color: '#8e8e93', fontWeight: 600 }}>
                        Next Erbil Prayer
                      </div>
                      <div
                        style={{
                          fontSize: 16,
                          fontWeight: 700,
                          color: '#f5f5f7',
                          display: 'flex',
                          alignItems: 'baseline',
                          gap: 8,
                          flexWrap: 'wrap',
                          ...tabularStyle,
                        }}
                      >
                        <span>{prayerSchedule.nextPrayer?.label ?? 'Fajr'}</span>
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: '#34d399' }}>
                          {prayerSchedule.nextPrayer?.adjustedTimeFormatted ?? ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        padding: '4px 9px',
                        borderRadius: 6,
                        background: 'rgba(52, 211, 153, 0.12)',
                        border: '1px solid rgba(52, 211, 153, 0.24)',
                        color: '#34d399',
                        fontSize: 12.5,
                        fontWeight: 700,
                        ...tabularStyle,
                      }}
                    >
                      in {prayerSchedule.countdownLabel}
                    </span>
                    <ChevronRight size={16} color="#8e8e93" aria-hidden="true" />
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    paddingTop: 8,
                    borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                    fontSize: 12.5,
                    color: '#8e8e93',
                    width: '100%',
                  }}
                >
                  <span>Today&apos;s prayers checked</span>
                  <span
                    style={{
                      color: prayersDoneToday >= 5 ? '#34d399' : '#f5f5f7',
                      fontWeight: 700,
                      ...tabularStyle,
                    }}
                  >
                    {prayersDoneToday}/5
                  </span>
                </div>
              </button>

              {/* 2. UKH Today Card */}
              <button
                type="button"
                onClick={() => handleJump('university')}
                aria-label="Open UKH University schedule and deadlines"
                style={interactiveCardStyle}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    width: '100%',
                    minWidth: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <span
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        background: 'rgba(212, 168, 75, 0.12)',
                        border: '1px solid rgba(212, 168, 75, 0.26)',
                        color: '#d4a84b',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <GraduationCap size={16} aria-hidden="true" />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, color: '#8e8e93', fontWeight: 600 }}>
                        UKH Today · {state.university.currentYear} S{state.university.currentSemester}
                      </div>
                      <div
                        style={{
                          fontSize: 15,
                          fontWeight: 700,
                          color: '#f5f5f7',
                          ...tabularStyle,
                        }}
                      >
                        {uniSummary.todaySlots.length > 0
                          ? `${uniSummary.todaySlots.length} ${uniSummary.todaySlots.length === 1 ? 'class' : 'classes'} today`
                          : uniSummary.nextClassInfo
                            ? `No classes today · Next: ${uniSummary.nextClassInfo.dayName} ${uniSummary.nextClassInfo.firstTime}`
                            : 'No classes today'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={16} color="#8e8e93" style={{ flexShrink: 0 }} aria-hidden="true" />
                </div>

                {uniSummary.todaySlots.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      width: '100%',
                    }}
                  >
                    {uniSummary.todaySlots.slice(0, 4).map((slot) => {
                      const { code, name } = formatShortCourse(slot.moduleTitle);
                      return (
                        <div
                          key={slot.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            padding: '7px 10px',
                            borderRadius: 10,
                            background: 'rgba(255, 255, 255, 0.03)',
                            border: '1px solid rgba(255, 255, 255, 0.05)',
                            minWidth: 0,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: '#f5f5f7',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              minWidth: 0,
                              flex: 1,
                            }}
                          >
                            {code ? `${code} · ${name}` : name}
                          </div>
                          <div
                            style={{
                              fontSize: 12,
                              color: '#8e8e93',
                              flexShrink: 0,
                              ...tabularStyle,
                            }}
                          >
                            {slot.startTime} · {slot.room}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    paddingTop: 8,
                    borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                    fontSize: 12.5,
                    color: '#8e8e93',
                    width: '100%',
                    minWidth: 0,
                  }}
                >
                  {uniSummary.nearestDeadline ? (
                    <>
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          minWidth: 0,
                          flex: 1,
                          color: '#f5f5f7',
                        }}
                      >
                        Due: {uniSummary.nearestDeadline.deadline.title}
                      </span>
                      <span
                        style={{
                          color: uniSummary.nearestDeadline.delta <= 1 ? '#f87171' : '#d4a84b',
                          fontWeight: 700,
                          flexShrink: 0,
                          ...tabularStyle,
                        }}
                      >
                        {formatDeadlineDelta(uniSummary.nearestDeadline.delta)}
                      </span>
                    </>
                  ) : (
                    <span>No Moodle deadlines within 7 days</span>
                  )}
                </div>
              </button>

              {/* 3. Training Card */}
              <section aria-label="Training status" style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, color: '#8e8e93', fontWeight: 600 }}>
                      Training
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#f5f5f7', marginTop: 1 }}>
                      {trainingSummary.done ? 'Session logged today' : 'No workout or dojo yet'}
                    </div>
                  </div>
                  <span
                    style={{
                      padding: '4px 9px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      background: trainingSummary.done
                        ? 'rgba(52, 211, 153, 0.12)'
                        : 'rgba(255, 255, 255, 0.05)',
                      border: trainingSummary.done
                        ? '1px solid rgba(52, 211, 153, 0.28)'
                        : '1px solid rgba(255, 255, 255, 0.08)',
                      color: trainingSummary.done ? '#34d399' : '#8e8e93',
                      flexShrink: 0,
                    }}
                  >
                    {trainingSummary.done ? 'Done' : 'Pending'}
                  </span>
                </div>

                {trainingSummary.done && (
                  <div style={{ fontSize: 12.5, color: '#8e8e93', ...tabularStyle }}>
                    {[
                      trainingSummary.todayWorkouts.length > 0
                        ? `Gym: ${trainingSummary.todayWorkouts[0].title} (${trainingSummary.todayWorkouts[0].durationMinutes}m)`
                        : null,
                      trainingSummary.todayDojo.length > 0
                        ? `Dojo: ${trainingSummary.todayDojo[0].style} (${trainingSummary.todayDojo[0].rounds} rds)`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => handleJump('gym')}
                    style={{
                      minHeight: 44,
                      borderRadius: 12,
                      background: 'rgba(94, 160, 255, 0.1)',
                      border: '1px solid rgba(94, 160, 255, 0.24)',
                      color: '#60a5fa',
                      fontSize: 13.5,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                      cursor: 'pointer',
                      padding: '0 10px',
                    }}
                  >
                    <Dumbbell size={15} aria-hidden="true" />
                    <span>Open Gym</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleJump('dojo')}
                    style={{
                      minHeight: 44,
                      borderRadius: 12,
                      background: 'rgba(244, 91, 105, 0.1)',
                      border: '1px solid rgba(244, 91, 105, 0.24)',
                      color: '#f45b69',
                      fontSize: 13.5,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                      cursor: 'pointer',
                      padding: '0 10px',
                    }}
                  >
                    <Swords size={15} aria-hidden="true" />
                    <span>Open Dojo</span>
                  </button>
                </div>
              </section>

              {/* 4. Today's Promises (Inline 1-Tap Check-Off) */}
              <section
                aria-label="Today's promises"
                style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#f5f5f7' }}>
                    Today&apos;s Promises
                  </div>
                  <span style={{ fontSize: 12.5, color: '#8e8e93', fontWeight: 600, ...tabularStyle }}>
                    {keptPromisesCount}/{todayPromises.length} kept
                  </span>
                </div>

                {todayPromises.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => handleJump('townhall')}
                    style={{
                      minHeight: 44,
                      width: '100%',
                      borderRadius: 12,
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px dashed rgba(255, 255, 255, 0.14)',
                      color: '#8e8e93',
                      fontSize: 13,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      cursor: 'pointer',
                      padding: '0 12px',
                    }}
                  >
                    <span>No active promises · Add in Town Hall</span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {todayPromises.map((promise) => {
                      const isKept = promise.status === 'kept';
                      return (
                        <button
                          key={promise.id}
                          type="button"
                          role="checkbox"
                          aria-checked={isKept}
                          onClick={() => handleTogglePromise(promise.id, promise.status)}
                          style={{
                            minHeight: 44,
                            width: '100%',
                            padding: '8px 10px',
                            borderRadius: 12,
                            background: isKept
                              ? 'rgba(52, 211, 153, 0.08)'
                              : 'rgba(255, 255, 255, 0.03)',
                            border: isKept
                              ? '1px solid rgba(52, 211, 153, 0.24)'
                              : '1px solid rgba(255, 255, 255, 0.06)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            textAlign: 'left',
                            cursor: 'pointer',
                            minWidth: 0,
                          }}
                        >
                          <span
                            aria-hidden="true"
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: 7,
                              background: isKept ? '#34d399' : 'transparent',
                              border: isKept
                                ? '1px solid #34d399'
                                : '1.5px solid rgba(255, 255, 255, 0.28)',
                              color: '#000000',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {isKept && <Check size={14} strokeWidth={3} />}
                          </span>
                          <span
                            style={{
                              fontSize: 13.5,
                              fontWeight: 500,
                              color: isKept ? '#8e8e93' : '#f5f5f7',
                              textDecoration: isKept ? 'line-through' : 'none',
                              overflowWrap: 'anywhere',
                              minWidth: 0,
                              flex: 1,
                            }}
                          >
                            {promise.text}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          ) : (
            /* NIGHT DEBRIEF VIEW */
            <>
              {/* 4-Pill Daily Scorecard */}
              <section
                aria-label="Daily scorecard"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 10,
                  width: '100%',
                }}
              >
                <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: '#8e8e93', fontWeight: 600 }}>Prayers</span>
                  <span
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      color: prayersDoneToday >= 5 ? '#34d399' : '#f5f5f7',
                      letterSpacing: '-0.02em',
                      ...tabularStyle,
                    }}
                  >
                    {prayersDoneToday}/5
                  </span>
                </div>

                <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: '#8e8e93', fontWeight: 600 }}>Promises</span>
                  <span
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      color:
                        todayPromises.length > 0 && keptPromisesCount === todayPromises.length
                          ? '#fbbf24'
                          : '#f5f5f7',
                      letterSpacing: '-0.02em',
                      ...tabularStyle,
                    }}
                  >
                    {keptPromisesCount}/{todayPromises.length}
                  </span>
                </div>

                <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: '#8e8e93', fontWeight: 600 }}>Training</span>
                  <span
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      color: trainingSummary.done ? '#60a5fa' : '#8e8e93',
                      letterSpacing: '-0.02em',
                    }}
                  >
                    {trainingSummary.done ? 'Done' : 'Rest'}
                  </span>
                </div>

                <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11.5, color: '#8e8e93', fontWeight: 600 }}>Classes</span>
                  <span
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      color: '#d4a84b',
                      letterSpacing: '-0.02em',
                      ...tabularStyle,
                    }}
                  >
                    {uniSummary.totalAttended}{' '}
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: '#8e8e93' }}>
                      attended
                    </span>
                  </span>
                </div>
              </section>

              {/* 1-Line Night Reflection Form */}
              <form
                onSubmit={handleLockInGoodnight}
                style={{
                  ...cardStyle,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label
                    htmlFor="night-reflection-input"
                    style={{ fontSize: 13.5, fontWeight: 700, color: '#f5f5f7' }}
                  >
                    1-Line Night Reflection
                  </label>
                  <span style={{ fontSize: 12, color: '#8e8e93' }}>
                    One win, lesson, or thought to close today cleanly.
                  </span>
                </div>

                <input
                  id="night-reflection-input"
                  type="text"
                  value={reflectionText}
                  onChange={(e) => setReflectionText(e.target.value)}
                  placeholder="What went well today?"
                  autoComplete="off"
                  style={{
                    width: '100%',
                    minHeight: 46,
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: '#000000',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    color: '#f5f5f7',
                    fontSize: 14.5,
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />

                <button
                  type="submit"
                  style={{
                    width: '100%',
                    minHeight: 48,
                    borderRadius: 14,
                    border: 'none',
                    background: '#f5f5f7',
                    color: '#000000',
                    fontSize: 15,
                    fontWeight: 700,
                    letterSpacing: '-0.01em',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    cursor: 'pointer',
                    padding: '0 16px',
                  }}
                >
                  <Moon size={16} aria-hidden="true" />
                  <span>Lock In &amp; Goodnight</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
