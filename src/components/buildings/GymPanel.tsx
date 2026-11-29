import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Footprints,
  Plus,
  Ruler,
  Target,
  Timer,
  Trash2,
  Watch,
  X,
} from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import {
  compressImageFile,
  deleteProgressPhotoData,
  getAllProgressPhotoData,
  saveProgressPhotoData,
} from '../../store/photoDb';
import type { WorkoutExercise } from '../../types/phoenix';
import { clampNumber, newId } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';

type GymTab = 'workouts' | 'body' | 'photos';

const GYM_TABS: Array<{ id: GymTab; label: string }> = [
  { id: 'workouts', label: 'Workouts' },
  { id: 'body', label: 'Body & Goals' },
  { id: 'photos', label: 'Photos' },
];

const WORKOUT_TEMPLATES: Record<'Push' | 'Pull' | 'Legs', Array<{ name: string; sets: number; reps: number; kg: number }>> = {
  Push: [
    { name: 'Incline Dumbbell Press', sets: 3, reps: 10, kg: 22.5 },
    { name: 'Overhead Shoulder Press', sets: 3, reps: 10, kg: 17.5 },
    { name: 'Cable / Dip Chest Press', sets: 3, reps: 12, kg: 25 },
    { name: 'Triceps Rope Pushdown', sets: 3, reps: 12, kg: 20 },
  ],
  Pull: [
    { name: 'Pull-Ups / Lat Pulldown', sets: 3, reps: 10, kg: 50 },
    { name: 'Chest-Supported Row', sets: 3, reps: 10, kg: 45 },
    { name: 'Face Pulls', sets: 3, reps: 15, kg: 18 },
    { name: 'Incline Hammer Curls', sets: 3, reps: 12, kg: 12.5 },
  ],
  Legs: [
    { name: 'Back Squat / Goblet Squat', sets: 3, reps: 8, kg: 60 },
    { name: 'Romanian Deadlift', sets: 3, reps: 10, kg: 55 },
    { name: 'Bulgarian Split Squat', sets: 3, reps: 10, kg: 15 },
    { name: 'Standing Calf Raise', sets: 3, reps: 15, kg: 40 },
  ],
};

export const GymPanel: React.FC = () => {
  const { state, todayKey, updateState } = usePhoenix();
  const [tab, setTab] = useState<GymTab>('workouts');

  const stepsToday = state.dailySteps[todayKey] ?? 0;
  const [stepOverride, setStepDraft] = useState<string | null>(null);
  const stepDraft = stepOverride ?? String(stepsToday);

  // StrictMode-safe rest timer
  const [restSec, setRestSec] = useState(0);
  const restSecRef = useRef(0);
  const soundEnabledRef = useRef(state.settings.soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = state.settings.soundEnabled;
  }, [state.settings.soundEnabled]);

  const restActive = restSec > 0;

  useEffect(() => {
    if (!restActive) return;
    const id = window.setInterval(() => {
      const next = restSecRef.current - 1;
      if (next <= 0) {
        restSecRef.current = 0;
        setRestSec(0);
        playWarmChime(soundEnabledRef.current);
      } else {
        restSecRef.current = next;
        setRestSec(next);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [restActive]);

  const startRest = (seconds: number) => {
    restSecRef.current = seconds;
    setRestSec(seconds);
  };

  // Collapsible forms (progressive disclosure)
  const [showWorkoutBuilder, setShowWorkoutBuilder] = useState(false);
  const [showMeasForm, setShowMeasForm] = useState(false);
  const [showGoalForm, setShowGoalForm] = useState(false);

  // Workout builder
  const [woTitle, setWoTitle] = useState('');
  const [woSource, setWoSource] = useState<'manual' | 'casio-gbdh2000'>('manual');
  const [woDuration, setWoDuration] = useState('45');
  const [woNotes, setWoNotes] = useState('');
  const [exName, setExName] = useState('');
  const [exSets, setExSets] = useState('3');
  const [exReps, setExReps] = useState('10');
  const [exWeight, setExWeight] = useState('20');
  const [draftExercises, setDraftExercises] = useState<WorkoutExercise[]>([]);

  // Measurements & Goals
  const [weightKg, setWeightKg] = useState('');
  const [bodyFat, setBodyFat] = useState('');
  const [waistCm, setWaistCm] = useState('');
  const [chestCm, setChestCm] = useState('');
  const [armCm, setArmCm] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('');
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editingGoalCurrent, setEditingGoalCurrent] = useState('');

  // Progress photos
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [photoNote, setPhotoNote] = useState('');
  const [photoWeight, setPhotoWeight] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');

  useEffect(() => {
    if (tab !== 'photos') return;
    getAllProgressPhotoData()
      .then(setPhotoUrls)
      .catch(() => setPhotoError('Could not load saved photos from device storage.'));
  }, [tab, state.progressPhotos.length]);

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const idx = GYM_TABS.findIndex((t) => t.id === tab);
    const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % GYM_TABS.length : (idx - 1 + GYM_TABS.length) % GYM_TABS.length;
    setTab(GYM_TABS[nextIdx].id);
  };

  const setSteps = (val: number) => {
    const clamped = Math.round(clampNumber(val, 0, 150000, 0));
    setStepDraft(String(clamped));
    updateState((prev) => ({
      ...prev,
      dailySteps: { ...prev.dailySteps, [todayKey]: clamped },
    }));
  };

  const loadTemplate = (name: keyof typeof WORKOUT_TEMPLATES) => {
    setWoTitle(`${name} Day`);
    setDraftExercises(
      WORKOUT_TEMPLATES[name].map((t) => ({
        id: newId('ex'),
        name: t.name,
        sets: Array.from({ length: t.sets }, () => ({ reps: t.reps, weightKg: t.kg })),
      }))
    );
  };

  const addDraftExercise = () => {
    const clean = exName.trim();
    if (!clean) return;
    const count = Math.round(clampNumber(parseInt(exSets, 10), 1, 12, 3));
    const reps = Math.round(clampNumber(parseInt(exReps, 10), 1, 100, 10));
    const kg = clampNumber(parseFloat(exWeight), 0, 500, 0);
    setDraftExercises((prev) => [
      ...prev,
      {
        id: newId('ex'),
        name: clean,
        sets: Array.from({ length: count }, () => ({ reps, weightKg: kg })),
      },
    ]);
    setExName('');
  };

  const removeDraftExercise = (id: string) => {
    setDraftExercises((prev) => prev.filter((ex) => ex.id !== id));
  };

  const saveWorkout = (e: React.FormEvent) => {
    e.preventDefault();
    playWarmChime(state.settings.soundEnabled);
    const title = woTitle.trim() || 'Strength Session';
    updateState((prev) => ({
      ...prev,
      workouts: [
        {
          id: newId('wo'),
          date: todayKey,
          title,
          source: woSource,
          durationMinutes: Math.round(clampNumber(parseInt(woDuration, 10), 5, 360, 45)),
          notes: woNotes.trim(),
          exercises: draftExercises,
        },
        ...prev.workouts,
      ],
    }));
    setWoTitle('');
    setWoNotes('');
    setDraftExercises([]);
    setShowWorkoutBuilder(false);
  };

  const saveMeasurement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightKg && !bodyFat && !waistCm && !chestCm && !armCm) return;
    updateState((prev) => ({
      ...prev,
      measurements: [
        {
          id: newId('meas'),
          date: todayKey,
          weightKg: weightKg ? parseFloat(weightKg) : undefined,
          bodyFatPct: bodyFat ? parseFloat(bodyFat) : undefined,
          waistCm: waistCm ? parseFloat(waistCm) : undefined,
          chestCm: chestCm ? parseFloat(chestCm) : undefined,
          armCm: armCm ? parseFloat(armCm) : undefined,
        },
        ...prev.measurements,
      ],
    }));
    setWeightKg('');
    setBodyFat('');
    setWaistCm('');
    setChestCm('');
    setArmCm('');
    setShowMeasForm(false);
  };

  const addGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    updateState((prev) => ({
      ...prev,
      gymGoals: [
        {
          id: newId('gg'),
          title: goalTitle.trim(),
          target: goalTarget.trim() || 'In progress',
          current: goalCurrent.trim() || 'Starting',
          completed: false,
        },
        ...prev.gymGoals,
      ],
    }));
    setGoalTitle('');
    setGoalTarget('');
    setGoalCurrent('');
    setShowGoalForm(false);
  };

  const saveGoalCurrent = (id: string) => {
    const clean = editingGoalCurrent.trim();
    updateState((prev) => ({
      ...prev,
      gymGoals: prev.gymGoals.map((g) => (g.id === id ? { ...g, current: clean || g.current } : g)),
    }));
    setEditingGoalId(null);
    setEditingGoalCurrent('');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    setPhotoError('');
    try {
      const dataUrl = await compressImageFile(file);
      const id = newId('photo');
      await saveProgressPhotoData(id, dataUrl);
      setPhotoUrls((prev) => ({ ...prev, [id]: dataUrl }));
      updateState((prev) => ({
        ...prev,
        progressPhotos: [
          {
            id,
            date: todayKey,
            weightKg: photoWeight ? parseFloat(photoWeight) : undefined,
            note: photoNote.trim() || 'Check-in',
          },
          ...prev.progressPhotos,
        ],
      }));
      setPhotoNote('');
      setPhotoWeight('');
    } catch {
      setPhotoError('Could not save photo. Try a smaller image or check device storage.');
    } finally {
      setPhotoBusy(false);
      e.target.value = '';
    }
  };

  const removePhoto = async (id: string) => {
    await deleteProgressPhotoData(id).catch(() => {});
    updateState((prev) => ({
      ...prev,
      progressPhotos: prev.progressPhotos.filter((p) => p.id !== id),
    }));
  };

  const stepRatio = Math.min(1, stepsToday / Math.max(1, state.settings.stepGoal));
  const weightSeries = state.measurements
    .filter((m): m is typeof m & { weightKg: number } => typeof m.weightKg === 'number')
    .slice(0, 10)
    .reverse();

  const prList = Object.entries(
    state.workouts.reduce<Record<string, { weightKg: number; reps: number }>>((acc, w) => {
      for (const ex of w.exercises) {
        for (const st of ex.sets) {
          const prev = acc[ex.name];
          if (!prev || st.weightKg > prev.weightKg || (st.weightKg === prev.weightKg && st.reps > prev.reps)) {
            acc[ex.name] = { weightKg: st.weightKg, reps: st.reps };
          }
        }
      }
      return acc;
    }, {})
  ).slice(0, 6);

  return (
    <div className="panel-stack">
      {/* Compact Casio GBD-H2000 Step Strip */}
      <div className="surface-block field-group">
        <div className="surface-row">
          <div className="row" style={{ minWidth: 0 }}>
            <Watch size={16} color="var(--b-accent)" style={{ flexShrink: 0 }} aria-hidden="true" />
            <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)', whiteSpace: 'nowrap' }}>Casio Steps</span>
          </div>
          <span
            className="mono"
            style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--b-accent-text)', whiteSpace: 'nowrap' }}
          >
            {stepsToday.toLocaleString()} / {state.settings.stepGoal.toLocaleString()}
          </span>
        </div>

        <div className="progress-track">
          <div className={`progress-fill ${stepRatio >= 1 ? 'ok' : ''}`} style={{ transform: `scaleX(${stepRatio})` }} />
        </div>

        <div className="input-row">
          <input
            type="number"
            className="input mono"
            aria-label="Today's steps from Casio watch"
            style={{ minHeight: 40, padding: '8px 10px' }}
            value={stepDraft}
            onChange={(e) => setStepDraft(e.target.value)}
            onBlur={() => {
              const parsed = parseInt(stepDraft, 10);
              setStepDraft(null);
              if (Number.isFinite(parsed)) setSteps(parsed);
            }}
          />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setStepDraft(null); setSteps(stepsToday + 1000); }}>
            +1k
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setStepDraft(null); setSteps(stepsToday + 2500); }}>
            +2.5k
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => { setStepDraft(null); setSteps(parseInt(stepDraft, 10) || 0); }}
          >
            <Footprints size={14} aria-hidden="true" />
            <span>Save</span>
          </button>
        </div>
      </div>

      {/* WAI-ARIA Tab Bar */}
      <div className="tab-bar" role="tablist" aria-label="Gym sections" onKeyDown={handleTabKeyDown}>
        {GYM_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.id === 'photos' ? `Photos (${state.progressPhotos.length})` : item.label}
          </button>
        ))}
      </div>

      {tab === 'workouts' && (
        <>
          {/* Compact Rest Timer Bar */}
          <div className="surface-block surface-row stack-xs" style={{ padding: 'var(--sp-3)' }}>
            <div className="row">
              <Timer size={16} color="var(--b-accent-text)" aria-hidden="true" />
              <span className={restSec > 0 ? 'mono' : ''} style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                {restSec > 0
                  ? `Rest ${Math.floor(restSec / 60)}:${String(restSec % 60).padStart(2, '0')}`
                  : 'Rest Timer'}
              </span>
            </div>
            <div className="row">
              {[60, 90, 120].map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={restSec === s}
                  className={`btn btn-sm ${restSec === s ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => startRest(s)}
                >
                  {s}s
                </button>
              ))}
              {restSec > 0 && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => startRest(0)}>
                  Stop
                </button>
              )}
            </div>
          </div>

          {/* Collapsible + Log Workout Builder */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showWorkoutBuilder}
              onClick={() => setShowWorkoutBuilder((v) => !v)}
            >
              <span className="row">
                <Plus size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>Log Workout (Caliber / Casio)</span>
              </span>
              {showWorkoutBuilder ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>

            {showWorkoutBuilder && (
              <form className="disclosure-body" onSubmit={saveWorkout}>
                <div className="field-group">
                  <span className="field-label">Quick Template</span>
                  <div className="grid-3">
                    {(['Push', 'Pull', 'Legs'] as const).map((tpl) => (
                      <button
                        key={tpl}
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => loadTemplate(tpl)}
                      >
                        {tpl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Workout Name</span>
                    <input
                      className="input"
                      placeholder="e.g. Push Day"
                      value={woTitle}
                      onChange={(e) => setWoTitle(e.target.value)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Source</span>
                    <select
                      className="select"
                      value={woSource}
                      onChange={(e) => setWoSource(e.target.value as 'manual' | 'casio-gbdh2000')}
                    >
                      <option value="manual">Caliber / Manual</option>
                      <option value="casio-gbdh2000">Casio GBD-H2000</option>
                    </select>
                  </label>
                </div>

                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Duration (min)</span>
                    <input
                      type="number"
                      className="input mono"
                      value={woDuration}
                      onChange={(e) => setWoDuration(e.target.value)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Notes</span>
                    <input
                      className="input"
                      placeholder="Energy, PRs, HR..."
                      value={woNotes}
                      onChange={(e) => setWoNotes(e.target.value)}
                    />
                  </label>
                </div>

                <div className="field-group" style={{ paddingTop: 'var(--sp-2)', borderTop: '1px solid var(--line-subtle)' }}>
                  <label className="field-group">
                    <span className="field-label">Add Exercise</span>
                    <input
                      className="input"
                      placeholder="e.g. Bench Press"
                      value={exName}
                      onChange={(e) => setExName(e.target.value)}
                    />
                  </label>
                  <div className="grid-3">
                    <label className="field-group">
                      <span className="field-label">Sets</span>
                      <input type="number" className="input mono" value={exSets} onChange={(e) => setExSets(e.target.value)} />
                    </label>
                    <label className="field-group">
                      <span className="field-label">Reps</span>
                      <input type="number" className="input mono" value={exReps} onChange={(e) => setExReps(e.target.value)} />
                    </label>
                    <label className="field-group">
                      <span className="field-label">Weight (kg)</span>
                      <input type="number" step="0.5" className="input mono" value={exWeight} onChange={(e) => setExWeight(e.target.value)} />
                    </label>
                  </div>
                </div>

                {draftExercises.length > 0 && (
                  <div className="hairline-list">
                    {draftExercises.map((ex) => (
                      <div key={ex.id} className="hairline-row" style={{ alignItems: 'center', padding: '6px 0' }}>
                        <div className="meta-row">
                          <span style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>{ex.name}</span>
                          <span className="tag tag-accent mono">
                            {ex.sets.length}×{ex.sets[0]?.reps} @ {ex.sets[0]?.weightKg}kg
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          aria-label={`Remove ${ex.name}`}
                          onClick={() => removeDraftExercise(ex.id)}
                        >
                          <X size={15} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="input-row">
                  <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={addDraftExercise}>
                    <Plus size={15} aria-hidden="true" /> Add Exercise
                  </button>
                  <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                    Save Workout
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Personal Records Strip */}
          {prList.length > 0 && (
            <div className="panel-section">
              <span className="field-label">Personal Records</span>
              <div className="tag-row">
                {prList.map(([name, pr]) => (
                  <span key={name} className="tag tag-accent mono">
                    {name}: {pr.weightKg}kg × {pr.reps}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Recent Workouts List (Data First) */}
          {state.workouts.length === 0 ? (
            <div className="empty-state">
              <Dumbbell size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No workouts logged yet. Load a Push, Pull, or Legs template to start tracking PRs.</div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setShowWorkoutBuilder(true)}
              >
                <Plus size={14} aria-hidden="true" /> Log First Workout
              </button>
            </div>
          ) : (
            <div className="panel-section">
              <span className="field-label">Recent Workouts</span>
              <div className="hairline-list">
                {state.workouts.map((w) => {
                  const totalVol = w.exercises.reduce(
                    (acc, ex) => acc + ex.sets.reduce((s, st) => s + st.reps * st.weightKg, 0),
                    0
                  );
                  return (
                    <div key={w.id} className="hairline-row">
                      <div className="list-item-main">
                        <div className="list-item-title">{w.title}</div>
                        <div className="meta-row" style={{ marginTop: 3 }}>
                          <span className="mono" style={{ fontSize: 'var(--text-xs)' }}>{w.date}</span>
                          <span className="mono" style={{ fontSize: 'var(--text-xs)' }}>{w.durationMinutes}m</span>
                          <span className="tag">
                            {w.source === 'casio-gbdh2000' ? 'Casio GBD-H2000' : 'Strength Log'}
                          </span>
                          {totalVol > 0 && (
                            <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--b-accent-text)' }}>
                              {Math.round(totalVol).toLocaleString()} kg vol
                            </span>
                          )}
                        </div>
                        {w.exercises.length > 0 && (
                          <div className="tag-row" style={{ marginTop: 8 }}>
                            {w.exercises.map((ex) => {
                              const firstSet = ex.sets[0];
                              return (
                                <span key={ex.id} className="tag mono">
                                  {ex.name} {ex.sets.length}×{firstSet?.reps ?? 0}
                                  {firstSet && firstSet.weightKg > 0 ? ` @ ${firstSet.weightKg}kg` : ''}
                                </span>
                              );
                            })}
                          </div>
                        )}
                        {w.notes && <div className="list-item-meta">{w.notes}</div>}
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        aria-label={`Delete workout ${w.title}`}
                        onClick={() =>
                          updateState((prev) => ({ ...prev, workouts: prev.workouts.filter((x) => x.id !== w.id) }))
                        }
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'body' && (
        <>
          {/* Tokenized Body Weight Sparkline */}
          {weightSeries.length >= 2 && (
            <div className="panel-section">
              <div className="surface-row">
                <span className="field-label">Body Weight Trend ({weightSeries.length})</span>
                <span className="mono" style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--b-accent-text)' }}>
                  {weightSeries[weightSeries.length - 1].weightKg} kg
                </span>
              </div>
              {(() => {
                const vals = weightSeries.map((x) => x.weightKg);
                const min = Math.min(...vals) - 0.5;
                const max = Math.max(...vals) + 0.5;
                const coords = vals.map((v, i) => {
                  const x = (i / Math.max(1, vals.length - 1)) * 280 + 10;
                  const y = 60 - ((v - min) / Math.max(0.1, max - min)) * 48;
                  return { x, y };
                });
                const pts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
                return (
                  <svg viewBox="0 0 300 72" style={{ width: '100%', height: 72 }} aria-label="Body weight trend chart">
                    <line x1="10" y1="62" x2="290" y2="62" stroke="var(--line-subtle)" strokeWidth="1" />
                    <polyline
                      fill="none"
                      stroke="var(--b-accent)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={pts}
                    />
                    {coords.map((c, idx) => (
                      <circle key={idx} cx={c.x} cy={c.y} r="3" fill="var(--b-accent)" />
                    ))}
                  </svg>
                );
              })()}
            </div>
          )}

          {/* Collapsible Measurements Logger (with chestCm) */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showMeasForm}
              onClick={() => setShowMeasForm((v) => !v)}
            >
              <span className="row">
                <Ruler size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>Log Body Measurements</span>
              </span>
              {showMeasForm ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>

            {showMeasForm && (
              <form className="disclosure-body" onSubmit={saveMeasurement}>
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Weight (kg)</span>
                    <input type="number" step="0.1" className="input mono" placeholder="78.5" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Body Fat (%)</span>
                    <input type="number" step="0.1" className="input mono" placeholder="16.5" value={bodyFat} onChange={(e) => setBodyFat(e.target.value)} />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Waist (cm)</span>
                    <input type="number" step="0.5" className="input mono" placeholder="84" value={waistCm} onChange={(e) => setWaistCm(e.target.value)} />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Chest (cm)</span>
                    <input type="number" step="0.5" className="input mono" placeholder="102" value={chestCm} onChange={(e) => setChestCm(e.target.value)} />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Arms (cm)</span>
                    <input type="number" step="0.5" className="input mono" placeholder="37" value={armCm} onChange={(e) => setArmCm(e.target.value)} />
                  </label>
                </div>
                <button type="submit" className="btn btn-primary">
                  Save Measurements
                </button>
              </form>
            )}

            {state.measurements.length === 0 ? (
              <div className="empty-state">
                <Ruler size={20} color="var(--b-accent)" aria-hidden="true" />
                <div>No body measurements logged yet. Record weight or tape metrics to chart progress.</div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowMeasForm(true)}>
                  <Plus size={14} aria-hidden="true" /> Log First Check-In
                </button>
              </div>
            ) : (
              <div className="hairline-list">
                {state.measurements.slice(0, 8).map((m) => (
                  <div key={m.id} className="hairline-row">
                    <div className="list-item-main">
                      <div className="list-item-title mono">{m.date}</div>
                      <div className="meta-row mono" style={{ marginTop: 4 }}>
                        {m.weightKg !== undefined && <span className="tag tag-accent">{m.weightKg} kg</span>}
                        {m.bodyFatPct !== undefined && <span className="tag">{m.bodyFatPct}% BF</span>}
                        {m.waistCm !== undefined && <span className="tag">Waist {m.waistCm}cm</span>}
                        {m.chestCm !== undefined && <span className="tag">Chest {m.chestCm}cm</span>}
                        {m.armCm !== undefined && <span className="tag">Arms {m.armCm}cm</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-label={`Delete measurement from ${m.date}`}
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          measurements: prev.measurements.filter((x) => x.id !== m.id),
                        }))
                      }
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Gym & Physique Goals */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showGoalForm}
              onClick={() => setShowGoalForm((v) => !v)}
            >
              <span className="row">
                <Target size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>Add Physique Goal</span>
              </span>
              {showGoalForm ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>

            {showGoalForm && (
              <form className="disclosure-body" onSubmit={addGoal}>
                <label className="field-group">
                  <span className="field-label">Goal Title</span>
                  <input
                    className="input"
                    placeholder="e.g. 10 clean pull-ups"
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                  />
                </label>
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Target</span>
                    <input
                      className="input"
                      placeholder="e.g. 10 reps"
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(e.target.value)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Current Status</span>
                    <input
                      className="input"
                      placeholder="e.g. 4 reps"
                      value={goalCurrent}
                      onChange={(e) => setGoalCurrent(e.target.value)}
                    />
                  </label>
                </div>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} aria-hidden="true" /> Save Goal
                </button>
              </form>
            )}

            {state.gymGoals.length === 0 ? (
              <div className="empty-state">
                <Target size={20} color="var(--b-accent)" aria-hidden="true" />
                <div>No gym goals yet. Set one clear strength or step milestone.</div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowGoalForm(true)}>
                  <Plus size={14} aria-hidden="true" /> Add Goal
                </button>
              </div>
            ) : (
              <div className="hairline-list">
                {state.gymGoals.map((g) => {
                  const isEditing = editingGoalId === g.id;
                  return (
                    <div key={g.id} className="hairline-row">
                      <button
                        type="button"
                        className="check-hit"
                        aria-label={`Toggle goal ${g.title}`}
                        onClick={() => {
                          if (!g.completed) playWarmChime(state.settings.soundEnabled);
                          updateState((prev) => ({
                            ...prev,
                            gymGoals: prev.gymGoals.map((x) => (x.id === g.id ? { ...x, completed: !x.completed } : x)),
                          }));
                        }}
                      >
                        <span className={`check-circle ${g.completed ? 'checked' : ''}`}>
                          {g.completed && <Check size={13} aria-hidden="true" />}
                        </span>
                      </button>
                      <div className="list-item-main">
                        <div className={`list-item-title ${g.completed ? 'done' : ''}`}>{g.title}</div>
                        <div className="meta-row" style={{ marginTop: 4 }}>
                          <span className="tag">Target: {g.target}</span>
                          {!isEditing && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              title="Tap to update current progress"
                              onClick={() => {
                                setEditingGoalId(g.id);
                                setEditingGoalCurrent(g.current);
                              }}
                              style={{
                                background: 'var(--b-accent-soft)',
                                color: 'var(--b-accent-text)',
                                borderColor: 'var(--b-accent-border)',
                                fontSize: 'var(--text-xs)',
                              }}
                            >
                              Current: {g.current || 'Set progress'}
                            </button>
                          )}
                        </div>
                        {isEditing && (
                          <div className="input-row" style={{ marginTop: 8 }}>
                            <input
                              className="input"
                              aria-label={`Update current progress for ${g.title}`}
                              value={editingGoalCurrent}
                              onChange={(e) => setEditingGoalCurrent(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveGoalCurrent(g.id);
                              }}
                            />
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => saveGoalCurrent(g.id)}>
                              Save
                            </button>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        aria-label={`Delete goal ${g.title}`}
                        onClick={() =>
                          updateState((prev) => ({ ...prev, gymGoals: prev.gymGoals.filter((x) => x.id !== g.id) }))
                        }
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'photos' && (
        <>
          <div className="panel-section">
            <span className="field-label">Private Progress Photo (Device Only)</span>
            <div className="grid-2">
              <label className="field-group">
                <span className="field-label">Pose / Note</span>
                <input
                  className="input"
                  placeholder="Front relaxed"
                  value={photoNote}
                  onChange={(e) => setPhotoNote(e.target.value)}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Weight (kg)</span>
                <input
                  type="number"
                  step="0.1"
                  className="input mono"
                  placeholder="Optional"
                  value={photoWeight}
                  onChange={(e) => setPhotoWeight(e.target.value)}
                />
              </label>
            </div>
            {photoError && (
              <div
                role="alert"
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--rad-control)',
                  background: 'var(--semantic-danger-soft)',
                  color: 'var(--semantic-danger-text)',
                  fontSize: 'var(--text-sm)',
                }}
              >
                {photoError}
              </div>
            )}
            <label className="btn btn-primary" style={{ cursor: 'pointer', position: 'relative' }}>
              <Camera size={16} aria-hidden="true" />
              <span>{photoBusy ? 'Compressing...' : 'Add Progress Photo'}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={photoBusy}
                onChange={handlePhotoUpload}
              />
            </label>
          </div>

          {state.progressPhotos.length === 0 ? (
            <div className="empty-state">
              <Camera size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No progress photos yet. Photos stay 100% private in your device’s IndexedDB storage.</div>
            </div>
          ) : (
            <div className="photo-grid">
              {state.progressPhotos.map((p) => (
                <div key={p.id} className="photo-card">
                  {photoUrls[p.id] && <img src={photoUrls[p.id]} alt={`Progress ${p.date} ${p.note}`} />}
                  <div className="photo-card-caption">
                    <div style={{ minWidth: 0 }}>
                      <div className="mono" style={{ fontWeight: 600 }}>
                        {p.date}
                      </div>
                      <div className="meta-row" style={{ gap: 6, marginTop: 2 }}>
                        <span style={{ color: 'var(--ink-secondary)', fontSize: 'var(--text-xs)' }}>{p.note}</span>
                        {p.weightKg !== undefined && (
                          <span className="mono" style={{ color: 'var(--b-accent-text)', fontSize: 'var(--text-xs)' }}>
                            {p.weightKg}kg
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-label={`Delete photo from ${p.date}`}
                      onClick={() => removePhoto(p.id)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
