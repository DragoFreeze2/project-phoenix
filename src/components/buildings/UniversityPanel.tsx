import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Button as GlassButton, SegmentedControl as GlassSegmented } from 'glisse';
import {
  Award,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AI_SECOPS_PORTFOLIO_PROJECTS,
  AI_SECOPS_ROADMAP,
  UKH_ACADEMIC_CALENDAR_2026_2027,
  UKH_CS_AI_CURRICULUM,
  UKH_HANDBOOK_RULES,
  UKH_MDH_WEEKLY_PLAN,
  UKH_YEAR_ORDER,
  UKH_YEAR_WEIGHTS,
  UNI_SUBJECT_BOOSTERS,
  buildModulePathway,
  getModulesForTerm,
  getUkhGradeBand,
  type ModulePathwayNode,
  type UkhCalendarEntry,
  type UkhModule,
} from '../../data/universityData';
import { triggerHaptic } from '../../services/haptics';
import {
  buildMdhContextForAlert,
  fetchMoodleAlertFromWorker,
  generateMoodleAlertOverview,
  type MoodleAlert,
  type MoodleAlertOverview,
} from '../../services/moodleAiOverview';
import {
  decodeHtmlEntities,
  isMoodleAttendanceNoise,
  mergeMoodleApiData,
  mergeMoodleDeadlines,
  syncMoodleApiFromWorker,
  syncMoodleCalendarFromWorker,
} from '../../services/moodleSync';
import { syncMoodleAlertsToDeadlines } from '../../services/moodleAutoExam';
import { getCourseStudyStats } from '../../services/ukhStudyAi';
import { StudyPrepModal } from '../university/StudyPrepModal';
import type { InAppFileItem } from '../university/InAppFileViewer';
import type {
  UniDay,
  UniDeadline,
  UniDeadlineKind,
  UniGradeItem,
  UniModuleRecord,
  UniMoodleMaterialType,
  UniProjectStatus,
  UniTimetableSlot,
  UniYear,
  UniversityState,
} from '../../types/phoenix';
import { clampNumber, newId, sanitizeHttpUrl } from '../../utils/safety';

const LazyInAppFileViewer = React.lazy(() => import('../university/InAppFileViewer'));

const IN_APP_FILE_EXT_RE =
  /\.(pdf|docx?|pptx?|xlsx?|csv|txt|md|java|py|json|xml|fprg|png|jpe?g|webp|gif)(?:[?#]|$)/i;

function isInAppViewableFile(
  url: string,
  materialType?: UniMoodleMaterialType,
  isPluginFile?: boolean
): boolean {
  if (materialType === 'link' && !isPluginFile && !IN_APP_FILE_EXT_RE.test(url)) {
    return false;
  }
  if (isPluginFile || url.includes('pluginfile.php')) {
    return true;
  }
  if (materialType === 'pdf' || materialType === 'doc' || materialType === 'slides') {
    return true;
  }
  return IN_APP_FILE_EXT_RE.test(url);
}

export interface UniversityPanelProps {
  university: UniversityState;
  onUpdateUniversity: (updater: (prev: UniversityState) => UniversityState) => void;
  pushWorkerUrl?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  pendingMoodleAlertId?: string | null;
  onConsumeMoodleAlert?: () => void;
  onOpenPhoenixAI?: (prompt?: string) => void;
  onClose?: () => void;
}

type TimetableWeekday = UniDay | 'Fri';

type UniView =
  | { kind: 'home' }
  | {
      kind: 'class-day';
      slotId: string;
      slotSnapshot: UniTimetableSlot;
      module: UkhModule;
      day: TimetableWeekday;
    }
  | { kind: 'subject'; module: UkhModule; returnTo: 'home' | 'curriculum' }
  | { kind: 'calendar' }
  | { kind: 'curriculum' }
  | { kind: 'roadmap' }
  | { kind: 'handbook' };

const UNI_DAYS: UniDay[] = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
const ALL_WEEKDAYS: TimetableWeekday[] = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const CORE_DAYS: TimetableWeekday[] = ['Sat', 'Mon', 'Tue'];

const WEEKDAY_FULL_NAMES: Record<TimetableWeekday, string> = {
  Sat: 'Saturday',
  Sun: 'Sunday',
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
};

const JS_WEEKDAY_TO_WEEKDAY: Record<number, TimetableWeekday> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

function getTodayWeekday(now: Date = new Date()): TimetableWeekday {
  return JS_WEEKDAY_TO_WEEKDAY[now.getDay()] ?? 'Sat';
}

const MODULE_PALETTE = ['#d4a84b', '#60a5fa', '#34d399', '#f472b6', '#38bdf8', '#fbbf24'];

const DEADLINE_KIND_OPTIONS: Array<{ id: UniDeadlineKind; label: string }> = [
  { id: 'exam', label: 'Exam' },
  { id: 'worksheet', label: 'Worksheet' },
  { id: 'project', label: 'Project' },
  { id: 'homework', label: 'Homework' },
  { id: 'announcement', label: 'Notice' },
  { id: 'event', label: 'Event' },
];

const CLASS_DAY_DEADLINE_KIND_OPTIONS: Array<{ id: UniDeadlineKind; label: string }> = [
  { id: 'homework', label: 'Homework' },
  { id: 'exam', label: 'Exam' },
  { id: 'worksheet', label: 'Worksheet' },
  { id: 'project', label: 'Project' },
];

const DEADLINE_KIND_LABELS: Record<UniDeadlineKind, string> = {
  exam: 'Exam',
  worksheet: 'Worksheet',
  project: 'Project',
  homework: 'Homework',
  announcement: 'Notice',
  event: 'Event',
};

const DEADLINE_KIND_COLORS: Record<UniDeadlineKind, string> = {
  exam: '#f87171',
  homework: '#60a5fa',
  worksheet: '#fbbf24',
  project: '#34d399',
  announcement: '#d4a84b',
  event: '#a78bfa',
};

const CALENDAR_CATEGORY_META: Record<
  UkhCalendarEntry['category'],
  { label: string; color: string }
> = {
  exam: { label: 'Exam', color: '#f87171' },
  holiday: { label: 'Holiday', color: '#34d399' },
  results: { label: 'Results', color: '#d4a84b' },
  academic: { label: 'Academic', color: '#60a5fa' },
};

const SCORE_PRESETS = ['Quiz', 'Worksheet', 'Midterm', 'Final'];

const PROJECT_STATUS_ORDER: UniProjectStatus[] = ['planned', 'building', 'shipped'];

const PROJECT_STATUS_META: Record<UniProjectStatus, { label: string; color: string }> = {
  planned: { label: 'Planned', color: '#8d96ab' },
  building: { label: 'Building', color: '#60a5fa' },
  shipped: { label: 'Shipped', color: '#34d399' },
};

const EMPTY_MODULE_RECORD: UniModuleRecord = {
  items: [],
  attended: 0,
  missed: 0,
};

const MATERIAL_BADGE_META: Record<UniMoodleMaterialType, { label: string; color: string }> = {
  pdf: { label: 'PDF', color: '#f87171' },
  slides: { label: 'PPT', color: '#fbbf24' },
  doc: { label: 'DOC', color: '#60a5fa' },
  link: { label: 'LINK', color: '#34d399' },
  file: { label: 'FILE', color: '#a78bfa' },
};

/* ============================================================================
   HELPERS
   ============================================================================ */

function splitCourseTitle(title: string): { code: string | null; name: string } {
  const idx = title.indexOf(' · ');
  if (idx > 0 && idx <= 12) {
    return {
      code: title.slice(0, idx).trim(),
      name: title.slice(idx + 3).trim(),
    };
  }
  return { code: null, name: title.trim() };
}

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function getModuleAccent(moduleOrTitle: UkhModule | string): string {
  const title = typeof moduleOrTitle === 'string' ? moduleOrTitle : moduleOrTitle.title;
  const id = typeof moduleOrTitle === 'string' ? '' : moduleOrTitle.id;
  const upper = title.toUpperCase();

  if (id === 'ukh-ug1-s1-cfdl' || upper.includes('CSE109')) return '#d4a84b';
  if (id === 'ukh-ug1-s1-emai' || upper.includes('MAT119')) return '#60a5fa';
  if (id === 'ukh-ug1-s1-pst' || upper.includes('CSE102')) return '#34d399';
  if (id === 'ukh-ug1-s1-eng1' || upper.includes('ENG103')) return '#f472b6';

  const curIdx = UKH_CS_AI_CURRICULUM.findIndex(
    (m) => (id && m.id === id) || m.title.toLowerCase() === title.toLowerCase()
  );
  if (curIdx >= 0) {
    return MODULE_PALETTE[curIdx % MODULE_PALETTE.length];
  }
  return MODULE_PALETTE[hashString(title) % MODULE_PALETTE.length];
}

function findOrCreateModuleForTitle(
  title: string,
  currentYear: UniYear,
  currentSemester: 1 | 2
): UkhModule {
  const trimmed = title.trim();
  const lower = trimmed.toLowerCase();
  const { code } = splitCourseTitle(trimmed);

  const exact = UKH_CS_AI_CURRICULUM.find((m) => m.title.toLowerCase() === lower);
  if (exact) return exact;

  if (code) {
    const codeUpper = code.toUpperCase();
    const byCode = UKH_CS_AI_CURRICULUM.find((m) =>
      m.title.toUpperCase().startsWith(codeUpper)
    );
    if (byCode) return byCode;
  }

  const partial = UKH_CS_AI_CURRICULUM.find(
    (m) => m.title.toLowerCase().includes(lower) || lower.includes(m.title.toLowerCase())
  );
  if (partial) return partial;

  const slug = lower.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom';
  return {
    id: `custom-${slug}`,
    year: currentYear,
    semester: currentSemester,
    title: trimmed,
    topics: [],
  };
}

function matchesModuleTitle(candidate: string | undefined, mod: UkhModule): boolean {
  if (!candidate) return false;
  const cLower = candidate.trim().toLowerCase();
  const mLower = mod.title.trim().toLowerCase();
  if (cLower === mLower) return true;
  const cCode = splitCourseTitle(candidate).code;
  const mCode = splitCourseTitle(mod.title).code;
  if (cCode && mCode && cCode.toUpperCase() === mCode.toUpperCase()) return true;
  return false;
}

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

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatCalendarDate(dateKey: string, endDateKey?: string): string {
  const a = parseDateParts(dateKey);
  const aMon = SHORT_MONTHS[a.month - 1] ?? 'Jan';
  if (!endDateKey || endDateKey === dateKey) {
    return `${aMon} ${a.day}`;
  }
  const b = parseDateParts(endDateKey);
  const bMon = SHORT_MONTHS[b.month - 1] ?? 'Jan';
  if (a.month === b.month) {
    return `${aMon} ${a.day}–${b.day}`;
  }
  return `${aMon} ${a.day}–${bMon} ${b.day}`;
}

function formatDeadlineCountdown(dateKey: string, todayKey: string): string {
  const delta = diffDays(todayKey, dateKey);
  if (delta < 0) return `${Math.abs(delta)}d ago`;
  if (delta === 0) return 'Today';
  if (delta === 1) return 'Tomorrow';
  if (delta <= 14) return `in ${delta}d`;
  return formatCalendarDate(dateKey);
}

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function formatShortWeekday(dateKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return '';
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return SHORT_WEEKDAYS[dt.getDay()] ?? '';
}

function computeModuleStats(record: UniModuleRecord): {
  totalWeight: number;
  weightedPct: number | null;
  attendancePct: number | null;
  totalSessions: number;
} {
  let totalWeight = 0;
  let earnedPoints = 0;
  for (const item of record.items) {
    const w = clampNumber(item.weight, 0, 100, 0);
    const s = clampNumber(item.score, 0, 100, 0);
    totalWeight += w;
    earnedPoints += (s * w) / 100;
  }
  const weightedPct = totalWeight > 0 ? (earnedPoints / totalWeight) * 100 : null;
  const attended = Math.max(0, Math.round(record.attended));
  const missed = Math.max(0, Math.round(record.missed));
  const totalSessions = attended + missed;
  const attendancePct = totalSessions > 0 ? (attended / totalSessions) * 100 : null;
  return { totalWeight, weightedPct, attendancePct, totalSessions };
}

/* ============================================================================
   MAIN COMPONENT
   ============================================================================ */

export const UniversityPanel: React.FC<UniversityPanelProps> = ({
  university,
  onUpdateUniversity,
  pushWorkerUrl,
  geminiApiKey,
  geminiModel,
  pendingMoodleAlertId,
  onConsumeMoodleAlert,
  onOpenPhoenixAI,
  onClose,
}) => {
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const deadlinesSectionRef = useRef<HTMLElement>(null);

  const [view, setView] = useState<UniView>({ kind: 'home' });
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [termPickerOpen, setTermPickerOpen] = useState(false);

  /* Moodle Calendar & Full API Sync state */
  const trimmedWorkerUrl = (() => {
    const raw = (pushWorkerUrl ?? '').trim().replace(/\/+$/, '');
    if (!raw) return '';
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  })();
  const [moodleSyncing, setMoodleSyncing] = useState(false);
  const [moodleStatus, setMoodleStatus] = useState<{ text: string; isError?: boolean } | null>(null);

  /* Moodle Push Alert -> On-Demand Gemini AI Overview state */
  const activeMoodleAlertId = pendingMoodleAlertId?.trim() || null;
  const [alertState, setAlertState] = useState<{
    id: string;
    alert: MoodleAlert | null;
    error: string | null;
    overview: MoodleAlertOverview | null;
    overviewLoading: boolean;
  } | null>(null);
  const [rawSnippetExpandedForId, setRawSnippetExpandedForId] = useState<string | null>(null);

  const isCurrentAlertLoaded = Boolean(
    activeMoodleAlertId && alertState?.id === activeMoodleAlertId
  );
  const moodleAlertLoading = Boolean(activeMoodleAlertId && !isCurrentAlertLoaded);
  const moodleAlertData = isCurrentAlertLoaded ? (alertState?.alert ?? null) : null;
  const moodleAlertError = isCurrentAlertLoaded ? (alertState?.error ?? null) : null;
  const moodleOverviewLoading = isCurrentAlertLoaded ? Boolean(alertState?.overviewLoading) : false;
  const moodleOverview = isCurrentAlertLoaded ? (alertState?.overview ?? null) : null;
  const rawSnippetExpanded = Boolean(
    activeMoodleAlertId && rawSnippetExpandedForId === activeMoodleAlertId
  );

  const closeMoodleAlertView = () => {
    setRawSnippetExpandedForId(null);
    onConsumeMoodleAlert?.();
  };

  useEffect(() => {
    if (!activeMoodleAlertId) return;
    let cancelled = false;

    const loadAlertAndOverview = async () => {
      if (!trimmedWorkerUrl) {
        await Promise.resolve();
        if (!cancelled) {
          setAlertState({
            id: activeMoodleAlertId,
            alert: null,
            error: 'Configure your Push Worker URL in Settings to load Moodle alerts.',
            overview: null,
            overviewLoading: false,
          });
        }
        return;
      }

      const res = await fetchMoodleAlertFromWorker(trimmedWorkerUrl, activeMoodleAlertId);
      if (cancelled) return;

      if (!res.ok || !res.alert) {
        setAlertState({
          id: activeMoodleAlertId,
          alert: null,
          error: res.error || 'Unable to load Moodle alert.',
          overview: null,
          overviewLoading: false,
        });
        return;
      }

      const fetchedAlert = res.alert;
      setAlertState({
        id: activeMoodleAlertId,
        alert: fetchedAlert,
        error: null,
        overview: null,
        overviewLoading: true,
      });

      const mdhContext = buildMdhContextForAlert(fetchedAlert);
      const overview = await generateMoodleAlertOverview({
        alert: fetchedAlert,
        geminiApiKey,
        geminiModel,
        workerUrl: trimmedWorkerUrl,
        mdhContext,
      });

      if (!cancelled) {
        setAlertState({
          id: activeMoodleAlertId,
          alert: fetchedAlert,
          error: null,
          overview,
          overviewLoading: false,
        });
      }
    };

    void loadAlertAndOverview();
    return () => {
      cancelled = true;
    };
  }, [activeMoodleAlertId, trimmedWorkerUrl, geminiApiKey, geminiModel]);

  useEffect(() => {
    if (!moodleStatus) return;
    const t = window.setTimeout(() => setMoodleStatus(null), 3000);
    return () => window.clearTimeout(t);
  }, [moodleStatus]);

  const handleSyncMoodle = async () => {
    if (!trimmedWorkerUrl || moodleSyncing) return;
    setMoodleSyncing(true);
    try {
      const [calSettled, apiSettled, alertExamSettled] = await Promise.allSettled([
        syncMoodleCalendarFromWorker(trimmedWorkerUrl),
        syncMoodleApiFromWorker(trimmedWorkerUrl),
        syncMoodleAlertsToDeadlines({
          workerUrl: trimmedWorkerUrl,
          geminiApiKey,
          geminiModel,
          university,
          todayKey: toDateKey(new Date()),
        }),
      ]);

      const calRes = calSettled.status === 'fulfilled' ? calSettled.value : null;
      const apiRes = apiSettled.status === 'fulfilled' ? apiSettled.value : null;
      const alertExamRes =
        alertExamSettled.status === 'fulfilled' ? alertExamSettled.value : null;
      const calOk = Boolean(calRes?.ok);
      const apiOk = Boolean(apiRes?.ok);
      const addedExams = alertExamRes?.addedDeadlines ?? [];

      if (!calOk && !apiOk && addedExams.length === 0) {
        const errText =
          (apiRes && apiRes.configured && apiRes.error) ||
          (calRes && calRes.configured && calRes.error) ||
          apiRes?.error ||
          calRes?.error ||
          'Moodle sync failed';
        setMoodleStatus({ text: errText, isError: true });
        return;
      }

      const apiPreview = apiOk && apiRes ? mergeMoodleApiData(university, apiRes.courses) : null;

      onUpdateUniversity((prev) => {
        let next = prev;
        if (calOk && calRes) {
          const mergedCal = mergeMoodleDeadlines(next.deadlines, calRes.events);
          next = {
            ...next,
            deadlines: mergedCal.deadlines,
          };
        }
        if (apiOk && apiRes) {
          const mergedApi = mergeMoodleApiData(next, apiRes.courses);
          next = mergedApi.university;
        }
        if (addedExams.length > 0) {
          const existingKeys = new Set(
            next.deadlines.map((d) => `${d.date}|${d.title.trim().toLowerCase().slice(0, 28)}`)
          );
          const fresh = addedExams.filter(
            (d) => !existingKeys.has(`${d.date}|${d.title.trim().toLowerCase().slice(0, 28)}`)
          );
          if (fresh.length > 0) {
            next = {
              ...next,
              deadlines: [...next.deadlines, ...fresh],
            };
          }
        }
        return next;
      });

      const parts: string[] = [];
      if (calOk && calRes) {
        parts.push(`${calRes.events.length} ${calRes.events.length === 1 ? 'task' : 'tasks'}`);
      }
      if (addedExams.length > 0) {
        parts.push(
          `${addedExams.length} announced ${addedExams.length === 1 ? 'exam' : 'exams'}`
        );
      }
      if (apiOk && apiPreview) {
        parts.push(
          `${apiPreview.gradesSynced} ${apiPreview.gradesSynced === 1 ? 'grade' : 'grades'}`
        );
        parts.push(
          `${apiPreview.filesSynced} ${apiPreview.filesSynced === 1 ? 'file' : 'files'}`
        );
      }
      setMoodleStatus({
        text: `Synced ${parts.join(' · ')}`,
      });
    } catch {
      setMoodleStatus({ text: 'Moodle sync failed', isError: true });
    } finally {
      setMoodleSyncing(false);
    }
  };

  /* Timetable state — exact single day, skipping off-days to the next scheduled class day */
  const [selectedDay, setSelectedDay] = useState<TimetableWeekday>(() => {
    const today = getTodayWeekday();
    const startIdx = ALL_WEEKDAYS.indexOf(today);
    for (let offset = 0; offset < ALL_WEEKDAYS.length; offset += 1) {
      const candidate = ALL_WEEKDAYS[(startIdx + offset) % ALL_WEEKDAYS.length];
      if (university.timetable.some((s) => s.day === candidate)) {
        return candidate;
      }
    }
    return CORE_DAYS[0];
  });
  const [manageTimetable, setManageTimetable] = useState(false);
  const [showAddClass, setShowAddClass] = useState(false);
  const [classDayDraft, setClassDayDraft] = useState<UniDay>('Mon');
  const [classStartDraft, setClassStartDraft] = useState('09:00');
  const [classEndDraft, setClassEndDraft] = useState('10:30');
  const [classModuleChoice, setClassModuleChoice] = useState<string>('');
  const [classCustomModule, setClassCustomModule] = useState('');
  const [classRoomDraft, setClassRoomDraft] = useState('');
  const [classKindDraft, setClassKindDraft] = useState<UniTimetableSlot['kind']>('lecture');
  const [classError, setClassError] = useState<string | null>(null);

  /* Deadlines state */
  const [showAddDeadline, setShowAddDeadline] = useState(false);
  const [dlTitleDraft, setDlTitleDraft] = useState('');
  const [dlKindDraft, setDlKindDraft] = useState<UniDeadlineKind>('exam');
  const [dlDateDraft, setDlDateDraft] = useState<string>(() => toDateKey(new Date()));
  const [dlTimeDraft, setDlTimeDraft] = useState('');
  const [dlModuleDraft, setDlModuleDraft] = useState('');

  /* Subject Hub state */
  const [showAddGrade, setShowAddGrade] = useState(false);
  const [gradeLabelDraft, setGradeLabelDraft] = useState('');
  const [gradeScoreDraft, setGradeScoreDraft] = useState('');
  const [gradeWeightDraft, setGradeWeightDraft] = useState('');
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [showSubjectDeadlineForm, setShowSubjectDeadlineForm] = useState(false);
  const [subDlTitle, setSubDlTitle] = useState('');
  const [subDlKind, setSubDlKind] = useState<UniDeadlineKind>('exam');
  const [subDlDate, setSubDlDate] = useState<string>(() => toDateKey(new Date()));
  const [subDlTime, setSubDlTime] = useState('');
  const [expandedPathwayNodeId, setExpandedPathwayNodeId] = useState<string | null>(null);
  const [studyPrepOpen, setStudyPrepOpen] = useState(false);
  const [, setStudyPrepVersion] = useState(0);
  const [activeViewerFile, setActiveViewerFile] = useState<InAppFileItem | null>(null);

  const openInAppFile = (file: InAppFileItem) => {
    triggerHaptic('light');
    setActiveViewerFile(file);
  };

  /* Class Day Overview state */
  const [checkInFeedback, setCheckInFeedback] = useState<{
    slotId: string;
    status: 'attended' | 'missed';
    ts: number;
  } | null>(null);
  const [showClassDayTaskForm, setShowClassDayTaskForm] = useState(false);
  const [cdTitle, setCdTitle] = useState('');
  const [cdKind, setCdKind] = useState<UniDeadlineKind>('homework');
  const [cdDate, setCdDate] = useState<string>(() => toDateKey(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const todayKey = useMemo(() => toDateKey(new Date(nowTick)), [nowTick]);
  const todayWeekday = useMemo(() => getTodayWeekday(new Date(nowTick)), [nowTick]);

  const termModules = useMemo(
    () => getModulesForTerm(university.currentYear, university.currentSemester),
    [university.currentYear, university.currentSemester]
  );

  const navigateView = (next: UniView) => {
    setView(next);
    setTermPickerOpen(false);
    setShowAddGrade(false);
    setGradeError(null);
    setShowSubjectDeadlineForm(false);
    setShowClassDayTaskForm(false);
    setCheckInFeedback(null);
    setExpandedPathwayNodeId(null);
    setStudyPrepOpen(false);
    requestAnimationFrame(() => {
      scrollBodyRef.current?.scrollTo({ top: 0 });
    });
  };

  const handleTogglePathwayNode = (moduleId: string, node: ModulePathwayNode) => {
    triggerHaptic(node.status === 'done' ? 'light' : 'success');
    onUpdateUniversity((prev) => {
      const existing = prev.completedPathwayNodes?.[moduleId] ?? [];
      const isPastByDate = node.endDate < todayKey;
      const currentlyDone = node.status === 'done';
      const nextList = existing.filter((id) => id !== node.id && id !== `!${node.id}`);
      if (currentlyDone) {
        if (isPastByDate) nextList.push(`!${node.id}`);
      } else if (!isPastByDate) {
        nextList.push(node.id);
      }
      const nextMap = { ...(prev.completedPathwayNodes ?? {}) };
      if (nextList.length > 0) {
        nextMap[moduleId] = nextList;
      } else {
        delete nextMap[moduleId];
      }
      return {
        ...prev,
        completedPathwayNodes: nextMap,
      };
    });
  };

  const openSubjectHub = (mod: UkhModule, returnTo: 'home' | 'curriculum') => {
    triggerHaptic('light');
    navigateView({ kind: 'subject', module: mod, returnTo });
  };

  const openClassDayOverview = (
    slot: UniTimetableSlot,
    mod: UkhModule,
    day: TimetableWeekday
  ) => {
    triggerHaptic('light');
    navigateView({
      kind: 'class-day',
      slotId: slot.id,
      slotSnapshot: slot,
      module: mod,
      day,
    });
  };

  /* ============================================================================
     TIMETABLE DERIVED DATA & HANDLERS (EXACT SINGLE DAY)
     ============================================================================ */

  const visibleDays = useMemo<TimetableWeekday[]>(() => {
    const daySet = new Set<TimetableWeekday>(CORE_DAYS);
    for (const slot of university.timetable) {
      daySet.add(slot.day);
    }
    return ALL_WEEKDAYS.filter((d) => daySet.has(d));
  }, [university.timetable]);

  const activeDay: TimetableWeekday = visibleDays.includes(selectedDay)
    ? selectedDay
    : (visibleDays[0] ?? CORE_DAYS[0]);

  const activeDaySlots = useMemo<UniTimetableSlot[]>(() => {
    return university.timetable
      .filter((s) => s.day === activeDay)
      .slice()
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [university.timetable, activeDay]);

  let nextClassDayInfo: { day: TimetableWeekday; count: number } | null = null;
  const activeDayIdx = ALL_WEEKDAYS.indexOf(activeDay);
  for (let offset = 1; offset <= ALL_WEEKDAYS.length; offset += 1) {
    const candidate = ALL_WEEKDAYS[(activeDayIdx + offset) % ALL_WEEKDAYS.length];
    const count = university.timetable.filter((s) => s.day === candidate).length;
    if (count > 0) {
      nextClassDayInfo = { day: candidate, count };
      break;
    }
  }

  const openAddClassForm = () => {
    const defaultDay: UniDay = activeDay === 'Fri' ? 'Sat' : activeDay;
    setClassDayDraft(defaultDay);
    setClassModuleChoice(termModules[0]?.title ?? '__custom__');
    setClassCustomModule('');
    setClassRoomDraft('');
    setClassKindDraft('lecture');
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
    setShowAddClass(false);
    setClassError(null);
  };

  const handleDeleteClass = (slotId: string) => {
    onUpdateUniversity((prev) => ({
      ...prev,
      timetable: prev.timetable.filter((s) => s.id !== slotId),
    }));
  };

  /* ============================================================================
     DEADLINES DERIVED DATA & HANDLERS
     ============================================================================ */

  const sortedDeadlines = useMemo(() => {
    return university.deadlines
      .filter((d) => !(d.id.startsWith('moodle-') && isMoodleAttendanceNoise(d.title, d.notes)))
      .slice()
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return (a.time ?? '99:99').localeCompare(b.time ?? '99:99');
      });
  }, [university.deadlines]);

  const activeDeadlines = useMemo(
    () => sortedDeadlines.filter((d) => !d.completed),
    [sortedDeadlines]
  );

  const handleQuickAddDeadlineFromHeader = () => {
    setTermPickerOpen(false);
    setShowAddDeadline(true);
    setDlDateDraft(todayKey);
    requestAnimationFrame(() => {
      deadlinesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleSaveDeadline = (e: React.FormEvent) => {
    e.preventDefault();
    const title = dlTitleDraft.trim();
    if (!title) return;
    const nextItem: UniDeadline = {
      id: newId('dl'),
      title,
      date: dlDateDraft || todayKey,
      time: dlTimeDraft.trim() || undefined,
      moduleTitle: dlModuleDraft || undefined,
      kind: dlKindDraft,
      completed: false,
    };
    onUpdateUniversity((prev) => ({
      ...prev,
      deadlines: [...prev.deadlines, nextItem],
    }));
    setDlTitleDraft('');
    setDlTimeDraft('');
    setDlModuleDraft('');
    setShowAddDeadline(false);
  };

  const handleToggleDeadline = (deadlineId: string) => {
    const target = university.deadlines.find((d) => d.id === deadlineId);
    triggerHaptic(target?.completed ? 'light' : 'success');
    onUpdateUniversity((prev) => ({
      ...prev,
      deadlines: prev.deadlines.map((d) =>
        d.id === deadlineId ? { ...d, completed: !d.completed } : d
      ),
    }));
  };

  const handleDeleteDeadline = (deadlineId: string) => {
    onUpdateUniversity((prev) => ({
      ...prev,
      deadlines: prev.deadlines.filter((d) => d.id !== deadlineId),
    }));
  };

  /* ============================================================================
     ACADEMIC CALENDAR DERIVED DATA
     ============================================================================ */

  const nextCalendarEntry = useMemo<UkhCalendarEntry | null>(() => {
    return (
      UKH_ACADEMIC_CALENDAR_2026_2027.find((entry) => (entry.endDate ?? entry.date) >= todayKey) ??
      UKH_ACADEMIC_CALENDAR_2026_2027[0] ??
      null
    );
  }, [todayKey]);
  const nextCalendarId = nextCalendarEntry?.id ?? null;

  /* ============================================================================
     MODULE RECORD, ROADMAP & PROJECT HANDLERS
     ============================================================================ */

  const updateModuleRecord = (
    moduleId: string,
    updater: (rec: UniModuleRecord) => UniModuleRecord
  ) => {
    onUpdateUniversity((prev) => {
      const existing = prev.moduleRecords[moduleId] ?? EMPTY_MODULE_RECORD;
      return {
        ...prev,
        moduleRecords: {
          ...prev.moduleRecords,
          [moduleId]: updater(existing),
        },
      };
    });
  };

  const handleStepAttendance = (
    moduleId: string,
    field: 'attended' | 'missed',
    delta: 1 | -1
  ) => {
    updateModuleRecord(moduleId, (rec) => ({
      ...rec,
      [field]: Math.max(0, Math.round(rec[field]) + delta),
    }));
  };

  const handleAddGradeItem = (moduleId: string, e: React.FormEvent) => {
    e.preventDefault();
    const label = gradeLabelDraft.trim();
    const score = Number(gradeScoreDraft);
    const weight = Number(gradeWeightDraft);
    if (!label) {
      setGradeError('Enter an assessment title.');
      return;
    }
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      setGradeError('Score must be 0–100%.');
      return;
    }
    if (!Number.isFinite(weight) || weight <= 0 || weight > 100) {
      setGradeError('Weight must be 1–100%.');
      return;
    }
    const item: UniGradeItem = {
      id: newId('grd'),
      label,
      score: Math.round(score * 10) / 10,
      weight: Math.round(weight * 10) / 10,
    };
    updateModuleRecord(moduleId, (rec) => ({
      ...rec,
      items: [...rec.items, item],
    }));
    setGradeLabelDraft('');
    setGradeScoreDraft('');
    setGradeWeightDraft('');
    setGradeError(null);
    setShowAddGrade(false);
  };

  const handleDeleteGradeItem = (moduleId: string, itemId: string) => {
    updateModuleRecord(moduleId, (rec) => ({
      ...rec,
      items: rec.items.filter((it) => it.id !== itemId),
    }));
  };

  const handleSaveSubjectDeadline = (mod: UkhModule, e: React.FormEvent) => {
    e.preventDefault();
    const title = subDlTitle.trim();
    if (!title) return;
    const nextItem: UniDeadline = {
      id: newId('dl'),
      title,
      date: subDlDate || todayKey,
      time: subDlTime.trim() || undefined,
      moduleTitle: mod.title,
      kind: subDlKind,
      completed: false,
    };
    onUpdateUniversity((prev) => ({
      ...prev,
      deadlines: [...prev.deadlines, nextItem],
    }));
    setSubDlTitle('');
    setSubDlTime('');
    setShowSubjectDeadlineForm(false);
  };

  const handleClassDayCheckIn = (
    slotId: string,
    moduleId: string,
    status: 'attended' | 'missed'
  ) => {
    triggerHaptic(status === 'attended' ? 'success' : 'medium');
    handleStepAttendance(moduleId, status, 1);
    setCheckInFeedback({ slotId, status, ts: Date.now() });
  };

  const handleSaveClassDayTask = (mod: UkhModule, e: React.FormEvent) => {
    e.preventDefault();
    const title = cdTitle.trim();
    if (!title) return;
    const nextItem: UniDeadline = {
      id: newId('dl'),
      title,
      date: cdDate || todayKey,
      moduleTitle: mod.title,
      kind: cdKind,
      completed: false,
    };
    onUpdateUniversity((prev) => ({
      ...prev,
      deadlines: [...prev.deadlines, nextItem],
    }));
    setCdTitle('');
    setCdKind('homework');
    setShowClassDayTaskForm(false);
  };

  const handleToggleResource = (resourceId: string) => {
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

  const handleCycleProjectStatus = (projectId: string) => {
    onUpdateUniversity((prev) => {
      const current: UniProjectStatus = prev.projectStatuses[projectId] ?? 'planned';
      const idx = PROJECT_STATUS_ORDER.indexOf(current);
      const next = PROJECT_STATUS_ORDER[(idx + 1) % PROJECT_STATUS_ORDER.length];
      return {
        ...prev,
        projectStatuses: {
          ...prev.projectStatuses,
          [projectId]: next,
        },
      };
    });
  };

  const handleSelectTerm = (year: UniYear, semester: 1 | 2) => {
    onUpdateUniversity((prev) => ({
      ...prev,
      currentYear: year,
      currentSemester: semester,
    }));
  };

  const completedSet = useMemo(
    () => new Set(university.completedResourceIds),
    [university.completedResourceIds]
  );
  const shippedProjectCount = useMemo(
    () =>
      AI_SECOPS_PORTFOLIO_PROJECTS.filter(
        (p) => (university.projectStatuses[p.id] ?? 'planned') === 'shipped'
      ).length,
    [university.projectStatuses]
  );

  const viewerOverlay = activeViewerFile ? (
    <Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 90,
            background: '#000000',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#d7d3c8',
            fontSize: '14px',
          }}
        >
          Loading file viewer...
        </div>
      }
    >
      <LazyInAppFileViewer
        file={activeViewerFile}
        onClose={() => setActiveViewerFile(null)}
      />
    </Suspense>
  ) : null;

  /* ============================================================================
     RENDER: MOODLE PUSH ALERT -> ON-DEMAND GEMINI AI OVERVIEW (PITCH-BLACK OLED)
     ============================================================================ */

  if (activeMoodleAlertId !== null) {
    const safeAlertUrl = moodleAlertData?.url ? sanitizeHttpUrl(moodleAlertData.url) : '';
    const isPluginFileUrl = Boolean(safeAlertUrl && safeAlertUrl.includes('pluginfile.php'));
    const isAlertInAppFile = Boolean(
      safeAlertUrl && isInAppViewableFile(safeAlertUrl, undefined, isPluginFileUrl)
    );
    const isMoodleAppDeepLink = Boolean(
      safeAlertUrl && !isAlertInAppFile && /moodle\.ukh\.edu\.krd/i.test(safeAlertUrl)
    );
    const resolvedActionUrl =
      safeAlertUrl && isPluginFileUrl && trimmedWorkerUrl
        ? `${trimmedWorkerUrl}/moodle/file?url=${encodeURIComponent(safeAlertUrl)}`
        : isMoodleAppDeepLink
          ? `moodlemobile://link=${safeAlertUrl}`
          : safeAlertUrl;
    const actionLabel = isAlertInAppFile
      ? 'Open PDF / File'
      : moodleAlertData?.kind === 'material'
        ? 'Open Material'
        : 'Open in Moodle';

    let formattedTimestamp = '';
    if (moodleAlertData?.createdAt) {
      const parsedTs = Date.parse(moodleAlertData.createdAt);
      if (Number.isFinite(parsedTs)) {
        try {
          formattedTimestamp = new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          }).format(new Date(parsedTs));
        } catch {
          formattedTimestamp = moodleAlertData.createdAt.slice(0, 16).replace('T', ' ');
        }
      }
    }

    const alertAccent = moodleAlertData?.course
      ? getModuleAccent(moodleAlertData.course)
      : '#d4a84b';

    return (
      <div
        className="uni-panel uni-alert-view"
        role="region"
        aria-label="Moodle Alert AI Overview"
      >
        <header className="uni-header uni-alert-header">
          <div className="uni-header-left">
            <span className="uni-alert-header-badge">
              <Sparkles size={13} aria-hidden="true" />
              <span>AI Overview</span>
            </span>
          </div>
          <div className="uni-header-actions">
            <button
              type="button"
              className="uni-icon-btn"
              onClick={closeMoodleAlertView}
              aria-label="Close Moodle Alert Overview"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="uni-scroll uni-alert-scroll" ref={scrollBodyRef}>
          {moodleAlertLoading ? (
            <div className="uni-alert-card" aria-busy="true" aria-live="polite">
              <div className="uni-alert-shimmer uni-alert-shimmer-sm" />
              <div className="uni-alert-shimmer uni-alert-shimmer-lg" />
              <div className="uni-alert-shimmer uni-alert-shimmer-md" />
            </div>
          ) : moodleAlertError ? (
            <div className="uni-alert-card" role="alert">
              <p className="uni-alert-error-title">Couldn&apos;t load Moodle alert</p>
              <p className="uni-alert-error-body">{moodleAlertError}</p>
            </div>
          ) : moodleAlertData ? (
            <>
              <section className="uni-alert-hero">
                <div className="uni-alert-meta-row">
                  <span
                    className="uni-alert-course-pill"
                    style={{ borderColor: `${alertAccent}55`, color: alertAccent }}
                  >
                    {moodleAlertData.course || 'UKH Moodle'}
                  </span>
                  {formattedTimestamp && (
                    <span className="uni-alert-time">{formattedTimestamp}</span>
                  )}
                </div>
                <h2 className="uni-alert-title">{moodleAlertData.title}</h2>
              </section>

              <section className="uni-alert-card" aria-label="AI Overview">
                <div className="uni-alert-card-head">
                  <span className="uni-alert-card-label">
                    <Sparkles size={13} aria-hidden="true" />
                    <span>AI Overview</span>
                  </span>
                  {!moodleOverviewLoading && moodleOverview && (
                    <span className="uni-alert-model-tag">
                      {moodleOverview.analyzedFile
                        ? 'Analyzed File · Gemini'
                        : moodleOverview.usedGemini
                          ? 'Gemini AI'
                          : 'Quick Overview'}
                    </span>
                  )}
                </div>

                {moodleOverviewLoading || !moodleOverview ? (
                  <div className="uni-alert-shimmer-stack" aria-busy="true" aria-live="polite">
                    <div className="uni-alert-shimmer uni-alert-shimmer-md" />
                    <div className="uni-alert-shimmer uni-alert-shimmer-lg" />
                    <div className="uni-alert-shimmer uni-alert-shimmer-sm" />
                  </div>
                ) : (
                  <div className="uni-alert-sections">
                    <div className="uni-alert-section">
                      <span className="uni-alert-section-kicker">What&apos;s New</span>
                      <p className="uni-alert-section-text">{moodleOverview.summary}</p>
                    </div>
                    <div className="uni-alert-section">
                      <span className="uni-alert-section-kicker">Key Details</span>
                      <p className="uni-alert-section-text">{moodleOverview.impact}</p>
                    </div>
                    <div className="uni-alert-section">
                      <span className="uni-alert-section-kicker">Next Step</span>
                      <p className="uni-alert-section-text uni-alert-next-text">
                        {moodleOverview.nextStep}
                      </p>
                    </div>

                    {moodleOverview.detectedDeadlines &&
                      moodleOverview.detectedDeadlines.length > 0 && (
                        <div className="uni-alert-section">
                          <span className="uni-alert-section-kicker">Detected Dates</span>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                            {moodleOverview.detectedDeadlines.map((dl, idx) => {
                              const alreadyAdded = university.deadlines.some(
                                (existing) =>
                                  existing.date === dl.date &&
                                  existing.title.toLowerCase() === dl.title.toLowerCase()
                              );
                              return (
                                <div
                                  key={`${dl.title}-${dl.date}-${idx}`}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '10px',
                                    padding: '8px 10px',
                                    borderRadius: '8px',
                                    background: 'rgba(255, 255, 255, 0.03)',
                                    border: '1px solid rgba(255, 255, 255, 0.1)',
                                  }}
                                >
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#f4f1ea' }}>
                                      {dl.title}
                                    </div>
                                    <div className="mono" style={{ fontSize: '11.5px', color: '#9ca3af' }}>
                                      {dl.date}
                                      {dl.time ? ` · ${dl.time}` : ''} · {dl.kind}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={alreadyAdded}
                                    onClick={() => {
                                      onUpdateUniversity((prev) => ({
                                        ...prev,
                                        deadlines: [
                                          {
                                            id: newId('dl'),
                                            title: dl.title,
                                            date: dl.date,
                                            time: dl.time,
                                            moduleTitle: dl.moduleTitle || moodleAlertData.course || undefined,
                                            kind: dl.kind,
                                            completed: false,
                                          },
                                          ...prev.deadlines,
                                        ],
                                      }));
                                    }}
                                    style={{
                                      minHeight: '36px',
                                      padding: '0 12px',
                                      borderRadius: '8px',
                                      border: alreadyAdded
                                        ? '1px solid rgba(52, 211, 153, 0.35)'
                                        : '1px solid rgba(212, 168, 75, 0.45)',
                                      background: alreadyAdded
                                        ? 'rgba(52, 211, 153, 0.12)'
                                        : 'rgba(212, 168, 75, 0.14)',
                                      color: alreadyAdded ? '#34d399' : '#f4f1ea',
                                      fontSize: '12px',
                                      fontWeight: 600,
                                      cursor: alreadyAdded ? 'default' : 'pointer',
                                      flexShrink: 0,
                                    }}
                                  >
                                    {alreadyAdded ? 'Added' : '+ Add'}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                  </div>
                )}
              </section>

              {moodleAlertData.body && (
                <section className="uni-alert-raw-wrap">
                  <button
                    type="button"
                    className="uni-alert-raw-toggle"
                    onClick={() =>
                      setRawSnippetExpandedForId((prev) =>
                        prev === activeMoodleAlertId ? null : activeMoodleAlertId
                      )
                    }
                    aria-expanded={rawSnippetExpanded}
                  >
                    <span>Moodle Message</span>
                    <ChevronDown
                      size={15}
                      className={`uni-alert-raw-chev ${rawSnippetExpanded ? 'open' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {rawSnippetExpanded && (
                    <p className="uni-alert-raw-body">{moodleAlertData.body}</p>
                  )}
                </section>
              )}
            </>
          ) : null}

          <div className="uni-alert-actions">
            {resolvedActionUrl &&
              (isAlertInAppFile ? (
                <button
                  type="button"
                  className="uni-alert-btn-primary"
                  onClick={() =>
                    openInAppFile({
                      title: moodleAlertData?.title || 'Moodle File',
                      url: resolvedActionUrl,
                      originalUrl: safeAlertUrl,
                    })
                  }
                >
                  <span>{actionLabel}</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              ) : (
                <a
                  href={resolvedActionUrl}
                  target={isMoodleAppDeepLink ? undefined : '_blank'}
                  rel={isMoodleAppDeepLink ? undefined : 'noopener noreferrer'}
                  className="uni-alert-btn-primary"
                >
                  <span>{actionLabel}</span>
                  <ExternalLink size={15} aria-hidden="true" />
                </a>
              ))}
            {onOpenPhoenixAI && moodleAlertData && (
              <button
                type="button"
                className="uni-alert-btn-secondary"
                onClick={() => {
                  const summaryCtx = moodleOverview?.summary
                    ? ` Summary: ${moodleOverview.summary}`
                    : '';
                  onOpenPhoenixAI(
                    `Help me with this UKH Moodle update (${moodleAlertData.course || 'UKH'} — ${moodleAlertData.title}).${summaryCtx}`
                  );
                }}
              >
                Ask Phoenix AI
              </button>
            )}
            <button
              type="button"
              className={resolvedActionUrl ? 'uni-alert-btn-secondary' : 'uni-alert-btn-primary'}
              onClick={closeMoodleAlertView}
            >
              Done
            </button>
          </div>
        </div>
        {viewerOverlay}
      </div>
    );
  }

  /* ============================================================================
     RENDER: CLASS DAY OVERVIEW SUB-VIEW (LEVEL 2 → BACK GOES TO SUBJECT HUB)
     ============================================================================ */

  if (view.kind === 'class-day') {
    const slot =
      university.timetable.find((s) => s.id === view.slotId) ?? view.slotSnapshot;
    const mod = view.module;
    const accent = getModuleAccent(mod);
    const { code, name } = splitCourseTitle(mod.title);
    const backCodeLabel = code ?? 'Subject';
    const fullDayName = WEEKDAY_FULL_NAMES[view.day];
    const record = university.moduleRecords[mod.id] ?? EMPTY_MODULE_RECORD;
    const stats = computeModuleStats(record);

    const moduleDeadlines = sortedDeadlines.filter((d) =>
      matchesModuleTitle(d.moduleTitle, mod)
    );

    let attendanceTone: 'muted' | 'ok' | 'warn' | 'danger' = 'muted';
    let attendanceBadge = '80% min';
    if (stats.attendancePct !== null) {
      if (stats.attendancePct < 80) {
        attendanceTone = 'danger';
        attendanceBadge = '<80% · −25% penalty';
      } else if (stats.attendancePct < 85) {
        attendanceTone = 'warn';
        attendanceBadge = '80% min';
      } else {
        attendanceTone = 'ok';
        attendanceBadge = '80% min';
      }
    }

    const activeFeedback =
      checkInFeedback && checkInFeedback.slotId === slot.id ? checkInFeedback : null;

    return (
      <div
        className="uni-panel"
        role="region"
        aria-label={`${name} ${fullDayName} Class Overview`}
      >
        <header className="uni-header">
          <button
            type="button"
            className="uni-back-btn"
            onClick={() => openSubjectHub(mod, 'home')}
            aria-label={`Open ${code ?? name} Subject Hub`}
          >
            <ChevronLeft size={18} aria-hidden="true" />
            <span>{backCodeLabel}</span>
          </button>

          <div className="uni-sub-title-wrap">
            <span className="uni-accent-dot" style={{ background: accent }} aria-hidden="true" />
            <div className="uni-sub-title-text">
              <span className="uni-mono-code">
                {slot.day} · {slot.startTime}–{slot.endTime}
              </span>
              <h2 className="uni-sub-title">{name}</h2>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              className="uni-icon-btn"
              onClick={onClose}
              aria-label="Close University"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </header>

        <div className="uni-scroll" ref={scrollBodyRef}>
          {/* Session Banner */}
          <section className="uni-section uni-classday-section" aria-label="Session details">
            <div className="uni-session-banner">
              <span
                className="uni-card-accent"
                style={{ background: accent }}
                aria-hidden="true"
              />
              <div className="uni-session-banner-body">
                <div className="uni-session-banner-top">
                  <span className="uni-session-day">{fullDayName}</span>
                  <span className="uni-room-badge">
                    {slot.room}
                    {slot.kind !== 'lecture' ? ` · ${slot.kind}` : ''}
                  </span>
                </div>
                <div className="uni-session-time-row">
                  <span className="uni-session-time">
                    {slot.startTime} – {slot.endTime}
                  </span>
                  {code && <span className="uni-class-card-code">{code}</span>}
                </div>
                <div className="uni-session-att-row">
                  <span className={`uni-session-att-pct uni-tone-${attendanceTone}`}>
                    {stats.attendancePct !== null ? `${Math.round(stats.attendancePct)}%` : '—'}
                  </span>
                  <span className={`uni-session-att-meta ${attendanceTone === 'danger' ? 'uni-tone-danger' : ''}`}>
                    {attendanceBadge}
                    {stats.totalSessions > 0
                      ? ` · ${record.attended}/${stats.totalSessions}`
                      : ''}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Session Check-In */}
          <section className="uni-section" aria-label="Session check-in">
            <div className="uni-section-head">
              <span className="uni-section-label">Check-in</span>
              {stats.totalSessions > 0 && (
                <span className="uni-mono-meta">
                  {record.attended}/{stats.totalSessions}
                </span>
              )}
            </div>

            <div className="uni-checkin-wrap">
              <div className="uni-checkin-grid">
                <button
                  type="button"
                  className={`uni-checkin-btn uni-checkin-attended ${
                    activeFeedback?.status === 'attended' ? 'confirmed' : ''
                  }`}
                  onClick={() => handleClassDayCheckIn(slot.id, mod.id, 'attended')}
                >
                  <Check size={16} aria-hidden="true" />
                  <span>Attended</span>
                </button>
                <button
                  type="button"
                  className={`uni-checkin-btn uni-checkin-missed ${
                    activeFeedback?.status === 'missed' ? 'confirmed' : ''
                  }`}
                  onClick={() => handleClassDayCheckIn(slot.id, mod.id, 'missed')}
                >
                  <X size={16} aria-hidden="true" />
                  <span>Missed</span>
                </button>
              </div>
              {activeFeedback && (
                <p
                  className={`uni-checkin-feedback ${
                    activeFeedback.status === 'attended' ? 'uni-tone-ok' : 'uni-tone-danger'
                  }`}
                  role="status"
                  aria-live="polite"
                >
                  {activeFeedback.status === 'attended' ? 'Attended' : 'Missed'} · {record.attended}/
                  {stats.totalSessions}
                  {stats.attendancePct !== null ? ` (${Math.round(stats.attendancePct)}%)` : ''}
                </p>
              )}
            </div>
          </section>

          {/* Tasks for this Class */}
          <section className="uni-section" aria-label="Class tasks">
            <div className="uni-section-head">
              <span className="uni-section-label">Tasks</span>
              <button
                type="button"
                className="uni-text-action"
                onClick={() => {
                  setShowClassDayTaskForm((v) => !v);
                  setCdDate(todayKey);
                }}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            {showClassDayTaskForm && (
              <form
                className="uni-inline-form"
                onSubmit={(e) => handleSaveClassDayTask(mod, e)}
              >
                <div className="uni-form-grid">
                  <input
                    type="text"
                    className="uni-input uni-span-2"
                    placeholder="Title (e.g. Midterm or Lab 2)"
                    value={cdTitle}
                    onChange={(e) => setCdTitle(e.target.value)}
                    aria-label="Homework or exam title"
                  />
                  <select
                    className="uni-input"
                    value={cdKind}
                    onChange={(e) => setCdKind(e.target.value as UniDeadlineKind)}
                    aria-label="Task kind"
                  >
                    {CLASS_DAY_DEADLINE_KIND_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    className="uni-input"
                    value={cdDate}
                    onChange={(e) => setCdDate(e.target.value)}
                    aria-label="Due date"
                  />
                </div>
                <div className="uni-form-actions">
                  <button
                    type="button"
                    className="uni-btn-ghost"
                    onClick={() => setShowClassDayTaskForm(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="uni-btn-primary">
                    Save
                  </button>
                </div>
              </form>
            )}

            {moduleDeadlines.length === 0 ? (
              !showClassDayTaskForm && <div className="uni-quiet-row">No tasks</div>
            ) : (
              <div className="uni-list">
                {moduleDeadlines.map((dl) => {
                  const kindColor = DEADLINE_KIND_COLORS[dl.kind];
                  return (
                    <div
                      key={dl.id}
                      className={`uni-deadline-row ${dl.completed ? 'completed' : ''}`}
                    >
                      <button
                        type="button"
                        className={`uni-check-btn ${dl.completed ? 'checked' : ''}`}
                        onClick={() => handleToggleDeadline(dl.id)}
                        aria-label={
                          dl.completed ? `Mark ${dl.title} incomplete` : `Complete ${dl.title}`
                        }
                      >
                        <span className="uni-check-box">
                          {dl.completed && <Check size={12} aria-hidden="true" />}
                        </span>
                      </button>
                      <div className="uni-row-main">
                        <span className="uni-row-title">{dl.title}</span>
                        <span className="uni-row-sub uni-row-sub-inline">
                          <span
                            className="uni-task-kind"
                            style={{
                              color: kindColor,
                              borderColor: `${kindColor}44`,
                              background: `${kindColor}14`,
                            }}
                          >
                            {DEADLINE_KIND_LABELS[dl.kind]}
                          </span>
                          <span>
                            {formatDeadlineCountdown(dl.date, todayKey)}
                            {dl.time ? ` · ${dl.time}` : ''}
                          </span>
                        </span>
                      </div>
                      <button
                        type="button"
                        className="uni-icon-btn uni-delete-btn"
                        onClick={() => handleDeleteDeadline(dl.id)}
                        aria-label={`Delete ${dl.title}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Compact link to full Subject Hub */}
          <section className="uni-section uni-footer-section" aria-label="Subject Hub">
            <div className="uni-list">
              <button
                type="button"
                className="uni-link-row"
                onClick={() => openSubjectHub(mod, 'home')}
              >
                <span className="uni-link-title">{code ? `${code} Hub` : 'Subject Hub'}</span>
                <span className="uni-link-meta">Grades &amp; syllabus</span>
                <ChevronRight size={16} className="uni-chev" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </div>
    );
  }

  /* ============================================================================
     RENDER: SUBJECT HUB SUB-VIEW
     ============================================================================ */

  if (view.kind === 'subject') {
    const mod = view.module;
    const accent = getModuleAccent(mod);
    const { code, name } = splitCourseTitle(mod.title);
    const record = university.moduleRecords[mod.id] ?? EMPTY_MODULE_RECORD;
    const stats = computeModuleStats(record);
    const gradeBand = stats.weightedPct !== null ? getUkhGradeBand(stats.weightedPct) : null;

    const moduleSlots = university.timetable
      .filter((s) => matchesModuleTitle(s.moduleTitle, mod))
      .slice()
      .sort((a, b) => {
        const da = UNI_DAYS.indexOf(a.day);
        const db = UNI_DAYS.indexOf(b.day);
        if (da !== db) return da - db;
        return a.startTime.localeCompare(b.startTime);
      });

    const moduleDeadlines = sortedDeadlines.filter((d) =>
      matchesModuleTitle(d.moduleTitle, mod)
    );

    const matchedBoosters = UNI_SUBJECT_BOOSTERS.filter((b) =>
      b.matchedTopics.some((t) => matchesModuleTitle(t, mod))
    );

    const moduleMaterials = (university.moodleMaterials?.[mod.id] ?? []).map((mat) => ({
      ...mat,
      title: decodeHtmlEntities(mat.title),
      section: decodeHtmlEntities(mat.section),
    }));
    const mdhPlan = UKH_MDH_WEEKLY_PLAN[mod.id];
    const pathway = buildModulePathway({
      module: mod,
      timetableSlots: university.timetable,
      moodleMaterials: moduleMaterials,
      deadlines: moduleDeadlines,
      completedNodeIds: university.completedPathwayNodes?.[mod.id] ?? [],
      todayIso: todayKey,
    });
    const pathwayOffsets = [0, -34, -48, -34, 0, 34, 48, 34];

    let attendanceBadge = '80% min';
    let attendanceTone: 'muted' | 'ok' | 'warn' | 'danger' = 'muted';
    if (stats.attendancePct !== null) {
      if (stats.attendancePct < 80) {
        attendanceBadge = '<80% · −25% penalty';
        attendanceTone = 'danger';
      } else if (stats.attendancePct < 85) {
        attendanceBadge = '80% min';
        attendanceTone = 'warn';
      } else {
        attendanceBadge = '80% min';
        attendanceTone = 'ok';
      }
    }

    const resolvedCourseCode = code ?? mod.id.toUpperCase();
    const studyStats = getCourseStudyStats(resolvedCourseCode);

    if (studyPrepOpen) {
      return (
        <StudyPrepModal
          module={mod}
          courseCode={resolvedCourseCode}
          courseName={name}
          accent={accent}
          moodleMaterials={moduleMaterials}
          geminiApiKey={geminiApiKey}
          onClose={() => setStudyPrepOpen(false)}
          onPacksChanged={() => setStudyPrepVersion((v) => v + 1)}
        />
      );
    }

    return (
      <div className="uni-panel" role="region" aria-label={`${mod.title} Subject Hub`}>
        <header className="uni-header">
          <button
            type="button"
            className="uni-back-btn"
            onClick={() =>
              navigateView(view.returnTo === 'curriculum' ? { kind: 'curriculum' } : { kind: 'home' })
            }
            aria-label={view.returnTo === 'curriculum' ? 'Back to Curriculum' : 'Back to UKH Home'}
          >
            <ChevronLeft size={18} aria-hidden="true" />
            <span>{view.returnTo === 'curriculum' ? 'Curriculum' : 'UKH'}</span>
          </button>

          <div className="uni-sub-title-wrap">
            <span className="uni-accent-dot" style={{ background: accent }} aria-hidden="true" />
            <div className="uni-sub-title-text">
              {code && <span className="uni-mono-code">{code}</span>}
              <h2 className="uni-sub-title">{name}</h2>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              className="uni-icon-btn"
              onClick={onClose}
              aria-label="Close University"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </header>

        <div className="uni-scroll" ref={scrollBodyRef}>
          {/* Study & Exam Prep Entry */}
          <section className="uni-section" aria-label="Study and exam prep">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setStudyPrepOpen(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                width: '100%',
                minHeight: 60,
                padding: '12px 14px',
                background: '#0c0c0e',
                border: '1px solid rgba(212, 168, 75, 0.28)',
                borderRadius: 14,
                color: '#f3f1ec',
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'rgba(212, 168, 75, 0.14)',
                  color: '#d4a84b',
                  flexShrink: 0,
                }}
              >
                <Sparkles size={18} aria-hidden="true" />
              </span>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  minWidth: 0,
                  flex: '1 1 auto',
                }}
              >
                <span style={{ fontSize: 14, fontWeight: 700, color: '#f3f1ec' }}>
                  Study &amp; Exam Prep
                </span>
                <span style={{ fontSize: 12, color: '#9ba4b8', lineHeight: 1.3 }}>
                  {studyStats.packCount > 0
                    ? `${studyStats.packCount} ${studyStats.packCount === 1 ? 'pack' : 'packs'} · ${studyStats.masteredCards}/${studyStats.totalCards} mastered`
                    : 'Flashcards · Practice Quiz · Cheat Sheet'}
                </span>
              </div>
              {studyStats.packCount > 0 && (
                <span
                  style={{
                    padding: '3px 8px',
                    borderRadius: 6,
                    background: 'rgba(52, 211, 153, 0.12)',
                    border: '1px solid rgba(52, 211, 153, 0.32)',
                    color: '#34d399',
                    fontFamily: 'var(--font-mono, monospace)',
                    fontSize: 10.5,
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  Offline
                </span>
              )}
              <ChevronRight size={16} className="uni-chev" aria-hidden="true" />
            </button>
          </section>

          {/* Schedule Strip */}
          {moduleSlots.length > 0 && (
            <section className="uni-section" aria-label="Module schedule">
              <div className="uni-section-head">
                <span className="uni-section-label">Schedule</span>
                <span className="uni-mono-meta">
                  {mod.year} · S{mod.semester}
                </span>
              </div>
              <div className="uni-list">
                {moduleSlots.map((slot) => (
                  <div key={slot.id} className="uni-schedule-strip-row">
                    <span
                      className="uni-stripe"
                      style={{ background: accent }}
                      aria-hidden="true"
                    />
                    <span className="uni-strip-day">{slot.day}</span>
                    <span className="uni-strip-time">
                      {slot.startTime}–{slot.endTime}
                    </span>
                    <span className="uni-strip-room">
                      {slot.room}
                      {slot.kind !== 'lecture' ? ` · ${slot.kind}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Duolingo-Style Learning Pathway */}
          <section
            className="uni-section uni-pathway-section"
            aria-label="Module learning pathway"
            style={{ '--uni-node-accent': accent } as React.CSSProperties}
          >
            <div className="uni-section-head">
              <span className="uni-section-label">Pathway</span>
              <span className="uni-mono-meta">
                {pathway.nodesCompleted}/{pathway.nodes.length}
              </span>
            </div>

            <div className="uni-pathway-progress">
              <div className="uni-pathway-progress-text">
                <span>
                  Week {pathway.currentWeekNumber} of {pathway.totalTeachingWeeks}
                  {pathway.totalClasses > 0
                    ? ` · ${pathway.classesRemaining} ${pathway.classesRemaining === 1 ? 'class' : 'classes'} left`
                    : ''}
                  {' · '}
                  {pathway.nodesRemaining === 0
                    ? 'Complete'
                    : `${pathway.nodesRemaining} ${pathway.nodesRemaining === 1 ? 'node' : 'nodes'} to Exams`}
                </span>
              </div>
              <div className="uni-pathway-track" aria-hidden="true">
                <div
                  className="uni-pathway-fill"
                  style={{ width: `${pathway.progressPct}%`, background: accent }}
                />
              </div>
            </div>

            <div className="uni-pathway-spine" role="list" aria-label="Semester learning nodes">
              {pathway.nodes.map((node, idx) => {
                const xOffset = pathwayOffsets[idx % pathwayOffsets.length];
                const nextXOffset =
                  idx + 1 < pathway.nodes.length
                    ? pathwayOffsets[(idx + 1) % pathwayOffsets.length]
                    : null;
                const isExpanded = expandedPathwayNodeId === node.id;
                const isCurrent = node.status === 'current';
                const isDone = node.status === 'done';
                const hasItems = node.materials.length > 0 || node.deadlines.length > 0;

                return (
                  <div key={node.id} className="uni-pathway-step" role="listitem">
                    <div
                      className="uni-pathway-node-slot"
                      style={{ transform: `translateX(${xOffset}px)` }}
                    >
                      {isCurrent && (
                        <span
                          className="uni-pathway-here-pill"
                          style={{ color: accent, borderColor: `${accent}66` }}
                        >
                          You are here
                        </span>
                      )}

                      <button
                        type="button"
                        className={`uni-pathway-node is-${node.status} ${
                          node.isMilestone ? `is-${node.isMilestone}` : ''
                        } ${isExpanded ? 'is-open' : ''}`}
                        onClick={() =>
                          setExpandedPathwayNodeId((prev) => (prev === node.id ? null : node.id))
                        }
                        aria-expanded={isExpanded}
                        aria-label={`${node.label}: ${node.title} (${node.dateRange}), ${node.status}`}
                        style={
                          isDone
                            ? { background: accent, borderColor: accent }
                            : isCurrent
                              ? {
                                  borderColor: accent,
                                  boxShadow: `0 0 0 4px ${accent}26, 0 0 18px ${accent}38`,
                                }
                              : undefined
                        }
                      >
                        {isDone ? (
                          <Check size={20} strokeWidth={2.75} aria-hidden="true" />
                        ) : node.isMilestone === 'exam' ? (
                          <Award size={20} style={{ color: isCurrent ? accent : '#d4a84b' }} aria-hidden="true" />
                        ) : node.isMilestone === 'review' ? (
                          <BookOpen size={18} style={{ color: isCurrent ? accent : '#9ba4b8' }} aria-hidden="true" />
                        ) : (
                          <span
                            className="uni-pathway-node-code"
                            style={isCurrent ? { color: accent } : undefined}
                          >
                            {node.label}
                          </span>
                        )}
                      </button>

                      <div className="uni-pathway-caption">
                        <span className="uni-pathway-caption-title">{node.title}</span>
                        {node.mdhAssessment && (
                          <span className="uni-pathway-assessment-pill">
                            {node.mdhAssessment}
                          </span>
                        )}
                        <span className="uni-pathway-caption-meta">
                          {node.dateRange}
                          {node.classCount > 0 ? ` · ${node.classCount}×` : ''}
                          {hasItems
                            ? ` · ${node.materials.length + node.deadlines.length}`
                            : ''}
                        </span>
                      </div>
                    </div>

                    {isExpanded && (
                      <div
                        className="uni-pathway-drawer"
                        style={{ borderLeftColor: accent }}
                      >
                        <div className="uni-pathway-drawer-head">
                          <div className="uni-pathway-drawer-titles">
                            <span className="uni-mono-code">
                              {node.label} · {node.dateRange}
                              {node.classCount > 0
                                ? ` · ${node.classCount} ${node.classCount === 1 ? 'class' : 'classes'}`
                                : ''}
                            </span>
                            <span className="uni-pathway-drawer-name">{node.title}</span>
                            {node.mdhAssessment && (
                              <span className="uni-pathway-assessment-pill uni-pathway-drawer-pill">
                                {node.mdhAssessment}
                              </span>
                            )}
                          </div>
                        </div>

                        {node.materials.length > 0 && (
                          <div className="uni-pathway-drawer-group">
                            <span className="uni-pathway-drawer-label">Slides &amp; Files</span>
                            <div className="uni-list">
                              {node.materials.map((mat) => {
                                const badge =
                                  MATERIAL_BADGE_META[mat.type] ?? MATERIAL_BADGE_META.file;
                                const isPlugin =
                                  mat.isPluginFile ?? mat.fileUrl.includes('pluginfile.php');
                                const targetHref =
                                  isPlugin && trimmedWorkerUrl
                                    ? `${trimmedWorkerUrl}/moodle/file?url=${encodeURIComponent(mat.fileUrl)}`
                                    : sanitizeHttpUrl(mat.fileUrl);
                                if (!targetHref) return null;
                                const openInApp = isInAppViewableFile(
                                  mat.fileUrl,
                                  mat.type,
                                  isPlugin
                                );
                                if (openInApp) {
                                  return (
                                    <button
                                      key={mat.id}
                                      type="button"
                                      onClick={() =>
                                        openInAppFile({
                                          title: mat.title,
                                          url: targetHref,
                                          originalUrl: mat.fileUrl,
                                          materialType: mat.type,
                                        })
                                      }
                                      className="uni-material-row uni-pathway-mat-row"
                                      aria-label={`Open ${mat.title}`}
                                    >
                                      <span
                                        className="uni-material-badge"
                                        style={{ color: badge.color }}
                                      >
                                        {badge.label}
                                      </span>
                                      <span className="uni-row-title">{mat.title}</span>
                                      <ChevronRight
                                        size={14}
                                        className="uni-material-ext"
                                        aria-hidden="true"
                                      />
                                    </button>
                                  );
                                }
                                return (
                                  <a
                                    key={mat.id}
                                    href={targetHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="uni-material-row uni-pathway-mat-row"
                                    aria-label={`Open ${mat.title}`}
                                  >
                                    <span
                                      className="uni-material-badge"
                                      style={{ color: badge.color }}
                                    >
                                      {badge.label}
                                    </span>
                                    <span className="uni-row-title">{mat.title}</span>
                                    <ExternalLink
                                      size={14}
                                      className="uni-material-ext"
                                      aria-hidden="true"
                                    />
                                  </a>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {node.deadlines.length > 0 && (
                          <div className="uni-pathway-drawer-group">
                            <span className="uni-pathway-drawer-label">Deadlines</span>
                            <div className="uni-list">
                              {node.deadlines.map((dl) => (
                                <div
                                  key={dl.id}
                                  className={`uni-deadline-row uni-pathway-dl-row ${
                                    dl.completed ? 'completed' : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    className={`uni-check-btn ${dl.completed ? 'checked' : ''}`}
                                    onClick={() => handleToggleDeadline(dl.id)}
                                    aria-label={
                                      dl.completed
                                        ? `Mark ${dl.title} incomplete`
                                        : `Complete ${dl.title}`
                                    }
                                  >
                                    <span className="uni-check-box">
                                      {dl.completed && <Check size={12} aria-hidden="true" />}
                                    </span>
                                  </button>
                                  <div className="uni-row-main">
                                    <span className="uni-row-title">{dl.title}</span>
                                    <span className="uni-row-sub">
                                      {DEADLINE_KIND_LABELS[dl.kind]} ·{' '}
                                      {formatDeadlineCountdown(dl.date, todayKey)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {!hasItems && (
                          <p className="uni-pathway-drawer-empty">
                            No synced slides or deadlines in this window.
                          </p>
                        )}

                        <div className="uni-pathway-drawer-footer">
                          <button
                            type="button"
                            className={`uni-pathway-done-btn ${isDone ? 'is-done' : ''}`}
                            onClick={() => handleTogglePathwayNode(mod.id, node)}
                            style={
                              !isDone
                                ? { borderColor: `${accent}88`, color: accent }
                                : undefined
                            }
                          >
                            <Check size={15} aria-hidden="true" />
                            <span>{isDone ? 'Completed · Undo' : 'Mark Done'}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {nextXOffset !== null && (
                      <svg
                        className="uni-pathway-connector"
                        viewBox="0 0 240 28"
                        width="240"
                        height="28"
                        aria-hidden="true"
                      >
                        <path
                          d={`M ${120 + xOffset} 0 C ${120 + xOffset} 14, ${120 + nextXOffset} 14, ${120 + nextXOffset} 28`}
                          fill="none"
                          stroke={isDone ? accent : 'rgba(255, 255, 255, 0.14)'}
                          strokeWidth={isDone ? 2.5 : 1.75}
                          strokeDasharray={isDone ? undefined : '4 4'}
                          strokeLinecap="round"
                          opacity={isDone ? 0.85 : 1}
                        />
                      </svg>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Attendance */}
          <section className="uni-section" aria-label="Attendance">
            <div className="uni-section-head">
              <span className="uni-section-label">Attendance</span>
              <span className={`uni-mono-meta ${attendanceTone === 'danger' ? 'uni-tone-danger' : ''}`}>
                {attendanceBadge}
              </span>
            </div>

            <div className="uni-metric-banner">
              <span className={`uni-big-metric uni-tone-${attendanceTone}`}>
                {stats.attendancePct !== null ? `${Math.round(stats.attendancePct)}%` : '—'}
              </span>
              <div className="uni-metric-detail">
                <span className="uni-sub-meta">
                  {stats.totalSessions > 0
                    ? `${record.attended} attended · ${record.missed} missed`
                    : 'No sessions logged'}
                </span>
              </div>
            </div>

            <div className="uni-list">
              <div className="uni-stepper-row">
                <span className="uni-stepper-label">Attended</span>
                <div className="uni-stepper-controls">
                  <button
                    type="button"
                    className="uni-icon-btn uni-stepper-btn"
                    onClick={() => handleStepAttendance(mod.id, 'attended', -1)}
                    disabled={record.attended <= 0}
                    aria-label="Decrease attended classes"
                  >
                    <Minus size={16} aria-hidden="true" />
                  </button>
                  <span className="uni-stepper-val">{record.attended}</span>
                  <button
                    type="button"
                    className="uni-icon-btn uni-stepper-btn"
                    onClick={() => handleStepAttendance(mod.id, 'attended', 1)}
                    aria-label="Increase attended classes"
                  >
                    <Plus size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="uni-stepper-row">
                <span className="uni-stepper-label">Missed</span>
                <div className="uni-stepper-controls">
                  <button
                    type="button"
                    className="uni-icon-btn uni-stepper-btn"
                    onClick={() => handleStepAttendance(mod.id, 'missed', -1)}
                    disabled={record.missed <= 0}
                    aria-label="Decrease missed classes"
                  >
                    <Minus size={16} aria-hidden="true" />
                  </button>
                  <span className="uni-stepper-val">{record.missed}</span>
                  <button
                    type="button"
                    className="uni-icon-btn uni-stepper-btn"
                    onClick={() => handleStepAttendance(mod.id, 'missed', 1)}
                    aria-label="Increase missed classes"
                  >
                    <Plus size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Grades */}
          <section className="uni-section" aria-label="Grades">
            <div className="uni-section-head">
              <span className="uni-section-label">Grades</span>
              <button
                type="button"
                className="uni-text-action"
                onClick={() => {
                  setShowAddGrade((v) => !v);
                  setGradeError(null);
                }}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            <div className="uni-metric-banner">
              <span
                className="uni-big-metric"
                style={{ color: gradeBand ? gradeBand.color : '#8d96ab' }}
              >
                {stats.weightedPct !== null ? `${stats.weightedPct.toFixed(1)}%` : '—'}
              </span>
              <div className="uni-metric-detail">
                <span
                  className="uni-status-line"
                  style={{ color: gradeBand ? gradeBand.color : '#8d96ab' }}
                >
                  {gradeBand ? gradeBand.label : '60% pass'}
                </span>
                {stats.totalWeight > 0 && (
                  <span className="uni-sub-meta">{stats.totalWeight}% weighted</span>
                )}
              </div>
            </div>

            {mdhPlan && mdhPlan.assessmentsSummary.length > 0 && (
              <div className="uni-grading-split" aria-label="Module grading breakdown">
                {mdhPlan.assessmentsSummary
                  .map((a) => `${a.title} ${a.weightPct}%`)
                  .join(' · ')}
              </div>
            )}

            {showAddGrade && (
              <form
                className="uni-inline-form"
                onSubmit={(e) => handleAddGradeItem(mod.id, e)}
              >
                <div className="uni-preset-row">
                  {SCORE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`uni-preset-btn ${gradeLabelDraft === preset ? 'active' : ''}`}
                      onClick={() => setGradeLabelDraft(preset)}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="uni-form-grid">
                  <input
                    type="text"
                    className="uni-input uni-span-2"
                    placeholder="Title (e.g. Midterm)"
                    value={gradeLabelDraft}
                    onChange={(e) => setGradeLabelDraft(e.target.value)}
                    aria-label="Assessment title"
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    className="uni-input"
                    placeholder="Score %"
                    value={gradeScoreDraft}
                    onChange={(e) => setGradeScoreDraft(e.target.value)}
                    aria-label="Score percentage"
                  />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step="1"
                    className="uni-input"
                    placeholder="Weight %"
                    value={gradeWeightDraft}
                    onChange={(e) => setGradeWeightDraft(e.target.value)}
                    aria-label="Weight percentage"
                  />
                </div>
                {gradeError && <p className="uni-form-error">{gradeError}</p>}
                <div className="uni-form-actions">
                  <button
                    type="button"
                    className="uni-btn-ghost"
                    onClick={() => {
                      setShowAddGrade(false);
                      setGradeError(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="uni-btn-primary">
                    Save
                  </button>
                </div>
              </form>
            )}

            {record.items.length > 0 && (
              <div className="uni-list">
                {record.items.map((item) => {
                  const band = getUkhGradeBand(item.score);
                  return (
                    <div key={item.id} className="uni-grade-row">
                      <div className="uni-row-main">
                        <span className="uni-row-title">{item.label}</span>
                        <span className="uni-row-sub">{item.weight}%</span>
                      </div>
                      <span className="uni-mono-val" style={{ color: band.color }}>
                        {item.score}%
                      </span>
                      <button
                        type="button"
                        className="uni-icon-btn uni-delete-btn"
                        onClick={() => handleDeleteGradeItem(mod.id, item.id)}
                        aria-label={`Delete ${item.label}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Module Deadlines */}
          <section className="uni-section" aria-label="Module deadlines">
            <div className="uni-section-head">
              <span className="uni-section-label">Deadlines</span>
              <button
                type="button"
                className="uni-text-action"
                onClick={() => {
                  setShowSubjectDeadlineForm((v) => !v);
                  setSubDlDate(todayKey);
                }}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            {showSubjectDeadlineForm && (
              <form
                className="uni-inline-form"
                onSubmit={(e) => handleSaveSubjectDeadline(mod, e)}
              >
                <div className="uni-form-grid">
                  <input
                    type="text"
                    className="uni-input uni-span-2"
                    placeholder="Title (e.g. Lab 3 Worksheet)"
                    value={subDlTitle}
                    onChange={(e) => setSubDlTitle(e.target.value)}
                    aria-label="Deadline title"
                  />
                  <select
                    className="uni-input"
                    value={subDlKind}
                    onChange={(e) => setSubDlKind(e.target.value as UniDeadlineKind)}
                    aria-label="Deadline type"
                  >
                    {DEADLINE_KIND_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    className="uni-input"
                    value={subDlDate}
                    onChange={(e) => setSubDlDate(e.target.value)}
                    aria-label="Due date"
                  />
                  <input
                    type="time"
                    className="uni-input uni-span-2"
                    value={subDlTime}
                    onChange={(e) => setSubDlTime(e.target.value)}
                    aria-label="Optional due time"
                  />
                </div>
                <div className="uni-form-actions">
                  <button
                    type="button"
                    className="uni-btn-ghost"
                    onClick={() => setShowSubjectDeadlineForm(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="uni-btn-primary">
                    Save
                  </button>
                </div>
              </form>
            )}

            {moduleDeadlines.length === 0 ? (
              !showSubjectDeadlineForm && <div className="uni-quiet-row">No deadlines</div>
            ) : (
              <div className="uni-list">
                {moduleDeadlines.map((dl) => (
                  <div
                    key={dl.id}
                    className={`uni-deadline-row ${dl.completed ? 'completed' : ''}`}
                  >
                    <button
                      type="button"
                      className={`uni-check-btn ${dl.completed ? 'checked' : ''}`}
                      onClick={() => handleToggleDeadline(dl.id)}
                      aria-label={dl.completed ? `Mark ${dl.title} incomplete` : `Complete ${dl.title}`}
                    >
                      <span className="uni-check-box">
                        {dl.completed && <Check size={12} aria-hidden="true" />}
                      </span>
                    </button>
                    <div className="uni-row-main">
                      <span className="uni-row-title">{dl.title}</span>
                      <span className="uni-row-sub">
                        {DEADLINE_KIND_LABELS[dl.kind]} · {formatDeadlineCountdown(dl.date, todayKey)}
                        {dl.time ? ` · ${dl.time}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="uni-icon-btn uni-delete-btn"
                      onClick={() => handleDeleteDeadline(dl.id)}
                      aria-label={`Delete ${dl.title}`}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Slides & PDFs (Moodle Materials) */}
          {moduleMaterials.length > 0 && (
            <section className="uni-section" aria-label="Slides and PDFs">
              <div className="uni-section-head">
                <span className="uni-section-label">Slides &amp; PDFs</span>
                <span className="uni-mono-meta">{moduleMaterials.length}</span>
              </div>
              <div className="uni-list">
                {moduleMaterials.map((mat) => {
                  const badge = MATERIAL_BADGE_META[mat.type] ?? MATERIAL_BADGE_META.file;
                  const isPlugin = mat.isPluginFile ?? mat.fileUrl.includes('pluginfile.php');
                  const targetHref =
                    isPlugin && trimmedWorkerUrl
                      ? `${trimmedWorkerUrl}/moodle/file?url=${encodeURIComponent(mat.fileUrl)}`
                      : sanitizeHttpUrl(mat.fileUrl);
                  if (!targetHref) return null;
                  const openInApp = isInAppViewableFile(mat.fileUrl, mat.type, isPlugin);
                  if (openInApp) {
                    return (
                      <button
                        key={mat.id}
                        type="button"
                        onClick={() =>
                          openInAppFile({
                            title: mat.title,
                            url: targetHref,
                            originalUrl: mat.fileUrl,
                            materialType: mat.type,
                          })
                        }
                        className="uni-material-row"
                        aria-label={`Open ${mat.title}`}
                      >
                        <span
                          className="uni-material-badge"
                          style={{ color: badge.color }}
                        >
                          {badge.label}
                        </span>
                        <div className="uni-row-main">
                          <span className="uni-row-title">{mat.title}</span>
                          {mat.section && <span className="uni-row-sub">{mat.section}</span>}
                        </div>
                        <ChevronRight size={14} className="uni-material-ext" aria-hidden="true" />
                      </button>
                    );
                  }
                  return (
                    <a
                      key={mat.id}
                      href={targetHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="uni-material-row"
                      aria-label={`Open ${mat.title}`}
                    >
                      <span
                        className="uni-material-badge"
                        style={{ color: badge.color }}
                      >
                        {badge.label}
                      </span>
                      <div className="uni-row-main">
                        <span className="uni-row-title">{mat.title}</span>
                        {mat.section && <span className="uni-row-sub">{mat.section}</span>}
                      </div>
                      <ExternalLink size={14} className="uni-material-ext" aria-hidden="true" />
                    </a>
                  );
                })}
              </div>
            </section>
          )}

          {/* Syllabus Topics & Boosters */}
          {(mod.topics.length > 0 || matchedBoosters.length > 0) && (
            <section className="uni-section" aria-label="Syllabus and boosters">
              {mod.topics.length > 0 && (
                <>
                  <div className="uni-section-head">
                    <span className="uni-section-label">Syllabus</span>
                    <span className="uni-mono-meta">{mod.topics.length}</span>
                  </div>
                  <div className="uni-list">
                    {mod.topics.map((topic, i) => (
                      <div key={topic} className="uni-topic-row">
                        <span className="uni-topic-num">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span className="uni-topic-name">{topic}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {matchedBoosters.length > 0 && (
                <>
                  <div className="uni-section-head uni-section-subhead">
                    <span className="uni-section-label">Boosters</span>
                    <span className="uni-mono-meta">{matchedBoosters.length}</span>
                  </div>
                  <div className="uni-list">
                    {matchedBoosters.map((booster) => {
                      const done = completedSet.has(booster.id);
                      const safeUrl = sanitizeHttpUrl(booster.url);
                      return (
                        <div
                          key={booster.id}
                          className={`uni-resource-row ${done ? 'completed' : ''}`}
                        >
                          <button
                            type="button"
                            className={`uni-check-btn ${done ? 'checked' : ''}`}
                            onClick={() => handleToggleResource(booster.id)}
                            aria-label={`Toggle ${booster.title}`}
                          >
                            <span className="uni-check-box">
                              {done && <Check size={12} aria-hidden="true" />}
                            </span>
                          </button>
                          <div className="uni-row-main">
                            <span className="uni-row-title">{booster.title}</span>
                            <span className="uni-row-sub">
                              {booster.provider} — {booster.note}
                            </span>
                          </div>
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="uni-icon-btn uni-ext-link"
                              aria-label={`Open ${booster.title}`}
                            >
                              <ExternalLink size={15} aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}
        </div>
        {viewerOverlay}
      </div>
    );
  }

  /* ============================================================================
     RENDER: ACADEMIC CALENDAR SUB-VIEW (2026–2027)
     ============================================================================ */

  if (view.kind === 'calendar') {
    return (
      <div className="uni-panel" role="region" aria-label="Academic Calendar 2026 to 2027">
        <header className="uni-header">
          <button
            type="button"
            className="uni-back-btn"
            onClick={() => navigateView({ kind: 'home' })}
            aria-label="Back to UKH Home"
          >
            <ChevronLeft size={18} aria-hidden="true" />
            <span>UKH</span>
          </button>

          <div className="uni-sub-title-wrap">
            <div className="uni-sub-title-text">
              <span className="uni-mono-code">2026–2027</span>
              <h2 className="uni-sub-title">Academic Calendar</h2>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              className="uni-icon-btn"
              onClick={onClose}
              aria-label="Close University"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </header>

        <div className="uni-scroll" ref={scrollBodyRef}>
          <section className="uni-section uni-cal-section" aria-label="Academic Year 2026 to 2027 Schedule">
            <ol className="uni-timeline">
              {UKH_ACADEMIC_CALENDAR_2026_2027.map((entry) => {
                const meta = CALENDAR_CATEGORY_META[entry.category];
                const isNext = entry.id === nextCalendarId;
                const isPast = (entry.endDate ?? entry.date) < todayKey;
                return (
                  <li
                    key={entry.id}
                    className={`uni-tl-item ${isNext ? 'is-next' : ''} ${isPast ? 'is-past' : ''}`}
                  >
                    <span
                      className="uni-tl-dot"
                      style={{
                        background: meta.color,
                        boxShadow: isNext ? `0 0 0 4px ${meta.color}28` : undefined,
                      }}
                      aria-hidden="true"
                    />
                    <span className="uni-tl-date">
                      {formatCalendarDate(entry.date, entry.endDate)}
                    </span>
                    <div className="uni-tl-content">
                      <span className="uni-tl-title">{entry.title}</span>
                      <span className="uni-tl-cat" style={{ color: meta.color }}>
                        {isNext ? 'Next · ' : ''}
                        {meta.label}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    );
  }

  /* ============================================================================
     RENDER: FULL CURRICULUM SUB-VIEW (33 MODULES)
     ============================================================================ */

  if (view.kind === 'curriculum') {
    return (
      <div className="uni-panel" role="region" aria-label="Full BSc CS and AI Curriculum">
        <header className="uni-header">
          <button
            type="button"
            className="uni-back-btn"
            onClick={() => navigateView({ kind: 'home' })}
            aria-label="Back to University home"
          >
            <ChevronLeft size={18} aria-hidden="true" />
            <span>Back</span>
          </button>

          <div className="uni-sub-title-wrap">
            <h2 className="uni-sub-title">
              Full Curriculum ({UKH_CS_AI_CURRICULUM.length})
            </h2>
          </div>

          {onClose && (
            <button
              type="button"
              className="uni-icon-btn"
              onClick={onClose}
              aria-label="Close University"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </header>

        <div className="uni-scroll" ref={scrollBodyRef}>
          {UKH_YEAR_ORDER.map((yr) => (
            <section key={yr} className="uni-section" aria-label={`${yr} modules`}>
              <div className="uni-section-head">
                <span className="uni-eyebrow">{yr}</span>
                <span className="uni-mono-meta">
                  {Math.round(UKH_YEAR_WEIGHTS[yr] * 100)}% DEGREE WEIGHT
                </span>
              </div>

              {([1, 2] as const).map((sem) => {
                const mods = getModulesForTerm(yr, sem);
                const isCurrent =
                  yr === university.currentYear && sem === university.currentSemester;
                return (
                  <div key={`${yr}-${sem}`} className="uni-term-group">
                    <div className="uni-term-subbar">
                      <span>Semester {sem}</span>
                      {isCurrent && <span className="uni-current-tag">CURRENT</span>}
                    </div>
                    <div className="uni-list">
                      {mods.map((mod) => {
                        const accent = getModuleAccent(mod);
                        const { code, name } = splitCourseTitle(mod.title);
                        const stats = computeModuleStats(
                          university.moduleRecords[mod.id] ?? EMPTY_MODULE_RECORD
                        );
                        return (
                          <button
                            key={mod.id}
                            type="button"
                            className="uni-module-row"
                            onClick={() => openSubjectHub(mod, 'curriculum')}
                          >
                            <span
                              className="uni-stripe"
                              style={{ background: accent }}
                              aria-hidden="true"
                            />
                            <div className="uni-row-main">
                              {code && <span className="uni-mono-code">{code}</span>}
                              <span className="uni-row-title">{name}</span>
                            </div>
                            <div className="uni-row-metrics">
                              {stats.weightedPct !== null && (
                                <span
                                  className="uni-metric-val"
                                  style={{
                                    color: stats.weightedPct < 60 ? '#f87171' : '#f3f1ec',
                                  }}
                                >
                                  {Math.round(stats.weightedPct)}%
                                </span>
                              )}
                              <ChevronRight size={16} className="uni-chev" aria-hidden="true" />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      </div>
    );
  }

  /* ============================================================================
     RENDER: AI SECOPS ROADMAP & PORTFOLIO PROJECTS SUB-VIEW
     ============================================================================ */

  if (view.kind === 'roadmap') {
    return (
      <div className="uni-panel" role="region" aria-label="AI SecOps Roadmap and Projects">
        <header className="uni-header">
          <button
            type="button"
            className="uni-back-btn"
            onClick={() => navigateView({ kind: 'home' })}
            aria-label="Back to University home"
          >
            <ChevronLeft size={18} aria-hidden="true" />
            <span>Back</span>
          </button>

          <div className="uni-sub-title-wrap">
            <h2 className="uni-sub-title">AI SecOps &amp; Projects</h2>
          </div>

          {onClose && (
            <button
              type="button"
              className="uni-icon-btn"
              onClick={onClose}
              aria-label="Close University"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </header>

        <div className="uni-scroll" ref={scrollBodyRef}>
          {AI_SECOPS_ROADMAP.map((stage) => {
            const doneCount = stage.resources.filter((r) => completedSet.has(r.id)).length;
            return (
              <section key={stage.id} className="uni-section" aria-label={stage.title}>
                <div className="uni-section-head">
                  <span className="uni-eyebrow">
                    STAGE {stage.stageNumber} · {stage.title.toUpperCase()}
                  </span>
                  <span className="uni-mono-meta">
                    {doneCount}/{stage.resources.length}
                  </span>
                </div>
                <p className="uni-stage-summary">{stage.summary}</p>
                <div className="uni-list">
                  {stage.resources.map((res) => {
                    const done = completedSet.has(res.id);
                    const safeUrl = sanitizeHttpUrl(res.url);
                    return (
                      <div
                        key={res.id}
                        className={`uni-resource-row ${done ? 'completed' : ''}`}
                      >
                        <button
                          type="button"
                          className={`uni-check-btn ${done ? 'checked' : ''}`}
                          onClick={() => handleToggleResource(res.id)}
                          aria-label={`Toggle ${res.title}`}
                        >
                          <span className="uni-check-box">
                            {done && <Check size={12} aria-hidden="true" />}
                          </span>
                        </button>
                        <div className="uni-row-main">
                          <span className="uni-row-title">{res.title}</span>
                          <span className="uni-row-sub">
                            {res.provider} — {res.note}
                          </span>
                        </div>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="uni-icon-btn uni-ext-link"
                            aria-label={`Open ${res.title}`}
                          >
                            <ExternalLink size={15} aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {/* Portfolio Projects */}
          <section className="uni-section" aria-label="AI SecOps Portfolio Projects">
            <div className="uni-section-head">
              <span className="uni-eyebrow">PORTFOLIO PROJECTS</span>
              <span className="uni-mono-meta">
                {shippedProjectCount}/{AI_SECOPS_PORTFOLIO_PROJECTS.length} SHIPPED
              </span>
            </div>
            <div className="uni-list">
              {AI_SECOPS_PORTFOLIO_PROJECTS.map((proj) => {
                const status: UniProjectStatus =
                  university.projectStatuses[proj.id] ?? 'planned';
                const meta = PROJECT_STATUS_META[status];
                return (
                  <div key={proj.id} className="uni-project-row">
                    <div className="uni-row-main">
                      <div className="uni-project-head">
                        <span className="uni-row-title">{proj.title}</span>
                        <span className="uni-mono-meta">{proj.yearTarget}</span>
                      </div>
                      <span className="uni-row-sub">{proj.summary}</span>
                      <span className="uni-project-stack">{proj.stack.join(' · ')}</span>
                    </div>
                    <button
                      type="button"
                      className="uni-status-cycle-btn"
                      style={{ color: meta.color, borderColor: meta.color }}
                      onClick={() => handleCycleProjectStatus(proj.id)}
                      aria-label={`${proj.title} status ${meta.label}, tap to cycle`}
                    >
                      {meta.label}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    );
  }

  /* ============================================================================
     RENDER: UKH RULES (STUDENT HANDBOOK 2026–2027 UG) SUB-VIEW
     ============================================================================ */

  if (view.kind === 'handbook') {
    return (
      <div className="uni-panel" role="region" aria-label="UKH Rules Student Handbook">
        <header className="uni-header">
          <button
            type="button"
            className="uni-back-btn"
            onClick={() => navigateView({ kind: 'home' })}
            aria-label="Back to UKH Home"
          >
            <ChevronLeft size={18} aria-hidden="true" />
            <span>UKH</span>
          </button>

          <div className="uni-sub-title-wrap">
            <div className="uni-sub-title-text">
              <span className="uni-mono-code">2026–2027 UG Student Handbook</span>
              <h2 className="uni-sub-title">UKH Rules</h2>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              className="uni-icon-btn"
              onClick={onClose}
              aria-label="Close University"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </header>

        <div className="uni-scroll" ref={scrollBodyRef}>
          {UKH_HANDBOOK_RULES.map((section) => (
            <section
              key={section.id}
              className="uni-section"
              aria-label={section.title}
            >
              <div className="uni-section-head">
                <span className="uni-handbook-head-left">
                  <span
                    className="uni-accent-dot"
                    style={{ background: section.accent }}
                    aria-hidden="true"
                  />
                  <span className="uni-section-label">{section.title}</span>
                </span>
                <span className="uni-mono-meta">§ {section.sectionRef}</span>
              </div>

              <div className="uni-list">
                {section.bullets.map((bullet) => (
                  <div key={bullet.key} className="uni-handbook-row">
                    <span
                      className="uni-stripe"
                      style={{ background: section.accent }}
                      aria-hidden="true"
                    />
                    <div className="uni-handbook-body">
                      <span className="uni-handbook-key">{bullet.key}</span>
                      <span className="uni-handbook-detail">{bullet.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    );
  }

  /* ============================================================================
     RENDER: HOME VIEW (SINGLE-SCROLL OLED EDITORIAL CANVAS)
     ============================================================================ */

  return (
    <div className="uni-panel" role="region" aria-label="UKH Computer Science and AI">
      {/* Sticky Minimal Header */}
      <header className="uni-header">
        <div className="uni-header-left">
          <h1 className="uni-brand">UKH</h1>
          <GlassButton
            variant="glass"
            size="md"
            tint="#d4a84b"
            onClick={() => {
              triggerHaptic('light');
              setTermPickerOpen((v) => !v);
            }}
            aria-expanded={termPickerOpen}
            aria-label="Switch academic year and semester"
            style={{ height: 34, minHeight: 34, padding: '0 10px', gap: 5, fontSize: 12.5, fontWeight: 600 }}
          >
            <span>
              {university.currentYear} · S{university.currentSemester}
            </span>
            <ChevronDown size={13} aria-hidden="true" />
          </GlassButton>
        </div>

        <div className="uni-header-actions">
          {trimmedWorkerUrl && (
            <GlassButton
              variant="glass"
              size="lg"
              tint="#f4f1ea"
              icon={
                <RefreshCw
                  size={17}
                  aria-hidden="true"
                  className={moodleSyncing ? 'uni-spin' : undefined}
                />
              }
              onClick={handleSyncMoodle}
              disabled={moodleSyncing}
              aria-label="Sync Moodle"
              title="Sync Moodle"
              style={{ width: 42, height: 42, minWidth: 42, minHeight: 42 }}
            />
          )}
          <GlassButton
            variant="glass"
            size="lg"
            tint="#d4a84b"
            icon={<Plus size={18} aria-hidden="true" />}
            onClick={handleQuickAddDeadlineFromHeader}
            aria-label="Quick add deadline"
            style={{ width: 42, height: 42, minWidth: 42, minHeight: 42 }}
          />
          {onClose && (
            <GlassButton
              variant="glass"
              size="lg"
              tint="#f4f1ea"
              icon={<X size={18} aria-hidden="true" />}
              onClick={onClose}
              aria-label="Close University"
              style={{ width: 42, height: 42, minWidth: 42, minHeight: 42 }}
            />
          )}
        </div>
      </header>

      {/* Tiny 1-line Moodle sync status flash (auto-clears after 3s) */}
      {moodleStatus && (
        <div
          className={`uni-sync-flash ${moodleStatus.isError ? 'error' : ''}`}
          role="status"
          aria-live="polite"
        >
          {moodleStatus.text}
        </div>
      )}

      {/* Inline Term Switcher */}
      {termPickerOpen && (
        <div className="uni-term-drawer" role="group" aria-label="Term selector">
          <div className="uni-term-row">
            {UKH_YEAR_ORDER.map((yr) => (
              <button
                key={yr}
                type="button"
                className={`uni-term-opt ${university.currentYear === yr ? 'active' : ''}`}
                onClick={() => handleSelectTerm(yr, university.currentSemester)}
              >
                {yr}
              </button>
            ))}
          </div>
          <div className="uni-term-row">
            {([1, 2] as const).map((sem) => (
              <button
                key={sem}
                type="button"
                className={`uni-term-opt ${university.currentSemester === sem ? 'active' : ''}`}
                onClick={() => handleSelectTerm(university.currentYear, sem)}
              >
                Semester {sem}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="uni-scroll" ref={scrollBodyRef}>
        {/* SECTION 1 — TODAY'S TIMETABLE (HERO) */}
        <section className="uni-hero-section" aria-label="Daily timetable">
          <div className="uni-day-bar">
            <GlassSegmented
              className="phoenix-uni-day-seg"
              size="lg"
              aria-label="Timetable day"
              value={activeDay}
              onValueChange={(val) => {
                triggerHaptic('light');
                setSelectedDay(val as TimetableWeekday);
              }}
              items={visibleDays.map((day) => {
                const isToday = day === todayWeekday;
                return {
                  value: day,
                  label: (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <span>{day}</span>
                      {isToday && <span className="uni-day-today-dot" aria-hidden="true" />}
                    </span>
                  ),
                };
              })}
            />
            <button
              type="button"
              className={`uni-icon-btn uni-day-edit-btn ${manageTimetable ? 'active' : ''}`}
              onClick={() => {
                triggerHaptic('light');
                setManageTimetable((v) => {
                  const next = !v;
                  if (!next) setShowAddClass(false);
                  return next;
                });
              }}
              aria-label={manageTimetable ? 'Done editing timetable' : 'Edit timetable'}
              aria-pressed={manageTimetable}
            >
              {manageTimetable ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Pencil size={15} aria-hidden="true" />
              )}
            </button>
          </div>

          {activeDaySlots.length === 0 ? (
            <div className="uni-day-empty">
              <span className="uni-day-empty-title">
                {activeDay === todayWeekday ? 'No classes today' : 'No classes'}
              </span>
              {nextClassDayInfo && (
                <button
                  type="button"
                  className="uni-jump-day-btn"
                  onClick={() => {
                    triggerHaptic('light');
                    setSelectedDay(nextClassDayInfo.day);
                  }}
                >
                  <span>
                    {WEEKDAY_FULL_NAMES[nextClassDayInfo.day]} ({nextClassDayInfo.count})
                  </span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <div className="uni-class-cards">
              {activeDaySlots.map((slot) => {
                const accent = getModuleAccent(slot.moduleTitle);
                const { code, name } = splitCourseTitle(slot.moduleTitle);
                const targetModule = findOrCreateModuleForTitle(
                  slot.moduleTitle,
                  university.currentYear,
                  university.currentSemester
                );
                const activeTasks = sortedDeadlines.filter((d) => {
                  if (d.completed || !matchesModuleTitle(d.moduleTitle, targetModule)) return false;
                  const delta = diffDays(todayKey, d.date);
                  return delta >= -1 && delta <= 7;
                });

                const cardInner = (
                  <>
                    <span
                      className="uni-card-accent"
                      style={{ background: accent }}
                      aria-hidden="true"
                    />
                    <div className="uni-class-card-body">
                      {/* Line 1: Time + short room + chevron / delete */}
                      <div className="uni-class-card-top">
                        <span className="uni-class-card-time">
                          {slot.startTime} – {slot.endTime}
                        </span>
                        <div className="uni-class-card-top-right">
                          <span className="uni-room-badge">
                            {slot.room}
                            {slot.kind !== 'lecture' ? ` · ${slot.kind}` : ''}
                          </span>
                          {manageTimetable ? (
                            <button
                              type="button"
                              className="uni-icon-btn uni-delete-btn"
                              onClick={() => handleDeleteClass(slot.id)}
                              aria-label={`Remove ${slot.moduleTitle} on ${slot.day}`}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          ) : (
                            <ChevronRight size={15} className="uni-chev" aria-hidden="true" />
                          )}
                        </div>
                      </div>

                      {/* Line 2: Subject title + muted code */}
                      <div className="uni-class-card-title-row">
                        <span className="uni-class-card-title">{name}</span>
                        {code && <span className="uni-class-card-code">{code}</span>}
                      </div>

                      {/* Line 3: ONLY render when tasks due within 7 days exist; colored by urgency */}
                      {activeTasks.length > 0 && (
                        <div className="uni-class-card-tasks">
                          {activeTasks.map((task) => {
                            const delta = diffDays(todayKey, task.date);
                            const isUrgentToday = delta <= 0;
                            const isTomorrow = delta === 1;
                            const dayShort = formatShortWeekday(task.date);
                            const pillLabel = isUrgentToday
                              ? delta < 0
                                ? 'Overdue'
                                : 'Today'
                              : isTomorrow
                                ? 'Tomorrow'
                                : dayShort
                                  ? `${dayShort} · ${delta}d`
                                  : `in ${delta}d`;
                            const pillStyle = isUrgentToday
                              ? {
                                  color: '#f87171',
                                  borderColor: 'rgba(248, 113, 113, 0.36)',
                                  background: 'rgba(248, 113, 113, 0.12)',
                                }
                              : isTomorrow
                                ? {
                                    color: '#f59e0b',
                                    borderColor: 'rgba(245, 158, 11, 0.36)',
                                    background: 'rgba(245, 158, 11, 0.12)',
                                  }
                                : {
                                    color: 'rgba(255, 255, 255, 0.7)',
                                    borderColor: 'rgba(255, 255, 255, 0.14)',
                                    background: 'rgba(255, 255, 255, 0.05)',
                                  };
                            return (
                              <div key={task.id} className="uni-task-line">
                                <span className="uni-task-kind" style={pillStyle}>
                                  {pillLabel}
                                </span>
                                <span className="uni-task-title">{task.title}</span>
                                <span className="uni-task-due">
                                  {DEADLINE_KIND_LABELS[task.kind]}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                );

                if (manageTimetable) {
                  return (
                    <div key={slot.id} className="uni-class-card uni-class-card-manage">
                      {cardInner}
                    </div>
                  );
                }

                return (
                  <button
                    key={slot.id}
                    type="button"
                    className="uni-class-card"
                    onClick={() => openClassDayOverview(slot, targetModule, activeDay)}
                  >
                    {cardInner}
                  </button>
                );
              })}
            </div>
          )}

          {/* Add class control — only visible while editing timetable */}
          {manageTimetable && (
            <div className="uni-inline-bar">
              <button
                type="button"
                className="uni-text-action"
                onClick={() => {
                  if (showAddClass) {
                    setShowAddClass(false);
                  } else {
                    openAddClassForm();
                  }
                }}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add class</span>
              </button>
              <button
                type="button"
                className="uni-text-action active"
                onClick={() => {
                  setManageTimetable(false);
                  setShowAddClass(false);
                }}
              >
                Done
              </button>
            </div>
          )}

          {showAddClass && (
            <form className="uni-inline-form" onSubmit={handleSaveClass}>
              <div className="uni-form-grid">
                <select
                  className="uni-input"
                  value={classDayDraft}
                  onChange={(e) => setClassDayDraft(e.target.value as UniDay)}
                  aria-label="Class day"
                >
                  {UNI_DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  className="uni-input"
                  value={classKindDraft}
                  onChange={(e) =>
                    setClassKindDraft(e.target.value as UniTimetableSlot['kind'])
                  }
                  aria-label="Session kind"
                >
                  <option value="lecture">Lecture</option>
                  <option value="lab">Lab</option>
                  <option value="tutorial">Tutorial</option>
                </select>
                <input
                  type="time"
                  className="uni-input"
                  value={classStartDraft}
                  onChange={(e) => setClassStartDraft(e.target.value)}
                  aria-label="Start time"
                />
                <input
                  type="time"
                  className="uni-input"
                  value={classEndDraft}
                  onChange={(e) => setClassEndDraft(e.target.value)}
                  aria-label="End time"
                />
                <select
                  className="uni-input uni-span-2"
                  value={classModuleChoice}
                  onChange={(e) => setClassModuleChoice(e.target.value)}
                  aria-label="Module"
                >
                  {termModules.map((m) => (
                    <option key={m.id} value={m.title}>
                      {m.title}
                    </option>
                  ))}
                  <option value="__custom__">Custom module…</option>
                </select>
                {classModuleChoice === '__custom__' && (
                  <input
                    type="text"
                    className="uni-input uni-span-2"
                    placeholder="Custom module title"
                    value={classCustomModule}
                    onChange={(e) => setClassCustomModule(e.target.value)}
                    aria-label="Custom module title"
                  />
                )}
                <input
                  type="text"
                  className="uni-input uni-span-2"
                  placeholder="Room (e.g. T24)"
                  value={classRoomDraft}
                  onChange={(e) => setClassRoomDraft(e.target.value)}
                  aria-label="Room"
                />
              </div>
              {classError && <p className="uni-form-error">{classError}</p>}
              <div className="uni-form-actions">
                <button
                  type="button"
                  className="uni-btn-ghost"
                  onClick={() => {
                    setShowAddClass(false);
                    setClassError(null);
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="uni-btn-primary">
                  Save
                </button>
              </div>
            </form>
          )}
        </section>

        {/* SECTION 2 — COURSES (4 SINGLE-LINE ROWS) */}
        <section className="uni-section" aria-label="Courses">
          <div className="uni-section-head">
            <span className="uni-section-label">Courses</span>
          </div>

          <div className="uni-list">
            {termModules.map((mod) => {
              const accent = getModuleAccent(mod);
              const { code, name } = splitCourseTitle(mod.title);
              const stats = computeModuleStats(
                university.moduleRecords[mod.id] ?? EMPTY_MODULE_RECORD
              );

              const primaryMetric =
                stats.weightedPct !== null
                  ? {
                      text: `${Math.round(stats.weightedPct)}%`,
                      color:
                        stats.weightedPct < 60
                          ? '#f87171'
                          : stats.weightedPct >= 80
                            ? '#34d399'
                            : '#f3f1ec',
                    }
                  : stats.attendancePct !== null
                    ? {
                        text: `${Math.round(stats.attendancePct)}%`,
                        color:
                          stats.attendancePct < 80
                            ? '#f87171'
                            : stats.attendancePct < 85
                              ? '#fbbf24'
                              : '#9aa3b8',
                      }
                    : null;

              return (
                <button
                  key={mod.id}
                  type="button"
                  className="uni-course-row"
                  onClick={() => openSubjectHub(mod, 'home')}
                >
                  <span
                    className="uni-course-bar"
                    style={{ background: accent }}
                    aria-hidden="true"
                  />
                  {code && <span className="uni-course-code">{code}</span>}
                  <span className="uni-course-name">{name}</span>
                  {primaryMetric && (
                    <span className="uni-course-metric" style={{ color: primaryMetric.color }}>
                      {primaryMetric.text}
                    </span>
                  )}
                  <ChevronRight size={15} className="uni-chev" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </section>

        {/* SECTION 3 — DEADLINES (ONLY RENDER WHEN ACTIVE DEADLINES OR FORM OPEN) */}
        {(activeDeadlines.length > 0 || showAddDeadline) && (
          <section
            className="uni-section"
            ref={deadlinesSectionRef}
            aria-label="Deadlines"
          >
            <div className="uni-section-head">
              <span className="uni-section-label">Deadlines</span>
              {activeDeadlines.length > 3 && (
                <span className="uni-mono-meta">{activeDeadlines.length}</span>
              )}
            </div>

            {showAddDeadline && (
              <form className="uni-inline-form" onSubmit={handleSaveDeadline}>
                <div className="uni-form-grid">
                  <input
                    type="text"
                    className="uni-input uni-span-2"
                    placeholder="Title (e.g. MAT119 Quiz 2)"
                    value={dlTitleDraft}
                    onChange={(e) => setDlTitleDraft(e.target.value)}
                    aria-label="Deadline title"
                  />
                  <select
                    className="uni-input"
                    value={dlKindDraft}
                    onChange={(e) => setDlKindDraft(e.target.value as UniDeadlineKind)}
                    aria-label="Deadline kind"
                  >
                    {DEADLINE_KIND_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    className="uni-input"
                    value={dlDateDraft}
                    onChange={(e) => setDlDateDraft(e.target.value)}
                    aria-label="Due date"
                  />
                  <input
                    type="time"
                    className="uni-input"
                    value={dlTimeDraft}
                    onChange={(e) => setDlTimeDraft(e.target.value)}
                    aria-label="Optional time"
                  />
                  <select
                    className="uni-input"
                    value={dlModuleDraft}
                    onChange={(e) => setDlModuleDraft(e.target.value)}
                    aria-label="Linked module"
                  >
                    <option value="">No module</option>
                    {termModules.map((m) => (
                      <option key={m.id} value={m.title}>
                        {splitCourseTitle(m.title).code ?? m.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="uni-form-actions">
                  <button
                    type="button"
                    className="uni-btn-ghost"
                    onClick={() => setShowAddDeadline(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="uni-btn-primary">
                    Save
                  </button>
                </div>
              </form>
            )}

            {activeDeadlines.length > 0 && (
              <div className="uni-list">
                {activeDeadlines.slice(0, 3).map((dl) => (
                  <div key={dl.id} className="uni-dl-compact-row">
                    <button
                      type="button"
                      className="uni-check-btn"
                      onClick={() => handleToggleDeadline(dl.id)}
                      aria-label={`Complete ${dl.title}`}
                    >
                      <span className="uni-check-box" />
                    </button>
                    <span className="uni-dl-compact-title">{dl.title}</span>
                    <span className="uni-dl-compact-due">
                      {formatDeadlineCountdown(dl.date, todayKey)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* SECTION 4 — ACADEMIC CALENDAR NEXT-UP + QUIET LINKS */}
        <section className="uni-section uni-footer-section" aria-label="Academic calendar and resources">
          <div className="uni-list">
            <button
              type="button"
              className="uni-link-row"
              onClick={() => navigateView({ kind: 'calendar' })}
            >
              <span className="uni-link-title">Academic Calendar</span>
              {nextCalendarEntry && (
                <span className="uni-link-meta">
                  {formatCalendarDate(nextCalendarEntry.date)} · {nextCalendarEntry.title}
                </span>
              )}
              <ChevronRight size={15} className="uni-chev" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="uni-link-row"
              onClick={() => navigateView({ kind: 'curriculum' })}
            >
              <span className="uni-link-title">Curriculum</span>
              <span className="uni-link-meta">{UKH_CS_AI_CURRICULUM.length} modules</span>
              <ChevronRight size={15} className="uni-chev" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="uni-link-row"
              onClick={() => navigateView({ kind: 'roadmap' })}
            >
              <span className="uni-link-title">AI SecOps</span>
              <span className="uni-link-meta">Roadmap</span>
              <ChevronRight size={15} className="uni-chev" aria-hidden="true" />
            </button>

            <button
              type="button"
              className="uni-link-row"
              onClick={() => navigateView({ kind: 'handbook' })}
            >
              <span className="uni-link-title">UKH Rules</span>
              <span className="uni-link-meta">Handbook</span>
              <ChevronRight size={15} className="uni-chev" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
