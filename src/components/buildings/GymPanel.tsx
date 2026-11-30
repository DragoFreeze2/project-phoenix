import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BarChart2,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Dumbbell,
  Edit3,
  Home,
  Image,
  LayoutList,
  Link2,
  MoreHorizontal,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
  User,
  Utensils,
  WifiOff,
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
  onClose?: () => void;
  onOpenPhoenixAI?: (prompt: string) => void;
}

type GymNavTab = 'home' | 'plans' | 'progress' | 'menu';
type PlansSubTab = 'workouts' | 'nutrition';
type WorkoutDetailTab = 'exercises' | 'overview' | 'notes';
type MenuSubScreen = 'root' | 'photos' | 'connected';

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
  const dow = base.getDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  base.setDate(base.getDate() + diff);
  return base;
}

function formatDurationSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s} sec`;
  return s > 0 ? `${m} min ${s} sec` : `${m} min`;
}

const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const CaliberGymCrest: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
    <path
      d="M14 2.5L24.5 8.5V19.5L14 25.5L3.5 19.5V8.5L14 2.5Z"
      stroke="#f44348"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <path
      d="M14 7L20.5 10.75V17.25L14 21L7.5 17.25V10.75L14 7Z"
      stroke="#f44348"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <circle cx="14" cy="14" r="2.6" fill="#f44348" />
  </svg>
);

export const GymPanel: React.FC<GymPanelProps> = ({ onClose, onOpenPhoenixAI }) => {
  const { state, todayKey, updateState } = usePhoenix();

  // Bottom 4-tab navigation (Home | Plans | Progress | Menu)
  const [navTab, setNavTab] = useState<GymNavTab>('home');
  const [plansSubTab, setPlansSubTab] = useState<PlansSubTab>('workouts');
  const [menuScreen, setMenuScreen] = useState<MenuSubScreen>('root');
  const [offlinePreferred, setOfflinePreferred] = useState(true);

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

  // Progress Photos state (Menu -> Progress Photo Gallery)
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
      const hasAny = hasWorkout || hasCardio || hasNutrition || hasBody || hasSteps;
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
        hasAny,
      };
    });
  }, [todayKey, weekOffset, state.workouts, state.cardioEntries, state.foodEntries, state.measurements, state.dailySteps]);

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

  const selectedPlan = useMemo(
    () => state.gymPlans.find((p) => p.id === selectedPlanId) ?? null,
    [state.gymPlans, selectedPlanId]
  );
  const selectedPlanWorkout = useMemo(
    () => selectedPlan?.workouts.find((w) => w.id === selectedPlanWorkoutId) ?? null,
    [selectedPlan, selectedPlanWorkoutId]
  );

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
    const exercises: WorkoutExercise[] = workout.exercises.map((pex) => ({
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
    }));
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
      // Ignore IDB errors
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

  /* ---------------- Reusable Bottom 4-Tab Bar (Home | Plans | Progress | Menu) ---------------- */
  const renderBottomBar = () => (
    <nav className="cal-bottom-nav" role="tablist" aria-label="Gym sections">
      {(
        [
          { id: 'home', label: 'Home', icon: Home },
          { id: 'plans', label: 'Plans', icon: LayoutList },
          { id: 'progress', label: 'Progress', icon: BarChart2 },
          { id: 'menu', label: 'Menu', icon: User },
        ] as const
      ).map((t) => {
        const Icon = t.icon;
        const active = navTab === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`cal-bottom-tab ${active ? 'active' : ''}`}
            onClick={() => {
              setNavTab(t.id);
              if (t.id === 'menu') setMenuScreen('root');
              setShowFabMenu(false);
            }}
          >
            <Icon size={21} strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" />
            <span>{t.label}</span>
          </button>
        );
      })}
    </nav>
  );

  /* ========================================================================
     ACTIVE WORKOUT SESSION (Overrides main shell until finished or exited)
     ======================================================================== */
  if (activeSession) {
    if (showFinishFlow) {
      return (
        <div className="caliber-app">
          <WorkoutFinishFlow
            workoutTitle={activeSession.title}
            exercises={activeSession.exercises}
            initialDifficulty={activeSession.difficulty}
            initialNotes={activeSession.notes}
            onSave={handleSaveCompletedSession}
            onCancel={() => setShowFinishFlow(false)}
          />
        </div>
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
        <div className="caliber-app">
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
          {renderBottomBar()}
        </div>
      );
    }

    // Active Workout List View (Exact Caliber IMG_3218)
    return (
      <div className="caliber-app">
        <div className="cal-screen">
          <header className="cal-topbar">
            <button
              type="button"
              className="cal-circle-btn"
              aria-label="Back"
              onClick={() => setActiveSession(null)}
            >
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <h2 className="cal-topbar-title">{activeSession.title}</h2>
            <span className="cal-tiny-date" style={{ minWidth: 38, textAlign: 'right' }}>
              {activeSession.date.slice(5)}
            </span>
          </header>

          <div className="cal-scroll-body">
            {activeSession.exercises.length === 0 ? (
              <div className="cal-card cal-empty-card">
                <Dumbbell size={26} style={{ color: '#9aa6bf' }} aria-hidden="true" />
                <p className="cal-muted-text" style={{ margin: 0 }}>
                  Add your first exercise below to start logging sets (kg).
                </p>
              </div>
            ) : (
              activeSession.exercises.map((ex) => {
                const inf = inferMusclesForExercise(ex.name);
                const prim = ex.primaryMuscles?.length ? ex.primaryMuscles : inf.primary;
                const sec = ex.secondaryMuscles?.length ? ex.secondaryMuscles : inf.secondary;
                const completedSets = ex.sets.filter((s) => s.completed || (s.weightKg > 0 && s.reps > 0)).length;

                return (
                  <button
                    key={ex.id}
                    type="button"
                    className="cal-ex-card"
                    onClick={() => setTrackingExerciseId(ex.id)}
                  >
                    <ExerciseMuscleThumb primary={prim} secondary={sec} size={58} />
                    <div className="cal-ex-body">
                      <strong className="cal-ex-name">{ex.name}</strong>
                      <div className="cal-ex-pills">
                        <span className="cal-reps-pill">
                          {ex.sets.length} sets × {ex.repRange || inf.defaultRepRange} reps
                        </span>
                        {completedSets > 0 && (
                          <span className="cal-done-pill">
                            {completedSets}/{ex.sets.length} logged
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="cal-dots-circle" aria-hidden="true">
                      <MoreHorizontal size={16} />
                    </span>
                  </button>
                );
              })
            )}

            {showQuickAddSessionEx ? (
              <form className="cal-card cal-stack" style={{ gap: 10 }} onSubmit={handleQuickAddExerciseToSession}>
                <label className="cal-field">
                  <span className="cal-field-label">Exercise Name</span>
                  <input
                    className="cal-input"
                    placeholder="e.g. Incline Dumbbell Press"
                    value={quickAddSessionExName}
                    onChange={(e) => setQuickAddSessionExName(e.target.value)}
                    autoFocus
                  />
                </label>
                <div className="cal-seg-row">
                  <button type="submit" className="cal-blue-btn" style={{ flex: 1 }}>
                    Add &amp; Track
                  </button>
                  <button
                    type="button"
                    className="cal-soft-btn"
                    onClick={() => setShowQuickAddSessionEx(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="cal-white-action-btn"
                onClick={() => setShowQuickAddSessionEx(true)}
              >
                <Plus size={16} aria-hidden="true" />
                <span>Add Exercise</span>
              </button>
            )}

            {/* Signature Caliber Crimson Full-Width Complete Workout CTA (IMG_3218) */}
            <button
              type="button"
              className="cal-red-btn"
              disabled={activeSession.exercises.length === 0}
              onClick={() => setShowFinishFlow(true)}
            >
              Complete Workout
            </button>
          </div>
        </div>
        {renderBottomBar()}
      </div>
    );
  }

  /* ========================================================================
     MAIN CALIBER APP SHELL (Home | Plans | Progress | Menu)
     ======================================================================== */
  const hasTimelineItems =
    dayWorkouts.length > 0 ||
    dayCardio.length > 0 ||
    dayFoods.length > 0 ||
    Boolean(dayMeasurement) ||
    daySteps > 0;

  return (
    <div className="caliber-app">
      {/* ============================================================
          HOME TAB (IMG_3205, IMG_3232, IMG_3195)
         ============================================================ */}
      {navTab === 'home' && (
        <div className="cal-screen cal-home-screen">
          <div className="cal-scroll-body cal-home-scroll">
            {/* Deep Midnight Navy Caliber Hero Banner */}
            <div className="cal-navy-hero">
              <div className="cal-navy-bar">
                <span style={{ width: 36 }} aria-hidden="true" />
                <div className="cal-brand-lockup">
                  <CaliberGymCrest />
                  <span>PHOENIX GYM</span>
                </div>
                {onClose ? (
                  <button
                    type="button"
                    className="cal-navy-close"
                    aria-label="Return to 3D city"
                    onClick={onClose}
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                ) : (
                  <span style={{ width: 36 }} aria-hidden="true" />
                )}
              </div>

              {/* Floating White Strength Balance Card with 5-Segment Colored Arc Gauge (IMG_3205) */}
              <div className="cal-balance-card">
                <svg viewBox="0 0 220 112" className="cal-arc-svg" aria-hidden="true">
                  {/* 5 Caliber colored arc segments: red, orange, yellow, mint, green */}
                  <path d="M 28 96 A 82 82 0 0 1 46 46" fill="none" stroke="#ee524c" strokeWidth="13" strokeLinecap="butt" opacity={strengthBalance.score !== null ? 1 : 0.25} />
                  <path d="M 50 42 A 82 82 0 0 1 92 18" fill="none" stroke="#f59842" strokeWidth="13" strokeLinecap="butt" opacity={strengthBalance.score !== null ? 1 : 0.25} />
                  <path d="M 97 17 A 82 82 0 0 1 123 17" fill="none" stroke="#f3c943" strokeWidth="13" strokeLinecap="butt" opacity={strengthBalance.score !== null ? 1 : 0.25} />
                  <path d="M 128 18 A 82 82 0 0 1 170 42" fill="none" stroke="#6fd38e" strokeWidth="13" strokeLinecap="butt" opacity={strengthBalance.score !== null ? 1 : 0.25} />
                  <path d="M 174 46 A 82 82 0 0 1 192 96" fill="none" stroke="#28b96d" strokeWidth="13" strokeLinecap="butt" opacity={strengthBalance.score !== null ? 1 : 0.25} />

                  <text
                    x="110"
                    y="75"
                    textAnchor="middle"
                    fill="#f4f7fc"
                    fontSize="30"
                    fontWeight="800"
                  >
                    {strengthBalance.score !== null ? `${strengthBalance.score}%` : '—'}
                  </text>
                  <text x="26" y="110" textAnchor="middle" fill="#8b96b0" fontSize="11" fontWeight="600">
                    0%
                  </text>
                  <text x="194" y="110" textAnchor="middle" fill="#8b96b0" fontSize="11" fontWeight="600">
                    100%
                  </text>
                </svg>

                <span
                  className={`cal-balance-pill ${strengthBalance.score !== null ? 'active' : ''}`}
                >
                  {strengthBalance.score !== null ? strengthBalance.rating : 'CLEAN SLATE'}
                </span>
                <div className="cal-balance-label">Strength Balance</div>
              </div>
            </div>

            {/* Unified White "This Week" + Selected-Day Activity Card (IMG_3232 + IMG_3195) */}
            <div className="cal-home-content">
              <div className="cal-card cal-week-card">
                <div className="cal-row-between">
                  <strong className="cal-week-heading">
                    {weekOffset === 0 ? 'This Week' : weekOffset === -1 ? 'Last Week' : `Week of ${weekDays[0]?.key}`}
                  </strong>
                  <div className="cal-week-arrows">
                    {weekOffset !== 0 && (
                      <button
                        type="button"
                        className="cal-text-btn"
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
                      className="cal-icon-quiet"
                      aria-label="Previous week"
                      onClick={() => setWeekOffset((w) => w - 1)}
                    >
                      <ChevronLeft size={17} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="cal-icon-quiet"
                      aria-label="Next week"
                      onClick={() => setWeekOffset((w) => w + 1)}
                    >
                      <ChevronRight size={17} aria-hidden="true" />
                    </button>
                    <span className="cal-cal-icon" aria-hidden="true">
                      <Calendar size={17} />
                    </span>
                  </div>
                </div>

                {/* M T W T F S S Strip */}
                <div className="cal-week-grid" role="listbox" aria-label="Select day of week">
                  {weekDays.map((d) => {
                    const isSelected = d.key === selectedDate;
                    return (
                      <button
                        key={d.key}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`cal-day-col ${isSelected ? 'selected' : ''} ${d.isToday ? 'today' : ''}`}
                        onClick={() => setSelectedDate(d.key)}
                      >
                        <span className="cal-day-letter">{d.initial}</span>
                        <span className="cal-day-num">{d.dayNum}</span>
                        <span className={`cal-day-ring ${d.hasAny ? 'filled' : ''}`}>
                          {d.hasAny && <Check size={15} strokeWidth={2.7} aria-hidden="true" />}
                        </span>
                        <span className="cal-day-dots" aria-hidden="true">
                          {d.hasWorkout && <span className="dot workout" />}
                          {d.hasCardio && <span className="dot cardio" />}
                          {d.hasNutrition && <span className="dot nutrition" />}
                          {d.hasBody && <span className="dot body" />}
                          {d.hasSteps && <span className="dot steps" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Hairline Activity Feed Inside Same White Card (Exact IMG_3195) */}
                <div className="cal-feed-divider" />

                {!hasTimelineItems ? (
                  <div className="cal-week-empty">
                    Nothing scheduled yet!
                  </div>
                ) : (
                  <div className="cal-feed-list">
                    {/* Strength Workouts */}
                    {dayWorkouts.map((wo) => (
                      <div key={wo.id} className="cal-feed-row">
                        <button
                          type="button"
                          className="cal-feed-main"
                          onClick={() => openExistingWorkoutForEdit(wo)}
                        >
                          <span className="cal-feed-check workout">
                            <Check size={14} strokeWidth={2.7} aria-hidden="true" />
                          </span>
                          <strong className="cal-feed-title">{wo.title}</strong>
                        </button>
                        <button
                          type="button"
                          className="cal-icon-quiet"
                          aria-label={`More options for ${wo.title}`}
                          onClick={() => setWorkoutMenuTarget(wo)}
                        >
                          <MoreHorizontal size={18} aria-hidden="true" />
                        </button>
                      </div>
                    ))}

                    {/* Synced Cardio (Apple Health / Casio / Strava) */}
                    {dayCardio.map((c) => (
                      <div key={c.id} className="cal-feed-row">
                        <div className="cal-feed-main">
                          <span className="cal-feed-check cardio">
                            <Check size={14} strokeWidth={2.7} aria-hidden="true" />
                          </span>
                          <strong className="cal-feed-title">{c.activity}</strong>
                        </div>
                        <span className="cal-feed-val">
                          {formatDurationSeconds(c.durationSeconds)}
                        </span>
                      </div>
                    ))}

                    {/* Nutrition */}
                    {dayFoods.length > 0 && (
                      <button
                        type="button"
                        className="cal-feed-row cal-feed-btn-row"
                        onClick={() => {
                          setNavTab('plans');
                          setPlansSubTab('nutrition');
                        }}
                      >
                        <div className="cal-feed-main">
                          <span className="cal-feed-check nutrition">
                            <Check size={14} strokeWidth={2.7} aria-hidden="true" />
                          </span>
                          <strong className="cal-feed-title">Nutrition</strong>
                        </div>
                        <span className="cal-feed-val">
                          {dayNutritionTotals.calories.toLocaleString()} cal
                        </span>
                      </button>
                    )}

                    {/* Synced Body Weight (Eufy -> Apple Health) */}
                    {dayMeasurement?.weightKg !== undefined && (
                      <div className="cal-feed-row">
                        <div className="cal-feed-main">
                          <span className="cal-feed-check body">
                            <Check size={14} strokeWidth={2.7} aria-hidden="true" />
                          </span>
                          <strong className="cal-feed-title">Weight</strong>
                        </div>
                        <span className="cal-feed-val">{dayMeasurement.weightKg} kg</span>
                      </div>
                    )}

                    {/* Synced Body Fat (Eufy -> Apple Health) */}
                    {dayMeasurement?.bodyFatPct !== undefined && (
                      <div className="cal-feed-row">
                        <div className="cal-feed-main">
                          <span className="cal-feed-check body">
                            <Check size={14} strokeWidth={2.7} aria-hidden="true" />
                          </span>
                          <strong className="cal-feed-title">Body Fat</strong>
                        </div>
                        <span className="cal-feed-val">{dayMeasurement.bodyFatPct} %</span>
                      </div>
                    )}

                    {/* Synced Steps (Casio GBD-H2000 -> Apple Health) */}
                    {daySteps > 0 && (
                      <div className="cal-feed-row">
                        <div className="cal-feed-main">
                          <span className="cal-feed-check steps">
                            <Check size={14} strokeWidth={2.7} aria-hidden="true" />
                          </span>
                          <strong className="cal-feed-title">Steps</strong>
                        </div>
                        <span className="cal-feed-val">{daySteps.toLocaleString()} steps</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Signature Caliber Red Floating "+" Button (IMG_3205, IMG_3232) */}
          <button
            type="button"
            className="cal-fab"
            aria-label="Log gym activity"
            onClick={() => setShowFabMenu(true)}
          >
            <Plus size={26} strokeWidth={2.3} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ============================================================
          PLANS TAB (Workouts | Nutrition — IMG_3180, IMG_3182, IMG_3184)
         ============================================================ */}
      {navTab === 'plans' && (
        <div className="cal-screen">
          {plansSubTab === 'workouts' && selectedPlan && selectedPlanWorkout ? (
            <>
              {/* Workout Detail Header (IMG_3182) */}
              <header className="cal-topbar">
                <button
                  type="button"
                  className="cal-circle-btn"
                  aria-label={`Back to ${selectedPlan.name}`}
                  onClick={() => setSelectedPlanWorkoutId(null)}
                >
                  <ArrowLeft size={18} aria-hidden="true" />
                </button>
                <h2 className="cal-topbar-title">{selectedPlanWorkout.name}</h2>
                <button
                  type="button"
                  className="cal-text-btn"
                  onClick={() => startSessionFromPlanWorkout(selectedPlan, selectedPlanWorkout)}
                >
                  Start
                </button>
              </header>

              {/* Exercises | Overview | Notes Underline Tabs (IMG_3182) */}
              <div className="cal-underline-tabs" role="tablist" aria-label="Workout detail tabs">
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
                    className={`cal-underline-tab ${workoutDetailTab === t.id ? 'active' : ''}`}
                    onClick={() => setWorkoutDetailTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="cal-scroll-body">
                {/* Dismissible Start Workout -> Card (IMG_3184) */}
                {!dismissedStartBanner && selectedPlanWorkout.exercises.length > 0 && (
                  <div className="cal-start-banner">
                    <button
                      type="button"
                      className="cal-start-banner-main"
                      onClick={() => startSessionFromPlanWorkout(selectedPlan, selectedPlanWorkout)}
                    >
                      <div>
                        <span className="cal-tiny-date">Ready to train?</span>
                        <strong style={{ display: 'block', fontSize: 16, color: 'var(--cal-ink)' }}>
                          Start Workout
                        </strong>
                      </div>
                      <ArrowRight size={18} style={{ color: '#2f6fed' }} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="cal-icon-quiet"
                      aria-label="Dismiss shortcut"
                      onClick={() => setDismissedStartBanner(true)}
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  </div>
                )}

                {workoutDetailTab === 'exercises' && (
                  <>
                    {selectedPlanWorkout.exercises.length === 0 ? (
                      <div className="cal-card cal-empty-card">
                        <Dumbbell size={26} style={{ color: '#9aa6bf' }} aria-hidden="true" />
                        <p className="cal-muted-text" style={{ margin: 0 }}>
                          No exercises in {selectedPlanWorkout.name} yet.
                        </p>
                      </div>
                    ) : (
                      selectedPlanWorkout.exercises.map((ex) => (
                        <div key={ex.id} className="cal-ex-card static">
                          <ExerciseMuscleThumb
                            primary={ex.primaryMuscles}
                            secondary={ex.secondaryMuscles}
                            size={58}
                          />
                          <div className="cal-ex-body">
                            <strong className="cal-ex-name">{ex.name}</strong>
                            <div className="cal-ex-pills">
                              <span className="cal-reps-pill">
                                {ex.targetSets} sets × {ex.repRange} reps
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="cal-dots-circle"
                            aria-label={`Delete ${ex.name}`}
                            onClick={() =>
                              handleDeletePlanExercise(selectedPlan.id, selectedPlanWorkout.id, ex.id)
                            }
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </div>
                      ))
                    )}

                    {showAddExercise ? (
                      <form className="cal-card cal-stack" style={{ gap: 12 }} onSubmit={handleAddExerciseToPlanWorkout}>
                        <div className="cal-row-between">
                          <h3 className="cal-card-title">Add Exercise</h3>
                          <button
                            type="button"
                            className="cal-text-btn"
                            onClick={() => setShowAddExercise(false)}
                          >
                            Cancel
                          </button>
                        </div>

                        <label className="cal-field">
                          <span className="cal-field-label">Exercise Name</span>
                          <input
                            className="cal-input"
                            placeholder="e.g. Barbell Bench Press, Cable Seated Row"
                            value={exNameDraft}
                            onChange={(e) => {
                              setExNameDraft(e.target.value);
                              setExPrimaryOverride(null);
                              setExSecondaryOverride(null);
                            }}
                            required
                          />
                        </label>

                        <div className="cal-grid-3">
                          <label className="cal-field">
                            <span className="cal-field-label">Sets</span>
                            <input
                              type="number"
                              min={1}
                              max={15}
                              className="cal-input"
                              value={exSetsDraft}
                              onChange={(e) => setExSetsDraft(e.target.value)}
                            />
                          </label>
                          <label className="cal-field">
                            <span className="cal-field-label">Reps</span>
                            <input
                              className="cal-input"
                              placeholder="6-8"
                              value={exRepsDraft}
                              onChange={(e) => setExRepsDraft(e.target.value)}
                            />
                          </label>
                          <label className="cal-field">
                            <span className="cal-field-label">Rest (s)</span>
                            <input
                              type="number"
                              min={15}
                              max={600}
                              step={15}
                              className="cal-input"
                              value={exRestDraft}
                              onChange={(e) => setExRestDraft(e.target.value)}
                            />
                          </label>
                        </div>

                        <div className="cal-row-between">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <ExerciseMuscleThumb
                              primary={draftPrimaryMuscles}
                              secondary={draftSecondaryMuscles}
                              size={44}
                            />
                            <span className="cal-card-sub">
                              Auto-mapped ({draftPrimaryMuscles.length} primary)
                            </span>
                          </div>
                          <button
                            type="button"
                            className="cal-text-btn"
                            onClick={() => setShowMuscleEditor((v) => !v)}
                          >
                            {showMuscleEditor ? 'Done' : 'Edit Muscles'}
                          </button>
                        </div>

                        {showMuscleEditor && (
                          <div className="cal-chip-wrap">
                            {MUSCLE_CATALOG.map((m) => {
                              const isPrim = draftPrimaryMuscles.includes(m.id);
                              const isSec = draftSecondaryMuscles.includes(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  className={`cal-muscle-chip ${isPrim ? 'primary' : isSec ? 'secondary' : 'neutral'}`}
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

                        <button type="submit" className="cal-blue-btn">
                          Save Exercise
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="cal-white-action-btn"
                        onClick={() => setShowAddExercise(true)}
                      >
                        <Plus size={16} aria-hidden="true" />
                        <span>Add Exercise</span>
                      </button>
                    )}

                    {selectedPlanWorkout.exercises.length > 0 && (
                      <button
                        type="button"
                        className="cal-red-btn"
                        onClick={() => startSessionFromPlanWorkout(selectedPlan, selectedPlanWorkout)}
                      >
                        Start Workout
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
                      <div className="cal-card cal-empty-card">
                        <p className="cal-muted-text" style={{ margin: 0 }}>
                          Completed session notes and difficulty ratings for {selectedPlanWorkout.name} will appear here.
                        </p>
                      </div>
                    );
                  }
                  return past.map((wo) => {
                    const diff = getDifficultyMeta(wo.difficulty);
                    return (
                      <div key={wo.id} className="cal-card">
                        <div className="cal-row-between">
                          <span className="cal-card-sub" style={{ fontWeight: 600 }}>{wo.date}</span>
                          {diff && (
                            <span className="cal-soft-pill">
                              {diff.emoji} {diff.shortLabel}
                            </span>
                          )}
                        </div>
                        <p className="cal-body-copy" style={{ margin: 0 }}>
                          {wo.notes || 'Completed — no session note recorded.'}
                        </p>
                      </div>
                    );
                  });
                })()}
              </div>
            </>
          ) : (
            <>
              {/* Plans Top Bar (IMG_3180) */}
              <header className="cal-topbar">
                {onClose ? (
                  <button
                    type="button"
                    className="cal-circle-btn"
                    aria-label="Return to 3D city"
                    onClick={onClose}
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                ) : (
                  <span style={{ width: 38 }} aria-hidden="true" />
                )}
                <h2 className="cal-topbar-title">Plans</h2>
                <span style={{ width: 38 }} aria-hidden="true" />
              </header>

              {/* Workouts | Nutrition Underline Tabs (IMG_3180) */}
              <div className="cal-underline-tabs" role="tablist" aria-label="Plans sub-sections">
                <button
                  type="button"
                  role="tab"
                  aria-selected={plansSubTab === 'workouts'}
                  className={`cal-underline-tab ${plansSubTab === 'workouts' ? 'active' : ''}`}
                  onClick={() => setPlansSubTab('workouts')}
                >
                  Workouts
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={plansSubTab === 'nutrition'}
                  className={`cal-underline-tab ${plansSubTab === 'nutrition' ? 'active' : ''}`}
                  onClick={() => setPlansSubTab('nutrition')}
                >
                  Nutrition
                </button>
              </div>

              <div className="cal-scroll-body">
                {plansSubTab === 'workouts' ? (
                  <>
                    <div className="cal-section-eyebrow">Your Plans</div>

                    {state.gymPlans.length === 0 && !showCreatePlan && (
                      <div className="cal-card cal-empty-card">
                        <div className="cal-empty-icon-ring" aria-hidden="true">
                          <Dumbbell size={22} />
                        </div>
                        <p className="cal-muted-text" style={{ margin: 0 }}>
                          Build your own custom split (Upper A, Lower A, Push/Pull/Legs) with anatomical muscle previews.
                        </p>
                      </div>
                    )}

                    {state.gymPlans.map((plan) => {
                      const isReordering = reorderingPlanId === plan.id;
                      const isRenaming = renamingPlanId === plan.id;
                      return (
                        <div key={plan.id} className="cal-card cal-plan-card">
                          <div className="cal-row-between" style={{ alignItems: 'flex-start' }}>
                            {isRenaming ? (
                              <form
                                style={{ display: 'flex', gap: 8, flex: 1 }}
                                onSubmit={(e) => handleRenamePlanSubmit(e, plan.id)}
                              >
                                <input
                                  className="cal-input"
                                  value={renamePlanDraft}
                                  onChange={(e) => setRenamePlanDraft(e.target.value)}
                                  autoFocus
                                />
                                <button type="submit" className="cal-blue-btn">
                                  Save
                                </button>
                              </form>
                            ) : (
                              <div>
                                <h3 className="cal-plan-name">{plan.name}</h3>
                                <p className="cal-card-sub" style={{ marginTop: 2 }}>Created by you</p>
                                <div className="cal-plan-badges">
                                  <span className="cal-badge-peach">
                                    {plan.workouts.length} {plan.workouts.length === 1 ? 'WORKOUT' : 'WORKOUTS'}
                                  </span>
                                  <span className="cal-badge-mint">
                                    {plan.locationType.toUpperCase()}
                                  </span>
                                </div>
                              </div>
                            )}

                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              {isReordering && (
                                <button
                                  type="button"
                                  className="cal-text-btn"
                                  onClick={() => setReorderingPlanId(null)}
                                >
                                  Done
                                </button>
                              )}
                              <button
                                type="button"
                                className="cal-dots-circle"
                                aria-label={`Edit ${plan.name}`}
                                onClick={() => setPlanMenuTarget(plan)}
                              >
                                <MoreHorizontal size={16} aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {/* Hairline Workouts Inside Plan (IMG_3180) */}
                          {plan.workouts.length > 0 && (
                            <div className="cal-hairline-list" style={{ marginTop: 6 }}>
                              {plan.workouts.map((wo, idx) => (
                                <div key={wo.id} className="cal-hairline-row">
                                  <button
                                    type="button"
                                    className="cal-plain-btn"
                                    style={{ flex: 1, textAlign: 'left', padding: '4px 0' }}
                                    onClick={() => {
                                      setSelectedPlanId(plan.id);
                                      setSelectedPlanWorkoutId(wo.id);
                                      setWorkoutDetailTab('exercises');
                                      setDismissedStartBanner(false);
                                    }}
                                  >
                                    <strong style={{ fontSize: 15.5, fontWeight: 600, color: 'var(--cal-ink)' }}>
                                      {wo.name}
                                    </strong>
                                  </button>

                                  {isReordering ? (
                                    <div style={{ display: 'flex', gap: 4 }}>
                                      <button
                                        type="button"
                                        className="cal-icon-quiet"
                                        disabled={idx === 0}
                                        aria-label={`Move ${wo.name} up`}
                                        onClick={() => handleMovePlanWorkout(plan.id, idx, -1)}
                                      >
                                        <ArrowUp size={15} aria-hidden="true" />
                                      </button>
                                      <button
                                        type="button"
                                        className="cal-icon-quiet"
                                        disabled={idx === plan.workouts.length - 1}
                                        aria-label={`Move ${wo.name} down`}
                                        onClick={() => handleMovePlanWorkout(plan.id, idx, 1)}
                                      >
                                        <ArrowDown size={15} aria-hidden="true" />
                                      </button>
                                      <button
                                        type="button"
                                        className="cal-icon-quiet"
                                        aria-label={`Delete ${wo.name}`}
                                        onClick={() => handleDeletePlanWorkout(plan.id, wo.id)}
                                      >
                                        <Trash2 size={14} aria-hidden="true" />
                                      </button>
                                    </div>
                                  ) : (
                                    <ChevronRight size={16} style={{ color: '#9aa6bf' }} aria-hidden="true" />
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Inline Add Workout to Plan */}
                          {addingWorkoutToPlanId === plan.id && (
                            <form
                              style={{ display: 'flex', gap: 8, marginTop: 8 }}
                              onSubmit={(e) => handleAddWorkoutToPlan(e, plan.id)}
                            >
                              <input
                                className="cal-input"
                                placeholder="e.g. Upper A, Lower A + core"
                                value={newWorkoutName}
                                onChange={(e) => setNewWorkoutName(e.target.value)}
                                autoFocus
                                required
                              />
                              <button type="submit" className="cal-blue-btn">
                                Add
                              </button>
                            </form>
                          )}
                        </div>
                      );
                    })}

                    {/* Create New Plan Form or White "+ Create New" Button (IMG_3180) */}
                    {showCreatePlan ? (
                      <form className="cal-card cal-stack" style={{ gap: 12 }} onSubmit={handleCreatePlan}>
                        <div className="cal-row-between">
                          <h3 className="cal-card-title">New Workout Plan</h3>
                          <button
                            type="button"
                            className="cal-text-btn"
                            onClick={() => setShowCreatePlan(false)}
                          >
                            Cancel
                          </button>
                        </div>
                        <label className="cal-field">
                          <span className="cal-field-label">Plan Name</span>
                          <input
                            className="cal-input"
                            placeholder="e.g. Upper / Lower Split"
                            value={newPlanName}
                            onChange={(e) => setNewPlanName(e.target.value)}
                            required
                            autoFocus
                          />
                        </label>
                        <div className="cal-seg-row">
                          <button
                            type="button"
                            className={`cal-seg-btn ${newPlanType === 'gym' ? 'active' : ''}`}
                            onClick={() => setNewPlanType('gym')}
                          >
                            GYM
                          </button>
                          <button
                            type="button"
                            className={`cal-seg-btn ${newPlanType === 'home' ? 'active' : ''}`}
                            onClick={() => setNewPlanType('home')}
                          >
                            HOME
                          </button>
                        </div>
                        <button type="submit" className="cal-blue-btn">
                          Save Plan
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="cal-white-action-btn"
                        onClick={() => setShowCreatePlan(true)}
                      >
                        <Plus size={16} aria-hidden="true" />
                        <span>Create New</span>
                      </button>
                    )}
                  </>
                ) : (
                  /* PLANS -> NUTRITION */
                  <>
                    <div className="cal-card">
                      <div className="cal-row-between">
                        <div>
                          <h3 className="cal-card-title">Today&apos;s Nutrition</h3>
                          <p className="cal-card-sub">
                            {todayMacros.calories} / {state.nutritionTargets.calories} kcal
                          </p>
                        </div>
                        <button
                          type="button"
                          className="cal-text-btn"
                          onClick={() => setShowTargetsForm((v) => !v)}
                        >
                          {showTargetsForm ? 'Close' : 'Edit Targets'}
                        </button>
                      </div>

                      {(
                        [
                          { label: 'Calories', cur: todayMacros.calories, goal: state.nutritionTargets.calories, unit: 'kcal', color: '#2f6fed' },
                          { label: 'Protein', cur: todayMacros.protein, goal: state.nutritionTargets.protein, unit: 'g', color: '#28b96d' },
                          { label: 'Carbs', cur: todayMacros.carbs, goal: state.nutritionTargets.carbs, unit: 'g', color: '#f59842' },
                          { label: 'Fat', cur: todayMacros.fat, goal: state.nutritionTargets.fat, unit: 'g', color: '#a78bfa' },
                        ] as const
                      ).map((m) => {
                        const pct = Math.min(100, Math.round((m.cur / Math.max(1, m.goal)) * 100));
                        return (
                          <div key={m.label} className="cal-macro-row">
                            <div className="cal-row-between" style={{ fontSize: 13 }}>
                              <span style={{ fontWeight: 600, color: 'var(--cal-ink)' }}>{m.label}</span>
                              <span className="cal-muted-text">
                                {m.cur} / {m.goal} {m.unit}
                              </span>
                            </div>
                            <div className="cal-bar-track">
                              <div className="cal-bar-fill" style={{ width: `${pct}%`, background: m.color }} />
                            </div>
                          </div>
                        );
                      })}

                      <div className="cal-row-between" style={{ paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--cal-ink)' }}>
                          Water: {waterToday.toFixed(2)} / {state.nutritionTargets.waterLiters} L
                        </span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="cal-soft-pill-btn" onClick={() => handleAddWater(0.25)}>
                            +250 ml
                          </button>
                          <button type="button" className="cal-soft-pill-btn" onClick={() => handleAddWater(0.5)}>
                            +500 ml
                          </button>
                        </div>
                      </div>

                      {showTargetsForm && (
                        <form className="cal-stack" style={{ gap: 10, paddingTop: 10 }} onSubmit={handleSaveTargets}>
                          <div className="cal-grid-2">
                            <label className="cal-field">
                              <span className="cal-field-label">Calories (kcal)</span>
                              <input
                                type="number"
                                className="cal-input"
                                value={targetCalDraft ?? String(state.nutritionTargets.calories)}
                                onChange={(e) => setTargetCalDraft(e.target.value)}
                              />
                            </label>
                            <label className="cal-field">
                              <span className="cal-field-label">Protein (g)</span>
                              <input
                                type="number"
                                className="cal-input"
                                value={targetProDraft ?? String(state.nutritionTargets.protein)}
                                onChange={(e) => setTargetProDraft(e.target.value)}
                              />
                            </label>
                            <label className="cal-field">
                              <span className="cal-field-label">Carbs (g)</span>
                              <input
                                type="number"
                                className="cal-input"
                                value={targetCarbDraft ?? String(state.nutritionTargets.carbs)}
                                onChange={(e) => setTargetCarbDraft(e.target.value)}
                              />
                            </label>
                            <label className="cal-field">
                              <span className="cal-field-label">Fat (g)</span>
                              <input
                                type="number"
                                className="cal-input"
                                value={targetFatDraft ?? String(state.nutritionTargets.fat)}
                                onChange={(e) => setTargetFatDraft(e.target.value)}
                              />
                            </label>
                          </div>
                          <label className="cal-field">
                            <span className="cal-field-label">Water Goal (L)</span>
                            <input
                              type="number"
                              step="0.1"
                              className="cal-input"
                              value={targetWaterDraft ?? String(state.nutritionTargets.waterLiters)}
                              onChange={(e) => setTargetWaterDraft(e.target.value)}
                            />
                          </label>
                          <button type="submit" className="cal-blue-btn">
                            Save Targets
                          </button>
                        </form>
                      )}
                    </div>

                    {state.customStaples.length > 0 && (
                      <div className="cal-card">
                        <div className="cal-section-eyebrow" style={{ marginTop: 0 }}>Quick-Log Staples</div>
                        <div className="cal-chip-wrap">
                          {state.customStaples.map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              className="cal-soft-pill-btn"
                              onClick={() => handleQuickLogStaple(st.id)}
                            >
                              + {st.name} ({st.protein}g P)
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {showFoodForm ? (
                      <form className="cal-card cal-stack" style={{ gap: 10 }} onSubmit={handleLogFood}>
                        <div className="cal-row-between">
                          <h3 className="cal-card-title">Log Meal</h3>
                          <button type="button" className="cal-text-btn" onClick={() => setShowFoodForm(false)}>
                            Cancel
                          </button>
                        </div>
                        <div className="cal-grid-2">
                          <label className="cal-field">
                            <span className="cal-field-label">Meal</span>
                            <select
                              className="cal-input"
                              value={foodMeal}
                              onChange={(e) => setFoodMeal(e.target.value as FoodEntry['meal'])}
                            >
                              <option value="breakfast">Breakfast</option>
                              <option value="lunch">Lunch</option>
                              <option value="dinner">Dinner</option>
                              <option value="snack">Snack</option>
                            </select>
                          </label>
                          <label className="cal-field">
                            <span className="cal-field-label">Food Name</span>
                            <input
                              className="cal-input"
                              placeholder="Chicken & rice"
                              value={foodName}
                              onChange={(e) => setFoodName(e.target.value)}
                              required
                            />
                          </label>
                        </div>
                        <div className="cal-grid-2">
                          <label className="cal-field">
                            <span className="cal-field-label">Calories</span>
                            <input type="number" className="cal-input" placeholder="550" value={foodCal} onChange={(e) => setFoodCal(e.target.value)} />
                          </label>
                          <label className="cal-field">
                            <span className="cal-field-label">Protein (g)</span>
                            <input type="number" className="cal-input" placeholder="48" value={foodPro} onChange={(e) => setFoodPro(e.target.value)} />
                          </label>
                          <label className="cal-field">
                            <span className="cal-field-label">Carbs (g)</span>
                            <input type="number" className="cal-input" placeholder="60" value={foodCarbs} onChange={(e) => setFoodCarbs(e.target.value)} />
                          </label>
                          <label className="cal-field">
                            <span className="cal-field-label">Fat (g)</span>
                            <input type="number" className="cal-input" placeholder="12" value={foodFat} onChange={(e) => setFoodFat(e.target.value)} />
                          </label>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: '#6b7896' }}>
                          <input type="checkbox" checked={saveAsStaple} onChange={(e) => setSaveAsStaple(e.target.checked)} />
                          <span>Save as quick-log staple</span>
                        </label>
                        <button type="submit" className="cal-blue-btn">
                          Log Food
                        </button>
                      </form>
                    ) : (
                      <button type="button" className="cal-white-action-btn" onClick={() => setShowFoodForm(true)}>
                        <Plus size={16} aria-hidden="true" />
                        <span>Log Food</span>
                      </button>
                    )}

                    <div className="cal-card">
                      <h3 className="cal-card-title">Logged Today ({todayFoods.length})</h3>
                      {todayFoods.length === 0 ? (
                        <p className="cal-muted-text" style={{ margin: '6px 0 0' }}>No meals logged today yet.</p>
                      ) : (
                        <div className="cal-hairline-list">
                          {todayFoods.map((f) => (
                            <div key={f.id} className="cal-hairline-row">
                              <div>
                                <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--cal-ink)' }}>{f.name}</strong>
                                <span className="cal-tiny-date">
                                  {f.meal} · {f.calories} kcal · P {f.protein}g · C {f.carbs}g · F {f.fat}g
                                </span>
                              </div>
                              <button
                                type="button"
                                className="cal-icon-quiet"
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
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ============================================================
          PROGRESS TAB (IMG_3188)
         ============================================================ */}
      {navTab === 'progress' && (
        <ProgressChartsView
          state={state}
          onCloseBuilding={onClose}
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
          MENU TAB (IMG_3199, IMG_3202, IMG_3234)
         ============================================================ */}
      {navTab === 'menu' && (
        <>
          {menuScreen === 'connected' ? (
            <ConnectedAppsView
              state={state}
              todayKey={todayKey}
              onApplySyncedState={updateState}
              onOpenPhoenixAI={onOpenPhoenixAI}
              onBack={() => setMenuScreen('root')}
            />
          ) : menuScreen === 'photos' ? (
            <div className="cal-screen">
              <header className="cal-topbar">
                <button
                  type="button"
                  className="cal-circle-btn"
                  aria-label="Back to Menu"
                  onClick={() => setMenuScreen('root')}
                >
                  <ArrowLeft size={18} aria-hidden="true" />
                </button>
                <h2 className="cal-topbar-title">Progress Photo Gallery</h2>
                <span style={{ width: 38 }} aria-hidden="true" />
              </header>

              <div className="cal-scroll-body">
                <div className="cal-card cal-stack" style={{ gap: 10 }}>
                  <p className="cal-card-sub" style={{ margin: 0 }}>
                    Stored privately in your device&apos;s IndexedDB — never uploaded anywhere.
                  </p>
                  <div className="cal-seg-row">
                    {(['front', 'side', 'back'] as const).map((pose) => (
                      <button
                        key={pose}
                        type="button"
                        className={`cal-seg-btn ${photoPose === pose ? 'active' : ''}`}
                        style={{ textTransform: 'capitalize' }}
                        onClick={() => setPhotoPose(pose)}
                      >
                        {pose}
                      </button>
                    ))}
                  </div>
                  <input
                    className="cal-input"
                    placeholder="Optional note (lighting, morning check-in)…"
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
                    className="cal-blue-btn"
                    disabled={photoUploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Camera size={16} aria-hidden="true" />
                    <span>{photoUploading ? 'Saving locally…' : 'Add Progress Photo'}</span>
                  </button>
                  {photoError && <div className="cal-card-sub" style={{ color: '#e0353b' }}>{photoError}</div>}
                </div>

                {compareIds.length === 2 && (
                  <div className="cal-card">
                    <div className="cal-row-between" style={{ marginBottom: 8 }}>
                      <h3 className="cal-card-title">Side-by-Side Compare</h3>
                      <button type="button" className="cal-text-btn" onClick={() => setCompareIds([])}>
                        Clear
                      </button>
                    </div>
                    <div className="cal-photo-grid">
                      {compareIds.map((cid) => {
                        const meta = state.progressPhotos.find((p) => p.id === cid);
                        const src = photoDataMap[cid];
                        if (!meta || !src) return null;
                        return (
                          <div key={cid} className="cal-photo-tile">
                            <img src={src} alt={`Progress ${meta.date}`} />
                            <div className="cal-photo-cap">
                              <span>{meta.date}</span>
                              {meta.weightKg !== undefined && <span>{meta.weightKg} kg</span>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {state.progressPhotos.length === 0 ? (
                  <div className="cal-card cal-empty-card">
                    <Camera size={24} style={{ color: '#9aa6bf' }} aria-hidden="true" />
                    <p className="cal-muted-text" style={{ margin: 0 }}>
                      No progress photos yet. Add a Front, Side, or Back check-in above.
                    </p>
                  </div>
                ) : (
                  <div className="cal-photo-grid">
                    {state.progressPhotos.map((p) => {
                      const src = photoDataMap[p.id];
                      const selected = compareIds.includes(p.id);
                      return (
                        <div
                          key={p.id}
                          className="cal-photo-tile"
                          style={selected ? { boxShadow: '0 0 0 2px #2f6fed' } : undefined}
                        >
                          {src ? (
                            <img src={src} alt={`Progress check-in ${p.date}`} />
                          ) : (
                            <div className="cal-photo-placeholder">Local photo</div>
                          )}
                          <div className="cal-photo-cap">
                            <div>
                              <strong style={{ display: 'block', fontSize: 12 }}>{p.date}</strong>
                              <span className="cal-tiny-date">
                                {p.pose} {p.weightKg !== undefined ? `· ${p.weightKg} kg` : ''}
                              </span>
                            </div>
                            <div style={{ display: 'flex', gap: 2 }}>
                              <button
                                type="button"
                                className="cal-icon-quiet"
                                aria-label="Compare photo"
                                onClick={() => toggleComparePhoto(p.id)}
                              >
                                <Columns2 size={14} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="cal-icon-quiet"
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
            </div>
          ) : (
            /* Menu Root (Exact Caliber IMG_3199 + IMG_3202 minus red bloat items) */
            <div className="cal-screen">
              <header className="cal-topbar">
                {onClose ? (
                  <button
                    type="button"
                    className="cal-circle-btn"
                    aria-label="Return to 3D city"
                    onClick={onClose}
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                ) : (
                  <span style={{ width: 38 }} aria-hidden="true" />
                )}
                <h2 className="cal-topbar-title">Menu</h2>
                <span style={{ width: 38 }} aria-hidden="true" />
              </header>

              <div className="cal-scroll-body">
                {/* Group 1: Progress Photo Gallery */}
                <div className="cal-card cal-menu-card">
                  <button
                    type="button"
                    className="cal-menu-row"
                    onClick={() => setMenuScreen('photos')}
                  >
                    <span className="cal-menu-icon">
                      <Image size={18} aria-hidden="true" />
                    </span>
                    <span className="cal-menu-label">Progress Photo Gallery</span>
                    <span className="cal-tiny-date" style={{ marginRight: 4 }}>
                      {state.progressPhotos.length}
                    </span>
                    <ChevronRight size={17} style={{ color: '#9aa6bf' }} aria-hidden="true" />
                  </button>
                </div>

                {/* Group 2: Offline Toggle (IMG_3199 green item) */}
                <div className="cal-card cal-menu-card">
                  <div className="cal-menu-row">
                    <span className="cal-menu-icon">
                      <WifiOff size={18} aria-hidden="true" />
                    </span>
                    <span className="cal-menu-label">Offline</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={offlinePreferred}
                      aria-label="Offline local-first storage"
                      className={`cal-switch ${offlinePreferred ? 'on' : ''}`}
                      onClick={() => setOfflinePreferred((v) => !v)}
                    >
                      <span className="cal-switch-thumb" />
                    </button>
                  </div>
                </div>

                {/* Group 3: Settings -> Connected Apps (Apple Health / Eufy / Casio / Strava / MCP) */}
                <div className="cal-section-eyebrow">Settings</div>
                <div className="cal-card cal-menu-card">
                  <button
                    type="button"
                    className="cal-menu-row"
                    onClick={() => setMenuScreen('connected')}
                  >
                    <span className="cal-menu-icon">
                      <Link2 size={18} aria-hidden="true" />
                    </span>
                    <div style={{ flex: 1, textAlign: 'left' }}>
                      <span className="cal-menu-label" style={{ display: 'block' }}>Connected Apps</span>
                      <span className="cal-tiny-date">Apple Health (Eufy + Casio), Strava, MCP</span>
                    </div>
                    <ChevronRight size={17} style={{ color: '#9aa6bf' }} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Pinned Caliber Bottom 4-Tab Bar */}
      {renderBottomBar()}

      {/* ============================================================
          CALIBER WHITE BOTTOM-SHEET MODALS
         ============================================================ */}

      {/* Floating + Action Sheet (ONLY Strength Workout, Log Nutrition, Progress Photo) */}
      {showFabMenu && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Log activity"
          onClick={() => setShowFabMenu(false)}
        >
          <div className="cal-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <h3 className="cal-card-title">Log Activity</h3>
              <button
                type="button"
                className="cal-circle-btn"
                aria-label="Close menu"
                onClick={() => setShowFabMenu(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="cal-hairline-list">
              <button
                type="button"
                className="cal-sheet-row-btn"
                onClick={() => {
                  setShowFabMenu(false);
                  setShowStartPicker(true);
                }}
              >
                <Dumbbell size={18} style={{ color: '#f44348' }} aria-hidden="true" />
                <span>Strength Workout</span>
              </button>
              <button
                type="button"
                className="cal-sheet-row-btn"
                onClick={() => {
                  setShowFabMenu(false);
                  setNavTab('plans');
                  setPlansSubTab('nutrition');
                  setShowFoodForm(true);
                }}
              >
                <Utensils size={18} style={{ color: '#28b96d' }} aria-hidden="true" />
                <span>Log Nutrition</span>
              </button>
              <button
                type="button"
                className="cal-sheet-row-btn"
                onClick={() => {
                  setShowFabMenu(false);
                  setNavTab('menu');
                  setMenuScreen('photos');
                }}
              >
                <Camera size={18} style={{ color: '#2f6fed' }} aria-hidden="true" />
                <span>Progress Photo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Start Strength Workout Picker */}
      {showStartPicker && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Start strength workout"
          onClick={() => setShowStartPicker(false)}
        >
          <div className="cal-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <h3 className="cal-card-title">Start Strength Workout</h3>
              <button
                type="button"
                className="cal-circle-btn"
                aria-label="Close"
                onClick={() => setShowStartPicker(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {state.gymPlans.some((p) => p.workouts.length > 0) ? (
              <div className="cal-hairline-list" style={{ maxHeight: 260, overflowY: 'auto' }}>
                {state.gymPlans.flatMap((plan) =>
                  plan.workouts.map((wo) => (
                    <button
                      key={wo.id}
                      type="button"
                      className="cal-sheet-row-btn"
                      onClick={() => startSessionFromPlanWorkout(plan, wo, selectedDate)}
                    >
                      <Play size={16} style={{ color: '#2f6fed' }} aria-hidden="true" />
                      <div style={{ textAlign: 'left' }}>
                        <strong style={{ display: 'block', color: 'var(--cal-ink)' }}>{wo.name}</strong>
                        <span className="cal-tiny-date">
                          {plan.name} · {wo.exercises.length} exercises
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : (
              <p className="cal-muted-text" style={{ margin: '4px 0' }}>
                No saved plan workouts yet — start a freestyle session or build a plan in Plans.
              </p>
            )}

            <button
              type="button"
              className="cal-red-btn"
              onClick={() => startQuickEmptySession('Strength Workout', selectedDate)}
            >
              Start Freestyle Workout
            </button>
          </div>
        </div>
      )}

      {/* Home Timeline Workout "..." Action Sheet (IMG_3233) */}
      {workoutMenuTarget && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Workout options"
          onClick={() => setWorkoutMenuTarget(null)}
        >
          <div className="cal-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <h3 className="cal-card-title">{workoutMenuTarget.title}</h3>
              <button
                type="button"
                className="cal-circle-btn"
                aria-label="Close"
                onClick={() => setWorkoutMenuTarget(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="cal-hairline-list">
              <button
                type="button"
                className="cal-sheet-row-btn"
                onClick={() => openExistingWorkoutForEdit(workoutMenuTarget)}
              >
                <Edit3 size={16} aria-hidden="true" />
                <span>View / Edit Workout</span>
              </button>
              <button
                type="button"
                className="cal-sheet-row-btn"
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
                className="cal-sheet-row-btn"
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
                className="cal-sheet-row-btn danger"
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
            className="cal-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Workout summary"
            onClick={() => setSummaryModalWorkout(null)}
          >
            <div className="cal-modal-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="cal-sheet-grabber" aria-hidden="true" />
              <div className="cal-row-between">
                <h3 className="cal-card-title">{summaryModalWorkout.title}</h3>
                <button
                  type="button"
                  className="cal-circle-btn"
                  aria-label="Close summary"
                  onClick={() => setSummaryModalWorkout(null)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="cal-summary-card" style={{ boxShadow: 'none', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="cal-summary-stats">
                  <span className="cal-tiny-date">{summaryModalWorkout.date}</span>
                  <div>
                    <div className="cal-summary-label">Exercises / Sets</div>
                    <strong className="cal-summary-val">{summaryModalWorkout.exercises.length} · {totalSets}</strong>
                  </div>
                  <div>
                    <div className="cal-summary-label">Volume</div>
                    <strong className="cal-summary-val">{Math.round(totalVol).toLocaleString()} kg</strong>
                  </div>
                  {diff && <span className="cal-soft-pill">{diff.emoji} {diff.label}</span>}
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
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Move workout date"
          onClick={() => setMoveModalWorkout(null)}
        >
          <div className="cal-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <h3 className="cal-card-title">Move {moveModalWorkout.title}</h3>
              <button
                type="button"
                className="cal-circle-btn"
                aria-label="Close"
                onClick={() => setMoveModalWorkout(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <label className="cal-field">
              <span className="cal-field-label">New Date</span>
              <input
                type="date"
                className="cal-input"
                value={moveDateDraft}
                onChange={(e) => setMoveDateDraft(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="cal-blue-btn"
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

      {/* Edit Plan Action Sheet (IMG_3181) */}
      {planMenuTarget && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit plan"
          onClick={() => setPlanMenuTarget(null)}
        >
          <div className="cal-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <h3 className="cal-card-title">Edit Plan</h3>
              <button
                type="button"
                className="cal-circle-btn"
                aria-label="Close"
                onClick={() => setPlanMenuTarget(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="cal-hairline-list">
              <button
                type="button"
                className="cal-sheet-row-btn"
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
                className="cal-sheet-row-btn"
                onClick={() => handleDuplicatePlan(planMenuTarget)}
              >
                <Copy size={16} aria-hidden="true" />
                <span>Duplicate</span>
              </button>
              <button
                type="button"
                className="cal-sheet-row-btn"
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
                className="cal-sheet-row-btn"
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
                className="cal-sheet-row-btn"
                onClick={() => handleTogglePlanType(planMenuTarget)}
              >
                <Dumbbell size={16} aria-hidden="true" />
                <span>Change Type ({planMenuTarget.locationType === 'gym' ? 'Switch to HOME' : 'Switch to GYM'})</span>
              </button>
              <button
                type="button"
                className="cal-sheet-row-btn danger"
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
