import React, { useEffect, useMemo, useState } from 'react';
import type { PhoenixState } from '../types/phoenix';
import {
  computePhoenixMetrics,
  createInitialState,
  getTodayKey,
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

export const PhoenixProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PhoenixState>(loadPersistedState);
  const [todayKey, setTodayKey] = useState<string>(() => getTodayKey());

  // Reactively refresh todayKey across midnight if the standalone PWA stays open overnight
  useEffect(() => {
    const syncToday = () => {
      const nextKey = getTodayKey();
      setTodayKey((prev) => (prev === nextKey ? prev : nextKey));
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

  const updateState = (updater: (prev: PhoenixState) => PhoenixState) => {
    setState((prev) => updater(prev));
  };

  const resetAllData = () => {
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
  };

  const importJsonState = (jsonStr: string): { ok: boolean; error?: string } => {
    const result = parseAndMergeBackup(jsonStr, state.settings.geminiApiKey);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    setState(result.state);
    return { ok: true };
  };

  const { phoenixScore, buildingVitality } = useMemo(
    () => computePhoenixMetrics(state, todayKey),
    [state, todayKey]
  );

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
