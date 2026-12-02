import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Compass,
  Dumbbell,
  Flame,
  Landmark,
  Link2,
  Minus,
  Moon,
  Plus,
  Server,
  Settings,
  Sparkles,
  Sun,
  SunMoon,
  Sunset,
  Swords,
  X,
} from 'lucide-react';
import { CityCanvas, type BuildingMarkerInfo, type CameraCommand } from './components/CityCanvas';
import { DataCenterPanel } from './components/buildings/DataCenterPanel';
import { DojoPanel } from './components/buildings/DojoPanel';
import { GymPanel } from './components/buildings/GymPanel';
import { MasjidPanel } from './components/buildings/MasjidPanel';
import { RestaurantPanel } from './components/buildings/RestaurantPanel';
import { TownHallPanel } from './components/buildings/TownHallPanel';
import { PhoenixAIModal } from './components/PhoenixAIModal';
import { ProgressModal } from './components/ProgressModal';
import { SettingsModal } from './components/SettingsModal';
import { ShareRouterModal } from './components/ShareRouterModal';
import { applyHealthSyncPayload, parseHealthSyncFromUrl, pullFromSyncEndpoint } from './services/healthSync';
import { computePrayerSchedule } from './services/prayers';
import { PhoenixProvider } from './store/usePhoenixStore';
import { usePhoenix } from './store/phoenixContext';
import type { BuildingId, TimeOfDayMode } from './types/phoenix';
import { extractFirstUrl, sanitizeHttpUrl } from './utils/safety';

type ExtendedCityCanvasProps = React.ComponentProps<typeof CityCanvas> & {
  isOverlayOpen?: boolean;
  desktopDrawerWidth?: number;
};

const CityCanvasStage = CityCanvas as React.ComponentType<ExtendedCityCanvasProps>;
const DojoCaliberPanel = DojoPanel as React.ComponentType<{ onClose?: () => void }>;
const RestaurantCaliberPanel = RestaurantPanel as React.ComponentType<{ onClose?: () => void }>;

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

interface BuildingMeta {
  id: BuildingId;
  shortName: string;
  fullName: string;
  subtitle: string;
  icon: React.FC<{ size?: number }>;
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
    fullName: 'Iron Loft Gym',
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
    id: 'datacenter',
    shortName: 'Data',
    fullName: 'The Data Center',
    subtitle: 'Saved AI reels, skills, connectors & projects',
    icon: Server,
  },
  {
    id: 'dojo',
    shortName: 'Dojo',
    fullName: 'The Dojo',
    subtitle: 'Boxing rounds, martial arts drills & kick-up',
    icon: Swords,
  },
];

const TIME_CYCLE: TimeOfDayMode[] = ['auto', 'day', 'dusk', 'night'];

const TIME_LABELS: Record<TimeOfDayMode, string> = {
  auto: 'Auto',
  day: 'Day',
  dusk: 'Dusk',
  night: 'Night',
};

const PhoenixCrestSvg: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M12 2.5C13.6 5.2 14.5 7.4 13.7 9.9C15.8 8.7 17.5 6.8 18.6 4.4C19.3 8.2 18.2 12.1 15.6 14.6C14.8 15.4 13.8 16 12.8 16.4L12 21.5L11.2 16.4C10.2 16 9.2 15.4 8.4 14.6C5.8 12.1 4.7 8.2 5.4 4.4C6.5 6.8 8.2 8.7 10.3 9.9C9.5 7.4 10.4 5.2 12 2.5Z"
      fill="var(--accent-phoenix)"
    />
    <path
      d="M12 7.2L13.5 11.4L12 14.2L10.5 11.4L12 7.2Z"
      fill="var(--semantic-warn)"
    />
  </svg>
);

const PhoenixAppShell: React.FC = () => {
  const { state, todayKey, updateState, phoenixScore, buildingVitality } = usePhoenix();
  // focusedBuilding starts the unobstructed 3D fly-in and preloads the panel;
  // openedBuilding becomes non-null the instant the camera arrives in front of the building.
  const [focusedBuilding, setFocusedBuilding] = useState<BuildingId | null>(null);
  const [openedBuilding, setOpenedBuilding] = useState<BuildingId | null>(null);
  const [initialShare] = useState(readInitialShareParams);
  const [shareOpen, setShareOpen] = useState(initialShare.hasShare);
  const [shareInitUrl, setShareInitUrl] = useState(initialShare.url);
  const [shareInitNote, setShareInitNote] = useState(initialShare.note);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrefill, setAiPrefill] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [cameraCommand, setCameraCommand] = useState<CameraCommand | null>(null);
  const [isTopDown, setIsTopDown] = useState(false);
  const compassNeedleRef = useRef<SVGSVGElement | null>(null);
  const sendCameraCommand = useCallback((type: CameraCommand['type']) => {
    setCameraCommand((prev) => ({ id: (prev?.id ?? 0) + 1, type }));
  }, []);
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
    mode: 'undecided' | 'swipe-back' | 'pull-up' | 'ignore';
  } | null>(null);

  const focusedBuildingRef = useRef<BuildingId | null>(null);

  const navigateToBuilding = useCallback((id: BuildingId | null) => {
    focusedBuildingRef.current = id;
    setOpenedBuilding(null);
    setIsSheetExpanded(false);
    setDragOffsetY(0);
    setIsDraggingSheet(false);
    setSwipeBackX(0);
    setIsSwipingBack(false);
    setFocusedBuilding(id);
  }, []);

  const handleCameraArrived = useCallback((id: BuildingId) => {
    if (focusedBuildingRef.current === id) {
      setOpenedBuilding(id);
    }
  }, []);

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

  // Auto-dismiss sync toast after 5s
  useEffect(() => {
    if (!syncToast) return;
    const t = window.setTimeout(() => setSyncToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [syncToast]);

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
        !progressOpen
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
        if (progressOpen) setProgressOpen(false);
        else if (shareOpen) setShareOpen(false);
        else if (aiOpen) setAiOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (isSheetExpanded) setIsSheetExpanded(false);
        else if (focusedBuilding || openedBuilding) navigateToBuilding(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    progressOpen,
    shareOpen,
    aiOpen,
    settingsOpen,
    isSheetExpanded,
    focusedBuilding,
    openedBuilding,
    navigateToBuilding,
  ]);

  const prayerSchedule = useMemo(
    () => computePrayerSchedule(state.prayerSettings, now),
    [state.prayerSettings, now]
  );

  const inboxCount = state.dataCenterItems.filter((i) => i.status === 'inbox').length;
  const todayPromises = state.promises.filter((p) => p.date === todayKey || p.status === 'pending');
  const keptPromises = todayPromises.filter((p) => p.status === 'kept').length;
  const stepsToday = state.dailySteps[todayKey] ?? 0;
  const openRestTasks = state.restaurantTasks.filter((t) => !t.done).length;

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
        id: 'datacenter',
        name: 'Data Center',
        meta: inboxCount > 0 ? `${inboxCount} inbox` : state.aiProjects.length > 0 ? `${state.aiProjects.length} proj` : '',
        color: 'var(--accent-datacenter)',
      },
      {
        id: 'dojo',
        name: 'Dojo',
        meta: state.dojoSessions.length > 0 ? `${state.dojoSessions.length} logs` : '',
        color: 'var(--accent-dojo)',
      },
    ],
    [
      keptPromises,
      todayPromises.length,
      prayerSchedule,
      stepsToday,
      state.workouts.length,
      openRestTasks,
      inboxCount,
      state.aiProjects.length,
      state.dojoSessions.length,
    ]
  );

  const activeMeta = BUILDINGS.find((b) => b.id === focusedBuilding) ?? null;
  const isSheetOpen = Boolean(openedBuilding && focusedBuilding === openedBuilding);
  const isFlyingToBuilding = Boolean(focusedBuilding && !isSheetOpen);
  const isOverlayOpen = Boolean(focusedBuilding || shareOpen || aiOpen || settingsOpen || progressOpen);
  const desktopDrawerWidth = isSheetOpen && isDesktop ? 476 : 0;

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
      setIsSheetExpanded(true);
    } else if (dy > 80 || (dy > 36 && velocity > 0.55)) {
      navigateToBuilding(null);
    }
  };

  // Sheet-wide touch gesture:
  // 1) In peek mode: pulling UP from the top header zone expands to full-screen.
  // 2) In full-screen mode: swiping LEFT -> RIGHT exits full-screen back to peek.
  const handleSheetTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (isDesktop || !isSheetOpen || e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input[type="range"]')) return;
    const t = e.touches[0];
    const rect = e.currentTarget.getBoundingClientRect();
    const inTopZone = t.clientY - rect.top <= 125;
    sheetGestureRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: performance.now(),
      inTopZone,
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
      if (Math.hypot(dx, dy) < 12) return;
      if (isSheetExpanded) {
        if (dx > 12 && dx > Math.abs(dy) * 1.35) {
          g.mode = 'swipe-back';
          setIsSwipingBack(true);
        } else {
          g.mode = 'ignore';
          return;
        }
      } else if (g.inTopZone && dy < -12 && Math.abs(dy) > Math.abs(dx) * 1.35) {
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
        setIsSheetExpanded(false);
      }
    } else if (g.mode === 'pull-up') {
      const vy = dy / elapsed;
      if (dy < -34 || (dy < -18 && vy < -0.35)) {
        setIsSheetExpanded(true);
      }
    }
  };

  const renderBuildingContent = (id: BuildingId) => {
    switch (id) {
      case 'townhall':
        return <TownHallPanel />;
      case 'masjid':
        return <MasjidPanel now={now} onClose={() => navigateToBuilding(null)} />;
      case 'gym':
        return (
          <GymPanel
            onOpenPhoenixAI={(prompt) => {
              setAiPrefill(prompt);
              setAiOpen(true);
            }}
          />
        );
      case 'restaurant':
        return <RestaurantPanel />;
      case 'datacenter':
        return (
          <DataCenterPanel
            onOpenShareRouter={() => {
              setShareInitUrl('');
              setShareInitNote('');
              setShareOpen(true);
            }}
            onSendToPhoenixAI={(prompt) => {
              setAiPrefill(prompt);
              setAiOpen(true);
            }}
          />
        );
      case 'dojo':
        return <DojoPanel />;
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
    return undefined;
  })();

  const anyModalOpen = shareOpen || aiOpen || settingsOpen || progressOpen;

  return (
    <main className="phoenix-shell">
      <div className="phoenix-shell-bg" style={{ display: 'contents' }} inert={anyModalOpen || undefined}>
        <CityCanvasStage
          selectedBuilding={focusedBuilding}
          onSelectBuilding={(id) => navigateToBuilding(id)}
          onCameraArrived={handleCameraArrived}
          phoenixScore={phoenixScore}
          buildingVitality={buildingVitality}
          timeOfDay={state.settings.timeOfDay}
          solarPhase={prayerSchedule.solarPhase}
          showLabels={state.settings.show3DLabels}
          autoOrbit={state.settings.autoOrbit}
          resetSignal={resetSignal}
          cameraCommand={cameraCommand}
          compassNeedleRef={compassNeedleRef}
          onTopDownChange={setIsTopDown}
          markers={markers}
          isOverlayOpen={isOverlayOpen}
          desktopDrawerWidth={desktopDrawerWidth}
        />

      {/* Slim Single-Row Top HUD (<= 56px tall) */}
      <header className="top-hud">
        <div className="hud-brand">
          <button
            type="button"
            className="hud-brand-main"
            onClick={() => navigateToBuilding(focusedBuilding === 'townhall' ? null : 'townhall')}
            aria-label="Open Town Hall HQ"
          >
            <span className="hud-brand-crest">
              <PhoenixCrestSvg />
            </span>
            <h1 className="hud-brand-title">Phoenix</h1>
          </button>
          <button
            type="button"
            className="hud-flame-pill"
            onClick={() => setProgressOpen(true)}
            aria-label={`Open City Progress, Phoenix score ${phoenixScore} percent`}
          >
            {phoenixScore}%
          </button>
        </div>

        <div className="hud-actions" role="toolbar" aria-label="Quick actions">
          <button
            id="btn-route-reel"
            type="button"
            className="hud-action-btn primary"
            onClick={() => {
              setShareInitUrl('');
              setShareInitNote('');
              setShareOpen(true);
            }}
            aria-label="Route shared video or reel link"
          >
            <Link2 size={15} aria-hidden="true" />
            <span>Route</span>
          </button>

          <button
            id="btn-phoenix-ai"
            type="button"
            className="hud-action-btn"
            onClick={() => setAiOpen(true)}
            aria-label="Open Phoenix AI Copilot"
          >
            <Sparkles size={15} aria-hidden="true" />
            <span>AI</span>
          </button>

          <button
            id="btn-settings"
            type="button"
            className="hud-action-btn icon-only"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open City Settings"
          >
            <Settings size={17} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Subtle Toast for Apple Health Sync or Fly-In Arrival */}
      {syncToast && (
        <div className="phoenix-toast" role="status" aria-live="polite">
          <span>{syncToast}</span>
          <button type="button" className="phoenix-toast-close" aria-label="Dismiss notification" onClick={() => setSyncToast(null)}>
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

      {/* Floating Corner Camera & Stage Controls (Live Compass, 3D/Top Tilt, +/- Zoom, Sky Mode) */}
      <div
        className={`stage-controls ${isOverlayOpen && !isDesktop ? 'hidden' : ''}`}
        role="group"
        aria-label="3D camera and stage controls"
      >
        <button
          id="btn-reset-view"
          type="button"
          className="stage-ctrl-btn"
          onClick={() => {
            navigateToBuilding(null);
            setResetSignal((n) => n + 1);
          }}
          title="Reset 3D city overview (R or double-tap sky)"
          aria-label="Reset 3D camera to city overview"
        >
          <Compass ref={compassNeedleRef} size={18} className="stage-compass-icon" aria-hidden="true" />
        </button>

        <button
          id="btn-tilt-view"
          type="button"
          className={`stage-ctrl-btn ${isTopDown ? 'active' : ''}`}
          onClick={() => sendCameraCommand('toggleTilt')}
          title={isTopDown ? 'Switch to 3D diorama view (T)' : 'Switch to top-down bird’s-eye view (T)'}
          aria-label={isTopDown ? 'Switch to 3D diorama camera angle' : 'Switch to top-down bird’s-eye camera angle'}
          aria-pressed={isTopDown}
        >
          <span className="stage-tilt-tag">{isTopDown ? '3D' : 'TOP'}</span>
        </button>

        <button
          id="btn-zoom-in"
          type="button"
          className="stage-ctrl-btn"
          onClick={() => sendCameraCommand('zoomIn')}
          title="Zoom in (+)"
          aria-label="Zoom camera in"
        >
          <Plus size={16} aria-hidden="true" />
        </button>

        <button
          id="btn-zoom-out"
          type="button"
          className="stage-ctrl-btn"
          onClick={() => sendCameraCommand('zoomOut')}
          title="Zoom out (-)"
          aria-label="Zoom camera out"
        >
          <Minus size={16} aria-hidden="true" />
        </button>

        <span className="stage-ctrl-divider" aria-hidden="true" />

        <button
          id="btn-cycle-sky"
          type="button"
          className="stage-ctrl-btn"
          onClick={cycleTimeMode}
          title={`Atmosphere: ${TIME_LABELS[state.settings.timeOfDay]} (tap to cycle)`}
          aria-label={`Switch 3D city lighting mode, currently ${TIME_LABELS[state.settings.timeOfDay]}`}
        >
          {renderTimeIcon()}
          <span className="stage-mode-tag">{TIME_LABELS[state.settings.timeOfDay]}</span>
        </button>
      </div>

      {/* Zero-Overflow 6-Column Bottom City Dock */}
      <nav className={`bottom-dock-wrap ${isSheetOpen ? 'sheet-open' : ''}`} aria-label="City buildings">
        <div className="bottom-dock">
          {BUILDINGS.map((b) => {
            const Icon = b.icon;
            const isSelected = focusedBuilding === b.id;
            const badge = b.id === 'datacenter' && inboxCount > 0 ? inboxCount : null;
            return (
              <button
                key={b.id}
                id={`dock-${b.id}`}
                type="button"
                data-building={b.id}
                className={`dock-item ${isSelected ? 'active' : ''}`}
                aria-pressed={isSelected}
                aria-label={b.fullName}
                onClick={() => navigateToBuilding(isSelected ? null : b.id)}
              >
                <Icon size={18} />
                <span className="dock-item-label">{b.shortName}</span>
                {badge !== null && <span className="dock-badge">{badge}</span>}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Sheet Backdrop */}
      <div
        className={`panel-backdrop ${isSheetOpen ? 'open' : ''}`}
        onClick={() => navigateToBuilding(null)}
        aria-hidden={!isSheetOpen}
      />

      {/* Building Sheet — preloads silently during 3D fly-in, reveals smoothly on arrival */}
      <aside
        data-building={activeMeta?.id}
        className={`building-sheet ${activeMeta?.id === 'gym' || activeMeta?.id === 'masjid' || activeMeta?.id === 'townhall' || activeMeta?.id === 'dojo' || activeMeta?.id === 'restaurant' ? 'caliber-sheet' : ''} ${activeMeta?.id === 'masjid' ? 'masjid-sheet' : ''} ${activeMeta?.id === 'townhall' ? 'townhall-sheet' : ''} ${isSheetOpen ? 'open' : ''} ${isSheetExpanded ? 'expanded' : ''} ${isDraggingSheet || isSwipingBack ? 'dragging' : ''}`}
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
        {activeMeta?.id === 'gym' ? (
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
            <GymPanel
              onClose={() => navigateToBuilding(null)}
              onOpenPhoenixAI={(prompt) => {
                setAiPrefill(prompt);
                setAiOpen(true);
              }}
            />
          </>
        ) : activeMeta?.id === 'masjid' ? (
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
            <MasjidPanel now={now} onClose={() => navigateToBuilding(null)} />
          </>
        ) : activeMeta?.id === 'townhall' ? (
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
            <TownHallPanel onClose={() => navigateToBuilding(null)} />
          </>
        ) : activeMeta?.id === 'dojo' ? (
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
            <DojoCaliberPanel onClose={() => navigateToBuilding(null)} />
          </>
        ) : activeMeta?.id === 'restaurant' ? (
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
            <RestaurantCaliberPanel onClose={() => navigateToBuilding(null)} />
          </>
        ) : (
          <>
            <div
              className="sheet-drag-zone"
              onPointerDown={handleSheetPointerDown}
              onPointerMove={handleSheetPointerMove}
              onPointerUp={finishSheetDrag}
              onPointerCancel={finishSheetDrag}
            >
              <div className="sheet-grabber" aria-hidden="true" />
              {activeMeta && (
                <div className="sheet-header">
                  <div className="sheet-title-wrap">
                    <div className="sheet-icon-box">
                      <activeMeta.icon size={20} />
                    </div>
                    <div>
                      <h2>{activeMeta.fullName}</h2>
                      <div className="sheet-subtitle">{activeMeta.subtitle}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="sheet-close-btn"
                    aria-label="Close building panel"
                    onClick={() => navigateToBuilding(null)}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {activeMeta && (
              <>
                <nav className="sheet-quick-nav" aria-label="Switch building">
                  {BUILDINGS.map((b) => {
                    const Icon = b.icon;
                    const isCurrent = activeMeta.id === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        data-building={b.id}
                        className={`sheet-quick-btn ${isCurrent ? 'active' : ''}`}
                        aria-label={b.fullName}
                        aria-current={isCurrent ? 'page' : undefined}
                        onClick={() => navigateToBuilding(b.id)}
                      >
                        <Icon size={16} />
                        <span className="dock-item-label">{b.shortName}</span>
                      </button>
                    );
                  })}
                </nav>

                <div className="sheet-body">{renderBuildingContent(activeMeta.id)}</div>
              </>
            )}
          </>
        )}
      </aside>
      </div>

      {/* Global Modals */}
      {shareOpen && (
        <ShareRouterModal
          initialUrl={shareInitUrl}
          initialNote={shareInitNote}
          onClose={() => setShareOpen(false)}
          onRouted={(dest) => navigateToBuilding(dest)}
        />
      )}

      <PhoenixAIModal
        open={aiOpen}
        prefillPrompt={aiPrefill}
        onConsumePrefill={() => setAiPrefill('')}
        onClose={() => setAiOpen(false)}
        onOpenSettings={() => {
          setAiOpen(false);
          setSettingsOpen(true);
        }}
      />

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <ProgressModal
        open={progressOpen}
        onClose={() => setProgressOpen(false)}
        onSelectBuilding={(id) => {
          setProgressOpen(false);
          navigateToBuilding(id);
        }}
      />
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
