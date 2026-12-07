import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  FastingLogEntry,
  FastingType,
  PhoenixState,
  ReelScriptItem,
  SocialChannel,
  SocialPlatform,
  SocialSnapshot,
} from '../types/phoenix';
import { newId } from '../utils/safety';
import {
  computePhoenixMetrics,
  createDefaultSocialChannels,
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

const VALID_FASTING_TYPES: ReadonlySet<FastingType> = new Set<FastingType>([
  'voluntary',
  'sunnah',
  'qada',
  'ramadan',
  'white-days',
]);

function sanitizeFastingLog(raw: unknown): Record<string, FastingLogEntry> {
  const clean: Record<string, FastingLogEntry> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  for (const [dateKey, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    const rawType = rec.type;
    const type: FastingType =
      typeof rawType === 'string' && VALID_FASTING_TYPES.has(rawType as FastingType)
        ? (rawType as FastingType)
        : 'voluntary';
    const loggedAt =
      typeof rec.loggedAt === 'number' && Number.isFinite(rec.loggedAt) && rec.loggedAt > 0
        ? rec.loggedAt
        : Date.now();
    clean[dateKey] = { type, loggedAt };
  }
  return clean;
}

function loadPersistedState(): PhoenixState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      // Clean-slate v2 migration: carry over only the user's Gemini API key if previously set
      const base: PhoenixState = { ...createInitialState(), fastingLog: {} };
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
      return { ...createInitialState(), fastingLog: {} };
    }
    return {
      ...mergePhoenixState(parsed),
      fastingLog: sanitizeFastingLog(parsed.fastingLog),
    };
  } catch {
    return { ...createInitialState(), fastingLog: {} };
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

  const toggleDojoLesson = useCallback(
    (lessonId: string) => {
      const cleanId = lessonId.trim();
      if (!cleanId) return;
      const dateKey = getTodayKey();
      updateState((prev) => {
        const nextMap = { ...prev.dojoCompletedLessons };
        if (nextMap[cleanId]) {
          delete nextMap[cleanId];
        } else {
          nextMap[cleanId] = dateKey;
        }
        return {
          ...prev,
          dojoCompletedLessons: nextMap,
        };
      });
    },
    [updateState]
  );

  const updateSocialChannel = useCallback(
    (id: SocialPlatform, patch: Partial<Omit<SocialChannel, 'id' | 'history'>>) => {
      updateState((prev) => {
        const baseList =
          prev.socialChannels.length > 0 ? prev.socialChannels : createDefaultSocialChannels();
        const exists = baseList.some((ch) => ch.id === id);
        const nowIso = new Date().toISOString();
        const nextChannels = exists
          ? baseList.map((ch) =>
              ch.id === id
                ? {
                    ...ch,
                    ...patch,
                    id,
                    history: ch.history,
                    updatedAt: patch.updatedAt ?? nowIso,
                  }
                : ch
            )
          : [
              ...baseList,
              {
                ...(createDefaultSocialChannels().find((d) => d.id === id) ?? {
                  id,
                  name: id,
                  handle: '',
                  url: '',
                  followers: 0,
                  posts: 0,
                  views: 0,
                  history: [],
                }),
                ...patch,
                id,
                history: [],
                updatedAt: patch.updatedAt ?? nowIso,
              },
            ];
        return {
          ...prev,
          socialChannels: nextChannels,
        };
      });
    },
    [updateState]
  );

  const logSocialSnapshot = useCallback(
    (id: SocialPlatform, snap: Omit<SocialSnapshot, 'date'> & { date?: string }) => {
      const dateKey = snap.date?.trim() || getTodayKey();
      const nowIso = new Date().toISOString();
      updateState((prev) => {
        const baseList =
          prev.socialChannels.length > 0 ? prev.socialChannels : createDefaultSocialChannels();
        const entry: SocialSnapshot = {
          date: dateKey,
          followers: snap.followers,
          posts: snap.posts,
          ...(snap.views !== undefined ? { views: snap.views } : {}),
          ...(snap.rating !== undefined ? { rating: snap.rating } : {}),
          ...(snap.reviews !== undefined ? { reviews: snap.reviews } : {}),
          ...(snap.note?.trim() ? { note: snap.note.trim() } : {}),
        };
        const nextChannels = baseList.map((ch) => {
          if (ch.id !== id) return ch;
          const filteredHistory = ch.history.filter((h) => h.date !== dateKey);
          return {
            ...ch,
            followers: snap.followers,
            posts: snap.posts,
            views: snap.views !== undefined ? snap.views : ch.views,
            rating: snap.rating !== undefined ? snap.rating : ch.rating,
            reviews: snap.reviews !== undefined ? snap.reviews : ch.reviews,
            updatedAt: nowIso,
            history: [...filteredHistory, entry].sort((a, b) => a.date.localeCompare(b.date)),
          };
        });
        return {
          ...prev,
          socialChannels: nextChannels,
        };
      });
    },
    [updateState]
  );

  const saveReelScript = useCallback(
    (item: Omit<ReelScriptItem, 'id' | 'date'>) => {
      const dateKey = getTodayKey();
      const created: ReelScriptItem = {
        ...item,
        id: newId('reel'),
        date: dateKey,
      };
      updateState((prev) => ({
        ...prev,
        reelScripts: [created, ...prev.reelScripts],
      }));
    },
    [updateState]
  );

  const updateReelScriptStatus = useCallback(
    (id: string, status: ReelScriptItem['status']) => {
      updateState((prev) => ({
        ...prev,
        reelScripts: prev.reelScripts.map((r) => (r.id === id ? { ...r, status } : r)),
      }));
    },
    [updateState]
  );

  const deleteReelScript = useCallback(
    (id: string) => {
      updateState((prev) => ({
        ...prev,
        reelScripts: prev.reelScripts.filter((r) => r.id !== id),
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
    const fresh: PhoenixState = { ...createInitialState(), fastingLog: {} };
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
      let importedFastingLog: Record<string, FastingLogEntry> = {};
      try {
        const rawParsed = JSON.parse(jsonStr, (key, val) =>
          key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : val
        ) as { fastingLog?: unknown };
        importedFastingLog = sanitizeFastingLog(rawParsed?.fastingLog);
      } catch {
        // Fallback to empty fastingLog if secondary parse fails
      }
      setState({
        ...result.state,
        fastingLog: importedFastingLog,
      });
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
        toggleDojoLesson,
        updateSocialChannel,
        logSocialSnapshot,
        saveReelScript,
        updateReelScriptStatus,
        deleteReelScript,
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
