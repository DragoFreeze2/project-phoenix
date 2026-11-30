import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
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

const DIAL_PALETTE: Record<WorkoutDifficulty, { ring: string; bg: string }> = {
  effortless: { ring: '#2fd184', bg: 'rgba(47, 209, 132, 0.16)' },
  easy: { ring: '#5cd68d', bg: 'rgba(92, 214, 141, 0.16)' },
  'somewhat-difficult': { ring: '#ecc934', bg: 'rgba(236, 201, 52, 0.16)' },
  hard: { ring: '#f58838', bg: 'rgba(245, 136, 56, 0.18)' },
  exhausting: { ring: '#f44348', bg: 'rgba(244, 67, 72, 0.18)' },
};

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
  const activeColors = activeDifficulty ? DIAL_PALETTE[activeDifficulty.id] : null;

  return (
    <div className="cal-finish-screen">
      <div className="cal-finish-top">
        <button type="button" className="cal-circle-btn" aria-label="Return to workout" onClick={onCancel}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {step === 'summary' ? (
        <div className="cal-finish-body">
          <div style={{ textAlign: 'center' }}>
            <h2 className="cal-finish-heading">Nice job!</h2>
            <p className="cal-finish-sub">Way to show up and get it done! 💪</p>
          </div>

          <div className="cal-summary-card">
            <div className="cal-summary-stats">
              <strong className="cal-summary-title">{workoutTitle}</strong>
              <div>
                <div className="cal-summary-label">Exercises</div>
                <strong className="cal-summary-val">{stats.exerciseCount}</strong>
              </div>
              <div>
                <div className="cal-summary-label">Working Sets</div>
                <strong className="cal-summary-val">{stats.totalSets}</strong>
              </div>
              <div>
                <div className="cal-summary-label">Total Volume</div>
                <strong className="cal-summary-val">{stats.totalVolumeKg.toLocaleString()} kg</strong>
              </div>
            </div>
            <DualMuscleSummarySvg primary={stats.primary} secondary={stats.secondary} />
          </div>

          <div className="cal-finish-footer">
            <button type="button" className="cal-red-btn" onClick={() => setStep('rate')}>
              Continue
            </button>
          </div>
        </div>
      ) : (
        <div className="cal-finish-body">
          <h2 className="cal-finish-heading" style={{ textAlign: 'center' }}>
            How hard did this workout feel?
          </h2>

          {/* Exact Caliber Luminous Circular Rating Dial */}
          <div
            className="cal-diff-dial"
            style={{
              borderColor: activeColors ? activeColors.ring : '#2c3650',
              backgroundColor: activeColors ? activeColors.bg : '#141926',
            }}
          >
            {activeDifficulty ? (
              <div className="cal-diff-inner">
                <span>{activeDifficulty.label}</span>
                <span aria-hidden="true">{activeDifficulty.emoji}</span>
              </div>
            ) : (
              <span className="cal-diff-placeholder">Slide to rate</span>
            )}
          </div>

          <div className="cal-slider-pill">
            <input
              type="range"
              min={0}
              max={DIFFICULTY_LEVELS.length - 1}
              step={1}
              aria-label="Workout difficulty slider"
              className="cal-range-input"
              value={sliderIdx < 0 ? 2 : sliderIdx}
              onChange={(e) => setSliderIdx(parseInt(e.target.value, 10))}
            />
          </div>

          <label className="cal-field" style={{ width: '100%' }}>
            <span className="cal-field-label">Session Note (optional)</span>
            <input
              className="cal-input"
              placeholder="Energy, pump, or cues for next time…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          <div className="cal-finish-footer">
            <button
              type="button"
              className="cal-red-btn"
              onClick={() => onSave(activeDifficulty?.id, notes.trim())}
            >
              Continue
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
