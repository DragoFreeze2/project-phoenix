import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ChefHat,
  Compass,
  Dumbbell,
  Flame,
  Landmark,
  Link2,
  Moon,
  Server,
  Settings,
  Sparkles,
  Sun,
  Sunset,
  Swords,
  X,
} from 'lucide-react';
import { CityCanvas, type BuildingMarkerInfo } from './components/CityCanvas';
import { DataCenterPanel } from './components/buildings/DataCenterPanel';
import { DojoPanel } from './components/buildings/DojoPanel';
import { GymPanel } from './components/buildings/GymPanel';
import { KitchenPanel } from './components/buildings/KitchenPanel';
import { MasjidPanel } from './components/buildings/MasjidPanel';
import { RestaurantPanel } from './components/buildings/RestaurantPanel';
import { TownHallPanel } from './components/buildings/TownHallPanel';
import { PhoenixAIModal } from './components/PhoenixAIModal';
import { SettingsModal } from './components/SettingsModal';
import { ShareRouterModal } from './components/ShareRouterModal';
import { computePrayerSchedule } from './services/prayers';
import { PhoenixProvider } from './store/usePhoenixStore';
import { usePhoenix } from './store/phoenixContext';
import type { BuildingId, TimeOfDayMode } from './types/phoenix';
import { extractFirstUrl, sanitizeHttpUrl } from './utils/safety';

function readInitialShareParams(): { hasShare: boolean; url: string; note: string } {
  const params = new URLSearchParams(window.location.search);
  const sUrl = (params.get('share_url') || '').slice(0, 1000);
  const sText = (params.get('share_text') || '').slice(0, 1200);
  const sTitle = (params.get('share_title') || '').slice(0, 300);
  if (!sUrl && !sText && !sTitle) return { hasShare: false, url: '', note: '' };
  const detectedUrl = sanitizeHttpUrl(sUrl) || extractFirstUrl(sText);
  const combinedNote = [sTitle, sText.replace(detectedUrl, '').trim()].filter(Boolean).join(' — ');
  return { hasShare: true, url: detectedUrl, note: combinedNote };
}

interface BuildingMeta {
  id: BuildingId;
  shortName: string;
  fullName: string;
  subtitle: string;
  accentColor: string;
  icon: React.FC<{ size?: number }>;
}

const BUILDINGS: BuildingMeta[] = [
  {
    id: 'townhall',
    shortName: 'Town Hall',
    fullName: 'Town Hall HQ',
    subtitle: 'Daily promises, habits, 10 skills & composure tools',
    accentColor: '#df6a35',
    icon: Building2,
  },
  {
    id: 'masjid',
    shortName: 'Masjid',
    fullName: 'The Masjid',
    subtitle: 'Prayer times with custom per-prayer minute offsets',
    accentColor: '#d2a258',
    icon: Landmark,
  },
  {
    id: 'gym',
    shortName: 'Gym',
    fullName: 'Iron Loft Gym',
    subtitle: 'Workouts, Casio GBD-H2000 steps, goals & photos',
    accentColor: '#c76d42',
    icon: Dumbbell,
  },
  {
    id: 'kitchen',
    shortName: 'Kitchen',
    fullName: 'The Kitchen',
    subtitle: 'Daily macros & personal video recipe vault',
    accentColor: '#7da87e',
    icon: ChefHat,
  },
  {
    id: 'restaurant',
    shortName: 'ESF BBQ',
    fullName: 'Ember Smoke & Flavor',
    subtitle: 'Marketing, live sales reps, outreach & voice training',
    accentColor: '#e06b36',
    icon: Flame,
  },
  {
    id: 'datacenter',
    shortName: 'Data Ctr',
    fullName: 'The Data Center',
    subtitle: 'Saved AI reels, skills, connectors & projects',
    accentColor: '#6f9e76',
    icon: Server,
  },
  {
    id: 'dojo',
    shortName: 'Dojo',
    fullName: 'The Dojo',
    subtitle: 'Boxing rounds, martial arts drills & kick-up',
    accentColor: '#c6534b',
    icon: Swords,
  },
];

const TIME_CYCLE: TimeOfDayMode[] = ['auto', 'day', 'dusk', 'night'];

const PhoenixAppShell: React.FC = () => {
  const { state, todayKey, updateState, phoenixScore, buildingVitality } = usePhoenix();
  const [selectedBuilding, setSelectedBuilding] = useState<BuildingId | null>(null);
  const [initialShare] = useState(readInitialShareParams);
  const [shareOpen, setShareOpen] = useState(initialShare.hasShare);
  const [shareInitUrl, setShareInitUrl] = useState(initialShare.url);
  const [shareInitNote, setShareInitNote] = useState(initialShare.note);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrefill, setAiPrefill] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [now, setNow] = useState(() => new Date());

  // Tick every 30s so Masjid countdown & solar phase stay fresh
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Clean share_target query parameters from URL once consumed
  useEffect(() => {
    if (initialShare.hasShare) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [initialShare.hasShare]);

  // Close sheet on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (shareOpen) setShareOpen(false);
        else if (aiOpen) setAiOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (selectedBuilding) setSelectedBuilding(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shareOpen, aiOpen, settingsOpen, selectedBuilding]);

  const prayerSchedule = useMemo(
    () => computePrayerSchedule(state.prayerSettings, now),
    [state.prayerSettings, now]
  );

  const inboxCount = state.dataCenterItems.filter((i) => i.status === 'inbox').length;
  const todayPromises = state.promises.filter((p) => p.date === todayKey);
  const keptPromises = todayPromises.filter((p) => p.status === 'kept').length;
  const stepsToday = state.dailySteps[todayKey] ?? 0;
  const todayCals = state.foodEntries.filter((f) => f.date === todayKey).reduce((s, f) => s + f.calories, 0);
  const openRestTasks = state.restaurantTasks.filter((t) => !t.done).length;

  const markers: BuildingMarkerInfo[] = useMemo(
    () => [
      {
        id: 'townhall',
        name: 'Town Hall',
        meta: `${keptPromises}/${todayPromises.length}`,
        color: '#df6a35',
      },
      {
        id: 'masjid',
        name: 'Masjid',
        meta: prayerSchedule.nextPrayer
          ? `${prayerSchedule.nextPrayer.label.split(' ')[0]} ${prayerSchedule.countdownLabel}`
          : '',
        color: '#d2a258',
      },
      {
        id: 'gym',
        name: 'Gym',
        meta: stepsToday >= 1000 ? `${(stepsToday / 1000).toFixed(1)}k steps` : `${stepsToday} steps`,
        color: '#c76d42',
      },
      {
        id: 'kitchen',
        name: 'Kitchen',
        meta:
          todayCals > 0
            ? `${todayCals} kcal`
            : `${state.recipes.length} ${state.recipes.length === 1 ? 'recipe' : 'recipes'}`,
        color: '#7da87e',
      },
      {
        id: 'restaurant',
        name: 'ESF BBQ',
        meta: `${openRestTasks} open`,
        color: '#e06b36',
      },
      {
        id: 'datacenter',
        name: 'Data Center',
        meta: inboxCount > 0 ? `${inboxCount} inbox` : `${state.aiProjects.length} proj`,
        color: '#6f9e76',
      },
      {
        id: 'dojo',
        name: 'Dojo',
        meta: `${state.dojoSessions.length} logs`,
        color: '#c6534b',
      },
    ],
    [
      keptPromises,
      todayPromises.length,
      prayerSchedule,
      stepsToday,
      todayCals,
      state.recipes.length,
      openRestTasks,
      inboxCount,
      state.aiProjects.length,
      state.dojoSessions.length,
    ]
  );

  const activeMeta = BUILDINGS.find((b) => b.id === selectedBuilding) ?? null;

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
    if (m === 'day') return <Sun size={17} />;
    if (m === 'night') return <Moon size={17} />;
    return <Sunset size={17} />;
  };

  const renderBuildingContent = (id: BuildingId) => {
    switch (id) {
      case 'townhall':
        return <TownHallPanel />;
      case 'masjid':
        return <MasjidPanel now={now} />;
      case 'gym':
        return <GymPanel />;
      case 'kitchen':
        return (
          <KitchenPanel
            onOpenShareRouter={() => {
              setShareInitUrl('');
              setShareInitNote('');
              setShareOpen(true);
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

  return (
    <main className="phoenix-shell">
      <CityCanvas
        selectedBuilding={selectedBuilding}
        onSelectBuilding={(id) => setSelectedBuilding(id)}
        phoenixScore={phoenixScore}
        buildingVitality={buildingVitality}
        timeOfDay={state.settings.timeOfDay}
        solarPhase={prayerSchedule.solarPhase}
        showLabels={state.settings.show3DLabels}
        autoOrbit={state.settings.autoOrbit}
        resetSignal={resetSignal}
        markers={markers}
      />

      {/* Top HUD */}
      <header className="top-hud">
        <div className="hud-left-col">
          <button
            type="button"
            className="hud-brand"
            onClick={() => setSelectedBuilding(selectedBuilding === 'townhall' ? null : 'townhall')}
            aria-label="Open Town Hall Phoenix status"
          >
            <img className="hud-brand-icon" src="./icons/icon-192.png" alt="Project Phoenix crest" />
            <div className="hud-brand-text" style={{ textAlign: 'left' }}>
              <h1>Phoenix</h1>
              <div className="hud-flame-row">
                <div className="flame-bar" aria-hidden="true">
                  <div className="flame-bar-fill" style={{ transform: `scaleX(${phoenixScore / 100})` }} />
                </div>
                <span className="mono">{phoenixScore}%</span>
              </div>
            </div>
          </button>

          <div className="hud-sub-controls">
            <button
              id="btn-reset-view"
              type="button"
              className="hud-icon-btn hud-mini-btn"
              onClick={() => {
                setSelectedBuilding(null);
                setResetSignal((n) => n + 1);
              }}
              title="Reset 3D city overview"
              aria-label="Reset 3D camera to city overview"
            >
              <Compass size={16} />
            </button>

            <button
              id="btn-cycle-sky"
              type="button"
              className="hud-icon-btn hud-mini-btn"
              onClick={cycleTimeMode}
              title={`Atmosphere: ${state.settings.timeOfDay}`}
              aria-label={`Switch 3D city lighting mode, currently ${state.settings.timeOfDay}`}
            >
              {renderTimeIcon()}
            </button>
          </div>
        </div>

        <div className="hud-actions">
          <button
            id="btn-route-reel"
            type="button"
            className="hud-icon-btn primary"
            onClick={() => {
              setShareInitUrl('');
              setShareInitNote('');
              setShareOpen(true);
            }}
            aria-label="Route shared video or reel link"
          >
            <Link2 size={17} />
            <span className="hud-btn-label">Route Reel</span>
          </button>

          <button
            id="btn-phoenix-ai"
            type="button"
            className="hud-icon-btn"
            onClick={() => setAiOpen(true)}
            aria-label="Open Phoenix AI Copilot"
          >
            <Sparkles size={17} />
            <span className="hud-btn-label">Phoenix AI</span>
          </button>

          <button
            id="btn-settings"
            type="button"
            className="hud-icon-btn"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open Settings"
          >
            <Settings size={17} />
          </button>
        </div>
      </header>

      {/* Bottom Thumb-Friendly Building Dock */}
      <nav className={`bottom-dock-wrap ${selectedBuilding ? 'sheet-open' : ''}`} aria-label="City buildings">
        <div className="bottom-dock">
          {BUILDINGS.map((b) => {
            const Icon = b.icon;
            const isSelected = selectedBuilding === b.id;
            const badge = b.id === 'datacenter' && inboxCount > 0 ? inboxCount : null;
            return (
              <button
                key={b.id}
                id={`dock-${b.id}`}
                type="button"
                className={`dock-item ${isSelected ? 'active' : ''}`}
                onClick={() => setSelectedBuilding(isSelected ? null : b.id)}
              >
                <Icon size={18} />
                <span>{b.shortName}</span>
                {badge !== null && <span className="dock-badge">{badge}</span>}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Building Sheet / Side Drawer */}
      <div
        className={`panel-backdrop ${selectedBuilding ? 'open' : ''}`}
        onClick={() => setSelectedBuilding(null)}
        aria-hidden={!selectedBuilding}
      />

      <aside
        className={`building-sheet ${selectedBuilding ? 'open' : ''}`}
        aria-label={activeMeta ? activeMeta.fullName : 'Building panel'}
        aria-hidden={!selectedBuilding}
      >
        <div className="sheet-grabber" />
        {activeMeta && (
          <>
            <div className="sheet-header">
              <div className="sheet-title-wrap">
                <div className="sheet-icon-box" style={{ color: activeMeta.accentColor }}>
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
                onClick={() => setSelectedBuilding(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="sheet-body">{renderBuildingContent(activeMeta.id)}</div>
          </>
        )}
      </aside>

      {/* Modals */}
      {shareOpen && (
        <ShareRouterModal
          initialUrl={shareInitUrl}
          initialNote={shareInitNote}
          onClose={() => setShareOpen(false)}
          onRouted={(dest) => setSelectedBuilding(dest)}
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
