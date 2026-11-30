import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Check,
  Clock,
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

  // Precision Stopwatch (00:00.000)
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

  // Historical sessions for this exact exercise (most recent first)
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

  // Personal Bests (Estimated 1RM, Max Weight, Max Reps, Max Volume)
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
    <div className="panel-stack">
      {/* Sub-view Header */}
      <div className="row-between">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to Workout</span>
        </button>
        {restActive && (
          <button
            type="button"
            className="tag accent mono"
            onClick={() => startRest(0)}
            title="Tap to stop rest timer"
          >
            Rest {Math.floor(restLeft / 60)}:{String(restLeft % 60).padStart(2, '0')} ×
          </button>
        )}
      </div>

      {/* Exercise Title & Target Meta */}
      <div>
        <h3 style={{ margin: 0, fontSize: 'var(--text-lg)', fontWeight: 700 }}>{exercise.name}</h3>
        <div className="meta-row" style={{ marginTop: 4 }}>
          <span>Reps: {exercise.repRange || planExercise?.repRange || inferred.defaultRepRange}</span>
          <span>Rest: {formatRestDuration(targetRest)}</span>
        </div>
      </div>

      {/* 4-Tab Bar: Track | Overview | History | Notes */}
      <div className="tab-bar" role="tablist" aria-label="Exercise tracker views">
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
            className={`tab-btn ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TRACK TAB */}
      {tab === 'track' && (
        <>
          {/* 3 Quick Tool Buttons: Rest Timer, Stopwatch, Metric Plate Calculator (NO video recorder) */}
          <div className="exercise-tools-row">
            <button
              type="button"
              className={`exercise-tool-btn ${restActive ? 'active' : ''}`}
              aria-label={`Start ${formatRestDuration(targetRest)} rest timer`}
              onClick={() => startRest(restActive ? 0 : targetRest)}
            >
              <Timer size={18} aria-hidden="true" />
              <span>{restActive ? `${Math.floor(restLeft / 60)}:${String(restLeft % 60).padStart(2, '0')}` : formatRestDuration(targetRest)}</span>
            </button>
            <button
              type="button"
              className={`exercise-tool-btn ${showStopwatch ? 'active' : ''}`}
              aria-label="Open stopwatch"
              onClick={() => setShowStopwatch((v) => !v)}
            >
              <Clock size={18} aria-hidden="true" />
              <span>Stopwatch</span>
            </button>
            <button
              type="button"
              className="exercise-tool-btn"
              aria-label="Open metric barbell plate calculator"
              onClick={() => setShowPlateCalc(true)}
            >
              <Calculator size={18} aria-hidden="true" />
              <span>Plates (kg)</span>
            </button>
          </div>

          {/* Inline Stopwatch Drawer (00:00.000) */}
          {showStopwatch && (
            <div className="panel-section">
              <div className="row-between">
                <span className="section-label">Stopwatch</span>
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Close stopwatch" onClick={() => setShowStopwatch(false)}>
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
              <div className="stopwatch-readout mono">{formatStopwatch(swMs)}</div>
              <div className="row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${swRunning ? 'btn-secondary' : 'btn-primary'}`}
                  style={{ flex: 1 }}
                  onClick={() => setSwRunning((r) => !r)}
                >
                  {swRunning ? <Square size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
                  <span>{swRunning ? 'Stop' : 'Start'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSwRunning(false);
                    setSwMs(0);
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          )}

          {/* Per-Set Cards with "Last: X kg | Last: Y reps" right below each input */}
          <div className="list-stack">
            {exercise.sets.map((st, idx) => {
              const lastSet = lastSessionSets[idx];
              return (
                <div key={idx} className={`set-track-card ${st.completed ? 'completed' : ''}`}>
                  <div className="set-track-top">
                    <button
                      type="button"
                      className={`check-circle ${st.completed ? 'done' : ''}`}
                      aria-label={`Mark set ${idx + 1} ${st.completed ? 'incomplete' : 'complete'}`}
                      onClick={() => toggleSetDone(idx)}
                    >
                      {st.completed && <Check size={14} aria-hidden="true" />}
                    </button>
                    <strong className="set-track-label">Set {idx + 1}</strong>

                    <div className="set-input-pair">
                      <label className="set-input-box">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          className="set-num-input mono"
                          aria-label={`Set ${idx + 1} weight in kilograms`}
                          placeholder={lastSet ? String(lastSet.weightKg) : '0'}
                          value={st.weightKg === 0 ? '' : st.weightKg}
                          onChange={(e) => updateSetField(idx, 'weightKg', e.target.value)}
                        />
                        <span className="set-unit">kg</span>
                      </label>
                      <label className="set-input-box">
                        <input
                          type="number"
                          inputMode="numeric"
                          className="set-num-input mono"
                          aria-label={`Set ${idx + 1} repetitions`}
                          placeholder={lastSet ? String(lastSet.reps) : '0'}
                          value={st.reps === 0 ? '' : st.reps}
                          onChange={(e) => updateSetField(idx, 'reps', e.target.value)}
                        />
                        <span className="set-unit">reps</span>
                      </label>
                    </div>

                    {exercise.sets.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ minWidth: 36, minHeight: 36, padding: 4 }}
                        aria-label={`Remove set ${idx + 1}`}
                        onClick={() => removeSet(idx)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {lastSet && (
                    <div className="set-last-row mono">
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
          </div>

          <button type="button" className="btn btn-secondary" onClick={addSet}>
            <Plus size={15} aria-hidden="true" />
            <span>Add Set</span>
          </button>
        </>
      )}

      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <>
          <MusclesInvolvedCard primary={primaryMuscles} secondary={secondaryMuscles} />

          <div className="panel-section">
            <div className="row-between">
              <span className="section-label">Form Guide &amp; Tutorial Link</span>
              {onUpdatePlanOverview && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setEditingOverview((v) => !v)}
                >
                  {editingOverview ? 'Cancel' : 'Edit Guide'}
                </button>
              )}
            </div>

            {editingOverview ? (
              <form className="panel-stack" style={{ gap: 10 }} onSubmit={saveOverview}>
                <label className="field-group">
                  <span className="field-label">Instructions</span>
                  <textarea
                    className="textarea"
                    rows={3}
                    placeholder="Setup cues, tempo, and movement path…"
                    value={instrDraft}
                    onChange={(e) => setInstrDraft(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Tutorial Video Link (YouTube / Reel)</span>
                  <input
                    type="url"
                    className="input"
                    placeholder="https://youtube.com/watch?v=…"
                    value={videoDraft}
                    onChange={(e) => setVideoDraft(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Chapters (one per line: 00:12 Setup)</span>
                  <textarea
                    className="textarea"
                    rows={2}
                    placeholder={'00:00 Intro\n00:12 Setup\n00:51 Movement'}
                    value={chaptersDraft}
                    onChange={(e) => setChaptersDraft(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Key Takeaways (one per line)</span>
                  <textarea
                    className="textarea"
                    rows={3}
                    placeholder={'Retract shoulder blades into bench\nDrive feet firmly into floor'}
                    value={takeawaysDraft}
                    onChange={(e) => setTakeawaysDraft(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary btn-sm">
                  Save Overview
                </button>
              </form>
            ) : (
              <div className="panel-stack" style={{ gap: 10 }}>
                {planExercise?.instructions ? (
                  <p style={{ margin: 0, fontSize: 'var(--text-sm)', lineHeight: 1.55, color: 'var(--ink-secondary)' }}>
                    {planExercise.instructions}
                  </p>
                ) : (
                  <div className="meta-row">No custom instructions saved yet.</div>
                )}

                {safeVideoHref && (
                  <a
                    href={safeVideoHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                    style={{ alignSelf: 'flex-start' }}
                  >
                    <Play size={14} aria-hidden="true" />
                    <span>Open Video Tutorial</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                )}

                {planExercise?.videoChapters && planExercise.videoChapters.length > 0 && (
                  <div className="hairline-list">
                    {planExercise.videoChapters.map((ch, i) => (
                      <div key={i} className="hairline-row">
                        <span style={{ fontSize: 'var(--text-sm)' }}>{ch.label}</span>
                        <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                          {ch.time}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {planExercise?.keyTakeaways && planExercise.keyTakeaways.length > 0 && (
                  <div>
                    <div className="section-label" style={{ marginBottom: 6 }}>
                      Key Takeaways
                    </div>
                    <ol className="takeaways-list">
                      {planExercise.keyTakeaways.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* HISTORY TAB */}
      {tab === 'history' && (
        <>
          <div className="panel-section">
            <div className="section-label">Personal Bests</div>
            <div className="hairline-list">
              <div className="hairline-row">
                <span>Estimated 1 Rep Max</span>
                <div style={{ textAlign: 'right' }}>
                  <strong className="mono">{personalBests.best1RM.val > 0 ? `${personalBests.best1RM.val} kg` : '—'}</strong>
                  {personalBests.best1RM.date && <div className="meta-row">{personalBests.best1RM.date}</div>}
                </div>
              </div>
              <div className="hairline-row">
                <span>Max Weight</span>
                <div style={{ textAlign: 'right' }}>
                  <strong className="mono">{personalBests.bestWeight.val > 0 ? `${personalBests.bestWeight.val} kg` : '—'}</strong>
                  {personalBests.bestWeight.date && <div className="meta-row">{personalBests.bestWeight.date}</div>}
                </div>
              </div>
              <div className="hairline-row">
                <span>Max Reps</span>
                <div style={{ textAlign: 'right' }}>
                  <strong className="mono">{personalBests.bestReps.val > 0 ? `${personalBests.bestReps.val} Reps` : '—'}</strong>
                  {personalBests.bestReps.date && <div className="meta-row">{personalBests.bestReps.date}</div>}
                </div>
              </div>
              <div className="hairline-row">
                <span>Max Set Volume</span>
                <div style={{ textAlign: 'right' }}>
                  <strong className="mono">{personalBests.bestVol.val > 0 ? `${personalBests.bestVol.val} kg` : '—'}</strong>
                  {personalBests.bestVol.date && <div className="meta-row">{personalBests.bestVol.date}</div>}
                </div>
              </div>
            </div>
          </div>

          {historySessions.length === 0 ? (
            <div className="empty-state">No logged history for {exercise.name} yet.</div>
          ) : (
            historySessions.map((sess, sIdx) => (
              <div key={`${sess.date}-${sIdx}`} className="panel-section">
                <div className="section-label">{sess.date}</div>
                <div className="hairline-list">
                  {sess.sets.map((st, idx) => (
                    <div key={idx} className="hairline-row">
                      <span>Set {idx + 1}</span>
                      <span className="mono" style={{ color: 'var(--ink-primary)' }}>
                        {st.weightKg} kg × {st.reps} reps
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </>
      )}

      {/* NOTES TAB */}
      {tab === 'notes' && (
        <div className="panel-section">
          <label className="field-group">
            <span className="section-label">Private Exercise Notes</span>
            <textarea
              className="textarea"
              rows={6}
              placeholder="Leave yourself a note about this exercise (seat height, grip width, cues)…"
              value={note}
              onChange={(e) => onChangeNote(e.target.value)}
            />
          </label>
        </div>
      )}

      {showPlateCalc && (
        <PlateCalculatorModal initialWeightKg={latestWeight} onClose={() => setShowPlateCalc(false)} />
      )}
    </div>
  );
};
