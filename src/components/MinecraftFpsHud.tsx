import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Box,
  Building2,
  Check,
  Clapperboard,
  Dumbbell,
  Eye,
  EyeOff,
  Flame,
  GraduationCap,
  Landmark,
  LayoutGrid,
  Pickaxe,
  RotateCcw,
  SlidersHorizontal,
  Swords,
  Vault,
  X,
} from 'lucide-react';
import {
  HOTBAR_BLOCKS,
  MC_GRID_OFFSETS,
  VOXEL_SIZE,
  type EditableBlockType,
  type PhoenixRideState,
} from '../city/minecraftWorld';
import { triggerHaptic } from '../services/haptics';
import type { BuildingId } from '../types/phoenix';

interface BuildingHudMeta {
  shortName: string;
  icon: React.FC<{ size?: number; 'aria-hidden'?: boolean }>;
  accent: string;
}

const BUILDING_HUD_META: Record<BuildingId, BuildingHudMeta> = {
  townhall: { shortName: 'Town Hall', icon: Building2, accent: '#f59e0b' },
  masjid: { shortName: 'Masjid', icon: Landmark, accent: '#10b981' },
  gym: { shortName: 'Gym', icon: Dumbbell, accent: '#ef4444' },
  restaurant: { shortName: 'ESF', icon: Flame, accent: '#f97316' },
  dojo: { shortName: 'Dojo', icon: Swords, accent: '#ec4899' },
  university: { shortName: 'UKH Uni', icon: GraduationCap, accent: '#d4a84b' },
  cinema: { shortName: 'Cinema', icon: Clapperboard, accent: '#e11d48' },
  vault: { shortName: 'Vault', icon: Vault, accent: '#059669' },
};

interface CompassLandmark {
  id: BuildingId;
  label: string;
  x: number;
  z: number;
  color: string;
}

const COMPASS_LANDMARKS: CompassLandmark[] = [
  {
    id: 'townhall',
    label: 'Town Hall',
    x: MC_GRID_OFFSETS.townhall[0] * VOXEL_SIZE,
    z: MC_GRID_OFFSETS.townhall[2] * VOXEL_SIZE,
    color: '#f59e0b',
  },
  {
    id: 'masjid',
    label: 'Masjid',
    x: MC_GRID_OFFSETS.masjid[0] * VOXEL_SIZE,
    z: MC_GRID_OFFSETS.masjid[2] * VOXEL_SIZE,
    color: '#10b981',
  },
  {
    id: 'gym',
    label: 'Gym',
    x: MC_GRID_OFFSETS.gym[0] * VOXEL_SIZE,
    z: MC_GRID_OFFSETS.gym[2] * VOXEL_SIZE,
    color: '#ef4444',
  },
  {
    id: 'restaurant',
    label: 'ESF',
    x: MC_GRID_OFFSETS.restaurant[0] * VOXEL_SIZE,
    z: MC_GRID_OFFSETS.restaurant[2] * VOXEL_SIZE,
    color: '#f97316',
  },
  {
    id: 'dojo',
    label: 'Dojo',
    x: MC_GRID_OFFSETS.dojo[0] * VOXEL_SIZE,
    z: MC_GRID_OFFSETS.dojo[2] * VOXEL_SIZE,
    color: '#ec4899',
  },
  {
    id: 'university',
    label: 'UKH',
    x: MC_GRID_OFFSETS.university[0] * VOXEL_SIZE,
    z: MC_GRID_OFFSETS.university[2] * VOXEL_SIZE,
    color: '#d4a84b',
  },
  {
    id: 'cinema',
    label: 'Cinema',
    x: MC_GRID_OFFSETS.cinema[0] * VOXEL_SIZE,
    z: MC_GRID_OFFSETS.cinema[2] * VOXEL_SIZE,
    color: '#e11d48',
  },
  {
    id: 'vault',
    label: 'Vault',
    x: MC_GRID_OFFSETS.vault[0] * VOXEL_SIZE,
    z: MC_GRID_OFFSETS.vault[2] * VOXEL_SIZE,
    color: '#059669',
  },
];

const COMPASS_CARDINALS: Array<{ label: string; deg: number; major: boolean }> = [
  { label: 'N', deg: 0, major: true },
  { label: 'NE', deg: 45, major: false },
  { label: 'E', deg: 90, major: true },
  { label: 'SE', deg: 135, major: false },
  { label: 'S', deg: 180, major: true },
  { label: 'SW', deg: 225, major: false },
  { label: 'W', deg: 270, major: true },
  { label: 'NW', deg: 315, major: false },
];

const COMPASS_HALF_FOV_DEG = 72;

function normalizeAngleDeltaDeg(targetDeg: number, headingDeg: number): number {
  return ((((targetDeg - headingDeg) % 360) + 540) % 360) - 180;
}

interface CreativeBlockDef {
  type: EditableBlockType;
  label: string;
  textureFile: string;
}

const ALL_CREATIVE_BLOCKS: CreativeBlockDef[] = [
  { type: 'grass', label: 'Grass', textureFile: 'grassSide.png' },
  { type: 'dirt', label: 'Dirt', textureFile: 'dirt.png' },
  { type: 'stoneBrick', label: 'Stone', textureFile: 'stoneBrick.png' },
  { type: 'cobblestone', label: 'Cobble', textureFile: 'cobblestone.png' },
  { type: 'sandstone', label: 'Sand', textureFile: 'sandstone.png' },
  { type: 'quartz', label: 'Quartz', textureFile: 'quartz.png' },
  { type: 'oakPlanks', label: 'Oak', textureFile: 'oakPlanks.png' },
  { type: 'darkOakPlanks', label: 'Dark', textureFile: 'darkOakPlanks.png' },
  { type: 'oakLog', label: 'Log', textureFile: 'oakLog.png' },
  { type: 'oakLeaves', label: 'Leaves', textureFile: 'oakLeaves.png' },
  { type: 'cherryLeaves', label: 'Cherry', textureFile: 'cherryLeaves.png' },
  { type: 'goldBlock', label: 'Gold', textureFile: 'goldBlock.png' },
  { type: 'ironBlock', label: 'Iron', textureFile: 'ironBlock.png' },
  { type: 'netherBrick', label: 'Nether', textureFile: 'netherBrick.png' },
  { type: 'obsidian', label: 'Obsidian', textureFile: 'obsidian.png' },
  { type: 'glass', label: 'Glass', textureFile: 'glass.png' },
  { type: 'glowstone', label: 'Glow', textureFile: 'glowstone.png' },
  { type: 'water', label: 'Water', textureFile: 'water.png' },
];

export interface MinecraftFpsHudProps {
  selectedBlock: EditableBlockType;
  onSelectBlock: (b: EditableBlockType) => void;
  flyMode: boolean;
  onToggleFly: () => void;
  onMoveInput: (forward: number, right: number) => void;
  onLookInput?: (yawRate: number, pitchRate: number) => void;
  onJumpPress: () => void;
  onDescendChange: (down: boolean) => void;
  onAscendChange: (up: boolean) => void;
  onBreak: () => void;
  onPlace: () => void;
  onExit: () => void;
  onResetEdits: () => void;
  editCount: number;
  hasTarget: boolean;
  nearbyBuilding?: BuildingId | null;
  onOpenBuilding?: (id: BuildingId) => void;
  playerX?: number;
  playerZ?: number;
  playerYaw?: number;
  phoenixLevel?: number;
  vitalityRatio?: number;
  phoenixState?: PhoenixRideState;
  canWhistlePhoenix?: boolean;
  canMountPhoenix?: boolean;
  onWhistlePhoenix?: () => void;
  onMountPhoenix?: () => void;
  onDismountPhoenix?: () => void;
}

type HudControlId = 'move' | 'look' | 'actions';

interface ControlPlacement {
  x: number;
  y: number;
  scale: number;
}

interface LookPlacement extends ControlPlacement {
  visible: boolean;
}

interface HudLayout {
  move: ControlPlacement;
  look: LookPlacement;
  actions: ControlPlacement;
}

interface SavedHudLayouts {
  portrait: HudLayout;
  landscape: HudLayout;
}

const HUD_LAYOUT_STORAGE_KEY = 'phoenix_mc_hud_layout_v1';
const MIN_X_PCT = 8;
const MAX_X_PCT = 92;
const MIN_Y_PCT = 14;
const MAX_Y_PCT = 88;
const MIN_SCALE = 0.75;
const MAX_SCALE = 1.35;
const SCALE_STEP = 0.1;

const DEFAULT_PORTRAIT_LAYOUT: HudLayout = {
  move: { x: 20, y: 80, scale: 1 },
  look: { x: 82, y: 62, scale: 1, visible: true },
  actions: { x: 82, y: 80, scale: 1 },
};

const DEFAULT_LANDSCAPE_LAYOUT: HudLayout = {
  move: { x: 15, y: 74, scale: 1 },
  look: { x: 74, y: 72, scale: 1, visible: true },
  actions: { x: 89, y: 74, scale: 1 },
};

const clampNumber = (val: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, val));

const roundTwo = (val: number): number => Math.round(val * 100) / 100;

const sanitizeControlPlacement = (
  raw: unknown,
  fallback: ControlPlacement
): ControlPlacement => {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const rec = raw as Record<string, unknown>;
  const x = typeof rec.x === 'number' && Number.isFinite(rec.x)
    ? roundTwo(clampNumber(rec.x, MIN_X_PCT, MAX_X_PCT))
    : fallback.x;
  const y = typeof rec.y === 'number' && Number.isFinite(rec.y)
    ? roundTwo(clampNumber(rec.y, MIN_Y_PCT, MAX_Y_PCT))
    : fallback.y;
  const scale = typeof rec.scale === 'number' && Number.isFinite(rec.scale)
    ? roundTwo(clampNumber(rec.scale, MIN_SCALE, MAX_SCALE))
    : fallback.scale;
  return { x, y, scale };
};

const sanitizeHudLayout = (raw: unknown, fallback: HudLayout): HudLayout => {
  if (!raw || typeof raw !== 'object') {
    return {
      move: { ...fallback.move },
      look: { ...fallback.look },
      actions: { ...fallback.actions },
    };
  }
  const rec = raw as Record<string, unknown>;
  const rawLook = rec.look && typeof rec.look === 'object' ? (rec.look as Record<string, unknown>) : null;
  const lookBase = sanitizeControlPlacement(rawLook, fallback.look);
  const visible = rawLook && typeof rawLook.visible === 'boolean' ? rawLook.visible : fallback.look.visible;
  return {
    move: sanitizeControlPlacement(rec.move, fallback.move),
    look: { ...lookBase, visible },
    actions: sanitizeControlPlacement(rec.actions, fallback.actions),
  };
};

const createDefaultLayouts = (): SavedHudLayouts => ({
  portrait: sanitizeHudLayout(null, DEFAULT_PORTRAIT_LAYOUT),
  landscape: sanitizeHudLayout(null, DEFAULT_LANDSCAPE_LAYOUT),
});

const loadHudLayouts = (): SavedHudLayouts => {
  const defaults = createDefaultLayouts();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(HUD_LAYOUT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      portrait: sanitizeHudLayout(parsed.portrait, DEFAULT_PORTRAIT_LAYOUT),
      landscape: sanitizeHudLayout(parsed.landscape, DEFAULT_LANDSCAPE_LAYOUT),
    };
  } catch {
    return defaults;
  }
};

const saveHudLayouts = (layouts: SavedHudLayouts): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HUD_LAYOUT_STORAGE_KEY, JSON.stringify(layouts));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
};

const JOYSTICK_SIZE = 120;
const KNOB_SIZE = 52;
const JOYSTICK_MAX_R = 40;
const JOYSTICK_DEADZONE = 0.12;

const LOOK_JOYSTICK_SIZE = 112;
const LOOK_KNOB_SIZE = 48;
const LOOK_MAX_R = 36;
const LOOK_DEADZONE = 0.1;
const MAX_YAW_RATE = 2.35;
const MAX_PITCH_RATE = 1.65;

const MC_FONT = "'Courier New', ui-monospace, 'Cascadia Mono', monospace";
const MC_TEXT_SHADOW = '2px 2px 0 #000000';
const MC_TEXT_SHADOW_SM = '1px 1px 0 #000000';
const MC_OUTLINE_SHADOW =
  '1px 0 0 #000000, -1px 0 0 #000000, 0 1px 0 #000000, 0 -1px 0 #000000, 1px 1px 0 #000000';

const MC_BORDER = '2px solid #000000';
const MC_STONE_BG = 'rgba(111, 111, 111, 0.9)';
const MC_DARK_STONE_BG = 'rgba(42, 42, 46, 0.86)';
const MC_DARK_STONE_ACTIVE_BG = 'rgba(72, 72, 78, 0.94)';
const MC_GUI_BG = 'rgba(42, 42, 46, 0.96)';
const MC_SLOT_BG = 'rgba(24, 24, 28, 0.88)';
const MC_BEVEL_SHADOW =
  'inset 2px 2px 0 rgba(255, 255, 255, 0.28), inset -2px -2px 0 rgba(0, 0, 0, 0.48)';
const MC_BEVEL_PRESSED =
  'inset 2px 2px 0 rgba(0, 0, 0, 0.5), inset -2px -2px 0 rgba(255, 255, 255, 0.2)';
const MC_SLOT_RECESS =
  'inset 2px 2px 0 rgba(0, 0, 0, 0.65), inset -2px -2px 0 rgba(255, 255, 255, 0.22)';

const MinecraftHeartSvg: React.FC<{ state: 'full' | 'half' | 'empty'; size: number }> = ({
  state,
  size,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 9 9"
    shapeRendering="crispEdges"
    aria-hidden="true"
    style={{ display: 'block', flexShrink: 0, imageRendering: 'pixelated' }}
  >
    {/* Crisp 1px black pixel outline */}
    <path
      d="M1 1h2v1h1v1h1V2h1V1h2v1h1v3H8v1H7v1H6v1H5v1H4V8H3V7H2V6H1V5H0V2h1V1z"
      fill="#000000"
    />
    {/* Dark empty heart cavity */}
    <path
      d="M1 2h2v1h1v1h1V3h1V2h2v3H7v1H6v1H5v1H4V7H3V6H2V5H1V2z"
      fill="#2b1919"
    />
    {/* Full red fill */}
    {state === 'full' && (
      <>
        <path
          d="M1 2h2v1h1v1h1V3h1V2h2v3H7v1H6v1H5v1H4V7H3V6H2V5H1V2z"
          fill="#e02424"
        />
        <path d="M2 5h1v1h1v1h1V6h1V5h1V4H2v1z" fill="#b91616" opacity="0.45" />
        <rect x="2" y="2" width="1" height="1" fill="#ffffff" />
      </>
    )}
    {/* Half red fill (left half) */}
    {state === 'half' && (
      <>
        <path d="M1 2h2v1h1v5H3V7H2V6H1V2z" fill="#e02424" />
        <rect x="2" y="2" width="1" height="1" fill="#ffffff" />
      </>
    )}
  </svg>
);

const MinecraftCrosshairSvg: React.FC = () => (
  <svg
    width={16}
    height={16}
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
    aria-hidden="true"
    style={{ display: 'block', imageRendering: 'pixelated' }}
  >
    {/* 1px black pixel outline around the 2px crosshair strokes */}
    <rect x="6" y="0" width="4" height="16" fill="rgba(0, 0, 0, 0.85)" />
    <rect x="0" y="6" width="16" height="4" fill="rgba(0, 0, 0, 0.85)" />
    {/* Crisp 2px white pixel + */}
    <rect x="7" y="1" width="2" height="14" fill="#ffffff" />
    <rect x="1" y="7" width="14" height="2" fill="#ffffff" />
  </svg>
);

export const MinecraftFpsHud: React.FC<MinecraftFpsHudProps> = ({
  selectedBlock,
  onSelectBlock,
  flyMode,
  onToggleFly,
  onMoveInput,
  onLookInput,
  onJumpPress,
  onDescendChange,
  onAscendChange,
  onBreak,
  onPlace,
  onExit,
  onResetEdits,
  editCount,
  hasTarget,
  nearbyBuilding = null,
  onOpenBuilding,
  playerX = 0,
  playerZ = 12.2,
  playerYaw = 0,
  phoenixLevel = 1,
  vitalityRatio = 0.8,
  phoenixState = 'orbiting',
  canWhistlePhoenix = false,
  canMountPhoenix = false,
  onWhistlePhoenix,
  onMountPhoenix,
  onDismountPhoenix,
}) => {
  const isRidingPhoenix = phoenixState === 'riding';
  const [confirmReset, setConfirmReset] = useState(false);
  const [joystickActive, setJoystickActive] = useState(false);
  const [lookActive, setLookActive] = useState(false);
  const [isAscending, setIsAscending] = useState(false);
  const [isDescending, setIsDescending] = useState(false);
  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(orientation: landscape)').matches || window.innerWidth > window.innerHeight
      : false
  );
  const [isVeryShortViewport, setIsVeryShortViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight < 330 : false
  );
  const [layouts, setLayouts] = useState<SavedHudLayouts>(() => loadHudLayouts());
  const [editHud, setEditHud] = useState(false);
  const [selectedControl, setSelectedControl] = useState<HudControlId | null>(null);
  const [flyBanner, setFlyBanner] = useState<'on' | 'off' | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [hotbarSlots, setHotbarSlots] = useState<CreativeBlockDef[]>(() => [...HOTBAR_BLOCKS]);
  const [activeSlotIdx, setActiveSlotIdx] = useState(0);

  const hudRootRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    id: HudControlId;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    containerWidth: number;
    containerHeight: number;
  } | null>(null);
  const layoutsRef = useRef(layouts);
  const activePointerIdRef = useRef<number | null>(null);
  const knobElRef = useRef<HTMLDivElement | null>(null);
  const lookPointerIdRef = useRef<number | null>(null);
  const lookKnobElRef = useRef<HTMLDivElement | null>(null);
  const ascendPointerRef = useRef<number | null>(null);
  const descendPointerRef = useRef<number | null>(null);
  const lastJumpTapRef = useRef<number>(0);
  const prevFlyModeRef = useRef<boolean>(flyMode);
  const flyBannerTimerRef = useRef<number | null>(null);

  const onMoveInputRef = useRef(onMoveInput);
  const onLookInputRef = useRef(onLookInput);
  const onAscendChangeRef = useRef(onAscendChange);
  const onDescendChangeRef = useRef(onDescendChange);

  useEffect(() => {
    layoutsRef.current = layouts;
  }, [layouts]);
  useEffect(() => {
    onMoveInputRef.current = onMoveInput;
  }, [onMoveInput]);
  useEffect(() => {
    onLookInputRef.current = onLookInput;
  }, [onLookInput]);
  useEffect(() => {
    onAscendChangeRef.current = onAscendChange;
  }, [onAscendChange]);
  useEffect(() => {
    onDescendChangeRef.current = onDescendChange;
  }, [onDescendChange]);

  // Track portrait vs landscape orientation for comfortable iPhone safe-area insets
  useEffect(() => {
    const mq = window.matchMedia('(orientation: landscape)');
    const syncOrientation = () => {
      setIsLandscape(mq.matches || window.innerWidth > window.innerHeight);
      setIsVeryShortViewport(window.innerHeight < 330);
    };
    mq.addEventListener('change', syncOrientation);
    window.addEventListener('resize', syncOrientation);
    return () => {
      mq.removeEventListener('change', syncOrientation);
      window.removeEventListener('resize', syncOrientation);
    };
  }, []);

  // Auto-dismiss 2-tap Reset confirmation after 2.5s
  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 2500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  // Brief 1.2s top-center Fly ON/OFF feedback pill when flyMode toggles
  useEffect(() => {
    if (prevFlyModeRef.current === flyMode) return;
    prevFlyModeRef.current = flyMode;
    const nextBanner: 'on' | 'off' = flyMode ? 'on' : 'off';
    const showTimer = window.setTimeout(() => {
      setFlyBanner(nextBanner);
    }, 0);
    if (flyBannerTimerRef.current !== null) {
      window.clearTimeout(flyBannerTimerRef.current);
    }
    flyBannerTimerRef.current = window.setTimeout(() => {
      setFlyBanner(null);
      flyBannerTimerRef.current = null;
    }, 1200);
    return () => {
      window.clearTimeout(showTimer);
    };
  }, [flyMode]);

  const handleOpenNearbyBuilding = useCallback(() => {
    if (!nearbyBuilding || !onOpenBuilding) return;
    triggerHaptic('light');
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    onOpenBuilding(nearbyBuilding);
  }, [nearbyBuilding, onOpenBuilding]);

  // Desktop keyboard shortcut: press E while near/inside a building to open its UI
  useEffect(() => {
    if (!nearbyBuilding || !onOpenBuilding || editHud || pickerOpen || canMountPhoenix || isRidingPhoenix) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key.toLowerCase() === 'e') {
        e.preventDefault();
        handleOpenNearbyBuilding();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    nearbyBuilding,
    onOpenBuilding,
    editHud,
    pickerOpen,
    canMountPhoenix,
    isRidingPhoenix,
    handleOpenNearbyBuilding,
  ]);

  useEffect(() => {
    return () => {
      if (flyBannerTimerRef.current !== null) {
        window.clearTimeout(flyBannerTimerRef.current);
        flyBannerTimerRef.current = null;
      }
    };
  }, []);

  const resetJoystickVisualAndInput = useCallback(() => {
    activePointerIdRef.current = null;
    if (knobElRef.current) {
      knobElRef.current.style.transition = 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)';
      knobElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    onMoveInputRef.current(0, 0);
  }, []);

  const resetLookJoystickVisualAndInput = useCallback(() => {
    lookPointerIdRef.current = null;
    if (lookKnobElRef.current) {
      lookKnobElRef.current.style.transition = 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)';
      lookKnobElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    onLookInputRef.current?.(0, 0);
  }, []);

  // Reset held inputs on unmount or window blur
  useEffect(() => {
    const onBlur = () => {
      dragStateRef.current = null;
      lastJumpTapRef.current = 0;
      if (activePointerIdRef.current !== null) {
        resetJoystickVisualAndInput();
        setJoystickActive(false);
      }
      if (lookPointerIdRef.current !== null) {
        resetLookJoystickVisualAndInput();
        setLookActive(false);
      }
      if (ascendPointerRef.current !== null) {
        ascendPointerRef.current = null;
        setIsAscending(false);
        onAscendChangeRef.current(false);
      }
      if (descendPointerRef.current !== null) {
        descendPointerRef.current = null;
        setIsDescending(false);
        onDescendChangeRef.current(false);
      }
    };
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      dragStateRef.current = null;
      if (activePointerIdRef.current !== null) {
        resetJoystickVisualAndInput();
      }
      if (lookPointerIdRef.current !== null) {
        resetLookJoystickVisualAndInput();
      }
      if (ascendPointerRef.current !== null) {
        ascendPointerRef.current = null;
        onAscendChangeRef.current(false);
      }
      if (descendPointerRef.current !== null) {
        descendPointerRef.current = null;
        onDescendChangeRef.current(false);
      }
    };
  }, [resetJoystickVisualAndInput, resetLookJoystickVisualAndInput]);

  const orientationKey: keyof SavedHudLayouts = isLandscape ? 'landscape' : 'portrait';
  const activeLayout = layouts[orientationKey];

  const updateJoystickFromClient = (baseEl: HTMLDivElement, clientX: number, clientY: number) => {
    const rect = baseEl.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const scale = activeLayout.move.scale || 1;
    const dx = (clientX - cx) / scale;
    const dy = (clientY - cy) / scale;
    const dist = Math.hypot(dx, dy);

    let kx = dx;
    let ky = dy;
    if (dist > JOYSTICK_MAX_R && dist > 0) {
      const clampScale = JOYSTICK_MAX_R / dist;
      kx = dx * clampScale;
      ky = dy * clampScale;
    }

    if (knobElRef.current) {
      knobElRef.current.style.transform = `translate3d(${kx.toFixed(2)}px, ${ky.toFixed(2)}px, 0)`;
    }

    const clampedDist = Math.min(dist, JOYSTICK_MAX_R);
    const normMag = clampedDist / JOYSTICK_MAX_R;
    if (normMag < JOYSTICK_DEADZONE || clampedDist <= 0) {
      onMoveInputRef.current(0, 0);
      return;
    }

    const rescaled = (normMag - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);
    const nx = (kx / clampedDist) * rescaled;
    const ny = (ky / clampedDist) * rescaled;
    onMoveInputRef.current(-ny, nx);
  };

  const handleJoystickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (activePointerIdRef.current !== null) return;

    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    if (knobElRef.current) {
      knobElRef.current.style.transition = 'none';
    }
    setJoystickActive(true);
    updateJoystickFromClient(e.currentTarget, e.clientX, e.clientY);
  };

  const handleJoystickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== activePointerIdRef.current) return;
    e.stopPropagation();
    updateJoystickFromClient(e.currentTarget, e.clientX, e.clientY);
  };

  const handleJoystickRelease = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== activePointerIdRef.current) return;
    e.stopPropagation();
    resetJoystickVisualAndInput();
    setJoystickActive(false);
  };

  const updateLookFromClient = (baseEl: HTMLDivElement, clientX: number, clientY: number) => {
    const rect = baseEl.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const scale = activeLayout.look.scale || 1;
    const dx = (clientX - cx) / scale;
    const dy = (clientY - cy) / scale;
    const dist = Math.hypot(dx, dy);

    let kx = dx;
    let ky = dy;
    if (dist > LOOK_MAX_R && dist > 0) {
      const clampScale = LOOK_MAX_R / dist;
      kx = dx * clampScale;
      ky = dy * clampScale;
    }

    if (lookKnobElRef.current) {
      lookKnobElRef.current.style.transform = `translate3d(${kx.toFixed(2)}px, ${ky.toFixed(2)}px, 0)`;
    }

    const clampedDist = Math.min(dist, LOOK_MAX_R);
    const normMag = clampedDist / LOOK_MAX_R;
    if (normMag < LOOK_DEADZONE || clampedDist <= 0) {
      onLookInputRef.current?.(0, 0);
      return;
    }

    const rescaled = (normMag - LOOK_DEADZONE) / (1 - LOOK_DEADZONE);
    const curve = Math.pow(rescaled, 1.35);
    const nx = (kx / clampedDist) * curve;
    const ny = (ky / clampedDist) * curve;
    onLookInputRef.current?.(-nx * MAX_YAW_RATE, -ny * MAX_PITCH_RATE);
  };

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (lookPointerIdRef.current !== null) return;

    lookPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    if (lookKnobElRef.current) {
      lookKnobElRef.current.style.transition = 'none';
    }
    setLookActive(true);
    updateLookFromClient(e.currentTarget, e.clientX, e.clientY);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerIdRef.current) return;
    e.stopPropagation();
    updateLookFromClient(e.currentTarget, e.clientX, e.clientY);
  };

  const handleLookRelease = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerIdRef.current) return;
    e.stopPropagation();
    resetLookJoystickVisualAndInput();
    setLookActive(false);
  };

  const handleJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (!isRidingPhoenix) {
      const now = performance.now();
      if (lastJumpTapRef.current > 0 && now - lastJumpTapRef.current <= 340) {
        lastJumpTapRef.current = 0;
        onToggleFly();
      } else {
        lastJumpTapRef.current = now;
        onJumpPress();
      }
    }
    ascendPointerRef.current = e.pointerId;
    setIsAscending(true);
    onAscendChange(true);
  };

  const handleJumpRelease = (e: React.PointerEvent<HTMLButtonElement>, isLeave = false) => {
    e.stopPropagation();
    if (isLeave && e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      return;
    }
    if (ascendPointerRef.current === e.pointerId) {
      ascendPointerRef.current = null;
      setIsAscending(false);
      onAscendChange(false);
    }
  };

  const handleDescendDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    descendPointerRef.current = e.pointerId;
    setIsDescending(true);
    onDescendChange(true);
  };

  const handleDescendRelease = (e: React.PointerEvent<HTMLButtonElement>, isLeave = false) => {
    e.stopPropagation();
    if (isLeave && e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      return;
    }
    if (descendPointerRef.current === e.pointerId) {
      descendPointerRef.current = null;
      setIsDescending(false);
      onDescendChange(false);
    }
  };

  const handleResetTap = () => {
    if (confirmReset) {
      setConfirmReset(false);
      onResetEdits();
    } else {
      setConfirmReset(true);
    }
  };


  const handleEnterEditHud = () => {
    lastJumpTapRef.current = 0;
    resetJoystickVisualAndInput();
    setJoystickActive(false);
    resetLookJoystickVisualAndInput();
    setLookActive(false);
    if (ascendPointerRef.current !== null) {
      ascendPointerRef.current = null;
      setIsAscending(false);
      onAscendChangeRef.current(false);
    }
    if (descendPointerRef.current !== null) {
      descendPointerRef.current = null;
      setIsDescending(false);
      onDescendChangeRef.current(false);
    }
    setConfirmReset(false);
    setPickerOpen(false);
    setSelectedControl(null);
    setEditHud(true);
  };

  const handleExitEditHud = () => {
    dragStateRef.current = null;
    saveHudLayouts(layoutsRef.current);
    setSelectedControl(null);
    setEditHud(false);
  };

  const handleResetHudLayout = () => {
    dragStateRef.current = null;
    const fallback = orientationKey === 'landscape' ? DEFAULT_LANDSCAPE_LAYOUT : DEFAULT_PORTRAIT_LAYOUT;
    const resetCopy = sanitizeHudLayout(null, fallback);
    const nextLayouts: SavedHudLayouts = {
      ...layoutsRef.current,
      [orientationKey]: resetCopy,
    };
    layoutsRef.current = nextLayouts;
    setLayouts(nextLayouts);
    saveHudLayouts(nextLayouts);
  };

  const handleControlScaleDelta = (delta: number | 'reset') => {
    if (!selectedControl) return;
    const currentLayout = layoutsRef.current[orientationKey];
    const currentScale = currentLayout[selectedControl].scale;
    const nextScale =
      delta === 'reset'
        ? 1
        : roundTwo(clampNumber(currentScale + delta, MIN_SCALE, MAX_SCALE));
    const nextLayouts: SavedHudLayouts = {
      ...layoutsRef.current,
      [orientationKey]: {
        ...currentLayout,
        [selectedControl]: {
          ...currentLayout[selectedControl],
          scale: nextScale,
        },
      },
    };
    layoutsRef.current = nextLayouts;
    setLayouts(nextLayouts);
    saveHudLayouts(nextLayouts);
  };

  const handleToggleLookVisible = () => {
    const currentLayout = layoutsRef.current[orientationKey];
    const nextLayouts: SavedHudLayouts = {
      ...layoutsRef.current,
      [orientationKey]: {
        ...currentLayout,
        look: {
          ...currentLayout.look,
          visible: !currentLayout.look.visible,
        },
      },
    };
    layoutsRef.current = nextLayouts;
    setLayouts(nextLayouts);
    saveHudLayouts(nextLayouts);
  };

  const handleEditControlDown = (e: React.PointerEvent<HTMLDivElement>, id: HudControlId) => {
    if (!editHud) return;
    e.stopPropagation();
    e.preventDefault();
    setSelectedControl(id);

    const rootRect = hudRootRef.current?.getBoundingClientRect();
    const containerWidth = rootRect && rootRect.width > 0 ? rootRect.width : window.innerWidth || 390;
    const containerHeight = rootRect && rootRect.height > 0 ? rootRect.height : window.innerHeight || 844;
    const currentPlacement = layoutsRef.current[orientationKey][id];

    dragStateRef.current = {
      id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: currentPlacement.x,
      startY: currentPlacement.y,
      containerWidth,
      containerHeight,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
  };

  const handleEditControlMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editHud) return;
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();

    const dxPct = ((e.clientX - drag.startClientX) / drag.containerWidth) * 100;
    const dyPct = ((e.clientY - drag.startClientY) / drag.containerHeight) * 100;
    const nextX = roundTwo(clampNumber(drag.startX + dxPct, MIN_X_PCT, MAX_X_PCT));
    const nextY = roundTwo(clampNumber(drag.startY + dyPct, MIN_Y_PCT, MAX_Y_PCT));

    setLayouts((prev) => {
      const orientLayout = prev[orientationKey];
      const nextLayouts: SavedHudLayouts = {
        ...prev,
        [orientationKey]: {
          ...orientLayout,
          [drag.id]: {
            ...orientLayout[drag.id],
            x: nextX,
            y: nextY,
          },
        },
      };
      layoutsRef.current = nextLayouts;
      return nextLayouts;
    });
  };

  const handleEditControlUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editHud) return;
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragStateRef.current = null;
    saveHudLayouts(layoutsRef.current);
  };

  const getEditWrapperStyle = (
    id: HudControlId,
    placement: ControlPlacement,
    borderRadius: number | string,
    extraOpacity = 1
  ): React.CSSProperties => {
    const isSelected = selectedControl === id;
    return {
      position: 'absolute',
      left: `${placement.x}%`,
      top: `${placement.y}%`,
      transform: `translate(-50%, -50%) scale(${placement.scale})`,
      transformOrigin: 'center center',
      padding: editHud ? 6 : 0,
      borderRadius: editHud ? borderRadius : undefined,
      border: editHud ? (isSelected ? '2px solid #ffff55' : '2px dashed #55ffff') : 'none',
      backgroundColor: editHud
        ? isSelected
          ? 'rgba(255, 255, 85, 0.14)'
          : 'rgba(24, 24, 28, 0.35)'
        : 'transparent',
      boxShadow: editHud
        ? isSelected
          ? '0 0 0 2px #000000'
          : '0 0 0 1px rgba(0, 0, 0, 0.75)'
        : 'none',
      opacity: editHud ? extraOpacity : 1,
      pointerEvents: editHud ? 'auto' : 'none',
      touchAction: 'none',
      cursor: editHud ? 'grab' : 'default',
      zIndex: editHud && isSelected ? 24 : 20,
    };
  };

  const renderEditPillLabel = (id: HudControlId, label: string, suffix?: string) => {
    if (!editHud) return null;
    const isSelected = selectedControl === id;
    return (
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: -14,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '2px 7px',
          borderRadius: 0,
          backgroundColor: isSelected ? '#ffff55' : '#2a2a2e',
          border: MC_BORDER,
          color: isSelected ? '#000000' : '#55ffff',
          fontFamily: MC_FONT,
          fontSize: 10.5,
          fontWeight: 800,
          letterSpacing: '0.03em',
          lineHeight: 1.2,
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
          textShadow: isSelected ? 'none' : MC_TEXT_SHADOW_SM,
        }}
      >
        {label}
        {suffix ? ` · ${suffix}` : ''}
      </div>
    );
  };

  const actionBtnBase: React.CSSProperties = {
    width: 52,
    height: 52,
    borderRadius: 2,
    border: MC_BORDER,
    boxShadow: `${MC_BEVEL_SHADOW}, 0 3px 8px rgba(0, 0, 0, 0.5)`,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    fontFamily: MC_FONT,
    textShadow: MC_TEXT_SHADOW_SM,
    touchAction: 'none',
    userSelect: 'none',
    WebkitUserSelect: 'none',
  };

  const mcTopStoneBtn: React.CSSProperties = {
    minWidth: 44,
    height: 44,
    borderRadius: 2,
    border: MC_BORDER,
    backgroundColor: MC_DARK_STONE_BG,
    boxShadow: `${MC_BEVEL_SHADOW}, 0 3px 8px rgba(0, 0, 0, 0.45)`,
    color: '#ffffff',
    fontFamily: MC_FONT,
    fontSize: 12,
    fontWeight: 800,
    letterSpacing: '0.03em',
    textShadow: MC_TEXT_SHADOW,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    cursor: 'pointer',
    touchAction: 'manipulation',
  };

  const selectedPlacement = selectedControl ? activeLayout[selectedControl] : null;
  const selectedLabel =
    selectedControl === 'move' ? 'Move' : selectedControl === 'look' ? 'Look' : 'Actions';

  const matchingHotbarIdx = hotbarSlots.findIndex((b) => b.type === selectedBlock);
  const effectiveHotbar: CreativeBlockDef[] =
    matchingHotbarIdx !== -1
      ? hotbarSlots
      : (() => {
          const selectedDef = ALL_CREATIVE_BLOCKS.find((b) => b.type === selectedBlock);
          if (!selectedDef) return hotbarSlots;
          const next = [...hotbarSlots];
          next[activeSlotIdx] = selectedDef;
          return next;
        })();

  const handleHotbarSlotSelect = (block: CreativeBlockDef, idx: number) => {
    setActiveSlotIdx(idx);
    setHotbarSlots(effectiveHotbar);
    onSelectBlock(block.type);
  };

  const handleCreativeBlockSelect = (block: CreativeBlockDef) => {
    const existingIdx = effectiveHotbar.findIndex((slot) => slot.type === block.type);
    if (existingIdx !== -1) {
      setActiveSlotIdx(existingIdx);
      setHotbarSlots(effectiveHotbar);
    } else {
      const next = [...effectiveHotbar];
      next[activeSlotIdx] = block;
      setHotbarSlots(next);
    }
    onSelectBlock(block.type);
    setPickerOpen(false);
  };

  // Vitality -> 5..10 full Minecraft hearts (10..20 half-hearts) & XP bar fill
  const clampedVitality = clampNumber(vitalityRatio, 0, 1);
  const filledHalfHearts = Math.round(clampedVitality * 10) + 10;
  const xpFillPct = Math.max(10, Math.round(clampedVitality * 100));
  const displayLevel = Math.max(1, Math.round(phoenixLevel));
  const showStatusBars = !editHud && !pickerOpen && !isVeryShortViewport;

  return (
    <div
      ref={hudRootRef}
      role="region"
      aria-label="First-person Minecraft controls"
      onPointerDown={(e) => {
        if (!editHud) return;
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          setSelectedControl(null);
        }
      }}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 20,
        pointerEvents: editHud ? 'auto' : 'none',
        backgroundColor: editHud ? 'rgba(6, 9, 15, 0.36)' : 'transparent',
        fontFamily: MC_FONT,
        userSelect: 'none',
        WebkitUserSelect: 'none',
        overflow: 'hidden',
        transition: 'background-color 140ms ease',
      }}
    >
      {/* 1. Classic Minecraft Center Crosshair (16x16 crisp white + with 1px black pixel outline) */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: 16,
          height: 16,
          transform: 'translate(-50%, -50%)',
          pointerEvents: 'none',
        }}
      >
        <MinecraftCrosshairSvg />
      </div>

      {/* 2. Top Bar: Minecraft Pixel Locator / Boss-Style Compass Bar + Fly Toast + Open Building Action Button */}
      {!editHud && (() => {
        const headingDeg = (((-playerYaw * 180) / Math.PI) % 360 + 360) % 360;
        const compassTop = isLandscape
          ? 'calc(14px + env(safe-area-inset-top, 0px))'
          : 'calc(66px + env(safe-area-inset-top, 0px))';
        return (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: compassTop,
              left: '50%',
              transform: 'translateX(-50%)',
              width: isLandscape ? 'min(260px, 44vw)' : 'min(272px, 72vw)',
              height: 30,
              borderRadius: 0,
              backgroundColor: 'rgba(24, 24, 28, 0.86)',
              border: MC_BORDER,
              boxShadow: `${MC_BEVEL_SHADOW}, 0 3px 10px rgba(0, 0, 0, 0.55)`,
              overflow: 'hidden',
              pointerEvents: 'none',
              zIndex: 26,
            }}
          >
            {/* Pixel center bearing marker */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 6,
                height: 5,
                backgroundColor: '#ffaa00',
                borderLeft: '1px solid #000000',
                borderRight: '1px solid #000000',
                borderBottom: '1px solid #000000',
                zIndex: 3,
              }}
            />

            {/* Masked sliding ribbon for pixel cardinals & square building markers */}
            <div
              style={{
                position: 'relative',
                width: '100%',
                height: '100%',
                maskImage: 'linear-gradient(90deg, transparent 0%, #000 10%, #000 90%, transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(90deg, transparent 0%, #000 10%, #000 90%, transparent 100%)',
              }}
            >
              {/* Sliding pixel cardinal ticks */}
              {COMPASS_CARDINALS.map((c) => {
                const delta = normalizeAngleDeltaDeg(c.deg, headingDeg);
                if (Math.abs(delta) > COMPASS_HALF_FOV_DEG + 8) return null;
                const leftPct = 50 + (delta / COMPASS_HALF_FOV_DEG) * 50;
                const isNorth = c.label === 'N';
                return (
                  <span
                    key={c.label}
                    style={{
                      position: 'absolute',
                      left: `${leftPct.toFixed(2)}%`,
                      top: 3,
                      transform: 'translateX(-50%)',
                      fontSize: c.major ? 10 : 8.5,
                      fontWeight: 800,
                      letterSpacing: '0.04em',
                      lineHeight: 1,
                      color: isNorth
                        ? '#ffff55'
                        : c.major
                          ? '#ffffff'
                          : '#a0a0a8',
                      fontFamily: MC_FONT,
                      textShadow: MC_TEXT_SHADOW_SM,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {c.label}
                  </span>
                );
              })}

              {/* Crisp square colored building markers positioned by real relative bearing */}
              {COMPASS_LANDMARKS.map((lm) => {
                const dx = lm.x - playerX;
                const dz = lm.z - playerZ;
                const dist = Math.hypot(dx, dz);
                if (dist < 0.8) return null;
                const bearingDeg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
                const delta = normalizeAngleDeltaDeg(bearingDeg, headingDeg);
                if (Math.abs(delta) > COMPASS_HALF_FOV_DEG + 6) return null;
                const leftPct = 50 + (delta / COMPASS_HALF_FOV_DEG) * 50;
                const isNearby = nearbyBuilding === lm.id;
                return (
                  <span
                    key={lm.id}
                    style={{
                      position: 'absolute',
                      left: `${leftPct.toFixed(2)}%`,
                      bottom: 2,
                      transform: 'translateX(-50%)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span
                      style={{
                        width: isNearby ? 7 : 6,
                        height: isNearby ? 7 : 6,
                        borderRadius: 0,
                        backgroundColor: lm.color,
                        border: '1px solid #000000',
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontSize: 8.5,
                        fontWeight: 800,
                        lineHeight: 1,
                        fontFamily: MC_FONT,
                        color: isNearby ? '#ffff55' : '#e5e7eb',
                        textShadow: MC_TEXT_SHADOW_SM,
                      }}
                    >
                      {lm.label}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        );
      })()}

      {!editHud && (phoenixState === 'descending' || isRidingPhoenix) && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'absolute',
            top: isLandscape
              ? 'calc(50px + env(safe-area-inset-top, 0px))'
              : 'calc(102px + env(safe-area-inset-top, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '5px 12px',
            borderRadius: 0,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            backgroundColor: isRidingPhoenix ? 'rgba(84, 28, 18, 0.9)' : 'rgba(66, 38, 16, 0.9)',
            border: MC_BORDER,
            boxShadow: `${MC_BEVEL_SHADOW}, 0 0 0 1px ${isRidingPhoenix ? '#f97316' : '#f59e0b'}, 0 3px 10px rgba(0, 0, 0, 0.55)`,
            color: isRidingPhoenix ? '#fde047' : '#fed7aa',
            fontFamily: MC_FONT,
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: '0.04em',
            lineHeight: 1.2,
            textShadow: MC_TEXT_SHADOW,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            zIndex: 29,
          }}
        >
          <Flame
            size={14}
            aria-hidden="true"
            style={{ color: '#fb923c', filter: 'drop-shadow(1px 1px 0 #000000)' }}
          />
          <span>{isRidingPhoenix ? 'RIDING PHOENIX' : 'Phoenix incoming...'}</span>
        </div>
      )}

      {!editHud && flyBanner !== null && !isRidingPhoenix && phoenixState !== 'descending' && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'absolute',
            top: isLandscape
              ? 'calc(50px + env(safe-area-inset-top, 0px))'
              : 'calc(102px + env(safe-area-inset-top, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '5px 12px',
            borderRadius: 0,
            backgroundColor: MC_DARK_STONE_BG,
            border: MC_BORDER,
            boxShadow: `${MC_BEVEL_SHADOW}, 0 3px 10px rgba(0, 0, 0, 0.5)`,
            color: flyBanner === 'on' ? '#55ffff' : '#d4d4d8',
            fontFamily: MC_FONT,
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: '0.04em',
            lineHeight: 1.2,
            textShadow: MC_TEXT_SHADOW,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            zIndex: 28,
          }}
        >
          {flyBanner === 'on' ? 'FLY MODE: ON' : 'FLY MODE: OFF'}
        </div>
      )}

      {/* Authentic Minecraft Rideable Phoenix Action Buttons ([F] Whistle / [E] Ride / [E] Dismount) */}
      {!editHud && !pickerOpen && (() => {
        const baseBottom = showStatusBars
          ? isLandscape
            ? 'calc(90px + env(safe-area-inset-bottom, 0px))'
            : 'calc(92px + env(safe-area-inset-bottom, 0px))'
          : isLandscape
            ? 'calc(64px + env(safe-area-inset-bottom, 0px))'
            : 'calc(66px + env(safe-area-inset-bottom, 0px))';

        if (isRidingPhoenix && onDismountPhoenix) {
          return (
            <button
              id="btn-fps-dismount-phoenix"
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onDismountPhoenix}
              aria-label="Dismount Phoenix (or press E)"
              title="Dismount Phoenix (E)"
              style={{
                position: 'absolute',
                bottom: baseBottom,
                left: '50%',
                transform: 'translateX(-50%)',
                minHeight: 44,
                height: 44,
                padding: isLandscape ? '0 16px' : '0 14px',
                borderRadius: 0,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                backgroundColor: 'rgba(116, 46, 28, 0.94)',
                border: MC_BORDER,
                boxShadow:
                  'inset 2px 2px 0 rgba(255, 200, 120, 0.48), inset -2px -2px 0 rgba(0, 0, 0, 0.58), 0 0 0 1px #f97316, 0 4px 12px rgba(0, 0, 0, 0.65)',
                color: '#ffffff',
                fontFamily: MC_FONT,
                fontSize: isLandscape ? 13 : 12,
                fontWeight: 800,
                letterSpacing: '0.02em',
                lineHeight: 1,
                textShadow: MC_TEXT_SHADOW,
                whiteSpace: 'nowrap',
                pointerEvents: 'auto',
                touchAction: 'manipulation',
                cursor: 'pointer',
                zIndex: 32,
              }}
            >
              <span
                style={{
                  padding: '2px 5px',
                  backgroundColor: '#1f1f23',
                  border: '1px solid #000000',
                  color: '#fde047',
                  fontSize: 10.5,
                  fontWeight: 800,
                  lineHeight: 1,
                  textShadow: MC_TEXT_SHADOW_SM,
                }}
              >
                [E]
              </span>
              <span>Dismount</span>
            </button>
          );
        }

        if (canMountPhoenix && onMountPhoenix) {
          return (
            <button
              id="btn-fps-mount-phoenix"
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onMountPhoenix}
              aria-label="Ride Phoenix (or press E)"
              title="Ride Phoenix (E)"
              style={{
                position: 'absolute',
                bottom: baseBottom,
                left: '50%',
                transform: 'translateX(-50%)',
                minHeight: 44,
                height: 44,
                padding: isLandscape ? '0 16px' : '0 13px',
                borderRadius: 0,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                backgroundColor: 'rgba(148, 36, 24, 0.95)',
                border: MC_BORDER,
                boxShadow:
                  'inset 2px 2px 0 rgba(255, 224, 130, 0.56), inset -2px -2px 0 rgba(0, 0, 0, 0.58), 0 0 0 1px #f59e0b, 0 4px 14px rgba(0, 0, 0, 0.7)',
                color: '#fffbeb',
                fontFamily: MC_FONT,
                fontSize: isLandscape ? 13 : 12,
                fontWeight: 800,
                letterSpacing: '0.02em',
                lineHeight: 1,
                textShadow: MC_TEXT_SHADOW,
                whiteSpace: 'nowrap',
                pointerEvents: 'auto',
                touchAction: 'manipulation',
                cursor: 'pointer',
                zIndex: 32,
              }}
            >
              <Flame
                size={16}
                aria-hidden="true"
                style={{ color: '#fde047', filter: 'drop-shadow(1px 1px 0 #000000)' }}
              />
              <span
                style={{
                  padding: '2px 5px',
                  backgroundColor: '#1f1f23',
                  border: '1px solid #000000',
                  color: '#fde047',
                  fontSize: 10.5,
                  fontWeight: 800,
                  lineHeight: 1,
                  textShadow: MC_TEXT_SHADOW_SM,
                }}
              >
                [E]
              </span>
              <span>Ride Phoenix</span>
            </button>
          );
        }

        if (canWhistlePhoenix && onWhistlePhoenix) {
          const hasBuildingBelow = Boolean(nearbyBuilding && onOpenBuilding);
          const whistleBottom = hasBuildingBelow
            ? showStatusBars
              ? isLandscape
                ? 'calc(140px + env(safe-area-inset-bottom, 0px))'
                : 'calc(144px + env(safe-area-inset-bottom, 0px))'
              : isLandscape
                ? 'calc(114px + env(safe-area-inset-bottom, 0px))'
                : 'calc(118px + env(safe-area-inset-bottom, 0px))'
            : baseBottom;

          return (
            <button
              id="btn-fps-whistle-phoenix"
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onWhistlePhoenix}
              aria-label="Whistle Phoenix (or press F)"
              title="Whistle Phoenix (F)"
              style={{
                position: 'absolute',
                bottom: whistleBottom,
                left: '50%',
                transform: 'translateX(-50%)',
                minHeight: 44,
                height: 44,
                padding: isLandscape ? '0 16px' : '0 13px',
                borderRadius: 0,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 7,
                backgroundColor: 'rgba(136, 78, 22, 0.94)',
                border: MC_BORDER,
                boxShadow:
                  'inset 2px 2px 0 rgba(255, 236, 150, 0.56), inset -2px -2px 0 rgba(0, 0, 0, 0.56), 0 0 0 1px #fbbf24, 0 4px 12px rgba(0, 0, 0, 0.65)',
                color: '#fffbeb',
                fontFamily: MC_FONT,
                fontSize: isLandscape ? 13 : 12,
                fontWeight: 800,
                letterSpacing: '0.02em',
                lineHeight: 1,
                textShadow: MC_TEXT_SHADOW,
                whiteSpace: 'nowrap',
                pointerEvents: 'auto',
                touchAction: 'manipulation',
                cursor: 'pointer',
                zIndex: 32,
              }}
            >
              <Flame
                size={16}
                aria-hidden="true"
                style={{ color: '#fbbf24', filter: 'drop-shadow(1px 1px 0 #000000)' }}
              />
              <span
                style={{
                  padding: '2px 5px',
                  backgroundColor: '#1f1f23',
                  border: '1px solid #000000',
                  color: '#fde047',
                  fontSize: 10.5,
                  fontWeight: 800,
                  lineHeight: 1,
                  textShadow: MC_TEXT_SHADOW_SM,
                }}
              >
                [F]
              </span>
              <span>Whistle Phoenix</span>
            </button>
          );
        }

        return null;
      })()}

      {/* Authentic Minecraft Open <Building> Action Button (centered cleanly above Hearts/XP & Hotbar) */}
      {!editHud && !pickerOpen && !isRidingPhoenix && !canMountPhoenix && nearbyBuilding && onOpenBuilding && (() => {
        const meta = BUILDING_HUD_META[nearbyBuilding];
        const BuildingIcon = meta.icon;
        const bottomOffset = showStatusBars
          ? isLandscape
            ? 'calc(90px + env(safe-area-inset-bottom, 0px))'
            : 'calc(92px + env(safe-area-inset-bottom, 0px))'
          : isLandscape
            ? 'calc(64px + env(safe-area-inset-bottom, 0px))'
            : 'calc(66px + env(safe-area-inset-bottom, 0px))';
        return (
          <button
            id="btn-fps-open-building"
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleOpenNearbyBuilding}
            aria-label={`Open ${meta.shortName} (or press E)`}
            title={`Open ${meta.shortName} (E)`}
            style={{
              position: 'absolute',
              bottom: bottomOffset,
              left: '50%',
              transform: 'translateX(-50%)',
              minHeight: 44,
              height: 44,
              padding: isLandscape ? '0 16px' : '0 12px',
              borderRadius: 0,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              backgroundColor: 'rgba(92, 92, 98, 0.94)',
              border: MC_BORDER,
              boxShadow: `inset 2px 2px 0 rgba(255, 232, 138, 0.52), inset -2px -2px 0 rgba(0, 0, 0, 0.55), 0 0 0 1px ${meta.accent}, 0 4px 12px rgba(0, 0, 0, 0.65)`,
              color: '#ffffff',
              fontFamily: MC_FONT,
              fontSize: isLandscape ? 13 : 12,
              fontWeight: 800,
              letterSpacing: '0.02em',
              lineHeight: 1,
              textShadow: MC_TEXT_SHADOW,
              whiteSpace: 'nowrap',
              pointerEvents: 'auto',
              touchAction: 'manipulation',
              cursor: 'pointer',
              zIndex: 31,
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: meta.accent,
                filter: 'drop-shadow(1px 1px 0 #000000)',
              }}
            >
              <BuildingIcon size={16} aria-hidden={true} />
            </span>
            <span
              style={{
                padding: '2px 5px',
                backgroundColor: '#1f1f23',
                border: '1px solid #000000',
                color: '#ffff55',
                fontSize: 10.5,
                fontWeight: 800,
                lineHeight: 1,
                textShadow: MC_TEXT_SHADOW_SM,
              }}
            >
              [E]
            </span>
            <span>Open {meta.shortName}</span>
          </button>
        );
      })()}

      {editHud ? (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: isLandscape
              ? 'calc(10px + env(safe-area-inset-top, 0px))'
              : 'calc(14px + env(safe-area-inset-top, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: 'calc(100vw - 20px)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '6px 8px 6px 12px',
            borderRadius: 0,
            backgroundColor: MC_GUI_BG,
            border: MC_BORDER,
            boxShadow: `${MC_BEVEL_SHADOW}, 0 8px 20px rgba(0, 0, 0, 0.65)`,
            pointerEvents: 'auto',
            touchAction: 'manipulation',
            zIndex: 30,
          }}
        >
          <span
            style={{
              fontFamily: MC_FONT,
              fontSize: 11.5,
              fontWeight: 800,
              color: '#ffff55',
              textShadow: MC_TEXT_SHADOW_SM,
              letterSpacing: '0.02em',
              textAlign: 'center',
              lineHeight: 1.25,
            }}
          >
            Drag controls · Tap to resize
          </span>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={handleResetHudLayout}
              aria-label="Reset HUD layout for current orientation"
              style={{
                height: 36,
                padding: '0 12px',
                borderRadius: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontFamily: MC_FONT,
                fontSize: 12,
                fontWeight: 800,
                backgroundColor: MC_STONE_BG,
                border: MC_BORDER,
                boxShadow: MC_BEVEL_SHADOW,
                color: '#ffffff',
                textShadow: MC_TEXT_SHADOW_SM,
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={handleExitEditHud}
              aria-label="Done editing HUD layout"
              style={{
                height: 44,
                minHeight: 44,
                minWidth: 44,
                padding: '0 14px',
                borderRadius: 0,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                fontFamily: MC_FONT,
                fontSize: 12.5,
                fontWeight: 800,
                backgroundColor: 'rgba(60, 133, 39, 0.94)',
                border: MC_BORDER,
                boxShadow: MC_BEVEL_SHADOW,
                color: '#ffffff',
                textShadow: MC_TEXT_SHADOW_SM,
                cursor: 'pointer',
              }}
            >
              <Check size={15} aria-hidden="true" />
              <span>Done</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Top-Left Minecraft Stone Buttons: Exit + Fly */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              top: isLandscape
                ? 'calc(14px + env(safe-area-inset-top, 0px))'
                : 'calc(16px + env(safe-area-inset-top, 0px))',
              left: isLandscape
                ? 'calc(16px + env(safe-area-inset-left, 0px))'
                : 'max(12px, calc(10px + env(safe-area-inset-left, 0px)))',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              pointerEvents: 'auto',
              touchAction: 'manipulation',
              zIndex: 30,
            }}
          >
            <button
              type="button"
              onClick={onExit}
              aria-label="Exit first-person mode"
              title="Exit"
              style={{
                ...mcTopStoneBtn,
                padding: '0 10px',
              }}
            >
              <X size={16} aria-hidden="true" />
              <span>Exit</span>
            </button>

            <button
              type="button"
              onClick={onToggleFly}
              aria-label={flyMode ? 'Disable fly mode' : 'Enable fly mode'}
              aria-pressed={flyMode}
              title={flyMode ? 'Fly ON (tap to disable)' : 'Fly OFF (tap to enable)'}
              style={{
                ...mcTopStoneBtn,
                padding: '0 10px',
                backgroundColor: flyMode ? 'rgba(26, 98, 114, 0.92)' : MC_DARK_STONE_BG,
                color: flyMode ? '#55ffff' : '#e5e7eb',
                boxShadow: flyMode
                  ? 'inset 2px 2px 0 rgba(165, 243, 252, 0.4), inset -2px -2px 0 rgba(0, 0, 0, 0.55), 0 3px 8px rgba(0, 0, 0, 0.45)'
                  : mcTopStoneBtn.boxShadow,
              }}
            >
              <ArrowUp size={15} aria-hidden="true" />
              <span>Fly</span>
            </button>
          </div>

          {/* Top-Right Minecraft Stone Buttons: Reset (if edited) + Edit HUD */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              top: isLandscape
                ? 'calc(14px + env(safe-area-inset-top, 0px))'
                : 'calc(16px + env(safe-area-inset-top, 0px))',
              right: isLandscape
                ? 'calc(16px + env(safe-area-inset-right, 0px))'
                : 'max(12px, calc(10px + env(safe-area-inset-right, 0px)))',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              pointerEvents: 'auto',
              touchAction: 'manipulation',
              zIndex: 30,
            }}
          >
            {editCount > 0 && (
              <button
                type="button"
                onClick={handleResetTap}
                aria-label={
                  confirmReset ? 'Confirm reset all placed or broken blocks' : 'Reset block edits'
                }
                title={confirmReset ? 'Tap again to reset edits' : 'Reset edits'}
                style={{
                  ...mcTopStoneBtn,
                  padding: confirmReset ? '0 10px' : 0,
                  width: confirmReset ? 'auto' : 44,
                  backgroundColor: confirmReset ? 'rgba(153, 27, 27, 0.94)' : MC_DARK_STONE_BG,
                  color: confirmReset ? '#fecaca' : '#e5e7eb',
                }}
              >
                <RotateCcw size={confirmReset ? 14 : 16} aria-hidden="true" />
                {confirmReset && <span>Sure?</span>}
              </button>
            )}

            <button
              type="button"
              onClick={handleEnterEditHud}
              aria-label="Customize HUD layout"
              aria-pressed={editHud}
              title="Customize HUD"
              style={{
                ...mcTopStoneBtn,
                width: isLandscape ? 'auto' : 44,
                padding: isLandscape ? '0 10px' : 0,
              }}
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
              {isLandscape && <span>HUD</span>}
            </button>
          </div>
        </>
      )}

      {/* 3. 360° Analog Virtual Move Pad (Minecraft PE translucent pixel-square bevel) */}
      <div
        role={editHud ? 'group' : undefined}
        aria-label={editHud ? 'Move control layout' : undefined}
        onPointerDown={editHud ? (e) => handleEditControlDown(e, 'move') : undefined}
        onPointerMove={editHud ? handleEditControlMove : undefined}
        onPointerUp={editHud ? handleEditControlUp : undefined}
        onPointerCancel={editHud ? handleEditControlUp : undefined}
        onLostPointerCapture={editHud ? handleEditControlUp : undefined}
        style={getEditWrapperStyle('move', activeLayout.move, 2)}
      >
        {renderEditPillLabel('move', 'Move')}
        <div
          role="slider"
          aria-label="Move analog joystick"
          aria-valuetext={joystickActive ? 'Moving' : 'Centered'}
          onPointerDown={editHud ? undefined : handleJoystickDown}
          onPointerMove={editHud ? undefined : handleJoystickMove}
          onPointerUp={editHud ? undefined : handleJoystickRelease}
          onPointerCancel={editHud ? undefined : handleJoystickRelease}
          onLostPointerCapture={editHud ? undefined : handleJoystickRelease}
          style={{
            position: 'relative',
            width: JOYSTICK_SIZE,
            height: JOYSTICK_SIZE,
            borderRadius: 2,
            backgroundColor: joystickActive
              ? 'rgba(46, 46, 52, 0.7)'
              : 'rgba(36, 36, 40, 0.56)',
            border: '2px solid rgba(0, 0, 0, 0.72)',
            boxShadow: joystickActive
              ? 'inset 2px 2px 0 rgba(255, 255, 255, 0.3), inset -2px -2px 0 rgba(0, 0, 0, 0.52), 0 4px 12px rgba(0, 0, 0, 0.5)'
              : 'inset 2px 2px 0 rgba(255, 255, 255, 0.2), inset -2px -2px 0 rgba(0, 0, 0, 0.45), 0 3px 10px rgba(0, 0, 0, 0.42)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: editHud ? 'none' : 'auto',
            touchAction: 'none',
            userSelect: 'none',
            WebkitUserSelect: 'none',
            transition: 'background-color 120ms ease, box-shadow 120ms ease',
          }}
        >
          {/* Subtle inner pixel travel guide square */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              width: JOYSTICK_MAX_R * 2,
              height: JOYSTICK_MAX_R * 2,
              borderRadius: 0,
              border: '1px solid rgba(255, 255, 255, 0.12)',
              pointerEvents: 'none',
            }}
          />
          {/* Pixel directional markers (N / S / W / E) */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 6,
              left: '50%',
              width: 8,
              height: 4,
              marginLeft: -4,
              backgroundColor: 'rgba(255, 255, 255, 0.36)',
              border: '1px solid rgba(0, 0, 0, 0.6)',
              pointerEvents: 'none',
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              bottom: 6,
              left: '50%',
              width: 8,
              height: 4,
              marginLeft: -4,
              backgroundColor: 'rgba(255, 255, 255, 0.36)',
              border: '1px solid rgba(0, 0, 0, 0.6)',
              pointerEvents: 'none',
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 6,
              top: '50%',
              width: 4,
              height: 8,
              marginTop: -4,
              backgroundColor: 'rgba(255, 255, 255, 0.36)',
              border: '1px solid rgba(0, 0, 0, 0.6)',
              pointerEvents: 'none',
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: 6,
              top: '50%',
              width: 4,
              height: 8,
              marginTop: -4,
              backgroundColor: 'rgba(255, 255, 255, 0.36)',
              border: '1px solid rgba(0, 0, 0, 0.6)',
              pointerEvents: 'none',
            }}
          />

          {/* Tactile beveled 52x52 Minecraft stone thumb square */}
          <div
            ref={knobElRef}
            aria-hidden="true"
            style={{
              width: KNOB_SIZE,
              height: KNOB_SIZE,
              borderRadius: 2,
              backgroundColor: joystickActive
                ? 'rgba(132, 132, 138, 0.9)'
                : 'rgba(94, 94, 100, 0.8)',
              border: MC_BORDER,
              boxShadow: `${MC_BEVEL_SHADOW}, 0 3px 8px rgba(0, 0, 0, 0.6)`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              willChange: 'transform',
            }}
          >
            <div
              style={{
                width: 10,
                height: 10,
                borderRadius: 0,
                backgroundColor: joystickActive ? '#ffaa00' : 'rgba(255, 255, 255, 0.38)',
                border: '1px solid #000000',
                transition: 'background-color 120ms ease',
              }}
            />
          </div>
        </div>
      </div>

      {/* 3b. 360° Analog Look Pad (Minecraft PE translucent pixel-square bevel, pointerId-isolated) */}
      {(editHud || activeLayout.look.visible) && (
        <div
          role={editHud ? 'group' : undefined}
          aria-label={editHud ? 'Look control layout' : undefined}
          onPointerDown={editHud ? (e) => handleEditControlDown(e, 'look') : undefined}
          onPointerMove={editHud ? handleEditControlMove : undefined}
          onPointerUp={editHud ? handleEditControlUp : undefined}
          onPointerCancel={editHud ? handleEditControlUp : undefined}
          onLostPointerCapture={editHud ? handleEditControlUp : undefined}
          style={getEditWrapperStyle(
            'look',
            activeLayout.look,
            2,
            activeLayout.look.visible ? 1 : 0.42
          )}
        >
          {renderEditPillLabel('look', 'Look', activeLayout.look.visible ? undefined : 'Hidden')}
          <div
            role="slider"
            aria-label="Look analog joystick"
            aria-valuetext={lookActive ? 'Looking' : 'Centered'}
            onPointerDown={editHud ? undefined : handleLookDown}
            onPointerMove={editHud ? undefined : handleLookMove}
            onPointerUp={editHud ? undefined : handleLookRelease}
            onPointerCancel={editHud ? undefined : handleLookRelease}
            onLostPointerCapture={editHud ? undefined : handleLookRelease}
            style={{
              position: 'relative',
              width: LOOK_JOYSTICK_SIZE,
              height: LOOK_JOYSTICK_SIZE,
              borderRadius: 2,
              backgroundColor: lookActive
                ? 'rgba(34, 62, 74, 0.72)'
                : 'rgba(36, 36, 40, 0.56)',
              border: '2px solid rgba(0, 0, 0, 0.72)',
              boxShadow: lookActive
                ? 'inset 2px 2px 0 rgba(165, 243, 252, 0.35), inset -2px -2px 0 rgba(0, 0, 0, 0.52), 0 4px 12px rgba(0, 0, 0, 0.5)'
                : 'inset 2px 2px 0 rgba(255, 255, 255, 0.2), inset -2px -2px 0 rgba(0, 0, 0, 0.45), 0 3px 10px rgba(0, 0, 0, 0.42)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: editHud ? 'none' : 'auto',
              touchAction: 'none',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              transition: 'background-color 120ms ease, box-shadow 120ms ease',
            }}
          >
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                width: LOOK_MAX_R * 2,
                height: LOOK_MAX_R * 2,
                borderRadius: 0,
                border: '1px solid rgba(255, 255, 255, 0.12)',
                pointerEvents: 'none',
              }}
            />
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 6,
                left: '50%',
                width: 6,
                height: 4,
                marginLeft: -3,
                backgroundColor: 'rgba(255, 255, 255, 0.34)',
                border: '1px solid rgba(0, 0, 0, 0.6)',
                pointerEvents: 'none',
              }}
            />
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                bottom: 6,
                left: '50%',
                width: 6,
                height: 4,
                marginLeft: -3,
                backgroundColor: 'rgba(255, 255, 255, 0.34)',
                border: '1px solid rgba(0, 0, 0, 0.6)',
                pointerEvents: 'none',
              }}
            />
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 6,
                top: '50%',
                width: 4,
                height: 6,
                marginTop: -3,
                backgroundColor: 'rgba(255, 255, 255, 0.34)',
                border: '1px solid rgba(0, 0, 0, 0.6)',
                pointerEvents: 'none',
              }}
            />
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                right: 6,
                top: '50%',
                width: 4,
                height: 6,
                marginTop: -3,
                backgroundColor: 'rgba(255, 255, 255, 0.34)',
                border: '1px solid rgba(0, 0, 0, 0.6)',
                pointerEvents: 'none',
              }}
            />

            <div
              ref={lookKnobElRef}
              aria-hidden="true"
              style={{
                width: LOOK_KNOB_SIZE,
                height: LOOK_KNOB_SIZE,
                borderRadius: 2,
                backgroundColor: lookActive
                  ? 'rgba(84, 134, 148, 0.9)'
                  : 'rgba(94, 94, 100, 0.8)',
                border: MC_BORDER,
                boxShadow: `${MC_BEVEL_SHADOW}, 0 3px 8px rgba(0, 0, 0, 0.6)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                willChange: 'transform',
              }}
            >
              <div
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 0,
                  backgroundColor: lookActive ? '#55ffff' : 'rgba(255, 255, 255, 0.38)',
                  border: '1px solid #000000',
                  transition: 'background-color 120ms ease',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* 4. Action Cluster (Break, Place, Jump/Up + Fly Down — Minecraft PE square stone buttons) */}
      <div
        role={editHud ? 'group' : undefined}
        aria-label={editHud ? 'Actions control layout' : undefined}
        onPointerDown={editHud ? (e) => handleEditControlDown(e, 'actions') : undefined}
        onPointerMove={editHud ? handleEditControlMove : undefined}
        onPointerUp={editHud ? handleEditControlUp : undefined}
        onPointerCancel={editHud ? handleEditControlUp : undefined}
        onLostPointerCapture={editHud ? handleEditControlUp : undefined}
        style={getEditWrapperStyle('actions', activeLayout.actions, 2)}
      >
        {renderEditPillLabel('actions', 'Actions')}
        <div
          onPointerDown={editHud ? undefined : (e) => e.stopPropagation()}
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            gap: 8,
            pointerEvents: editHud ? 'none' : 'auto',
            touchAction: 'none',
          }}
        >
          {!isRidingPhoenix && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                disabled={!hasTarget}
                aria-label="Break targeted block"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  if (hasTarget) onBreak();
                }}
                onClick={(e) => {
                  if (e.detail === 0 && hasTarget) onBreak();
                }}
                style={{
                  ...actionBtnBase,
                  backgroundColor: hasTarget ? 'rgba(132, 42, 46, 0.88)' : MC_DARK_STONE_BG,
                  color: hasTarget ? '#fecaca' : '#71717a',
                  opacity: hasTarget ? 1 : 0.48,
                }}
              >
                <Pickaxe
                  size={18}
                  aria-hidden="true"
                  style={{ filter: 'drop-shadow(1px 1px 0 #000000)' }}
                />
                <span style={{ fontSize: 9.5, fontWeight: 800, lineHeight: 1 }}>Break</span>
              </button>

              <button
                type="button"
                disabled={!hasTarget}
                aria-label="Place selected block"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  if (hasTarget) onPlace();
                }}
                onClick={(e) => {
                  if (e.detail === 0 && hasTarget) onPlace();
                }}
                style={{
                  ...actionBtnBase,
                  backgroundColor: hasTarget ? 'rgba(42, 112, 54, 0.88)' : MC_DARK_STONE_BG,
                  color: hasTarget ? '#bbf7d0' : '#71717a',
                  opacity: hasTarget ? 1 : 0.48,
                }}
              >
                <Box
                  size={18}
                  aria-hidden="true"
                  style={{ filter: 'drop-shadow(1px 1px 0 #000000)' }}
                />
                <span style={{ fontSize: 9.5, fontWeight: 800, lineHeight: 1 }}>Place</span>
              </button>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              type="button"
              aria-label={
                isRidingPhoenix
                  ? 'Climb higher on Phoenix'
                  : flyMode
                    ? 'Fly up (double-tap to toggle fly)'
                    : 'Jump (double-tap to fly)'
              }
              onPointerDown={handleJumpDown}
              onPointerUp={(e) => handleJumpRelease(e)}
              onPointerCancel={(e) => handleJumpRelease(e)}
              onPointerLeave={(e) => handleJumpRelease(e, true)}
              style={{
                ...actionBtnBase,
                width: isRidingPhoenix ? 60 : actionBtnBase.width,
                height: isRidingPhoenix ? 54 : actionBtnBase.height,
                backgroundColor: isRidingPhoenix
                  ? isAscending
                    ? 'rgba(194, 82, 22, 0.96)'
                    : 'rgba(146, 54, 18, 0.92)'
                  : isAscending
                    ? flyMode
                      ? 'rgba(34, 120, 140, 0.94)'
                      : MC_DARK_STONE_ACTIVE_BG
                    : flyMode
                      ? 'rgba(26, 86, 102, 0.88)'
                      : MC_DARK_STONE_BG,
                boxShadow: isAscending
                  ? `${MC_BEVEL_PRESSED}, 0 2px 6px rgba(0, 0, 0, 0.5)`
                  : isRidingPhoenix
                    ? `${MC_BEVEL_SHADOW}, 0 0 0 1px #f59e0b, 0 3px 10px rgba(0, 0, 0, 0.55)`
                    : actionBtnBase.boxShadow,
                color: isRidingPhoenix ? '#fde047' : flyMode ? '#55ffff' : '#ffffff',
              }}
            >
              <ArrowUp
                size={isRidingPhoenix ? 20 : 18}
                aria-hidden="true"
                style={{ filter: 'drop-shadow(1px 1px 0 #000000)' }}
              />
              <span style={{ fontSize: isRidingPhoenix ? 10 : 9.5, fontWeight: 800, lineHeight: 1 }}>
                {isRidingPhoenix || flyMode ? 'Up' : 'Jump'}
              </span>
            </button>

            {(flyMode || isRidingPhoenix) && (
              <button
                type="button"
                aria-label={isRidingPhoenix ? 'Dive lower on Phoenix' : 'Fly down'}
                onPointerDown={handleDescendDown}
                onPointerUp={(e) => handleDescendRelease(e)}
                onPointerCancel={(e) => handleDescendRelease(e)}
                onPointerLeave={(e) => handleDescendRelease(e, true)}
                style={{
                  ...actionBtnBase,
                  width: isRidingPhoenix ? 60 : actionBtnBase.width,
                  height: isRidingPhoenix ? 54 : 46,
                  backgroundColor: isRidingPhoenix
                    ? isDescending
                      ? 'rgba(194, 82, 22, 0.96)'
                      : 'rgba(146, 54, 18, 0.92)'
                    : isDescending
                      ? 'rgba(34, 120, 140, 0.94)'
                      : 'rgba(26, 86, 102, 0.88)',
                  boxShadow: isDescending
                    ? `${MC_BEVEL_PRESSED}, 0 2px 6px rgba(0, 0, 0, 0.5)`
                    : isRidingPhoenix
                      ? `${MC_BEVEL_SHADOW}, 0 0 0 1px #f59e0b, 0 3px 10px rgba(0, 0, 0, 0.55)`
                      : actionBtnBase.boxShadow,
                  color: isRidingPhoenix ? '#fde047' : '#55ffff',
                }}
              >
                <ArrowDown
                  size={isRidingPhoenix ? 20 : 17}
                  aria-hidden="true"
                  style={{ filter: 'drop-shadow(1px 1px 0 #000000)' }}
                />
                <span style={{ fontSize: isRidingPhoenix ? 10 : 9.5, fontWeight: 800, lineHeight: 1 }}>
                  Down
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4b. Edit Mode Bottom Floating Resize / Visibility Bar (Minecraft GUI style) */}
      {editHud && selectedControl && selectedPlacement && (
        <div
          role="toolbar"
          aria-label={`${selectedLabel} size and visibility controls`}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            left: '50%',
            bottom: isLandscape
              ? 'calc(64px + env(safe-area-inset-bottom, 0px))'
              : 'calc(68px + env(safe-area-inset-bottom, 0px))',
            transform: 'translateX(-50%)',
            maxWidth: 'calc(100vw - 16px)',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: 4,
            borderRadius: 0,
            backgroundColor: MC_GUI_BG,
            border: MC_BORDER,
            boxShadow: `${MC_BEVEL_SHADOW}, 0 6px 18px rgba(0, 0, 0, 0.65)`,
            pointerEvents: 'auto',
            touchAction: 'manipulation',
            zIndex: 30,
          }}
        >
          <span
            style={{
              padding: '0 8px',
              fontFamily: MC_FONT,
              fontSize: 11.5,
              fontWeight: 800,
              color: '#ffff55',
              textShadow: MC_TEXT_SHADOW_SM,
              whiteSpace: 'nowrap',
            }}
          >
            {selectedLabel}
          </span>

          <button
            type="button"
            onClick={() => handleControlScaleDelta(-SCALE_STEP)}
            disabled={selectedPlacement.scale <= MIN_SCALE}
            aria-label={`Decrease ${selectedLabel} size`}
            style={{
              height: 36,
              padding: '0 10px',
              borderRadius: 0,
              fontFamily: MC_FONT,
              fontSize: 12,
              fontWeight: 800,
              backgroundColor: MC_STONE_BG,
              border: MC_BORDER,
              boxShadow: MC_BEVEL_SHADOW,
              color: selectedPlacement.scale <= MIN_SCALE ? '#a1a1aa' : '#ffffff',
              textShadow: MC_TEXT_SHADOW_SM,
              opacity: selectedPlacement.scale <= MIN_SCALE ? 0.5 : 1,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            Size −
          </button>

          <button
            type="button"
            onClick={() => handleControlScaleDelta('reset')}
            aria-label={`Reset ${selectedLabel} size to 100%`}
            style={{
              height: 36,
              minWidth: 48,
              padding: '0 8px',
              borderRadius: 0,
              fontFamily: MC_FONT,
              fontSize: 11.5,
              fontWeight: 800,
              backgroundColor:
                selectedPlacement.scale === 1 ? 'rgba(26, 98, 114, 0.9)' : MC_DARK_STONE_BG,
              border: MC_BORDER,
              boxShadow: MC_BEVEL_SHADOW,
              color: selectedPlacement.scale === 1 ? '#55ffff' : '#e5e7eb',
              textShadow: MC_TEXT_SHADOW_SM,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            {Math.round(selectedPlacement.scale * 100)}%
          </button>

          <button
            type="button"
            onClick={() => handleControlScaleDelta(SCALE_STEP)}
            disabled={selectedPlacement.scale >= MAX_SCALE}
            aria-label={`Increase ${selectedLabel} size`}
            style={{
              height: 36,
              padding: '0 10px',
              borderRadius: 0,
              fontFamily: MC_FONT,
              fontSize: 12,
              fontWeight: 800,
              backgroundColor: MC_STONE_BG,
              border: MC_BORDER,
              boxShadow: MC_BEVEL_SHADOW,
              color: selectedPlacement.scale >= MAX_SCALE ? '#a1a1aa' : '#ffffff',
              textShadow: MC_TEXT_SHADOW_SM,
              opacity: selectedPlacement.scale >= MAX_SCALE ? 0.5 : 1,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            Size +
          </button>

          {selectedControl === 'look' && (
            <button
              type="button"
              onClick={handleToggleLookVisible}
              aria-pressed={activeLayout.look.visible}
              aria-label={activeLayout.look.visible ? 'Hide Look joystick' : 'Show Look joystick'}
              style={{
                height: 36,
                padding: '0 10px',
                borderRadius: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontFamily: MC_FONT,
                fontSize: 12,
                fontWeight: 800,
                backgroundColor: activeLayout.look.visible
                  ? 'rgba(26, 98, 114, 0.9)'
                  : 'rgba(132, 42, 46, 0.9)',
                border: MC_BORDER,
                boxShadow: MC_BEVEL_SHADOW,
                color: activeLayout.look.visible ? '#55ffff' : '#fecaca',
                textShadow: MC_TEXT_SHADOW_SM,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {activeLayout.look.visible ? (
                <>
                  <Eye size={13} aria-hidden="true" />
                  <span>Show</span>
                </>
              ) : (
                <>
                  <EyeOff size={13} aria-hidden="true" />
                  <span>Hide</span>
                </>
              )}
            </button>
          )}
        </div>
      )}

      {/* 5. Authentic Minecraft Creative Inventory Modal (All 18 Blocks) */}
      {!editHud && pickerOpen && (
        <>
          <div
            aria-hidden="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              setPickerOpen(false);
            }}
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: 'rgba(0, 0, 0, 0.45)',
              pointerEvents: 'auto',
              zIndex: 25,
            }}
          />

          <div
            id="mc-creative-block-picker"
            role="dialog"
            aria-label="All 18 creative blocks"
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              left: '50%',
              bottom: isLandscape
                ? 'calc(66px + env(safe-area-inset-bottom, 0px))'
                : 'calc(70px + env(safe-area-inset-bottom, 0px))',
              transform: 'translateX(-50%)',
              width: isLandscape
                ? 'min(584px, calc(100vw - 24px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)))'
                : 'min(374px, calc(100vw - 16px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)))',
              maxHeight:
                'calc(100vh - 88px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))',
              overflowY: 'auto',
              overflowX: 'hidden',
              boxSizing: 'border-box',
              padding: isLandscape ? '10px 12px 12px' : '9px 9px 11px',
              borderRadius: 0,
              backgroundColor: MC_GUI_BG,
              border: MC_BORDER,
              boxShadow:
                'inset 3px 3px 0 rgba(255, 255, 255, 0.24), inset -3px -3px 0 rgba(0, 0, 0, 0.6), 0 14px 36px rgba(0, 0, 0, 0.78)',
              pointerEvents: 'auto',
              touchAction: 'manipulation',
              zIndex: 28,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: isLandscape ? 8 : 7,
                padding: '0 2px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span
                  style={{
                    fontFamily: MC_FONT,
                    fontSize: 12.5,
                    fontWeight: 800,
                    color: '#ffffff',
                    textShadow: MC_TEXT_SHADOW,
                    letterSpacing: '0.03em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Creative Inventory
                </span>
                <span
                  style={{
                    fontFamily: MC_FONT,
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: '#a1a1aa',
                    textShadow: MC_TEXT_SHADOW_SM,
                    whiteSpace: 'nowrap',
                  }}
                >
                  18 Blocks · Slot {activeSlotIdx + 1}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close creative block picker"
                style={{
                  minWidth: 44,
                  height: 34,
                  padding: '0 8px',
                  borderRadius: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: MC_STONE_BG,
                  border: MC_BORDER,
                  boxShadow: MC_BEVEL_SHADOW,
                  color: '#ffffff',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isLandscape
                  ? 'repeat(9, minmax(0, 1fr))'
                  : 'repeat(6, minmax(0, 1fr))',
                gap: isLandscape ? 5 : 4,
              }}
            >
              {ALL_CREATIVE_BLOCKS.map((b) => {
                const isSelected = selectedBlock === b.type;
                return (
                  <button
                    key={b.type}
                    type="button"
                    onClick={() => handleCreativeBlockSelect(b)}
                    aria-label={b.label}
                    aria-pressed={isSelected}
                    title={b.label}
                    style={{
                      width: '100%',
                      minHeight: isLandscape ? 52 : 54,
                      padding: '5px 2px 4px',
                      borderRadius: 0,
                      backgroundColor: isSelected ? 'rgba(72, 72, 80, 0.95)' : '#18181b',
                      border: isSelected ? '2px solid #ffffff' : '1px solid #48484f',
                      boxShadow: isSelected
                        ? '0 0 0 1px #000000, inset 0 0 0 1px rgba(255, 255, 85, 0.45)'
                        : MC_SLOT_RECESS,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 3,
                      minWidth: 0,
                      cursor: 'pointer',
                    }}
                  >
                    <img
                      src={`${import.meta.env.BASE_URL}textures/mc/${b.textureFile}`}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      style={{
                        width: 24,
                        height: 24,
                        objectFit: 'cover',
                        borderRadius: 0,
                        imageRendering: 'pixelated',
                        display: 'block',
                        pointerEvents: 'none',
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontFamily: MC_FONT,
                        fontSize: 9.5,
                        fontWeight: 800,
                        lineHeight: 1.05,
                        color: isSelected ? '#ffff55' : '#e4e4e7',
                        textShadow: MC_TEXT_SHADOW_SM,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {b.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* 5b. Authentic Minecraft Hearts & Green XP Bar (compact, pointer-events: none, right above Hotbar) */}
      {showStatusBars && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: isLandscape
              ? 'calc(60px + env(safe-area-inset-bottom, 0px))'
              : 'calc(62px + env(safe-area-inset-bottom, 0px))',
            transform: 'translateX(-50%)',
            width: isLandscape
              ? 'min(426px, calc(100vw - 24px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)))'
              : 'min(372px, calc(100vw - 16px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)))',
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
            pointerEvents: 'none',
            zIndex: 27,
          }}
        >
          {/* Hearts row (left) + Centered green XP level number */}
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              height: isLandscape ? 13 : 12,
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
              {Array.from({ length: 10 }, (_, idx) => {
                const heartThreshold = (idx + 1) * 2;
                const state: 'full' | 'half' | 'empty' =
                  filledHalfHearts >= heartThreshold
                    ? 'full'
                    : filledHalfHearts === heartThreshold - 1
                      ? 'half'
                      : 'empty';
                return (
                  <MinecraftHeartSvg
                    key={idx}
                    state={state}
                    size={isLandscape ? 12 : 11}
                  />
                );
              })}
            </div>

            {/* Iconic Minecraft Green XP Level Number centered directly above XP bar */}
            <span
              style={{
                position: 'absolute',
                left: '50%',
                bottom: -2,
                transform: 'translateX(-50%)',
                fontFamily: MC_FONT,
                fontSize: 13,
                fontWeight: 900,
                lineHeight: 1,
                color: '#80ff20',
                textShadow: MC_OUTLINE_SHADOW,
                letterSpacing: '0.02em',
              }}
            >
              {displayLevel}
            </span>
          </div>

          {/* Classic Minecraft Green XP Bar (6px tall, #1b1b1b track, 18 pixel tick notches) */}
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: 6,
              backgroundColor: '#1b1b1b',
              border: '1px solid #000000',
              boxSizing: 'border-box',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: `${xpFillPct}%`,
                background:
                  'linear-gradient(180deg, #80ff20 0%, #80ff20 65%, #4ea812 65%, #4ea812 100%)',
                transition: 'width 240ms ease',
              }}
            />
            {/* 18 crisp 1px pixel tick notches */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundImage:
                  'repeating-linear-gradient(90deg, transparent 0, transparent calc(100% / 18 - 1px), rgba(0, 0, 0, 0.72) calc(100% / 18 - 1px), rgba(0, 0, 0, 0.72) calc(100% / 18))',
              }}
            />
          </div>
        </div>
      )}

      {/* 6. Authentic Minecraft Hotbar (10 Recessed Stone Slots + Creative Inventory '...' Slot) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        role="toolbar"
        aria-label="Block hotbar"
        style={{
          position: 'absolute',
          left: '50%',
          bottom: isLandscape
            ? 'calc(8px + env(safe-area-inset-bottom, 0px))'
            : 'calc(10px + env(safe-area-inset-bottom, 0px))',
          transform: 'translateX(-50%)',
          maxWidth:
            'calc(100vw - 12px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px))',
          boxSizing: 'border-box',
          overflowX: 'auto',
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          padding: 3,
          borderRadius: 0,
          backgroundColor: 'rgba(26, 26, 30, 0.88)',
          border: MC_BORDER,
          boxShadow:
            'inset 2px 2px 0 rgba(255, 255, 255, 0.22), inset -2px -2px 0 rgba(0, 0, 0, 0.6), 0 4px 14px rgba(0, 0, 0, 0.65)',
          opacity: editHud ? 0.55 : 1,
          pointerEvents: editHud ? 'none' : 'auto',
          touchAction: 'pan-x',
          scrollbarWidth: 'none',
          zIndex: 29,
        }}
      >
        {effectiveHotbar.map((b, idx) => {
          const isSelected = selectedBlock === b.type;
          return (
            <button
              key={`${b.type}-${idx}`}
              type="button"
              onClick={() => handleHotbarSlotSelect(b, idx)}
              aria-label={b.label}
              aria-pressed={isSelected}
              title={b.label}
              style={{
                position: 'relative',
                width: isLandscape ? 36 : 30,
                height: isLandscape ? 38 : 38,
                flexShrink: 0,
                padding: isSelected ? 2 : 3,
                borderRadius: 0,
                backgroundColor: isSelected ? 'rgba(64, 64, 72, 0.92)' : MC_SLOT_BG,
                border: isSelected ? '3px solid #ffffff' : '1px solid #55555d',
                boxShadow: isSelected
                  ? '0 0 0 1px #000000, inset 0 0 0 1px rgba(0, 0, 0, 0.55)'
                  : MC_SLOT_RECESS,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: isSelected ? 2 : 1,
                cursor: 'pointer',
              }}
            >
              <img
                src={`${import.meta.env.BASE_URL}textures/mc/${b.textureFile}`}
                alt={b.label}
                draggable={false}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  borderRadius: 0,
                  imageRendering: 'pixelated',
                  display: 'block',
                  pointerEvents: 'none',
                }}
              />
            </button>
          );
        })}

        <button
          type="button"
          disabled={editHud}
          onClick={() => setPickerOpen((prev) => !prev)}
          aria-label="Toggle all 18 blocks picker"
          aria-expanded={!editHud && pickerOpen}
          aria-controls="mc-creative-block-picker"
          title="All Blocks"
          style={{
            minWidth: 44,
            minHeight: 44,
            height: 44,
            flexShrink: 0,
            padding: '0 4px',
            borderRadius: 0,
            backgroundColor: pickerOpen ? 'rgba(130, 102, 34, 0.94)' : MC_DARK_STONE_BG,
            border: pickerOpen ? '2px solid #ffff55' : '1px solid #55555d',
            boxShadow: pickerOpen ? '0 0 0 1px #000000' : MC_BEVEL_SHADOW,
            color: pickerOpen ? '#ffff55' : '#e4e4e7',
            fontFamily: MC_FONT,
            textShadow: MC_TEXT_SHADOW_SM,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
            cursor: 'pointer',
          }}
        >
          <LayoutGrid size={15} aria-hidden="true" />
          <span style={{ fontSize: 9.5, fontWeight: 800, lineHeight: 1 }}>...</span>
        </button>
      </div>
    </div>
  );
};
