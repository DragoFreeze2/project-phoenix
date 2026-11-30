import React, { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { DIFFICULTY_LEVELS, inferMusclesForExercise } from '../../data/muscleAnatomy';
import type { MuscleGroup, WorkoutDifficulty, WorkoutExercise } from '../../types/phoenix';
import { DualMuscleSummarySvg } from './MuscleMapSvg';

interface WorkoutFinishFlowProps {
  workoutTitle: string;
  exercises: WorkoutExercise[];
  initialDifficulty?: WorkoutDifficulty;
  initialNotes?: string;
  onSave: (difficulty: WorkoutDifficulty | undefined, notes: string) => void;
  onCancel: () => void;
}

export const WorkoutFinishFlow: React.FC<WorkoutFinishFlowProps> = ({
  workoutTitle,
  exercises,
  initialDifficulty,
  initialNotes = '',
  onSave,
  onCancel,
}) => {
  const [step, setStep] = useState<'summary' | 'rate'>('summary');
  const [sliderIdx, setSliderIdx] = useState<number>(() => {
    if (!initialDifficulty) return -1;
    return DIFFICULTY_LEVELS.findIndex((d) => d.id === initialDifficulty);
  });
  const [notes, setNotes] = useState(initialNotes);

  const stats = useMemo(() => {
    const loggedExercises = exercises.filter((e) =>
      e.sets.some((s) => s.weightKg > 0 || s.reps > 0 || s.completed)
    );
    let totalSets = 0;
    let totalVolumeKg = 0;
    const primarySet = new Set<MuscleGroup>();
    const secondarySet = new Set<MuscleGroup>();

    for (const ex of loggedExercises) {
      const inf = inferMusclesForExercise(ex.name);
      const prim = ex.primaryMuscles?.length ? ex.primaryMuscles : inf.primary;
      const sec = ex.secondaryMuscles?.length ? ex.secondaryMuscles : inf.secondary;
      prim.forEach((m) => primarySet.add(m));
      sec.forEach((m) => secondarySet.add(m));

      for (const st of ex.sets) {
        if (st.weightKg > 0 || st.reps > 0 || st.completed) {
          totalSets += 1;
          totalVolumeKg += st.weightKg * st.reps;
        }
      }
    }

    return {
      exerciseCount: loggedExercises.length,
      totalSets,
      totalVolumeKg: Math.round(totalVolumeKg),
      primary: Array.from(primarySet),
      secondary: Array.from(secondarySet),
    };
  }, [exercises]);

  const activeDifficulty = sliderIdx >= 0 ? DIFFICULTY_LEVELS[sliderIdx] : null;

  return (
    <div className="panel-stack" style={{ paddingTop: 4 }}>
      <div className="row-between">
        <span className="section-label">
          {step === 'summary' ? 'Workout Complete' : 'Session Difficulty'}
        </span>
        <button type="button" className="sheet-close-btn" aria-label="Return to workout" onClick={onCancel}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {step === 'summary' ? (
        <div className="panel-section" style={{ alignItems: 'center', textAlign: 'center', gap: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 'var(--text-xl)', fontWeight: 700 }}>Nice job!</h3>
            <div className="meta-row" style={{ justifyContent: 'center', marginTop: 4 }}>
              Way to show up and get it done.
            </div>
          </div>

          <div className="workout-summary-hero">
            <div style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: 'var(--text-lg)' }}>{workoutTitle}</strong>
              <div>
                <div className="meta-row">Exercises</div>
                <strong className="mono" style={{ fontSize: 'var(--text-xl)' }}>{stats.exerciseCount}</strong>
              </div>
              <div>
                <div className="meta-row">Working Sets</div>
                <strong className="mono" style={{ fontSize: 'var(--text-lg)' }}>{stats.totalSets}</strong>
              </div>
              <div>
                <div className="meta-row">Total Volume</div>
                <strong className="mono" style={{ fontSize: 'var(--text-lg)', color: 'var(--b-accent-text)' }}>
                  {stats.totalVolumeKg.toLocaleString()} kg
                </strong>
              </div>
            </div>
            <DualMuscleSummarySvg primary={stats.primary} secondary={stats.secondary} />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={() => setStep('rate')}
          >
            Continue
          </button>
        </div>
      ) : (
        <div className="panel-section" style={{ alignItems: 'center', textAlign: 'center', gap: 16 }}>
          <h3 style={{ margin: 0, fontSize: 'var(--text-lg)', fontWeight: 700 }}>
            How hard did this workout feel?
          </h3>

          <div
            className="difficulty-dial"
            style={{
              borderColor: activeDifficulty ? activeDifficulty.colorVar : 'var(--line-strong)',
            }}
          >
            {activeDifficulty ? (
              <>
                <span style={{ fontSize: 'var(--text-lg)', fontWeight: 700 }}>{activeDifficulty.label}</span>
                <span style={{ fontSize: 28 }} aria-hidden="true">{activeDifficulty.emoji}</span>
              </>
            ) : (
              <span style={{ color: 'var(--ink-secondary)', fontWeight: 600 }}>Slide to rate</span>
            )}
          </div>

          <div style={{ width: '100%' }}>
            <input
              type="range"
              min={0}
              max={DIFFICULTY_LEVELS.length - 1}
              step={1}
              aria-label="Workout difficulty slider"
              className="difficulty-slider"
              value={sliderIdx < 0 ? 2 : sliderIdx}
              onChange={(e) => setSliderIdx(parseInt(e.target.value, 10))}
            />
            <div className="row-between" style={{ marginTop: 6, fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
              <span>Effortless</span>
              <span>Somewhat Difficult</span>
              <span>Exhausting</span>
            </div>
          </div>

          <label className="field-group" style={{ width: '100%', textAlign: 'left' }}>
            <span className="field-label">Session Note (optional)</span>
            <input
              className="input"
              placeholder="Energy, pump, or cues for next time…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={() => onSave(activeDifficulty?.id, notes.trim())}
          >
            <Check size={16} aria-hidden="true" />
            <span>Complete &amp; Save</span>
          </button>
        </div>
      )}
    </div>
  );
};
