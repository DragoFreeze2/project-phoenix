import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Check,
  ExternalLink,
  History,
  Play,
  Plus,
  RotateCcw,
  Square,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { estimate1RM, inferMusclesForExercise } from '../../data/muscleAnatomy';
import type {
  GymPlanExercise,
  MuscleGroup,
  WorkoutExercise,
  WorkoutLog,
  WorkoutSet,
} from '../../types/phoenix';
import { triggerHaptic } from '../../services/haptics';
import { clampNumber, sanitizeHttpUrl } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';
import { MusclesInvolvedCard } from './MuscleMapSvg';
import { PlateCalculatorModal } from './PlateCalculatorModal';

type ExerciseSubTab = 'track' | 'overview' | 'history' | 'notes';

interface ExerciseTrackerViewProps {
  exercise: WorkoutExercise;
  planExercise?: GymPlanExercise;
  allWorkouts: WorkoutLog[];
  note: string;
  soundEnabled: boolean;
  onChangeSets: (sets: WorkoutSet[]) => void;
  onUpdatePlanOverview?: (patch: Partial<GymPlanExercise>) => void;
  onChangeNote: (text: string) => void;
  onBack: () => void;
}

function formatRestDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m > 0 && s === 0) return `${m} min`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatStopwatch(ms: number): string {
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  const millis = Math.floor(ms % 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export const ExerciseTrackerView: React.FC<ExerciseTrackerViewProps> = ({
  exercise,
  planExercise,
  allWorkouts,
  note,
  soundEnabled,
  onChangeSets,
  onUpdatePlanOverview,
  onChangeNote,
  onBack,
}) => {
  const [tab, setTab] = useState<ExerciseSubTab>('track');
  const [showPlateCalc, setShowPlateCalc] = useState(false);
  const [showStopwatch, setShowStopwatch] = useState(false);

  // Linked Rest Timer
  const targetRest = exercise.restSeconds ?? planExercise?.restSeconds ?? 120;
  const [restLeft, setRestLeft] = useState(0);
  const restLeftRef = useRef(0);
  const soundRef = useRef(soundEnabled);
  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  const restActive = restLeft > 0;
  useEffect(() => {
    if (!restActive) return;
    const id = window.setInterval(() => {
      const next = restLeftRef.current - 1;
      if (next <= 0) {
        restLeftRef.current = 0;
        setRestLeft(0);
        playWarmChime(soundRef.current);
      } else {
        restLeftRef.current = next;
        setRestLeft(next);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [restActive]);

  const startRest = (sec: number) => {
    restLeftRef.current = sec;
    setRestLeft(sec);
  };

  // Precision Stopwatch (00:00.000 — Caliber IMG_3211 bottom sheet)
  const [swMs, setSwMs] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const swStartRef = useRef(0);
  useEffect(() => {
    if (!swRunning) return;
    swStartRef.current = performance.now() - swMs;
    const id = window.setInterval(() => {
      setSwMs(performance.now() - swStartRef.current);
    }, 41);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swRunning]);

  // Overview inline edit state
  const [editingOverview, setEditingOverview] = useState(false);
  const [instrDraft, setInstrDraft] = useState(planExercise?.instructions ?? '');
  const [videoDraft, setVideoDraft] = useState(planExercise?.videoUrl ?? '');
  const [takeawaysDraft, setTakeawaysDraft] = useState((planExercise?.keyTakeaways ?? []).join('\n'));
  const [chaptersDraft, setChaptersDraft] = useState(
    (planExercise?.videoChapters ?? []).map((c) => `${c.time} ${c.label}`).join('\n')
  );

  // Muscle metadata
  const inferred = useMemo(() => inferMusclesForExercise(exercise.name), [exercise.name]);
  const primaryMuscles: MuscleGroup[] =
    exercise.primaryMuscles?.length
      ? exercise.primaryMuscles
      : planExercise?.primaryMuscles?.length
        ? planExercise.primaryMuscles
        : inferred.primary;
  const secondaryMuscles: MuscleGroup[] =
    exercise.secondaryMuscles?.length
      ? exercise.secondaryMuscles
      : planExercise?.secondaryMuscles?.length
        ? planExercise.secondaryMuscles
        : inferred.secondary;

  // Historical sessions for this exact exercise
  const historySessions = useMemo(() => {
    const key = exercise.name.trim().toLowerCase();
    const list: Array<{ date: string; sets: WorkoutSet[] }> = [];
    const sorted = [...allWorkouts].sort((a, b) => b.date.localeCompare(a.date));
    for (const w of sorted) {
      const match = w.exercises.find((e) => e.name.trim().toLowerCase() === key && e.sets.length > 0);
      if (match) {
        list.push({ date: w.date, sets: match.sets });
      }
    }
    return list;
  }, [allWorkouts, exercise.name]);

  const lastSessionSets = historySessions[0]?.sets ?? [];

  const personalBests = useMemo(() => {
    let best1RM = { val: 0, date: '' };
    let bestWeight = { val: 0, date: '' };
    let bestReps = { val: 0, date: '' };
    let bestVol = { val: 0, date: '' };

    for (const s of historySessions) {
      for (const st of s.sets) {
        const rm = estimate1RM(st.weightKg, st.reps);
        if (rm > best1RM.val) best1RM = { val: rm, date: s.date };
        if (st.weightKg > bestWeight.val) bestWeight = { val: st.weightKg, date: s.date };
        if (st.reps > bestReps.val) bestReps = { val: st.reps, date: s.date };
        const vol = Number((st.weightKg * st.reps).toFixed(1));
        if (vol > bestVol.val) bestVol = { val: vol, date: s.date };
      }
    }
    return { best1RM, bestWeight, bestReps, bestVol };
  }, [historySessions]);

  const updateSetField = (idx: number, field: 'weightKg' | 'reps', raw: string) => {
    const parsed = field === 'weightKg' ? parseFloat(raw) : parseInt(raw, 10);
    const val = Number.isFinite(parsed)
      ? field === 'weightKg'
        ? Number(clampNumber(parsed, 0, 500, 0).toFixed(2))
        : Math.round(clampNumber(parsed, 0, 200, 0))
      : 0;
    onChangeSets(exercise.sets.map((s, i) => (i === idx ? { ...s, [field]: val } : s)));
  };

  const toggleSetDone = (idx: number) => {
    const current = exercise.sets[idx];
    const nextDone = !current?.completed;
    triggerHaptic(nextDone ? 'success' : 'light');
    onChangeSets(exercise.sets.map((s, i) => (i === idx ? { ...s, completed: nextDone } : s)));
    if (nextDone) {
      startRest(targetRest);
    }
  };

  const addSet = () => {
    const prev = exercise.sets[exercise.sets.length - 1] ?? lastSessionSets[exercise.sets.length];
    onChangeSets([
      ...exercise.sets,
      {
        weightKg: prev?.weightKg ?? 0,
        reps: prev?.reps ?? 0,
        completed: false,
      },
    ]);
  };

  const removeSet = (idx: number) => {
    if (exercise.sets.length <= 1) return;
    onChangeSets(exercise.sets.filter((_, i) => i !== idx));
  };

  const saveOverview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdatePlanOverview) {
      setEditingOverview(false);
      return;
    }
    const cleanUrl = videoDraft.trim() ? sanitizeHttpUrl(videoDraft.trim()) ?? '' : '';
    const takeaways = takeawaysDraft
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const chapters = chaptersDraft
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const m = line.match(/^(\d{1,2}:\d{2})\s+(.+)$/);
        return m ? { time: m[1], label: m[2].trim() } : { time: '00:00', label: line };
      });
    onUpdatePlanOverview({
      instructions: instrDraft.trim(),
      videoUrl: cleanUrl,
      keyTakeaways: takeaways,
      videoChapters: chapters,
    });
    setEditingOverview(false);
  };

  const safeVideoHref = planExercise?.videoUrl ? sanitizeHttpUrl(planExercise.videoUrl) : null;
  const latestWeight = exercise.sets.find((s) => s.weightKg > 0)?.weightKg ?? lastSessionSets[0]?.weightKg ?? 60;

  return (
    <div className="cal-screen">
      {/* Caliber White Top Bar */}
      <header className="cal-topbar">
        <button type="button" className="cal-circle-btn" aria-label="Back to Workout" onClick={onBack}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <h2 className="cal-topbar-title">{exercise.name}</h2>
        <div className="cal-topbar-right">
          {restActive ? (
            <button
              type="button"
              className="cal-rest-pill"
              onClick={() => startRest(0)}
              title="Tap to stop rest timer"
            >
              {Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, '0')} ×
            </button>
          ) : (
            <span style={{ width: 38 }} aria-hidden="true" />
          )}
        </div>
      </header>

      {/* Caliber Underline Tab Bar: Track | Overview | History | Notes */}
      <div className="cal-underline-tabs" role="tablist" aria-label="Exercise tracker views">
        {(
          [
            { id: 'track', label: 'Track' },
            { id: 'overview', label: 'Overview' },
            { id: 'history', label: 'History' },
            { id: 'notes', label: 'Notes' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`cal-underline-tab ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Scrollable Body */}
      <div className="cal-scroll-body">
        {tab === 'track' && (
          <>
            {/* Caliber Exercise Info + 3 Blue Tool Pills Card (IMG_3209) */}
            <div className="cal-card cal-track-header-card">
              <h3 className="cal-track-title">{exercise.name}</h3>
              <div className="cal-track-meta">
                <span>Reps: {exercise.repRange || planExercise?.repRange || inferred.defaultRepRange}</span>
                <span>Rest: {formatRestDuration(targetRest)}</span>
              </div>

              <div className="cal-tool-pills">
                <button
                  type="button"
                  className={`cal-tool-pill ${restActive ? 'active' : ''}`}
                  aria-label={`Start ${formatRestDuration(targetRest)} rest timer`}
                  onClick={() => startRest(restActive ? 0 : targetRest)}
                >
                  <Timer size={20} aria-hidden="true" />
                  {restActive && (
                    <span className="cal-tool-badge">
                      {Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, '0')}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  className={`cal-tool-pill ${showStopwatch ? 'active' : ''}`}
                  aria-label="Open stopwatch"
                  onClick={() => setShowStopwatch(true)}
                >
                  <History size={20} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="cal-tool-pill"
                  aria-label="Open metric barbell plate calculator"
                  onClick={() => setShowPlateCalc(true)}
                >
                  <Calculator size={20} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Per-Set White Cards (Exact Caliber IMG_3209 layout) */}
            {exercise.sets.map((st, idx) => {
              const lastSet = lastSessionSets[idx];
              return (
                <div key={idx} className={`cal-set-card ${st.completed ? 'done' : ''}`}>
                  <div className="cal-set-row">
                    <div className="cal-set-left">
                      <button
                        type="button"
                        className={`cal-check-circle ${st.completed ? 'checked' : ''}`}
                        aria-label={`Mark set ${idx + 1} ${st.completed ? 'incomplete' : 'complete'}`}
                        onClick={() => toggleSetDone(idx)}
                      >
                        {st.completed && <Check size={14} aria-hidden="true" />}
                      </button>
                      <strong className="cal-set-num">Set {idx + 1}</strong>
                    </div>

                    <div className="cal-set-inputs">
                      <label className="cal-set-pill-box">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          className="cal-set-inner-input"
                          aria-label={`Set ${idx + 1} weight in kilograms`}
                          placeholder={lastSet ? String(lastSet.weightKg) : ''}
                          value={st.weightKg === 0 ? '' : st.weightKg}
                          onChange={(e) => updateSetField(idx, 'weightKg', e.target.value)}
                        />
                        <span className="cal-set-unit">kg</span>
                      </label>

                      <label className="cal-set-pill-box">
                        <input
                          type="number"
                          inputMode="numeric"
                          className="cal-set-inner-input"
                          aria-label={`Set ${idx + 1} repetitions`}
                          placeholder={lastSet ? String(lastSet.reps) : ''}
                          value={st.reps === 0 ? '' : st.reps}
                          onChange={(e) => updateSetField(idx, 'reps', e.target.value)}
                        />
                        <span className="cal-set-unit">reps</span>
                      </label>
                    </div>

                    {exercise.sets.length > 1 && (
                      <button
                        type="button"
                        className="cal-icon-quiet"
                        aria-label={`Remove set ${idx + 1}`}
                        onClick={() => removeSet(idx)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {lastSet && (
                    <div className="cal-set-last">
                      <span>
                        <History size={11} aria-hidden="true" /> Last: {lastSet.weightKg} kg
                      </span>
                      <span>
                        <History size={11} aria-hidden="true" /> Last: {lastSet.reps} reps
                      </span>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Full-width White "+ Add Set" Button (IMG_3209) */}
            <button type="button" className="cal-white-action-btn" onClick={addSet}>
              <Plus size={16} aria-hidden="true" />
              <span>Add Set</span>
            </button>
          </>
        )}

        {tab === 'overview' && (
          <>
            <div className="cal-card">
              <div className="cal-row-between">
                <h3 className="cal-card-title">Instructions</h3>
                {onUpdatePlanOverview && (
                  <button
                    type="button"
                    className="cal-text-btn"
                    onClick={() => setEditingOverview((v) => !v)}
                  >
                    {editingOverview ? 'Cancel' : 'Edit Guide'}
                  </button>
                )}
              </div>

              {editingOverview ? (
                <form className="cal-stack" style={{ gap: 12 }} onSubmit={saveOverview}>
                  <label className="cal-field">
                    <span className="cal-field-label">Instructions</span>
                    <textarea
                      className="cal-textarea"
                      rows={3}
                      placeholder="Setup cues, tempo, and movement path…"
                      value={instrDraft}
                      onChange={(e) => setInstrDraft(e.target.value)}
                    />
                  </label>
                  <label className="cal-field">
                    <span className="cal-field-label">Tutorial Video Link (YouTube / Reel)</span>
                    <input
                      type="url"
                      className="cal-input"
                      placeholder="https://youtube.com/watch?v=…"
                      value={videoDraft}
                      onChange={(e) => setVideoDraft(e.target.value)}
                    />
                  </label>
                  <label className="cal-field">
                    <span className="cal-field-label">Chapters (one per line: 00:12 Setup)</span>
                    <textarea
                      className="cal-textarea"
                      rows={2}
                      placeholder={'00:00 Intro\n00:12 Setup\n00:51 Movement'}
                      value={chaptersDraft}
                      onChange={(e) => setChaptersDraft(e.target.value)}
                    />
                  </label>
                  <label className="cal-field">
                    <span className="cal-field-label">Key Takeaways (one per line)</span>
                    <textarea
                      className="cal-textarea"
                      rows={3}
                      placeholder={'Retract shoulder blades into bench\nDrive feet firmly into floor'}
                      value={takeawaysDraft}
                      onChange={(e) => setTakeawaysDraft(e.target.value)}
                    />
                  </label>
                  <button type="submit" className="cal-blue-btn">
                    Save Guide
                  </button>
                </form>
              ) : (
                <div className="cal-stack" style={{ gap: 10 }}>
                  {planExercise?.instructions ? (
                    <p className="cal-body-copy">{planExercise.instructions}</p>
                  ) : (
                    <p className="cal-muted-text">No instructions saved yet. Tap Edit Guide to paste your form cues or tutorial link.</p>
                  )}

                  {safeVideoHref && (
                    <a
                      href={safeVideoHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cal-soft-link"
                    >
                      <Play size={14} aria-hidden="true" />
                      <span>Open Video Tutorial</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  )}

                  {planExercise?.videoChapters && planExercise.videoChapters.length > 0 && (
                    <div className="cal-hairline-list">
                      {planExercise.videoChapters.map((ch, i) => (
                        <div key={i} className="cal-hairline-row">
                          <span>{ch.label}</span>
                          <span className="cal-muted-text">{ch.time}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {planExercise?.keyTakeaways && planExercise.keyTakeaways.length > 0 && (
                    <div>
                      <div className="cal-section-eyebrow">Key Takeaways</div>
                      <ol className="cal-takeaways">
                        {planExercise.keyTakeaways.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}
            </div>

            <MusclesInvolvedCard primary={primaryMuscles} secondary={secondaryMuscles} />
          </>
        )}

        {tab === 'history' && (
          <>
            <div className="cal-card">
              <h3 className="cal-card-title">Personal Bests</h3>
              <div className="cal-hairline-list">
                <div className="cal-hairline-row">
                  <span>Estimated 1 Rep Max</span>
                  <div style={{ textAlign: 'right' }}>
                    <strong>{personalBests.best1RM.val > 0 ? `${personalBests.best1RM.val} kg` : '—'}</strong>
                    {personalBests.best1RM.date && <div className="cal-tiny-date">{personalBests.best1RM.date}</div>}
                  </div>
                </div>
                <div className="cal-hairline-row">
                  <span>Max Weight</span>
                  <div style={{ textAlign: 'right' }}>
                    <strong>{personalBests.bestWeight.val > 0 ? `${personalBests.bestWeight.val} kg` : '—'}</strong>
                    {personalBests.bestWeight.date && <div className="cal-tiny-date">{personalBests.bestWeight.date}</div>}
                  </div>
                </div>
                <div className="cal-hairline-row">
                  <span>Max Reps</span>
                  <div style={{ textAlign: 'right' }}>
                    <strong>{personalBests.bestReps.val > 0 ? `${personalBests.bestReps.val} Reps` : '—'}</strong>
                    {personalBests.bestReps.date && <div className="cal-tiny-date">{personalBests.bestReps.date}</div>}
                  </div>
                </div>
                <div className="cal-hairline-row">
                  <span>Max Set Volume</span>
                  <div style={{ textAlign: 'right' }}>
                    <strong>{personalBests.bestVol.val > 0 ? `${personalBests.bestVol.val} kg` : '—'}</strong>
                    {personalBests.bestVol.date && <div className="cal-tiny-date">{personalBests.bestVol.date}</div>}
                  </div>
                </div>
              </div>
            </div>

            {historySessions.length === 0 ? (
              <div className="cal-card cal-empty-card">
                <p className="cal-muted-text">No logged history for {exercise.name} yet.</p>
              </div>
            ) : (
              historySessions.map((sess, sIdx) => (
                <div key={`${sess.date}-${sIdx}`} className="cal-card">
                  <div className="cal-section-eyebrow">{sess.date}</div>
                  <div className="cal-hairline-list">
                    {sess.sets.map((st, idx) => (
                      <div key={idx} className="cal-hairline-row">
                        <span>Set {idx + 1}</span>
                        <strong>
                          {st.weightKg} kg × {st.reps} reps
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {tab === 'notes' && (
          <div className="cal-card">
            <label className="cal-field">
              <span className="cal-card-title">Notes</span>
              <textarea
                className="cal-textarea"
                rows={6}
                placeholder="Leave yourself a note about this exercise (seat height, grip width, cues)…"
                value={note}
                onChange={(e) => onChangeNote(e.target.value)}
              />
            </label>
          </div>
        )}
      </div>

      {/* Caliber White Stopwatch Bottom Sheet (Exact IMG_3211) */}
      {showStopwatch && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Stopwatch"
          onClick={() => setShowStopwatch(false)}
        >
          <div className="cal-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <span style={{ width: 34 }} aria-hidden="true" />
              <h3 className="cal-card-title">Stopwatch</h3>
              <button
                type="button"
                className="cal-circle-btn"
                aria-label="Close stopwatch"
                onClick={() => setShowStopwatch(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="cal-stopwatch-time">{formatStopwatch(swMs)}</div>

            <div className="cal-hairline-list">
              <button
                type="button"
                className="cal-sheet-row-btn"
                style={{ color: swRunning ? '#f44348' : '#10b981' }}
                onClick={() => setSwRunning((r) => !r)}
              >
                {swRunning ? <Square size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                <span>{swRunning ? 'Stop' : 'Start'}</span>
              </button>
              <button
                type="button"
                className="cal-sheet-row-btn"
                style={{ color: '#6b7896' }}
                onClick={() => {
                  setSwRunning(false);
                  setSwMs(0);
                }}
              >
                <RotateCcw size={16} aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showPlateCalc && (
        <PlateCalculatorModal initialWeightKg={latestWeight} onClose={() => setShowPlateCalc(false)} />
      )}
    </div>
  );
};
