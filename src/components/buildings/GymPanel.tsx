import React, { useEffect, useState } from 'react';
import { Camera, Check, Footprints, Plus, Trash2, Watch } from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import {
  compressImageFile,
  deleteProgressPhotoData,
  getAllProgressPhotoData,
  saveProgressPhotoData,
} from '../../store/photoDb';
import type { WorkoutExercise } from '../../types/phoenix';
import { clampNumber, newId } from '../../utils/safety';

type GymTab = 'workouts' | 'body' | 'photos';

export const GymPanel: React.FC = () => {
  const { state, todayKey, updateState } = usePhoenix();
  const [tab, setTab] = useState<GymTab>('workouts');

  // Casio GBD-H2000 step input
  const stepsToday = state.dailySteps[todayKey] ?? 0;
  const [stepDraft, setStepDraft] = useState(String(stepsToday));

  // New workout form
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
  const [armCm, setArmCm] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');

  // Progress photos from IndexedDB
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [photoNote, setPhotoNote] = useState('');
  const [photoWeight, setPhotoWeight] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);

  useEffect(() => {
    if (tab !== 'photos') return;
    getAllProgressPhotoData()
      .then(setPhotoUrls)
      .catch(() => {});
  }, [tab, state.progressPhotos.length]);

  const setSteps = (val: number) => {
    const clamped = Math.round(clampNumber(val, 0, 150000, 0));
    setStepDraft(String(clamped));
    updateState((prev) => ({
      ...prev,
      dailySteps: { ...prev.dailySteps, [todayKey]: clamped },
    }));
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

  const saveWorkout = (e: React.FormEvent) => {
    e.preventDefault();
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
  };

  const saveMeasurement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightKg && !bodyFat && !waistCm && !armCm) return;
    updateState((prev) => ({
      ...prev,
      measurements: [
        {
          id: newId('meas'),
          date: todayKey,
          weightKg: weightKg ? parseFloat(weightKg) : undefined,
          bodyFatPct: bodyFat ? parseFloat(bodyFat) : undefined,
          waistCm: waistCm ? parseFloat(waistCm) : undefined,
          armCm: armCm ? parseFloat(armCm) : undefined,
        },
        ...prev.measurements,
      ],
    }));
    setWeightKg('');
    setBodyFat('');
    setWaistCm('');
    setArmCm('');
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
          current: 'Started',
          completed: false,
        },
        ...prev.gymGoals,
      ],
    }));
    setGoalTitle('');
    setGoalTarget('');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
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

  return (
    <>
      <div className="surface-block field-group">
        <div className="surface-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Watch size={17} color="var(--brass)" />
            <span style={{ fontWeight: 600, fontSize: 14.5 }}>Casio GBD-H2000 Steps</span>
          </div>
          <span className="mono" style={{ fontSize: 14, color: 'var(--ember-text)' }}>
            {stepsToday.toLocaleString()} / {state.settings.stepGoal.toLocaleString()}
          </span>
        </div>

        <div className="progress-track">
          <div className="progress-fill sage" style={{ transform: `scaleX(${stepRatio})` }} />
        </div>

        <div className="input-row">
          <input
            type="number"
            className="input mono"
            aria-label="Today's steps from Casio watch"
            value={stepDraft}
            onChange={(e) => setStepDraft(e.target.value)}
            onBlur={() => setSteps(parseInt(stepDraft, 10) || 0)}
          />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSteps(stepsToday + 1000)}>
            +1k
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSteps(stepsToday + 2500)}>
            +2.5k
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setSteps(parseInt(stepDraft, 10) || 0)}
          >
            <Footprints size={14} /> Save
          </button>
        </div>
      </div>

      <div className="tabs-row" role="tablist" aria-label="Gym sections">
        <button type="button" className={`tab-btn ${tab === 'workouts' ? 'active' : ''}`} onClick={() => setTab('workouts')}>
          Workouts
        </button>
        <button type="button" className={`tab-btn ${tab === 'body' ? 'active' : ''}`} onClick={() => setTab('body')}>
          Body & Goals
        </button>
        <button type="button" className={`tab-btn ${tab === 'photos' ? 'active' : ''}`} onClick={() => setTab('photos')}>
          Photos ({state.progressPhotos.length})
        </button>
      </div>

      {tab === 'workouts' && (
        <>
          <form className="surface-block field-group" onSubmit={saveWorkout}>
            <div className="section-label">Log workout (Caliber / Casio GBD-H2000)</div>
            <div className="input-grid-2">
              <input
                className="input"
                placeholder="Workout name (e.g. Push Day)"
                value={woTitle}
                onChange={(e) => setWoTitle(e.target.value)}
              />
              <select
                className="select"
                aria-label="Workout source"
                value={woSource}
                onChange={(e) => setWoSource(e.target.value as 'manual' | 'casio-gbdh2000')}
              >
                <option value="manual">Manual / Caliber style</option>
                <option value="casio-gbdh2000">Casio GBD-H2000 Watch</option>
              </select>
            </div>

            <div className="input-grid-2">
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
                  placeholder="Energy, PRs, watch HR..."
                  value={woNotes}
                  onChange={(e) => setWoNotes(e.target.value)}
                />
              </label>
            </div>

            <div className="section-label" style={{ marginTop: 4, marginBottom: 4 }}>
              Add exercises
            </div>
            <input
              className="input"
              placeholder="Exercise (e.g. Bench Press, Pull-Ups)"
              value={exName}
              onChange={(e) => setExName(e.target.value)}
            />
            <div className="input-grid-3">
              <input
                type="number"
                className="input mono"
                aria-label="Sets"
                placeholder="Sets"
                value={exSets}
                onChange={(e) => setExSets(e.target.value)}
              />
              <input
                type="number"
                className="input mono"
                aria-label="Reps"
                placeholder="Reps"
                value={exReps}
                onChange={(e) => setExReps(e.target.value)}
              />
              <input
                type="number"
                step="0.5"
                className="input mono"
                aria-label="Weight kg"
                placeholder="kg"
                value={exWeight}
                onChange={(e) => setExWeight(e.target.value)}
              />
            </div>

            <div className="input-row">
              <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={addDraftExercise}>
                <Plus size={15} /> Add Exercise
              </button>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                Save Workout
              </button>
            </div>

            {draftExercises.length > 0 && (
              <div className="tag-row">
                {draftExercises.map((ex) => (
                  <span key={ex.id} className="tag ember">
                    {ex.name} ({ex.sets.length}×{ex.sets[0]?.reps} @ {ex.sets[0]?.weightKg}kg)
                  </span>
                ))}
              </div>
            )}
          </form>

          <div className="list-stack">
            {state.workouts.map((w) => {
              const totalVol = w.exercises.reduce(
                (acc, ex) => acc + ex.sets.reduce((s, st) => s + st.reps * st.weightKg, 0),
                0
              );
              return (
                <div key={w.id} className="list-item">
                  <div className="list-item-main">
                    <div className="list-item-title">{w.title}</div>
                    <div className="list-item-meta">
                      {w.date} · {w.durationMinutes}m ·{' '}
                      {w.source === 'casio-gbdh2000' ? 'Casio GBD-H2000' : 'Strength Log'}
                      {totalVol > 0 ? ` · ${Math.round(totalVol).toLocaleString()} kg vol` : ''}
                    </div>
                    {w.exercises.length > 0 && (
                      <div className="tag-row" style={{ marginTop: 6 }}>
                        {w.exercises.map((ex) => (
                          <span key={ex.id} className="tag">
                            {ex.name} {ex.sets.length}×{ex.sets[0]?.reps}
                          </span>
                        ))}
                      </div>
                    )}
                    {w.notes && <div className="list-item-meta">{w.notes}</div>}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label="Delete workout"
                    onClick={() =>
                      updateState((prev) => ({ ...prev, workouts: prev.workouts.filter((x) => x.id !== w.id) }))
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'body' && (
        <>
          <form className="surface-block field-group" onSubmit={saveMeasurement}>
            <div className="section-label">Log body measurements</div>
            <div className="input-grid-2">
              <input
                type="number"
                step="0.1"
                className="input mono"
                placeholder="Weight (kg)"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
              />
              <input
                type="number"
                step="0.1"
                className="input mono"
                placeholder="Body fat (%)"
                value={bodyFat}
                onChange={(e) => setBodyFat(e.target.value)}
              />
              <input
                type="number"
                step="0.5"
                className="input mono"
                placeholder="Waist (cm)"
                value={waistCm}
                onChange={(e) => setWaistCm(e.target.value)}
              />
              <input
                type="number"
                step="0.5"
                className="input mono"
                placeholder="Arms (cm)"
                value={armCm}
                onChange={(e) => setArmCm(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary">
              Record Measurements
            </button>
          </form>

          {state.measurements.length > 0 && (
            <div className="list-stack">
              {state.measurements.slice(0, 6).map((m) => (
                <div key={m.id} className="list-item">
                  <div className="list-item-main">
                    <div className="list-item-title mono">{m.date}</div>
                    <div className="list-item-meta mono">
                      {[
                        m.weightKg ? `${m.weightKg}kg` : null,
                        m.bodyFatPct ? `${m.bodyFatPct}% BF` : null,
                        m.waistCm ? `Waist ${m.waistCm}cm` : null,
                        m.armCm ? `Arm ${m.armCm}cm` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form className="surface-block field-group" onSubmit={addGoal}>
            <div className="section-label">Gym & physique goals</div>
            <div className="input-grid-2">
              <input
                className="input"
                placeholder="Goal (e.g. 10 clean pull-ups)"
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
              />
              <input
                className="input"
                placeholder="Target (e.g. 10 reps)"
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-secondary">
              <Plus size={15} /> Add Goal
            </button>
          </form>

          <div className="list-stack">
            {state.gymGoals.map((g) => (
              <div key={g.id} className="list-item">
                <button
                  type="button"
                  aria-label={`Toggle goal ${g.title}`}
                  className={`check-circle ${g.completed ? 'checked' : ''}`}
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      gymGoals: prev.gymGoals.map((x) => (x.id === g.id ? { ...x, completed: !x.completed } : x)),
                    }))
                  }
                >
                  {g.completed && <Check size={14} />}
                </button>
                <div className="list-item-main">
                  <div className={`list-item-title ${g.completed ? 'done' : ''}`}>{g.title}</div>
                  <div className="list-item-meta">Target: {g.target}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label="Delete goal"
                  onClick={() =>
                    updateState((prev) => ({ ...prev, gymGoals: prev.gymGoals.filter((x) => x.id !== g.id) }))
                  }
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'photos' && (
        <>
          <div className="surface-block field-group">
            <div className="section-label">Private local progress photos (stored on device)</div>
            <div className="input-grid-2">
              <input
                className="input"
                placeholder="Pose / note (e.g. Front relaxed)"
                value={photoNote}
                onChange={(e) => setPhotoNote(e.target.value)}
              />
              <input
                type="number"
                step="0.1"
                className="input mono"
                placeholder="Weight kg (opt)"
                value={photoWeight}
                onChange={(e) => setPhotoWeight(e.target.value)}
              />
            </div>
            <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
              <Camera size={16} /> {photoBusy ? 'Compressing...' : 'Add Progress Photo'}
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                disabled={photoBusy}
                onChange={handlePhotoUpload}
              />
            </label>
          </div>

          {state.progressPhotos.length === 0 ? (
            <div className="empty-state">
              No progress photos yet. Photos stay 100% private in your device’s IndexedDB storage.
            </div>
          ) : (
            <div className="photo-grid">
              {state.progressPhotos.map((p) => (
                <div key={p.id} className="photo-card">
                  {photoUrls[p.id] && <img src={photoUrls[p.id]} alt={`Progress ${p.date} ${p.note}`} />}
                  <div className="photo-card-caption">
                    <div>
                      <div className="mono" style={{ fontWeight: 600 }}>
                        {p.date}
                      </div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: 11.5 }}>
                        {p.note} {p.weightKg ? `· ${p.weightKg}kg` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label="Delete photo"
                      onClick={() => removePhoto(p.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
};
