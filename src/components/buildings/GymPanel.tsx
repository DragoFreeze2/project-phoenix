import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Dumbbell,
  Edit3,
  Flame,
  Footprints,
  Home,
  LineChart,
  MoreHorizontal,
  MoreVertical,
  Play,
  Plus,
  Scale,
  SlidersHorizontal,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import {
  MUSCLE_CATALOG,
  computeStrengthBalance,
  getDifficultyMeta,
  inferMusclesForExercise,
} from '../../data/muscleAnatomy';
import { usePhoenix } from '../../store/phoenixContext';
import {
  compressImageFile,
  deleteProgressPhotoData,
  getAllProgressPhotoData,
  saveProgressPhotoData,
} from '../../store/photoDb';
import type {
  FoodEntry,
  GymPlan,
  GymPlanExercise,
  GymPlanWorkout,
  MuscleGroup,
  ProgressPhotoMeta,
  WorkoutDifficulty,
  WorkoutExercise,
  WorkoutLog,
} from '../../types/phoenix';
import { clampNumber, newId } from '../../utils/safety';
import { ConnectedAppsView } from '../gym/ConnectedAppsView';
import { ExerciseTrackerView } from '../gym/ExerciseTrackerView';
import {
  DualMuscleSummarySvg,
  ExerciseMuscleThumb,
  MusclesInvolvedCard,
} from '../gym/MuscleMapSvg';
import { ProgressChartsView } from '../gym/ProgressChartsView';
import { WorkoutFinishFlow } from '../gym/WorkoutFinishFlow';

interface GymPanelProps {
  onOpenPhoenixAI?: (prompt: string) => void;
}

type GymNavTab = 'home' | 'plans' | 'progress' | 'more';
type PlansSubTab = 'workouts' | 'nutrition';
type WorkoutDetailTab = 'exercises' | 'overview' | 'notes';
type MoreSubTab = 'photos' | 'apps';

interface ActiveWorkoutSession {
  editingWorkoutId?: string;
  date: string;
  title: string;
  planId?: string;
  planWorkoutId?: string;
  startedAt: number;
  exercises: WorkoutExercise[];
  difficulty?: WorkoutDifficulty;
  notes: string;
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function getMondayOfWeek(dateKey: string, weekOffset: number): Date {
  const base = parseDateKey(dateKey);
  base.setDate(base.getDate() + weekOffset * 7);
  const dow = base.getDay(); // 0=Sun..6=Sat
  const diff = dow === 0 ? -6 : 1 - dow;
  base.setDate(base.getDate() + diff);
  return base;
}

function formatDurationSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s}s`;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const GymPanel: React.FC<GymPanelProps> = ({ onOpenPhoenixAI }) => {
  const { state, todayKey, updateState } = usePhoenix();

  // Top-level navigation
  const [navTab, setNavTab] = useState<GymNavTab>('home');
  const [plansSubTab, setPlansSubTab] = useState<PlansSubTab>('workouts');
  const [moreSubTab, setMoreSubTab] = useState<MoreSubTab>('apps');

  // Home calendar state
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [showFabMenu, setShowFabMenu] = useState(false);
  const [showStartPicker, setShowStartPicker] = useState(false);

  // Home timeline workout action sheet & modals
  const [workoutMenuTarget, setWorkoutMenuTarget] = useState<WorkoutLog | null>(null);
  const [summaryModalWorkout, setSummaryModalWorkout] = useState<WorkoutLog | null>(null);
  const [moveModalWorkout, setMoveModalWorkout] = useState<WorkoutLog | null>(null);
  const [moveDateDraft, setMoveDateDraft] = useState(todayKey);

  // Plans & Workout Detail state
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [selectedPlanWorkoutId, setSelectedPlanWorkoutId] = useState<string | null>(null);
  const [workoutDetailTab, setWorkoutDetailTab] = useState<WorkoutDetailTab>('exercises');
  const [dismissedStartBanner, setDismissedStartBanner] = useState(false);
  const [reorderingPlanId, setReorderingPlanId] = useState<string | null>(null);
  const [planMenuTarget, setPlanMenuTarget] = useState<GymPlan | null>(null);

  // Plan / Workout / Exercise creation forms
  const [showCreatePlan, setShowCreatePlan] = useState(false);
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanType, setNewPlanType] = useState<'gym' | 'home'>('gym');
  const [renamingPlanId, setRenamingPlanId] = useState<string | null>(null);
  const [renamePlanDraft, setRenamePlanDraft] = useState('');

  const [addingWorkoutToPlanId, setAddingWorkoutToPlanId] = useState<string | null>(null);
  const [newWorkoutName, setNewWorkoutName] = useState('');

  const [showAddExercise, setShowAddExercise] = useState(false);
  const [exNameDraft, setExNameDraft] = useState('');
  const [exSetsDraft, setExSetsDraft] = useState('3');
  const [exRepsDraft, setExRepsDraft] = useState('8-10');
  const [exRestDraft, setExRestDraft] = useState('120');
  const [exPrimaryOverride, setExPrimaryOverride] = useState<MuscleGroup[] | null>(null);
  const [exSecondaryOverride, setExSecondaryOverride] = useState<MuscleGroup[] | null>(null);
  const [showMuscleEditor, setShowMuscleEditor] = useState(false);

  // Active workout session state
  const [activeSession, setActiveSession] = useState<ActiveWorkoutSession | null>(null);
  const [trackingExerciseId, setTrackingExerciseId] = useState<string | null>(null);
  const [showFinishFlow, setShowFinishFlow] = useState(false);
  const [quickAddSessionExName, setQuickAddSessionExName] = useState('');
  const [showQuickAddSessionEx, setShowQuickAddSessionEx] = useState(false);

  // Nutrition state (Plans -> Nutrition)
  const [showFoodForm, setShowFoodForm] = useState(false);
  const [showTargetsForm, setShowTargetsForm] = useState(false);
  const [foodMeal, setFoodMeal] = useState<FoodEntry['meal']>('lunch');
  const [foodName, setFoodName] = useState('');
  const [foodCal, setFoodCal] = useState('');
  const [foodPro, setFoodPro] = useState('');
  const [foodCarbs, setFoodCarbs] = useState('');
  const [foodFat, setFoodFat] = useState('');
  const [saveAsStaple, setSaveAsStaple] = useState(false);

  const [targetCalDraft, setTargetCalDraft] = useState<string | null>(null);
  const [targetProDraft, setTargetProDraft] = useState<string | null>(null);
  const [targetCarbDraft, setTargetCarbDraft] = useState<string | null>(null);
  const [targetFatDraft, setTargetFatDraft] = useState<string | null>(null);
  const [targetWaterDraft, setTargetWaterDraft] = useState<string | null>(null);

  // Progress Photos state (More -> Photos)
  const [photoDataMap, setPhotoDataMap] = useState<Record<string, string>>({});
  const [photoNote, setPhotoNote] = useState('');
  const [photoPose, setPhotoPose] = useState<'front' | 'side' | 'back'>('front');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    getAllProgressPhotoData()
      .then((map) => {
        if (active) setPhotoDataMap(map);
      })
      .catch(() => {
        // IndexedDB unavailable in private sandbox
      });
    return () => {
      active = false;
    };
  }, []);

  // Derived data
  const strengthBalance = useMemo(() => computeStrengthBalance(state.workouts), [state.workouts]);

  const weekDays = useMemo(() => {
    const monday = getMondayOfWeek(todayKey, weekOffset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const key = toDateKey(d);
      const hasWorkout = state.workouts.some((w) => w.date === key);
      const hasCardio = state.cardioEntries.some((c) => c.date === key);
      const hasNutrition = state.foodEntries.some((f) => f.date === key);
      const hasBody = state.measurements.some((m) => m.date === key);
      const hasSteps = (state.dailySteps[key] ?? 0) > 0;
      return {
        key,
        initial: WEEKDAY_INITIALS[i],
        dayNum: d.getDate(),
        isToday: key === todayKey,
        hasWorkout,
        hasCardio,
        hasNutrition,
        hasBody,
        hasSteps,
      };
    });
  }, [todayKey, weekOffset, state.workouts, state.cardioEntries, state.foodEntries, state.measurements, state.dailySteps]);

  // Selected day timeline items
  const dayWorkouts = useMemo(
    () => state.workouts.filter((w) => w.date === selectedDate),
    [state.workouts, selectedDate]
  );
  const dayCardio = useMemo(
    () => state.cardioEntries.filter((c) => c.date === selectedDate),
    [state.cardioEntries, selectedDate]
  );
  const dayFoods = useMemo(
    () => state.foodEntries.filter((f) => f.date === selectedDate),
    [state.foodEntries, selectedDate]
  );
  const dayNutritionTotals = useMemo(
    () =>
      dayFoods.reduce(
        (acc, f) => ({
          calories: acc.calories + f.calories,
          protein: acc.protein + f.protein,
          carbs: acc.carbs + f.carbs,
          fat: acc.fat + f.fat,
        }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 }
      ),
    [dayFoods]
  );
  const dayMeasurement = useMemo(
    () => state.measurements.find((m) => m.date === selectedDate),
    [state.measurements, selectedDate]
  );
  const daySteps = state.dailySteps[selectedDate] ?? 0;

  // Today's nutrition totals (for Plans -> Nutrition)
  const todayFoods = useMemo(
    () => state.foodEntries.filter((f) => f.date === todayKey),
    [state.foodEntries, todayKey]
  );
  const todayMacros = useMemo(
    () =>
      todayFoods.reduce(
        (acc, f) => ({
          calories: acc.calories + f.calories,
          protein: acc.protein + f.protein,
          carbs: acc.carbs + f.carbs,
          fat: acc.fat + f.fat,
        }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 }
      ),
    [todayFoods]
  );
  const waterToday = state.dailyWater[todayKey] ?? 0;

  // Selected Plan & Plan Workout
  const selectedPlan = useMemo(
    () => state.gymPlans.find((p) => p.id === selectedPlanId) ?? null,
    [state.gymPlans, selectedPlanId]
  );
  const selectedPlanWorkout = useMemo(
    () => selectedPlan?.workouts.find((w) => w.id === selectedPlanWorkoutId) ?? null,
    [selectedPlan, selectedPlanWorkoutId]
  );

  // Inferred muscles for Add Exercise draft
  const inferredDraftMuscles = useMemo(
    () => inferMusclesForExercise(exNameDraft || 'Bench Press'),
    [exNameDraft]
  );
  const draftPrimaryMuscles = exPrimaryOverride ?? inferredDraftMuscles.primary;
  const draftSecondaryMuscles = exSecondaryOverride ?? inferredDraftMuscles.secondary;

  /* ---------------- Plan & Workout CRUD ---------------- */

  const handleCreatePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlanName.trim();
    if (!trimmed) return;
    const plan: GymPlan = {
      id: newId('plan'),
      name: trimmed,
      locationType: newPlanType,
      workouts: [],
      createdAt: todayKey,
    };
    updateState((prev) => ({
      ...prev,
      gymPlans: [plan, ...prev.gymPlans],
    }));
    setNewPlanName('');
    setShowCreatePlan(false);
    setSelectedPlanId(plan.id);
    setAddingWorkoutToPlanId(plan.id);
  };

  const handleAddWorkoutToPlan = (e: React.FormEvent, planId: string) => {
    e.preventDefault();
    const trimmed = newWorkoutName.trim();
    if (!trimmed) return;
    const workout: GymPlanWorkout = {
      id: newId('pwo'),
      name: trimmed,
      exercises: [],
    };
    updateState((prev) => ({
      ...prev,
      gymPlans: prev.gymPlans.map((p) =>
        p.id === planId ? { ...p, workouts: [...p.workouts, workout] } : p
      ),
    }));
    setNewWorkoutName('');
    setAddingWorkoutToPlanId(null);
    setSelectedPlanId(planId);
    setSelectedPlanWorkoutId(workout.id);
    setWorkoutDetailTab('exercises');
  };

  const handleDuplicatePlan = (plan: GymPlan) => {
    const copy: GymPlan = {
      ...plan,
      id: newId('plan'),
      name: `${plan.name} (Copy)`,
      createdAt: todayKey,
      workouts: plan.workouts.map((w) => ({
        ...w,
        id: newId('pwo'),
        exercises: w.exercises.map((ex) => ({ ...ex, id: newId('pex') })),
      })),
    };
    updateState((prev) => ({ ...prev, gymPlans: [copy, ...prev.gymPlans] }));
    setPlanMenuTarget(null);
  };

  const handleTogglePlanType = (plan: GymPlan) => {
    const nextType = plan.locationType === 'gym' ? 'home' : 'gym';
    updateState((prev) => ({
      ...prev,
      gymPlans: prev.gymPlans.map((p) => (p.id === plan.id ? { ...p, locationType: nextType } : p)),
    }));
    setPlanMenuTarget(null);
  };

  const handleRenamePlanSubmit = (e: React.FormEvent, planId: string) => {
    e.preventDefault();
    const trimmed = renamePlanDraft.trim();
    if (!trimmed) return;
    updateState((prev) => ({
      ...prev,
      gymPlans: prev.gymPlans.map((p) => (p.id === planId ? { ...p, name: trimmed } : p)),
    }));
    setRenamingPlanId(null);
  };

  const handleDeletePlan = (planId: string) => {
    updateState((prev) => ({
      ...prev,
      gymPlans: prev.gymPlans.filter((p) => p.id !== planId),
    }));
    if (selectedPlanId === planId) {
      setSelectedPlanId(null);
      setSelectedPlanWorkoutId(null);
    }
    setPlanMenuTarget(null);
  };

  const handleMovePlanWorkout = (planId: string, idx: number, dir: -1 | 1) => {
    updateState((prev) => ({
      ...prev,
      gymPlans: prev.gymPlans.map((p) => {
        if (p.id !== planId) return p;
        const target = idx + dir;
        if (target < 0 || target >= p.workouts.length) return p;
        const next = [...p.workouts];
        [next[idx], next[target]] = [next[target], next[idx]];
        return { ...p, workouts: next };
      }),
    }));
  };

  const handleDeletePlanWorkout = (planId: string, workoutId: string) => {
    updateState((prev) => ({
      ...prev,
      gymPlans: prev.gymPlans.map((p) =>
        p.id === planId ? { ...p, workouts: p.workouts.filter((w) => w.id !== workoutId) } : p
      ),
    }));
    if (selectedPlanWorkoutId === workoutId) {
      setSelectedPlanWorkoutId(null);
    }
  };

  const handleAddExerciseToPlanWorkout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan || !selectedPlanWorkout) return;
    const trimmed = exNameDraft.trim();
    if (!trimmed) return;
    const targetSets = Math.round(clampNumber(parseInt(exSetsDraft, 10) || 3, 1, 15, 3));
    const restSeconds = Math.round(clampNumber(parseInt(exRestDraft, 10) || 120, 15, 600, 120));
    const ex: GymPlanExercise = {
      id: newId('pex'),
      name: trimmed,
      targetSets,
      repRange: exRepsDraft.trim() || '8-10',
      restSeconds,
      primaryMuscles: draftPrimaryMuscles.length ? draftPrimaryMuscles : ['mid-chest'],
      secondaryMuscles: draftSecondaryMuscles,
    };

    updateState((prev) => ({
      ...prev,
      gymPlans: prev.gymPlans.map((p) =>
        p.id === selectedPlan.id
          ? {
              ...p,
              workouts: p.workouts.map((w) =>
                w.id === selectedPlanWorkout.id ? { ...w, exercises: [...w.exercises, ex] } : w
              ),
            }
          : p
      ),
    }));

    setExNameDraft('');
    setExPrimaryOverride(null);
    setExSecondaryOverride(null);
    setShowMuscleEditor(false);
    setShowAddExercise(false);
  };

  const handleDeletePlanExercise = (planId: string, workoutId: string, exerciseId: string) => {
    updateState((prev) => ({
      ...prev,
      gymPlans: prev.gymPlans.map((p) =>
        p.id === planId
          ? {
              ...p,
              workouts: p.workouts.map((w) =>
                w.id === workoutId
                  ? { ...w, exercises: w.exercises.filter((ex) => ex.id !== exerciseId) }
                  : w
              ),
            }
          : p
      ),
    }));
  };

  /* ---------------- Active Workout Session ---------------- */

  const startSessionFromPlanWorkout = (plan: GymPlan, workout: GymPlanWorkout, date = selectedDate) => {
    const exercises: WorkoutExercise[] = workout.exercises.map((pex) => {
      // Prefill sets count from plan, leaving weights/reps ready to log
      return {
        id: newId('wex'),
        name: pex.name,
        primaryMuscles: pex.primaryMuscles,
        secondaryMuscles: pex.secondaryMuscles,
        repRange: pex.repRange,
        restSeconds: pex.restSeconds,
        sets: Array.from({ length: Math.max(1, pex.targetSets) }, () => ({
          weightKg: 0,
          reps: 0,
          completed: false,
        })),
      };
    });
    setActiveSession({
      date,
      title: workout.name,
      planId: plan.id,
      planWorkoutId: workout.id,
      startedAt: Date.now(),
      exercises,
      notes: '',
    });
    setTrackingExerciseId(null);
    setShowFinishFlow(false);
    setShowStartPicker(false);
    setShowFabMenu(false);
  };

  const startQuickEmptySession = (title = 'Strength Workout', date = selectedDate) => {
    setActiveSession({
      date,
      title,
      startedAt: Date.now(),
      exercises: [],
      notes: '',
    });
    setTrackingExerciseId(null);
    setShowFinishFlow(false);
    setShowStartPicker(false);
    setShowFabMenu(false);
    setShowQuickAddSessionEx(true);
  };

  const openExistingWorkoutForEdit = (wo: WorkoutLog) => {
    setActiveSession({
      editingWorkoutId: wo.id,
      date: wo.date,
      title: wo.title,
      planId: wo.planId,
      planWorkoutId: wo.planWorkoutId,
      startedAt: Date.now() - wo.durationMinutes * 60000,
      exercises: wo.exercises.map((e) => ({
        ...e,
        sets: e.sets.map((s) => ({ ...s })),
      })),
      difficulty: wo.difficulty,
      notes: wo.notes,
    });
    setTrackingExerciseId(null);
    setShowFinishFlow(false);
    setWorkoutMenuTarget(null);
  };

  const handleQuickAddExerciseToSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const trimmed = quickAddSessionExName.trim();
    if (!trimmed) return;
    const inf = inferMusclesForExercise(trimmed);
    const ex: WorkoutExercise = {
      id: newId('wex'),
      name: trimmed,
      primaryMuscles: inf.primary,
      secondaryMuscles: inf.secondary,
      repRange: inf.defaultRepRange,
      restSeconds: inf.defaultRestSeconds,
      sets: [
        { weightKg: 0, reps: 0, completed: false },
        { weightKg: 0, reps: 0, completed: false },
        { weightKg: 0, reps: 0, completed: false },
      ],
    };
    setActiveSession({
      ...activeSession,
      exercises: [...activeSession.exercises, ex],
    });
    setQuickAddSessionExName('');
    setShowQuickAddSessionEx(false);
    setTrackingExerciseId(ex.id);
  };

  const handleSaveCompletedSession = (difficulty: WorkoutDifficulty | undefined, notes: string) => {
    if (!activeSession) return;
    const elapsedMin = Math.max(1, Math.round((Date.now() - activeSession.startedAt) / 60000));
    const cleanedExercises = activeSession.exercises
      .map((ex) => ({
        ...ex,
        sets: ex.sets.filter((s) => s.weightKg > 0 || s.reps > 0 || s.completed),
      }))
      .filter((ex) => ex.sets.length > 0);

    const log: WorkoutLog = {
      id: activeSession.editingWorkoutId ?? newId('wo'),
      date: activeSession.date,
      title: activeSession.title,
      planId: activeSession.planId,
      planWorkoutId: activeSession.planWorkoutId,
      source: 'manual',
      durationMinutes: clampNumber(elapsedMin, 1, 300, 45),
      difficulty,
      notes,
      exercises: cleanedExercises.length > 0 ? cleanedExercises : activeSession.exercises,
    };

    updateState((prev) => {
      const exists = prev.workouts.some((w) => w.id === log.id);
      return {
        ...prev,
        workouts: exists
          ? prev.workouts.map((w) => (w.id === log.id ? log : w))
          : [log, ...prev.workouts],
      };
    });

    setSelectedDate(log.date);
    setActiveSession(null);
    setTrackingExerciseId(null);
    setShowFinishFlow(false);
    setNavTab('home');
  };

  /* ---------------- Nutrition CRUD ---------------- */

  const handleLogFood = (e: React.FormEvent) => {
    e.preventDefault();
    const name = foodName.trim();
    if (!name) return;
    const entry: FoodEntry = {
      id: newId('food'),
      date: todayKey,
      meal: foodMeal,
      name,
      calories: Math.round(clampNumber(parseFloat(foodCal) || 0, 0, 5000, 0)),
      protein: Math.round(clampNumber(parseFloat(foodPro) || 0, 0, 350, 0)),
      carbs: Math.round(clampNumber(parseFloat(foodCarbs) || 0, 0, 600, 0)),
      fat: Math.round(clampNumber(parseFloat(foodFat) || 0, 0, 250, 0)),
    };
    updateState((prev) => ({
      ...prev,
      foodEntries: [entry, ...prev.foodEntries],
      customStaples: saveAsStaple
        ? [
            {
              id: newId('staple'),
              name: entry.name,
              meal: entry.meal,
              calories: entry.calories,
              protein: entry.protein,
              carbs: entry.carbs,
              fat: entry.fat,
            },
            ...prev.customStaples,
          ]
        : prev.customStaples,
    }));
    setFoodName('');
    setFoodCal('');
    setFoodPro('');
    setFoodCarbs('');
    setFoodFat('');
    setSaveAsStaple(false);
    setShowFoodForm(false);
  };

  const handleQuickLogStaple = (stapleId: string) => {
    const st = state.customStaples.find((s) => s.id === stapleId);
    if (!st) return;
    const entry: FoodEntry = {
      id: newId('food'),
      date: todayKey,
      meal: st.meal,
      name: st.name,
      calories: st.calories,
      protein: st.protein,
      carbs: st.carbs,
      fat: st.fat,
    };
    updateState((prev) => ({ ...prev, foodEntries: [entry, ...prev.foodEntries] }));
  };

  const handleAddWater = (deltaLiters: number) => {
    updateState((prev) => {
      const nextVal = Number(clampNumber((prev.dailyWater[todayKey] ?? 0) + deltaLiters, 0, 12, 0).toFixed(2));
      return { ...prev, dailyWater: { ...prev.dailyWater, [todayKey]: nextVal } };
    });
  };

  const handleSaveTargets = (e: React.FormEvent) => {
    e.preventDefault();
    updateState((prev) => ({
      ...prev,
      nutritionTargets: {
        calories: Math.round(clampNumber(parseFloat(targetCalDraft ?? String(prev.nutritionTargets.calories)) || 2200, 1000, 6000, 2200)),
        protein: Math.round(clampNumber(parseFloat(targetProDraft ?? String(prev.nutritionTargets.protein)) || 160, 40, 400, 160)),
        carbs: Math.round(clampNumber(parseFloat(targetCarbDraft ?? String(prev.nutritionTargets.carbs)) || 220, 0, 800, 220)),
        fat: Math.round(clampNumber(parseFloat(targetFatDraft ?? String(prev.nutritionTargets.fat)) || 70, 20, 250, 70)),
        waterLiters: Number(clampNumber(parseFloat(targetWaterDraft ?? String(prev.nutritionTargets.waterLiters)) || 3, 0.5, 10, 3).toFixed(1)),
      },
    }));
    setTargetCalDraft(null);
    setTargetProDraft(null);
    setTargetCarbDraft(null);
    setTargetFatDraft(null);
    setTargetWaterDraft(null);
    setShowTargetsForm(false);
  };

  /* ---------------- Progress Photos CRUD ---------------- */

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoUploading(true);
    setPhotoError(null);
    try {
      const dataUrl = await compressImageFile(file, 960);
      const id = newId('photo');
      await saveProgressPhotoData(id, dataUrl);
      const latestWeight = [...state.measurements]
        .sort((a, b) => b.date.localeCompare(a.date))
        .find((m) => m.weightKg !== undefined)?.weightKg;
      const meta: ProgressPhotoMeta = {
        id,
        date: todayKey,
        weightKg: latestWeight,
        pose: photoPose,
        note: photoNote.trim(),
      };
      setPhotoDataMap((prev) => ({ ...prev, [id]: dataUrl }));
      updateState((prev) => ({
        ...prev,
        progressPhotos: [meta, ...prev.progressPhotos],
      }));
      setPhotoNote('');
    } catch {
      setPhotoError('Could not process photo. Try another image.');
    } finally {
      setPhotoUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeletePhoto = async (id: string) => {
    try {
      await deleteProgressPhotoData(id);
    } catch {
      // Ignore IDB errors on delete
    }
    setPhotoDataMap((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setCompareIds((prev) => prev.filter((x) => x !== id));
    updateState((prev) => ({
      ...prev,
      progressPhotos: prev.progressPhotos.filter((p) => p.id !== id),
    }));
  };

  const toggleComparePhoto = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  /* ========================================================================
     RENDER: ACTIVE WORKOUT SESSION (Overrides main 4-tab view until saved/exited)
     ======================================================================== */
  if (activeSession) {
    if (showFinishFlow) {
      return (
        <WorkoutFinishFlow
          workoutTitle={activeSession.title}
          exercises={activeSession.exercises}
          initialDifficulty={activeSession.difficulty}
          initialNotes={activeSession.notes}
          onSave={handleSaveCompletedSession}
          onCancel={() => setShowFinishFlow(false)}
        />
      );
    }

    const trackingEx = trackingExerciseId
      ? activeSession.exercises.find((e) => e.id === trackingExerciseId) ?? null
      : null;

    if (trackingEx) {
      const linkedPlan = state.gymPlans.find((p) => p.id === activeSession.planId);
      const linkedPlanWorkout = linkedPlan?.workouts.find((w) => w.id === activeSession.planWorkoutId);
      const matchedPlanEx = linkedPlanWorkout?.exercises.find(
        (pe) => pe.name.trim().toLowerCase() === trackingEx.name.trim().toLowerCase()
      );
      const noteKey = trackingEx.name.trim().toLowerCase();

      return (
        <ExerciseTrackerView
          exercise={trackingEx}
          planExercise={matchedPlanEx}
          allWorkouts={state.workouts.filter((w) => w.id !== activeSession.editingWorkoutId)}
          note={state.exerciseNotes[noteKey] ?? ''}
          soundEnabled={state.settings.soundEnabled}
          onChangeSets={(sets) =>
            setActiveSession((prev) =>
              prev
                ? {
                    ...prev,
                    exercises: prev.exercises.map((ex) =>
                      ex.id === trackingEx.id ? { ...ex, sets } : ex
                    ),
                  }
                : prev
            )
          }
          onUpdatePlanOverview={
            linkedPlan && linkedPlanWorkout && matchedPlanEx
              ? (patch) =>
                  updateState((prev) => ({
                    ...prev,
                    gymPlans: prev.gymPlans.map((p) =>
                      p.id === linkedPlan.id
                        ? {
                            ...p,
                            workouts: p.workouts.map((w) =>
                              w.id === linkedPlanWorkout.id
                                ? {
                                    ...w,
                                    exercises: w.exercises.map((pe) =>
                                      pe.id === matchedPlanEx.id ? { ...pe, ...patch } : pe
                                    ),
                                  }
                                : w
                            ),
                          }
                        : p
                    ),
                  }))
              : undefined
          }
          onChangeNote={(text) =>
            updateState((prev) => ({
              ...prev,
              exerciseNotes: { ...prev.exerciseNotes, [noteKey]: text },
            }))
          }
          onBack={() => setTrackingExerciseId(null)}
        />
      );
    }

    // Active Workout Exercise List
    return (
      <div className="panel-stack">
        <div className="row-between">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setActiveSession(null)}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Exit</span>
          </button>
          <span className="tag accent mono">{activeSession.date}</span>
        </div>

        <div className="row-between">
          <div>
            <h3 style={{ margin: 0, fontSize: 'var(--text-xl)', fontWeight: 700 }}>{activeSession.title}</h3>
            <div className="meta-row" style={{ marginTop: 2 }}>
              Tap an exercise to log sets (kg), rest timer, stopwatch &amp; plate math.
            </div>
          </div>
        </div>

        {activeSession.exercises.length === 0 ? (
          <div className="empty-state">
            <Dumbbell size={26} style={{ color: 'var(--ink-muted)' }} aria-hidden="true" />
            <span>Add your first exercise below to start tracking sets.</span>
          </div>
        ) : (
          <div className="list-stack">
            {activeSession.exercises.map((ex) => {
              const inf = inferMusclesForExercise(ex.name);
              const prim = ex.primaryMuscles?.length ? ex.primaryMuscles : inf.primary;
              const sec = ex.secondaryMuscles?.length ? ex.secondaryMuscles : inf.secondary;
              const completedSets = ex.sets.filter((s) => s.completed || (s.weightKg > 0 && s.reps > 0)).length;

              return (
                <button
                  key={ex.id}
                  type="button"
                  className="exercise-row-card"
                  onClick={() => setTrackingExerciseId(ex.id)}
                >
                  <ExerciseMuscleThumb primary={prim} secondary={sec} size={46} />
                  <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                    <strong style={{ display: 'block', fontSize: 'var(--text-base)', color: 'var(--ink-primary)' }}>
                      {ex.name}
                    </strong>
                    <div className="row-wrap" style={{ marginTop: 6, gap: 6 }}>
                      <span className="sets-reps-pill mono">
                        {ex.sets.length} sets × {ex.repRange || inf.defaultRepRange} reps
                      </span>
                      {completedSets > 0 && (
                        <span className="tag ok mono">
                          {completedSets}/{ex.sets.length} done
                        </span>
                      )}
                    </div>
                  </div>
                  <ChevronRight size={18} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}

        {showQuickAddSessionEx ? (
          <form className="panel-section" onSubmit={handleQuickAddExerciseToSession}>
            <label className="field-group">
              <span className="field-label">Exercise Name</span>
              <input
                className="input"
                placeholder="e.g. Incline Dumbbell Press"
                value={quickAddSessionExName}
                onChange={(e) => setQuickAddSessionExName(e.target.value)}
                autoFocus
              />
            </label>
            <div className="row" style={{ gap: 8 }}>
              <button type="submit" className="btn btn-primary btn-sm" style={{ flex: 1 }}>
                Add &amp; Track
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowQuickAddSessionEx(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowQuickAddSessionEx(true)}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Add Exercise</span>
          </button>
        )}

        <button
          type="button"
          className="btn btn-primary"
          disabled={activeSession.exercises.length === 0}
          onClick={() => setShowFinishFlow(true)}
        >
          <Check size={16} aria-hidden="true" />
          <span>Complete Workout</span>
        </button>
      </div>
    );
  }

  /* ========================================================================
     RENDER: MAIN 4-TAB GYM INTERFACE (Home | Plans | Progress | More)
     ======================================================================== */
  const hasTimelineItems =
    dayWorkouts.length > 0 ||
    dayCardio.length > 0 ||
    dayFoods.length > 0 ||
    Boolean(dayMeasurement) ||
    daySteps > 0;

  return (
    <div className="panel-stack gym-root">
      {/* 4-Tab Bar: Home | Plans | Progress | More (NO Social, NO Upgrade, NO Library) */}
      <div className="tab-bar" role="tablist" aria-label="Gym sections">
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'plans', label: 'Plans', icon: Dumbbell },
            { id: 'progress', label: 'Progress', icon: LineChart },
            { id: 'more', label: 'More', icon: SlidersHorizontal },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={navTab === t.id}
              className={`tab-btn ${navTab === t.id ? 'active' : ''}`}
              onClick={() => {
                setNavTab(t.id);
                setShowFabMenu(false);
              }}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ============================================================
          HOME TAB
         ============================================================ */}
      {navTab === 'home' && (
        <>
          {/* Strength Balance Gauge */}
          <div className="panel-section">
            <div className="row-between">
              <span className="section-label" style={{ margin: 0 }}>Strength Balance</span>
              <span className="tag mono">
                {strengthBalance.score !== null ? `${strengthBalance.score}% · ${strengthBalance.rating}` : 'Clean Slate'}
              </span>
            </div>

            <div className="strength-gauge-row">
              <svg viewBox="0 0 140 78" className="strength-gauge" aria-hidden="true">
                <path
                  d="M 16 68 A 54 54 0 0 1 124 68"
                  fill="none"
                  stroke="var(--bg-canvas)"
                  strokeWidth="10"
                  strokeLinecap="round"
                />
                <path
                  d="M 16 68 A 54 54 0 0 1 124 68"
                  fill="none"
                  stroke="var(--b-accent)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray="170"
                  strokeDashoffset={
                    strengthBalance.score !== null ? 170 - (170 * strengthBalance.score) / 100 : 170
                  }
                />
                <text
                  x="70"
                  y="54"
                  textAnchor="middle"
                  fill="var(--ink-primary)"
                  fontSize="19"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                >
                  {strengthBalance.score !== null ? `${strengthBalance.score}%` : '—'}
                </text>
                <text
                  x="70"
                  y="70"
                  textAnchor="middle"
                  fill="var(--ink-muted)"
                  fontSize="8.5"
                  fontWeight="600"
                >
                  {strengthBalance.rating}
                </text>
              </svg>

              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="row-between" style={{ fontSize: 'var(--text-xs)' }}>
                  <span style={{ color: 'var(--ink-secondary)' }}>Push sets</span>
                  <strong className="mono">{strengthBalance.setsByRegion.push}</strong>
                </div>
                <div className="row-between" style={{ fontSize: 'var(--text-xs)' }}>
                  <span style={{ color: 'var(--ink-secondary)' }}>Pull sets</span>
                  <strong className="mono">{strengthBalance.setsByRegion.pull}</strong>
                </div>
                <div className="row-between" style={{ fontSize: 'var(--text-xs)' }}>
                  <span style={{ color: 'var(--ink-secondary)' }}>Legs sets</span>
                  <strong className="mono">{strengthBalance.setsByRegion.legs}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* This Week Calendar Strip (M-S with checkmarks + color-coded activity dots) */}
          <div className="panel-section">
            <div className="row-between">
              <strong style={{ fontSize: 'var(--text-base)' }}>
                {weekOffset === 0 ? 'This Week' : weekOffset === -1 ? 'Last Week' : `Week of ${weekDays[0]?.key}`}
              </strong>
              <div className="row" style={{ gap: 4 }}>
                {weekOffset !== 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ minHeight: 32, padding: '2px 8px' }}
                    onClick={() => {
                      setWeekOffset(0);
                      setSelectedDate(todayKey);
                    }}
                  >
                    Today
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ minWidth: 34, minHeight: 34, padding: 4 }}
                  aria-label="Previous week"
                  onClick={() => setWeekOffset((w) => w - 1)}
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ minWidth: 34, minHeight: 34, padding: 4 }}
                  aria-label="Next week"
                  onClick={() => setWeekOffset((w) => w + 1)}
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="week-strip" role="listbox" aria-label="Select day of week">
              {weekDays.map((d) => {
                const isSelected = d.key === selectedDate;
                return (
                  <button
                    key={d.key}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`week-day-btn ${isSelected ? 'selected' : ''} ${d.isToday ? 'today' : ''}`}
                    onClick={() => setSelectedDate(d.key)}
                  >
                    <span className="week-day-initial">{d.initial}</span>
                    <span className={`week-day-circle ${d.hasWorkout ? 'checked' : ''}`}>
                      {d.hasWorkout ? <Check size={13} aria-hidden="true" /> : d.dayNum}
                    </span>
                    <span className="week-dots" aria-hidden="true">
                      {d.hasWorkout && <span className="dot dot-workout" />}
                      {d.hasCardio && <span className="dot dot-cardio" />}
                      {d.hasNutrition && <span className="dot dot-nutrition" />}
                      {d.hasBody && <span className="dot dot-body" />}
                      {d.hasSteps && <span className="dot dot-steps" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Timeline Feed */}
          <div className="panel-section">
            <div className="row-between">
              <span className="section-label" style={{ margin: 0 }}>
                {selectedDate === todayKey ? 'Today' : selectedDate}
              </span>
              <span className="meta-row">Metric (kg · km · cm)</span>
            </div>

            {!hasTimelineItems ? (
              <div className="empty-state" style={{ padding: '22px 14px' }}>
                <Dumbbell size={26} style={{ color: 'var(--ink-muted)' }} aria-hidden="true" />
                <strong style={{ color: 'var(--ink-primary)' }}>Nothing logged for {selectedDate === todayKey ? 'today' : selectedDate}</strong>
                <span>Tap + to start a strength workout, log nutrition, or snap a progress photo. Weight, body fat &amp; steps sync automatically via Apple Health.</span>
              </div>
            ) : (
              <div className="hairline-list">
                {/* Strength Workouts */}
                {dayWorkouts.map((wo) => {
                  const diff = getDifficultyMeta(wo.difficulty);
                  return (
                    <div key={wo.id} className="hairline-row timeline-row">
                      <button
                        type="button"
                        className="timeline-main-btn"
                        onClick={() => openExistingWorkoutForEdit(wo)}
                      >
                        <span className="timeline-icon workout">
                          <Dumbbell size={16} aria-hidden="true" />
                        </span>
                        <div style={{ minWidth: 0, textAlign: 'left' }}>
                          <strong style={{ display: 'block', fontSize: 'var(--text-base)', color: 'var(--ink-primary)' }}>
                            {wo.title}
                          </strong>
                          <div className="meta-row" style={{ marginTop: 2 }}>
                            <span>{wo.exercises.length} exercises</span>
                            <span>{wo.durationMinutes} min</span>
                            {diff && (
                              <span className="tag" style={{ color: diff.colorVar }}>
                                {diff.emoji} {diff.label}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ minWidth: 38, minHeight: 38, padding: 6 }}
                        aria-label={`More options for ${wo.title}`}
                        onClick={() => setWorkoutMenuTarget(wo)}
                      >
                        <MoreHorizontal size={18} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}

                {/* Synced Cardio */}
                {dayCardio.map((c) => (
                  <div key={c.id} className="hairline-row timeline-row">
                    <div className="row" style={{ gap: 12 }}>
                      <span className="timeline-icon cardio">
                        <Activity size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <strong style={{ display: 'block', fontSize: 'var(--text-base)' }}>{c.activity}</strong>
                        <div className="meta-row" style={{ marginTop: 2 }}>
                          <span className="mono">{formatDurationSeconds(c.durationSeconds)}</span>
                          {c.distanceKm !== undefined && <span className="mono">{c.distanceKm} km</span>}
                          <span className="tag">{c.source === 'strava' ? 'Strava' : 'Apple Health'}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Nutrition Summary Row */}
                {dayFoods.length > 0 && (
                  <button
                    type="button"
                    className="hairline-row timeline-row timeline-main-btn"
                    onClick={() => {
                      setNavTab('plans');
                      setPlansSubTab('nutrition');
                    }}
                  >
                    <span className="timeline-icon nutrition">
                      <Flame size={16} aria-hidden="true" />
                    </span>
                    <div style={{ flex: 1, textAlign: 'left' }}>
                      <strong style={{ display: 'block', fontSize: 'var(--text-base)', color: 'var(--ink-primary)' }}>
                        Nutrition
                      </strong>
                      <div className="meta-row mono" style={{ marginTop: 2 }}>
                        <span>{dayNutritionTotals.calories} kcal</span>
                        <span>P {dayNutritionTotals.protein}g</span>
                        <span>C {dayNutritionTotals.carbs}g</span>
                        <span>F {dayNutritionTotals.fat}g</span>
                      </div>
                    </div>
                    <ChevronRight size={16} style={{ color: 'var(--ink-muted)' }} aria-hidden="true" />
                  </button>
                )}

                {/* Synced Body Stats (Eufy -> Apple Health) */}
                {dayMeasurement && (
                  <div className="hairline-row timeline-row">
                    <div className="row" style={{ gap: 12 }}>
                      <span className="timeline-icon body">
                        <Scale size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <strong style={{ display: 'block', fontSize: 'var(--text-base)' }}>Body Stats</strong>
                        <div className="meta-row mono" style={{ marginTop: 2 }}>
                          {dayMeasurement.weightKg !== undefined && <span>{dayMeasurement.weightKg} kg</span>}
                          {dayMeasurement.bodyFatPct !== undefined && <span>{dayMeasurement.bodyFatPct}% BF</span>}
                          {dayMeasurement.waistCm !== undefined && <span>{dayMeasurement.waistCm} cm waist</span>}
                          <span className="tag">Eufy · Health</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Synced Steps (Casio GBD-H2000 -> Apple Health) */}
                {daySteps > 0 && (
                  <div className="hairline-row timeline-row">
                    <div className="row" style={{ gap: 12 }}>
                      <span className="timeline-icon steps">
                        <Footprints size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <strong style={{ display: 'block', fontSize: 'var(--text-base)' }}>Steps</strong>
                        <div className="meta-row mono" style={{ marginTop: 2 }}>
                          <span>{daySteps.toLocaleString()} steps</span>
                          <span className="tag">Casio · Health</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Floating + Quick Action Bar (Sticky inside Gym panel, ONLY 3 user-approved actions) */}
          <div className="gym-fab-wrap">
            <button
              type="button"
              className="gym-fab"
              aria-label="Log gym activity"
              onClick={() => setShowFabMenu(true)}
            >
              <Plus size={22} aria-hidden="true" />
            </button>
          </div>
        </>
      )}

      {/* ============================================================
          PLANS TAB (Workouts | Nutrition)
         ============================================================ */}
      {navTab === 'plans' && (
        <>
          <div className="tab-bar" role="tablist" aria-label="Plans sub-sections">
            <button
              type="button"
              role="tab"
              aria-selected={plansSubTab === 'workouts'}
              className={`tab-btn ${plansSubTab === 'workouts' ? 'active' : ''}`}
              onClick={() => setPlansSubTab('workouts')}
            >
              <Dumbbell size={14} aria-hidden="true" />
              <span>Workouts</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={plansSubTab === 'nutrition'}
              className={`tab-btn ${plansSubTab === 'nutrition' ? 'active' : ''}`}
              onClick={() => setPlansSubTab('nutrition')}
            >
              <Utensils size={14} aria-hidden="true" />
              <span>Nutrition</span>
            </button>
          </div>

          {/* ---------- PLANS -> WORKOUTS ---------- */}
          {plansSubTab === 'workouts' && (
            <>
              {/* Workout Detail View (Exercises | Overview | Notes) */}
              {selectedPlan && selectedPlanWorkout ? (
                <div className="panel-stack">
                  <div className="row-between">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setSelectedPlanWorkoutId(null)}
                    >
                      <ArrowLeft size={15} aria-hidden="true" />
                      <span>{selectedPlan.name}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => startSessionFromPlanWorkout(selectedPlan, selectedPlanWorkout)}
                    >
                      <Play size={14} aria-hidden="true" />
                      <span>Start Workout</span>
                    </button>
                  </div>

                  <div>
                    <h3 style={{ margin: 0, fontSize: 'var(--text-xl)', fontWeight: 700 }}>
                      {selectedPlanWorkout.name}
                    </h3>
                    <div className="meta-row" style={{ marginTop: 2 }}>
                      <span>{selectedPlanWorkout.exercises.length} exercises</span>
                      <span>
                        {selectedPlanWorkout.exercises.reduce((s, ex) => s + ex.targetSets, 0)} total sets
                      </span>
                    </div>
                  </div>

                  {/* Dismissible Start Workout -> shortcut banner (IMG_3184) */}
                  {!dismissedStartBanner && selectedPlanWorkout.exercises.length > 0 && (
                    <div className="start-shortcut-banner">
                      <button
                        type="button"
                        className="start-shortcut-main"
                        onClick={() => startSessionFromPlanWorkout(selectedPlan, selectedPlanWorkout)}
                      >
                        <div>
                          <div style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>
                            Ready to train?
                          </div>
                          <strong style={{ fontSize: 'var(--text-base)', color: 'var(--ink-primary)' }}>
                            Start Workout
                          </strong>
                        </div>
                        <ArrowRight size={18} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ minWidth: 34, minHeight: 34, padding: 4 }}
                        aria-label="Dismiss shortcut"
                        onClick={() => setDismissedStartBanner(true)}
                      >
                        <X size={15} aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {/* Exercises | Overview | Notes */}
                  <div className="tab-bar" role="tablist" aria-label="Workout detail tabs">
                    {(
                      [
                        { id: 'exercises', label: 'Exercises' },
                        { id: 'overview', label: 'Overview' },
                        { id: 'notes', label: 'Notes' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={workoutDetailTab === t.id}
                        className={`tab-btn ${workoutDetailTab === t.id ? 'active' : ''}`}
                        onClick={() => setWorkoutDetailTab(t.id)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {workoutDetailTab === 'exercises' && (
                    <>
                      {selectedPlanWorkout.exercises.length === 0 ? (
                        <div className="empty-state">
                          <Dumbbell size={26} style={{ color: 'var(--ink-muted)' }} aria-hidden="true" />
                          <span>No exercises in {selectedPlanWorkout.name} yet.</span>
                        </div>
                      ) : (
                        <div className="list-stack">
                          {selectedPlanWorkout.exercises.map((ex) => (
                            <div key={ex.id} className="exercise-row-card static">
                              <ExerciseMuscleThumb
                                primary={ex.primaryMuscles}
                                secondary={ex.secondaryMuscles}
                                size={46}
                              />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <strong style={{ display: 'block', fontSize: 'var(--text-base)' }}>
                                  {ex.name}
                                </strong>
                                <div className="row-wrap" style={{ marginTop: 6, gap: 6 }}>
                                  <span className="sets-reps-pill mono">
                                    {ex.targetSets} sets × {ex.repRange} reps
                                  </span>
                                  <span className="tag mono">{ex.restSeconds}s rest</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                className="btn btn-ghost"
                                style={{ minWidth: 36, minHeight: 36, padding: 6 }}
                                aria-label={`Delete ${ex.name}`}
                                onClick={() =>
                                  handleDeletePlanExercise(selectedPlan.id, selectedPlanWorkout.id, ex.id)
                                }
                              >
                                <Trash2 size={15} aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {showAddExercise ? (
                        <form className="panel-section" onSubmit={handleAddExerciseToPlanWorkout}>
                          <div className="row-between">
                            <span className="section-label" style={{ margin: 0 }}>Add Exercise</span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setShowAddExercise(false)}
                            >
                              Cancel
                            </button>
                          </div>

                          <label className="field-group">
                            <span className="field-label">Exercise Name</span>
                            <input
                              className="input"
                              placeholder="e.g. Barbell Bench Press, Seated Cable Row"
                              value={exNameDraft}
                              onChange={(e) => {
                                setExNameDraft(e.target.value);
                                setExPrimaryOverride(null);
                                setExSecondaryOverride(null);
                              }}
                              required
                            />
                          </label>

                          <div className="input-grid-3">
                            <label className="field-group">
                              <span className="field-label">Sets</span>
                              <input
                                type="number"
                                min={1}
                                max={15}
                                className="input mono"
                                value={exSetsDraft}
                                onChange={(e) => setExSetsDraft(e.target.value)}
                              />
                            </label>
                            <label className="field-group">
                              <span className="field-label">Rep Range</span>
                              <input
                                className="input mono"
                                placeholder="6-8"
                                value={exRepsDraft}
                                onChange={(e) => setExRepsDraft(e.target.value)}
                              />
                            </label>
                            <label className="field-group">
                              <span className="field-label">Rest (sec)</span>
                              <input
                                type="number"
                                min={15}
                                max={600}
                                step={15}
                                className="input mono"
                                value={exRestDraft}
                                onChange={(e) => setExRestDraft(e.target.value)}
                              />
                            </label>
                          </div>

                          {/* Live auto-inferred Muscle preview + optional customizer */}
                          <div className="row-between" style={{ paddingTop: 4 }}>
                            <div className="row" style={{ gap: 10 }}>
                              <ExerciseMuscleThumb
                                primary={draftPrimaryMuscles}
                                secondary={draftSecondaryMuscles}
                                size={40}
                              />
                              <div className="meta-row">
                                Auto-detected muscles ({draftPrimaryMuscles.length} primary)
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setShowMuscleEditor((v) => !v)}
                            >
                              {showMuscleEditor ? 'Done' : 'Edit Muscles'}
                            </button>
                          </div>

                          {showMuscleEditor && (
                            <div className="row-wrap" style={{ gap: 6 }}>
                              {MUSCLE_CATALOG.map((m) => {
                                const isPrim = draftPrimaryMuscles.includes(m.id);
                                const isSec = draftSecondaryMuscles.includes(m.id);
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    className={`muscle-chip ${isPrim ? 'primary' : isSec ? 'secondary' : ''}`}
                                    onClick={() => {
                                      if (isPrim) {
                                        setExPrimaryOverride(draftPrimaryMuscles.filter((x) => x !== m.id));
                                        setExSecondaryOverride([...draftSecondaryMuscles, m.id]);
                                      } else if (isSec) {
                                        setExSecondaryOverride(draftSecondaryMuscles.filter((x) => x !== m.id));
                                      } else {
                                        setExPrimaryOverride([...draftPrimaryMuscles, m.id]);
                                      }
                                    }}
                                  >
                                    {m.label} {isPrim ? '(1°)' : isSec ? '(2°)' : ''}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          <button type="submit" className="btn btn-primary">
                            <Plus size={15} aria-hidden="true" />
                            <span>Save Exercise</span>
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setShowAddExercise(true)}
                        >
                          <Plus size={15} aria-hidden="true" />
                          <span>Add Exercise</span>
                        </button>
                      )}
                    </>
                  )}

                  {workoutDetailTab === 'overview' && (() => {
                    const primSet = new Set<MuscleGroup>();
                    const secSet = new Set<MuscleGroup>();
                    for (const ex of selectedPlanWorkout.exercises) {
                      ex.primaryMuscles.forEach((m) => primSet.add(m));
                      ex.secondaryMuscles.forEach((m) => {
                        if (!primSet.has(m)) secSet.add(m);
                      });
                    }
                    return (
                      <MusclesInvolvedCard
                        primary={Array.from(primSet)}
                        secondary={Array.from(secSet)}
                      />
                    );
                  })()}

                  {workoutDetailTab === 'notes' && (() => {
                    const past = state.workouts.filter(
                      (w) =>
                        w.planWorkoutId === selectedPlanWorkout.id ||
                        w.title.trim().toLowerCase() === selectedPlanWorkout.name.trim().toLowerCase()
                    );
                    if (past.length === 0) {
                      return (
                        <div className="empty-state">
                          <span>Completed session notes and difficulty ratings for {selectedPlanWorkout.name} will appear here.</span>
                        </div>
                      );
                    }
                    return (
                      <div className="list-stack">
                        {past.map((wo) => {
                          const diff = getDifficultyMeta(wo.difficulty);
                          return (
                            <div key={wo.id} className="panel-section">
                              <div className="row-between">
                                <strong className="mono">{wo.date}</strong>
                                {diff && (
                                  <span className="tag" style={{ color: diff.colorVar }}>
                                    {diff.emoji} {diff.shortLabel}
                                  </span>
                                )}
                              </div>
                              <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>
                                {wo.notes || 'Completed — no session note recorded.'}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                /* Plan List & Workouts Inside Plans */
                <div className="panel-stack">
                  <div className="row-between">
                    <span className="section-label" style={{ margin: 0 }}>My Plans</span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setShowCreatePlan((v) => !v)}
                    >
                      <Plus size={15} aria-hidden="true" />
                      <span>Create New</span>
                    </button>
                  </div>

                  {showCreatePlan && (
                    <form className="panel-section" onSubmit={handleCreatePlan}>
                      <label className="field-group">
                        <span className="field-label">Plan Name</span>
                        <input
                          className="input"
                          placeholder="e.g. Upper / Lower Split"
                          value={newPlanName}
                          onChange={(e) => setNewPlanName(e.target.value)}
                          required
                          autoFocus
                        />
                      </label>
                      <div className="row" style={{ gap: 8 }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${newPlanType === 'gym' ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ flex: 1 }}
                          onClick={() => setNewPlanType('gym')}
                        >
                          GYM
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${newPlanType === 'home' ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ flex: 1 }}
                          onClick={() => setNewPlanType('home')}
                        >
                          HOME
                        </button>
                      </div>
                      <button type="submit" className="btn btn-primary btn-sm">
                        Save Plan
                      </button>
                    </form>
                  )}

                  {state.gymPlans.length === 0 && !showCreatePlan ? (
                    <div className="empty-state">
                      <Dumbbell size={28} style={{ color: 'var(--ink-muted)' }} aria-hidden="true" />
                      <strong style={{ color: 'var(--ink-primary)' }}>No workout plans yet</strong>
                      <span>Build your own custom split (e.g. Upper A, Lower A, Push/Pull/Legs) with automatic anatomical muscle maps.</span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ marginTop: 6 }}
                        onClick={() => setShowCreatePlan(true)}
                      >
                        <Plus size={15} aria-hidden="true" />
                        <span>Create First Plan</span>
                      </button>
                    </div>
                  ) : (
                    state.gymPlans.map((plan) => {
                      const isReordering = reorderingPlanId === plan.id;
                      const isRenaming = renamingPlanId === plan.id;
                      return (
                        <div key={plan.id} className="panel-section">
                          <div className="row-between">
                            {isRenaming ? (
                              <form
                                className="row"
                                style={{ flex: 1, gap: 6 }}
                                onSubmit={(e) => handleRenamePlanSubmit(e, plan.id)}
                              >
                                <input
                                  className="input"
                                  value={renamePlanDraft}
                                  onChange={(e) => setRenamePlanDraft(e.target.value)}
                                  autoFocus
                                />
                                <button type="submit" className="btn btn-primary btn-sm">
                                  Save
                                </button>
                              </form>
                            ) : (
                              <div>
                                <div className="row" style={{ gap: 8 }}>
                                  <strong style={{ fontSize: 'var(--text-base)' }}>{plan.name}</strong>
                                  <span className="tag">{plan.locationType.toUpperCase()}</span>
                                </div>
                                <div className="meta-row" style={{ marginTop: 2 }}>
                                  {plan.workouts.length} {plan.workouts.length === 1 ? 'workout' : 'workouts'}
                                </div>
                              </div>
                            )}

                            <div className="row" style={{ gap: 4 }}>
                              {isReordering && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => setReorderingPlanId(null)}
                                >
                                  Done
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-ghost"
                                style={{ minWidth: 38, minHeight: 38, padding: 6 }}
                                aria-label={`Edit ${plan.name}`}
                                onClick={() => setPlanMenuTarget(plan)}
                              >
                                <MoreVertical size={17} aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {/* Workouts inside this plan */}
                          {plan.workouts.length > 0 && (
                            <div className="hairline-list">
                              {plan.workouts.map((wo, idx) => (
                                <div key={wo.id} className="hairline-row" style={{ alignItems: 'center' }}>
                                  <button
                                    type="button"
                                    className="timeline-main-btn"
                                    onClick={() => {
                                      setSelectedPlanId(plan.id);
                                      setSelectedPlanWorkoutId(wo.id);
                                      setWorkoutDetailTab('exercises');
                                      setDismissedStartBanner(false);
                                    }}
                                  >
                                    <div>
                                      <strong style={{ display: 'block', fontSize: 'var(--text-base)', color: 'var(--ink-primary)' }}>
                                        {wo.name}
                                      </strong>
                                      <div className="meta-row">
                                        {wo.exercises.length} {wo.exercises.length === 1 ? 'exercise' : 'exercises'}
                                      </div>
                                    </div>
                                  </button>

                                  {isReordering ? (
                                    <div className="row" style={{ gap: 4 }}>
                                      <button
                                        type="button"
                                        className="btn btn-ghost"
                                        style={{ minWidth: 34, minHeight: 34, padding: 4 }}
                                        disabled={idx === 0}
                                        aria-label={`Move ${wo.name} up`}
                                        onClick={() => handleMovePlanWorkout(plan.id, idx, -1)}
                                      >
                                        <ArrowUp size={15} aria-hidden="true" />
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-ghost"
                                        style={{ minWidth: 34, minHeight: 34, padding: 4 }}
                                        disabled={idx === plan.workouts.length - 1}
                                        aria-label={`Move ${wo.name} down`}
                                        onClick={() => handleMovePlanWorkout(plan.id, idx, 1)}
                                      >
                                        <ArrowDown size={15} aria-hidden="true" />
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-ghost"
                                        style={{ minWidth: 34, minHeight: 34, padding: 4 }}
                                        aria-label={`Delete ${wo.name}`}
                                        onClick={() => handleDeletePlanWorkout(plan.id, wo.id)}
                                      >
                                        <Trash2 size={14} aria-hidden="true" />
                                      </button>
                                    </div>
                                  ) : (
                                    <ChevronRight size={16} style={{ color: 'var(--ink-muted)' }} aria-hidden="true" />
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Inline Add Workout to this Plan */}
                          {addingWorkoutToPlanId === plan.id ? (
                            <form
                              className="row"
                              style={{ gap: 8 }}
                              onSubmit={(e) => handleAddWorkoutToPlan(e, plan.id)}
                            >
                              <input
                                className="input"
                                placeholder="e.g. Upper A, Lower B"
                                value={newWorkoutName}
                                onChange={(e) => setNewWorkoutName(e.target.value)}
                                autoFocus
                                required
                              />
                              <button type="submit" className="btn btn-primary btn-sm">
                                Add
                              </button>
                            </form>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setAddingWorkoutToPlanId(plan.id);
                                setNewWorkoutName('');
                              }}
                            >
                              <Plus size={14} aria-hidden="true" />
                              <span>Add Workout</span>
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </>
          )}

          {/* ---------- PLANS -> NUTRITION ---------- */}
          {plansSubTab === 'nutrition' && (
            <div className="panel-stack">
              {/* Macro Progress Bars */}
              <div className="panel-section">
                <div className="row-between">
                  <div>
                    <strong style={{ fontSize: 'var(--text-base)' }}>Today&apos;s Nutrition</strong>
                    <div className="meta-row mono" style={{ marginTop: 2 }}>
                      {todayMacros.calories} / {state.nutritionTargets.calories} kcal
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowTargetsForm((v) => !v)}
                  >
                    {showTargetsForm ? 'Close' : 'Targets'}
                  </button>
                </div>

                {(
                  [
                    { label: 'Calories', cur: todayMacros.calories, goal: state.nutritionTargets.calories, unit: 'kcal' },
                    { label: 'Protein', cur: todayMacros.protein, goal: state.nutritionTargets.protein, unit: 'g' },
                    { label: 'Carbs', cur: todayMacros.carbs, goal: state.nutritionTargets.carbs, unit: 'g' },
                    { label: 'Fat', cur: todayMacros.fat, goal: state.nutritionTargets.fat, unit: 'g' },
                  ] as const
                ).map((m) => {
                  const pct = Math.min(100, Math.round((m.cur / Math.max(1, m.goal)) * 100));
                  return (
                    <div key={m.label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div className="row-between" style={{ fontSize: 'var(--text-xs)' }}>
                        <span>{m.label}</span>
                        <span className="mono">
                          {m.cur} / {m.goal} {m.unit}
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}

                {/* Hydration */}
                <div className="row-between" style={{ paddingTop: 6, borderTop: '1px solid var(--line-subtle)' }}>
                  <span className="mono" style={{ fontSize: 'var(--text-sm)' }}>
                    Water: {waterToday.toFixed(2)} / {state.nutritionTargets.waterLiters} L
                  </span>
                  <div className="row" style={{ gap: 6 }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleAddWater(0.25)}>
                      +250 ml
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleAddWater(0.5)}>
                      +500 ml
                    </button>
                  </div>
                </div>

                {showTargetsForm && (
                  <form className="panel-stack" style={{ gap: 8, paddingTop: 8 }} onSubmit={handleSaveTargets}>
                    <div className="input-grid-2">
                      <label className="field-group">
                        <span className="field-label">Calories (kcal)</span>
                        <input
                          type="number"
                          className="input mono"
                          value={targetCalDraft ?? String(state.nutritionTargets.calories)}
                          onChange={(e) => setTargetCalDraft(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Protein (g)</span>
                        <input
                          type="number"
                          className="input mono"
                          value={targetProDraft ?? String(state.nutritionTargets.protein)}
                          onChange={(e) => setTargetProDraft(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Carbs (g)</span>
                        <input
                          type="number"
                          className="input mono"
                          value={targetCarbDraft ?? String(state.nutritionTargets.carbs)}
                          onChange={(e) => setTargetCarbDraft(e.target.value)}
                        />
                      </label>
                      <label className="field-group">
                        <span className="field-label">Fat (g)</span>
                        <input
                          type="number"
                          className="input mono"
                          value={targetFatDraft ?? String(state.nutritionTargets.fat)}
                          onChange={(e) => setTargetFatDraft(e.target.value)}
                        />
                      </label>
                    </div>
                    <label className="field-group">
                      <span className="field-label">Water Goal (L)</span>
                      <input
                        type="number"
                        step="0.1"
                        className="input mono"
                        value={targetWaterDraft ?? String(state.nutritionTargets.waterLiters)}
                        onChange={(e) => setTargetWaterDraft(e.target.value)}
                      />
                    </label>
                    <button type="submit" className="btn btn-primary btn-sm">
                      Save Targets
                    </button>
                  </form>
                )}
              </div>

              {/* Personal Staples (only when user has saved staples) */}
              {state.customStaples.length > 0 && (
                <div className="panel-section">
                  <span className="section-label" style={{ margin: 0 }}>Quick-Log Personal Staples</span>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {state.customStaples.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleQuickLogStaple(st.id)}
                      >
                        <Plus size={13} aria-hidden="true" />
                        <span>{st.name} ({st.protein}g P)</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Log Meal Form */}
              {showFoodForm ? (
                <form className="panel-section" onSubmit={handleLogFood}>
                  <div className="row-between">
                    <span className="section-label" style={{ margin: 0 }}>Log Meal</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowFoodForm(false)}>
                      Cancel
                    </button>
                  </div>
                  <div className="input-grid-2">
                    <label className="field-group">
                      <span className="field-label">Meal</span>
                      <select
                        className="select"
                        value={foodMeal}
                        onChange={(e) => setFoodMeal(e.target.value as FoodEntry['meal'])}
                      >
                        <option value="breakfast">Breakfast</option>
                        <option value="lunch">Lunch</option>
                        <option value="dinner">Dinner</option>
                        <option value="snack">Snack</option>
                      </select>
                    </label>
                    <label className="field-group">
                      <span className="field-label">Food Name</span>
                      <input
                        className="input"
                        placeholder="e.g. Chicken & rice"
                        value={foodName}
                        onChange={(e) => setFoodName(e.target.value)}
                        required
                      />
                    </label>
                  </div>
                  <div className="input-grid-2">
                    <label className="field-group">
                      <span className="field-label">Calories (kcal)</span>
                      <input
                        type="number"
                        className="input mono"
                        placeholder="550"
                        value={foodCal}
                        onChange={(e) => setFoodCal(e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span className="field-label">Protein (g)</span>
                      <input
                        type="number"
                        className="input mono"
                        placeholder="48"
                        value={foodPro}
                        onChange={(e) => setFoodPro(e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span className="field-label">Carbs (g)</span>
                      <input
                        type="number"
                        className="input mono"
                        placeholder="60"
                        value={foodCarbs}
                        onChange={(e) => setFoodCarbs(e.target.value)}
                      />
                    </label>
                    <label className="field-group">
                      <span className="field-label">Fat (g)</span>
                      <input
                        type="number"
                        className="input mono"
                        placeholder="12"
                        value={foodFat}
                        onChange={(e) => setFoodFat(e.target.value)}
                      />
                    </label>
                  </div>
                  <label className="row" style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={saveAsStaple}
                      onChange={(e) => setSaveAsStaple(e.target.checked)}
                    />
                    <span>Save as personal quick-log staple</span>
                  </label>
                  <button type="submit" className="btn btn-primary">
                    Log Food
                  </button>
                </form>
              ) : (
                <button type="button" className="btn btn-primary" onClick={() => setShowFoodForm(true)}>
                  <Plus size={15} aria-hidden="true" />
                  <span>Log Food</span>
                </button>
              )}

              {/* Today's Food Log */}
              <div className="panel-section">
                <span className="section-label" style={{ margin: 0 }}>Logged Today ({todayFoods.length})</span>
                {todayFoods.length === 0 ? (
                  <div className="meta-row">No meals logged today yet.</div>
                ) : (
                  <div className="hairline-list">
                    {todayFoods.map((f) => (
                      <div key={f.id} className="hairline-row">
                        <div>
                          <strong style={{ fontSize: 'var(--text-sm)' }}>{f.name}</strong>
                          <div className="meta-row mono" style={{ marginTop: 2 }}>
                            <span style={{ textTransform: 'capitalize' }}>{f.meal}</span>
                            <span>{f.calories} kcal</span>
                            <span>P {f.protein}g</span>
                            <span>C {f.carbs}g</span>
                            <span>F {f.fat}g</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ minWidth: 36, minHeight: 36, padding: 6 }}
                          aria-label={`Delete ${f.name}`}
                          onClick={() =>
                            updateState((prev) => ({
                              ...prev,
                              foodEntries: prev.foodEntries.filter((x) => x.id !== f.id),
                            }))
                          }
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ============================================================
          PROGRESS TAB
         ============================================================ */}
      {navTab === 'progress' && (
        <ProgressChartsView
          state={state}
          onAddPin={(pin) =>
            updateState((prev) => ({ ...prev, pinnedCharts: [...prev.pinnedCharts, pin] }))
          }
          onRemovePin={(id) =>
            updateState((prev) => ({
              ...prev,
              pinnedCharts: prev.pinnedCharts.filter((p) => p.id !== id),
            }))
          }
        />
      )}

      {/* ============================================================
          MORE TAB (Connected Apps & Progress Photos)
         ============================================================ */}
      {navTab === 'more' && (
        <>
          <div className="tab-bar" role="tablist" aria-label="More gym tools">
            <button
              type="button"
              role="tab"
              aria-selected={moreSubTab === 'apps'}
              className={`tab-btn ${moreSubTab === 'apps' ? 'active' : ''}`}
              onClick={() => setMoreSubTab('apps')}
            >
              <span>Connected Apps</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={moreSubTab === 'photos'}
              className={`tab-btn ${moreSubTab === 'photos' ? 'active' : ''}`}
              onClick={() => setMoreSubTab('photos')}
            >
              <Camera size={14} aria-hidden="true" />
              <span>Progress Photos ({state.progressPhotos.length})</span>
            </button>
          </div>

          {moreSubTab === 'apps' ? (
            <ConnectedAppsView
              state={state}
              todayKey={todayKey}
              onApplySyncedState={updateState}
              onOpenPhoenixAI={onOpenPhoenixAI}
            />
          ) : (
            <div className="panel-stack">
              {/* Upload Progress Photo */}
              <div className="panel-section">
                <strong style={{ fontSize: 'var(--text-base)' }}>Private Progress Photo Gallery</strong>
                <div className="meta-row">
                  Stored locally in your browser&apos;s IndexedDB — never uploaded to any server.
                </div>

                <div className="row" style={{ gap: 6 }}>
                  {(['front', 'side', 'back'] as const).map((pose) => (
                    <button
                      key={pose}
                      type="button"
                      className={`btn btn-sm ${photoPose === pose ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1, textTransform: 'capitalize' }}
                      onClick={() => setPhotoPose(pose)}
                    >
                      {pose}
                    </button>
                  ))}
                </div>

                <input
                  className="input"
                  placeholder="Optional note (lighting, pump, morning check-in)…"
                  value={photoNote}
                  onChange={(e) => setPhotoNote(e.target.value)}
                />

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleUploadPhoto(e)}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={photoUploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Camera size={15} aria-hidden="true" />
                  <span>{photoUploading ? 'Saving locally…' : 'Add Progress Photo'}</span>
                </button>
                {photoError && <div className="meta-row" style={{ color: 'var(--semantic-danger-text)' }}>{photoError}</div>}
              </div>

              {/* Side-by-Side Compare */}
              {compareIds.length === 2 && (
                <div className="panel-section">
                  <div className="row-between">
                    <span className="section-label" style={{ margin: 0 }}>Side-by-Side Compare</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCompareIds([])}>
                      Clear
                    </button>
                  </div>
                  <div className="photo-grid">
                    {compareIds.map((cid) => {
                      const meta = state.progressPhotos.find((p) => p.id === cid);
                      const src = photoDataMap[cid];
                      if (!meta || !src) return null;
                      return (
                        <div key={cid} className="photo-card">
                          <img src={src} alt={`Progress ${meta.date}`} />
                          <div className="photo-card-caption mono">
                            <span>{meta.date}</span>
                            {meta.weightKg !== undefined && <span>{meta.weightKg} kg</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Photo Grid */}
              {state.progressPhotos.length === 0 ? (
                <div className="empty-state">
                  <Camera size={26} style={{ color: 'var(--ink-muted)' }} aria-hidden="true" />
                  <span>No progress photos yet. Snap a Front, Side, or Back check-in above.</span>
                </div>
              ) : (
                <div className="photo-grid">
                  {state.progressPhotos.map((p) => {
                    const src = photoDataMap[p.id];
                    const selected = compareIds.includes(p.id);
                    return (
                      <div
                        key={p.id}
                        className="photo-card"
                        style={selected ? { borderColor: 'var(--b-accent)' } : undefined}
                      >
                        {src ? (
                          <img src={src} alt={`Progress check-in ${p.date}`} />
                        ) : (
                          <div style={{ aspectRatio: '3/4', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ink-muted)', fontSize: 'var(--text-xs)' }}>
                            Local photo
                          </div>
                        )}
                        <div className="photo-card-caption">
                          <div style={{ minWidth: 0 }}>
                            <div className="mono" style={{ fontWeight: 600 }}>{p.date}</div>
                            <div className="meta-row" style={{ fontSize: 11 }}>
                              {p.pose && <span style={{ textTransform: 'capitalize' }}>{p.pose}</span>}
                              {p.weightKg !== undefined && <span className="mono">{p.weightKg} kg</span>}
                            </div>
                          </div>
                          <div className="row" style={{ gap: 2 }}>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ minWidth: 30, minHeight: 30, padding: 4 }}
                              aria-label="Compare photo"
                              onClick={() => toggleComparePhoto(p.id)}
                            >
                              <Columns2 size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ minWidth: 30, minHeight: 30, padding: 4 }}
                              aria-label="Delete photo"
                              onClick={() => void handleDeletePhoto(p.id)}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ============================================================
          MODALS & ACTION SHEETS
         ============================================================ */}

      {/* Floating + Quick Log Sheet (ONLY Strength Workout, Nutrition, Progress Photo) */}
      {showFabMenu && (
        <div
          className="gym-submodal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Quick log action"
          onClick={() => setShowFabMenu(false)}
        >
          <div className="gym-submodal-card" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <strong style={{ fontSize: 'var(--text-base)' }}>Log Activity</strong>
              <button
                type="button"
                className="sheet-close-btn"
                aria-label="Close menu"
                onClick={() => setShowFabMenu(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="action-sheet-list">
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => {
                  setShowFabMenu(false);
                  setShowStartPicker(true);
                }}
              >
                <Dumbbell size={18} aria-hidden="true" />
                <span>Strength Workout</span>
              </button>
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => {
                  setShowFabMenu(false);
                  setNavTab('plans');
                  setPlansSubTab('nutrition');
                  setShowFoodForm(true);
                }}
              >
                <Utensils size={18} aria-hidden="true" />
                <span>Log Nutrition</span>
              </button>
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => {
                  setShowFabMenu(false);
                  setNavTab('more');
                  setMoreSubTab('photos');
                }}
              >
                <Camera size={18} aria-hidden="true" />
                <span>Progress Photo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Start Strength Workout Picker */}
      {showStartPicker && (
        <div
          className="gym-submodal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Start strength workout"
          onClick={() => setShowStartPicker(false)}
        >
          <div className="gym-submodal-card" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <strong style={{ fontSize: 'var(--text-base)' }}>Start Strength Workout</strong>
              <button
                type="button"
                className="sheet-close-btn"
                aria-label="Close"
                onClick={() => setShowStartPicker(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {state.gymPlans.some((p) => p.workouts.length > 0) ? (
              <div className="action-sheet-list" style={{ maxHeight: 280, overflowY: 'auto' }}>
                {state.gymPlans.flatMap((plan) =>
                  plan.workouts.map((wo) => (
                    <button
                      key={wo.id}
                      type="button"
                      className="action-sheet-item"
                      onClick={() => startSessionFromPlanWorkout(plan, wo, selectedDate)}
                    >
                      <Play size={16} aria-hidden="true" />
                      <div style={{ textAlign: 'left' }}>
                        <div style={{ fontWeight: 600 }}>{wo.name}</div>
                        <div className="meta-row" style={{ fontSize: 11 }}>
                          {plan.name} · {wo.exercises.length} exercises
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : (
              <div className="meta-row">No saved plan workouts yet — start a freestyle session or build a plan in Plans.</div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => startQuickEmptySession('Strength Workout', selectedDate)}
            >
              <Plus size={15} aria-hidden="true" />
              <span>Start Freestyle Workout</span>
            </button>
          </div>
        </div>
      )}

      {/* Home Timeline Workout "..." Action Sheet (IMG_3233) */}
      {workoutMenuTarget && (
        <div
          className="gym-submodal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Workout options"
          onClick={() => setWorkoutMenuTarget(null)}
        >
          <div className="gym-submodal-card" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <strong>{workoutMenuTarget.title}</strong>
              <button
                type="button"
                className="sheet-close-btn"
                aria-label="Close"
                onClick={() => setWorkoutMenuTarget(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="action-sheet-list">
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => openExistingWorkoutForEdit(workoutMenuTarget)}
              >
                <Edit3 size={16} aria-hidden="true" />
                <span>View / Edit Workout</span>
              </button>
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => {
                  setSummaryModalWorkout(workoutMenuTarget);
                  setWorkoutMenuTarget(null);
                }}
              >
                <Dumbbell size={16} aria-hidden="true" />
                <span>Workout Summary</span>
              </button>
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => {
                  setMoveDateDraft(workoutMenuTarget.date);
                  setMoveModalWorkout(workoutMenuTarget);
                  setWorkoutMenuTarget(null);
                }}
              >
                <ArrowRight size={16} aria-hidden="true" />
                <span>Move Workout</span>
              </button>
              <button
                type="button"
                className="action-sheet-item danger"
                onClick={() => {
                  const id = workoutMenuTarget.id;
                  updateState((prev) => ({
                    ...prev,
                    workouts: prev.workouts.filter((w) => w.id !== id),
                  }));
                  setWorkoutMenuTarget(null);
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Workout Summary Modal */}
      {summaryModalWorkout && (() => {
        const primSet = new Set<MuscleGroup>();
        const secSet = new Set<MuscleGroup>();
        let totalSets = 0;
        let totalVol = 0;
        for (const ex of summaryModalWorkout.exercises) {
          const inf = inferMusclesForExercise(ex.name);
          (ex.primaryMuscles?.length ? ex.primaryMuscles : inf.primary).forEach((m) => primSet.add(m));
          (ex.secondaryMuscles?.length ? ex.secondaryMuscles : inf.secondary).forEach((m) => secSet.add(m));
          for (const s of ex.sets) {
            totalSets += 1;
            totalVol += s.weightKg * s.reps;
          }
        }
        const diff = getDifficultyMeta(summaryModalWorkout.difficulty);
        return (
          <div
            className="gym-submodal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Workout summary"
            onClick={() => setSummaryModalWorkout(null)}
          >
            <div className="gym-submodal-card" onClick={(e) => e.stopPropagation()}>
              <div className="row-between">
                <strong>{summaryModalWorkout.title}</strong>
                <button
                  type="button"
                  className="sheet-close-btn"
                  aria-label="Close summary"
                  onClick={() => setSummaryModalWorkout(null)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="workout-summary-hero">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span className="meta-row mono">{summaryModalWorkout.date}</span>
                  <div>
                    <div className="meta-row">Exercises / Sets</div>
                    <strong className="mono">{summaryModalWorkout.exercises.length} ex · {totalSets} sets</strong>
                  </div>
                  <div>
                    <div className="meta-row">Volume</div>
                    <strong className="mono">{Math.round(totalVol).toLocaleString()} kg</strong>
                  </div>
                  {diff && (
                    <span className="tag" style={{ color: diff.colorVar, alignSelf: 'flex-start' }}>
                      {diff.emoji} {diff.label}
                    </span>
                  )}
                </div>
                <DualMuscleSummarySvg primary={Array.from(primSet)} secondary={Array.from(secSet)} />
              </div>
            </div>
          </div>
        );
      })()}

      {/* Move Workout Date Modal */}
      {moveModalWorkout && (
        <div
          className="gym-submodal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Move workout date"
          onClick={() => setMoveModalWorkout(null)}
        >
          <div className="gym-submodal-card" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <strong>Move {moveModalWorkout.title}</strong>
              <button
                type="button"
                className="sheet-close-btn"
                aria-label="Close"
                onClick={() => setMoveModalWorkout(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <label className="field-group">
              <span className="field-label">New Date</span>
              <input
                type="date"
                className="input mono"
                value={moveDateDraft}
                onChange={(e) => setMoveDateDraft(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const targetId = moveModalWorkout.id;
                updateState((prev) => ({
                  ...prev,
                  workouts: prev.workouts.map((w) =>
                    w.id === targetId ? { ...w, date: moveDateDraft } : w
                  ),
                }));
                setSelectedDate(moveDateDraft);
                setMoveModalWorkout(null);
              }}
            >
              Move Workout
            </button>
          </div>
        </div>
      )}

      {/* Edit Plan Action Sheet (IMG_3181: Add Workout, Duplicate, Reorder, Rename, Change Type, Delete) */}
      {planMenuTarget && (
        <div
          className="gym-submodal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit plan"
          onClick={() => setPlanMenuTarget(null)}
        >
          <div className="gym-submodal-card" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <strong>Edit Plan</strong>
              <button
                type="button"
                className="sheet-close-btn"
                aria-label="Close"
                onClick={() => setPlanMenuTarget(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="action-sheet-list">
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => {
                  setAddingWorkoutToPlanId(planMenuTarget.id);
                  setNewWorkoutName('');
                  setPlanMenuTarget(null);
                }}
              >
                <Plus size={16} aria-hidden="true" />
                <span>Add Workout</span>
              </button>
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => handleDuplicatePlan(planMenuTarget)}
              >
                <Copy size={16} aria-hidden="true" />
                <span>Duplicate</span>
              </button>
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => {
                  setReorderingPlanId(planMenuTarget.id);
                  setPlanMenuTarget(null);
                }}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />
                <span>Reorder Workouts</span>
              </button>
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => {
                  setRenamingPlanId(planMenuTarget.id);
                  setRenamePlanDraft(planMenuTarget.name);
                  setPlanMenuTarget(null);
                }}
              >
                <Edit3 size={16} aria-hidden="true" />
                <span>Rename</span>
              </button>
              <button
                type="button"
                className="action-sheet-item"
                onClick={() => handleTogglePlanType(planMenuTarget)}
              >
                <Dumbbell size={16} aria-hidden="true" />
                <span>Change Type ({planMenuTarget.locationType === 'gym' ? 'Switch to HOME' : 'Switch to GYM'})</span>
              </button>
              <button
                type="button"
                className="action-sheet-item danger"
                onClick={() => handleDeletePlan(planMenuTarget.id)}
              >
                <Trash2 size={16} aria-hidden="true" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
