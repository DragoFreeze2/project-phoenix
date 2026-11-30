import type { MuscleGroup, WorkoutDifficulty, WorkoutLog } from '../types/phoenix';

export interface MuscleMeta {
  id: MuscleGroup;
  label: string;
  view: 'front' | 'back' | 'both';
  region: 'push' | 'pull' | 'legs' | 'core';
  cue: string;
}

export const MUSCLE_CATALOG: MuscleMeta[] = [
  { id: 'upper-chest', label: 'Upper Chest', view: 'front', region: 'push', cue: 'Clavicular pectoralis — incline pressing & upward flys' },
  { id: 'mid-chest', label: 'Mid Chest', view: 'front', region: 'push', cue: 'Sternal pectoralis — horizontal bench & push variations' },
  { id: 'front-shoulders', label: 'Front Shoulders', view: 'front', region: 'push', cue: 'Anterior deltoid — overhead & incline pressing' },
  { id: 'mid-shoulders', label: 'Mid Shoulders', view: 'both', region: 'push', cue: 'Lateral deltoid — lateral raises & upright rows' },
  { id: 'rear-shoulders', label: 'Rear Shoulders', view: 'back', region: 'pull', cue: 'Posterior deltoid — face pulls, rows & reverse flys' },
  { id: 'biceps', label: 'Biceps', view: 'front', region: 'pull', cue: 'Elbow flexion & supination — curls & chin-ups' },
  { id: 'brachialis', label: 'Brachialis', view: 'front', region: 'pull', cue: 'Deep elbow flexor — hammer & neutral-grip curls' },
  { id: 'triceps', label: 'Triceps', view: 'back', region: 'push', cue: 'Elbow extension — pushdowns, dips & pressing lockout' },
  { id: 'forearms', label: 'Forearms', view: 'both', region: 'pull', cue: 'Grip & wrist stability — rows, carries & hammer curls' },
  { id: 'lats', label: 'Lats', view: 'back', region: 'pull', cue: 'Latissimus dorsi — pulldowns, pull-ups & low rows' },
  { id: 'rhomboids', label: 'Rhomboids', view: 'back', region: 'pull', cue: 'Scapular retraction — seated & chest-supported rows' },
  { id: 'teres-major', label: 'Teres Major', view: 'back', region: 'pull', cue: 'Upper-outer back width — rows & pulldowns' },
  { id: 'traps', label: 'Traps', view: 'back', region: 'pull', cue: 'Upper/mid trapezius — shrugs, rows & deadlifts' },
  { id: 'erector-spinae', label: 'Erector Spinae', view: 'back', region: 'core', cue: 'Spinal stability — hinges, squats & back extensions' },
  { id: 'abs', label: 'Abs', view: 'front', region: 'core', cue: 'Rectus abdominis — crunches, leg raises & bracing' },
  { id: 'obliques', label: 'Obliques', view: 'front', region: 'core', cue: 'Anti-rotation & trunk stability — pallof & side planks' },
  { id: 'quads', label: 'Quads', view: 'front', region: 'legs', cue: 'Knee extension — squats, leg press & extensions' },
  { id: 'hamstrings', label: 'Hamstrings', view: 'back', region: 'legs', cue: 'Hip hinge & knee flexion — RDLs & leg curls' },
  { id: 'glutes', label: 'Glutes', view: 'back', region: 'legs', cue: 'Hip extension — squats, RDLs, lunges & thrusts' },
  { id: 'calves', label: 'Calves', view: 'back', region: 'legs', cue: 'Ankle plantarflexion — standing & seated calf raises' },
];

export const MUSCLE_MAP: Record<MuscleGroup, MuscleMeta> = Object.fromEntries(
  MUSCLE_CATALOG.map((m) => [m.id, m])
) as Record<MuscleGroup, MuscleMeta>;

export function getMuscleLabel(id: MuscleGroup): string {
  return MUSCLE_MAP[id]?.label ?? id;
}

/** Picks 'front' or 'back' as the best default thumbnail orientation for an exercise's primary muscles. */
export function preferredMuscleView(primary: MuscleGroup[]): 'front' | 'back' {
  let frontScore = 0;
  let backScore = 0;
  for (const m of primary) {
    const view = MUSCLE_MAP[m]?.view ?? 'front';
    if (view === 'front') frontScore += 1;
    else if (view === 'back') backScore += 1;
    else {
      frontScore += 0.5;
      backScore += 0.5;
    }
  }
  return backScore > frontScore ? 'back' : 'front';
}

/** Smart muscle inference from exercise name so adding exercises feels effortless. */
export function inferMusclesForExercise(name: string): {
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
  defaultRepRange: string;
  defaultRestSeconds: number;
} {
  const n = name.toLowerCase();
  if (/incline.*(bench|press|dumbbell|chest)/.test(n)) {
    return { primary: ['upper-chest'], secondary: ['front-shoulders', 'triceps'], defaultRepRange: '8-10', defaultRestSeconds: 120 };
  }
  if (/bench|chest press|push.?up|dip|chest fly|pec/.test(n)) {
    return { primary: ['mid-chest'], secondary: ['front-shoulders', 'triceps'], defaultRepRange: '6-8', defaultRestSeconds: 120 };
  }
  if (/seated row|cable row|barbell row|dumbbell row|chest.?supported row|t-bar/.test(n)) {
    return { primary: ['lats', 'rhomboids'], secondary: ['rear-shoulders', 'biceps', 'forearms'], defaultRepRange: '8-10', defaultRestSeconds: 90 };
  }
  if (/pull.?up|chin.?up|lat pulldown|pulldown/.test(n)) {
    return { primary: ['lats', 'teres-major'], secondary: ['biceps', 'rhomboids', 'forearms'], defaultRepRange: '8-10', defaultRestSeconds: 120 };
  }
  if (/upright row|lateral raise|side raise/.test(n)) {
    return { primary: ['mid-shoulders'], secondary: ['traps', 'front-shoulders'], defaultRepRange: '10-12', defaultRestSeconds: 90 };
  }
  if (/overhead press|shoulder press|ohp|military press|arnold/.test(n)) {
    return { primary: ['front-shoulders', 'mid-shoulders'], secondary: ['triceps', 'traps'], defaultRepRange: '6-8', defaultRestSeconds: 120 };
  }
  if (/face pull|rear delt|reverse fly/.test(n)) {
    return { primary: ['rear-shoulders'], secondary: ['rhomboids', 'traps'], defaultRepRange: '12-15', defaultRestSeconds: 60 };
  }
  if (/tricep|pushdown|skull.?crusher|overhead extension/.test(n)) {
    return { primary: ['triceps'], secondary: ['forearms'], defaultRepRange: '10-12', defaultRestSeconds: 60 };
  }
  if (/hammer curl/.test(n)) {
    return { primary: ['brachialis', 'biceps'], secondary: ['forearms'], defaultRepRange: '10-12', defaultRestSeconds: 60 };
  }
  if (/curl|bicep/.test(n)) {
    return { primary: ['biceps'], secondary: ['forearms', 'brachialis'], defaultRepRange: '10-12', defaultRestSeconds: 60 };
  }
  if (/leg extension/.test(n)) {
    return { primary: ['quads'], secondary: [], defaultRepRange: '10-12', defaultRestSeconds: 90 };
  }
  if (/leg curl|hamstring/.test(n)) {
    return { primary: ['hamstrings'], secondary: ['calves'], defaultRepRange: '10-12', defaultRestSeconds: 90 };
  }
  if (/romanian|rdl|deadlift|hinge|good morning/.test(n)) {
    return { primary: ['hamstrings', 'glutes'], secondary: ['erector-spinae', 'forearms'], defaultRepRange: '6-8', defaultRestSeconds: 150 };
  }
  if (/squat|leg press|lunge|split squat|hack/.test(n)) {
    return { primary: ['quads', 'glutes'], secondary: ['hamstrings', 'erector-spinae'], defaultRepRange: '6-8', defaultRestSeconds: 150 };
  }
  if (/calf|calves/.test(n)) {
    return { primary: ['calves'], secondary: [], defaultRepRange: '12-15', defaultRestSeconds: 60 };
  }
  if (/back extension|hyperextension/.test(n)) {
    return { primary: ['erector-spinae', 'glutes'], secondary: ['hamstrings'], defaultRepRange: '10-12', defaultRestSeconds: 90 };
  }
  if (/crunch|plank|leg raise|ab |abs|core|pallof|woodchop/.test(n)) {
    return { primary: ['abs'], secondary: ['obliques'], defaultRepRange: '12-15', defaultRestSeconds: 60 };
  }
  return { primary: ['mid-chest'], secondary: ['front-shoulders'], defaultRepRange: '8-12', defaultRestSeconds: 90 };
}

/** Epley Estimated 1-Rep Max in kg (rounded to 1 decimal). */
export function estimate1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Number(weightKg.toFixed(1));
  return Number((weightKg * (1 + reps / 30)).toFixed(1));
}

export interface DifficultyConfig {
  id: WorkoutDifficulty;
  label: string;
  shortLabel: string;
  emoji: string;
  colorVar: string;
  value: number; // 1..5
}

export const DIFFICULTY_LEVELS: DifficultyConfig[] = [
  { id: 'effortless', label: 'Effortless', shortLabel: 'EFFORTLESS', emoji: '😴', colorVar: 'var(--semantic-ok)', value: 1 },
  { id: 'easy', label: 'Easy', shortLabel: 'EASY', emoji: '🤭', colorVar: 'var(--semantic-ok)', value: 2 },
  { id: 'somewhat-difficult', label: 'Somewhat Difficult', shortLabel: 'SOMEWHAT DIFFICULT', emoji: '🤔', colorVar: 'var(--semantic-warn)', value: 3 },
  { id: 'hard', label: 'Hard', shortLabel: 'HARD', emoji: '😮‍💨', colorVar: 'var(--accent-phoenix)', value: 4 },
  { id: 'exhausting', label: 'Exhausting', shortLabel: 'EXHAUSTING', emoji: '💀', colorVar: 'var(--semantic-danger)', value: 5 },
];

export function getDifficultyMeta(id?: WorkoutDifficulty): DifficultyConfig | null {
  if (!id) return null;
  return DIFFICULTY_LEVELS.find((d) => d.id === id) ?? null;
}

/**
 * Computes a Caliber-style Strength Balance percentage (0-100) across Push / Pull / Legs
 * over the last 30 days once at least 1 workout has been logged.
 */
export function computeStrengthBalance(workouts: WorkoutLog[]): {
  score: number | null;
  rating: string;
  setsByRegion: Record<'push' | 'pull' | 'legs' | 'core', number>;
} {
  const counts: Record<'push' | 'pull' | 'legs' | 'core', number> = { push: 0, pull: 0, legs: 0, core: 0 };
  if (workouts.length === 0) {
    return { score: null, rating: 'Log first workout', setsByRegion: counts };
  }

  for (const w of workouts.slice(0, 16)) {
    for (const ex of w.exercises) {
      const prim = ex.primaryMuscles?.length ? ex.primaryMuscles : inferMusclesForExercise(ex.name).primary;
      const setCount = Math.max(1, ex.sets.length);
      for (const m of prim) {
        const reg = MUSCLE_MAP[m]?.region ?? 'push';
        counts[reg] += setCount;
      }
    }
  }

  const coreThree = [counts.push, counts.pull, counts.legs];
  const total = coreThree[0] + coreThree[1] + coreThree[2];
  if (total === 0) return { score: 50, rating: 'BUILDING', setsByRegion: counts };

  const ideal = total / 3;
  const maxDev = Math.max(
    Math.abs(counts.push - ideal),
    Math.abs(counts.pull - ideal),
    Math.abs(counts.legs - ideal)
  );
  const ratio = Math.max(0, 1 - maxDev / (ideal * 1.55));
  const score = Math.round(45 + ratio * 55);
  const rating = score >= 85 ? 'EXCELLENT' : score >= 70 ? 'GOOD' : score >= 55 ? 'DEVELOPING' : 'UNBALANCED';
  return { score, rating, setsByRegion: counts };
}
