import React, { useEffect, useMemo, useState } from 'react';
import type { BuildingId, PhoenixState } from '../types/phoenix';
import { createInitialState, getTodayKey } from './initialState';
import { PhoenixContext } from './phoenixContext';

const STORAGE_KEY = 'project_phoenix_state_v1';

function loadPersistedState(): PhoenixState {
  const base = createInitialState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<PhoenixState>;
    return {
      ...base,
      ...parsed,
      nutritionTargets: { ...base.nutritionTargets, ...(parsed.nutritionTargets ?? {}) },
      prayerSettings: {
        ...base.prayerSettings,
        ...(parsed.prayerSettings ?? {}),
        offsets: { ...base.prayerSettings.offsets, ...(parsed.prayerSettings?.offsets ?? {}) },
      },
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return base;
  }
}

export const PhoenixProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PhoenixState>(loadPersistedState);
  const todayKey = getTodayKey();

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors (photos are stored separately in IndexedDB)
    }
  }, [state]);

  const updateState = (updater: (prev: PhoenixState) => PhoenixState) => {
    setState((prev) => updater(prev));
  };

  const resetAllData = () => {
    const fresh = createInitialState();
    setState(fresh);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  };

  const importJsonState = (jsonStr: string): { ok: boolean; error?: string } => {
    if (jsonStr.length > 2_000_000) {
      return { ok: false, error: 'Backup file exceeds 2 MB limit.' };
    }
    try {
      const parsed = JSON.parse(jsonStr, (key, val) =>
        key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : val
      ) as Partial<PhoenixState>;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.skills)) {
        return { ok: false, error: 'File does not look like a Project Phoenix backup.' };
      }
      const base = createInitialState();
      setState({
        ...base,
        ...parsed,
        settings: { ...base.settings, ...(parsed.settings ?? {}) },
        prayerSettings: {
          ...base.prayerSettings,
          ...(parsed.prayerSettings ?? {}),
          offsets: { ...base.prayerSettings.offsets, ...(parsed.prayerSettings?.offsets ?? {}) },
        },
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Invalid JSON file.' };
    }
  };

  const { phoenixScore, buildingVitality } = useMemo(() => {
    const todayPromises = state.promises.filter((p) => p.date === todayKey);
    const promisesRatio =
      todayPromises.length > 0
        ? todayPromises.filter((p) => p.status === 'kept').length / todayPromises.length
        : 0;

    const habitsDone = state.habits.filter((h) => h.completedDates.includes(todayKey)).length;
    const habitsRatio = state.habits.length > 0 ? habitsDone / state.habits.length : 0;

    const prayersDone = (state.prayersCompleted[todayKey] ?? []).length;
    const masjidRatio = Math.min(1, prayersDone / 5);

    const stepsToday = state.dailySteps[todayKey] ?? 0;
    const workedOutToday = state.workouts.some((w) => w.date === todayKey);
    const gymRatio = Math.min(1, (stepsToday / Math.max(1, state.settings.stepGoal)) * 0.6 + (workedOutToday ? 0.5 : 0));

    const todayFoods = state.foodEntries.filter((f) => f.date === todayKey);
    const protein = todayFoods.reduce((s, f) => s + f.protein, 0);
    const kitchenRatio = Math.min(
      1,
      (protein / Math.max(1, state.nutritionTargets.protein)) * 0.7 + (todayFoods.length > 0 ? 0.3 : 0)
    );

    const doneRest = state.restaurantTasks.filter((t) => t.done).length;
    const restaurantRatio =
      state.restaurantTasks.length > 0 ? doneRest / state.restaurantTasks.length : 0.2;

    const sentDc = state.dataCenterItems.filter((d) => d.status === 'sent').length;
    const datacenterRatio =
      state.dataCenterItems.length > 0 ? Math.min(1, 0.35 + (sentDc / state.dataCenterItems.length) * 0.65) : 0.3;

    const dojoToday = state.dojoSessions.some((s) => s.date === todayKey);
    const kuDone = state.kickUpMilestones.filter((m) => m.done).length;
    const dojoRatio = Math.min(1, (dojoToday ? 0.6 : 0) + (kuDone / Math.max(1, state.kickUpMilestones.length)) * 0.5);

    const townhallRatio = Math.min(1, promisesRatio * 0.6 + habitsRatio * 0.4);

    const vitality: Record<BuildingId, number> = {
      townhall: townhallRatio,
      masjid: masjidRatio,
      gym: gymRatio,
      kitchen: kitchenRatio,
      restaurant: restaurantRatio,
      datacenter: datacenterRatio,
      dojo: dojoRatio,
    };

    const score = Math.round(
      (townhallRatio * 30 + masjidRatio * 25 + gymRatio * 15 + kitchenRatio * 15 + restaurantRatio * 10 + dojoRatio * 5)
    );

    return { phoenixScore: Math.min(100, Math.max(0, score)), buildingVitality: vitality };
  }, [state, todayKey]);

  return (
    <PhoenixContext.Provider
      value={{
        state,
        todayKey,
        updateState,
        resetAllData,
        importJsonState,
        phoenixScore,
        buildingVitality,
      }}
    >
      {children}
    </PhoenixContext.Provider>
  );
};
