import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { PhoenixState } from '../types/phoenix';
import { newId } from '../utils/safety';
import {
  computePhoenixMetrics,
  createInitialState,
  getTodayKey,
  getTodaySalesReps,
  mergePhoenixState,
  parseAndMergeBackup,
} from './initialState';
import { clearAllProgressPhotos } from './photoDb';
import { PhoenixContext } from './phoenixContext';

const STORAGE_KEY = 'project_phoenix_state_v2';
const LEGACY_V1_KEY = 'project_phoenix_state_v1';

function loadPersistedState(): PhoenixState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // Clean-slate v2 migration: carry over only the user's Gemini API key if previously set
      const base = createInitialState();
      try {
        const legacyRaw = localStorage.getItem(LEGACY_V1_KEY);
        if (legacyRaw) {
          const legacy = JSON.parse(legacyRaw) as { settings?: { geminiApiKey?: string } };
          const key = legacy?.settings?.geminiApiKey?.trim();
          if (key) base.settings.geminiApiKey = key;
          localStorage.removeItem(LEGACY_V1_KEY);
        }
      } catch {
        // Ignore legacy parse errors
      }
      return base;
    }
    const parsed = JSON.parse(raw) as Partial<PhoenixState>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createInitialState();
    }
    return mergePhoenixState(parsed);
  } catch {
    return createInitialState();
  }
}

function normalizeSalesRepsForDay(prev: PhoenixState, currentKey: string): PhoenixState {
  if (prev.salesRepsDate === currentKey) return prev;
  return {
    ...prev,
    salesRepsLogged: 0,
    salesRepsDate: currentKey,
  };
}

export const PhoenixProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PhoenixState>(loadPersistedState);
  const [todayKey, setTodayKey] = useState<string>(() => getTodayKey());

  // Reactively refresh todayKey across midnight if the standalone PWA stays open overnight
  useEffect(() => {
    const syncToday = () => {
      const nextKey = getTodayKey();
      setTodayKey((prev) => (prev === nextKey ? prev : nextKey));
      setState((prev) => normalizeSalesRepsForDay(prev, nextKey));
    };
    const intervalId = window.setInterval(syncToday, 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncToday();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', syncToday);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', syncToday);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors (photos are stored separately in IndexedDB)
    }
  }, [state]);

  const updateState = useCallback((updater: (prev: PhoenixState) => PhoenixState) => {
    const currentKey = getTodayKey();
    setTodayKey((prev) => (prev === currentKey ? prev : currentKey));
    setState((prev) => {
      const dayNormalized = normalizeSalesRepsForDay(prev, currentKey);
      const next = updater(dayNormalized);
      // Ensure salesRepsDate is always stamped to today if reps were touched or day rolled over
      if (next.salesRepsDate !== currentKey) {
        return {
          ...next,
          salesRepsDate: currentKey,
        };
      }
      return next;
    });
  }, []);

  const addKickUpMilestone = useCallback(
    (title: string) => {
      const clean = title.trim();
      if (!clean) return;
      updateState((prev) => ({
        ...prev,
        kickUpMilestones: [
          ...prev.kickUpMilestones,
          { id: newId('ku'), title: clean, done: false },
        ],
      }));
    },
    [updateState]
  );

  const deleteKickUpMilestone = useCallback(
    (id: string) => {
      updateState((prev) => ({
        ...prev,
        kickUpMilestones: prev.kickUpMilestones.filter((m) => m.id !== id),
      }));
    },
    [updateState]
  );

  const toggleKickUpMilestone = useCallback(
    (id: string) => {
      updateState((prev) => ({
        ...prev,
        kickUpMilestones: prev.kickUpMilestones.map((m) =>
          m.id === id ? { ...m, done: !m.done } : m
        ),
      }));
    },
    [updateState]
  );

  const updatePromiseText = useCallback(
    (id: string, text: string) => {
      const clean = text.trim();
      if (!clean) return;
      updateState((prev) => ({
        ...prev,
        promises: prev.promises.map((p) => (p.id === id ? { ...p, text: clean } : p)),
      }));
    },
    [updateState]
  );

  const resetAllData = useCallback(() => {
    const fresh = createInitialState();
    setState(fresh);
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // Ignore storage quota/access errors
    }
    void clearAllProgressPhotos().catch(() => {
      // Ignore IndexedDB errors in restricted browsing modes
    });
  }, []);

  const importJsonState = useCallback(
    (jsonStr: string): { ok: boolean; error?: string } => {
      const result = parseAndMergeBackup(jsonStr, state.settings.geminiApiKey);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }
      setState(result.state);
      return { ok: true };
    },
    [state.settings.geminiApiKey]
  );

  const todaySalesReps = useMemo(
    () => getTodaySalesReps(state, todayKey),
    [state, todayKey]
  );

  const { phoenixScore, buildingVitality } = useMemo(
    () => computePhoenixMetrics(state, todayKey),
    [state, todayKey]
  );

  return (
    <PhoenixContext.Provider
      value={{
        state,
        todayKey,
        todaySalesReps,
        updateState,
        addKickUpMilestone,
        deleteKickUpMilestone,
        toggleKickUpMilestone,
        updatePromiseText,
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
