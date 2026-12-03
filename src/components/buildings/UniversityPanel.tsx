import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  ExternalLink,
  GraduationCap,
  Layers,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AI_SECOPS_PORTFOLIO_PROJECTS,
  AI_SECOPS_ROADMAP,
  UKH_ACADEMIC_CALENDAR_2026_2027,
  UKH_YEAR_ORDER,
  UKH_YEAR_WEIGHTS,
  UNI_SUBJECT_BOOSTERS,
  getModulesForTerm,
  getUkhGradeBand,
  type UkhCalendarEntry,
} from '../../data/universityData';
import type {
  UniDay,
  UniDeadline,
  UniDeadlineKind,
  UniGradeItem,
  UniModuleRecord,
  UniProjectStatus,
  UniTimetableSlot,
  UniversityState,
} from '../../types/phoenix';
import { clampNumber, newId, sanitizeHttpUrl } from '../../utils/safety';

export interface UniversityPanelProps {
  university: UniversityState;
  onUpdateUniversity: (updater: (prev: UniversityState) => UniversityState) => void;
  onClose?: () => void;
}

type UniTab = 'schedule' | 'calendar' | 'grades' | 'beyond';
type CalendarFilter = 'all' | 'exams' | 'tasks' | 'ukh';

interface ScoreDraft {
  label: string;
  weight: string;
  score: string;
}

const UNI = {
  bg: '#0b0e16',
  surface: '#101420',
  card: '#131824',
  cardElevated: '#171d2c',
  input: '#0c1019',
  line: 'rgba(255, 255, 255, 0.08)',
  lineStrong: 'rgba(255, 255, 255, 0.14)',
  ink: '#f3f1ec',
  inkSoft: '#d7d3c8',
  muted: '#8d96ab',
  gold: '#d4a84b',
  goldBright: '#e7c16e',
  goldSoft: 'rgba(212, 168, 75, 0.13)',
  goldBorder: 'rgba(212, 168, 75, 0.34)',
  sapphire: '#60a5fa',
  sapphireSoft: 'rgba(96, 165, 250, 0.12)',
  sapphireBorder: 'rgba(96, 165, 250, 0.34)',
  ok: '#34d399',
  okSoft: 'rgba(52, 211, 153, 0.12)',
  okBorder: 'rgba(52, 211, 153, 0.32)',
  crimson: '#f87171',
  crimsonSoft: 'rgba(248, 113, 113, 0.12)',
  crimsonBorder: 'rgba(248, 113, 113, 0.34)',
};

const UNI_TABS: Array<{ id: UniTab; label: string }> = [
  { id: 'schedule', label: 'Schedule' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'grades', label: 'Grades' },
  { id: 'beyond', label: 'Beyond' },
];

const UNI_DAYS: UniDay[] = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];

const DAY_TO_JS_WEEKDAY: Record<UniDay, number> = {
  Sat: 6,
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
};

const JS_WEEKDAY_TO_UNI_DAY: Partial<Record<number, UniDay>> = {
  6: 'Sat',
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
};

const WEEKDAY_SUN_SAT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const CLASS_KIND_META: Record<
  UniTimetableSlot['kind'],
  { label: string; color: string; bg: string; border: string }
> = {
  lecture: {
    label: 'Lecture',
    color: UNI.sapphire,
    bg: UNI.sapphireSoft,
    border: UNI.sapphireBorder,
  },
  lab: {
    label: 'Lab',
    color: UNI.goldBright,
    bg: UNI.goldSoft,
    border: UNI.goldBorder,
  },
  tutorial: {
    label: 'Tutorial',
    color: UNI.inkSoft,
    bg: 'rgba(255, 255, 255, 0.06)',
    border: UNI.lineStrong,
  },
};

const DEADLINE_KIND_OPTIONS: Array<{ id: UniDeadlineKind; label: string }> = [
  { id: 'exam', label: 'Exam' },
  { id: 'worksheet', label: 'Worksheet' },
  { id: 'project', label: 'Project' },
  { id: 'homework', label: 'Homework' },
  { id: 'announcement', label: 'Announcement' },
  { id: 'event', label: 'Event' },
];

const DEADLINE_KIND_META: Record<
  UniDeadlineKind,
  { label: string; color: string; bg: string; border: string }
> = {
  exam: {
    label: 'Exam',
    color: UNI.crimson,
    bg: UNI.crimsonSoft,
    border: UNI.crimsonBorder,
  },
  worksheet: {
    label: 'Worksheet',
    color: UNI.sapphire,
    bg: UNI.sapphireSoft,
    border: UNI.sapphireBorder,
  },
  project: {
    label: 'Project',
    color: UNI.goldBright,
    bg: UNI.goldSoft,
    border: UNI.goldBorder,
  },
  homework: {
    label: 'Homework',
    color: UNI.sapphire,
    bg: UNI.sapphireSoft,
    border: UNI.sapphireBorder,
  },
  announcement: {
    label: 'Notice',
    color: UNI.inkSoft,
    bg: 'rgba(255, 255, 255, 0.06)',
    border: UNI.lineStrong,
  },
  event: {
    label: 'Event',
    color: UNI.ok,
    bg: UNI.okSoft,
    border: UNI.okBorder,
  },
};

const UKH_CAT_META: Record<
  UkhCalendarEntry['category'],
  { label: string; color: string; bg: string; border: string }
> = {
  exam: {
    label: 'UKH Exam',
    color: UNI.crimson,
    bg: UNI.crimsonSoft,
    border: UNI.crimsonBorder,
  },
  academic: {
    label: 'UKH Academic',
    color: UNI.sapphire,
    bg: UNI.sapphireSoft,
    border: UNI.sapphireBorder,
  },
  results: {
    label: 'UKH Results',
    color: UNI.goldBright,
    bg: UNI.goldSoft,
    border: UNI.goldBorder,
  },
  holiday: {
    label: 'UKH Holiday',
    color: UNI.ok,
    bg: UNI.okSoft,
    border: UNI.okBorder,
  },
};

const SCORE_LABEL_PRESETS = ['Quiz', 'Worksheet', 'Midterm', 'Final'];

const PROJECT_STATUS_META: Record<
  UniProjectStatus,
  { label: string; color: string; bg: string; border: string }
> = {
  planned: {
    label: 'Planned',
    color: UNI.muted,
    bg: 'rgba(255, 255, 255, 0.04)',
    border: UNI.lineStrong,
  },
  building: {
    label: 'Building',
    color: UNI.sapphire,
    bg: UNI.sapphireSoft,
    border: UNI.sapphireBorder,
  },
  shipped: {
    label: 'Shipped',
    color: UNI.ok,
    bg: UNI.okSoft,
    border: UNI.okBorder,
  },
};

const EMPTY_MODULE_RECORD: UniModuleRecord = {
  items: [],
  attended: 0,
  missed: 0,
};

const cardStyle: React.CSSProperties = {
  background: UNI.card,
  border: `1px solid ${UNI.line}`,
  borderRadius: 16,
  padding: 14,
  display: 'flex',
  flexDirection: 'column',
  gap: 11,
  minWidth: 0,
  boxSizing: 'border-box',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  minWidth: 0,
  minHeight: 44,
  padding: '9px 11px',
  borderRadius: 10,
  background: UNI.input,
  border: `1px solid ${UNI.lineStrong}`,
  color: UNI.ink,
  fontSize: 13.5,
  outline: 'none',
  boxSizing: 'border-box',
};

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateParts(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split('-').map(Number);
  return {
    year: Number.isFinite(y) && y > 0 ? y : 2026,
    month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 1,
    day: Number.isFinite(d) && d >= 1 && d <= 31 ? d : 1,
  };
}

function diffDays(fromKey: string, toKey: string): number {
  const a = parseDateParts(fromKey);
  const b = parseDateParts(toKey);
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86400000);
}

function formatShortDate(dateKey: string): string {
  const { year, month, day } = parseDateParts(dateKey);
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatFullDate(dateKey: string): string {
  const { year, month, day } = parseDateParts(dateKey);
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatMonthTitle(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

function toHHMM(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

function formatDurationMinutes(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const r = safe % 60;
  return r === 0 ? `${h}h` : `${h}h ${r}m`;
}

function getDefaultUniDay(): UniDay {
  return JS_WEEKDAY_TO_UNI_DAY[new Date().getDay()] ?? 'Sat';
}

function getUkhEventsForDate(dateKey: string): UkhCalendarEntry[] {
  return UKH_ACADEMIC_CALENDAR_2026_2027.filter((entry) => {
    const end = entry.endDate ?? entry.date;
    return dateKey >= entry.date && dateKey <= end;
  });
}

function computeModuleStats(record: UniModuleRecord): {
  totalWeight: number;
  earnedPoints: number;
  weightedPct: number | null;
} {
  if (record.items.length === 0) {
    return { totalWeight: 0, earnedPoints: 0, weightedPct: null };
  }
  let totalWeight = 0;
  let earnedPoints = 0;
  for (const item of record.items) {
    const w = clampNumber(item.weight, 0, 100, 0);
    const s = clampNumber(item.score, 0, 100, 0);
    totalWeight += w;
    earnedPoints += (s * w) / 100;
  }
  const weightedPct = totalWeight > 0 ? (earnedPoints / totalWeight) * 100 : null;
  return { totalWeight, earnedPoints, weightedPct };
}

function formatTargetPredictor(
  targetPct: number,
  earnedPoints: number,
  remainingWeight: number
): { text: string; tone: 'ok' | 'gold' | 'crimson' } {
  if (remainingWeight <= 0) {
    return {
      text: earnedPoints >= targetPct ? 'Reached' : 'Closed',
      tone: earnedPoints >= targetPct ? 'ok' : 'crimson',
    };
  }
  const needed = ((targetPct - earnedPoints) / remainingWeight) * 100;
  if (needed <= 0) {
    return { text: 'Secured (0%)', tone: 'ok' };
  }
  if (needed > 100) {
    const maxPossible = earnedPoints + remainingWeight;
    return { text: `Max ${maxPossible.toFixed(1)}%`, tone: 'crimson' };
  }
  return {
    text: `${needed.toFixed(1)}% avg`,
    tone: needed >= 85 ? 'gold' : 'ok',
  };
}

function computeNextClassInfo(
  timetable: UniTimetableSlot[],
  nowTick: number
): { slot: UniTimetableSlot; statusLabel: string; isLive: boolean } | null {
  if (timetable.length === 0) return null;
  const nowDate = new Date(nowTick);
  const nowHHMM = toHHMM(nowDate);
  const nowMins = hhmmToMinutes(nowHHMM);

  for (let offset = 0; offset < 7; offset += 1) {
    const candidate = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() + offset
    );
    const jsDay = candidate.getDay();
    const uniDay = UNI_DAYS.find((d) => DAY_TO_JS_WEEKDAY[d] === jsDay);
    if (!uniDay) continue;

    const daySlots = timetable
      .filter((s) => s.day === uniDay)
      .slice()
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    if (daySlots.length === 0) continue;

    if (offset === 0) {
      const ongoing = daySlots.find((s) => s.startTime <= nowHHMM && s.endTime > nowHHMM);
      if (ongoing) {
        const minsLeft = Math.max(1, hhmmToMinutes(ongoing.endTime) - nowMins);
        return {
          slot: ongoing,
          statusLabel: `In Progress · ${formatDurationMinutes(minsLeft)} left`,
          isLive: true,
        };
      }
      const laterToday = daySlots.find((s) => s.startTime > nowHHMM);
      if (laterToday) {
        const minsUntil = Math.max(1, hhmmToMinutes(laterToday.startTime) - nowMins);
        return {
          slot: laterToday,
          statusLabel: `Today · in ${formatDurationMinutes(minsUntil)}`,
          isLive: false,
        };
      }
    } else {
      const firstSlot = daySlots[0];
      return {
        slot: firstSlot,
        statusLabel:
          offset === 1 ? `Tomorrow · ${firstSlot.startTime}` : `${uniDay} · ${firstSlot.startTime}`,
        isLive: false,
      };
    }
  }
  return null;
}

export const UniversityPanel: React.FC<UniversityPanelProps> = ({
  university,
  onUpdateUniversity,
  onClose,
}) => {
  const scrollBodyRef = useRef<HTMLDivElement>(null);

  const [tab, setTab] = useState<UniTab>('schedule');
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const todayKey = useMemo(() => toDateKey(new Date(nowTick)), [nowTick]);

  const termModules = useMemo(
    () => getModulesForTerm(university.currentYear, university.currentSemester),
    [university.currentYear, university.currentSemester]
  );

  /* ============================================================================
     TAB 1 STATE: SCHEDULE
     ============================================================================ */
  const [selectedDay, setSelectedDay] = useState<UniDay>(getDefaultUniDay);
  const [showAddClass, setShowAddClass] = useState(false);
  const [classDayDraft, setClassDayDraft] = useState<UniDay>(getDefaultUniDay);
  const [classStartDraft, setClassStartDraft] = useState('09:00');
  const [classEndDraft, setClassEndDraft] = useState('10:30');
  const [classModuleChoice, setClassModuleChoice] = useState<string>(
    () => termModules[0]?.title ?? '__custom__'
  );
  const [classCustomModule, setClassCustomModule] = useState('');
  const [classRoomDraft, setClassRoomDraft] = useState('');
  const [classKindDraft, setClassKindDraft] = useState<UniTimetableSlot['kind']>('lecture');
  const [classError, setClassError] = useState<string | null>(null);

  /* ============================================================================
     TAB 2 STATE: CALENDAR
     ============================================================================ */
  const [calMonth, setCalMonth] = useState<{ year: number; month: number }>(() => {
    const parts = parseDateParts(toDateKey(new Date()));
    return { year: parts.year, month: parts.month - 1 };
  });
  const [selectedCalDate, setSelectedCalDate] = useState<string>(() => toDateKey(new Date()));
  const [calFilter, setCalFilter] = useState<CalendarFilter>('all');
  const [showAddDeadline, setShowAddDeadline] = useState(false);
  const [dlTitleDraft, setDlTitleDraft] = useState('');
  const [dlKindDraft, setDlKindDraft] = useState<UniDeadlineKind>('exam');
  const [dlDateDraft, setDlDateDraft] = useState<string>(() => toDateKey(new Date()));
  const [dlTimeDraft, setDlTimeDraft] = useState('');
  const [dlModuleChoice, setDlModuleChoice] = useState<string>('');
  const [dlCustomModule, setDlCustomModule] = useState('');
  const [dlNotesDraft, setDlNotesDraft] = useState('');

  /* ============================================================================
     TAB 3 STATE: GRADES & ATTENDANCE
     ============================================================================ */
  const [expandedModuleIds, setExpandedModuleIds] = useState<Record<string, boolean>>(() =>
    termModules[0] ? { [termModules[0].id]: true } : {}
  );
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, ScoreDraft>>({});

  /* ============================================================================
     TAB 4 STATE: BEYOND (BOOSTERS + AI SECOPS + PORTFOLIO)
     ============================================================================ */
  const [showAllBoosters, setShowAllBoosters] = useState(false);
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>(() => {
    const completedSet = new Set(university.completedResourceIds);
    const firstOpen = AI_SECOPS_ROADMAP.find((st) =>
      st.resources.some((r) => !completedSet.has(r.id))
    );
    const openId = firstOpen?.id ?? AI_SECOPS_ROADMAP[0]?.id;
    return openId ? { [openId]: true } : {};
  });

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const idx = UNI_TABS.findIndex((t) => t.id === tab);
    const nextIdx =
      e.key === 'ArrowRight'
        ? (idx + 1) % UNI_TABS.length
        : (idx - 1 + UNI_TABS.length) % UNI_TABS.length;
    setTab(UNI_TABS[nextIdx].id);
  };

  /* ============================================================================
     SCHEDULE DERIVED DATA & HANDLERS
     ============================================================================ */
  const nextClassInfo = useMemo(
    () => computeNextClassInfo(university.timetable, nowTick),
    [university.timetable, nowTick]
  );

  const upcomingFeed = useMemo(() => {
    type FeedItem = {
      id: string;
      date: string;
      endDate?: string;
      sortDate: string;
      title: string;
      source: 'personal' | 'ukh';
      kindLabel: string;
      color: string;
      bg: string;
      border: string;
      isExam: boolean;
      daysAway: number;
      time?: string;
    };

    const items: FeedItem[] = [];

    for (const dl of university.deadlines) {
      if (dl.completed || dl.date < todayKey) continue;
      const meta = DEADLINE_KIND_META[dl.kind];
      items.push({
        id: dl.id,
        date: dl.date,
        sortDate: dl.date,
        title: dl.title,
        source: 'personal',
        kindLabel: meta.label,
        color: meta.color,
        bg: meta.bg,
        border: meta.border,
        isExam: dl.kind === 'exam',
        daysAway: diffDays(todayKey, dl.date),
        time: dl.time,
      });
    }

    for (const entry of UKH_ACADEMIC_CALENDAR_2026_2027) {
      const end = entry.endDate ?? entry.date;
      if (end < todayKey) continue;
      const effectiveDate = entry.date < todayKey ? todayKey : entry.date;
      const meta = UKH_CAT_META[entry.category];
      items.push({
        id: entry.id,
        date: entry.date,
        endDate: entry.endDate,
        sortDate: effectiveDate,
        title: entry.title,
        source: 'ukh',
        kindLabel: meta.label,
        color: meta.color,
        bg: meta.bg,
        border: meta.border,
        isExam: entry.category === 'exam',
        daysAway: diffDays(todayKey, effectiveDate),
      });
    }

    items.sort((a, b) => {
      if (a.sortDate !== b.sortDate) return a.sortDate.localeCompare(b.sortDate);
      if (a.isExam !== b.isExam) return a.isExam ? -1 : 1;
      return a.title.localeCompare(b.title);
    });

    return items;
  }, [university.deadlines, todayKey]);

  const nextExamOrDeadline = useMemo(() => {
    const prioritized = upcomingFeed.find(
      (item) => item.source === 'personal' || item.kindLabel !== 'UKH Holiday'
    );
    return prioritized ?? upcomingFeed[0] ?? null;
  }, [upcomingFeed]);

  const upcomingWeekStrip = useMemo(() => {
    const withinSeven = upcomingFeed.filter((item) => item.daysAway <= 7);
    const list = withinSeven.length > 0 ? withinSeven.slice(0, 3) : upcomingFeed.slice(0, 3);
    return {
      hasThisWeek: withinSeven.length > 0,
      items: list,
    };
  }, [upcomingFeed]);

  const selectedDayClasses = useMemo(
    () =>
      university.timetable
        .filter((slot) => slot.day === selectedDay)
        .slice()
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [university.timetable, selectedDay]
  );

  const dayCounts = useMemo(() => {
    const map: Record<UniDay, number> = { Sat: 0, Sun: 0, Mon: 0, Tue: 0, Wed: 0, Thu: 0 };
    for (const slot of university.timetable) {
      map[slot.day] = (map[slot.day] ?? 0) + 1;
    }
    return map;
  }, [university.timetable]);

  const openAddClassForm = (dayOverride?: UniDay) => {
    const defaultDay = dayOverride ?? selectedDay;
    setClassDayDraft(defaultDay);
    setClassModuleChoice(termModules[0]?.title ?? '__custom__');
    setClassCustomModule('');
    setClassError(null);
    setShowAddClass(true);
  };

  const handleSaveClass = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedTitle =
      classModuleChoice === '__custom__' ? classCustomModule.trim() : classModuleChoice.trim();
    if (!resolvedTitle) {
      setClassError('Enter a module title.');
      return;
    }
    if (classEndDraft <= classStartDraft) {
      setClassError('End time must be after start time.');
      return;
    }
    const newSlot: UniTimetableSlot = {
      id: newId('cls'),
      day: classDayDraft,
      startTime: classStartDraft,
      endTime: classEndDraft,
      moduleTitle: resolvedTitle,
      room: classRoomDraft.trim() || 'Campus',
      kind: classKindDraft,
    };
    onUpdateUniversity((prev) => ({
      ...prev,
      timetable: [...prev.timetable, newSlot],
    }));
    setSelectedDay(classDayDraft);
    setClassRoomDraft('');
    setClassCustomModule('');
    setClassError(null);
    setShowAddClass(false);
  };

  const handleDeleteClass = (slotId: string) => {
    onUpdateUniversity((prev) => ({
      ...prev,
      timetable: prev.timetable.filter((s) => s.id !== slotId),
    }));
  };

  /* ============================================================================
     CALENDAR DERIVED DATA & HANDLERS
     ============================================================================ */
  const calendarGridDays = useMemo(() => {
    const { year, month } = calMonth;
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{
      dateKey: string;
      dayNum: number;
      hasExam: boolean;
      hasTaskOrAcademic: boolean;
      hasHolidayOrResults: boolean;
    } | null> = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push(null);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const ukhOnDay = getUkhEventsForDate(dateKey);
      const personalOnDay = university.deadlines.filter((d) => d.date === dateKey);

      const hasExam =
        ukhOnDay.some((u) => u.category === 'exam') ||
        personalOnDay.some((p) => p.kind === 'exam');
      const hasTaskOrAcademic =
        ukhOnDay.some((u) => u.category === 'academic') ||
        personalOnDay.some((p) => p.kind !== 'exam');
      const hasHolidayOrResults = ukhOnDay.some(
        (u) => u.category === 'holiday' || u.category === 'results'
      );

      cells.push({
        dateKey,
        dayNum: day,
        hasExam,
        hasTaskOrAcademic,
        hasHolidayOrResults,
      });
    }

    return cells;
  }, [calMonth, university.deadlines]);

  const selectedDateUkhEvents = useMemo(
    () => getUkhEventsForDate(selectedCalDate),
    [selectedCalDate]
  );

  const selectedDateDeadlines = useMemo(
    () =>
      university.deadlines
        .filter((d) => d.date === selectedCalDate)
        .slice()
        .sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99')),
    [university.deadlines, selectedCalDate]
  );

  const filteredCalendarFeed = useMemo(() => {
    type CalFeedEntry =
      | {
          uid: string;
          source: 'personal';
          sortDate: string;
          deadline: UniDeadline;
        }
      | {
          uid: string;
          source: 'ukh';
          sortDate: string;
          ukh: UkhCalendarEntry;
        };

    const entries: CalFeedEntry[] = [];

    if (calFilter === 'all' || calFilter === 'exams' || calFilter === 'tasks') {
      for (const dl of university.deadlines) {
        if (dl.date < todayKey && dl.completed) continue;
        if (calFilter === 'exams' && dl.kind !== 'exam') continue;
        if (calFilter === 'tasks' && dl.kind === 'exam') continue;
        entries.push({
          uid: `p-${dl.id}`,
          source: 'personal',
          sortDate: dl.date,
          deadline: dl,
        });
      }
    }

    if (calFilter === 'all' || calFilter === 'exams' || calFilter === 'ukh') {
      for (const ukh of UKH_ACADEMIC_CALENDAR_2026_2027) {
        const end = ukh.endDate ?? ukh.date;
        if (end < todayKey) continue;
        if (calFilter === 'exams' && ukh.category !== 'exam') continue;
        entries.push({
          uid: `u-${ukh.id}`,
          source: 'ukh',
          sortDate: ukh.date < todayKey ? todayKey : ukh.date,
          ukh,
        });
      }
    }

    entries.sort((a, b) => a.sortDate.localeCompare(b.sortDate));
    return entries;
  }, [calFilter, university.deadlines, todayKey]);

  const jumpCalendarToDate = (dateKey: string) => {
    const parts = parseDateParts(dateKey);
    setCalMonth({ year: parts.year, month: parts.month - 1 });
    setSelectedCalDate(dateKey);
  };

  const shiftMonth = (delta: number) => {
    setCalMonth((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const openAddDeadlineForm = (dateOverride?: string) => {
    setDlDateDraft(dateOverride ?? selectedCalDate);
    setDlTitleDraft('');
    setDlTimeDraft('');
    setDlModuleChoice('');
    setDlCustomModule('');
    setDlNotesDraft('');
    setShowAddDeadline(true);
  };

  const handleSaveDeadline = (e: React.FormEvent) => {
    e.preventDefault();
    const title = dlTitleDraft.trim();
    if (!title || !dlDateDraft) return;
    const modTitle =
      dlModuleChoice === '__custom__'
        ? dlCustomModule.trim()
        : dlModuleChoice.trim();

    const item: UniDeadline = {
      id: newId('dl'),
      title,
      date: dlDateDraft,
      time: dlTimeDraft.trim() || undefined,
      moduleTitle: modTitle || undefined,
      kind: dlKindDraft,
      completed: false,
      notes: dlNotesDraft.trim() || undefined,
    };

    onUpdateUniversity((prev) => ({
      ...prev,
      deadlines: [item, ...prev.deadlines],
    }));

    jumpCalendarToDate(dlDateDraft);
    setShowAddDeadline(false);
    setDlTitleDraft('');
    setDlNotesDraft('');
  };

  const handleToggleDeadline = (id: string) => {
    onUpdateUniversity((prev) => ({
      ...prev,
      deadlines: prev.deadlines.map((d) =>
        d.id === id ? { ...d, completed: !d.completed } : d
      ),
    }));
  };

  const handleDeleteDeadline = (id: string) => {
    onUpdateUniversity((prev) => ({
      ...prev,
      deadlines: prev.deadlines.filter((d) => d.id !== id),
    }));
  };

  /* ============================================================================
     GRADES & ATTENDANCE DERIVED DATA & HANDLERS
     ============================================================================ */
  const termSummary = useMemo(() => {
    const moduleAverages: number[] = [];
    let totalAttended = 0;
    let totalMissed = 0;

    for (const mod of termModules) {
      const rec = university.moduleRecords[mod.id] ?? EMPTY_MODULE_RECORD;
      const stats = computeModuleStats(rec);
      if (stats.weightedPct !== null) {
        moduleAverages.push(stats.weightedPct);
      }
      totalAttended += Math.max(0, rec.attended);
      totalMissed += Math.max(0, rec.missed);
    }

    const termAvg =
      moduleAverages.length > 0
        ? moduleAverages.reduce((sum, v) => sum + v, 0) / moduleAverages.length
        : null;

    const totalSessions = totalAttended + totalMissed;
    const termAttendancePct =
      totalSessions > 0 ? Math.round((totalAttended / totalSessions) * 100) : null;

    return {
      termAvg,
      gradedCount: moduleAverages.length,
      totalModules: termModules.length,
      termAttendancePct,
      band: termAvg !== null ? getUkhGradeBand(termAvg) : null,
      yearWeightPct: Math.round(UKH_YEAR_WEIGHTS[university.currentYear] * 100),
    };
  }, [termModules, university.moduleRecords, university.currentYear]);

  const handleSelectYear = (year: (typeof UKH_YEAR_ORDER)[number]) => {
    onUpdateUniversity((prev) => ({ ...prev, currentYear: year }));
  };

  const handleSelectSemester = (semester: 1 | 2) => {
    onUpdateUniversity((prev) => ({ ...prev, currentSemester: semester }));
  };

  const getDraft = (moduleId: string): ScoreDraft =>
    scoreDrafts[moduleId] ?? { label: '', weight: '', score: '' };

  const patchDraft = (moduleId: string, patch: Partial<ScoreDraft>) => {
    setScoreDrafts((prev) => ({
      ...prev,
      [moduleId]: { ...(prev[moduleId] ?? { label: '', weight: '', score: '' }), ...patch },
    }));
  };

  const handleAddScoreItem = (e: React.FormEvent, moduleId: string) => {
    e.preventDefault();
    const draft = getDraft(moduleId);
    const label = draft.label.trim() || 'Assessment';
    const weightVal = parseFloat(draft.weight);
    const scoreVal = parseFloat(draft.score);
    if (!Number.isFinite(weightVal) || !Number.isFinite(scoreVal)) return;

    const newItem: UniGradeItem = {
      id: newId('grd'),
      label,
      weight: clampNumber(weightVal, 1, 100, 10),
      score: clampNumber(scoreVal, 0, 100, 0),
    };

    onUpdateUniversity((prev) => {
      const current = prev.moduleRecords[moduleId] ?? EMPTY_MODULE_RECORD;
      return {
        ...prev,
        moduleRecords: {
          ...prev.moduleRecords,
          [moduleId]: {
            ...current,
            items: [...current.items, newItem],
          },
        },
      };
    });

    setScoreDrafts((prev) => ({
      ...prev,
      [moduleId]: { label: '', weight: '', score: '' },
    }));
  };

  const handleDeleteScoreItem = (moduleId: string, itemId: string) => {
    onUpdateUniversity((prev) => {
      const current = prev.moduleRecords[moduleId] ?? EMPTY_MODULE_RECORD;
      return {
        ...prev,
        moduleRecords: {
          ...prev.moduleRecords,
          [moduleId]: {
            ...current,
            items: current.items.filter((it) => it.id !== itemId),
          },
        },
      };
    });
  };

  const handleUpdateAttendance = (
    moduleId: string,
    field: 'attended' | 'missed',
    delta: number
  ) => {
    onUpdateUniversity((prev) => {
      const current = prev.moduleRecords[moduleId] ?? EMPTY_MODULE_RECORD;
      const nextVal = Math.max(0, (current[field] ?? 0) + delta);
      return {
        ...prev,
        moduleRecords: {
          ...prev.moduleRecords,
          [moduleId]: {
            ...current,
            [field]: nextVal,
          },
        },
      };
    });
  };

  /* ============================================================================
     BEYOND DERIVED DATA & HANDLERS
     ============================================================================ */
  const completedResourceSet = useMemo(
    () => new Set(university.completedResourceIds),
    [university.completedResourceIds]
  );

  const termModuleTitleSet = useMemo(
    () => new Set(termModules.map((m) => m.title)),
    [termModules]
  );

  const matchedBoosters = useMemo(
    () =>
      UNI_SUBJECT_BOOSTERS.filter((b) =>
        b.matchedTopics.some((topic) => termModuleTitleSet.has(topic))
      ),
    [termModuleTitleSet]
  );

  const visibleBoosters = showAllBoosters ? UNI_SUBJECT_BOOSTERS : matchedBoosters;

  const secOpsStats = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const stage of AI_SECOPS_ROADMAP) {
      for (const res of stage.resources) {
        total += 1;
        if (completedResourceSet.has(res.id)) done += 1;
      }
    }
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, pct };
  }, [completedResourceSet]);

  const shippedProjectsCount = useMemo(
    () =>
      AI_SECOPS_PORTFOLIO_PROJECTS.filter(
        (p) => university.projectStatuses[p.id] === 'shipped'
      ).length,
    [university.projectStatuses]
  );

  const toggleResourceCompleted = (resourceId: string) => {
    onUpdateUniversity((prev) => {
      const exists = prev.completedResourceIds.includes(resourceId);
      return {
        ...prev,
        completedResourceIds: exists
          ? prev.completedResourceIds.filter((id) => id !== resourceId)
          : [...prev.completedResourceIds, resourceId],
      };
    });
  };

  const cycleProjectStatus = (projectId: string) => {
    onUpdateUniversity((prev) => {
      const current: UniProjectStatus = prev.projectStatuses[projectId] ?? 'planned';
      const next: UniProjectStatus =
        current === 'planned' ? 'building' : current === 'building' ? 'shipped' : 'planned';
      return {
        ...prev,
        projectStatuses: {
          ...prev.projectStatuses,
          [projectId]: next,
        },
      };
    });
  };

  /* SVG Ring geometry for AI SecOps */
  const ringRadius = 22;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (secOpsStats.pct / 100) * ringCircumference;

  return (
    <div
      className="caliber-app th-cal-app"
      style={{
        background: UNI.bg,
        color: UNI.ink,
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        overflow: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      {/* Top Academic Header + 4-Tab Bar */}
      <div
        style={{
          background:
            'linear-gradient(180deg, rgba(212, 168, 75, 0.11) 0%, rgba(11, 14, 22, 0) 100%)',
          borderBottom: `1px solid ${UNI.line}`,
          flexShrink: 0,
        }}
      >
        <header
          className="th-header"
          style={{
            background: 'transparent',
            borderBottom: 'none',
            padding: '10px 14px 8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexShrink: 0,
          }}
        >
          <div className="th-header-left" style={{ minWidth: 0 }}>
            <div
              className="th-eyebrow"
              style={{
                color: UNI.gold,
                letterSpacing: '0.09em',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <GraduationCap size={12} aria-hidden="true" />
              <span>UKH · BSc CS &amp; AI + SECOPS</span>
            </div>
            <h2
              className="th-date-title"
              style={{
                color: UNI.ink,
                letterSpacing: '-0.02em',
                fontSize: 18.5,
              }}
            >
              University Hub
            </h2>
          </div>

          <div className="th-header-right">
            <button
              type="button"
              onClick={() => setTab('grades')}
              aria-label={`Current term ${university.currentYear} Semester ${university.currentSemester}. Tap to view grades.`}
              style={{
                minHeight: 44,
                padding: '0 12px',
                borderRadius: 999,
                background: UNI.card,
                border: `1px solid ${UNI.goldBorder}`,
                color: UNI.goldBright,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 700,
                flexShrink: 0,
                whiteSpace: 'nowrap',
              }}
            >
              <span className="mono">
                {university.currentYear} · S{university.currentSemester}
              </span>
            </button>

            {onClose && (
              <button
                type="button"
                className="cal-circle-btn th-close-btn"
                aria-label="Close University Hub"
                onClick={onClose}
                style={{
                  width: 44,
                  height: 44,
                  minWidth: 44,
                  minHeight: 44,
                  background: UNI.card,
                  border: `1px solid ${UNI.lineStrong}`,
                  color: UNI.ink,
                }}
              >
                <X size={17} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {/* 4-Tab Segmented Switcher */}
        <div style={{ padding: '2px 14px 10px', flexShrink: 0 }}>
          <div
            role="tablist"
            aria-label="University Hub sections"
            onKeyDown={handleTabKeyDown}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 4,
              padding: 4,
              borderRadius: 12,
              background: UNI.surface,
              border: `1px solid ${UNI.line}`,
            }}
          >
            {UNI_TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setTab(item.id);
                    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  style={{
                    minHeight: 44,
                    minWidth: 0,
                    padding: '6px 4px',
                    borderRadius: 9,
                    background: active ? UNI.goldSoft : 'transparent',
                    border: active
                      ? `1px solid ${UNI.goldBorder}`
                      : '1px solid transparent',
                    color: active ? UNI.goldBright : UNI.muted,
                    fontSize: 12.5,
                    fontWeight: active ? 700 : 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    transition:
                      'background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease',
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scrollable Main Region */}
      <div
        ref={scrollBodyRef}
        className="cal-scroll-body th-scroll"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '12px 14px calc(28px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          boxSizing: 'border-box',
        }}
      >
        {/* ================================================================
            TAB 1: SCHEDULE (TIMETABLE + LIVE COUNTDOWN)
           ================================================================ */}
        {tab === 'schedule' && (
          <>
            {/* Tarteel-Style Next Class + Exam/Deadline Hero Card */}
            <section
              aria-label="Next class and upcoming deadline"
              style={{
                ...cardStyle,
                padding: 15,
                background:
                  'linear-gradient(165deg, rgba(212, 168, 75, 0.12) 0%, #171d2c 46%, #131824 100%)',
                borderColor: UNI.goldBorder,
                gap: 12,
              }}
            >
              {/* Next Class Section */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    className="mono"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      color: UNI.gold,
                    }}
                  >
                    NEXT CLASS
                  </span>

                  {nextClassInfo && (
                    <span
                      className="mono"
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: 999,
                        color: nextClassInfo.isLive ? UNI.ok : UNI.sapphire,
                        background: nextClassInfo.isLive ? UNI.okSoft : UNI.sapphireSoft,
                        border: `1px solid ${
                          nextClassInfo.isLive ? UNI.okBorder : UNI.sapphireBorder
                        }`,
                      }}
                    >
                      {nextClassInfo.statusLabel}
                    </span>
                  )}
                </div>

                {nextClassInfo ? (
                  <>
                    <div
                      style={{
                        fontSize: 18,
                        fontWeight: 700,
                        color: UNI.ink,
                        lineHeight: 1.25,
                        letterSpacing: '-0.015em',
                        wordBreak: 'break-word',
                      }}
                    >
                      {nextClassInfo.slot.moduleTitle}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 12.5,
                        color: UNI.inkSoft,
                      }}
                    >
                      <span
                        className="mono"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      >
                        <Clock size={13} color={UNI.gold} aria-hidden="true" />
                        {nextClassInfo.slot.day} · {nextClassInfo.slot.startTime}–
                        {nextClassInfo.slot.endTime}
                      </span>
                      <span style={{ color: UNI.muted }}>·</span>
                      <span>{nextClassInfo.slot.room}</span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 999,
                          color: CLASS_KIND_META[nextClassInfo.slot.kind].color,
                          background: CLASS_KIND_META[nextClassInfo.slot.kind].bg,
                          border: `1px solid ${CLASS_KIND_META[nextClassInfo.slot.kind].border}`,
                        }}
                      >
                        {CLASS_KIND_META[nextClassInfo.slot.kind].label}
                      </span>
                    </div>
                  </>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 15.5, fontWeight: 700, color: UNI.ink }}>
                        Add your UKH timetable
                      </div>
                      <div style={{ fontSize: 12.5, color: UNI.muted, marginTop: 2 }}>
                        Sat–Thu lectures, labs, and rooms appear live here.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAddClassForm(selectedDay)}
                      style={{
                        minHeight: 44,
                        padding: '0 14px',
                        borderRadius: 10,
                        background: UNI.goldSoft,
                        border: `1px solid ${UNI.goldBorder}`,
                        color: UNI.goldBright,
                        fontSize: 13,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        flexShrink: 0,
                      }}
                    >
                      <Plus size={15} aria-hidden="true" />
                      <span>Add Class</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Hairline Divider */}
              <div style={{ height: 1, background: UNI.line }} />

              {/* Next Exam / Deadline Countdown Strip */}
              <div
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
                    className="mono"
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      color: UNI.muted,
                    }}
                  >
                    NEXT EXAM / DEADLINE
                  </div>
                  {nextExamOrDeadline ? (
                    <div
                      style={{
                        marginTop: 2,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13.5,
                          fontWeight: 600,
                          color: UNI.ink,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {nextExamOrDeadline.title}
                      </span>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: 999,
                          color: nextExamOrDeadline.color,
                          background: nextExamOrDeadline.bg,
                          border: `1px solid ${nextExamOrDeadline.border}`,
                        }}
                      >
                        {nextExamOrDeadline.kindLabel}
                      </span>
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: UNI.muted, marginTop: 2 }}>
                      No upcoming exams or deadlines
                    </div>
                  )}
                </div>

                {nextExamOrDeadline && (
                  <button
                    type="button"
                    onClick={() => {
                      jumpCalendarToDate(nextExamOrDeadline.sortDate);
                      setTab('calendar');
                    }}
                    aria-label={`View ${nextExamOrDeadline.title} in Calendar`}
                    style={{
                      minHeight: 44,
                      minWidth: 64,
                      padding: '4px 12px',
                      borderRadius: 12,
                      background: nextExamOrDeadline.bg,
                      border: `1px solid ${nextExamOrDeadline.border}`,
                      color: nextExamOrDeadline.color,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <span className="mono" style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.1 }}>
                      {nextExamOrDeadline.daysAway === 0
                        ? 'TODAY'
                        : `${nextExamOrDeadline.daysAway}d`}
                    </span>
                    <span className="mono" style={{ fontSize: 10, opacity: 0.9 }}>
                      {formatShortDate(nextExamOrDeadline.sortDate)}
                    </span>
                  </button>
                )}
              </div>
            </section>

            {/* Sat–Thu Day Selector Pills */}
            <div
              role="group"
              aria-label="Timetable weekday"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
                gap: 5,
              }}
            >
              {UNI_DAYS.map((day) => {
                const active = selectedDay === day;
                const count = dayCounts[day] ?? 0;
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedDay(day)}
                    style={{
                      minHeight: 44,
                      minWidth: 0,
                      borderRadius: 12,
                      background: active ? UNI.goldSoft : UNI.card,
                      border: `1px solid ${active ? UNI.goldBorder : UNI.line}`,
                      color: active ? UNI.goldBright : UNI.inkSoft,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 2,
                      padding: '4px 2px',
                      fontSize: 12.5,
                      fontWeight: active ? 700 : 600,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span>{day}</span>
                    <span
                      style={{
                        width: 5,
                        height: 5,
                        borderRadius: '50%',
                        background:
                          count > 0
                            ? active
                              ? UNI.goldBright
                              : UNI.sapphire
                            : 'rgba(255,255,255,0.12)',
                      }}
                    />
                  </button>
                );
              })}
            </div>

            {/* Selected Day Timetable Card */}
            <section style={cardStyle} aria-label={`${selectedDay} classes`}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: UNI.ink }}>
                    {selectedDay} Classes
                  </div>
                  <div className="mono" style={{ fontSize: 11.5, color: UNI.muted }}>
                    {selectedDayClasses.length === 0
                      ? 'Open study day'
                      : `${selectedDayClasses.length} session${
                          selectedDayClasses.length === 1 ? '' : 's'
                        }`}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    showAddClass ? setShowAddClass(false) : openAddClassForm(selectedDay)
                  }
                  style={{
                    minHeight: 44,
                    padding: '0 13px',
                    borderRadius: 10,
                    background: showAddClass ? UNI.surface : UNI.sapphireSoft,
                    border: `1px solid ${showAddClass ? UNI.lineStrong : UNI.sapphireBorder}`,
                    color: showAddClass ? UNI.inkSoft : UNI.sapphire,
                    fontSize: 12.5,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    flexShrink: 0,
                  }}
                >
                  {showAddClass ? (
                    <span>Close</span>
                  ) : (
                    <>
                      <Plus size={14} aria-hidden="true" />
                      <span>Add Class</span>
                    </>
                  )}
                </button>
              </div>

              {/* Toggleable Inline + Add Class Form */}
              {showAddClass && (
                <form
                  onSubmit={handleSaveClass}
                  style={{
                    background: UNI.cardElevated,
                    border: `1px solid ${UNI.lineStrong}`,
                    borderRadius: 12,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
                      gap: 4,
                    }}
                  >
                    {UNI_DAYS.map((d) => {
                      const active = classDayDraft === d;
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setClassDayDraft(d)}
                          style={{
                            minHeight: 44,
                            minWidth: 0,
                            padding: '0 2px',
                            borderRadius: 8,
                            background: active ? UNI.sapphireSoft : UNI.input,
                            border: `1px solid ${active ? UNI.sapphireBorder : UNI.line}`,
                            color: active ? UNI.sapphire : UNI.muted,
                            fontSize: 11.5,
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: 8,
                    }}
                  >
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 11, color: UNI.muted, fontWeight: 600 }}>
                        Start Time
                      </span>
                      <input
                        type="time"
                        value={classStartDraft}
                        onChange={(e) => setClassStartDraft(e.target.value)}
                        style={{ ...inputStyle, colorScheme: 'dark' }}
                        required
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 11, color: UNI.muted, fontWeight: 600 }}>
                        End Time
                      </span>
                      <input
                        type="time"
                        value={classEndDraft}
                        onChange={(e) => setClassEndDraft(e.target.value)}
                        style={{ ...inputStyle, colorScheme: 'dark' }}
                        required
                      />
                    </label>
                  </div>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 11, color: UNI.muted, fontWeight: 600 }}>
                      Module ({university.currentYear} · Sem {university.currentSemester})
                    </span>
                    <select
                      value={classModuleChoice}
                      onChange={(e) => setClassModuleChoice(e.target.value)}
                      style={inputStyle}
                    >
                      {termModules.map((m) => (
                        <option key={m.id} value={m.title}>
                          {m.title}
                        </option>
                      ))}
                      <option value="__custom__">Custom module...</option>
                    </select>
                  </label>

                  {classModuleChoice === '__custom__' && (
                    <input
                      type="text"
                      placeholder="Enter custom module name"
                      value={classCustomModule}
                      onChange={(e) => setClassCustomModule(e.target.value)}
                      style={inputStyle}
                      required
                    />
                  )}

                  <input
                    type="text"
                    placeholder="Room / Hall (e.g. Room 204, Lab B)"
                    value={classRoomDraft}
                    onChange={(e) => setClassRoomDraft(e.target.value)}
                    style={inputStyle}
                  />

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                      gap: 6,
                    }}
                  >
                    {(['lecture', 'lab', 'tutorial'] as const).map((kind) => {
                      const active = classKindDraft === kind;
                      const meta = CLASS_KIND_META[kind];
                      return (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => setClassKindDraft(kind)}
                          style={{
                            minHeight: 44,
                            borderRadius: 9,
                            background: active ? meta.bg : UNI.input,
                            border: `1px solid ${active ? meta.border : UNI.line}`,
                            color: active ? meta.color : UNI.muted,
                            fontSize: 12.5,
                            fontWeight: 700,
                          }}
                        >
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>

                  {classError && (
                    <div style={{ fontSize: 12, color: UNI.crimson }}>{classError}</div>
                  )}

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="submit"
                      style={{
                        flex: 1,
                        minHeight: 44,
                        borderRadius: 10,
                        background: UNI.goldSoft,
                        border: `1px solid ${UNI.goldBorder}`,
                        color: UNI.goldBright,
                        fontSize: 13.5,
                        fontWeight: 700,
                      }}
                    >
                      Save Class
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddClass(false)}
                      style={{
                        minHeight: 44,
                        padding: '0 14px',
                        borderRadius: 10,
                        background: UNI.input,
                        border: `1px solid ${UNI.lineStrong}`,
                        color: UNI.muted,
                        fontSize: 13,
                        fontWeight: 600,
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Day Class List */}
              {selectedDayClasses.length === 0 ? (
                <div
                  style={{
                    padding: '14px 12px',
                    borderRadius: 12,
                    background: UNI.surface,
                    border: `1px dashed ${UNI.lineStrong}`,
                    fontSize: 13,
                    color: UNI.muted,
                    textAlign: 'center',
                  }}
                >
                  No classes scheduled on {selectedDay}. Tap &ldquo;Add Class&rdquo; to build your
                  UKH timetable.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {selectedDayClasses.map((slot) => {
                    const meta = CLASS_KIND_META[slot.kind];
                    return (
                      <div
                        key={slot.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '10px 12px',
                          borderRadius: 12,
                          background: UNI.cardElevated,
                          border: `1px solid ${UNI.line}`,
                          minWidth: 0,
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 7,
                              flexWrap: 'wrap',
                            }}
                          >
                            <span
                              className="mono"
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                color: UNI.goldBright,
                              }}
                            >
                              {slot.startTime} – {slot.endTime}
                            </span>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: 999,
                                color: meta.color,
                                background: meta.bg,
                                border: `1px solid ${meta.border}`,
                              }}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: 14,
                              fontWeight: 700,
                              color: UNI.ink,
                              marginTop: 4,
                              wordBreak: 'break-word',
                            }}
                          >
                            {slot.moduleTitle}
                          </div>
                          <div style={{ fontSize: 12, color: UNI.muted, marginTop: 2 }}>
                            {slot.room}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteClass(slot.id)}
                          aria-label={`Remove ${slot.moduleTitle} on ${slot.day}`}
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 10,
                            background: 'transparent',
                            border: `1px solid ${UNI.line}`,
                            color: UNI.muted,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Compact Upcoming This Week Strip */}
            <section style={cardStyle} aria-label="Upcoming this week">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span
                  className="mono"
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    color: UNI.muted,
                  }}
                >
                  {upcomingWeekStrip.hasThisWeek
                    ? 'UPCOMING THIS WEEK'
                    : 'NEXT ON HORIZON'}
                </span>
                <button
                  type="button"
                  onClick={() => setTab('calendar')}
                  style={{
                    minHeight: 44,
                    padding: '0 10px',
                    borderRadius: 8,
                    background: 'transparent',
                    border: 'none',
                    color: UNI.sapphire,
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  Open Calendar
                </button>
              </div>

              {upcomingWeekStrip.items.length === 0 ? (
                <div style={{ fontSize: 12.5, color: UNI.muted }}>
                  All caught up — no upcoming deadlines or UKH events.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {upcomingWeekStrip.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        jumpCalendarToDate(item.sortDate);
                        setTab('calendar');
                      }}
                      style={{
                        minHeight: 44,
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 11,
                        background: UNI.surface,
                        border: `1px solid ${UNI.line}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        textAlign: 'left',
                        minWidth: 0,
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: UNI.ink,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.title}
                        </div>
                        <div
                          className="mono"
                          style={{ fontSize: 11, color: UNI.muted, marginTop: 2 }}
                        >
                          {formatShortDate(item.sortDate)}
                          {item.time ? ` · ${item.time}` : ''} · {item.kindLabel}
                        </div>
                      </div>
                      <span
                        className="mono"
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: 999,
                          color: item.color,
                          background: item.bg,
                          border: `1px solid ${item.border}`,
                          flexShrink: 0,
                        }}
                      >
                        {item.daysAway === 0 ? 'Today' : `${item.daysAway}d`}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* ================================================================
            TAB 2: CALENDAR (MONTH GRID + DEADLINES & REMINDERS)
           ================================================================ */}
        {tab === 'calendar' && (
          <>
            {/* Interactive Visual Month Calendar */}
            <section
              style={{ ...cardStyle, padding: 12 }}
              aria-label="UKH and personal academic calendar"
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Previous month"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 10,
                    background: UNI.surface,
                    border: `1px solid ${UNI.lineStrong}`,
                    color: UNI.ink,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    minWidth: 0,
                    justifyContent: 'center',
                    flex: 1,
                  }}
                >
                  <span
                    style={{
                      fontSize: 15,
                      fontWeight: 700,
                      color: UNI.ink,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {formatMonthTitle(calMonth.year, calMonth.month)}
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpCalendarToDate(todayKey)}
                    style={{
                      minHeight: 44,
                      padding: '0 10px',
                      borderRadius: 999,
                      background:
                        selectedCalDate === todayKey ? UNI.goldSoft : UNI.surface,
                      border: `1px solid ${
                        selectedCalDate === todayKey ? UNI.goldBorder : UNI.line
                      }`,
                      color:
                        selectedCalDate === todayKey ? UNI.goldBright : UNI.sapphire,
                      fontSize: 11.5,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    Today
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Next month"
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: 10,
                    background: UNI.surface,
                    border: `1px solid ${UNI.lineStrong}`,
                    color: UNI.ink,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </div>

              {/* Sun–Sat Header */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                  gap: 2,
                  textAlign: 'center',
                }}
              >
                {WEEKDAY_SUN_SAT.map((w) => (
                  <div
                    key={w}
                    className="mono"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: UNI.muted,
                      paddingBottom: 2,
                    }}
                  >
                    {w}
                  </div>
                ))}
              </div>

              {/* Day Cells */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                  gap: 2,
                }}
              >
                {calendarGridDays.map((cell, idx) => {
                  if (!cell) {
                    return <div key={`empty-${idx}`} style={{ minHeight: 44 }} />;
                  }
                  const isToday = cell.dateKey === todayKey;
                  const isSelected = cell.dateKey === selectedCalDate;
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setSelectedCalDate(cell.dateKey)}
                      aria-label={formatFullDate(cell.dateKey)}
                      aria-pressed={isSelected}
                      style={{
                        minHeight: 44,
                        minWidth: 0,
                        padding: '4px 2px',
                        borderRadius: 10,
                        background: isSelected
                          ? UNI.goldSoft
                          : isToday
                            ? UNI.sapphireSoft
                            : UNI.surface,
                        border: `1px solid ${
                          isSelected
                            ? UNI.goldBorder
                            : isToday
                              ? UNI.sapphireBorder
                              : UNI.line
                        }`,
                        color: isSelected
                          ? UNI.goldBright
                          : isToday
                            ? UNI.sapphire
                            : UNI.ink,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 3,
                      }}
                    >
                      <span
                        className="mono"
                        style={{ fontSize: 12.5, fontWeight: isSelected || isToday ? 800 : 600 }}
                      >
                        {cell.dayNum}
                      </span>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 2.5,
                          height: 5,
                        }}
                      >
                        {cell.hasExam && (
                          <span
                            style={{
                              width: 4.5,
                              height: 4.5,
                              borderRadius: '50%',
                              background: UNI.crimson,
                            }}
                          />
                        )}
                        {cell.hasTaskOrAcademic && (
                          <span
                            style={{
                              width: 4.5,
                              height: 4.5,
                              borderRadius: '50%',
                              background: UNI.sapphire,
                            }}
                          />
                        )}
                        {cell.hasHolidayOrResults && (
                          <span
                            style={{
                              width: 4.5,
                              height: 4.5,
                              borderRadius: '50%',
                              background: UNI.ok,
                            }}
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Subtle Legend */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                  fontSize: 11,
                  color: UNI.muted,
                  paddingTop: 2,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span
                    style={{ width: 6, height: 6, borderRadius: '50%', background: UNI.crimson }}
                  />
                  Exam
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span
                    style={{ width: 6, height: 6, borderRadius: '50%', background: UNI.sapphire }}
                  />
                  Task / Academic
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span
                    style={{ width: 6, height: 6, borderRadius: '50%', background: UNI.ok }}
                  />
                  Holiday / Results
                </span>
              </div>
            </section>

            {/* Selected Date Detail Card */}
            <section style={cardStyle} aria-label={`Events on ${formatFullDate(selectedCalDate)}`}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: UNI.ink }}>
                    {formatFullDate(selectedCalDate)}
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: UNI.muted }}>
                    {selectedDateUkhEvents.length} UKH · {selectedDateDeadlines.length} Personal
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    showAddDeadline
                      ? setShowAddDeadline(false)
                      : openAddDeadlineForm(selectedCalDate)
                  }
                  style={{
                    minHeight: 44,
                    padding: '0 13px',
                    borderRadius: 10,
                    background: showAddDeadline ? UNI.surface : UNI.goldSoft,
                    border: `1px solid ${showAddDeadline ? UNI.lineStrong : UNI.goldBorder}`,
                    color: showAddDeadline ? UNI.inkSoft : UNI.goldBright,
                    fontSize: 12.5,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    flexShrink: 0,
                  }}
                >
                  {showAddDeadline ? (
                    <span>Close</span>
                  ) : (
                    <>
                      <Plus size={14} aria-hidden="true" />
                      <span>Add Item</span>
                    </>
                  )}
                </button>
              </div>

              {/* Toggleable + Add Reminder / Deadline Form */}
              {showAddDeadline && (
                <form
                  onSubmit={handleSaveDeadline}
                  style={{
                    background: UNI.cardElevated,
                    border: `1px solid ${UNI.lineStrong}`,
                    borderRadius: 12,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <input
                    type="text"
                    placeholder="Title (e.g. Linear Algebra Midterm, Lab 4)"
                    value={dlTitleDraft}
                    onChange={(e) => setDlTitleDraft(e.target.value)}
                    style={inputStyle}
                    required
                  />

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                      gap: 5,
                    }}
                  >
                    {DEADLINE_KIND_OPTIONS.map((opt) => {
                      const active = dlKindDraft === opt.id;
                      const meta = DEADLINE_KIND_META[opt.id];
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDlKindDraft(opt.id)}
                          style={{
                            minHeight: 44,
                            borderRadius: 8,
                            background: active ? meta.bg : UNI.input,
                            border: `1px solid ${active ? meta.border : UNI.line}`,
                            color: active ? meta.color : UNI.muted,
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: '4px 3px',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: 8,
                    }}
                  >
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 11, color: UNI.muted, fontWeight: 600 }}>Date</span>
                      <input
                        type="date"
                        value={dlDateDraft}
                        onChange={(e) => setDlDateDraft(e.target.value)}
                        style={{ ...inputStyle, colorScheme: 'dark' }}
                        required
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span style={{ fontSize: 11, color: UNI.muted, fontWeight: 600 }}>
                        Time (optional)
                      </span>
                      <input
                        type="time"
                        value={dlTimeDraft}
                        onChange={(e) => setDlTimeDraft(e.target.value)}
                        style={{ ...inputStyle, colorScheme: 'dark' }}
                      />
                    </label>
                  </div>

                  <select
                    value={dlModuleChoice}
                    onChange={(e) => setDlModuleChoice(e.target.value)}
                    aria-label="Optional UKH module"
                    style={inputStyle}
                  >
                    <option value="">Module (optional)</option>
                    {termModules.map((m) => (
                      <option key={m.id} value={m.title}>
                        {m.title}
                      </option>
                    ))}
                    <option value="__custom__">Custom module...</option>
                  </select>

                  {dlModuleChoice === '__custom__' && (
                    <input
                      type="text"
                      placeholder="Custom module name"
                      value={dlCustomModule}
                      onChange={(e) => setDlCustomModule(e.target.value)}
                      style={inputStyle}
                    />
                  )}

                  <input
                    type="text"
                    placeholder="Note (optional — room, chapters, link)"
                    value={dlNotesDraft}
                    onChange={(e) => setDlNotesDraft(e.target.value)}
                    style={inputStyle}
                  />

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="submit"
                      style={{
                        flex: 1,
                        minHeight: 44,
                        borderRadius: 10,
                        background: UNI.goldSoft,
                        border: `1px solid ${UNI.goldBorder}`,
                        color: UNI.goldBright,
                        fontSize: 13.5,
                        fontWeight: 700,
                      }}
                    >
                      Save Reminder
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddDeadline(false)}
                      style={{
                        minHeight: 44,
                        padding: '0 14px',
                        borderRadius: 10,
                        background: UNI.input,
                        border: `1px solid ${UNI.lineStrong}`,
                        color: UNI.muted,
                        fontSize: 13,
                        fontWeight: 600,
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Events on Selected Date */}
              {selectedDateUkhEvents.length === 0 && selectedDateDeadlines.length === 0 ? (
                <div
                  style={{
                    padding: '12px',
                    borderRadius: 10,
                    background: UNI.surface,
                    border: `1px dashed ${UNI.lineStrong}`,
                    fontSize: 12.5,
                    color: UNI.muted,
                    textAlign: 'center',
                  }}
                >
                  No UKH events or personal reminders on {formatShortDate(selectedCalDate)}.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {selectedDateUkhEvents.map((ukh) => {
                    const meta = UKH_CAT_META[ukh.category];
                    return (
                      <div
                        key={ukh.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 12,
                          background: UNI.cardElevated,
                          border: `1px solid ${meta.border}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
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
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 999,
                              color: meta.color,
                              background: meta.bg,
                              border: `1px solid ${meta.border}`,
                            }}
                          >
                            {meta.label}
                          </span>
                          <span className="mono" style={{ fontSize: 11, color: UNI.muted }}>
                            {ukh.endDate
                              ? `${formatShortDate(ukh.date)} – ${formatShortDate(ukh.endDate)}`
                              : formatShortDate(ukh.date)}
                          </span>
                        </div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: UNI.ink }}>
                          {ukh.title}
                        </div>
                      </div>
                    );
                  })}

                  {selectedDateDeadlines.map((dl) => {
                    const meta = DEADLINE_KIND_META[dl.kind];
                    return (
                      <div
                        key={dl.id}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 12,
                          background: UNI.cardElevated,
                          border: `1px solid ${UNI.line}`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                          opacity: dl.completed ? 0.65 : 1,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleDeadline(dl.id)}
                          aria-label={
                            dl.completed ? `Mark ${dl.title} pending` : `Mark ${dl.title} done`
                          }
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 10,
                            background: dl.completed ? UNI.okSoft : UNI.surface,
                            border: `1px solid ${dl.completed ? UNI.okBorder : UNI.lineStrong}`,
                            color: dl.completed ? UNI.ok : UNI.muted,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {dl.completed && <Check size={16} strokeWidth={2.6} aria-hidden="true" />}
                        </button>

                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 13.5,
                              fontWeight: 700,
                              color: UNI.ink,
                              textDecoration: dl.completed ? 'line-through' : 'none',
                              wordBreak: 'break-word',
                            }}
                          >
                            {dl.title}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              flexWrap: 'wrap',
                              marginTop: 3,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: 999,
                                color: meta.color,
                                background: meta.bg,
                                border: `1px solid ${meta.border}`,
                              }}
                            >
                              {meta.label}
                            </span>
                            {dl.time && (
                              <span className="mono" style={{ fontSize: 11, color: UNI.muted }}>
                                {dl.time}
                              </span>
                            )}
                            {dl.moduleTitle && (
                              <span style={{ fontSize: 11, color: UNI.inkSoft }}>
                                {dl.moduleTitle}
                              </span>
                            )}
                          </div>
                          {dl.notes && (
                            <div style={{ fontSize: 11.5, color: UNI.muted, marginTop: 3 }}>
                              {dl.notes}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteDeadline(dl.id)}
                          aria-label={`Delete ${dl.title}`}
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 10,
                            background: 'transparent',
                            border: `1px solid ${UNI.line}`,
                            color: UNI.muted,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Filter Chips + Upcoming Items Feed */}
            <section style={cardStyle} aria-label="Upcoming deadlines and UKH milestones">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span
                  className="mono"
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    color: UNI.muted,
                  }}
                >
                  UPCOMING TIMELINE
                </span>
                <span className="mono" style={{ fontSize: 11, color: UNI.muted }}>
                  {filteredCalendarFeed.length} items
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: 5,
                }}
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'exams', label: 'Exams' },
                    { id: 'tasks', label: 'Tasks' },
                    { id: 'ukh', label: 'UKH' },
                  ] as const
                ).map((chip) => {
                  const active = calFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setCalFilter(chip.id)}
                      style={{
                        minHeight: 44,
                        borderRadius: 9,
                        background: active ? UNI.sapphireSoft : UNI.surface,
                        border: `1px solid ${active ? UNI.sapphireBorder : UNI.line}`,
                        color: active ? UNI.sapphire : UNI.muted,
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {filteredCalendarFeed.length === 0 ? (
                <div
                  style={{
                    padding: '12px',
                    borderRadius: 10,
                    background: UNI.surface,
                    fontSize: 12.5,
                    color: UNI.muted,
                    textAlign: 'center',
                  }}
                >
                  No items match this filter.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {filteredCalendarFeed.map((entry) => {
                    if (entry.source === 'ukh') {
                      const ukh = entry.ukh;
                      const meta = UKH_CAT_META[ukh.category];
                      const days = diffDays(todayKey, entry.sortDate);
                      return (
                        <button
                          key={entry.uid}
                          type="button"
                          onClick={() => jumpCalendarToDate(ukh.date)}
                          style={{
                            minHeight: 44,
                            width: '100%',
                            padding: '9px 11px',
                            borderRadius: 12,
                            background: UNI.surface,
                            border: `1px solid ${UNI.line}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            textAlign: 'left',
                            minWidth: 0,
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 700, color: UNI.ink }}>
                              {ukh.title}
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                flexWrap: 'wrap',
                                marginTop: 3,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  padding: '2px 7px',
                                  borderRadius: 999,
                                  color: meta.color,
                                  background: meta.bg,
                                  border: `1px solid ${meta.border}`,
                                }}
                              >
                                {meta.label}
                              </span>
                              <span className="mono" style={{ fontSize: 11, color: UNI.muted }}>
                                {ukh.endDate
                                  ? `${formatShortDate(ukh.date)} – ${formatShortDate(ukh.endDate)}`
                                  : formatShortDate(ukh.date)}
                              </span>
                            </div>
                          </div>
                          <span
                            className="mono"
                            style={{
                              fontSize: 11.5,
                              fontWeight: 700,
                              color: meta.color,
                              flexShrink: 0,
                            }}
                          >
                            {days <= 0 ? 'Now' : `${days}d`}
                          </span>
                        </button>
                      );
                    }

                    const dl = entry.deadline;
                    const meta = DEADLINE_KIND_META[dl.kind];
                    const days = diffDays(todayKey, dl.date);
                    return (
                      <div
                        key={entry.uid}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 12,
                          background: UNI.surface,
                          border: `1px solid ${
                            days < 0 && !dl.completed ? UNI.crimsonBorder : UNI.line
                          }`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                          opacity: dl.completed ? 0.6 : 1,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleDeadline(dl.id)}
                          aria-label={
                            dl.completed ? `Mark ${dl.title} pending` : `Mark ${dl.title} done`
                          }
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 10,
                            background: dl.completed ? UNI.okSoft : UNI.card,
                            border: `1px solid ${dl.completed ? UNI.okBorder : UNI.lineStrong}`,
                            color: dl.completed ? UNI.ok : UNI.muted,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {dl.completed && <Check size={16} strokeWidth={2.6} aria-hidden="true" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => jumpCalendarToDate(dl.date)}
                          style={{
                            minWidth: 0,
                            minHeight: 44,
                            flex: 1,
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            textAlign: 'left',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'center',
                          }}
                        >
                          <div
                            style={{
                              fontSize: 13.5,
                              fontWeight: 700,
                              color: UNI.ink,
                              textDecoration: dl.completed ? 'line-through' : 'none',
                              wordBreak: 'break-word',
                            }}
                          >
                            {dl.title}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              flexWrap: 'wrap',
                              marginTop: 2,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: 999,
                                color: meta.color,
                                background: meta.bg,
                                border: `1px solid ${meta.border}`,
                              }}
                            >
                              {meta.label}
                            </span>
                            <span className="mono" style={{ fontSize: 11, color: UNI.muted }}>
                              {formatShortDate(dl.date)}
                              {dl.time ? ` · ${dl.time}` : ''}
                            </span>
                            {days < 0 && !dl.completed && (
                              <span
                                className="mono"
                                style={{ fontSize: 10.5, fontWeight: 700, color: UNI.crimson }}
                              >
                                Overdue
                              </span>
                            )}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteDeadline(dl.id)}
                          aria-label={`Delete ${dl.title}`}
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 10,
                            background: 'transparent',
                            border: `1px solid ${UNI.line}`,
                            color: UNI.muted,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {/* ================================================================
            TAB 3: GRADES (ZERO-MANUAL-MATH UKH GRADE & ATTENDANCE TRACKER)
           ================================================================ */}
        {tab === 'grades' && (
          <>
            {/* Year & Semester Selector + Live Term Hero */}
            <section style={cardStyle} aria-label="Term selector and summary">
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: 6,
                }}
              >
                {UKH_YEAR_ORDER.map((yr) => {
                  const active = university.currentYear === yr;
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => handleSelectYear(yr)}
                      style={{
                        minHeight: 44,
                        borderRadius: 10,
                        background: active ? UNI.goldSoft : UNI.surface,
                        border: `1px solid ${active ? UNI.goldBorder : UNI.line}`,
                        color: active ? UNI.goldBright : UNI.inkSoft,
                        fontSize: 12.5,
                        fontWeight: 700,
                      }}
                    >
                      {yr}
                    </button>
                  );
                })}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 6,
                }}
              >
                {([1, 2] as const).map((sem) => {
                  const active = university.currentSemester === sem;
                  return (
                    <button
                      key={sem}
                      type="button"
                      onClick={() => handleSelectSemester(sem)}
                      style={{
                        minHeight: 44,
                        borderRadius: 10,
                        background: active ? UNI.sapphireSoft : UNI.surface,
                        border: `1px solid ${active ? UNI.sapphireBorder : UNI.line}`,
                        color: active ? UNI.sapphire : UNI.inkSoft,
                        fontSize: 13,
                        fontWeight: 700,
                      }}
                    >
                      Semester {sem}
                    </button>
                  );
                })}
              </div>

              <div
                style={{
                  padding: '12px 13px',
                  borderRadius: 12,
                  background:
                    'linear-gradient(165deg, rgba(212, 168, 75, 0.1) 0%, #171d2c 55%, #101420 100%)',
                  border: `1px solid ${UNI.lineStrong}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div
                    className="mono"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: '0.07em',
                      color: UNI.muted,
                    }}
                  >
                    TERM AVERAGE
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 8,
                      marginTop: 2,
                    }}
                  >
                    <span
                      className="mono"
                      style={{ fontSize: 26, fontWeight: 800, color: UNI.ink, lineHeight: 1.1 }}
                    >
                      {termSummary.termAvg !== null ? `${termSummary.termAvg.toFixed(1)}%` : '—'}
                    </span>
                    {termSummary.band && (
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: '3px 9px',
                          borderRadius: 999,
                          color: termSummary.band.color,
                          background: termSummary.band.passing
                            ? 'rgba(52, 211, 153, 0.12)'
                            : UNI.crimsonSoft,
                          border: `1px solid ${
                            termSummary.band.passing ? UNI.okBorder : UNI.crimsonBorder
                          }`,
                        }}
                      >
                        {termSummary.band.label}
                      </span>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-end',
                    gap: 4,
                  }}
                >
                  <span
                    className="mono"
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      padding: '4px 9px',
                      borderRadius: 999,
                      color: UNI.goldBright,
                      background: UNI.goldSoft,
                      border: `1px solid ${UNI.goldBorder}`,
                    }}
                  >
                    Year Weight: {termSummary.yearWeightPct}%
                  </span>
                  <span className="mono" style={{ fontSize: 11, color: UNI.muted }}>
                    {termSummary.gradedCount}/{termSummary.totalModules} graded
                    {termSummary.termAttendancePct !== null
                      ? ` · Att ${termSummary.termAttendancePct}%`
                      : ''}
                  </span>
                </div>
              </div>
            </section>

            {/* Module Grade & Attendance Cards */}
            {termModules.map((mod) => {
              const rec = university.moduleRecords[mod.id] ?? EMPTY_MODULE_RECORD;
              const stats = computeModuleStats(rec);
              const band =
                stats.weightedPct !== null ? getUkhGradeBand(stats.weightedPct) : null;
              const totalSessions = rec.attended + rec.missed;
              const attPct =
                totalSessions > 0 ? Math.round((rec.attended / totalSessions) * 100) : null;
              const isExpanded = Boolean(expandedModuleIds[mod.id]);
              const remainingWeight = Math.max(0, 100 - stats.totalWeight);
              const draft = getDraft(mod.id);

              const attColor =
                attPct === null
                  ? UNI.muted
                  : attPct >= 85
                    ? UNI.ok
                    : attPct >= 80
                      ? UNI.goldBright
                      : UNI.crimson;
              const attBg =
                attPct === null
                  ? UNI.surface
                  : attPct >= 85
                    ? UNI.okSoft
                    : attPct >= 80
                      ? UNI.goldSoft
                      : UNI.crimsonSoft;
              const attBorder =
                attPct === null
                  ? UNI.line
                  : attPct >= 85
                    ? UNI.okBorder
                    : attPct >= 80
                      ? UNI.goldBorder
                      : UNI.crimsonBorder;

              const passPredictor = formatTargetPredictor(
                60,
                stats.earnedPoints,
                remainingWeight
              );
              const veryGoodPredictor = formatTargetPredictor(
                80,
                stats.earnedPoints,
                remainingWeight
              );

              return (
                <section
                  key={mod.id}
                  style={{
                    ...cardStyle,
                    padding: 0,
                    overflow: 'hidden',
                  }}
                >
                  {/* Expandable Header */}
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedModuleIds((prev) => ({
                        ...prev,
                        [mod.id]: !prev[mod.id],
                      }))
                    }
                    style={{
                      width: '100%',
                      minHeight: 56,
                      padding: '12px 14px',
                      background: 'transparent',
                      border: 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      textAlign: 'left',
                      minWidth: 0,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 14.5,
                          fontWeight: 700,
                          color: UNI.ink,
                          lineHeight: 1.25,
                          wordBreak: 'break-word',
                        }}
                      >
                        {mod.title}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          flexWrap: 'wrap',
                          marginTop: 5,
                        }}
                      >
                        <span
                          className="mono"
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 999,
                            color: attColor,
                            background: attBg,
                            border: `1px solid ${attBorder}`,
                          }}
                        >
                          Att: {attPct !== null ? `${attPct}%` : '—'}
                        </span>
                        <span className="mono" style={{ fontSize: 11, color: UNI.muted }}>
                          {rec.items.length} item{rec.items.length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexShrink: 0,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-end',
                          gap: 2,
                        }}
                      >
                        <span
                          className="mono"
                          style={{ fontSize: 15.5, fontWeight: 800, color: UNI.ink }}
                        >
                          {stats.weightedPct !== null
                            ? `${stats.weightedPct.toFixed(1)}%`
                            : '—'}
                        </span>
                        {band && (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: '1px 7px',
                              borderRadius: 999,
                              color: band.passing ? UNI.goldBright : UNI.crimson,
                              background: band.passing ? UNI.goldSoft : UNI.crimsonSoft,
                              border: `1px solid ${
                                band.passing ? UNI.goldBorder : UNI.crimsonBorder
                              }`,
                            }}
                          >
                            {band.label}
                          </span>
                        )}
                      </div>
                      {isExpanded ? (
                        <ChevronUp size={18} color={UNI.muted} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={18} color={UNI.muted} aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {/* Expanded Module Body */}
                  {isExpanded && (
                    <div
                      style={{
                        borderTop: `1px solid ${UNI.line}`,
                        padding: 14,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 13,
                        background: UNI.surface,
                      }}
                    >
                      {/* Topic Tags */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {mod.topics.map((topic) => (
                          <span
                            key={topic}
                            style={{
                              fontSize: 11,
                              color: UNI.muted,
                              background: UNI.card,
                              border: `1px solid ${UNI.line}`,
                              padding: '3px 8px',
                              borderRadius: 999,
                            }}
                          >
                            {topic}
                          </span>
                        ))}
                      </div>

                      {/* Weighted Assessments */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          <span
                            className="mono"
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              letterSpacing: '0.07em',
                              color: UNI.muted,
                            }}
                          >
                            WEIGHTED ASSESSMENTS
                          </span>
                          <span
                            className="mono"
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: stats.totalWeight > 100 ? UNI.crimson : UNI.inkSoft,
                            }}
                          >
                            Weight: {stats.totalWeight.toFixed(0)}% / 100%
                          </span>
                        </div>

                        {rec.items.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {rec.items.map((item) => (
                              <div
                                key={item.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  padding: '8px 10px',
                                  borderRadius: 10,
                                  background: UNI.card,
                                  border: `1px solid ${UNI.line}`,
                                }}
                              >
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div
                                    style={{
                                      fontSize: 13,
                                      fontWeight: 600,
                                      color: UNI.ink,
                                      wordBreak: 'break-word',
                                    }}
                                  >
                                    {item.label}
                                  </div>
                                  <div className="mono" style={{ fontSize: 11.5, color: UNI.muted }}>
                                    Weight {item.weight}% · Score{' '}
                                    <span style={{ color: UNI.goldBright, fontWeight: 700 }}>
                                      {item.score}%
                                    </span>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteScoreItem(mod.id, item.id)}
                                  aria-label={`Remove ${item.label}`}
                                  style={{
                                    minWidth: 44,
                                    minHeight: 44,
                                    borderRadius: 9,
                                    background: 'transparent',
                                    border: `1px solid ${UNI.line}`,
                                    color: UNI.muted,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                  }}
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Zero-Manual-Math Target Predictor */}
                        {stats.totalWeight < 100 && (
                          <div
                            style={{
                              padding: '10px 11px',
                              borderRadius: 11,
                              background: UNI.cardElevated,
                              border: `1px solid ${UNI.goldBorder}`,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 7,
                            }}
                          >
                            <div
                              className="mono"
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                letterSpacing: '0.06em',
                                color: UNI.gold,
                              }}
                            >
                              TARGET PREDICTOR · {remainingWeight.toFixed(0)}% REMAINING
                            </div>
                            <div
                              style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                gap: 8,
                              }}
                            >
                              <div
                                style={{
                                  padding: '7px 9px',
                                  borderRadius: 9,
                                  background: UNI.surface,
                                  border: `1px solid ${UNI.line}`,
                                }}
                              >
                                <div style={{ fontSize: 11, color: UNI.muted }}>
                                  For 60% (Pass)
                                </div>
                                <div
                                  className="mono"
                                  style={{
                                    fontSize: 13,
                                    fontWeight: 700,
                                    color:
                                      passPredictor.tone === 'ok'
                                        ? UNI.ok
                                        : passPredictor.tone === 'gold'
                                          ? UNI.goldBright
                                          : UNI.crimson,
                                    marginTop: 2,
                                  }}
                                >
                                  {passPredictor.text}
                                </div>
                              </div>

                              <div
                                style={{
                                  padding: '7px 9px',
                                  borderRadius: 9,
                                  background: UNI.surface,
                                  border: `1px solid ${UNI.line}`,
                                }}
                              >
                                <div style={{ fontSize: 11, color: UNI.muted }}>
                                  For 80% (Very Good)
                                </div>
                                <div
                                  className="mono"
                                  style={{
                                    fontSize: 13,
                                    fontWeight: 700,
                                    color:
                                      veryGoodPredictor.tone === 'ok'
                                        ? UNI.ok
                                        : veryGoodPredictor.tone === 'gold'
                                          ? UNI.goldBright
                                          : UNI.crimson,
                                    marginTop: 2,
                                  }}
                                >
                                  {veryGoodPredictor.text}
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Inline + Add Score Form */}
                        <form
                          onSubmit={(e) => handleAddScoreItem(e, mod.id)}
                          style={{
                            padding: 10,
                            borderRadius: 11,
                            background: UNI.card,
                            border: `1px solid ${UNI.line}`,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                              gap: 5,
                            }}
                          >
                            {SCORE_LABEL_PRESETS.map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => patchDraft(mod.id, { label: preset })}
                                style={{
                                  minHeight: 44,
                                  borderRadius: 8,
                                  background:
                                    draft.label === preset ? UNI.sapphireSoft : UNI.surface,
                                  border: `1px solid ${
                                    draft.label === preset ? UNI.sapphireBorder : UNI.line
                                  }`,
                                  color: draft.label === preset ? UNI.sapphire : UNI.muted,
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  padding: '2px 4px',
                                }}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>

                          <input
                            type="text"
                            placeholder="Assessment name (e.g. Midterm)"
                            value={draft.label}
                            onChange={(e) => patchDraft(mod.id, { label: e.target.value })}
                            style={inputStyle}
                            required
                          />

                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) auto',
                              gap: 6,
                              alignItems: 'end',
                            }}
                          >
                            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                              <span style={{ fontSize: 10.5, color: UNI.muted }}>Weight %</span>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                step="any"
                                placeholder="20"
                                value={draft.weight}
                                onChange={(e) => patchDraft(mod.id, { weight: e.target.value })}
                                style={inputStyle}
                                required
                              />
                            </label>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                              <span style={{ fontSize: 10.5, color: UNI.muted }}>Score %</span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="any"
                                placeholder="85"
                                value={draft.score}
                                onChange={(e) => patchDraft(mod.id, { score: e.target.value })}
                                style={inputStyle}
                                required
                              />
                            </label>
                            <button
                              type="submit"
                              style={{
                                minHeight: 44,
                                padding: '0 13px',
                                borderRadius: 10,
                                background: UNI.goldSoft,
                                border: `1px solid ${UNI.goldBorder}`,
                                color: UNI.goldBright,
                                fontSize: 12.5,
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <Plus size={14} aria-hidden="true" />
                              <span>Add</span>
                            </button>
                          </div>
                        </form>
                      </div>

                      {/* 80% Attendance Shield */}
                      <div
                        style={{
                          padding: 11,
                          borderRadius: 12,
                          background: UNI.card,
                          border: `1px solid ${attBorder}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 9,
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
                          <span
                            className="mono"
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              letterSpacing: '0.07em',
                              color: UNI.muted,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                            }}
                          >
                            {attPct !== null && attPct < 80 ? (
                              <ShieldAlert size={13} color={UNI.crimson} aria-hidden="true" />
                            ) : (
                              <ShieldCheck size={13} color={attColor} aria-hidden="true" />
                            )}
                            80% ATTENDANCE SHIELD
                          </span>

                          <span
                            className="mono"
                            style={{ fontSize: 12, fontWeight: 700, color: attColor }}
                          >
                            {rec.attended} attended · {rec.missed} missed (
                            {attPct !== null ? `${attPct}%` : '—'})
                          </span>
                        </div>

                        {/* Progress Bar with 80% Threshold Marker */}
                        <div
                          role="progressbar"
                          aria-label={`${mod.title} attendance percentage`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={attPct ?? 0}
                          style={{
                            position: 'relative',
                            width: '100%',
                            height: 8,
                            borderRadius: 999,
                            background: UNI.input,
                            border: `1px solid ${UNI.line}`,
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${attPct ?? 0}%`,
                              height: '100%',
                              borderRadius: 999,
                              background: attColor,
                              transition: 'width 0.2s ease',
                            }}
                          />
                          <div
                            aria-hidden="true"
                            style={{
                              position: 'absolute',
                              left: '80%',
                              top: 0,
                              bottom: 0,
                              width: 2,
                              background: 'rgba(255, 255, 255, 0.45)',
                            }}
                          />
                        </div>

                        {attPct !== null && attPct < 85 && (
                          <div
                            style={{
                              padding: '7px 10px',
                              borderRadius: 9,
                              background: attPct < 80 ? UNI.crimsonSoft : UNI.goldSoft,
                              border: `1px solid ${
                                attPct < 80 ? UNI.crimsonBorder : UNI.goldBorder
                              }`,
                              color: attPct < 80 ? UNI.crimson : UNI.goldBright,
                              fontSize: 11.5,
                              fontWeight: 600,
                              lineHeight: 1.35,
                            }}
                          >
                            {attPct < 80
                              ? 'Below 80%: UKH enforces a 25% grade penalty when attendance falls under 80%.'
                              : 'Warning: Approaching 80% floor — dropping under 80% triggers UKH 25% grade penalty.'}
                          </div>
                        )}

                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              onClick={() => handleUpdateAttendance(mod.id, 'attended', 1)}
                              style={{
                                flex: 1,
                                minHeight: 44,
                                borderRadius: 10,
                                background: UNI.okSoft,
                                border: `1px solid ${UNI.okBorder}`,
                                color: UNI.ok,
                                fontSize: 12.5,
                                fontWeight: 700,
                              }}
                            >
                              + Attended
                            </button>
                            {rec.attended > 0 && (
                              <button
                                type="button"
                                onClick={() => handleUpdateAttendance(mod.id, 'attended', -1)}
                                aria-label={`Undo attended session for ${mod.title}`}
                                style={{
                                  minWidth: 44,
                                  minHeight: 44,
                                  borderRadius: 10,
                                  background: UNI.surface,
                                  border: `1px solid ${UNI.line}`,
                                  color: UNI.muted,
                                  fontSize: 15,
                                  fontWeight: 700,
                                }}
                              >
                                -
                              </button>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              onClick={() => handleUpdateAttendance(mod.id, 'missed', 1)}
                              style={{
                                flex: 1,
                                minHeight: 44,
                                borderRadius: 10,
                                background: UNI.crimsonSoft,
                                border: `1px solid ${UNI.crimsonBorder}`,
                                color: UNI.crimson,
                                fontSize: 12.5,
                                fontWeight: 700,
                              }}
                            >
                              + Missed
                            </button>
                            {rec.missed > 0 && (
                              <button
                                type="button"
                                onClick={() => handleUpdateAttendance(mod.id, 'missed', -1)}
                                aria-label={`Undo missed session for ${mod.title}`}
                                style={{
                                  minWidth: 44,
                                  minHeight: 44,
                                  borderRadius: 10,
                                  background: UNI.surface,
                                  border: `1px solid ${UNI.line}`,
                                  color: UNI.muted,
                                  fontSize: 15,
                                  fontWeight: 700,
                                }}
                              >
                                -
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              );
            })}
          </>
        )}

        {/* ================================================================
            TAB 4: BEYOND (BOOSTERS + AI SECOPS TRACK + PORTFOLIO)
           ================================================================ */}
        {tab === 'beyond' && (
          <>
            {/* Matched to Your Semester Boosters */}
            <section style={cardStyle} aria-label="Matched to your semester study boosters">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    className="mono"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: '0.07em',
                      color: UNI.gold,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <BookOpen size={12} aria-hidden="true" />
                    MATCHED TO YOUR SEMESTER
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: UNI.ink, marginTop: 2 }}>
                    {university.currentYear} · Semester {university.currentSemester} Boosters
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllBoosters((v) => !v)}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 10,
                    background: showAllBoosters ? UNI.sapphireSoft : UNI.surface,
                    border: `1px solid ${showAllBoosters ? UNI.sapphireBorder : UNI.lineStrong}`,
                    color: showAllBoosters ? UNI.sapphire : UNI.inkSoft,
                    fontSize: 12,
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  {showAllBoosters
                    ? `Show Matched (${matchedBoosters.length})`
                    : `Show All (${UNI_SUBJECT_BOOSTERS.length})`}
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {visibleBoosters.map((booster) => {
                  const done = completedResourceSet.has(booster.id);
                  const safeUrl = sanitizeHttpUrl(booster.url);
                  const matchedInTerm = booster.matchedTopics.filter((t) =>
                    termModuleTitleSet.has(t)
                  );
                  return (
                    <div
                      key={booster.id}
                      style={{
                        padding: 11,
                        borderRadius: 12,
                        background: UNI.cardElevated,
                        border: `1px solid ${done ? UNI.okBorder : UNI.line}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
                        <button
                          type="button"
                          onClick={() => toggleResourceCompleted(booster.id)}
                          aria-label={
                            done
                              ? `Mark ${booster.title} incomplete`
                              : `Mark ${booster.title} completed`
                          }
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 10,
                            background: done ? UNI.okSoft : UNI.surface,
                            border: `1px solid ${done ? UNI.okBorder : UNI.lineStrong}`,
                            color: done ? UNI.ok : UNI.muted,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {done && <Check size={16} strokeWidth={2.6} aria-hidden="true" />}
                        </button>

                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: UNI.sapphire }}>
                            {booster.provider}
                          </div>
                          <div
                            style={{
                              fontSize: 14,
                              fontWeight: 700,
                              color: UNI.ink,
                              marginTop: 1,
                              wordBreak: 'break-word',
                            }}
                          >
                            {booster.title}
                          </div>
                          <div style={{ fontSize: 12, color: UNI.muted, marginTop: 3, lineHeight: 1.4 }}>
                            {booster.note}
                          </div>
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, flex: 1, minWidth: 0 }}>
                          {(matchedInTerm.length > 0
                            ? matchedInTerm
                            : booster.matchedTopics.slice(0, 2)
                          ).map((topic) => (
                            <span
                              key={topic}
                              style={{
                                fontSize: 10.5,
                                color: matchedInTerm.includes(topic) ? UNI.goldBright : UNI.muted,
                                background: matchedInTerm.includes(topic)
                                  ? UNI.goldSoft
                                  : UNI.surface,
                                border: `1px solid ${
                                  matchedInTerm.includes(topic) ? UNI.goldBorder : UNI.line
                                }`,
                                padding: '2px 7px',
                                borderRadius: 999,
                              }}
                            >
                              {topic}
                            </span>
                          ))}
                        </div>

                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              minHeight: 44,
                              padding: '0 12px',
                              borderRadius: 10,
                              background: UNI.surface,
                              border: `1px solid ${UNI.lineStrong}`,
                              color: UNI.sapphire,
                              fontSize: 12,
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              textDecoration: 'none',
                              flexShrink: 0,
                            }}
                          >
                            <span>Open</span>
                            <ExternalLink size={13} aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* AI SecOps Roadmap with SVG Progress Ring */}
            <section style={cardStyle} aria-label="AI SecOps roadmap">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  {/* SVG Progress Ring */}
                  <svg
                    width={56}
                    height={56}
                    viewBox="0 0 56 56"
                    aria-hidden="true"
                    style={{ flexShrink: 0 }}
                  >
                    <circle
                      cx={28}
                      cy={28}
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(255, 255, 255, 0.08)"
                      strokeWidth={5}
                    />
                    <circle
                      cx={28}
                      cy={28}
                      r={ringRadius}
                      fill="none"
                      stroke={secOpsStats.done === secOpsStats.total ? UNI.ok : UNI.gold}
                      strokeWidth={5}
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      transform="rotate(-90 28 28)"
                    />
                    <text
                      x={28}
                      y={31}
                      textAnchor="middle"
                      fill={UNI.ink}
                      fontSize={11.5}
                      fontWeight={800}
                      fontFamily="monospace"
                    >
                      {secOpsStats.pct}%
                    </text>
                  </svg>

                  <div style={{ minWidth: 0 }}>
                    <div
                      className="mono"
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        letterSpacing: '0.07em',
                        color: UNI.gold,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <Layers size={12} aria-hidden="true" />
                      AI SECOPS TRACK
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: UNI.ink, marginTop: 2 }}>
                      4-Stage Security &amp; AI Defense
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, color: UNI.muted, marginTop: 2 }}>
                      {secOpsStats.done} / {secOpsStats.total} completed
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {AI_SECOPS_ROADMAP.map((stage) => {
                  const stageDone = stage.resources.filter((r) =>
                    completedResourceSet.has(r.id)
                  ).length;
                  const stageOpen = Boolean(expandedStages[stage.id]);
                  const allStageDone = stageDone === stage.resources.length;

                  return (
                    <div
                      key={stage.id}
                      style={{
                        borderRadius: 12,
                        background: UNI.cardElevated,
                        border: `1px solid ${allStageDone ? UNI.okBorder : UNI.line}`,
                        overflow: 'hidden',
                      }}
                    >
                      <button
                        type="button"
                        aria-expanded={stageOpen}
                        onClick={() =>
                          setExpandedStages((prev) => ({
                            ...prev,
                            [stage.id]: !prev[stage.id],
                          }))
                        }
                        style={{
                          width: '100%',
                          minHeight: 48,
                          padding: '10px 12px',
                          background: 'transparent',
                          border: 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          textAlign: 'left',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            minWidth: 0,
                            flex: 1,
                          }}
                        >
                          <span
                            className="mono"
                            style={{
                              fontSize: 11,
                              fontWeight: 800,
                              padding: '3px 7px',
                              borderRadius: 8,
                              color: allStageDone ? UNI.ok : UNI.goldBright,
                              background: allStageDone ? UNI.okSoft : UNI.goldSoft,
                              border: `1px solid ${
                                allStageDone ? UNI.okBorder : UNI.goldBorder
                              }`,
                              flexShrink: 0,
                            }}
                          >
                            S{stage.stageNumber}
                          </span>
                          <span
                            style={{
                              fontSize: 13.5,
                              fontWeight: 700,
                              color: UNI.ink,
                              wordBreak: 'break-word',
                            }}
                          >
                            {stage.title}
                          </span>
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 7,
                            flexShrink: 0,
                          }}
                        >
                          <span className="mono" style={{ fontSize: 11.5, color: UNI.muted }}>
                            {stageDone}/{stage.resources.length}
                          </span>
                          {stageOpen ? (
                            <ChevronUp size={16} color={UNI.muted} aria-hidden="true" />
                          ) : (
                            <ChevronDown size={16} color={UNI.muted} aria-hidden="true" />
                          )}
                        </div>
                      </button>

                      {stageOpen && (
                        <div
                          style={{
                            borderTop: `1px solid ${UNI.line}`,
                            padding: 11,
                            background: UNI.surface,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div style={{ fontSize: 12, color: UNI.muted, lineHeight: 1.4 }}>
                            {stage.summary}
                          </div>

                          {stage.resources.map((res) => {
                            const done = completedResourceSet.has(res.id);
                            const safeUrl = sanitizeHttpUrl(res.url);
                            return (
                              <div
                                key={res.id}
                                style={{
                                  padding: 9,
                                  borderRadius: 10,
                                  background: UNI.card,
                                  border: `1px solid ${done ? UNI.okBorder : UNI.line}`,
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: 8,
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleResourceCompleted(res.id)}
                                  aria-label={
                                    done
                                      ? `Mark ${res.title} incomplete`
                                      : `Mark ${res.title} completed`
                                  }
                                  style={{
                                    minWidth: 44,
                                    minHeight: 44,
                                    borderRadius: 9,
                                    background: done ? UNI.okSoft : UNI.surface,
                                    border: `1px solid ${done ? UNI.okBorder : UNI.lineStrong}`,
                                    color: done ? UNI.ok : UNI.muted,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                  }}
                                >
                                  {done && (
                                    <Check size={15} strokeWidth={2.6} aria-hidden="true" />
                                  )}
                                </button>

                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div
                                    style={{
                                      fontSize: 13,
                                      fontWeight: 700,
                                      color: UNI.ink,
                                      wordBreak: 'break-word',
                                    }}
                                  >
                                    {res.title}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 600,
                                      color: UNI.sapphire,
                                      marginTop: 1,
                                    }}
                                  >
                                    {res.provider}
                                  </div>
                                  <div
                                    style={{
                                      fontSize: 11.5,
                                      color: UNI.muted,
                                      marginTop: 3,
                                      lineHeight: 1.35,
                                    }}
                                  >
                                    {res.note}
                                  </div>
                                </div>

                                {safeUrl && (
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Open ${res.title}`}
                                    style={{
                                      minWidth: 44,
                                      minHeight: 44,
                                      borderRadius: 9,
                                      background: UNI.surface,
                                      border: `1px solid ${UNI.lineStrong}`,
                                      color: UNI.sapphire,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      textDecoration: 'none',
                                      flexShrink: 0,
                                    }}
                                  >
                                    <ExternalLink size={15} aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Progressive GitHub Portfolio Projects */}
            <section style={cardStyle} aria-label="AI SecOps portfolio projects">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div>
                  <div
                    className="mono"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: '0.07em',
                      color: UNI.gold,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <Award size={12} aria-hidden="true" />
                    GITHUB PORTFOLIO TRACK
                  </div>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: UNI.ink, marginTop: 2 }}>
                    5 Signature AI SecOps Builds
                  </div>
                </div>

                <span
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '4px 9px',
                    borderRadius: 999,
                    color: shippedProjectsCount > 0 ? UNI.ok : UNI.muted,
                    background: shippedProjectsCount > 0 ? UNI.okSoft : UNI.surface,
                    border: `1px solid ${
                      shippedProjectsCount > 0 ? UNI.okBorder : UNI.line
                    }`,
                  }}
                >
                  {shippedProjectsCount}/{AI_SECOPS_PORTFOLIO_PROJECTS.length} Shipped
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {AI_SECOPS_PORTFOLIO_PROJECTS.map((proj) => {
                  const status: UniProjectStatus =
                    university.projectStatuses[proj.id] ?? 'planned';
                  const statusMeta = PROJECT_STATUS_META[status];
                  return (
                    <div
                      key={proj.id}
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        background: UNI.cardElevated,
                        border: `1px solid ${
                          status === 'shipped'
                            ? UNI.okBorder
                            : status === 'building'
                              ? UNI.sapphireBorder
                              : UNI.line
                        }`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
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
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span
                              className="mono"
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: 999,
                                color: UNI.goldBright,
                                background: UNI.goldSoft,
                                border: `1px solid ${UNI.goldBorder}`,
                              }}
                            >
                              {proj.yearTarget}
                            </span>
                            <span style={{ fontSize: 14.5, fontWeight: 700, color: UNI.ink }}>
                              {proj.title}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => cycleProjectStatus(proj.id)}
                          aria-label={`Cycle status for ${proj.title}, currently ${statusMeta.label}`}
                          style={{
                            minHeight: 44,
                            padding: '0 12px',
                            borderRadius: 10,
                            background: statusMeta.bg,
                            border: `1px solid ${statusMeta.border}`,
                            color: statusMeta.color,
                            fontSize: 12,
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            flexShrink: 0,
                          }}
                        >
                          {status === 'shipped' ? (
                            <Check size={13} aria-hidden="true" />
                          ) : status === 'building' ? (
                            <Sparkles size={13} aria-hidden="true" />
                          ) : (
                            <CalendarIcon size={13} aria-hidden="true" />
                          )}
                          <span>{statusMeta.label}</span>
                        </button>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {proj.stack.map((tech) => (
                          <span
                            key={tech}
                            className="mono"
                            style={{
                              fontSize: 10.5,
                              color: UNI.inkSoft,
                              background: UNI.surface,
                              border: `1px solid ${UNI.line}`,
                              padding: '2px 7px',
                              borderRadius: 999,
                            }}
                          >
                            {tech}
                          </span>
                        ))}
                      </div>

                      <div style={{ fontSize: 12.5, color: UNI.inkSoft, lineHeight: 1.4 }}>
                        {proj.summary}
                      </div>
                      <div style={{ fontSize: 11.5, color: UNI.muted, lineHeight: 1.35 }}>
                        <strong style={{ color: UNI.gold }}>Proves:</strong> {proj.proves}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};
