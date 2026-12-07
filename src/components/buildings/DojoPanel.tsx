import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Swords,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  COMBO_PACES,
  COMBO_PACE_MS,
  COMBO_STYLES,
  DOJO_COMBOS,
  normalizeComboPace,
  normalizeComboStyle,
  pickNextComboIndex,
  type ComboPaceId,
  type ComboStyleId,
} from '../../data/dojoCombos';
import {
  DOJO_CURRICULUM,
  DOJO_TRACK_LABELS,
  type DojoLesson,
  type DojoTrack,
} from '../../data/dojoCurriculum';
import { triggerHaptic } from '../../services/haptics';
import { usePhoenix } from '../../store/phoenixContext';
import { clampNumber, newId } from '../../utils/safety';
import { playBoxingBell, playWarmChime, playWarningClapper } from '../../utils/sound';

interface DojoPanelProps {
  onClose?: () => void;
}

type DojoTab = 'lessons' | 'timer' | 'kickup';
type TrackFilter = 'all' | DojoTrack;

const DOJO_TIMER_STORAGE_KEY = 'phoenix_dojo_timer_v1';

const DOJO_TABS: Array<{ id: DojoTab; label: string }> = [
  { id: 'lessons', label: 'Lessons' },
  { id: 'timer', label: 'Timer' },
  { id: 'kickup', label: 'Kick-Up' },
];

const TRACK_FILTERS: Array<{ id: TrackFilter; label: string }> = [
  { id: 'all', label: `All (${DOJO_CURRICULUM.length})` },
  { id: 'boxing', label: 'Boxing' },
  { id: 'footwork', label: 'Footwork & Rope' },
  { id: 'kicks', label: 'Kicks' },
  { id: 'conditioning', label: 'Conditioning' },
];

const ROUND_PRESETS = [
  { label: '5×3m', rounds: 5, work: 180, rest: 60 },
  { label: '8×2m', rounds: 8, work: 120, rest: 30 },
  { label: '3×2m', rounds: 3, work: 120, rest: 45 },
];

/* Pitch-Black OLED Disciplined Crimson Martial Arts Palette */
const CAL = {
  bg: '#000000',
  surface: '#0c0c0e',
  card: '#0c0c0e',
  cardHover: '#141418',
  soft: '#111114',
  input: '#08080a',
  line: 'rgba(255, 255, 255, 0.08)',
  lineStrong: 'rgba(255, 255, 255, 0.14)',
  ink: '#f5f5f7',
  inkSoft: '#d1d1d6',
  muted: '#8e8e93',
  mutedLabel: '#636366',
  blue: '#5ea0ff',
  blueSolid: '#2f6fed',
  dojo: '#ef4444',
  dojoSolid: '#dc2626',
  dojoSoft: 'rgba(239, 68, 68, 0.12)',
  dojoBorder: 'rgba(239, 68, 68, 0.3)',
  dojoText: '#f43f5e',
  ok: '#34d399',
  okSoft: 'rgba(52, 211, 153, 0.12)',
  okBorder: 'rgba(52, 211, 153, 0.3)',
  warn: '#fbbf24',
  warnSoft: 'rgba(251, 191, 36, 0.12)',
};

const cardStyle: React.CSSProperties = {
  background: CAL.card,
  border: `1px solid ${CAL.line}`,
  borderRadius: 16,
  padding: 14,
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  minWidth: 0,
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  minWidth: 0,
  minHeight: 44,
  padding: '8px 11px',
  borderRadius: 10,
  background: CAL.input,
  border: `1px solid ${CAL.lineStrong}`,
  color: CAL.ink,
  fontSize: 13.5,
  outline: 'none',
};

interface PersistedDojoTimer {
  totalRounds: number;
  workSecs: number;
  restSecs: number;
  currentRound: number;
  phase: 'work' | 'rest';
  running: boolean;
  phaseStartedAt: number | null;
  pausedRemainingSecs: number;
  comboStyle: ComboStyleId;
  comboIdx: number;
  coachEnabled: boolean;
  comboPace: ComboPaceId;
  voiceEnabled: boolean;
  warnedRound: number;
}

interface TimerProgress {
  currentRound: number;
  phase: 'work' | 'rest';
  running: boolean;
  phaseStartedAt: number | null;
  pausedRemainingSecs: number;
  timeLeft: number;
  warnedRound: number;
  bellCrossings: number;
  completedSession: boolean;
}

function formatRoundDuration(secs: number): string {
  const safe = Math.max(1, Math.round(secs));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
}

function stopComboSpeech() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore restricted environments
  }
}

function speakComboCallout(spokenText: string, enabled: boolean) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
    const spoken = spokenText.replace(/\s+/g, ' ').trim();
    if (!spoken) return;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.rate = 1.08;
    utter.pitch = 1.0;
    utter.volume = 0.95;
    synth.speak(utter);
  } catch {
    // Speech synthesis unsupported or blocked; fail silently
  }
}

function advanceWallClockState(
  state: Pick<
    PersistedDojoTimer,
    | 'totalRounds'
    | 'workSecs'
    | 'restSecs'
    | 'currentRound'
    | 'phase'
    | 'running'
    | 'phaseStartedAt'
    | 'pausedRemainingSecs'
    | 'warnedRound'
  >,
  now: number
): TimerProgress {
  if (!state.running || state.phaseStartedAt === null) {
    const clampedLeft = Math.max(0, Math.ceil(state.pausedRemainingSecs));
    return {
      currentRound: state.currentRound,
      phase: state.phase,
      running: false,
      phaseStartedAt: null,
      pausedRemainingSecs: clampedLeft,
      timeLeft: clampedLeft,
      warnedRound: state.warnedRound,
      bellCrossings: 0,
      completedSession: false,
    };
  }

  let currentRound = state.currentRound;
  let phase = state.phase;
  let phaseStartedAt = state.phaseStartedAt;
  const warnedRound = state.warnedRound;
  let bellCrossings = 0;

  while (true) {
    const phaseDurationMs = (phase === 'work' ? state.workSecs : state.restSecs) * 1000;
    const elapsedMs = Math.max(0, now - phaseStartedAt);
    if (elapsedMs < phaseDurationMs) {
      const remainingSecs = Math.max(1, Math.ceil((phaseDurationMs - elapsedMs) / 1000));
      return {
        currentRound,
        phase,
        running: true,
        phaseStartedAt,
        pausedRemainingSecs: remainingSecs,
        timeLeft: remainingSecs,
        warnedRound,
        bellCrossings,
        completedSession: false,
      };
    }

    // Phase boundary elapsed
    bellCrossings += 1;
    phaseStartedAt += phaseDurationMs;

    if (phase === 'work') {
      if (currentRound >= state.totalRounds) {
        return {
          currentRound,
          phase: 'work',
          running: false,
          phaseStartedAt: null,
          pausedRemainingSecs: 0,
          timeLeft: 0,
          warnedRound: -1,
          bellCrossings,
          completedSession: true,
        };
      }
      phase = 'rest';
    } else {
      currentRound += 1;
      phase = 'work';
    }
  }
}

function loadInitialDojoTimer(): PersistedDojoTimer & {
  initialCompleted: boolean;
  initialBellCrossings: number;
} {
  const defaults: PersistedDojoTimer = {
    totalRounds: 5,
    workSecs: 180,
    restSecs: 60,
    currentRound: 1,
    phase: 'work',
    running: false,
    phaseStartedAt: null,
    pausedRemainingSecs: 180,
    comboStyle: 'boxing',
    comboIdx: 0,
    coachEnabled: true,
    comboPace: 'fight',
    voiceEnabled: true,
    warnedRound: -1,
  };
  if (typeof window === 'undefined') {
    return { ...defaults, initialCompleted: false, initialBellCrossings: 0 };
  }
  try {
    const raw = localStorage.getItem(DOJO_TIMER_STORAGE_KEY);
    if (!raw) return { ...defaults, initialCompleted: false, initialBellCrossings: 0 };
    const parsed = JSON.parse(raw) as Partial<PersistedDojoTimer>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...defaults, initialCompleted: false, initialBellCrossings: 0 };
    }
    const totalRounds = clampNumber(Number(parsed.totalRounds), 1, 20, 5);
    const workSecs = clampNumber(Number(parsed.workSecs), 20, 600, 180);
    const restSecs = clampNumber(Number(parsed.restSecs), 10, 300, 60);
    const comboStyle = normalizeComboStyle(parsed.comboStyle);
    const comboPace = normalizeComboPace(parsed.comboPace);
    const base: PersistedDojoTimer = {
      totalRounds,
      workSecs,
      restSecs,
      currentRound: clampNumber(Number(parsed.currentRound), 1, totalRounds, 1),
      phase: parsed.phase === 'rest' ? 'rest' : 'work',
      running: Boolean(parsed.running),
      phaseStartedAt:
        typeof parsed.phaseStartedAt === 'number' && Number.isFinite(parsed.phaseStartedAt)
          ? parsed.phaseStartedAt
          : null,
      pausedRemainingSecs: clampNumber(
        Number(parsed.pausedRemainingSecs),
        0,
        600,
        parsed.phase === 'rest' ? restSecs : workSecs
      ),
      comboStyle,
      comboIdx: Number.isFinite(Number(parsed.comboIdx))
        ? Math.max(0, Math.floor(Number(parsed.comboIdx))) % DOJO_COMBOS[comboStyle].length
        : 0,
      coachEnabled: parsed.coachEnabled !== false,
      comboPace,
      voiceEnabled: parsed.voiceEnabled !== false,
      warnedRound: typeof parsed.warnedRound === 'number' ? parsed.warnedRound : -1,
    };
    const resolved = advanceWallClockState(base, Date.now());
    return {
      ...base,
      currentRound: resolved.currentRound,
      phase: resolved.phase,
      running: resolved.running,
      phaseStartedAt: resolved.phaseStartedAt,
      pausedRemainingSecs: resolved.pausedRemainingSecs,
      warnedRound: resolved.warnedRound,
      initialCompleted: resolved.completedSession,
      initialBellCrossings: resolved.bellCrossings,
    };
  } catch {
    return { ...defaults, initialCompleted: false, initialBellCrossings: 0 };
  }
}

export const DojoPanel: React.FC<DojoPanelProps> = ({ onClose }) => {
  const {
    state,
    todayKey,
    updateState,
    addKickUpMilestone,
    deleteKickUpMilestone,
    toggleKickUpMilestone,
    toggleDojoLesson,
  } = usePhoenix();

  const [tab, setTab] = useState<DojoTab>('lessons');
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('all');
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [showVideoEmbed, setShowVideoEmbed] = useState(false);
  const [loadedDrillTag, setLoadedDrillTag] = useState<string | null>(null);

  const scrollBodyRef = useRef<HTMLDivElement>(null);

  const [initialTimer] = useState(loadInitialDojoTimer);

  const [totalRounds, setTotalRounds] = useState(initialTimer.totalRounds);
  const [workSecs, setWorkSecs] = useState(initialTimer.workSecs);
  const [restSecs, setRestSecs] = useState(initialTimer.restSecs);

  // Non-snapping string drafts for Rounds / Work / Rest
  const [roundsDraft, setRoundsDraft] = useState(() => String(initialTimer.totalRounds));
  const [workDraft, setWorkDraft] = useState(() => String(initialTimer.workSecs));
  const [restDraft, setRestDraft] = useState(() => String(initialTimer.restSecs));

  const [currentRound, setCurrentRound] = useState(initialTimer.currentRound);
  const [phase, setPhase] = useState<'work' | 'rest'>(initialTimer.phase);
  const [timeLeft, setTimeLeft] = useState(initialTimer.pausedRemainingSecs);
  const [running, setRunning] = useState(initialTimer.running);
  const [comboStyle, setComboStyle] = useState<ComboStyleId>(initialTimer.comboStyle);
  const [comboIdx, setComboIdx] = useState(initialTimer.comboIdx);
  const [coachEnabled, setCoachEnabled] = useState(initialTimer.coachEnabled);
  const [comboPace, setComboPace] = useState<ComboPaceId>(initialTimer.comboPace);
  const [voiceEnabled, setVoiceEnabled] = useState(initialTimer.voiceEnabled);
  const [combosThrown, setCombosThrown] = useState(0);
  const [calloutFlash, setCalloutFlash] = useState(false);
  const [manualPaceReset, setManualPaceReset] = useState(0);

  // Collapsible Log Session drawer (auto-opens pre-filled if timer finished while away)
  const [showLogForm, setShowLogForm] = useState(initialTimer.initialCompleted);
  const [style, setStyle] = useState(() => {
    const match = COMBO_STYLES.find((s) => s.id === initialTimer.comboStyle);
    return match ? match.sessionStyle : 'Shadowboxing';
  });
  const [focus, setFocus] = useState(() =>
    initialTimer.initialCompleted
      ? `${initialTimer.totalRounds}×${formatRoundDuration(initialTimer.workSecs)} (~${Math.max(1, Math.round((initialTimer.totalRounds * initialTimer.workSecs) / 60))}m work)`
      : 'Footwork & defense'
  );
  const [notes, setNotes] = useState('');

  // Kick-up milestone add draft
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');

  const timerRef = useRef<PersistedDojoTimer>({
    totalRounds: initialTimer.totalRounds,
    workSecs: initialTimer.workSecs,
    restSecs: initialTimer.restSecs,
    currentRound: initialTimer.currentRound,
    phase: initialTimer.phase,
    running: initialTimer.running,
    phaseStartedAt: initialTimer.phaseStartedAt,
    pausedRemainingSecs: initialTimer.pausedRemainingSecs,
    comboStyle: initialTimer.comboStyle,
    comboIdx: initialTimer.comboIdx,
    coachEnabled: initialTimer.coachEnabled,
    comboPace: initialTimer.comboPace,
    voiceEnabled: initialTimer.voiceEnabled,
    warnedRound: initialTimer.warnedRound,
  });

  const soundEnabledRef = useRef(state.settings.soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = state.settings.soundEnabled;
  }, [state.settings.soundEnabled]);

  const voiceEnabledRef = useRef(voiceEnabled);
  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
  }, [voiceEnabled]);

  const comboStyleRef = useRef(comboStyle);
  useEffect(() => {
    comboStyleRef.current = comboStyle;
  }, [comboStyle]);

  const comboIdxRef = useRef(comboIdx);
  useEffect(() => {
    comboIdxRef.current = comboIdx;
  }, [comboIdx]);

  const combosThrownRef = useRef(combosThrown);
  useEffect(() => {
    combosThrownRef.current = combosThrown;
  }, [combosThrown]);

  const flashTimerRef = useRef<number | null>(null);
  const suppressNextAutoFireRef = useRef(false);

  const persistTimer = useCallback((next: PersistedDojoTimer) => {
    timerRef.current = next;
    try {
      localStorage.setItem(DOJO_TIMER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const triggerCalloutFlash = useCallback(() => {
    setCalloutFlash(true);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      flashTimerRef.current = null;
      setCalloutFlash(false);
    }, 280);
  }, []);

  const deliverComboCallout = useCallback(
    (targetStyle: ComboStyleId, targetIdx: number) => {
      const list = DOJO_COMBOS[targetStyle];
      const safeIdx = ((targetIdx % list.length) + list.length) % list.length;
      const combo = list[safeIdx];

      comboIdxRef.current = safeIdx;
      setComboIdx(safeIdx);
      setCombosThrown((count) => count + 1);
      triggerCalloutFlash();
      triggerHaptic('medium');
      speakComboCallout(combo.spoken, voiceEnabledRef.current);

      persistTimer({
        ...timerRef.current,
        comboStyle: targetStyle,
        comboIdx: safeIdx,
      });
    },
    [persistTimer, triggerCalloutFlash]
  );

  // Stop speech synthesis & flash timer cleanly on unmount
  useEffect(() => {
    return () => {
      stopComboSpeech();
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
    };
  }, []);

  // Live Combo Coach pace-driven callout engine (active only during running work phase when Coach is On)
  useEffect(() => {
    if (!running || phase !== 'work' || !coachEnabled) {
      stopComboSpeech();
      return;
    }

    const paceMs = COMBO_PACE_MS[comboPace];
    let initialTimeout: number | null = null;

    if (suppressNextAutoFireRef.current) {
      suppressNextAutoFireRef.current = false;
    } else {
      // Slight 320ms beat after bell start / round entry so bell rings cleanly before first callout
      initialTimeout = window.setTimeout(() => {
        initialTimeout = null;
        const activeList = DOJO_COMBOS[comboStyleRef.current];
        const nextIdx = pickNextComboIndex(activeList.length, comboIdxRef.current);
        deliverComboCallout(comboStyleRef.current, nextIdx);
      }, 320);
    }

    const intervalId = window.setInterval(() => {
      const activeList = DOJO_COMBOS[comboStyleRef.current];
      const nextIdx = pickNextComboIndex(activeList.length, comboIdxRef.current);
      deliverComboCallout(comboStyleRef.current, nextIdx);
    }, paceMs);

    return () => {
      if (initialTimeout !== null) {
        window.clearTimeout(initialTimeout);
      }
      window.clearInterval(intervalId);
      stopComboSpeech();
    };
  }, [running, phase, coachEnabled, comboPace, comboStyle, manualPaceReset, deliverComboCallout]);

  // Ring a single catch-up bell if a phase boundary passed while closed/backgrounded
  const mountBellRef = useRef(false);
  useEffect(() => {
    if (mountBellRef.current) return;
    mountBellRef.current = true;
    if (initialTimer.initialBellCrossings > 0) {
      playBoxingBell(soundEnabledRef.current);
      triggerHaptic('success');
    }
  }, [initialTimer.initialBellCrossings]);

  const openPrefilledSessionLog = useCallback(
    (roundsCount: number, workDurationSecs: number, activeStyle: ComboStyleId) => {
      const styleLabel = COMBO_STYLES.find((s) => s.id === activeStyle)?.sessionStyle ?? 'Boxing';
      const totalWorkMins = Math.max(1, Math.round((roundsCount * workDurationSecs) / 60));
      const thrown = combosThrownRef.current;
      const comboSuffix = thrown > 0 ? ` · ${thrown} combos` : '';
      setStyle(styleLabel);
      setFocus(`${roundsCount}×${formatRoundDuration(workDurationSecs)} (${totalWorkMins}m work${comboSuffix})`);
      setShowLogForm(true);
    },
    []
  );

  const syncFromWallClock = useCallback(() => {
    const cur = timerRef.current;
    if (!cur.running || cur.phaseStartedAt === null) return;

    const now = Date.now();
    const resolved = advanceWallClockState(cur, now);
    const soundOn = soundEnabledRef.current;

    if (resolved.bellCrossings > 0) {
      playBoxingBell(soundOn);
      triggerHaptic('success');
    }

    if (resolved.completedSession) {
      stopComboSpeech();
      const nextPersisted: PersistedDojoTimer = {
        ...cur,
        currentRound: resolved.currentRound,
        phase: 'work',
        running: false,
        phaseStartedAt: null,
        pausedRemainingSecs: 0,
        warnedRound: -1,
      };
      persistTimer(nextPersisted);
      setCurrentRound(resolved.currentRound);
      setPhase('work');
      setTimeLeft(0);
      setRunning(false);
      openPrefilledSessionLog(cur.totalRounds, cur.workSecs, cur.comboStyle);
      return;
    }

    // 10-second warning clapper during work
    let warnedRound = resolved.warnedRound;
    if (
      resolved.phase === 'work' &&
      resolved.timeLeft <= 10 &&
      resolved.timeLeft > 0 &&
      warnedRound !== resolved.currentRound
    ) {
      warnedRound = resolved.currentRound;
      playWarningClapper(soundOn);
    }

    if (resolved.phase === 'rest') {
      stopComboSpeech();
    }

    const nextPersisted: PersistedDojoTimer = {
      ...cur,
      currentRound: resolved.currentRound,
      phase: resolved.phase,
      running: true,
      phaseStartedAt: resolved.phaseStartedAt,
      pausedRemainingSecs: resolved.timeLeft,
      warnedRound,
    };
    persistTimer(nextPersisted);

    setCurrentRound(resolved.currentRound);
    setPhase(resolved.phase);
    setTimeLeft(resolved.timeLeft);
  }, [openPrefilledSessionLog, persistTimer]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(syncFromWallClock, 250);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        syncFromWallClock();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', syncFromWallClock);
    window.addEventListener('pageshow', syncFromWallClock);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', syncFromWallClock);
      window.removeEventListener('pageshow', syncFromWallClock);
    };
  }, [running, syncFromWallClock]);

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const order: DojoTab[] = ['lessons', 'timer', 'kickup'];
    const idx = order.indexOf(tab);
    const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % order.length : (idx - 1 + order.length) % order.length;
    triggerHaptic('light');
    setTab(order[nextIdx]);
  };

  /* ---- Lesson Helpers ---- */
  const completedMap = state.dojoCompletedLessons;
  const completedCount = useMemo(
    () => DOJO_CURRICULUM.filter((l) => Boolean(completedMap[l.id])).length,
    [completedMap]
  );

  const activeLesson: DojoLesson = useMemo(() => {
    if (selectedLessonId) {
      const explicit = DOJO_CURRICULUM.find((l) => l.id === selectedLessonId);
      if (explicit) return explicit;
    }
    const firstOpen = DOJO_CURRICULUM.find((l) => !completedMap[l.id]);
    return firstOpen ?? DOJO_CURRICULUM[DOJO_CURRICULUM.length - 1];
  }, [completedMap, selectedLessonId]);

  const filteredCurriculum = useMemo(() => {
    if (trackFilter === 'all') return DOJO_CURRICULUM;
    return DOJO_CURRICULUM.filter((l) => l.track === trackFilter);
  }, [trackFilter]);

  const isActiveLessonDone = Boolean(completedMap[activeLesson.id]);
  const activeLessonDoneDate = completedMap[activeLesson.id];

  const handleSelectLesson = (lesson: DojoLesson) => {
    triggerHaptic('light');
    setSelectedLessonId(lesson.id);
    setShowVideoEmbed(false);
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleActiveLessonDone = () => {
    const wasDone = Boolean(completedMap[activeLesson.id]);
    triggerHaptic(wasDone ? 'light' : 'success');
    toggleDojoLesson(activeLesson.id);
    if (!wasDone) {
      playWarmChime(state.settings.soundEnabled);
      const afterCurrent = DOJO_CURRICULUM.find(
        (l) => l.day > activeLesson.day && !completedMap[l.id]
      );
      const wrapped =
        afterCurrent ??
        DOJO_CURRICULUM.find((l) => l.id !== activeLesson.id && !completedMap[l.id]);
      if (wrapped) {
        setSelectedLessonId(wrapped.id);
        setShowVideoEmbed(false);
        scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handlePracticeDrill = (lesson: DojoLesson) => {
    triggerHaptic('medium');
    stopComboSpeech();
    const { rounds, workSec, restSec, style: presetStyle, focus: presetFocus } = lesson.drillPreset;
    const mappedStyle: ComboStyleId =
      presetStyle === 'boxing'
        ? /slip|roll|parry|defense|guard|block|counter/i.test(`${lesson.topic} ${presetFocus}`)
          ? 'defense'
          : 'boxing'
        : 'kickboxing';
    const sessionStyleLabel =
      COMBO_STYLES.find((s) => s.id === mappedStyle)?.sessionStyle ?? 'Boxing';

    setRunning(false);
    setTotalRounds(rounds);
    setWorkSecs(workSec);
    setRestSecs(restSec);
    setRoundsDraft(String(rounds));
    setWorkDraft(String(workSec));
    setRestDraft(String(restSec));
    setCurrentRound(1);
    setPhase('work');
    setTimeLeft(workSec);
    setComboStyle(mappedStyle);
    comboStyleRef.current = mappedStyle;
    setComboIdx(0);
    comboIdxRef.current = 0;
    setCombosThrown(0);
    setStyle(sessionStyleLabel);
    setFocus(presetFocus);
    setLoadedDrillTag(`Day ${lesson.day} · ${lesson.topic}`);

    persistTimer({
      ...timerRef.current,
      totalRounds: rounds,
      workSecs: workSec,
      restSecs: restSec,
      currentRound: 1,
      phase: 'work',
      running: false,
      phaseStartedAt: null,
      pausedRemainingSecs: workSec,
      comboStyle: mappedStyle,
      comboIdx: 0,
      warnedRound: -1,
    });

    setTab('timer');
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /* ---- Timer Controls ---- */
  const applyPreset = (rounds: number, work: number, rest: number) => {
    triggerHaptic('light');
    stopComboSpeech();
    setRunning(false);
    setTotalRounds(rounds);
    setWorkSecs(work);
    setRestSecs(rest);
    setRoundsDraft(String(rounds));
    setWorkDraft(String(work));
    setRestDraft(String(rest));
    setCurrentRound(1);
    setPhase('work');
    setTimeLeft(work);
    setCombosThrown(0);
    setLoadedDrillTag(null);
    persistTimer({
      ...timerRef.current,
      totalRounds: rounds,
      workSecs: work,
      restSecs: rest,
      currentRound: 1,
      phase: 'work',
      running: false,
      phaseStartedAt: null,
      pausedRemainingSecs: work,
      warnedRound: -1,
    });
  };

  const selectComboStyle = (nextStyle: ComboStyleId) => {
    setComboStyle(nextStyle);
    comboStyleRef.current = nextStyle;
    const label = COMBO_STYLES.find((s) => s.id === nextStyle)?.sessionStyle ?? 'Boxing';
    setStyle(label);

    if (running && phase === 'work' && coachEnabled) {
      suppressNextAutoFireRef.current = true;
      deliverComboCallout(nextStyle, 0);
      return;
    }

    triggerHaptic('light');
    setComboIdx(0);
    comboIdxRef.current = 0;
    persistTimer({
      ...timerRef.current,
      comboStyle: nextStyle,
      comboIdx: 0,
    });
  };

  const selectComboPace = (nextPace: ComboPaceId) => {
    triggerHaptic('light');
    if (running && phase === 'work' && coachEnabled) {
      suppressNextAutoFireRef.current = true;
    }
    setComboPace(nextPace);
    persistTimer({
      ...timerRef.current,
      comboPace: nextPace,
    });
  };

  const toggleCoach = () => {
    triggerHaptic('light');
    const next = !coachEnabled;
    setCoachEnabled(next);
    if (!next) {
      stopComboSpeech();
    }
    persistTimer({
      ...timerRef.current,
      coachEnabled: next,
    });
  };

  const handleNextCombo = () => {
    const activeList = DOJO_COMBOS[comboStyle];
    const nextIdx = pickNextComboIndex(activeList.length, comboIdxRef.current);
    if (running && phase === 'work' && coachEnabled) {
      suppressNextAutoFireRef.current = true;
      setManualPaceReset((n) => n + 1);
    }
    deliverComboCallout(comboStyle, nextIdx);
  };

  const toggleVoice = () => {
    triggerHaptic('light');
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    voiceEnabledRef.current = next;
    if (!next) {
      stopComboSpeech();
    }
    persistTimer({
      ...timerRef.current,
      voiceEnabled: next,
    });
  };

  const commitRounds = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) {
      setRoundsDraft(String(totalRounds));
      return;
    }
    const clamped = Math.round(clampNumber(parsed, 1, 20, 5));
    setTotalRounds(clamped);
    setRoundsDraft(String(clamped));
    const nextRound = Math.min(currentRound, clamped);
    if (nextRound !== currentRound) {
      setCurrentRound(nextRound);
    }
    persistTimer({
      ...timerRef.current,
      totalRounds: clamped,
      currentRound: nextRound,
    });
  };

  const commitWork = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) {
      setWorkDraft(String(workSecs));
      return;
    }
    const clamped = Math.round(clampNumber(parsed, 20, 600, 180));
    setWorkSecs(clamped);
    setWorkDraft(String(clamped));
    const nextLeft = !running && phase === 'work' ? clamped : timerRef.current.pausedRemainingSecs;
    if (!running && phase === 'work') {
      setTimeLeft(clamped);
    }
    persistTimer({
      ...timerRef.current,
      workSecs: clamped,
      pausedRemainingSecs: nextLeft,
    });
  };

  const commitRest = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) {
      setRestDraft(String(restSecs));
      return;
    }
    const clamped = Math.round(clampNumber(parsed, 10, 300, 60));
    setRestSecs(clamped);
    setRestDraft(String(clamped));
    const nextLeft = !running && phase === 'rest' ? clamped : timerRef.current.pausedRemainingSecs;
    if (!running && phase === 'rest') {
      setTimeLeft(clamped);
    }
    persistTimer({
      ...timerRef.current,
      restSecs: clamped,
      pausedRemainingSecs: nextLeft,
    });
  };

  const toggleBell = () => {
    const cur = timerRef.current;
    const now = Date.now();

    if (!running) {
      triggerHaptic('success');
      const restarting = timeLeft <= 0;
      const nextRound = restarting ? 1 : cur.currentRound;
      const nextPhase = restarting ? 'work' : cur.phase;
      const nextLeft = restarting ? cur.workSecs : Math.max(1, timeLeft);
      const phaseDurationSecs = nextPhase === 'work' ? cur.workSecs : cur.restSecs;
      const alreadyElapsedMs = Math.max(0, (phaseDurationSecs - nextLeft) * 1000);
      const phaseStartedAt = now - alreadyElapsedMs;

      if (restarting) {
        setCurrentRound(1);
        setPhase('work');
        setTimeLeft(cur.workSecs);
        setCombosThrown(0);
      }

      playBoxingBell(state.settings.soundEnabled);

      persistTimer({
        ...cur,
        currentRound: nextRound,
        phase: nextPhase,
        running: true,
        phaseStartedAt,
        pausedRemainingSecs: nextLeft,
        warnedRound: restarting ? -1 : cur.warnedRound,
      });
      setRunning(true);
      return;
    }

    // Pause: snapshot exact remaining seconds from wall clock and halt voice
    triggerHaptic('light');
    stopComboSpeech();
    const resolved = advanceWallClockState(cur, now);
    const pausedLeft = Math.max(1, resolved.timeLeft);
    persistTimer({
      ...cur,
      currentRound: resolved.currentRound,
      phase: resolved.phase,
      running: false,
      phaseStartedAt: null,
      pausedRemainingSecs: pausedLeft,
    });
    setCurrentRound(resolved.currentRound);
    setPhase(resolved.phase);
    setTimeLeft(pausedLeft);
    setRunning(false);
  };

  const logSession = (e: React.FormEvent) => {
    e.preventDefault();
    triggerHaptic('success');
    playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      dojoSessions: [
        {
          id: newId('dojo'),
          date: todayKey,
          style: style.trim() || 'Boxing / Martial Arts',
          rounds: totalRounds,
          roundSeconds: workSecs,
          focus: focus.trim() || 'Drills',
          notes: notes.trim(),
        },
        ...prev.dojoSessions,
      ],
    }));
    setNotes('');
    setShowLogForm(false);
  };

  const activeCombos = DOJO_COMBOS[comboStyle];
  const currentCombo = activeCombos[comboIdx % activeCombos.length];
  const activeStyleLabel = COMBO_STYLES.find((s) => s.id === comboStyle)?.label ?? 'Boxing';
  const activePaceLabel = COMBO_PACES.find((p) => p.id === comboPace)?.shortLabel ?? '3.5s';
  const mm = String(Math.floor(timeLeft / 60)).padStart(2, '0');
  const ss = String(timeLeft % 60).padStart(2, '0');
  const totalMinutesEstimate = Math.max(1, Math.round((totalRounds * workSecs) / 60));
  const kuDone = state.kickUpMilestones.filter((m) => m.done).length;
  const kuPct = Math.round((kuDone / Math.max(1, state.kickUpMilestones.length)) * 100);

  const masteryPct = Math.round((completedCount / Math.max(1, DOJO_CURRICULUM.length)) * 100);

  return (
    <div
      className="caliber-app th-cal-app dojo-oled"
      style={{
        background: CAL.bg,
        color: CAL.ink,
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        maxWidth: '100%',
        overflow: 'hidden',
      }}
    >
      {/* Minimal Pitch-Black OLED Header + 25-Day Mastery Progress + Segmented Tabs */}
      <div
        style={{
          background: '#000000',
          borderBottom: `1px solid ${CAL.line}`,
          flexShrink: 0,
        }}
      >
        <header
          className="th-header"
          style={{
            background: '#000000',
            borderBottom: 'none',
            padding: '10px 16px 8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexShrink: 0,
          }}
        >
          <div className="th-header-left">
            <div
              className="th-eyebrow"
              style={{
                color: '#ef4444',
                letterSpacing: '0.09em',
              }}
            >
              25-DAY NO-GEAR CURRICULUM
            </div>
            <h2 className="th-date-title" style={{ color: CAL.ink, letterSpacing: '-0.02em' }}>
              THE DOJO
            </h2>
          </div>

          <div className="th-header-right">
            <div
              className="th-score-pill"
              title="Completed Dojo lessons"
              style={{
                height: 34,
                padding: '0 11px',
                background: '#0c0c0e',
                border: `1px solid ${
                  completedCount === DOJO_CURRICULUM.length ? CAL.okBorder : CAL.dojoBorder
                }`,
                color: completedCount === DOJO_CURRICULUM.length ? CAL.ok : CAL.dojoText,
                gap: 6,
              }}
            >
              <Swords
                size={14}
                color={completedCount === DOJO_CURRICULUM.length ? CAL.ok : CAL.dojo}
                aria-hidden="true"
              />
              <span className="mono" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {completedCount}/{DOJO_CURRICULUM.length}
              </span>
            </div>

            {onClose && (
              <button
                type="button"
                className="cal-circle-btn th-close-btn"
                aria-label="Close The Dojo"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                }}
                style={{
                  width: 44,
                  height: 44,
                  minWidth: 44,
                  minHeight: 44,
                  background: CAL.soft,
                  border: `1px solid ${CAL.line}`,
                  color: CAL.inkSoft,
                }}
              >
                <X size={17} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {/* 25-Day Mastery Progress Bar */}
        <div
          className="dojo-mastery-strip"
          style={{
            padding: '2px 16px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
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
                fontSize: 11.5,
                fontWeight: 700,
                color: CAL.inkSoft,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Day {activeLesson.day} of {DOJO_CURRICULUM.length} · {masteryPct}% Complete
            </span>
            <span
              className="mono"
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: completedCount === DOJO_CURRICULUM.length ? CAL.ok : CAL.mutedLabel,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {completedCount === DOJO_CURRICULUM.length
                ? 'All 25 mastered'
                : `${DOJO_CURRICULUM.length - completedCount} left`}
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="25-Day Dojo Mastery Progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={masteryPct}
            style={{
              width: '100%',
              height: 5,
              borderRadius: 999,
              background: '#111114',
              border: `1px solid ${CAL.line}`,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${Math.max(masteryPct, completedCount > 0 ? 4 : 0)}%`,
                height: '100%',
                borderRadius: 999,
                background: masteryPct === 100 ? CAL.ok : '#ef4444',
                transition: 'width 0.28s ease',
              }}
            />
          </div>
        </div>

        {/* Crimson Segmented 3-Tab Strip: Lessons | Timer | Kick-Up */}
        <div
          style={{
            padding: '2px 14px 10px',
            flexShrink: 0,
          }}
        >
          <div
            role="tablist"
            aria-label="Dojo sections"
            onKeyDown={handleTabKeyDown}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 4,
              padding: 4,
              borderRadius: 12,
              background: CAL.surface,
              border: `1px solid ${CAL.line}`,
            }}
          >
            {DOJO_TABS.map((item) => {
              const active = tab === item.id;
              const label =
                item.id === 'kickup'
                  ? `Kick-Up (${kuDone}/${state.kickUpMilestones.length})`
                  : item.id === 'timer' && running
                    ? `Timer · ${mm}:${ss}`
                    : item.label;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (tab !== item.id) {
                      triggerHaptic('light');
                      setTab(item.id);
                    }
                  }}
                  style={{
                    minHeight: 44,
                    padding: '6px 4px',
                    borderRadius: 9,
                    background: active ? CAL.dojoSoft : 'transparent',
                    border: active ? `1px solid ${CAL.dojoBorder}` : '1px solid transparent',
                    color: active ? CAL.dojoText : CAL.muted,
                    fontSize: 12.5,
                    fontWeight: active ? 700 : 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    transition: 'background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div
        ref={scrollBodyRef}
        className="cal-scroll-body th-scroll"
        style={{
          flex: 1,
          minHeight: 0,
          background: '#000000',
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '12px 14px calc(28px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {/* ================================================================
            TAB 1: LESSONS (Active Lesson Hero + 25-Day Curriculum Path)
           ================================================================ */}
        {tab === 'lessons' && (
          <>
            {/* Active / Today's Lesson Hero Card */}
            <section
              aria-label={`Day ${activeLesson.day} Lesson: ${activeLesson.topic}`}
              style={{
                ...cardStyle,
                padding: 15,
                background: CAL.card,
                borderColor: isActiveLessonDone ? CAL.okBorder : CAL.dojoBorder,
              }}
            >
              {/* Top Badges */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span
                  className="mono"
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    color: CAL.dojoText,
                    background: CAL.dojoSoft,
                    border: `1px solid ${CAL.dojoBorder}`,
                    padding: '4px 10px',
                    borderRadius: 999,
                    maxWidth: '100%',
                    lineHeight: 1.35,
                  }}
                >
                  DAY {activeLesson.day} OF {DOJO_CURRICULUM.length} · {DOJO_TRACK_LABELS[activeLesson.track].toUpperCase()} · NO GEAR
                </span>

                {isActiveLessonDone && (
                  <span
                    className="mono"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11,
                      fontWeight: 700,
                      color: CAL.ok,
                      background: CAL.okSoft,
                      border: `1px solid ${CAL.okBorder}`,
                      padding: '4px 9px',
                      borderRadius: 999,
                    }}
                  >
                    <Check size={12} strokeWidth={2.8} aria-hidden="true" />
                    {activeLessonDoneDate ? `Done · ${activeLessonDoneDate}` : 'Done'}
                  </span>
                )}
              </div>

              {/* Topic & Coach */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <h3
                  style={{
                    margin: 0,
                    fontSize: 21,
                    fontWeight: 800,
                    letterSpacing: '-0.02em',
                    color: CAL.ink,
                    lineHeight: 1.2,
                  }}
                >
                  {activeLesson.topic}
                </h3>
                <div style={{ fontSize: 12.5, color: CAL.inkSoft, fontWeight: 600 }}>
                  Coach: {activeLesson.author}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: CAL.muted,
                    lineHeight: 1.35,
                  }}
                >
                  {activeLesson.title}
                </div>
              </div>

              {/* Crisp OLED Frame around 16:9 YouTube Thumbnail + Centered Crimson Play Button */}
              <div
                style={{
                  padding: 3,
                  borderRadius: 14,
                  background: '#000000',
                  border: `1px solid ${CAL.line}`,
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    aspectRatio: '16 / 9',
                    borderRadius: 10,
                    overflow: 'hidden',
                    background: '#000000',
                  }}
                >
                  {showVideoEmbed ? (
                    <iframe
                      src={`https://www.youtube-nocookie.com/embed/${activeLesson.videoId}?rel=0`}
                      title={activeLesson.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      style={{
                        width: '100%',
                        height: '100%',
                        border: 0,
                        display: 'block',
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setShowVideoEmbed(true);
                      }}
                      aria-label={`Watch ${activeLesson.topic} lesson video by ${activeLesson.author}`}
                      style={{
                        position: 'relative',
                        width: '100%',
                        height: '100%',
                        padding: 0,
                        display: 'block',
                        background: '#000000',
                      }}
                    >
                      <img
                        src={`https://i.ytimg.com/vi/${activeLesson.videoId}/hqdefault.jpg`}
                        alt={`${activeLesson.topic} thumbnail`}
                        loading="lazy"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          display: 'block',
                          opacity: 0.88,
                        }}
                      />
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          background:
                            'linear-gradient(180deg, rgba(0,0,0,0.14) 0%, rgba(0,0,0,0.72) 100%)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <span
                          style={{
                            width: 54,
                            height: 54,
                            borderRadius: '50%',
                            background: '#ef4444',
                            border: '1px solid rgba(255, 255, 255, 0.25)',
                            color: '#ffffff',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Play size={22} fill="#ffffff" color="#ffffff" aria-hidden="true" style={{ marginLeft: 2 }} />
                        </span>
                      </div>
                      <span
                        style={{
                          position: 'absolute',
                          left: 10,
                          bottom: 10,
                          padding: '4px 10px',
                          borderRadius: 999,
                          background: 'rgba(0, 0, 0, 0.82)',
                          border: `1px solid ${CAL.lineStrong}`,
                          color: CAL.inkSoft,
                          fontSize: 11.5,
                          fontWeight: 600,
                        }}
                      >
                        Tap to watch lesson
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Video Controls Row: Watch Lesson + Open on YouTube */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setShowVideoEmbed((v) => !v);
                  }}
                  style={{
                    flex: 1,
                    minWidth: 140,
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 10,
                    background: showVideoEmbed ? CAL.cardHover : CAL.soft,
                    border: `1px solid ${CAL.line}`,
                    color: CAL.ink,
                    fontSize: 13,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <Video size={14} color={CAL.dojoText} aria-hidden="true" />
                  {showVideoEmbed ? 'Hide Video' : 'Watch Lesson'}
                </button>

                <a
                  href={activeLesson.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => triggerHaptic('light')}
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 10,
                    background: CAL.soft,
                    border: `1px solid ${CAL.line}`,
                    color: CAL.inkSoft,
                    fontSize: 13,
                    fontWeight: 600,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    whiteSpace: 'nowrap',
                  }}
                >
                  Open on YouTube
                  <ExternalLink size={13} color={CAL.dojoText} aria-hidden="true" />
                </a>
              </div>

              {/* Refined "What This Builds Long-Term" Card with Crimson Left Accent Bar */}
              <div
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  padding: '11px 13px 11px 15px',
                  borderRadius: 12,
                  background: CAL.soft,
                  border: `1px solid ${CAL.line}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: 3,
                    background: '#ef4444',
                  }}
                />
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    color: '#f43f5e',
                    textTransform: 'uppercase',
                  }}
                >
                  What This Builds Long-Term
                </span>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.48, color: CAL.inkSoft }}>
                  {activeLesson.longTermBenefit}
                </p>
              </div>

              {/* 3 Self-Coach Cues with Numbered Circular Badges */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    color: CAL.mutedLabel,
                    textTransform: 'uppercase',
                  }}
                >
                  Self-Coach Cues
                </span>
                <ul
                  style={{
                    margin: 0,
                    padding: 0,
                    listStyle: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  {activeLesson.selfCoachCues.map((cue, idx) => (
                    <li
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: CAL.soft,
                        border: `1px solid ${CAL.line}`,
                        fontSize: 13,
                        lineHeight: 1.42,
                        color: CAL.ink,
                      }}
                    >
                      <span
                        className="mono"
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 999,
                          background: CAL.dojoSoft,
                          border: `1px solid ${CAL.dojoBorder}`,
                          color: CAL.dojoText,
                          fontSize: 11,
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {idx + 1}
                      </span>
                      <span style={{ paddingTop: 1 }}>{cue}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Primary Practice Drill + Mark Lesson Done CTA Row */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                  gap: 8,
                  paddingTop: 4,
                }}
              >
                <button
                  type="button"
                  onClick={() => handlePracticeDrill(activeLesson)}
                  style={{
                    minHeight: 48,
                    padding: '8px 10px',
                    borderRadius: 12,
                    background: '#ef4444',
                    color: '#ffffff',
                    fontSize: 13,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    textAlign: 'center',
                    lineHeight: 1.25,
                  }}
                >
                  <Swords size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
                  <span>
                    Practice Drill ({activeLesson.drillPreset.rounds}×{formatRoundDuration(activeLesson.drillPreset.workSec)})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleActiveLessonDone}
                  style={{
                    minHeight: 48,
                    padding: '8px 10px',
                    borderRadius: 12,
                    background: isActiveLessonDone ? CAL.okSoft : CAL.soft,
                    border: `1px solid ${isActiveLessonDone ? CAL.okBorder : CAL.lineStrong}`,
                    color: isActiveLessonDone ? CAL.ok : CAL.ink,
                    fontSize: 13,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    textAlign: 'center',
                    lineHeight: 1.25,
                  }}
                >
                  <Check size={15} strokeWidth={2.5} aria-hidden="true" style={{ flexShrink: 0 }} />
                  <span>{isActiveLessonDone ? 'Completed' : 'Mark Lesson Done'}</span>
                </button>
              </div>
            </section>

            {/* Curriculum Path Section */}
            <section style={cardStyle} aria-label="25-Day Curriculum Path">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    color: '#ef4444',
                  }}
                >
                  CURRICULUM PATH
                </span>
                <span className="mono" style={{ fontSize: 11.5, color: CAL.mutedLabel }}>
                  {completedCount}/{DOJO_CURRICULUM.length} complete
                </span>
              </div>

              {/* Track Filter Chips */}
              <div
                className="chip-scroll-strip"
                role="group"
                aria-label="Filter lessons by track"
                style={{ paddingRight: 8, maskImage: 'none', WebkitMaskImage: 'none', gap: 6 }}
              >
                {TRACK_FILTERS.map((f) => {
                  const selected = trackFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        triggerHaptic('light');
                        setTrackFilter(f.id);
                      }}
                      style={{
                        minHeight: 44,
                        padding: '0 14px',
                        borderRadius: 999,
                        background: selected ? CAL.dojoSoft : CAL.soft,
                        border: `1px solid ${selected ? CAL.dojoBorder : CAL.line}`,
                        color: selected ? CAL.dojoText : CAL.muted,
                        fontSize: 12.5,
                        fontWeight: selected ? 700 : 600,
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              {/* Progression List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {filteredCurriculum.map((lesson, idx) => {
                  const done = Boolean(completedMap[lesson.id]);
                  const isSelected = lesson.id === activeLesson.id;
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => handleSelectLesson(lesson)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        minHeight: 60,
                        padding: '10px 10px',
                        borderTop: idx === 0 || isSelected ? 'none' : `1px solid ${CAL.line}`,
                        border: isSelected ? `1px solid ${CAL.dojoBorder}` : undefined,
                        background: isSelected ? 'rgba(239, 68, 68, 0.09)' : 'transparent',
                        borderRadius: isSelected ? 12 : 0,
                        textAlign: 'left',
                        width: '100%',
                        transition: 'background-color 0.15s ease',
                      }}
                    >
                      <span
                        className="mono"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 9,
                          background: done ? CAL.okSoft : isSelected ? CAL.dojoSoft : CAL.surface,
                          border: `1px solid ${done ? CAL.okBorder : isSelected ? CAL.dojoBorder : CAL.line}`,
                          color: done ? CAL.ok : isSelected ? CAL.dojoText : CAL.inkSoft,
                          fontSize: 11.5,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {String(lesson.day).padStart(2, '0')}
                      </span>

                      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <span
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            flexWrap: 'wrap',
                          }}
                        >
                          <span
                            style={{
                              fontSize: 14,
                              fontWeight: 700,
                              color: isSelected ? '#ffffff' : CAL.ink,
                            }}
                          >
                            {lesson.topic}
                          </span>
                          <span
                            className="mono"
                            style={{
                              fontSize: 10.5,
                              color: isSelected ? CAL.dojoText : CAL.muted,
                            }}
                          >
                            {DOJO_TRACK_LABELS[lesson.track]} · {lesson.drillPreset.rounds}×{formatRoundDuration(lesson.drillPreset.workSec)}
                          </span>
                        </span>
                        <span
                          style={{
                            fontSize: 12,
                            color: CAL.muted,
                            lineHeight: 1.35,
                            overflow: 'hidden',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                          }}
                        >
                          {lesson.longTermBenefit}
                        </span>
                      </span>

                      {done ? (
                        <span
                          aria-label="Lesson completed"
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: '50%',
                            background: CAL.ok,
                            color: '#06281c',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <Check size={14} strokeWidth={2.8} aria-hidden="true" />
                        </span>
                      ) : (
                        <ChevronRight size={16} color={isSelected ? CAL.dojoText : CAL.muted} aria-hidden="true" style={{ flexShrink: 0 }} />
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* ================================================================
            TAB 2: TIMER (Lock-Proof Wall-Clock Combat Round Timer)
           ================================================================ */}
        {tab === 'timer' && (
          <>
            {/* Hero Combat Round Stage */}
            <div
              style={{
                ...cardStyle,
                padding: 15,
                background: CAL.card,
                borderColor: phase === 'work' ? CAL.dojoBorder : CAL.okBorder,
              }}
            >
              {loadedDrillTag && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    alignSelf: 'flex-start',
                    gap: 6,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: CAL.dojoSoft,
                    border: `1px solid ${CAL.dojoBorder}`,
                    color: CAL.dojoText,
                    fontSize: 11.5,
                    fontWeight: 600,
                  }}
                >
                  Drill loaded: {loadedDrillTag}
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <Swords
                    size={17}
                    color={phase === 'work' ? CAL.dojo : CAL.ok}
                    aria-hidden="true"
                  />
                  <span style={{ fontWeight: 700, fontSize: 15.5, color: CAL.ink, fontVariantNumeric: 'tabular-nums' }}>
                    Round {currentRound}/{totalRounds}
                  </span>
                  <span
                    className="mono"
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      letterSpacing: '0.05em',
                      padding: '3px 9px',
                      borderRadius: 999,
                      background: phase === 'work' ? CAL.dojoSoft : CAL.okSoft,
                      border: `1px solid ${phase === 'work' ? CAL.dojoBorder : CAL.okBorder}`,
                      color: phase === 'work' ? CAL.dojoText : CAL.ok,
                    }}
                  >
                    {phase === 'work' ? 'WORK' : 'REST'}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    aria-pressed={voiceEnabled}
                    onClick={toggleVoice}
                    aria-label={voiceEnabled ? 'Voice callouts on' : 'Voice callouts off'}
                    style={{
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 10,
                      background: voiceEnabled ? CAL.dojo : CAL.soft,
                      border: `1px solid ${voiceEnabled ? CAL.dojo : CAL.lineStrong}`,
                      color: voiceEnabled ? '#ffffff' : CAL.inkSoft,
                      fontSize: 12.5,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    {voiceEnabled ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
                    Voice
                  </button>
                  <button
                    type="button"
                    aria-label="Test boxing bell"
                    title="Test boxing bell"
                    onClick={() => {
                      triggerHaptic('light');
                      playBoxingBell(true);
                    }}
                    style={{
                      width: 44,
                      height: 44,
                      minWidth: 44,
                      minHeight: 44,
                      borderRadius: 10,
                      background: CAL.soft,
                      border: `1px solid ${CAL.lineStrong}`,
                      color: CAL.inkSoft,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Volume2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Glove-friendly tap-to-pause/resume timer stage */}
              <button
                type="button"
                onClick={toggleBell}
                aria-label={running ? 'Tap timer to pause round' : 'Tap timer to start or resume round'}
                style={{
                  width: '100%',
                  minHeight: running ? 164 : 132,
                  padding: '16px 10px',
                  borderRadius: 14,
                  background: '#000000',
                  border: `1px solid ${
                    running
                      ? phase === 'work'
                        ? CAL.dojoBorder
                        : CAL.okBorder
                      : CAL.line
                  }`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  transition: 'background-color 0.16s ease, border-color 0.16s ease, min-height 0.16s ease',
                }}
              >
                <div
                  className="mono"
                  style={{
                    fontSize: running ? 'clamp(3.35rem, 15vw, 4.5rem)' : 'clamp(2.5rem, 12vw, 3.5rem)',
                    fontWeight: 800,
                    lineHeight: 1.0,
                    letterSpacing: '-0.03em',
                    color: phase === 'work' ? '#ef4444' : CAL.ok,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {mm}:{ss}
                </div>
                <span style={{ fontSize: 12, color: CAL.muted, fontWeight: 600 }}>
                  {running
                    ? 'Tap anywhere here to pause'
                    : timeLeft === 0
                      ? 'Session complete — tap to restart'
                      : 'Tap timer or button to ring bell'}
                </span>
              </button>

              {/* Live Combo Coach Module */}
              <div
                style={{
                  padding: 12,
                  borderRadius: 14,
                  background: CAL.soft,
                  border: `1px solid ${coachEnabled && running && phase === 'work' ? CAL.dojoBorder : CAL.line}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  minWidth: 0,
                }}
              >
                {/* Coach Header: Label + Combos Thrown + Coach On/Off Toggle */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flexWrap: 'wrap' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 10.5,
                        fontWeight: 800,
                        letterSpacing: '0.08em',
                        color: coachEnabled ? '#ef4444' : CAL.mutedLabel,
                        textTransform: 'uppercase',
                      }}
                    >
                      <Zap size={13} aria-hidden="true" />
                      Combo Coach
                    </span>
                    <span
                      className="mono"
                      aria-live="polite"
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: '#000000',
                        border: `1px solid ${combosThrown > 0 ? CAL.dojoBorder : CAL.line}`,
                        color: combosThrown > 0 ? CAL.dojoText : CAL.muted,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {combosThrown} {combosThrown === 1 ? 'combo' : 'combos'}
                    </span>
                  </div>

                  <button
                    type="button"
                    aria-pressed={coachEnabled}
                    onClick={toggleCoach}
                    style={{
                      minHeight: 44,
                      padding: '0 13px',
                      borderRadius: 10,
                      background: coachEnabled ? CAL.dojo : '#000000',
                      border: `1px solid ${coachEnabled ? CAL.dojo : CAL.lineStrong}`,
                      color: coachEnabled ? '#ffffff' : CAL.muted,
                      fontSize: 12.5,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {coachEnabled ? 'Coach On' : 'Coach Off'}
                  </button>
                </div>

                {coachEnabled ? (
                  <>
                    {/* Style Pills: Boxing | Kickboxing | Defense */}
                    <div
                      role="group"
                      aria-label="Combo callout style"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: 6,
                      }}
                    >
                      {COMBO_STYLES.map((cs) => {
                        const selected = comboStyle === cs.id;
                        return (
                          <button
                            key={cs.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => selectComboStyle(cs.id)}
                            style={{
                              minHeight: 44,
                              padding: '0 6px',
                              borderRadius: 10,
                              background: selected ? CAL.dojoSoft : '#000000',
                              border: `1px solid ${selected ? CAL.dojoBorder : CAL.line}`,
                              color: selected ? CAL.dojoText : CAL.muted,
                              fontSize: 12.5,
                              fontWeight: selected ? 700 : 600,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {cs.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Pace Selector: Steady 5s | Fight 3.5s | Blitz 2.2s */}
                    <div
                      role="group"
                      aria-label="Combo callout pace"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: 6,
                      }}
                    >
                      {COMBO_PACES.map((pace) => {
                        const selected = comboPace === pace.id;
                        return (
                          <button
                            key={pace.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => selectComboPace(pace.id)}
                            className="mono"
                            style={{
                              minHeight: 44,
                              padding: '0 6px',
                              borderRadius: 10,
                              background: selected ? CAL.dojoSoft : '#000000',
                              border: `1px solid ${selected ? CAL.dojoBorder : CAL.line}`,
                              color: selected ? CAL.dojoText : CAL.muted,
                              fontSize: 11.5,
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {pace.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* High-Contrast Pitch-Black OLED Live Callout Stage */}
                    <div
                      aria-live="polite"
                      style={{
                        padding: '16px 12px 12px',
                        borderRadius: 12,
                        background: calloutFlash ? 'rgba(239, 68, 68, 0.14)' : '#000000',
                        border: `1px solid ${
                          phase === 'rest'
                            ? CAL.okBorder
                            : calloutFlash
                              ? '#ef4444'
                              : running
                                ? CAL.dojoBorder
                                : CAL.lineStrong
                        }`,
                        boxShadow: calloutFlash
                          ? '0 0 0 1px rgba(239, 68, 68, 0.45), inset 0 0 28px rgba(239, 68, 68, 0.22)'
                          : 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        gap: 8,
                        transition: 'background-color 0.24s ease, border-color 0.24s ease, box-shadow 0.24s ease',
                        minWidth: 0,
                      }}
                    >
                      <div
                        className="mono"
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          letterSpacing: '0.08em',
                          color: phase === 'rest' ? CAL.ok : running ? '#ef4444' : CAL.mutedLabel,
                          textTransform: 'uppercase',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {phase === 'rest'
                          ? 'Recovery Breath'
                          : running
                            ? `Live · ${activeStyleLabel} · ${activePaceLabel}`
                            : `Ready · ${activeStyleLabel} · ${activePaceLabel}`}
                      </div>

                      {phase === 'work' ? (
                        <>
                          <div
                            className="mono"
                            style={{
                              fontSize: 'clamp(1.45rem, 6.4vw, 2.25rem)',
                              fontWeight: 900,
                              lineHeight: 1.15,
                              letterSpacing: '0.03em',
                              color: calloutFlash ? '#fecaca' : '#ffffff',
                              fontVariantNumeric: 'tabular-nums',
                              wordBreak: 'break-word',
                              maxWidth: '100%',
                              transition: 'color 0.2s ease',
                            }}
                          >
                            {currentCombo.code}
                          </div>
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: CAL.inkSoft,
                              lineHeight: 1.35,
                              maxWidth: '100%',
                            }}
                          >
                            {currentCombo.breakdown}
                          </div>
                        </>
                      ) : (
                        <>
                          <div
                            className="mono"
                            style={{
                              fontSize: 'clamp(1.35rem, 5.8vw, 1.9rem)',
                              fontWeight: 800,
                              lineHeight: 1.15,
                              letterSpacing: '0.04em',
                              color: CAL.ok,
                            }}
                          >
                            BREATHE &amp; RESET
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: CAL.inkSoft, lineHeight: 1.35 }}>
                            Hands loose — double inhale nose, long exhale
                          </div>
                        </>
                      )}

                      {phase === 'work' && (
                        <button
                          type="button"
                          onClick={handleNextCombo}
                          style={{
                            width: '100%',
                            minHeight: 46,
                            marginTop: 4,
                            padding: '0 14px',
                            borderRadius: 10,
                            background: CAL.soft,
                            border: `1px solid ${CAL.dojoBorder}`,
                            color: CAL.ink,
                            fontSize: 13,
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 7,
                          }}
                        >
                          <SkipForward size={15} color="#ef4444" aria-hidden="true" />
                          Next Combo
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 12.5, color: CAL.muted, lineHeight: 1.4 }}>
                    Combo callouts paused. Toggle Coach On for live voice &amp; OLED strike callouts.
                  </div>
                )}
              </div>

              {/* Single-Row Preset Pills */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                {ROUND_PRESETS.map((pr) => {
                  const isSelected = totalRounds === pr.rounds && workSecs === pr.work && restSecs === pr.rest;
                  return (
                    <button
                      key={pr.label}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => applyPreset(pr.rounds, pr.work, pr.rest)}
                      className="mono"
                      style={{
                        minHeight: 44,
                        borderRadius: 10,
                        background: isSelected ? CAL.dojoSoft : CAL.soft,
                        border: `1px solid ${isSelected ? CAL.dojoBorder : CAL.line}`,
                        color: isSelected ? CAL.dojoText : CAL.muted,
                        fontSize: 12.5,
                        fontWeight: 700,
                      }}
                    >
                      {pr.label}
                    </button>
                  );
                })}
              </div>

              {/* Non-Snapping Numeric Draft Inputs */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: CAL.mutedLabel }}>Rounds</span>
                  <input
                    type="number"
                    className="mono"
                    style={inputStyle}
                    value={roundsDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRoundsDraft(val);
                      const parsed = parseInt(val, 10);
                      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 20) {
                        setTotalRounds(parsed);
                        persistTimer({ ...timerRef.current, totalRounds: parsed });
                      }
                    }}
                    onBlur={() => commitRounds(roundsDraft)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: CAL.mutedLabel }}>Work (s)</span>
                  <input
                    type="number"
                    className="mono"
                    style={inputStyle}
                    value={workDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWorkDraft(val);
                      const parsed = parseInt(val, 10);
                      if (Number.isFinite(parsed) && parsed >= 20 && parsed <= 600) {
                        setWorkSecs(parsed);
                        if (!running && phase === 'work') {
                          setTimeLeft(parsed);
                          persistTimer({ ...timerRef.current, workSecs: parsed, pausedRemainingSecs: parsed });
                        } else {
                          persistTimer({ ...timerRef.current, workSecs: parsed });
                        }
                      }
                    }}
                    onBlur={() => commitWork(workDraft)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: CAL.mutedLabel }}>Rest (s)</span>
                  <input
                    type="number"
                    className="mono"
                    style={inputStyle}
                    value={restDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRestDraft(val);
                      const parsed = parseInt(val, 10);
                      if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 300) {
                        setRestSecs(parsed);
                        if (!running && phase === 'rest') {
                          setTimeLeft(parsed);
                          persistTimer({ ...timerRef.current, restSecs: parsed, pausedRemainingSecs: parsed });
                        } else {
                          persistTimer({ ...timerRef.current, restSecs: parsed });
                        }
                      }
                    }}
                    onBlur={() => commitRest(restDraft)}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={toggleBell}
                  style={{
                    flex: 1,
                    minHeight: 56,
                    borderRadius: 12,
                    background: '#ef4444',
                    color: '#ffffff',
                    fontSize: 15,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  {running ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
                  {running ? 'Pause Bell' : timeLeft === 0 ? 'Restart & Ring Bell' : 'Ring Bell & Start'}
                </button>
                <button
                  type="button"
                  aria-label="Reset round timer"
                  onClick={() => applyPreset(totalRounds, workSecs, restSecs)}
                  style={{
                    minHeight: 56,
                    minWidth: 56,
                    borderRadius: 12,
                    background: CAL.soft,
                    border: `1px solid ${CAL.lineStrong}`,
                    color: CAL.ink,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <RotateCcw size={20} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Collapsible + Log Session Drawer */}
            <div style={cardStyle}>
              <button
                type="button"
                aria-expanded={showLogForm}
                onClick={() => {
                  triggerHaptic('light');
                  setShowLogForm((v) => !v);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  minHeight: 44,
                  padding: '6px 0',
                  color: CAL.ink,
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Plus size={15} color={CAL.dojoText} aria-hidden="true" />
                  <span>Log Training Session</span>
                </span>
                {showLogForm ? <ChevronUp size={16} color={CAL.muted} aria-hidden="true" /> : <ChevronDown size={16} color={CAL.muted} aria-hidden="true" />}
              </button>

              {showLogForm && (
                <form
                  onSubmit={logSession}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    paddingTop: 10,
                    borderTop: `1px solid ${CAL.line}`,
                  }}
                >
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: CAL.mutedLabel }}>Style</span>
                      <input
                        style={inputStyle}
                        placeholder="Boxing, Muay Thai"
                        value={style}
                        onChange={(e) => setStyle(e.target.value)}
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: CAL.mutedLabel }}>Drill Focus</span>
                      <input
                        style={inputStyle}
                        placeholder="Footwork, defense"
                        value={focus}
                        onChange={(e) => setFocus(e.target.value)}
                      />
                    </label>
                  </div>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: CAL.mutedLabel }}>Form Cues / Notes</span>
                    <input
                      style={inputStyle}
                      placeholder="What felt sharp today?"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </label>
                  <button
                    type="submit"
                    style={{
                      minHeight: 46,
                      borderRadius: 11,
                      background: '#ef4444',
                      color: '#ffffff',
                      fontSize: 13.5,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <Plus size={15} aria-hidden="true" />
                    Log Dojo Session ({totalRounds}×{formatRoundDuration(workSecs)} · {totalMinutesEstimate}m)
                  </button>
                </form>
              )}
            </div>

            {/* Session History */}
            {state.dojoSessions.length === 0 ? (
              <div
                style={{
                  ...cardStyle,
                  alignItems: 'center',
                  textAlign: 'center',
                  padding: '22px 16px',
                  color: CAL.muted,
                  fontSize: 13,
                }}
              >
                <Swords size={22} color={CAL.dojo} aria-hidden="true" />
                <div>No dojo rounds logged yet. Ring the bell for 3 crisp shadowboxing rounds.</div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setShowLogForm(true);
                  }}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 10,
                    background: '#ef4444',
                    color: '#ffffff',
                    fontSize: 13,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Plus size={15} aria-hidden="true" /> Log Session
                </button>
              </div>
            ) : (
              <div style={cardStyle}>
                <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.09em', color: CAL.mutedLabel }}>
                  RECENT DOJO SESSIONS
                </span>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {state.dojoSessions.map((s, idx) => (
                    <div
                      key={s.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '10px 0',
                        borderTop: idx === 0 ? 'none' : `1px solid ${CAL.line}`,
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 14, fontWeight: 600, color: CAL.ink }}>{s.style}</span>
                          <span
                            className="mono"
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: 999,
                              background: CAL.dojoSoft,
                              color: CAL.dojoText,
                            }}
                          >
                            {s.rounds}×{formatRoundDuration(s.roundSeconds)}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
                          <span className="mono" style={{ fontSize: 11.5, color: CAL.mutedLabel }}>
                            {s.date}
                          </span>
                          <span style={{ fontSize: 12, color: CAL.inkSoft }}>{s.focus}</span>
                        </div>
                        {s.notes && (
                          <div style={{ fontSize: 12, color: CAL.muted, marginTop: 3 }}>{s.notes}</div>
                        )}
                      </div>

                      <button
                        type="button"
                        className="cal-icon-quiet"
                        aria-label={`Delete ${s.style} session`}
                        style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
                        onClick={() => {
                          triggerHaptic('light');
                          updateState((prev) => ({
                            ...prev,
                            dojoSessions: prev.dojoSessions.filter((x) => x.id !== s.id),
                          }));
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* ================================================================
            TAB 3: KICK-UP PROGRESSION
           ================================================================ */}
        {tab === 'kickup' && (
          <>
            <div
              style={{
                ...cardStyle,
                padding: 15,
                background: CAL.card,
                borderColor: kuPct === 100 ? CAL.okBorder : CAL.dojoBorder,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.09em', color: '#ef4444' }}>
                    AGILITY &amp; SNAP DRILLS
                  </div>
                  <h3 style={{ margin: '2px 0 0', fontSize: 17, fontWeight: 700, color: CAL.ink }}>
                    Kick-Up Progression
                  </h3>
                </div>
                <span
                  className="mono"
                  style={{
                    padding: '4px 10px',
                    borderRadius: 999,
                    fontWeight: 700,
                    fontSize: 13,
                    background: kuPct === 100 ? CAL.okSoft : CAL.dojoSoft,
                    border: `1px solid ${kuPct === 100 ? CAL.okBorder : CAL.dojoBorder}`,
                    color: kuPct === 100 ? CAL.ok : CAL.dojoText,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {kuPct}%
                </span>
              </div>

              <p style={{ margin: 0, fontSize: 13, color: CAL.inkSoft, lineHeight: 1.45 }}>
                Practice in short 10 to 15 minute mobility and snap sessions spread across weeks rather than one marathon block.
              </p>

              {/* Progress Track */}
              <div
                style={{
                  width: '100%',
                  height: 6,
                  borderRadius: 999,
                  background: CAL.soft,
                  border: `1px solid ${CAL.line}`,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${kuPct}%`,
                    height: '100%',
                    borderRadius: 999,
                    background: kuPct === 100 ? CAL.ok : '#ef4444',
                    transition: 'width 0.25s ease',
                  }}
                />
              </div>

              <form
                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = newMilestoneTitle.trim();
                  if (!trimmed) return;
                  triggerHaptic('medium');
                  addKickUpMilestone(trimmed);
                  setNewMilestoneTitle('');
                }}
              >
                <input
                  style={{ ...inputStyle, flex: 1, minWidth: 0 }}
                  aria-label="New kick-up milestone"
                  placeholder="Add milestone (e.g. 20s bridge hold, 3 clean kip-ups)"
                  value={newMilestoneTitle}
                  onChange={(e) => setNewMilestoneTitle(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={!newMilestoneTitle.trim()}
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 10,
                    background: newMilestoneTitle.trim() ? '#ef4444' : CAL.soft,
                    border: `1px solid ${newMilestoneTitle.trim() ? 'transparent' : CAL.line}`,
                    color: newMilestoneTitle.trim() ? '#ffffff' : CAL.muted,
                    fontSize: 13,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    flexShrink: 0,
                  }}
                >
                  <Plus size={14} aria-hidden="true" /> Add
                </button>
              </form>
            </div>

            {state.kickUpMilestones.length === 0 ? (
              <div
                style={{
                  ...cardStyle,
                  alignItems: 'center',
                  textAlign: 'center',
                  padding: '22px 16px',
                  color: CAL.muted,
                  fontSize: 13,
                }}
              >
                <Swords size={22} color={CAL.dojo} aria-hidden="true" />
                <div>
                  No kick-up milestones yet. Add your first drill target above (e.g. neck bridge, hip snap, or 3 clean kick-ups).
                </div>
              </div>
            ) : (
              <div style={cardStyle}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.09em', color: CAL.mutedLabel }}>
                    MILESTONES
                  </span>
                  <span className="mono" style={{ fontSize: 11.5, color: CAL.mutedLabel }}>
                    {kuDone}/{state.kickUpMilestones.length} done
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {state.kickUpMilestones.map((m, idx) => (
                    <div
                      key={m.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 0',
                        borderTop: idx === 0 ? 'none' : `1px solid ${CAL.line}`,
                        opacity: m.done ? 0.56 : 1,
                        transition: 'opacity 0.15s ease',
                      }}
                    >
                      <button
                        type="button"
                        aria-label={`Toggle milestone ${m.title}`}
                        onClick={() => {
                          if (!m.done) {
                            triggerHaptic('success');
                            playWarmChime(state.settings.soundEnabled);
                          } else {
                            triggerHaptic('light');
                          }
                          toggleKickUpMilestone(m.id);
                        }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          minHeight: 44,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 11,
                          padding: '6px 0',
                          textAlign: 'left',
                        }}
                      >
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: '50%',
                            background: m.done ? CAL.ok : 'transparent',
                            border: `1.5px solid ${m.done ? CAL.ok : CAL.dojoBorder}`,
                            color: '#06281c',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {m.done && <Check size={14} strokeWidth={2.8} aria-hidden="true" />}
                        </span>
                        <span
                          style={{
                            fontSize: 14,
                            fontWeight: 600,
                            color: m.done ? CAL.muted : CAL.ink,
                            textDecoration: m.done ? 'line-through' : 'none',
                            wordBreak: 'break-word',
                          }}
                        >
                          {m.title}
                        </span>
                      </button>

                      <button
                        type="button"
                        className="cal-icon-quiet"
                        aria-label={`Delete milestone ${m.title}`}
                        style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
                        onClick={() => {
                          triggerHaptic('light');
                          deleteKickUpMilestone(m.id);
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
