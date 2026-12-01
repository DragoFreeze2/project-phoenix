import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Swords,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import { clampNumber, newId } from '../../utils/safety';
import { playBoxingBell, playWarmChime, playWarningClapper } from '../../utils/sound';

type DojoTab = 'rounds' | 'kickup';
type ComboStyleId = 'boxing' | 'muay-thai' | 'kicks';

const DOJO_TIMER_STORAGE_KEY = 'phoenix_dojo_timer_v1';

const DOJO_TABS: Array<{ id: DojoTab; label: string }> = [
  { id: 'rounds', label: 'Combat Rounds' },
  { id: 'kickup', label: 'Kick-Up' },
];

const COMBO_STYLES: Array<{ id: ComboStyleId; label: string; sessionStyle: string }> = [
  { id: 'boxing', label: 'Boxing', sessionStyle: 'Boxing' },
  { id: 'muay-thai', label: 'Muay Thai', sessionStyle: 'Kickboxing / Muay Thai' },
  { id: 'kicks', label: 'Kicks', sessionStyle: 'Kicks & Footwork' },
];

const COMBOS_BY_STYLE: Record<ComboStyleId, string[]> = {
  boxing: [
    '1 – 2 (Jab, Cross)',
    '1 – 1 – 2 (Double Jab, Cross)',
    '1 – 2 – 3 (Jab, Cross, Lead Hook)',
    '1 – 2 – Slip Right – 2',
    '1 – 2 – 3 – Roll Under – 2',
    'Jab to Body – Cross to Head – Pivot Out',
    '1 – 2 – 5 – 2 (Uppercut Finish)',
    'Check Hook + Angle Step',
  ],
  'muay-thai': [
    'Jab – Cross – Switch Left Kick',
    '1 – 2 – 3 – Right Low Kick',
    'Teep Fake – Cross – Lead Elbow',
    'Jab – Inside Leg Kick – Cross – Hook',
    'Catch Kick – Sweep Angle – Right Knee',
    '1 – 2 – Clinch Entry – Double Knee',
    'Check Low Kick – Counter Cross – Left Hook',
    'Double Teep – Step In – 3 – 2 – Roundhouse',
  ],
  kicks: [
    'Lead Teep – Rear Push Kick – Angle Out',
    'Switch Roundhouse – Step Back – Side Kick',
    'Inside Low Kick – Outside Calf Kick',
    'Fake Low Kick – High Roundhouse',
    'Lead Hook Kick – Spin Back Kick',
    'Jab – Question Mark Kick',
    'Pendulum Step – Lead Side Kick – Cross',
    'Double Rear Roundhouse (Low to Body)',
  ],
};

const ROUND_PRESETS = [
  { label: '5×3m', rounds: 5, work: 180, rest: 60 },
  { label: '8×2m', rounds: 8, work: 120, rest: 30 },
  { label: '3×2m', rounds: 3, work: 120, rest: 45 },
];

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
  voiceEnabled: boolean;
  lastSpokenSlot: number;
  warnedRound: number;
}

interface TimerProgress {
  currentRound: number;
  phase: 'work' | 'rest';
  running: boolean;
  phaseStartedAt: number | null;
  pausedRemainingSecs: number;
  timeLeft: number;
  comboIdx: number;
  lastSpokenSlot: number;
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

function speakComboCallout(text: string, enabled: boolean) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
    const spoken = text
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/[–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!spoken) return;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(spoken);
    utter.rate = 1.05;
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
    | 'comboStyle'
    | 'comboIdx'
    | 'lastSpokenSlot'
    | 'warnedRound'
  >,
  now: number
): TimerProgress {
  const combos = COMBOS_BY_STYLE[state.comboStyle];
  if (!state.running || state.phaseStartedAt === null) {
    const clampedLeft = Math.max(0, Math.ceil(state.pausedRemainingSecs));
    return {
      currentRound: state.currentRound,
      phase: state.phase,
      running: false,
      phaseStartedAt: null,
      pausedRemainingSecs: clampedLeft,
      timeLeft: clampedLeft,
      comboIdx: state.comboIdx % combos.length,
      lastSpokenSlot: state.lastSpokenSlot,
      warnedRound: state.warnedRound,
      bellCrossings: 0,
      completedSession: false,
    };
  }

  let currentRound = state.currentRound;
  let phase = state.phase;
  let phaseStartedAt = state.phaseStartedAt;
  let comboIdx = state.comboIdx % combos.length;
  let lastSpokenSlot = state.lastSpokenSlot;
  let warnedRound = state.warnedRound;
  let bellCrossings = 0;

  while (true) {
    const phaseDurationMs = (phase === 'work' ? state.workSecs : state.restSecs) * 1000;
    const elapsedMs = Math.max(0, now - phaseStartedAt);
    if (elapsedMs < phaseDurationMs) {
      const remainingSecs = Math.max(1, Math.ceil((phaseDurationMs - elapsedMs) / 1000));
      let nextComboIdx = comboIdx;
      if (phase === 'work') {
        const slot = Math.floor(elapsedMs / 15000);
        if (bellCrossings > 0) {
          lastSpokenSlot = -1;
        }
        if (slot > lastSpokenSlot) {
          nextComboIdx = (comboIdx + 1) % combos.length;
        }
      } else {
        lastSpokenSlot = -1;
      }
      return {
        currentRound,
        phase,
        running: true,
        phaseStartedAt,
        pausedRemainingSecs: remainingSecs,
        timeLeft: remainingSecs,
        comboIdx: nextComboIdx,
        lastSpokenSlot,
        warnedRound,
        bellCrossings,
        completedSession: false,
      };
    }

    // Phase boundary elapsed
    bellCrossings += 1;
    phaseStartedAt += phaseDurationMs;
    lastSpokenSlot = -1;

    if (phase === 'work') {
      if (currentRound >= state.totalRounds) {
        return {
          currentRound,
          phase: 'work',
          running: false,
          phaseStartedAt: null,
          pausedRemainingSecs: 0,
          timeLeft: 0,
          comboIdx,
          lastSpokenSlot: -1,
          warnedRound: -1,
          bellCrossings,
          completedSession: true,
        };
      }
      phase = 'rest';
    } else {
      currentRound += 1;
      phase = 'work';
      comboIdx = (comboIdx + 1) % combos.length;
    }
  }
}

function loadInitialDojoTimer(): PersistedDojoTimer & { initialCompleted: boolean; initialBellCrossings: number } {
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
    voiceEnabled: true,
    lastSpokenSlot: -1,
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
    const comboStyle: ComboStyleId =
      parsed.comboStyle === 'boxing' || parsed.comboStyle === 'muay-thai' || parsed.comboStyle === 'kicks'
        ? parsed.comboStyle
        : 'boxing';
    const base: PersistedDojoTimer = {
      totalRounds,
      workSecs,
      restSecs,
      currentRound: clampNumber(Number(parsed.currentRound), 1, totalRounds, 1),
      phase: parsed.phase === 'rest' ? 'rest' : 'work',
      running: Boolean(parsed.running),
      phaseStartedAt: typeof parsed.phaseStartedAt === 'number' && Number.isFinite(parsed.phaseStartedAt)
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
        ? Math.max(0, Math.floor(Number(parsed.comboIdx))) % COMBOS_BY_STYLE[comboStyle].length
        : 0,
      voiceEnabled: parsed.voiceEnabled !== false,
      lastSpokenSlot: typeof parsed.lastSpokenSlot === 'number' ? parsed.lastSpokenSlot : -1,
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
      comboIdx: resolved.comboIdx,
      lastSpokenSlot: resolved.lastSpokenSlot,
      warnedRound: resolved.warnedRound,
      initialCompleted: resolved.completedSession,
      initialBellCrossings: resolved.bellCrossings,
    };
  } catch {
    return { ...defaults, initialCompleted: false, initialBellCrossings: 0 };
  }
}

export const DojoPanel: React.FC = () => {
  const {
    state,
    todayKey,
    updateState,
    addKickUpMilestone,
    deleteKickUpMilestone,
    toggleKickUpMilestone,
  } = usePhoenix();
  const [tab, setTab] = useState<DojoTab>('rounds');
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
  const [voiceEnabled, setVoiceEnabled] = useState(initialTimer.voiceEnabled);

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
    voiceEnabled: initialTimer.voiceEnabled,
    lastSpokenSlot: initialTimer.lastSpokenSlot,
    warnedRound: initialTimer.warnedRound,
  });

  const soundEnabledRef = useRef(state.settings.soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = state.settings.soundEnabled;
  }, [state.settings.soundEnabled]);

  const persistTimer = useCallback((next: PersistedDojoTimer) => {
    timerRef.current = next;
    try {
      localStorage.setItem(DOJO_TIMER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  // Ring a single catch-up bell if a phase boundary passed while closed/backgrounded
  const mountBellRef = useRef(false);
  useEffect(() => {
    if (mountBellRef.current) return;
    mountBellRef.current = true;
    if (initialTimer.initialBellCrossings > 0) {
      playBoxingBell(soundEnabledRef.current);
    }
  }, [initialTimer.initialBellCrossings]);

  const openPrefilledSessionLog = useCallback((roundsCount: number, workDurationSecs: number, activeStyle: ComboStyleId) => {
    const styleLabel = COMBO_STYLES.find((s) => s.id === activeStyle)?.sessionStyle ?? 'Boxing';
    const totalWorkMins = Math.max(1, Math.round((roundsCount * workDurationSecs) / 60));
    setStyle(styleLabel);
    setFocus(`${roundsCount}×${formatRoundDuration(workDurationSecs)} (${totalWorkMins}m work)`);
    setShowLogForm(true);
  }, []);

  const syncFromWallClock = useCallback(() => {
    const cur = timerRef.current;
    if (!cur.running || cur.phaseStartedAt === null) return;

    const now = Date.now();
    const resolved = advanceWallClockState(cur, now);
    const soundOn = soundEnabledRef.current;

    if (resolved.bellCrossings > 0) {
      playBoxingBell(soundOn);
    }

    if (resolved.completedSession) {
      const nextPersisted: PersistedDojoTimer = {
        ...cur,
        currentRound: resolved.currentRound,
        phase: 'work',
        running: false,
        phaseStartedAt: null,
        pausedRemainingSecs: 0,
        comboIdx: resolved.comboIdx,
        lastSpokenSlot: -1,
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
    if (resolved.phase === 'work' && resolved.timeLeft <= 10 && resolved.timeLeft > 0 && warnedRound !== resolved.currentRound) {
      warnedRound = resolved.currentRound;
      playWarningClapper(soundOn);
    }

    // Combo callouts during work: at round start (elapsed ~0s) and every 15s
    let lastSpokenSlot = resolved.lastSpokenSlot;
    let nextComboIdx = resolved.comboIdx;
    if (resolved.phase === 'work' && resolved.phaseStartedAt !== null) {
      const elapsedMs = Math.max(0, now - resolved.phaseStartedAt);
      const slot = Math.floor(elapsedMs / 15000);
      if (slot > cur.lastSpokenSlot || resolved.bellCrossings > 0) {
        lastSpokenSlot = slot;
        const list = COMBOS_BY_STYLE[cur.comboStyle];
        nextComboIdx = resolved.comboIdx % list.length;
        speakComboCallout(list[nextComboIdx], cur.voiceEnabled);
      }
    } else {
      lastSpokenSlot = -1;
    }

    const nextPersisted: PersistedDojoTimer = {
      ...cur,
      currentRound: resolved.currentRound,
      phase: resolved.phase,
      running: true,
      phaseStartedAt: resolved.phaseStartedAt,
      pausedRemainingSecs: resolved.timeLeft,
      comboIdx: nextComboIdx,
      lastSpokenSlot,
      warnedRound,
    };
    persistTimer(nextPersisted);

    setCurrentRound(resolved.currentRound);
    setPhase(resolved.phase);
    setTimeLeft(resolved.timeLeft);
    setComboIdx(nextComboIdx);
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
    setTab((prev) => (prev === 'rounds' ? 'kickup' : 'rounds'));
  };

  const applyPreset = (rounds: number, work: number, rest: number) => {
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
      lastSpokenSlot: -1,
      warnedRound: -1,
    });
  };

  const selectComboStyle = (nextStyle: ComboStyleId) => {
    setComboStyle(nextStyle);
    setComboIdx(0);
    const label = COMBO_STYLES.find((s) => s.id === nextStyle)?.sessionStyle ?? 'Boxing';
    setStyle(label);
    persistTimer({
      ...timerRef.current,
      comboStyle: nextStyle,
      comboIdx: 0,
    });
    if (running && phase === 'work') {
      speakComboCallout(COMBOS_BY_STYLE[nextStyle][0], voiceEnabled);
    }
  };

  const toggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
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
      }

      playBoxingBell(state.settings.soundEnabled);
      const currentSlot = nextPhase === 'work' ? Math.floor(alreadyElapsedMs / 15000) : -1;
      if (nextPhase === 'work') {
        const list = COMBOS_BY_STYLE[cur.comboStyle];
        speakComboCallout(list[cur.comboIdx % list.length], cur.voiceEnabled);
      }

      persistTimer({
        ...cur,
        currentRound: nextRound,
        phase: nextPhase,
        running: true,
        phaseStartedAt,
        pausedRemainingSecs: nextLeft,
        lastSpokenSlot: currentSlot,
        warnedRound: restarting ? -1 : cur.warnedRound,
      });
      setRunning(true);
      return;
    }

    // Pause: snapshot exact remaining seconds from wall clock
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

  const activeCombos = COMBOS_BY_STYLE[comboStyle];
  const currentComboText = activeCombos[comboIdx % activeCombos.length];
  const mm = String(Math.floor(timeLeft / 60)).padStart(2, '0');
  const ss = String(timeLeft % 60).padStart(2, '0');
  const totalMinutesEstimate = Math.max(1, Math.round((totalRounds * workSecs) / 60));
  const kuDone = state.kickUpMilestones.filter((m) => m.done).length;
  const kuPct = Math.round((kuDone / Math.max(1, state.kickUpMilestones.length)) * 100);

  return (
    <div className="panel-stack">
      {/* WAI-ARIA Tab Bar */}
      <div className="tab-bar" role="tablist" aria-label="Dojo sections" onKeyDown={handleTabKeyDown}>
        {DOJO_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.id === 'kickup'
              ? `Kick-Up (${kuDone}/${state.kickUpMilestones.length})`
              : item.label}
          </button>
        ))}
      </div>

      {tab === 'rounds' && (
        <>
          {/* Hero Combat Round Stage */}
          <div className="surface-block field-group" style={{ borderColor: phase === 'work' ? 'var(--b-accent-border)' : 'var(--semantic-ok-border)' }}>
            <div className="surface-row">
              <div className="row" style={{ gap: 8 }}>
                <Swords size={17} color={phase === 'work' ? 'var(--b-accent)' : 'var(--semantic-ok)'} aria-hidden="true" />
                <span style={{ fontWeight: 600, fontSize: 'var(--text-base)' }}>
                  Round {currentRound}/{totalRounds}
                </span>
                <span className={`tag ${phase === 'work' ? 'tag-accent' : 'tag-ok'}`}>
                  {phase === 'work' ? 'WORK' : 'REST'}
                </span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  aria-pressed={voiceEnabled}
                  className={`btn btn-sm ${voiceEnabled ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={toggleVoice}
                  aria-label={voiceEnabled ? 'Voice callouts on' : 'Voice callouts off'}
                >
                  {voiceEnabled ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
                  Voice
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  aria-label="Test boxing bell"
                  title="Test boxing bell"
                  onClick={() => playBoxingBell(true)}
                >
                  <Volume2 size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Glove-friendly tap-to-pause/resume timer stage (>= 64px hit target) */}
            <button
              type="button"
              onClick={toggleBell}
              aria-label={running ? 'Tap timer to pause round' : 'Tap timer to start or resume round'}
              style={{
                width: '100%',
                minHeight: running ? 148 : 108,
                padding: 'var(--sp-3) var(--sp-2)',
                borderRadius: 'var(--rad-control)',
                background: running ? 'var(--bg-canvas)' : 'transparent',
                border: running
                  ? `1px solid ${phase === 'work' ? 'var(--b-accent-border)' : 'var(--semantic-ok-border)'}`
                  : '1px solid transparent',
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
                  fontSize: running ? 'clamp(3rem, 12vw, 4.25rem)' : 'var(--text-2xl)',
                  fontWeight: 700,
                  lineHeight: 1.0,
                  letterSpacing: '-0.02em',
                  color: phase === 'work' ? 'var(--b-accent-text)' : 'var(--semantic-ok-text)',
                }}
              >
                {mm}:{ss}
              </div>
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)', fontWeight: 600 }}>
                {running ? 'Tap anywhere here to pause' : timeLeft === 0 ? 'Session complete — tap to restart' : 'Tap timer or button to ring bell'}
              </span>
            </button>

            {/* Style selector chips for combo callouts */}
            <div className="chip-scroll-strip" role="group" aria-label="Combo callout style">
              {COMBO_STYLES.map((cs) => (
                <button
                  key={cs.id}
                  type="button"
                  aria-pressed={comboStyle === cs.id}
                  className={`btn btn-sm ${comboStyle === cs.id ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => selectComboStyle(cs.id)}
                >
                  {cs.label}
                </button>
              ))}
            </div>

            {/* Integrated Live Combo Callout (hairline separated, zero nested card!) */}
            <div style={{ paddingTop: 'var(--sp-3)', borderTop: '1px solid var(--line-subtle)' }}>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                {phase === 'work' ? `Live ${COMBO_STYLES.find((s) => s.id === comboStyle)?.label} callout` : 'Recovery breath'}
              </div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 600, color: 'var(--semantic-warn-text)', marginTop: 2 }}>
                {phase === 'work' ? currentComboText : 'Hands loose — double inhale nose, long exhale'}
              </div>
            </div>

            {/* Single-Row Preset Pills */}
            <div className="grid-3">
              {ROUND_PRESETS.map((pr) => {
                const isSelected = totalRounds === pr.rounds && workSecs === pr.work && restSecs === pr.rest;
                return (
                  <button
                    key={pr.label}
                    type="button"
                    aria-pressed={isSelected}
                    className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => applyPreset(pr.rounds, pr.work, pr.rest)}
                  >
                    {pr.label}
                  </button>
                );
              })}
            </div>

            {/* Non-Snapping Numeric Draft Inputs */}
            <div className="grid-3">
              <label className="field-group">
                <span className="field-label">Rounds</span>
                <input
                  type="number"
                  className="input mono"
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
              <label className="field-group">
                <span className="field-label">Work (s)</span>
                <input
                  type="number"
                  className="input mono"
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
              <label className="field-group">
                <span className="field-label">Rest (s)</span>
                <input
                  type="number"
                  className="input mono"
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

            <div className="input-row">
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1, minHeight: 64, fontSize: 'var(--text-base)' }}
                onClick={toggleBell}
              >
                {running ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
                {running ? 'Pause Bell' : timeLeft === 0 ? 'Restart & Ring Bell' : 'Ring Bell & Start'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 64, minWidth: 64 }}
                aria-label="Reset round timer"
                onClick={() => applyPreset(totalRounds, workSecs, restSecs)}
              >
                <RotateCcw size={20} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Collapsible + Log Session Drawer */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showLogForm}
              onClick={() => setShowLogForm((v) => !v)}
            >
              <span className="row">
                <Plus size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>Log Training Session</span>
              </span>
              {showLogForm ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>

            {showLogForm && (
              <form className="disclosure-body" onSubmit={logSession}>
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Style</span>
                    <input
                      className="input"
                      placeholder="Boxing, Muay Thai"
                      value={style}
                      onChange={(e) => setStyle(e.target.value)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Drill Focus</span>
                    <input
                      className="input"
                      placeholder="Footwork, defense"
                      value={focus}
                      onChange={(e) => setFocus(e.target.value)}
                    />
                  </label>
                </div>
                <label className="field-group">
                  <span className="field-label">Form Cues / Notes</span>
                  <input
                    className="input"
                    placeholder="What felt sharp today?"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} aria-hidden="true" /> Log Dojo Session ({totalRounds}×{formatRoundDuration(workSecs)} · {totalMinutesEstimate}m)
                </button>
              </form>
            )}
          </div>

          {/* Immediate Session History */}
          {state.dojoSessions.length === 0 ? (
            <div className="empty-state">
              <Swords size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No dojo rounds logged yet. Ring the bell for 3 crisp shadowboxing rounds.</div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowLogForm(true)}>
                <Plus size={14} aria-hidden="true" /> Log Session
              </button>
            </div>
          ) : (
            <div className="panel-section">
              <span className="field-label">Recent Dojo Sessions</span>
              <div className="hairline-list">
                {state.dojoSessions.map((s) => (
                  <div key={s.id} className="hairline-row">
                    <div className="list-item-main">
                      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <span className="list-item-title">{s.style}</span>
                        <span className="tag tag-accent mono">
                          {s.rounds}×{formatRoundDuration(s.roundSeconds)}
                        </span>
                      </div>
                      <div className="meta-row" style={{ marginTop: 4 }}>
                        <span className="mono" style={{ fontSize: 'var(--text-xs)' }}>{s.date}</span>
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>{s.focus}</span>
                      </div>
                      {s.notes && <div className="list-item-meta">{s.notes}</div>}
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-label={`Delete ${s.style} session`}
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          dojoSessions: prev.dojoSessions.filter((x) => x.id !== s.id),
                        }))
                      }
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

      {tab === 'kickup' && (
        <>
          <div className="surface-block field-group">
            <div className="surface-row">
              <h3 style={{ fontSize: 'var(--text-md)' }}>Kick-Up Progression</h3>
              <span className="mono" style={{ fontWeight: 700, color: 'var(--b-accent-text)' }}>
                {kuPct}%
              </span>
            </div>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>
              Practice in short 10 to 15 minute mobility and snap sessions spread across weeks rather than one marathon block.
            </p>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ transform: `scaleX(${kuDone / Math.max(1, state.kickUpMilestones.length)})` }}
              />
            </div>

            <form
              className="input-row"
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = newMilestoneTitle.trim();
                if (!trimmed) return;
                addKickUpMilestone(trimmed);
                setNewMilestoneTitle('');
              }}
            >
              <input
                className="input"
                aria-label="New kick-up milestone"
                placeholder="Add milestone (e.g. 20s bridge hold, 3 clean kip-ups)"
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!newMilestoneTitle.trim()}
              >
                <Plus size={14} aria-hidden="true" /> Add
              </button>
            </form>
          </div>

          {state.kickUpMilestones.length === 0 ? (
            <div className="empty-state">
              <Swords size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No kick-up milestones yet. Add your first drill target above (e.g. neck bridge, hip snap, or 3 clean kick-ups).</div>
            </div>
          ) : (
            <div className="panel-section">
              <div className="hairline-list">
                {state.kickUpMilestones.map((m) => (
                  <div key={m.id} className="hairline-row" style={{ alignItems: 'center' }}>
                    <button
                      type="button"
                      className="check-hit"
                      aria-label={`Toggle milestone ${m.title}`}
                      onClick={() => {
                        if (!m.done) playWarmChime(state.settings.soundEnabled);
                        toggleKickUpMilestone(m.id);
                      }}
                    >
                      <span className={`check-circle ${m.done ? 'checked' : ''}`}>
                        {m.done && <Check size={13} aria-hidden="true" />}
                      </span>
                    </button>
                    <div className="list-item-main">
                      <div className={`list-item-title ${m.done ? 'done' : ''}`}>{m.title}</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-label={`Delete milestone ${m.title}`}
                      onClick={() => deleteKickUpMilestone(m.id)}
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
  );
};
