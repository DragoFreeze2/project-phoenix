import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button as GlassButton, TabBar as GlassTabBar } from 'glisse';
import {
  Bot,
  Box,
  Building2,
  Clapperboard,
  Cloud,
  CloudLightning,
  CloudRain,
  Dumbbell,
  Flame,
  Footprints,
  GraduationCap,
  Landmark,
  Moon,
  Sparkles,
  Sun,
  SunMoon,
  Sunset,
  Swords,
  Vault,
  X,
} from 'lucide-react';
import {
  CityCanvas,
  type BuildingMarkerInfo,
  type FpsControllerHandle,
  type FpsStateSnapshot,
} from './components/CityCanvas';
import { HOTBAR_BLOCKS, type EditableBlockType } from './city/minecraftWorld';
import type { CityVitalitySnapshot } from './city/livingAtmosphere';
import { fetchErbilWeather, type ErbilWeatherSnapshot } from './services/erbilWeather';
import { triggerHaptic } from './services/haptics';
import { applyHealthSyncPayload, parseHealthSyncFromUrl, pullFromSyncEndpoint } from './services/healthSync';
import {
  mergeMoodleApiData,
  mergeMoodleDeadlines,
  syncMoodleApiFromWorker,
  syncMoodleCalendarFromWorker,
} from './services/moodleSync';
import { syncMoodleAlertsToDeadlines } from './services/moodleAutoExam';
import { fetchWorkerHealthData } from './services/pushNotifications';
import { computePrayerSchedule } from './services/prayers';
import {
  ackMcpCommands,
  applyMcpCommands,
  fetchPendingMcpCommands,
  pushMcpSnapshot,
} from './services/mcpSync';
import { PhoenixProvider } from './store/usePhoenixStore';
import { usePhoenix } from './store/phoenixContext';
import type { BuildingId, PhoenixState, TimeOfDayMode, UniversityState, VaultState } from './types/phoenix';
import { extractFirstUrl, sanitizeHttpUrl } from './utils/safety';

type ExtendedCityCanvasProps = React.ComponentProps<typeof CityCanvas> & {
  isOverlayOpen?: boolean;
  desktopDrawerWidth?: number;
};

const CityCanvasStage = CityCanvas as React.ComponentType<ExtendedCityCanvasProps>;

const loadTownHallPanel = () => import('./components/buildings/TownHallPanel');
const loadMasjidPanel = () => import('./components/buildings/MasjidPanel');
const loadGymPanel = () => import('./components/buildings/GymPanel');
const loadRestaurantPanel = () => import('./components/buildings/RestaurantPanel');
const loadDojoPanel = () => import('./components/buildings/DojoPanel');
const loadUniversityPanel = () => import('./components/buildings/UniversityPanel');
const loadCinemaPanel = () => import('./components/buildings/CinemaPanel');
const loadVaultPanel = () => import('./components/buildings/VaultPanel');
const loadMinecraftFpsHud = () => import('./components/MinecraftFpsHud');
const loadProgressModal = () => import('./components/ProgressModal');
const loadBriefingModal = () => import('./components/BriefingModal');

const buildingLoaders: Record<BuildingId, () => Promise<unknown>> = {
  townhall: loadTownHallPanel,
  masjid: loadMasjidPanel,
  gym: loadGymPanel,
  restaurant: loadRestaurantPanel,
  dojo: loadDojoPanel,
  university: loadUniversityPanel,
  cinema: loadCinemaPanel,
  vault: loadVaultPanel,
};

const preloadedBuildings = new Set<BuildingId>();

function preloadBuilding(id: BuildingId): void {
  if (preloadedBuildings.has(id)) return;
  preloadedBuildings.add(id);
  void buildingLoaders[id]().catch(() => {
    preloadedBuildings.delete(id);
  });
}

const TownHallPanel = lazy(() => loadTownHallPanel().then((m) => ({ default: m.TownHallPanel })));
const MasjidPanel = lazy(() => loadMasjidPanel().then((m) => ({ default: m.MasjidPanel })));
const GymPanel = lazy(() => loadGymPanel().then((m) => ({ default: m.GymPanel })));
const RestaurantPanel = lazy(() =>
  loadRestaurantPanel().then((m) => ({ default: m.RestaurantPanel }))
);
const DojoPanel = lazy(() => loadDojoPanel().then((m) => ({ default: m.DojoPanel })));
const UniversityPanel = lazy(() =>
  loadUniversityPanel().then((m) => ({ default: m.UniversityPanel }))
);
const CinemaPanel = lazy(() => loadCinemaPanel().then((m) => ({ default: m.CinemaPanel })));
const VaultPanel = lazy(() => loadVaultPanel().then((m) => ({ default: m.VaultPanel })));
const MinecraftFpsHud = lazy(() =>
  loadMinecraftFpsHud().then((m) => ({ default: m.MinecraftFpsHud }))
);
const PhoenixAIModal = lazy(() =>
  import('./components/PhoenixAIModal').then((m) => ({ default: m.PhoenixAIModal }))
);
const ProgressModal = lazy(() => loadProgressModal().then((m) => ({ default: m.ProgressModal })));
const BriefingModal = lazy(() => loadBriefingModal().then((m) => ({ default: m.BriefingModal })));
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const ShareRouterModal = lazy(() =>
  import('./components/ShareRouterModal').then((m) => ({ default: m.ShareRouterModal }))
);

const BuildingSheetFallback: React.FC = () => (
  <div
    role="status"
    aria-label="Loading panel"
    style={{
      flex: 1,
      minHeight: '55dvh',
      background: '#000000',
      padding: '18px 18px 28px',
      display: 'flex',
      flexDirection: 'column',
      gap: 14,
      color: '#71717a',
    }}
  >
    <style>{`@keyframes phoenixOledPulse{0%,100%{opacity:.45}50%{opacity:.85}}`}</style>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <div
        style={{
          width: 148,
          height: 22,
          borderRadius: 8,
          background: '#18181b',
          animation: 'phoenixOledPulse 1.4s ease-in-out infinite',
        }}
      />
      <div
        style={{
          width: 30,
          height: 30,
          borderRadius: 999,
          background: '#18181b',
          animation: 'phoenixOledPulse 1.4s ease-in-out infinite',
        }}
      />
    </div>
    <div
      style={{
        height: 86,
        borderRadius: 14,
        background: '#111113',
        border: '1px solid #27272a',
        animation: 'phoenixOledPulse 1.4s ease-in-out 0.12s infinite',
      }}
    />
    <div
      style={{
        height: 124,
        borderRadius: 14,
        background: '#111113',
        border: '1px solid #27272a',
        animation: 'phoenixOledPulse 1.4s ease-in-out 0.24s infinite',
      }}
    />
  </div>
);

const ModalOverlayFallback: React.FC = () => (
  <div
    role="status"
    aria-label="Loading"
    style={{
      position: 'fixed',
      inset: 0,
      zIndex: 90,
      background: 'rgba(0, 0, 0, 0.72)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      pointerEvents: 'none',
    }}
  >
    <style>{`@keyframes phoenixOledSpin{to{transform:rotate(360deg)}}`}</style>
    <div
      style={{
        width: 36,
        height: 36,
        borderRadius: 999,
        background: '#000000',
        border: '1px solid #27272a',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: 16,
          height: 16,
          borderRadius: 999,
          border: '2px solid #27272a',
          borderTopColor: '#a1a1aa',
          animation: 'phoenixOledSpin 0.75s linear infinite',
        }}
      />
    </div>
  </div>
);

function readInitialShareParams(): { hasShare: boolean; url: string; note: string } {
  const params = new URLSearchParams(window.location.search);
  const sUrl = (params.get('share_url') || '').slice(0, 1000);
  const sText = (params.get('share_text') || '').slice(0, 1200);
  const sTitle = (params.get('share_title') || '').slice(0, 300);
  if (!sUrl && !sText && !sTitle) return { hasShare: false, url: '', note: '' };

  const detectedUrl = sanitizeHttpUrl(sUrl) || extractFirstUrl(sText);
  const rawMatch = sText.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? detectedUrl;
  const cleanedText = rawMatch ? sText.replace(rawMatch, '').trim() : sText.trim();
  const combinedNote = [sTitle.trim(), cleanedText].filter(Boolean).join(' — ');
  return { hasShare: true, url: detectedUrl, note: combinedNote };
}

function parseMoodleAlertQuery(input: string): {
  openUniversity: boolean;
  alertId: string | null;
  targetBuilding: BuildingId | null;
} {
  try {
    const search = input.includes('?') ? input.slice(input.indexOf('?')) : input;
    const params = new URLSearchParams(search);
    const building = (params.get('building') || '').trim().toLowerCase();
    const alertId = (params.get('moodleAlert') || '').trim().slice(0, 200) || null;
    const openUniversity = building === 'university' || Boolean(alertId);
    const targetBuilding: BuildingId | null =
      building === 'cinema' || building === 'vault' || building === 'university'
        ? (building as BuildingId)
        : null;
    return {
      openUniversity,
      alertId,
      targetBuilding,
    };
  } catch {
    return { openUniversity: false, alertId: null, targetBuilding: null };
  }
}

interface BuildingMeta {
  id: BuildingId;
  shortName: string;
  fullName: string;
  subtitle: string;
  icon: React.FC<{ size?: number }>;
  color?: string;
}

const BUILDINGS: BuildingMeta[] = [
  {
    id: 'townhall',
    shortName: 'HQ',
    fullName: 'Town Hall HQ',
    subtitle: 'Daily promises, habits, 10 skills & composure tools',
    icon: Building2,
  },
  {
    id: 'masjid',
    shortName: 'Masjid',
    fullName: 'The Masjid',
    subtitle: 'Prayer times, Tajweed Mushaf, Azkar, Qibla & Hadith',
    icon: Landmark,
  },
  {
    id: 'gym',
    shortName: 'Gym',
    fullName: 'Phoenix Gym',
    subtitle: 'Workouts, nutrition, Apple Health & photos',
    icon: Dumbbell,
  },
  {
    id: 'restaurant',
    shortName: 'ESF',
    fullName: 'Ember Smoke & Flavor',
    subtitle: 'Marketing, live sales reps, outreach & voice training',
    icon: Flame,
  },
  {
    id: 'dojo',
    shortName: 'Dojo',
    fullName: 'The Dojo',
    subtitle: 'Boxing rounds, martial arts drills & kick-up',
    icon: Swords,
  },
  {
    id: 'university',
    shortName: 'Uni',
    fullName: 'UKH University',
    subtitle: 'CS & AI · Schedule, Grades & AI SecOps',
    icon: GraduationCap,
    color: '#d4a84b',
  },
  {
    id: 'cinema',
    shortName: 'Cinema',
    fullName: 'The Cinema',
    subtitle: 'Media & Reel Vault · IG, YouTube & TikTok',
    icon: Clapperboard,
    color: '#e11d48',
  },
  {
    id: 'vault',
    shortName: 'Vault',
    fullName: 'The Vault',
    subtitle: 'IQD & USD · Income, Expenses, Goals & IOUs',
    icon: Vault,
    color: '#059669',
  },
];

const TIME_CYCLE: TimeOfDayMode[] = ['auto', 'day', 'dusk', 'night'];

const TIME_LABELS: Record<TimeOfDayMode, string> = {
  auto: 'Auto',
  day: 'Day',
  dusk: 'Dusk',
  night: 'Night',
};

const MOODLE_SYNC_THROTTLE_MS = 5 * 60_000;
const ERBIL_WEATHER_REFRESH_MS = 30 * 60_000;

const PhoenixCrestSvg: React.FC = () => (
  <img
    src={`${import.meta.env.BASE_URL}icons/icon-512.png?v=2`}
    alt=""
    aria-hidden="true"
    style={{
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      transform: 'scale(1.18)',
      display: 'block',
    }}
  />
);

const PhoenixAppShell: React.FC = () => {
  const { state, todayKey, updateState, phoenixScore, buildingVitality } = usePhoenix();
  // focusedBuilding starts the unobstructed 3D fly-in and preloads the panel;
  // openedBuilding becomes non-null the instant the camera arrives in front of the building.
  const [focusedBuilding, setFocusedBuilding] = useState<BuildingId | null>(null);
  const [openedBuilding, setOpenedBuilding] = useState<BuildingId | null>(null);
  const [pendingMoodleAlertId, setPendingMoodleAlertId] = useState<string | null>(null);
  const [initialShare] = useState(readInitialShareParams);
  const [shareOpen, setShareOpen] = useState(initialShare.hasShare);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMounted, setAiMounted] = useState(false);
  if (aiOpen && !aiMounted) {
    setAiMounted(true);
  }
  const [aiPrefill, setAiPrefill] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mcPackRevision, setMcPackRevision] = useState(0);
  const [fpsMode, setFpsMode] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<EditableBlockType>(HOTBAR_BLOCKS[0].type);
  const [fpsState, setFpsState] = useState<FpsStateSnapshot>({
    flyMode: false,
    hasTarget: false,
    editCount: 0,
    nearbyBuilding: null,
    playerX: 0,
    playerZ: 12.2,
    playerYaw: 0,
    phoenixState: 'orbiting',
    canWhistlePhoenix: false,
    canMountPhoenix: false,
  });
  const fpsActionRef = useRef<FpsControllerHandle | null>(null);
  const fpsVerticalRef = useRef<{ up: boolean; down: boolean }>({ up: false, down: false });
  const [progressOpen, setProgressOpen] = useState(false);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [liveWeather, setLiveWeather] = useState<ErbilWeatherSnapshot | null>(null);
  const [liveWeatherEnabled, setLiveWeatherEnabled] = useState(true);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 900px)').matches : false
  );

  // Mobile sheet gesture state: peek <-> full-screen (swipe up) & exit full-screen (swipe left->right or Backspace)
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDraggingSheet, setIsDraggingSheet] = useState(false);
  const [swipeBackX, setSwipeBackX] = useState(0);
  const [isSwipingBack, setIsSwipingBack] = useState(false);
  const dragStartRef = useRef<{ pointerId: number; startY: number; startTime: number } | null>(null);
  const sheetGestureRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    inTopZone: boolean;
    canScrollDown: boolean;
    inHorizontalScroll: boolean;
    mode: 'undecided' | 'swipe-back' | 'pull-up' | 'rubber-up' | 'ignore';
  } | null>(null);

  const focusedBuildingRef = useRef<BuildingId | null>(null);
  const dockWrapRef = useRef<HTMLDivElement | null>(null);
  const dockDragActiveRef = useRef(false);
  const [dockStretch, setDockStretch] = useState<{ sx: number; sy: number; tx: number; origin: string }>({
    sx: 1,
    sy: 1,
    tx: 0,
    origin: 'center center',
  });

  const navigateToBuilding = useCallback((id: BuildingId | null) => {
    triggerHaptic('light');
    if (id) {
      preloadBuilding(id);
    }
    focusedBuildingRef.current = id;
    setOpenedBuilding(null);
    setIsSheetExpanded(false);
    setDragOffsetY(0);
    setIsDraggingSheet(false);
    setSwipeBackX(0);
    setIsSwipingBack(false);
    setFocusedBuilding(id);
  }, []);

  const openUniversityForMoodleAlert = useCallback((alertId: string | null) => {
    preloadBuilding('university');
    focusedBuildingRef.current = 'university';
    setFocusedBuilding('university');
    setOpenedBuilding('university');
    setIsSheetExpanded(true);
    setDragOffsetY(0);
    setIsDraggingSheet(false);
    setSwipeBackX(0);
    setIsSwipingBack(false);
    if (alertId) {
      setPendingMoodleAlertId(alertId);
    }
  }, []);

  const handleCameraArrived = useCallback((id: BuildingId) => {
    if (focusedBuildingRef.current === id) {
      setOpenedBuilding(id);
    }
  }, []);

  // Consume ?building=<id>&moodleAlert=<id> on launch & listen for SW PHOENIX_OPEN_URL messages
  useEffect(() => {
    const initial = parseMoodleAlertQuery(window.location.search);
    if (initial.openUniversity) {
      queueMicrotask(() => {
        openUniversityForMoodleAlert(initial.alertId);
      });
      window.history.replaceState({}, '', window.location.pathname);
    } else if (initial.targetBuilding) {
      const target = initial.targetBuilding;
      queueMicrotask(() => {
        navigateToBuilding(target);
      });
      window.history.replaceState({}, '', window.location.pathname);
    }

    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (!data || data.type !== 'PHOENIX_OPEN_URL' || typeof data.url !== 'string') return;
      const parsed = parseMoodleAlertQuery(data.url);
      if (parsed.openUniversity) {
        openUniversityForMoodleAlert(parsed.alertId);
      } else if (parsed.targetBuilding) {
        navigateToBuilding(parsed.targetBuilding);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [openUniversityForMoodleAlert, navigateToBuilding]);

  // Track desktop breakpoint reactively for 3D camera drawer framing & drag gating
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    const onChange = (e: MediaQueryListEvent) => {
      setIsDesktop(e.matches);
      if (e.matches) {
        setDragOffsetY(0);
        setIsDraggingSheet(false);
        setSwipeBackX(0);
        setIsSwipingBack(false);
        setIsSheetExpanded(false);
        dragStartRef.current = null;
        sheetGestureRef.current = null;
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Tick every 30s so Masjid countdown & solar phase stay fresh
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Fetch live Erbil weather once on mount and silently refresh every 30 min (Open-Meteo, 30-min cached)
  useEffect(() => {
    let cancelled = false;
    const syncWeather = () => {
      void fetchErbilWeather()
        .then((snap) => {
          if (!cancelled && snap) {
            setLiveWeather(snap);
          }
        })
        .catch(() => {
          // Silent offline fallback
        });
    };
    syncWeather();
    const id = window.setInterval(syncWeather, ERBIL_WEATHER_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  // Auto-ingest Apple Health iOS Shortcut deep-link (?health_sync=1&weight=...&bf=...&steps=...)
  useEffect(() => {
    const payload = parseHealthSyncFromUrl(window.location.search);
    if (!payload) return;
    let summaryText = '';
    updateState((prev) => {
      const { next, summary } = applyHealthSyncPayload(prev, payload);
      summaryText = summary;
      return next;
    });
    window.history.replaceState({}, '', window.location.pathname);
    if (summaryText) {
      queueMicrotask(() => setSyncToast(summaryText));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-pull from configured private sync endpoint on launch if enabled
  useEffect(() => {
    const endpoint = state.healthSync.syncEndpointUrl?.trim();
    if (!endpoint) return;
    let cancelled = false;
    void pullFromSyncEndpoint(endpoint)
      .then((payloads) => {
        if (cancelled || payloads.length === 0) return;
        let lastSummary = '';
        updateState((prev) => {
          let cur = prev;
          for (const p of payloads) {
            const res = applyHealthSyncPayload(cur, p);
            cur = res.next;
            lastSummary = res.summary;
          }
          return cur;
        });
        if (lastSummary) setSyncToast(lastSummary);
      })
      .catch(() => {
        // Silent fallback when offline at the gym
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.healthSync.syncEndpointUrl]);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const pullInFlightRef = useRef(false);

  const pullWorkerHealth = useCallback(
    async (force = false) => {
      const workerUrl = stateRef.current.settings.pushWorkerUrl.trim();
      if (!workerUrl) return;
      if (pullInFlightRef.current && !force) return;
      pullInFlightRef.current = true;
      try {
        const res = await fetchWorkerHealthData(workerUrl);
        if (!res || !res.ok) return;

        const days = Object.values(res.days)
          .filter(
            (d) =>
              d.steps !== undefined ||
              d.weightKg !== undefined ||
              d.bodyFatPct !== undefined ||
              d.activeKcal !== undefined
          )
          .sort((a, b) => a.date.localeCompare(b.date));
        if (days.length === 0) return;

        const currentState = stateRef.current;
        const parsedLastSync = currentState.healthSync.lastSyncedAt
          ? Date.parse(currentState.healthSync.lastSyncedAt)
          : 0;
        const lastSyncedMs = Number.isFinite(parsedLastSync) ? parsedLastSync : 0;
        const newerDays = force ? days : days.filter((d) => lastSyncedMs <= d.updatedAt);
        if (newerDays.length === 0) return;

        let previewCur = currentState;
        let maxUpdatedAt = lastSyncedMs;
        let lastSummary = '';

        for (const d of newerDays) {
          if (d.updatedAt > maxUpdatedAt) {
            maxUpdatedAt = d.updatedAt;
          }
          const hasCoreMetrics =
            d.steps !== undefined || d.weightKg !== undefined || d.bodyFatPct !== undefined;
          if (hasCoreMetrics) {
            const applied = applyHealthSyncPayload(previewCur, {
              date: d.date,
              steps: d.steps,
              weightKg: d.weightKg,
              bodyFatPct: d.bodyFatPct,
              source: 'apple-health',
            });
            previewCur = applied.next;
            lastSummary = applied.summary;
          }
          if (d.activeKcal !== undefined && d.activeKcal > 0) {
            const kcalText = `${Math.round(d.activeKcal).toLocaleString()} active kcal`;
            lastSummary = hasCoreMetrics
              ? `${lastSummary}, ${kcalText}`
              : `Synced (${d.date}): ${kcalText}`;
          }
        }

        if (!lastSummary) return;

        const syncedAtIso = new Date(Math.max(Date.now(), maxUpdatedAt + 1)).toISOString();

        updateState((prev) => {
          const prevParsed = prev.healthSync.lastSyncedAt
            ? Date.parse(prev.healthSync.lastSyncedAt)
            : 0;
          const prevLastMs = Number.isFinite(prevParsed) ? prevParsed : 0;
          const daysToApply = force ? days : days.filter((d) => prevLastMs <= d.updatedAt);
          if (daysToApply.length === 0) return prev;

          let cur = prev;
          let appliedSummary = '';

          for (const d of daysToApply) {
            const hasCoreMetrics =
              d.steps !== undefined || d.weightKg !== undefined || d.bodyFatPct !== undefined;
            if (hasCoreMetrics) {
              const applied = applyHealthSyncPayload(cur, {
                date: d.date,
                steps: d.steps,
                weightKg: d.weightKg,
                bodyFatPct: d.bodyFatPct,
                source: 'apple-health',
              });
              cur = applied.next;
              appliedSummary = applied.summary;
            }
            if (d.activeKcal !== undefined && d.activeKcal > 0) {
              const kcalText = `${Math.round(d.activeKcal).toLocaleString()} active kcal`;
              appliedSummary = hasCoreMetrics
                ? `${appliedSummary}, ${kcalText}`
                : `Synced (${d.date}): ${kcalText}`;
            }
          }

          if (!appliedSummary) return prev;

          return {
            ...cur,
            healthSync: {
              ...cur.healthSync,
              appleHealthEnabled: true,
              lastSyncedAt: syncedAtIso,
              lastSyncSummary: appliedSummary,
            },
          };
        });

        setSyncToast(lastSummary);
      } catch {
        // Silent fallback when offline
      } finally {
        pullInFlightRef.current = false;
      }
    },
    [updateState]
  );

  const moodlePullInFlightRef = useRef(false);
  const lastMoodleSyncMsRef = useRef(0);

  const pullWorkerMoodle = useCallback(
    async (force = false) => {
      const workerUrl = stateRef.current.settings.pushWorkerUrl.trim();
      if (!workerUrl) return;
      if (moodlePullInFlightRef.current) return;
      if (!force && Date.now() - lastMoodleSyncMsRef.current < MOODLE_SYNC_THROTTLE_MS) {
        return;
      }
      moodlePullInFlightRef.current = true;
      try {
        const [calSettled, apiSettled, alertExamSettled] = await Promise.allSettled([
          syncMoodleCalendarFromWorker(workerUrl),
          syncMoodleApiFromWorker(workerUrl),
          syncMoodleAlertsToDeadlines({
            workerUrl,
            geminiApiKey: stateRef.current.settings.geminiApiKey,
            geminiModel: stateRef.current.settings.geminiModel,
            university: stateRef.current.university,
            todayKey,
          }),
        ]);

        const calRes =
          calSettled.status === 'fulfilled' && calSettled.value.ok ? calSettled.value : null;
        const apiRes =
          apiSettled.status === 'fulfilled' && apiSettled.value.ok ? apiSettled.value : null;
        const alertExamRes =
          alertExamSettled.status === 'fulfilled' ? alertExamSettled.value : null;
        const addedExams = alertExamRes?.addedDeadlines ?? [];

        if (!calRes && !apiRes && addedExams.length === 0) return;
        lastMoodleSyncMsRef.current = Date.now();

        const currentUni = stateRef.current.university;
        const calPreview =
          calRes && calRes.events.length > 0
            ? mergeMoodleDeadlines(currentUni.deadlines, calRes.events)
            : null;
        const apiPreview =
          apiRes && apiRes.courses.length > 0
            ? mergeMoodleApiData(currentUni, apiRes.courses)
            : null;

        const hasCalChanges = Boolean(calPreview && (calPreview.added > 0 || calPreview.updated > 0));
        const hasApiChanges = Boolean(
          apiPreview && (apiPreview.gradesSynced > 0 || apiPreview.filesSynced > 0)
        );
        const hasAlertExams = addedExams.length > 0;
        if (!hasCalChanges && !hasApiChanges && !hasAlertExams) return;

        updateState((prev) => {
          let nextUni = prev.university;
          let changed = false;

          if (calRes && calRes.events.length > 0) {
            const mergedCal = mergeMoodleDeadlines(nextUni.deadlines, calRes.events);
            if (mergedCal.added > 0 || mergedCal.updated > 0) {
              nextUni = {
                ...nextUni,
                deadlines: mergedCal.deadlines,
              };
              changed = true;
            }
          }

          if (apiRes && apiRes.courses.length > 0) {
            const mergedApi = mergeMoodleApiData(nextUni, apiRes.courses);
            if (mergedApi.gradesSynced > 0 || mergedApi.filesSynced > 0) {
              nextUni = mergedApi.university;
              changed = true;
            }
          }

          if (addedExams.length > 0) {
            const existingKeys = new Set(
              nextUni.deadlines.map((d) => `${d.date}|${d.title.trim().toLowerCase().slice(0, 28)}`)
            );
            const fresh = addedExams.filter(
              (d) => !existingKeys.has(`${d.date}|${d.title.trim().toLowerCase().slice(0, 28)}`)
            );
            if (fresh.length > 0) {
              nextUni = {
                ...nextUni,
                deadlines: [...nextUni.deadlines, ...fresh],
              };
              changed = true;
            }
          }

          if (!changed) return prev;
          return {
            ...prev,
            university: nextUni,
          };
        });

        const totalNewDue = (calPreview?.added ?? 0) + addedExams.length;
        if (totalNewDue > 0) {
          setSyncToast(
            addedExams.length > 0
              ? `AI added ${addedExams.length} announced ${addedExams.length === 1 ? 'exam' : 'exams'} with study steps`
              : `Synced ${totalNewDue} new Moodle ${totalNewDue === 1 ? 'event' : 'events'}`
          );
        }
      } catch {
        // Silent fallback when offline
      } finally {
        moodlePullInFlightRef.current = false;
      }
    },
    [todayKey, updateState]
  );

  // Auto-sync Apple Health (/health) and Moodle (/moodle/calendar + /moodle/sync) from Cloudflare Push Worker on launch & iPhone app resume
  useEffect(() => {
    const workerUrl = state.settings.pushWorkerUrl.trim();
    if (!workerUrl) return;

    void pullWorkerHealth(false);
    void pullWorkerMoodle(false);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void pullWorkerHealth(false);
        void pullWorkerMoodle(false);
      }
    };
    const onFocus = () => {
      void pullWorkerHealth(false);
      void pullWorkerMoodle(false);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onFocus);
    };
  }, [state.settings.pushWorkerUrl, pullWorkerHealth, pullWorkerMoodle]);

  // MCP Sync: selective non-sensitive snapshot push + auditable command queue drain with Undo
  const mcpUndoSnapshotRef = useRef<PhoenixState | null>(null);
  const [mcpCanUndo, setMcpCanUndo] = useState(false);
  const lastMcpDrainAtRef = useRef<number>(0);
  const lastMcpSnapshotSigRef = useRef<string>('');
  const latestStateRef = useRef<PhoenixState>(state);
  latestStateRef.current = state;

  const drainMcpCommands = useCallback(
    async (force = false) => {
      const vpsToken = latestStateRef.current.settings.vpsToken?.trim() || '';
      if (!vpsToken) return;
      const nowMs = Date.now();
      if (!force && nowMs - lastMcpDrainAtRef.current < 10_000) return;
      lastMcpDrainAtRef.current = nowMs;

      try {
        const pending = await fetchPendingMcpCommands(latestStateRef.current.settings.vpsUrl, vpsToken);
        if (pending.length === 0) return;

        let appliedIds: string[] = [];
        let descriptions: string[] = [];
        updateState((prev) => {
          const res = applyMcpCommands(prev, pending);
          appliedIds = res.appliedIds;
          descriptions = res.descriptions;
          if (res.descriptions.length > 0) {
            mcpUndoSnapshotRef.current = prev;
          }
          return res.nextState;
        });

        if (appliedIds.length > 0) {
          void ackMcpCommands(latestStateRef.current.settings.vpsUrl, vpsToken, appliedIds, 'applied');
        }
        if (descriptions.length > 0) {
          setMcpCanUndo(true);
          setSyncToast(
            descriptions.length === 1
              ? `MCP: ${descriptions[0]}`
              : `MCP applied ${descriptions.length} updates (${descriptions[0]})`
          );
        }
      } catch {
        // Silent background fail when offline or VPS is unreachable
      }
    },
    [updateState]
  );

  const handleUndoMcp = useCallback(() => {
    const prev = mcpUndoSnapshotRef.current;
    if (!prev) return;
    mcpUndoSnapshotRef.current = null;
    setMcpCanUndo(false);
    updateState(() => prev);
    setSyncToast('Undid last MCP update.');
  }, [updateState]);

  useEffect(() => {
    const vpsToken = state.settings.vpsToken?.trim() || '';
    if (!vpsToken) return;

    void drainMcpCommands(true);
    const onVis = () => {
      if (document.visibilityState === 'visible') void drainMcpCommands(false);
    };
    const onFocus = () => void drainMcpCommands(false);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onFocus);
    };
  }, [state.settings.vpsToken, state.settings.vpsUrl, drainMcpCommands]);

  useEffect(() => {
    const vpsToken = state.settings.vpsToken?.trim() || '';
    if (!vpsToken) return;

    const sig = JSON.stringify({
      p: state.promises.length,
      d: state.university.deadlines.length,
      rt: state.restaurantTasks.length,
      f: state.foodEntries.length,
      w: state.workouts.length,
      r: state.recipes.length,
      dc: (state.dataCenterItems || []).length,
      pr: state.prayersCompleted[todayKey]?.length || 0,
      wa: state.dailyWater[todayKey] || 0,
      d0: state.university.deadlines[0]?.id,
      d0c: state.university.deadlines[0]?.completed,
      p0: state.promises[0]?.id,
      p0s: state.promises[0]?.status,
    });
    if (sig === lastMcpSnapshotSigRef.current) return;

    const timer = window.setTimeout(() => {
      lastMcpSnapshotSigRef.current = sig;
      void pushMcpSnapshot(state.settings.vpsUrl, vpsToken, latestStateRef.current)
        .then((res) => {
          if (res.pendingCommands > 0) void drainMcpCommands(true);
        })
        .catch(() => {});
    }, 3000);

    return () => window.clearTimeout(timer);
  }, [
    state.settings.vpsToken,
    state.settings.vpsUrl,
    state.promises,
    state.university.deadlines,
    state.restaurantTasks,
    state.foodEntries,
    state.workouts,
    state.recipes,
    state.dataCenterItems,
    state.prayersCompleted,
    state.dailyWater,
    todayKey,
    drainMcpCommands,
  ]);

  // Auto-dismiss sync toast after 5s (8s when MCP Undo is available)
  useEffect(() => {
    if (!syncToast) return;
    const t = window.setTimeout(() => {
      setSyncToast(null);
      setMcpCanUndo(false);
    }, mcpCanUndo ? 8000 : 5000);
    return () => window.clearTimeout(t);
  }, [syncToast, mcpCanUndo]);

  // Clean share_target query parameters from URL once consumed
  useEffect(() => {
    if (initialShare.hasShare) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [initialShare.hasShare]);

  // Exit full-screen on Backspace (outside text inputs) or Escape; Escape again closes building
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Backspace' &&
        isSheetExpanded &&
        !shareOpen &&
        !aiOpen &&
        !settingsOpen &&
        !progressOpen &&
        !briefingOpen
      ) {
        const el = e.target as HTMLElement | null;
        const tag = el?.tagName ?? '';
        const isEditable =
          tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el?.isContentEditable);
        if (!isEditable) {
          e.preventDefault();
          setIsSheetExpanded(false);
          return;
        }
      }
      if (e.key === 'Escape') {
        if (briefingOpen) setBriefingOpen(false);
        else if (progressOpen) setProgressOpen(false);
        else if (shareOpen) setShareOpen(false);
        else if (aiOpen) setAiOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (isSheetExpanded) setIsSheetExpanded(false);
        else if (focusedBuilding || openedBuilding) navigateToBuilding(null);
        else if (fpsMode) setFpsMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    briefingOpen,
    progressOpen,
    shareOpen,
    aiOpen,
    settingsOpen,
    isSheetExpanded,
    focusedBuilding,
    openedBuilding,
    fpsMode,
    navigateToBuilding,
  ]);

  const prayerSchedule = useMemo(
    () => computePrayerSchedule(state.prayerSettings, now),
    [state.prayerSettings, now]
  );

  const todayPromises = state.promises.filter((p) => p.date === todayKey || p.status === 'pending');
  const keptPromises = todayPromises.filter((p) => p.status === 'kept').length;
  const stepsToday = state.dailySteps[todayKey] ?? 0;
  const openRestTasks = state.restaurantTasks.filter((t) => !t.done).length;
  const uniPendingDeadlines = state.university.deadlines.filter((d) => !d.completed).length;
  const vaultOpenIous = state.vault.ious.filter((i) => !i.paid).length;
  const vaultTxCount = state.vault.transactions.length;

  const cityVitality: CityVitalitySnapshot = useMemo(() => {
    const todayPrayers = state.prayersCompleted[todayKey] ?? [];
    const obligatoryKept = todayPrayers.filter((p) => p !== 'sunrise').length;
    const masjidGlow = Math.min(1, obligatoryKept / 5);

    const promiseRatio = todayPromises.length > 0 ? keptPromises / todayPromises.length : 0;
    const habitsCompletedToday = state.habits.filter((h) => h.completedDates.includes(todayKey)).length;
    const habitStreakRatio =
      state.habits.length > 0 ? Math.min(1, habitsCompletedToday / state.habits.length) : 0;
    const phoenixPower = Math.max(
      0.1,
      Math.min(1, promiseRatio * 0.55 + habitStreakRatio * 0.25 + (phoenixScore / 100) * 0.2)
    );

    const gymActive =
      state.workouts.some((w) => w.date === todayKey) ||
      state.cardioEntries.some((c) => c.date === todayKey);

    const uniModules = Object.values(state.university.moduleRecords);
    const hasAttendance = uniModules.some((m) => m.attended > 0);
    const overdueDeadlines = state.university.deadlines.filter(
      (d) => !d.completed && d.date < todayKey
    ).length;
    const uniActive =
      state.university.deadlines.some((d) => d.completed && d.date === todayKey) ||
      (overdueDeadlines === 0 && (hasAttendance || state.university.deadlines.length > 0));

    return {
      masjidGlow,
      phoenixPower,
      gymActive,
      uniActive,
    };
  }, [
    state.prayersCompleted,
    state.habits,
    state.workouts,
    state.cardioEntries,
    state.university.moduleRecords,
    state.university.deadlines,
    todayKey,
    todayPromises.length,
    keptPromises,
    phoenixScore,
  ]);

  const markers: BuildingMarkerInfo[] = useMemo(
    () => [
      {
        id: 'townhall',
        name: 'Town Hall',
        meta: todayPromises.length > 0 ? `${keptPromises}/${todayPromises.length}` : '',
        color: 'var(--accent-townhall)',
      },
      {
        id: 'masjid',
        name: 'Masjid',
        meta: prayerSchedule.nextPrayer
          ? `${prayerSchedule.nextPrayer.label.split(' ')[0]} ${prayerSchedule.countdownLabel}`
          : '',
        color: 'var(--accent-masjid)',
      },
      {
        id: 'gym',
        name: 'Gym',
        meta:
          stepsToday > 0
            ? stepsToday >= 1000
              ? `${(stepsToday / 1000).toFixed(1)}k steps`
              : `${stepsToday} steps`
            : state.workouts.length > 0
              ? `${state.workouts.length} logs`
              : '',
        color: 'var(--accent-gym)',
      },
      {
        id: 'restaurant',
        name: 'ESF BBQ',
        meta: openRestTasks > 0 ? `${openRestTasks} open` : '',
        color: 'var(--accent-restaurant)',
      },
      {
        id: 'dojo',
        name: 'Dojo',
        meta: state.dojoSessions.length > 0 ? `${state.dojoSessions.length} logs` : '',
        color: 'var(--accent-dojo)',
      },
      {
        id: 'university',
        name: 'UKH Uni',
        meta:
          uniPendingDeadlines > 0
            ? `${state.university.currentYear} · ${uniPendingDeadlines} due`
            : `${state.university.currentYear} · S${state.university.currentSemester}`,
        color: 'var(--accent-university)',
      },
      {
        id: 'cinema',
        name: 'Cinema',
        meta: 'Reels & Media',
        color: 'var(--accent-cinema)',
      },
      {
        id: 'vault',
        name: 'Vault',
        meta:
          vaultOpenIous > 0
            ? `${vaultOpenIous} ${vaultOpenIous === 1 ? 'IOU' : 'IOUs'}`
            : vaultTxCount > 0
              ? `${vaultTxCount} logs`
              : 'IQD · USD',
        color: 'var(--accent-vault)',
      },
    ],
    [
      keptPromises,
      todayPromises.length,
      prayerSchedule,
      stepsToday,
      state.workouts.length,
      openRestTasks,
      state.dojoSessions.length,
      state.university.currentYear,
      state.university.currentSemester,
      uniPendingDeadlines,
      vaultOpenIous,
      vaultTxCount,
    ]
  );

  const activeMeta = BUILDINGS.find((b) => b.id === focusedBuilding) ?? null;
  const isSheetOpen = Boolean(openedBuilding && focusedBuilding === openedBuilding);
  const isFlyingToBuilding = Boolean(focusedBuilding && !isSheetOpen);
  const isOverlayOpen = Boolean(
    focusedBuilding || shareOpen || aiOpen || settingsOpen || progressOpen || briefingOpen
  );
  const desktopDrawerWidth = isSheetOpen && isDesktop ? 476 : 0;

  const isMinecraft = state.settings.visualMode === 'minecraft';
  const activeFpsMode = isMinecraft && fpsMode;

  useEffect(() => {
    if (!isMinecraft && fpsMode) {
      queueMicrotask(() => setFpsMode(false));
    }
  }, [isMinecraft, fpsMode]);

  const enterFpsMode = useCallback(() => {
    if (!isMinecraft) return;
    navigateToBuilding(null);
    fpsVerticalRef.current = { up: false, down: false };
    setFpsMode(true);
  }, [isMinecraft, navigateToBuilding]);

  const exitFpsMode = useCallback(() => {
    fpsVerticalRef.current = { up: false, down: false };
    setFpsMode(false);
  }, []);

  const handleFpsMove = useCallback((forward: number, right: number) => {
    fpsActionRef.current?.setMove(forward, right);
  }, []);

  const handleFpsLook = useCallback((yawRate: number, pitchRate: number) => {
    fpsActionRef.current?.setLookRate(yawRate, pitchRate);
  }, []);

  const handleFpsAscendChange = useCallback((up: boolean) => {
    fpsVerticalRef.current.up = up;
    fpsActionRef.current?.setVertical(up, fpsVerticalRef.current.down);
  }, []);

  const handleFpsDescendChange = useCallback((down: boolean) => {
    fpsVerticalRef.current.down = down;
    fpsActionRef.current?.setVertical(fpsVerticalRef.current.up, down);
  }, []);

  const handleOpenBuildingFromFps = useCallback((id: BuildingId) => {
    preloadBuilding(id);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    triggerHaptic('light');
    focusedBuildingRef.current = id;
    setIsSheetExpanded(false);
    setDragOffsetY(0);
    setIsDraggingSheet(false);
    setSwipeBackX(0);
    setIsSwipingBack(false);
    setFocusedBuilding(id);
    setOpenedBuilding(id);
  }, []);

  useEffect(() => {
    if (fpsState.nearbyBuilding) {
      preloadBuilding(fpsState.nearbyBuilding);
    }
  }, [fpsState.nearbyBuilding]);

  useEffect(() => {
    if (activeFpsMode && isSheetOpen) {
      handleFpsMove(0, 0);
      handleFpsLook(0, 0);
      handleFpsAscendChange(false);
      handleFpsDescendChange(false);
    }
  }, [
    activeFpsMode,
    isSheetOpen,
    handleFpsMove,
    handleFpsLook,
    handleFpsAscendChange,
    handleFpsDescendChange,
  ]);

  const toggleVisualMode = () => {
    if (isMinecraft) {
      setFpsMode(false);
    }
    updateState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        visualMode: prev.settings.visualMode === 'minecraft' ? 'citadel' : 'minecraft',
      },
    }));
  };

  const cycleTimeMode = () => {
    const idx = TIME_CYCLE.indexOf(state.settings.timeOfDay);
    const next = TIME_CYCLE[(idx + 1) % TIME_CYCLE.length];
    updateState((prev) => ({
      ...prev,
      settings: { ...prev.settings, timeOfDay: next },
    }));
  };

  const renderTimeIcon = () => {
    const m = state.settings.timeOfDay;
    if (m === 'day') return <Sun size={17} aria-hidden="true" />;
    if (m === 'night') return <Moon size={17} aria-hidden="true" />;
    if (m === 'dusk') return <Sunset size={17} aria-hidden="true" />;
    return <SunMoon size={17} aria-hidden="true" />;
  };

  const isLiveWeatherActive = state.settings.timeOfDay === 'auto' && liveWeatherEnabled;

  const toggleLiveWeather = () => {
    triggerHaptic('light');
    if (state.settings.timeOfDay !== 'auto') {
      setLiveWeatherEnabled(true);
      updateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, timeOfDay: 'auto' },
      }));
      return;
    }
    setLiveWeatherEnabled((prev) => !prev);
  };

  const renderWeatherIcon = (snap: ErbilWeatherSnapshot) => {
    if (snap.condition === 'storm') return <CloudLightning size={14} aria-hidden="true" />;
    if (snap.condition === 'rain') return <CloudRain size={14} aria-hidden="true" />;
    if (snap.condition === 'cloudy') return <Cloud size={14} aria-hidden="true" />;
    return snap.isDay ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />;
  };

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDesktop || !isSheetOpen || isSheetExpanded) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startTime: performance.now(),
    };
    setIsDraggingSheet(true);
    setDragOffsetY(0);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    setDragOffsetY(Math.max(-180, dy));
  };

  const finishSheetDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    const elapsed = Math.max(1, performance.now() - drag.startTime);
    const velocity = dy / elapsed;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStartRef.current = null;
    setIsDraggingSheet(false);
    setDragOffsetY(0);

    if (dy < -32 || (dy < -16 && velocity < -0.35)) {
      triggerHaptic('light');
      setIsSheetExpanded(true);
    } else if (dy > 80 || (dy > 36 && velocity > 0.55)) {
      navigateToBuilding(null);
    }
  };

  // Sheet-wide touch gesture:
  // 1) In peek mode: swiping UP (from top zone, or anywhere when no content remains below) expands to full-screen.
  // 2) In full-screen mode: swiping LEFT -> RIGHT exits full-screen back to peek;
  //    swiping UP when at the bottom (nothing further below) applies iOS rubber-band resistance & springs back on release.
  const canScrollFurtherDown = (target: HTMLElement | null, sheetRoot: HTMLElement): boolean => {
    let el: HTMLElement | null = target;
    while (el && el !== sheetRoot) {
      const style = window.getComputedStyle(el);
      const oy = style.overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 2) {
        if (el.scrollTop + el.clientHeight < el.scrollHeight - 2) {
          return true;
        }
      }
      el = el.parentElement;
    }
    return false;
  };

  const hasHorizontalScrollableAncestor = (
    target: HTMLElement | null,
    sheetRoot: HTMLElement
  ): boolean => {
    let el: HTMLElement | null = target;
    while (el && el !== sheetRoot) {
      const style = window.getComputedStyle(el);
      const ox = style.overflowX;
      if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 2) {
        return true;
      }
      el = el.parentElement;
    }
    return false;
  };

  const handleSheetTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (isDesktop || !isSheetOpen || e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input[type="range"], .masjid-inline-sibha-track')) return;
    const t = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const inTopZone = t.clientY - rect.top <= 125;
    const canScrollDown = canScrollFurtherDown(target, e.currentTarget);
    const inHorizontalScroll = hasHorizontalScrollableAncestor(target, e.currentTarget);
    sheetGestureRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: performance.now(),
      inTopZone,
      canScrollDown,
      inHorizontalScroll,
      mode: 'undecided',
    };
  };

  const handleSheetTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    const g = sheetGestureRef.current;
    if (!g || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - g.startX;
    const dy = t.clientY - g.startY;

    if (g.mode === 'undecided') {
      if (Math.hypot(dx, dy) < 10) return;
      if (isSheetExpanded) {
        if (!g.inHorizontalScroll && g.startX <= 40 && dx > 14 && dx > Math.abs(dy) * 1.45) {
          g.mode = 'swipe-back';
          setIsSwipingBack(true);
        } else if (!g.canScrollDown && dy < -10 && Math.abs(dy) > Math.abs(dx) * 1.25) {
          g.mode = 'rubber-up';
          setIsDraggingSheet(true);
        } else {
          g.mode = 'ignore';
          return;
        }
      } else if ((g.inTopZone || !g.canScrollDown) && dy < -10 && Math.abs(dy) > Math.abs(dx) * 1.25) {
        g.mode = 'pull-up';
        setIsDraggingSheet(true);
      } else {
        g.mode = 'ignore';
        return;
      }
    }

    if (g.mode === 'swipe-back') {
      setSwipeBackX(Math.max(0, Math.min(220, dx)));
    } else if (g.mode === 'pull-up') {
      setDragOffsetY(Math.max(-180, Math.min(0, dy)));
    } else if (g.mode === 'rubber-up') {
      const pull = Math.max(0, -dy);
      const damped = -Math.min(54, Math.round(Math.pow(pull, 0.72) * 1.6));
      setDragOffsetY(damped);
    }
  };

  const handleSheetTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const g = sheetGestureRef.current;
    if (!g) return;
    const t = e.changedTouches[0];
    const dx = t ? t.clientX - g.startX : 0;
    const dy = t ? t.clientY - g.startY : 0;
    const elapsed = Math.max(1, performance.now() - g.startTime);

    sheetGestureRef.current = null;
    setIsSwipingBack(false);
    setSwipeBackX(0);
    setIsDraggingSheet(false);
    setDragOffsetY(0);

    if (g.mode === 'swipe-back') {
      const vx = dx / elapsed;
      if (dx > 64 || (dx > 34 && vx > 0.38)) {
        triggerHaptic('light');
        setIsSheetExpanded(false);
      }
    } else if (g.mode === 'pull-up') {
      const vy = dy / elapsed;
      if (dy < -34 || (dy < -18 && vy < -0.35)) {
        triggerHaptic('light');
        setIsSheetExpanded(true);
      }
    }
  };

  const sheetDragStyle: React.CSSProperties | undefined = (() => {
    if (isDesktop) return undefined;
    if (isSwipingBack && swipeBackX > 0) {
      return { transform: `translateX(${Math.round(swipeBackX * 0.45)}px)` };
    }
    if (isDraggingSheet && dragOffsetY > 0) {
      return { transform: `translateY(${dragOffsetY}px)` };
    }
    if (isDraggingSheet && dragOffsetY < 0 && !isSheetExpanded) {
      return {
        height: `min(100dvh, calc(85dvh + ${Math.abs(dragOffsetY)}px))`,
        maxHeight: '100dvh',
      };
    }
    if (isDraggingSheet && dragOffsetY < 0 && isSheetExpanded) {
      return {
        transform: `translateY(${dragOffsetY}px)`,
      };
    }
    return undefined;
  })();

  const anyModalOpen = shareOpen || aiOpen || settingsOpen || progressOpen || briefingOpen;

  return (
    <main className="phoenix-shell">
      <div
        className="phoenix-shell-bg"
        data-glisse-backdrop=""
        style={{ display: 'contents' }}
        inert={anyModalOpen || undefined}
      >
        <CityCanvasStage
          selectedBuilding={focusedBuilding}
          onSelectBuilding={(id) => navigateToBuilding(id)}
          onCameraArrived={handleCameraArrived}
          phoenixScore={phoenixScore}
          buildingVitality={buildingVitality}
          cityVitality={cityVitality}
          timeOfDay={state.settings.timeOfDay}
          solarPhase={prayerSchedule.solarPhase}
          visualMode={state.settings.visualMode}
          mcPackRevision={mcPackRevision}
          showLabels={state.settings.show3DLabels}
          autoOrbit={state.settings.autoOrbit}
          resetSignal={0}
          markers={markers}
          isOverlayOpen={isOverlayOpen}
          desktopDrawerWidth={desktopDrawerWidth}
          fpsMode={activeFpsMode}
          selectedBlock={selectedBlock}
          fpsActionRef={fpsActionRef}
          onFpsStateChange={setFpsState}
          onSelectHotbarBlock={setSelectedBlock}
          liveWeather={isLiveWeatherActive ? liveWeather : null}
        />

      {/* Slim Single-Row Top HUD (<= 56px tall) */}
      {!activeFpsMode && (
        <header className="top-hud">
          <GlassButton
            variant="glass"
            size="lg"
            tint="#f4f1ea"
            onPointerDown={() => void loadProgressModal()}
            onMouseEnter={() => void loadProgressModal()}
            onClick={() => {
              triggerHaptic('light');
              setProgressOpen(true);
            }}
            aria-label={`Open City Progress, Phoenix score ${phoenixScore} percent`}
            style={{
              pointerEvents: 'auto',
              height: 44,
              minHeight: 44,
              padding: '0 10px 0 6px',
              gap: 8,
            }}
          >
            <span className="hud-brand-crest">
              <PhoenixCrestSvg />
            </span>
            <h1 className="hud-brand-title">Phoenix</h1>
            <span className="hud-flame-pill">{phoenixScore}%</span>
          </GlassButton>

          <div
            style={{
              pointerEvents: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              flexShrink: 0,
            }}
          >
            {liveWeather && (
              <GlassButton
                id="btn-erbil-weather"
                variant="glass"
                size="lg"
                tint={
                  !isLiveWeatherActive
                    ? '#a1a1aa'
                    : liveWeather.condition === 'clear'
                      ? '#fbbf24'
                      : liveWeather.condition === 'storm'
                        ? '#a5b4fc'
                        : '#7dd3fc'
                }
                onClick={() => {
                  triggerHaptic('light');
                  toggleLiveWeather();
                }}
                aria-pressed={isLiveWeatherActive}
                aria-label={`Erbil weather ${Math.round(liveWeather.tempC)} degrees, ${liveWeather.label}. Live sky sync ${isLiveWeatherActive ? 'on' : 'off'}. Tap to toggle.`}
                title={`Erbil · ${Math.round(liveWeather.tempC)}°C ${liveWeather.label} (${isLiveWeatherActive ? 'Live sky on' : 'Live sky paused'} — tap to toggle)`}
                style={{
                  pointerEvents: 'auto',
                  height: 44,
                  minHeight: 44,
                  padding: '0 11px',
                  gap: 5,
                  opacity: isLiveWeatherActive ? 1 : 0.72,
                  fontFamily: 'var(--font-mono)',
                  fontVariantNumeric: 'tabular-nums',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    color:
                      !isLiveWeatherActive
                        ? '#a1a1aa'
                        : liveWeather.condition === 'clear'
                          ? '#fbbf24'
                          : liveWeather.condition === 'storm'
                            ? '#a5b4fc'
                            : '#7dd3fc',
                  }}
                >
                  {renderWeatherIcon(liveWeather)}
                </span>
                <span>{Math.round(liveWeather.tempC)}°</span>
              </GlassButton>
            )}

            <GlassButton
              id="btn-phoenix-ai"
              variant="glass"
              size="lg"
              tint="#f4f1ea"
              icon={<Bot size={18} aria-hidden="true" />}
              onClick={() => {
                triggerHaptic('light');
                setAiOpen(true);
              }}
              aria-label="Phoenix AI"
              title="Phoenix AI"
              style={{
                pointerEvents: 'auto',
                width: 44,
                height: 44,
                minWidth: 44,
                minHeight: 44,
              }}
            />

            <GlassButton
              id="btn-daily-briefing"
              variant="glass"
              size="lg"
              tint="#fbbf24"
              icon={<Sparkles size={18} aria-hidden="true" />}
              onPointerDown={() => void loadBriefingModal()}
              onMouseEnter={() => void loadBriefingModal()}
              onFocus={() => void loadBriefingModal()}
              onClick={() => {
                triggerHaptic('light');
                setBriefingOpen(true);
              }}
              aria-label="Daily Briefing"
              title="Daily Briefing"
              style={{
                pointerEvents: 'auto',
                width: 44,
                height: 44,
                minWidth: 44,
                minHeight: 44,
              }}
            />
          </div>
        </header>
      )}

      {/* Subtle Toast for Apple Health Sync, MCP Updates, or Fly-In Arrival */}
      {syncToast && (
        <div className="phoenix-toast" role="status" aria-live="polite">
          <span>{syncToast}</span>
          {mcpCanUndo && (
            <button
              type="button"
              onClick={handleUndoMcp}
              style={{
                marginLeft: 8,
                padding: '2px 8px',
                borderRadius: 6,
                border: '1px solid rgba(251, 191, 36, 0.5)',
                background: 'rgba(251, 191, 36, 0.15)',
                color: '#fbbf24',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Undo
            </button>
          )}
          <button
            type="button"
            className="phoenix-toast-close"
            aria-label="Dismiss notification"
            onClick={() => {
              setSyncToast(null);
              setMcpCanUndo(false);
            }}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {isFlyingToBuilding && activeMeta && (
        <div className="flight-pill" data-building={activeMeta.id} role="status" aria-live="polite">
          <activeMeta.icon size={15} aria-hidden="true" />
          <span>Approaching {activeMeta.fullName}…</span>
        </div>
      )}

      {/* Floating Corner Stage Controls (Walk + World Mode + Sky Lighting) */}
      {!activeFpsMode && (
        <div
          className={`stage-controls phoenix-stage-stack ${isOverlayOpen && !isDesktop ? 'hidden' : ''}`}
          role="group"
          aria-label="3D stage controls"
        >
          {isMinecraft && (
            <GlassButton
              id="btn-walk-minecraft"
              variant="glass"
              size="lg"
              tint="#f4f1ea"
              onPointerDown={() => void loadMinecraftFpsHud()}
              onMouseEnter={() => void loadMinecraftFpsHud()}
              onClick={() => {
                triggerHaptic('light');
                enterFpsMode();
              }}
              title="Enter First-Person Walk & Build mode"
              aria-label="Enter First-Person Walk and Build mode"
              style={{
                width: 48,
                height: 48,
                minWidth: 48,
                minHeight: 48,
                padding: 0,
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <Footprints size={16} aria-hidden="true" />
              <span className="stage-mode-tag">Walk</span>
            </GlassButton>
          )}
          <GlassButton
            id="btn-toggle-minecraft"
            variant="glass"
            size="lg"
            tint={isMinecraft ? '#22c55e' : '#f4f1ea'}
            onClick={() => {
              triggerHaptic('light');
              toggleVisualMode();
            }}
            aria-pressed={isMinecraft}
            title={
              isMinecraft
                ? '3D World: Minecraft Voxel (tap for Citadel)'
                : '3D World: Erbil Citadel (tap for Minecraft)'
            }
            aria-label={
              isMinecraft
                ? 'Switch 3D world to Erbil Citadel'
                : 'Switch 3D world to Minecraft Voxel'
            }
            style={{
              width: 48,
              height: 48,
              minWidth: 48,
              minHeight: 48,
              padding: 0,
              flexDirection: 'column',
              gap: 2,
              color: isMinecraft ? '#4ade80' : undefined,
            }}
          >
            <Box size={16} aria-hidden="true" />
            <span
              className="stage-mode-tag"
              style={isMinecraft ? { color: '#4ade80' } : undefined}
            >
              Block
            </span>
          </GlassButton>
          <GlassButton
            id="btn-cycle-sky"
            variant="glass"
            size="lg"
            tint="#f4f1ea"
            onClick={() => {
              triggerHaptic('light');
              cycleTimeMode();
            }}
            title={`Atmosphere: ${TIME_LABELS[state.settings.timeOfDay]} (tap to cycle)`}
            aria-label={`Switch 3D city lighting mode, currently ${TIME_LABELS[state.settings.timeOfDay]}`}
            style={{
              width: 48,
              height: 48,
              minWidth: 48,
              minHeight: 48,
              padding: 0,
              flexDirection: 'column',
              gap: 2,
            }}
          >
            {renderTimeIcon()}
            <span className="stage-mode-tag">{TIME_LABELS[state.settings.timeOfDay]}</span>
          </GlassButton>
        </div>
      )}

      {/* Native iOS 26 Liquid Glass TabBar Bottom City Dock with Rubber-Band Edge Stretch */}
      {!activeFpsMode && (
        <nav className={`bottom-dock-wrap ${isSheetOpen ? 'sheet-open' : ''}`} aria-label="City buildings">
          <div
            ref={dockWrapRef}
            onPointerDownCapture={() => {
              dockDragActiveRef.current = true;
              const onMove = (ev: PointerEvent) => {
                if (!dockDragActiveRef.current || !dockWrapRef.current) return;
                const rect = dockWrapRef.current.getBoundingClientRect();
                const edgeZone = 22;
                const leftOvershoot = rect.left + edgeZone - ev.clientX;
                const rightOvershoot = ev.clientX - (rect.right - edgeZone);

                if (leftOvershoot > 0) {
                  const pull = Math.min(0.085, (1 - Math.exp(-leftOvershoot / 90)) * 0.085);
                  const tx = -Math.min(7, leftOvershoot * 0.08);
                  setDockStretch({
                    sx: 1 + pull,
                    sy: 1 - pull * 0.36,
                    tx,
                    origin: 'right center',
                  });
                } else if (rightOvershoot > 0) {
                  const pull = Math.min(0.085, (1 - Math.exp(-rightOvershoot / 90)) * 0.085);
                  const tx = Math.min(7, rightOvershoot * 0.08);
                  setDockStretch({
                    sx: 1 + pull,
                    sy: 1 - pull * 0.36,
                    tx,
                    origin: 'left center',
                  });
                } else {
                  setDockStretch((prev) =>
                    prev.sx === 1 && prev.tx === 0
                      ? prev
                      : { sx: 1, sy: 1, tx: 0, origin: 'center center' }
                  );
                }
              };
              const onEnd = () => {
                dockDragActiveRef.current = false;
                setDockStretch({ sx: 1, sy: 1, tx: 0, origin: 'center center' });
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onEnd);
                window.removeEventListener('pointercancel', onEnd);
              };
              window.addEventListener('pointermove', onMove, { passive: true });
              window.addEventListener('pointerup', onEnd, { passive: true });
              window.addEventListener('pointercancel', onEnd, { passive: true });
            }}
            style={{
              display: 'inline-flex',
              transformOrigin: dockStretch.origin,
              transform: `translate3d(${dockStretch.tx}px, 0, 0) scale(${dockStretch.sx}, ${dockStretch.sy})`,
              transition:
                dockStretch.sx === 1 && dockStretch.tx === 0
                  ? 'transform 380ms cubic-bezier(0.22, 1.45, 0.36, 1)'
                  : 'transform 60ms linear',
              willChange: 'transform',
            }}
          >
            <GlassTabBar
              className="phoenix-dock-tabbar"
              value={focusedBuilding}
              onValueChange={(val) => {
                const target = val as BuildingId;
                preloadBuilding(target);
                navigateToBuilding(target);
              }}
              items={BUILDINGS.map((b) => {
                const Icon = b.icon;
                return {
                  value: b.id,
                  label: b.shortName,
                  icon: <Icon size={20} aria-hidden="true" />,
                };
              })}
            />
          </div>
        </nav>
      )}

      {/* First-Person Minecraft Pocket Edition HUD */}
      {activeFpsMode && !isSheetOpen && (
        <Suspense fallback={null}>
          <MinecraftFpsHud
            selectedBlock={selectedBlock}
            onSelectBlock={setSelectedBlock}
            flyMode={fpsState.flyMode}
            onToggleFly={() => fpsActionRef.current?.toggleFly()}
            onMoveInput={handleFpsMove}
            onLookInput={handleFpsLook}
            onJumpPress={() => fpsActionRef.current?.jump()}
            onDescendChange={handleFpsDescendChange}
            onAscendChange={handleFpsAscendChange}
            onBreak={() => fpsActionRef.current?.breakTargeted()}
            onPlace={() => fpsActionRef.current?.placeTargeted(selectedBlock)}
            onExit={exitFpsMode}
            onResetEdits={() => fpsActionRef.current?.resetEdits()}
            editCount={fpsState.editCount}
            hasTarget={fpsState.hasTarget}
            nearbyBuilding={fpsState.nearbyBuilding}
            onOpenBuilding={handleOpenBuildingFromFps}
            playerX={fpsState.playerX}
            playerZ={fpsState.playerZ}
            playerYaw={fpsState.playerYaw}
            phoenixLevel={Math.max(1, Math.round(phoenixScore))}
            vitalityRatio={Math.min(1, Math.max(cityVitality.phoenixPower, phoenixScore / 100))}
            phoenixState={fpsState.phoenixState}
            canWhistlePhoenix={fpsState.canWhistlePhoenix}
            canMountPhoenix={fpsState.canMountPhoenix}
            onWhistlePhoenix={() => fpsActionRef.current?.whistlePhoenix()}
            onMountPhoenix={() => fpsActionRef.current?.mountPhoenix()}
            onDismountPhoenix={() => fpsActionRef.current?.dismountPhoenix()}
          />
        </Suspense>
      )}

      {/* Mobile Sheet Backdrop */}
      <div
        className={`panel-backdrop ${isSheetOpen ? 'open' : ''}`}
        onClick={() => navigateToBuilding(null)}
        aria-hidden={!isSheetOpen}
      />

      {/* Building Sheet — preloads silently during 3D fly-in, reveals smoothly on arrival */}
      <aside
        data-building={activeMeta?.id}
        className={`building-sheet ${activeMeta ? 'caliber-sheet' : ''} ${activeMeta?.id === 'masjid' ? 'masjid-sheet' : ''} ${activeMeta?.id === 'townhall' ? 'townhall-sheet' : ''} ${isSheetOpen ? 'open' : ''} ${isSheetExpanded ? 'expanded' : ''} ${isDraggingSheet || isSwipingBack ? 'dragging' : ''}`}
        style={sheetDragStyle}
        onTouchStart={handleSheetTouchStart}
        onTouchMove={handleSheetTouchMove}
        onTouchEnd={handleSheetTouchEnd}
        onTouchCancel={handleSheetTouchEnd}
        aria-label={activeMeta ? activeMeta.fullName : 'Building panel'}
        aria-hidden={!isSheetOpen}
        inert={!isSheetOpen || undefined}
      >
        {isSwipingBack && swipeBackX > 18 && (
          <div
            className="sheet-swipe-back-pill"
            style={{ opacity: Math.min(1, swipeBackX / 72) }}
            aria-hidden="true"
          >
            ‹
          </div>
        )}
        {activeMeta && (
          <>
            <div
              className="cal-drag-zone"
              onPointerDown={handleSheetPointerDown}
              onPointerMove={handleSheetPointerMove}
              onPointerUp={finishSheetDrag}
              onPointerCancel={finishSheetDrag}
            >
              <div className="cal-drag-pill" aria-hidden="true" />
            </div>
            <Suspense fallback={<BuildingSheetFallback />}>
              {activeMeta.id === 'gym' ? (
                <GymPanel
                  onClose={() => navigateToBuilding(null)}
                  onOpenPhoenixAI={(prompt) => {
                    setAiPrefill(prompt);
                    setAiOpen(true);
                  }}
                />
              ) : activeMeta.id === 'masjid' ? (
                <MasjidPanel now={now} onClose={() => navigateToBuilding(null)} />
              ) : activeMeta.id === 'townhall' ? (
                <TownHallPanel
                  onClose={() => navigateToBuilding(null)}
                  onSelectBuilding={navigateToBuilding}
                  onOpenSettings={() => {
                    navigateToBuilding(null);
                    setSettingsOpen(true);
                  }}
                />
              ) : activeMeta.id === 'dojo' ? (
                <DojoPanel onClose={() => navigateToBuilding(null)} />
              ) : activeMeta.id === 'restaurant' ? (
                <RestaurantPanel onClose={() => navigateToBuilding(null)} />
              ) : activeMeta.id === 'university' ? (
                <UniversityPanel
                  university={state.university}
                  pushWorkerUrl={state.settings.pushWorkerUrl}
                  geminiApiKey={state.settings.geminiApiKey}
                  geminiModel={state.settings.geminiModel}
                  pendingMoodleAlertId={pendingMoodleAlertId}
                  onConsumeMoodleAlert={() => setPendingMoodleAlertId(null)}
                  onOpenPhoenixAI={(prompt?: string) => {
                    if (prompt) setAiPrefill(prompt);
                    setAiOpen(true);
                  }}
                  onClose={() => navigateToBuilding(null)}
                  onUpdateUniversity={(updater: UniversityState | ((prev: UniversityState) => UniversityState)) =>
                    updateState((prev) => ({
                      ...prev,
                      university:
                        typeof updater === 'function' ? updater(prev.university) : updater,
                    }))
                  }
                />
              ) : activeMeta.id === 'cinema' ? (
                <CinemaPanel
                  onClose={() => navigateToBuilding(null)}
                  onOpenSettings={() => {
                    navigateToBuilding(null);
                    setSettingsOpen(true);
                  }}
                  onOpenPhoenixAI={(prompt?: string) => {
                    if (prompt) setAiPrefill(prompt);
                    setAiOpen(true);
                  }}
                />
              ) : activeMeta.id === 'vault' ? (
                <VaultPanel
                  vault={state.vault}
                  onClose={() => navigateToBuilding(null)}
                  onOpenPhoenixAI={(prompt?: string) => {
                    if (prompt) setAiPrefill(prompt);
                    setAiOpen(true);
                  }}
                  onUpdateVault={(updater: VaultState | ((prev: VaultState) => VaultState)) =>
                    updateState((prev) => ({
                      ...prev,
                      vault:
                        typeof updater === 'function' ? updater(prev.vault) : updater,
                    }))
                  }
                />
              ) : null}
            </Suspense>
          </>
        )}
      </aside>
      </div>

      {/* Global Modals */}
      {shareOpen && (
        <Suspense fallback={<ModalOverlayFallback />}>
          <ShareRouterModal
            initialUrl={initialShare.url}
            initialNote={initialShare.note}
            onClose={() => setShareOpen(false)}
            onRouted={(dest) => navigateToBuilding(dest)}
          />
        </Suspense>
      )}

      {aiMounted && (
        <Suspense fallback={<ModalOverlayFallback />}>
          <PhoenixAIModal
            open={aiOpen}
            prefillPrompt={aiPrefill}
            onConsumePrefill={() => setAiPrefill('')}
            onClose={() => setAiOpen(false)}
            onOpenSettings={() => {
              setAiOpen(false);
              setSettingsOpen(true);
            }}
            onNavigateBuilding={(id) => {
              setAiOpen(false);
              navigateToBuilding(id);
            }}
          />
        </Suspense>
      )}

      {settingsOpen && (
        <Suspense fallback={<ModalOverlayFallback />}>
          <SettingsModal
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            onMcPackChanged={() => setMcPackRevision((r) => r + 1)}
          />
        </Suspense>
      )}

      {progressOpen && (
        <Suspense fallback={<ModalOverlayFallback />}>
          <ProgressModal
            open={progressOpen}
            onClose={() => setProgressOpen(false)}
            onSelectBuilding={(id) => {
              setProgressOpen(false);
              navigateToBuilding(id);
            }}
            onOpenSettings={() => {
              setProgressOpen(false);
              setSettingsOpen(true);
            }}
          />
        </Suspense>
      )}

      {briefingOpen && (
        <Suspense fallback={<ModalOverlayFallback />}>
          <BriefingModal
            open={briefingOpen}
            onClose={() => setBriefingOpen(false)}
            onNavigateBuilding={(id) => {
              setBriefingOpen(false);
              navigateToBuilding(id);
            }}
            onOpenPhoenixAI={(prompt?: string) => {
              setBriefingOpen(false);
              if (prompt) setAiPrefill(prompt);
              setAiOpen(true);
            }}
          />
        </Suspense>
      )}
    </main>
  );
};

export function App() {
  return (
    <PhoenixProvider>
      <PhoenixAppShell />
    </PhoenixProvider>
  );
}

export default App;
