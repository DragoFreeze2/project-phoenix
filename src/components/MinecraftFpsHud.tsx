import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Box,
  BrainCircuit,
  Building2,
  Check,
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
  X,
} from 'lucide-react';
import {
  HOTBAR_BLOCKS,
  MC_GRID_OFFSETS,
  VOXEL_SIZE,
  type EditableBlockType,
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
  neural: { shortName: 'AI Lab', icon: BrainCircuit, accent: '#3b82f6' },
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
    id: 'neural',
    label: 'AI',
    x: MC_GRID_OFFSETS.neural[0] * VOXEL_SIZE,
    z: MC_GRID_OFFSETS.neural[2] * VOXEL_SIZE,
    color: '#3b82f6',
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

const OBSIDIAN_BG = 'rgba(11, 14, 22, 0.92)';
const OBSIDIAN_ACTIVE_BG = 'rgba(30, 38, 56, 0.96)';
const HAIRLINE_BORDER = '1px solid rgba(255, 255, 255, 0.14)';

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
}) => {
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
    if (!nearbyBuilding || !onOpenBuilding || editHud || pickerOpen) return;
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
  }, [nearbyBuilding, onOpenBuilding, editHud, pickerOpen, handleOpenNearbyBuilding]);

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
    const now = performance.now();
    if (lastJumpTapRef.current > 0 && now - lastJumpTapRef.current <= 340) {
      lastJumpTapRef.current = 0;
      onToggleFly();
    } else {
      lastJumpTapRef.current = now;
      onJumpPress();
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
      border: editHud ? '2px dashed #38bdf8' : 'none',
      backgroundColor: editHud
        ? isSelected
          ? 'rgba(56, 189, 248, 0.12)'
          : 'rgba(11, 14, 22, 0.25)'
        : 'transparent',
      boxShadow: editHud
        ? isSelected
          ? '0 0 0 2px rgba(56, 189, 248, 0.28), 0 0 20px rgba(56, 189, 248, 0.36)'
          : '0 0 12px rgba(56, 189, 248, 0.2)'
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
          top: -12,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '2px 8px',
          borderRadius: 999,
          backgroundColor: isSelected ? '#38bdf8' : '#0b0e16',
          border: '1px solid #38bdf8',
          color: isSelected ? '#0b0e16' : '#7dd3fc',
          fontSize: 10.5,
          fontWeight: 700,
          letterSpacing: '0.02em',
          lineHeight: 1.2,
          whiteSpace: 'nowrap',
          pointerEvents: 'none',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.65)',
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
    borderRadius: 12,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    boxShadow: '0 6px 16px rgba(0, 0, 0, 0.5)',
    touchAction: 'none',
    userSelect: 'none',
    WebkitUserSelect: 'none',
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
        backgroundColor: editHud ? 'rgba(6, 9, 15, 0.3)' : 'transparent',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        overflow: 'hidden',
        transition: 'background-color 140ms ease',
      }}
    >
      {/* 1. Center Crosshair (16x16 crisp white +) */}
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
          filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.9))',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 7,
            top: 0,
            width: 2,
            height: 16,
            backgroundColor: '#ffffff',
            borderRadius: 1,
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 7,
            width: 16,
            height: 2,
            backgroundColor: '#ffffff',
            borderRadius: 1,
          }}
        />
      </div>

      {/* 2. Top Bar: Skyrim/Zelda OLED Compass Strip + Fly ON/OFF Pill + Nearby Building 1-Tap Open Pill */}
      {!editHud && (() => {
        const headingDeg = (((-playerYaw * 180) / Math.PI) % 360 + 360) % 360;
        const compassTop = isLandscape
          ? 'calc(14px + env(safe-area-inset-top, 0px))'
          : 'calc(64px + env(safe-area-inset-top, 0px))';
        return (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: compassTop,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 'min(260px, 62vw)',
              height: 30,
              borderRadius: 999,
              backgroundColor: 'rgba(5, 7, 12, 0.84)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              boxShadow: '0 4px 14px rgba(0, 0, 0, 0.5)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              overflow: 'hidden',
              pointerEvents: 'none',
              zIndex: 26,
            }}
          >
            {/* Center bearing caret */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 0,
                height: 0,
                borderLeft: '3.5px solid transparent',
                borderRight: '3.5px solid transparent',
                borderTop: '4.5px solid #fbbf24',
                zIndex: 3,
              }}
            />

            {/* Masked sliding ribbon for cardinals & building pins */}
            <div
              style={{
                position: 'relative',
                width: '100%',
                height: '100%',
                maskImage: 'linear-gradient(90deg, transparent 0%, #000 13%, #000 87%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, #000 13%, #000 87%, transparent 100%)',
              }}
            >
              {/* Sliding cardinal ticks */}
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
                      fontSize: c.major ? 9.5 : 8,
                      fontWeight: c.major ? 800 : 600,
                      letterSpacing: '0.04em',
                      lineHeight: 1,
                      color: isNorth
                        ? '#fbbf24'
                        : c.major
                          ? 'rgba(241, 245, 249, 0.88)'
                          : 'rgba(148, 163, 184, 0.65)',
                      fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {c.label}
                  </span>
                );
              })}

              {/* Colored building pins positioned by real relative bearing */}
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
                      bottom: 3,
                      transform: 'translateX(-50%)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 2.5,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span
                      style={{
                        width: isNearby ? 6 : 5,
                        height: isNearby ? 6 : 5,
                        borderRadius: '50%',
                        backgroundColor: lm.color,
                        boxShadow: `0 0 ${isNearby ? 7 : 4}px ${lm.color}`,
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontSize: 8,
                        fontWeight: isNearby ? 800 : 700,
                        lineHeight: 1,
                        letterSpacing: '0.01em',
                        color: isNearby ? '#ffffff' : 'rgba(226, 232, 240, 0.82)',
                        textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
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

      {!editHud && flyBanner !== null && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'absolute',
            top: isLandscape
              ? 'calc(48px + env(safe-area-inset-top, 0px))'
              : 'calc(100px + env(safe-area-inset-top, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '6px 14px',
            borderRadius: 999,
            backgroundColor: 'rgba(11, 14, 22, 0.88)',
            border:
              flyBanner === 'on'
                ? '1px solid rgba(34, 211, 238, 0.45)'
                : '1px solid rgba(255, 255, 255, 0.14)',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
            color: flyBanner === 'on' ? '#22d3ee' : '#94a3b8',
            fontSize: 11.5,
            fontWeight: 700,
            letterSpacing: '0.03em',
            lineHeight: 1.2,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            zIndex: 28,
          }}
        >
          {flyBanner === 'on' ? 'Fly ON' : 'Fly OFF'}
        </div>
      )}

      {!editHud && nearbyBuilding && onOpenBuilding && (() => {
        const meta = BUILDING_HUD_META[nearbyBuilding];
        const BuildingIcon = meta.icon;
        const topOffset = isLandscape
          ? flyBanner !== null
            ? 'calc(80px + env(safe-area-inset-top, 0px))'
            : 'calc(50px + env(safe-area-inset-top, 0px))'
          : flyBanner !== null
            ? 'calc(132px + env(safe-area-inset-top, 0px))'
            : 'calc(100px + env(safe-area-inset-top, 0px))';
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
              top: topOffset,
              left: '50%',
              transform: 'translateX(-50%)',
              minHeight: 44,
              height: 44,
              padding: '0 18px',
              borderRadius: 999,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              backgroundColor: OBSIDIAN_BG,
              border: `1.5px solid ${meta.accent}`,
              boxShadow: `0 8px 24px rgba(0, 0, 0, 0.55), 0 0 18px ${meta.accent}38`,
              color: '#f8fafc',
              fontSize: 13.5,
              fontWeight: 700,
              letterSpacing: '0.015em',
              lineHeight: 1,
              whiteSpace: 'nowrap',
              pointerEvents: 'auto',
              touchAction: 'manipulation',
              cursor: 'pointer',
              zIndex: 30,
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: meta.accent,
              }}
            >
              <BuildingIcon size={16} aria-hidden={true} />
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
            borderRadius: isLandscape ? 999 : 18,
            backgroundColor: OBSIDIAN_BG,
            border: '1px solid rgba(56, 189, 248, 0.42)',
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.6)',
            pointerEvents: 'auto',
            touchAction: 'manipulation',
            zIndex: 30,
          }}
        >
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              color: '#e2e8f0',
              letterSpacing: '0.01em',
              textAlign: 'center',
              lineHeight: 1.25,
            }}
          >
            Drag controls to position · Tap a control to resize
          </span>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={handleResetHudLayout}
              aria-label="Reset HUD layout for current orientation"
              style={{
                height: 36,
                padding: '0 12px',
                borderRadius: 999,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 12,
                fontWeight: 700,
                backgroundColor: '#151a27',
                border: HAIRLINE_BORDER,
                color: '#cbd5e1',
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
                padding: '0 16px',
                borderRadius: 999,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                fontSize: 12.5,
                fontWeight: 700,
                backgroundColor: 'rgba(16, 185, 129, 0.24)',
                border: '1px solid rgba(16, 185, 129, 0.65)',
                color: '#6ee7b7',
              }}
            >
              <Check size={15} aria-hidden="true" />
              <span>Done</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: isLandscape
              ? 'calc(14px + env(safe-area-inset-top, 0px))'
              : 'calc(18px + env(safe-area-inset-top, 0px))',
            right: isLandscape
              ? 'calc(16px + env(safe-area-inset-right, 0px))'
              : 'max(14px, calc(12px + env(safe-area-inset-right, 0px)))',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            pointerEvents: 'auto',
            touchAction: 'manipulation',
            zIndex: 30,
          }}
        >
          {editCount > 0 && (
            <button
              type="button"
              onClick={handleResetTap}
              aria-label={confirmReset ? 'Confirm reset all placed or broken blocks' : 'Reset block edits'}
              title={confirmReset ? 'Tap again to reset edits' : 'Reset edits'}
              style={
                confirmReset
                  ? {
                      height: 42,
                      padding: '0 13px',
                      borderRadius: 999,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                      fontSize: 12,
                      fontWeight: 700,
                      backgroundColor: 'rgba(244, 63, 94, 0.24)',
                      border: '1px solid rgba(244, 63, 94, 0.6)',
                      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
                      color: '#fda4af',
                    }
                  : {
                      width: 42,
                      height: 42,
                      padding: 0,
                      borderRadius: '50%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: 'rgba(11, 14, 22, 0.86)',
                      border: HAIRLINE_BORDER,
                      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
                      color: '#e2e8f0',
                    }
              }
            >
              <RotateCcw size={confirmReset ? 14 : 17} aria-hidden="true" />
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
              width: 42,
              height: 42,
              padding: 0,
              borderRadius: '50%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(11, 14, 22, 0.86)',
              border: HAIRLINE_BORDER,
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
              color: '#e2e8f0',
            }}
          >
            <SlidersHorizontal size={17} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onExit}
            aria-label="Exit first-person mode"
            title="Exit"
            style={{
              width: 42,
              height: 42,
              padding: 0,
              borderRadius: '50%',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(11, 14, 22, 0.86)',
              border: HAIRLINE_BORDER,
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
              color: '#f8fafc',
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 3. 360° Analog Virtual Move Joystick */}
      <div
        role={editHud ? 'group' : undefined}
        aria-label={editHud ? 'Move control layout' : undefined}
        onPointerDown={editHud ? (e) => handleEditControlDown(e, 'move') : undefined}
        onPointerMove={editHud ? handleEditControlMove : undefined}
        onPointerUp={editHud ? handleEditControlUp : undefined}
        onPointerCancel={editHud ? handleEditControlUp : undefined}
        onLostPointerCapture={editHud ? handleEditControlUp : undefined}
        style={getEditWrapperStyle('move', activeLayout.move, '50%')}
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
            borderRadius: '50%',
            background:
              'radial-gradient(circle at 50% 50%, rgba(21, 26, 39, 0.78) 0%, rgba(11, 14, 22, 0.94) 100%)',
            border: joystickActive ? '1px solid rgba(255, 255, 255, 0.3)' : HAIRLINE_BORDER,
            boxShadow: joystickActive
              ? '0 10px 28px rgba(0, 0, 0, 0.62), inset 0 0 20px rgba(0, 0, 0, 0.5)'
              : '0 8px 24px rgba(0, 0, 0, 0.55), inset 0 0 18px rgba(0, 0, 0, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: editHud ? 'none' : 'auto',
            touchAction: 'none',
            userSelect: 'none',
            WebkitUserSelect: 'none',
            transition: 'border-color 120ms ease, box-shadow 120ms ease',
          }}
        >
        {/* Subtle inner travel guide ring */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            width: JOYSTICK_MAX_R * 2,
            height: JOYSTICK_MAX_R * 2,
            borderRadius: '50%',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            pointerEvents: 'none',
          }}
        />
        {/* Cardinal tick marks (N / S / W / E) */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 7,
            left: '50%',
            width: 2,
            height: 6,
            marginLeft: -1,
            borderRadius: 1,
            backgroundColor: 'rgba(255, 255, 255, 0.24)',
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            bottom: 7,
            left: '50%',
            width: 2,
            height: 6,
            marginLeft: -1,
            borderRadius: 1,
            backgroundColor: 'rgba(255, 255, 255, 0.24)',
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 7,
            top: '50%',
            width: 6,
            height: 2,
            marginTop: -1,
            borderRadius: 1,
            backgroundColor: 'rgba(255, 255, 255, 0.24)',
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 7,
            top: '50%',
            width: 6,
            height: 2,
            marginTop: -1,
            borderRadius: 1,
            backgroundColor: 'rgba(255, 255, 255, 0.24)',
            pointerEvents: 'none',
          }}
        />

        {/* Tactile glowing 52x52 inner thumb knob */}
        <div
          ref={knobElRef}
          aria-hidden="true"
          style={{
            width: KNOB_SIZE,
            height: KNOB_SIZE,
            borderRadius: '50%',
            background: joystickActive
              ? 'radial-gradient(circle at 38% 32%, #2a334a 0%, #151a27 78%, #0b0e16 100%)'
              : 'radial-gradient(circle at 38% 32%, #232a3e 0%, #151a27 80%, #0b0e16 100%)',
            border: joystickActive
              ? '1px solid rgba(255, 255, 255, 0.48)'
              : '1px solid rgba(255, 255, 255, 0.24)',
            boxShadow: joystickActive
              ? '0 6px 18px rgba(0, 0, 0, 0.72), 0 0 18px rgba(240, 136, 67, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.28)'
              : '0 4px 14px rgba(0, 0, 0, 0.65), 0 0 10px rgba(240, 136, 67, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        >
          <div
            style={{
              width: 12,
              height: 12,
              borderRadius: '50%',
              backgroundColor: joystickActive ? 'rgba(240, 136, 67, 0.9)' : 'rgba(255, 255, 255, 0.26)',
              boxShadow: joystickActive ? '0 0 10px rgba(240, 136, 67, 0.7)' : 'none',
              transition: 'background-color 120ms ease, box-shadow 120ms ease',
            }}
          />
        </div>
        </div>
      </div>

      {/* 3b. 360° Analog Look Joystick (112x112 ring + 48x48 knob, pointerId-isolated) */}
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
            '50%',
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
              borderRadius: '50%',
              background:
                'radial-gradient(circle at 50% 50%, rgba(21, 26, 39, 0.78) 0%, rgba(11, 14, 22, 0.94) 100%)',
              border: lookActive ? '1px solid rgba(56, 189, 248, 0.42)' : HAIRLINE_BORDER,
              boxShadow: lookActive
                ? '0 10px 28px rgba(0, 0, 0, 0.62), inset 0 0 20px rgba(0, 0, 0, 0.5)'
                : '0 8px 24px rgba(0, 0, 0, 0.55), inset 0 0 18px rgba(0, 0, 0, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: editHud ? 'none' : 'auto',
              touchAction: 'none',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              transition: 'border-color 120ms ease, box-shadow 120ms ease',
            }}
          >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            width: LOOK_MAX_R * 2,
            height: LOOK_MAX_R * 2,
            borderRadius: '50%',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 7,
            left: '50%',
            width: 2,
            height: 5,
            marginLeft: -1,
            borderRadius: 1,
            backgroundColor: 'rgba(255, 255, 255, 0.22)',
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            bottom: 7,
            left: '50%',
            width: 2,
            height: 5,
            marginLeft: -1,
            borderRadius: 1,
            backgroundColor: 'rgba(255, 255, 255, 0.22)',
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 7,
            top: '50%',
            width: 5,
            height: 2,
            marginTop: -1,
            borderRadius: 1,
            backgroundColor: 'rgba(255, 255, 255, 0.22)',
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: 7,
            top: '50%',
            width: 5,
            height: 2,
            marginTop: -1,
            borderRadius: 1,
            backgroundColor: 'rgba(255, 255, 255, 0.22)',
            pointerEvents: 'none',
          }}
        />

        <div
          ref={lookKnobElRef}
          aria-hidden="true"
          style={{
            width: LOOK_KNOB_SIZE,
            height: LOOK_KNOB_SIZE,
            borderRadius: '50%',
            background: lookActive
              ? 'radial-gradient(circle at 38% 32%, #2a334a 0%, #151a27 78%, #0b0e16 100%)'
              : 'radial-gradient(circle at 38% 32%, #232a3e 0%, #151a27 80%, #0b0e16 100%)',
            border: lookActive
              ? '1px solid rgba(56, 189, 248, 0.56)'
              : '1px solid rgba(255, 255, 255, 0.24)',
            boxShadow: lookActive
              ? '0 6px 18px rgba(0, 0, 0, 0.72), 0 0 18px rgba(34, 211, 238, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.28)'
              : '0 4px 14px rgba(0, 0, 0, 0.65), 0 0 10px rgba(34, 211, 238, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            willChange: 'transform',
          }}
        >
          <div
            style={{
              width: 11,
              height: 11,
              borderRadius: '50%',
              backgroundColor: lookActive ? 'rgba(34, 211, 238, 0.92)' : 'rgba(255, 255, 255, 0.26)',
              boxShadow: lookActive ? '0 0 10px rgba(34, 211, 238, 0.7)' : 'none',
              transition: 'background-color 120ms ease, box-shadow 120ms ease',
            }}
          />
        </div>
          </div>
        </div>
      )}

      {/* 4. Action Cluster (Break, Place, Jump/Up + Fly Down) */}
      <div
        role={editHud ? 'group' : undefined}
        aria-label={editHud ? 'Actions control layout' : undefined}
        onPointerDown={editHud ? (e) => handleEditControlDown(e, 'actions') : undefined}
        onPointerMove={editHud ? handleEditControlMove : undefined}
        onPointerUp={editHud ? handleEditControlUp : undefined}
        onPointerCancel={editHud ? handleEditControlUp : undefined}
        onLostPointerCapture={editHud ? handleEditControlUp : undefined}
        style={getEditWrapperStyle('actions', activeLayout.actions, 18)}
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
              backgroundColor: hasTarget ? 'rgba(244, 63, 94, 0.2)' : OBSIDIAN_BG,
              border: hasTarget ? '1px solid rgba(244, 63, 94, 0.52)' : HAIRLINE_BORDER,
              color: hasTarget ? '#fda4af' : '#64748b',
              opacity: hasTarget ? 1 : 0.42,
            }}
          >
            <Pickaxe size={18} aria-hidden="true" />
            <span style={{ fontSize: 9.5, fontWeight: 700, lineHeight: 1 }}>Break</span>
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
              backgroundColor: hasTarget ? 'rgba(16, 185, 129, 0.2)' : OBSIDIAN_BG,
              border: hasTarget ? '1px solid rgba(16, 185, 129, 0.52)' : HAIRLINE_BORDER,
              color: hasTarget ? '#6ee7b7' : '#64748b',
              opacity: hasTarget ? 1 : 0.42,
            }}
          >
            <Box size={18} aria-hidden="true" />
            <span style={{ fontSize: 9.5, fontWeight: 700, lineHeight: 1 }}>Place</span>
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            aria-label={flyMode ? 'Fly up (double-tap to toggle fly)' : 'Jump (double-tap to fly)'}
            onPointerDown={handleJumpDown}
            onPointerUp={(e) => handleJumpRelease(e)}
            onPointerCancel={(e) => handleJumpRelease(e)}
            onPointerLeave={(e) => handleJumpRelease(e, true)}
            style={{
              ...actionBtnBase,
              backgroundColor: isAscending
                ? flyMode
                  ? 'rgba(34, 211, 238, 0.28)'
                  : OBSIDIAN_ACTIVE_BG
                : flyMode
                  ? 'rgba(34, 211, 238, 0.14)'
                  : OBSIDIAN_BG,
              border: flyMode ? '1px solid rgba(34, 211, 238, 0.5)' : HAIRLINE_BORDER,
              color: flyMode ? '#67e8f9' : '#f8fafc',
            }}
          >
            <ArrowUp size={18} aria-hidden="true" />
            <span style={{ fontSize: 9.5, fontWeight: 700, lineHeight: 1 }}>
              {flyMode ? 'Up' : 'Jump'}
            </span>
          </button>

          {flyMode && (
            <button
              type="button"
              aria-label="Fly down"
              onPointerDown={handleDescendDown}
              onPointerUp={(e) => handleDescendRelease(e)}
              onPointerCancel={(e) => handleDescendRelease(e)}
              onPointerLeave={(e) => handleDescendRelease(e, true)}
              style={{
                ...actionBtnBase,
                height: 46,
                backgroundColor: isDescending ? 'rgba(34, 211, 238, 0.28)' : OBSIDIAN_BG,
                border: '1px solid rgba(34, 211, 238, 0.4)',
                color: '#67e8f9',
              }}
            >
              <ArrowDown size={17} aria-hidden="true" />
              <span style={{ fontSize: 9.5, fontWeight: 700, lineHeight: 1 }}>Down</span>
            </button>
          )}
        </div>
        </div>
      </div>

      {/* 4b. Edit Mode Bottom Floating Resize / Visibility Pill */}
      {editHud && selectedControl && selectedPlacement && (
        <div
          role="toolbar"
          aria-label={`${selectedLabel} size and visibility controls`}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            left: '50%',
            bottom: isLandscape
              ? 'calc(58px + env(safe-area-inset-bottom, 0px))'
              : 'calc(66px + env(safe-area-inset-bottom, 0px))',
            transform: 'translateX(-50%)',
            maxWidth: 'calc(100vw - 16px)',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: 4,
            borderRadius: 999,
            backgroundColor: OBSIDIAN_BG,
            border: '1px solid rgba(56, 189, 248, 0.45)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.65)',
            pointerEvents: 'auto',
            touchAction: 'manipulation',
            zIndex: 30,
          }}
        >
          <span
            style={{
              padding: '0 8px',
              fontSize: 11.5,
              fontWeight: 700,
              color: '#7dd3fc',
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
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              backgroundColor: '#151a27',
              border: HAIRLINE_BORDER,
              color: selectedPlacement.scale <= MIN_SCALE ? '#475569' : '#f8fafc',
              opacity: selectedPlacement.scale <= MIN_SCALE ? 0.55 : 1,
              whiteSpace: 'nowrap',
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
              minWidth: 46,
              padding: '0 8px',
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 700,
              backgroundColor:
                selectedPlacement.scale === 1 ? 'rgba(56, 189, 248, 0.16)' : '#151a27',
              border:
                selectedPlacement.scale === 1
                  ? '1px solid rgba(56, 189, 248, 0.5)'
                  : HAIRLINE_BORDER,
              color: selectedPlacement.scale === 1 ? '#7dd3fc' : '#e2e8f0',
              whiteSpace: 'nowrap',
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
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              backgroundColor: '#151a27',
              border: HAIRLINE_BORDER,
              color: selectedPlacement.scale >= MAX_SCALE ? '#475569' : '#f8fafc',
              opacity: selectedPlacement.scale >= MAX_SCALE ? 0.55 : 1,
              whiteSpace: 'nowrap',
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
                borderRadius: 999,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 12,
                fontWeight: 700,
                backgroundColor: activeLayout.look.visible
                  ? 'rgba(56, 189, 248, 0.16)'
                  : 'rgba(244, 63, 94, 0.18)',
                border: activeLayout.look.visible
                  ? '1px solid rgba(56, 189, 248, 0.5)'
                  : '1px solid rgba(244, 63, 94, 0.5)',
                color: activeLayout.look.visible ? '#7dd3fc' : '#fda4af',
                whiteSpace: 'nowrap',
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

      {/* 5. Creative Block Picker Drawer (All 18 Blocks) */}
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
              backgroundColor: 'rgba(6, 9, 15, 0.3)',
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
                ? 'calc(64px + env(safe-area-inset-bottom, 0px))'
                : 'calc(68px + env(safe-area-inset-bottom, 0px))',
              transform: 'translateX(-50%)',
              width: isLandscape
                ? 'min(584px, calc(100vw - 24px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)))'
                : 'min(374px, calc(100vw - 16px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)))',
              maxHeight:
                'calc(100vh - 86px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))',
              overflowY: 'auto',
              overflowX: 'hidden',
              boxSizing: 'border-box',
              padding: isLandscape ? '8px 10px 10px' : '8px 8px 10px',
              borderRadius: 12,
              backgroundColor: 'rgba(11, 14, 22, 0.96)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.72)',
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
                marginBottom: isLandscape ? 7 : 6,
                padding: '0 2px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: '#f8fafc',
                    letterSpacing: '0.02em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  All Blocks
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: '#94a3b8',
                    whiteSpace: 'nowrap',
                  }}
                >
                  18 · Slot {activeSlotIdx + 1}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close creative block picker"
                style={{
                  minWidth: 44,
                  height: 32,
                  padding: '0 8px',
                  borderRadius: 8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#151a27',
                  border: HAIRLINE_BORDER,
                  color: '#cbd5e1',
                  flexShrink: 0,
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isLandscape
                  ? 'repeat(9, minmax(0, 1fr))'
                  : 'repeat(6, minmax(0, 1fr))',
                gap: isLandscape ? 6 : 5,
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
                      minHeight: isLandscape ? 50 : 52,
                      padding: '5px 2px 4px',
                      borderRadius: 8,
                      backgroundColor: isSelected ? 'rgba(245, 158, 11, 0.22)' : '#151a27',
                      border: isSelected
                        ? '2px solid #f59e0b'
                        : '1px solid rgba(255, 255, 255, 0.12)',
                      boxShadow: isSelected
                        ? '0 0 0 1px rgba(245, 158, 11, 0.4), 0 0 12px rgba(245, 158, 11, 0.24)'
                        : 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 3,
                      minWidth: 0,
                    }}
                  >
                    <img
                      src={`${import.meta.env.BASE_URL}textures/mc/${b.textureFile}`}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      style={{
                        width: 22,
                        height: 22,
                        objectFit: 'cover',
                        borderRadius: 2,
                        imageRendering: 'pixelated',
                        display: 'block',
                        pointerEvents: 'none',
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{
                        fontSize: 9.5,
                        fontWeight: isSelected ? 700 : 600,
                        lineHeight: 1.05,
                        color: isSelected ? '#fde68a' : '#cbd5e1',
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

      {/* 6. Bottom 10-Slot Block Hotbar + All Blocks Button */}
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
          gap: isLandscape ? 3 : 2,
          padding: isLandscape ? 3 : 4,
          borderRadius: 10,
          backgroundColor: OBSIDIAN_BG,
          border: HAIRLINE_BORDER,
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.55)',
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
                width: isLandscape ? 34 : 29,
                height: isLandscape ? 36 : 36,
                flexShrink: 0,
                padding: 3,
                borderRadius: 7,
                backgroundColor: isSelected ? '#1c2436' : '#151a27',
                border: isSelected ? '2px solid #ffffff' : '1px solid rgba(255, 255, 255, 0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: isSelected ? '0 0 0 1px rgba(0, 0, 0, 0.7)' : 'none',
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
                  borderRadius: 2,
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
            padding: '0 6px',
            borderRadius: 7,
            backgroundColor: pickerOpen ? 'rgba(245, 158, 11, 0.22)' : '#151a27',
            border: pickerOpen
              ? '1px solid rgba(245, 158, 11, 0.8)'
              : '1px solid rgba(255, 255, 255, 0.18)',
            color: pickerOpen ? '#fde68a' : '#e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
            boxShadow: pickerOpen ? '0 0 10px rgba(245, 158, 11, 0.25)' : 'none',
          }}
        >
          <LayoutGrid size={15} aria-hidden="true" />
          <span style={{ fontSize: 9, fontWeight: 700, lineHeight: 1 }}>All</span>
        </button>
      </div>
    </div>
  );
};
