import * as THREE from 'three';
import type { BuildingId } from '../types/phoenix';
import { BUILDING_LAYOUT, type BuildingPlacement } from './environment';
import { createMinecraftTextures, type MinecraftTextures } from './minecraftTextures';

export type EditableBlockType =
  | 'grass'
  | 'dirt'
  | 'stoneBrick'
  | 'cobblestone'
  | 'sandstone'
  | 'quartz'
  | 'oakPlanks'
  | 'darkOakPlanks'
  | 'oakLog'
  | 'oakLeaves'
  | 'cherryLeaves'
  | 'goldBlock'
  | 'ironBlock'
  | 'netherBrick'
  | 'obsidian'
  | 'glass'
  | 'glowstone';

export const HOTBAR_BLOCKS: Array<{ type: EditableBlockType; label: string; textureFile: string }> = [
  { type: 'grass', label: 'Grass', textureFile: 'grassSide.png' },
  { type: 'stoneBrick', label: 'Stone', textureFile: 'stoneBrick.png' },
  { type: 'sandstone', label: 'Sand', textureFile: 'sandstone.png' },
  { type: 'oakPlanks', label: 'Oak', textureFile: 'oakPlanks.png' },
  { type: 'darkOakPlanks', label: 'Dark', textureFile: 'darkOakPlanks.png' },
  { type: 'goldBlock', label: 'Gold', textureFile: 'goldBlock.png' },
  { type: 'netherBrick', label: 'Nether', textureFile: 'netherBrick.png' },
  { type: 'glass', label: 'Glass', textureFile: 'glass.png' },
  { type: 'glowstone', label: 'Glow', textureFile: 'glowstone.png' },
];

export const VOXEL_SIZE = 0.45; // Voxel unit size (12 * 0.45 = 5.40, aligning cleanly to BUILDING_LAYOUT)
const S = VOXEL_SIZE;

export interface VoxelHit {
  hit: [number, number, number]; // integer grid coords of hit block
  adjacent: [number, number, number]; // integer grid coords of empty neighbor cell on hit face
}

export interface MinecraftWorldHandle {
  root: THREE.Group;
  buildingGroups: Record<BuildingId, THREE.Group>;
  selectionRings: Record<BuildingId, THREE.Mesh>;
  raycastVoxel: (origin: THREE.Vector3, dir: THREE.Vector3, maxDist?: number) => VoxelHit | null;
  placeBlock: (gx: number, gy: number, gz: number, type: EditableBlockType) => boolean;
  breakBlock: (gx: number, gy: number, gz: number) => boolean;
  hasSolidBlock: (gx: number, gy: number, gz: number) => boolean;
  setTargetHighlight: (cell: [number, number, number] | null) => void;
  resetCustomEdits: () => void;
  getEditCount: () => number;
  update: (
    elapsed: number,
    dt: number,
    mode: 'day' | 'dusk' | 'night',
    camPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    reducedMotion: boolean
  ) => void;
  dispose: () => void;
}

type BlockType = EditableBlockType | 'water';
type VoxelOwner = BuildingId | 'island';

const VOXEL_EDITS_STORAGE_KEY = 'phoenix_mc_voxel_edits_v1';

const EDITABLE_BLOCK_SET = new Set<EditableBlockType>([
  'grass',
  'dirt',
  'stoneBrick',
  'cobblestone',
  'sandstone',
  'quartz',
  'oakPlanks',
  'darkOakPlanks',
  'oakLog',
  'oakLeaves',
  'cherryLeaves',
  'goldBlock',
  'ironBlock',
  'netherBrick',
  'obsidian',
  'glass',
  'glowstone',
]);

function isEditableBlockType(value: unknown): value is EditableBlockType {
  return typeof value === 'string' && EDITABLE_BLOCK_SET.has(value as EditableBlockType);
}

function parseCoordKey(key: string): [number, number, number] | null {
  const parts = key.split(',');
  if (parts.length !== 3) return null;
  const gx = Number(parts[0]);
  const gy = Number(parts[1]);
  const gz = Number(parts[2]);
  if (!Number.isInteger(gx) || !Number.isInteger(gy) || !Number.isInteger(gz)) {
    return null;
  }
  return [gx, gy, gz];
}

function loadVoxelEdits(): Record<string, EditableBlockType | null> {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(VOXEL_EDITS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, EditableBlockType | null> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      const coords = parseCoordKey(key);
      if (!coords) continue;
      const normalizedKey = `${coords[0]},${coords[1]},${coords[2]}`;
      if (val === null || isEditableBlockType(val)) {
        clean[normalizedKey] = val;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function saveVoxelEdits(edits: Record<string, EditableBlockType | null>): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    if (Object.keys(edits).length === 0) {
      window.localStorage.removeItem(VOXEL_EDITS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(VOXEL_EDITS_STORAGE_KEY, JSON.stringify(edits));
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

interface BuildingGridTransform {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  steps: number;
  cos: number;
  sin: number;
}

function getBuildingGridTransform(spec: BuildingPlacement): BuildingGridTransform {
  const offsetX = Math.round(spec.pos[0] / S);
  const offsetY = Math.round(spec.pos[1] / S);
  const offsetZ = Math.round(spec.pos[2] / S);
  const steps = ((Math.round(spec.rotY / (Math.PI / 2)) % 4) + 4) % 4;
  const cosTable = [1, 0, -1, 0];
  const sinTable = [0, 1, 0, -1];
  return {
    offsetX,
    offsetY,
    offsetZ,
    steps,
    cos: cosTable[steps],
    sin: sinTable[steps],
  };
}

interface VoxelCell {
  type: BlockType;
  gx: number;
  gy: number;
  gz: number;
}

class VoxelBatch {
  private cells = new Map<string, VoxelCell>();

  set(type: BlockType, gx: number, gy: number, gz: number): void {
    const x = Math.round(gx);
    const y = Math.round(gy);
    const z = Math.round(gz);
    this.cells.set(`${x},${y},${z}`, { type, gx: x, gy: y, gz: z });
  }

  clear(gx: number, gy: number, gz: number): void {
    const x = Math.round(gx);
    const y = Math.round(gy);
    const z = Math.round(gz);
    this.cells.delete(`${x},${y},${z}`);
  }

  getCells(): IterableIterator<VoxelCell> {
    return this.cells.values();
  }

  fill(
    type: BlockType,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number
  ): void {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          this.set(type, x, y, z);
        }
      }
    }
  }

  hollowWalls(
    type: BlockType,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number
  ): void {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1);
    const maxY = Math.max(y0, y1);
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (x === minX || x === maxX || z === minZ || z === maxZ) {
            this.set(type, x, y, z);
          }
        }
      }
    }
  }
}

function addOakTree(batch: VoxelBatch, gx: number, gz: number): void {
  // 4-block trunk
  for (let y = 0; y <= 3; y++) {
    batch.set('oakLog', gx, y, gz);
  }
  // Lower 5x5 canopy (layers gy = 3, 4) with trimmed corners on layer 4
  for (let y = 3; y <= 4; y++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dz === 0 && y === 3) continue;
        if (y === 4 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
        batch.set('oakLeaves', gx + dx, y, gz + dz);
      }
    }
  }
  // Upper 3x3 canopy + crown
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      batch.set('oakLeaves', gx + dx, 5, gz + dz);
    }
  }
  batch.set('oakLeaves', gx, 6, gz);
  batch.set('oakLeaves', gx + 1, 6, gz);
  batch.set('oakLeaves', gx - 1, 6, gz);
  batch.set('oakLeaves', gx, 6, gz + 1);
  batch.set('oakLeaves', gx, 6, gz - 1);
}

function addCherryTree(batch: VoxelBatch, gx: number, gz: number): void {
  // Gently leaning cherry blossom trunk
  batch.set('oakLog', gx, 0, gz);
  batch.set('oakLog', gx, 1, gz);
  batch.set('oakLog', gx, 2, gz);
  batch.set('oakLog', gx + 1, 3, gz);
  batch.set('oakLog', gx + 1, 4, gz);
  batch.set('oakLog', gx - 1, 3, gz + 1);

  // Lush pink blossom crown
  for (let y = 4; y <= 5; y++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 3; dx++) {
        if (Math.abs(dx - 0.5) > 2.4 && Math.abs(dz) === 2) continue;
        if (dx === 1 && dz === 0 && y === 4) continue;
        batch.set('cherryLeaves', gx + dx, y, gz + dz);
      }
    }
  }
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 2; dx++) {
      batch.set('cherryLeaves', gx + dx, 6, gz + dz);
    }
  }
  // Hanging blossom tips
  batch.set('cherryLeaves', gx - 2, 3, gz - 1);
  batch.set('cherryLeaves', gx + 3, 3, gz + 1);
  batch.set('cherryLeaves', gx + 1, 3, gz - 2);
}

function addCardinalFountain(batch: VoxelBatch, cx: number, cz: number): void {
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      batch.set('stoneBrick', cx + dx, -1, cz + dz);
    }
  }
  // Outer curb
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) === 2 || Math.abs(dz) === 2) {
        if (Math.abs(dx) === 2 && Math.abs(dz) === 2) {
          batch.set('quartz', cx + dx, 0, cz + dz);
        } else {
          batch.set('stoneBrick', cx + dx, 0, cz + dz);
        }
      } else {
        batch.set('water', cx + dx, 0, cz + dz);
      }
    }
  }
  // Central spout with glowstone accent
  batch.set('quartz', cx, 0, cz);
  batch.set('glowstone', cx, 1, cz);
  batch.set('water', cx, 2, cz);
}

function buildTownHallVoxels(batch: VoxelBatch): void {
  // Base plinth (9x9)
  batch.fill('sandstone', -4, 0, -4, 4, 0, 4);
  batch.fill('quartz', -3, 0, -3, 3, 0, 3);
  // Front steps
  batch.fill('quartz', -1, 0, 5, 1, 0, 5);

  // Main colonnade hall walls (gy = 1..5)
  batch.hollowWalls('sandstone', -4, 1, -4, 4, 5, 4);

  // Quartz corner & intermediate pillars
  for (let y = 1; y <= 6; y++) {
    for (const px of [-4, 4]) {
      for (const pz of [-4, -2, 2, 4]) {
        batch.set('quartz', px, y, pz);
      }
    }
    for (const pz of [-4, 4]) {
      for (const px of [-2, 2]) {
        batch.set('quartz', px, y, pz);
      }
    }
  }

  // Grand arched front portal (+Z) & warm facade lanterns
  for (let y = 1; y <= 3; y++) {
    batch.clear(0, y, 4);
    batch.clear(-1, y, 4);
    batch.clear(1, y, 4);
  }
  batch.set('goldBlock', -1, 4, 4);
  batch.set('goldBlock', 0, 4, 4);
  batch.set('goldBlock', 1, 4, 4);
  batch.set('glowstone', -3, 2, 4);
  batch.set('glowstone', 3, 2, 4);
  batch.set('glowstone', -2, 5, 4);
  batch.set('glowstone', 2, 5, 4);

  // Side & rear tall stained-glass & glowstone windows
  for (const s of [-1, 1]) {
    for (let y = 2; y <= 4; y++) {
      batch.set('glass', s * 4, y, -1);
      batch.set('glass', s * 4, y, 0);
      batch.set('glass', s * 4, y, 1);
    }
    batch.set('glowstone', s * 4, 3, 0);
    batch.set('glowstone', s * 4, 2, -3);
    batch.set('glowstone', s * 4, 2, 3);
  }
  for (let y = 2; y <= 4; y++) {
    batch.set('glass', -1, y, -4);
    batch.set('glass', 0, y, -4);
    batch.set('glass', 1, y, -4);
  }
  batch.set('glowstone', 0, 3, -4);

  // Roof deck & upper quartz/gold gallery (gy = 6..7)
  batch.fill('quartz', -4, 6, -4, 4, 6, 4);
  batch.hollowWalls('goldBlock', -4, 7, -4, 4, 7, 4);
  for (const sx of [-3, 0, 3]) {
    for (const sz of [-3, 0, 3]) {
      if (Math.abs(sx) === 3 || Math.abs(sz) === 3) {
        batch.clear(sx, 7, sz);
      }
    }
  }
  // Corner glowstone braziers
  for (const cx of [-4, 4]) {
    for (const cz of [-4, 4]) {
      batch.set('glowstone', cx, 8, cz);
    }
  }

  // Proud Stepped Gold Block Dome (gy = 7..13)
  batch.fill('quartz', -3, 7, -3, 3, 7, 3);
  batch.clear(-3, 7, -3);
  batch.clear(3, 7, -3);
  batch.clear(-3, 7, 3);
  batch.clear(3, 7, 3);

  batch.fill('goldBlock', -3, 8, -3, 3, 8, 3);
  batch.clear(-3, 8, -3);
  batch.clear(3, 8, -3);
  batch.clear(-3, 8, 3);
  batch.clear(3, 8, 3);

  batch.fill('goldBlock', -2, 9, -2, 2, 10, 2);
  batch.clear(-2, 10, -2);
  batch.clear(2, 10, -2);
  batch.clear(-2, 10, 2);
  batch.clear(2, 10, 2);

  batch.fill('goldBlock', -1, 11, -1, 1, 11, 1);
  batch.set('glowstone', 0, 12, 0);
  batch.set('goldBlock', 0, 13, 0);
}

function buildMasjidVoxels(batch: VoxelBatch): void {
  // Sandstone plinth (9x9)
  batch.fill('sandstone', -4, 0, -4, 4, 0, 4);
  batch.fill('quartz', -1, 0, 5, 1, 0, 5);

  // Bright sandstone sanctuary walls (gy = 1..5)
  batch.hollowWalls('sandstone', -4, 1, -4, 4, 5, 4);

  // Quartz corner pilasters & top frieze
  for (let y = 1; y <= 5; y++) {
    for (const cx of [-4, 4]) {
      for (const cz of [-4, 4]) {
        batch.set('quartz', cx, y, cz);
      }
    }
  }
  batch.hollowWalls('quartz', -4, 5, -4, 4, 5, 4);

  // Arched entryway on front (+Z)
  for (let y = 1; y <= 3; y++) {
    batch.clear(0, y, 4);
  }
  batch.clear(-1, 1, 4);
  batch.clear(-1, 2, 4);
  batch.clear(1, 1, 4);
  batch.clear(1, 2, 4);
  batch.set('goldBlock', -1, 4, 4);
  batch.set('goldBlock', 0, 4, 4);
  batch.set('goldBlock', 1, 4, 4);
  batch.set('glowstone', -2, 2, 4);
  batch.set('glowstone', 2, 2, 4);

  // Glowing side & back windows
  for (const s of [-1, 1]) {
    for (const o of [-2, 0, 2]) {
      batch.set('glass', s * 4, 2, o);
      batch.set('glowstone', s * 4, 3, o);
    }
  }
  for (const o of [-2, 0, 2]) {
    batch.set('glass', o, 2, -4);
    batch.set('glowstone', o, 3, -4);
  }

  // Roof deck & Larger, Fuller Stepped Gold Block Dome (gy = 6..12)
  batch.fill('sandstone', -4, 6, -4, 4, 6, 4);
  batch.fill('quartz', -3, 6, -3, 3, 6, 3);
  batch.clear(-3, 6, -3);
  batch.clear(3, 6, -3);
  batch.clear(-3, 6, 3);
  batch.clear(3, 6, 3);

  batch.fill('goldBlock', -3, 7, -3, 3, 7, 3);
  batch.clear(-3, 7, -3);
  batch.clear(3, 7, -3);
  batch.clear(-3, 7, 3);
  batch.clear(3, 7, 3);

  batch.fill('goldBlock', -2, 8, -2, 2, 9, 2);
  batch.clear(-2, 9, -2);
  batch.clear(2, 9, -2);
  batch.clear(-2, 9, 2);
  batch.clear(2, 9, 2);

  batch.fill('goldBlock', -1, 10, -1, 1, 10, 1);
  batch.set('goldBlock', 0, 11, 0);
  batch.set('goldBlock', 0, 12, 0);

  // Tall slender voxel minaret at back-right (gx = 4, gz = -4)
  for (let y = 1; y <= 9; y++) {
    batch.set('sandstone', 4, y, -4);
  }
  // Clear glowing top balcony at gy = 9..11
  for (let dz = -5; dz <= -3; dz++) {
    for (let dx = 3; dx <= 5; dx++) {
      if (dx === 4 && dz === -4) continue;
      batch.set('quartz', dx, 9, dz);
    }
  }
  batch.set('glowstone', 3, 10, -4);
  batch.set('glowstone', 5, 10, -4);
  batch.set('glowstone', 4, 10, -3);
  batch.set('glowstone', 4, 10, -5);
  batch.set('glowstone', 4, 10, -4);
  batch.set('glowstone', 4, 11, -4);
  batch.set('quartz', 4, 12, -4);
  batch.set('goldBlock', 4, 13, -4);
  batch.set('goldBlock', 4, 14, -4);
}

function buildRestaurantVoxels(batch: VoxelBatch): void {
  // Cobblestone foundation & oak plank porch (gx -4..4, gz -3..4)
  batch.fill('cobblestone', -4, 0, -3, 4, 0, 3);
  batch.fill('oakPlanks', -4, 0, 4, 4, 0, 4);

  // Dark Oak & Oak Plank smokehouse cabin walls (gy = 1..3)
  batch.hollowWalls('darkOakPlanks', -4, 1, -3, 4, 3, 2);
  // Horizontal oak plank trim band at gy = 2
  for (let x = -3; x <= 3; x++) {
    batch.set('oakPlanks', x, 2, -3);
    batch.set('oakPlanks', x, 2, 2);
  }
  // Oak log corner posts + porch posts
  for (let y = 1; y <= 3; y++) {
    for (const cx of [-4, 4]) {
      for (const cz of [-3, 2]) {
        batch.set('oakLog', cx, y, cz);
      }
      batch.set('oakLog', cx, y, 4);
    }
  }

  // Front entrance & warm glowing diner windows
  batch.clear(0, 1, 2);
  batch.clear(0, 2, 2);
  batch.set('glass', -2, 2, 2);
  batch.set('glass', -1, 2, 2);
  batch.set('glass', 1, 2, 2);
  batch.set('glass', 2, 2, 2);
  batch.set('glowstone', -2, 1, 2);
  batch.set('glowstone', 2, 1, 2);
  batch.set('glowstone', -3, 3, 4);
  batch.set('glowstone', 3, 3, 4);

  // Side windows
  batch.set('glass', -4, 2, -1);
  batch.set('glass', -4, 2, 0);
  batch.set('glass', 4, 2, -1);
  batch.set('glass', 4, 2, 0);

  // Glowing BBQ Campfire / Smoker Furnace on left porch
  batch.fill('cobblestone', -4, 1, 3, -2, 1, 3);
  batch.set('glowstone', -3, 1, 3);
  batch.set('glowstone', -3, 2, 3);
  batch.set('cobblestone', -4, 2, 3);
  batch.set('cobblestone', -2, 2, 3);
  batch.set('stoneBrick', -3, 3, 3);

  // Pitched stepped dark-oak & oak-plank gable roof with overhanging eaves
  batch.fill('darkOakPlanks', -5, 4, -4, 5, 4, 4);
  batch.fill('darkOakPlanks', -5, 5, -2, 5, 5, 2);
  batch.fill('oakPlanks', -5, 6, -1, 5, 6, 1);
  batch.fill('oakPlanks', -5, 7, 0, 5, 7, 0);

  // Prominent cobblestone smoker chimney rising on back-right (gx = 3, gz = -2)
  for (let y = 1; y <= 9; y++) {
    batch.set('cobblestone', 3, y, -2);
  }
  batch.set('stoneBrick', 3, 9, -2);
}

function buildDojoVoxels(batch: VoxelBatch): void {
  // Stone brick foundation (gx -3..3, gz -5..1) + stone steps
  batch.fill('stoneBrick', -3, 0, -5, 3, 0, 1);
  batch.fill('cobblestone', -1, 0, 2, 1, 0, 3);

  // Tier 1: Clean White Quartz & Oak columns (gy = 1..3)
  batch.hollowWalls('quartz', -3, 1, -5, 3, 3, 1);
  for (let y = 1; y <= 3; y++) {
    for (const cx of [-3, 3]) {
      for (const cz of [-5, 1]) {
        batch.set('oakLog', cx, y, cz);
      }
    }
  }
  // Open front doorway & warm paper-lantern glowstone blocks
  batch.clear(0, 1, 1);
  batch.clear(0, 2, 1);
  batch.set('glowstone', -2, 2, 1);
  batch.set('glowstone', 2, 2, 1);
  batch.set('glowstone', -3, 2, -2);
  batch.set('glowstone', 3, 2, -2);
  batch.set('glowstone', 0, 2, -5);

  // Sweeping Red Nether Brick Pagoda Roof 1 with wider overhanging eaves (gy = 4..5)
  batch.fill('netherBrick', -5, 4, -6, 5, 4, 2);
  batch.fill('netherBrick', -4, 5, -5, 4, 5, 1);
  // Dramatic upturned pagoda corner tips
  for (const cx of [-5, 5]) {
    for (const cz of [-6, 2]) {
      batch.set('netherBrick', cx, 5, cz);
    }
  }

  // Tier 2: Upper sanctum (5x5, gy = 5..6)
  batch.hollowWalls('quartz', -2, 5, -4, 2, 6, 0);
  for (let y = 5; y <= 6; y++) {
    for (const cx of [-2, 2]) {
      for (const cz of [-4, 0]) {
        batch.set('oakLog', cx, y, cz);
      }
    }
  }
  batch.set('glowstone', 0, 6, 0);
  batch.set('glowstone', -2, 6, -2);
  batch.set('glowstone', 2, 6, -2);

  // Sweeping Red Nether Brick Pagoda Roof 2 + Golden Finial (gy = 7..11)
  batch.fill('netherBrick', -4, 7, -5, 4, 7, 1);
  for (const cx of [-4, 4]) {
    for (const cz of [-5, 1]) {
      batch.set('netherBrick', cx, 8, cz);
    }
  }
  batch.fill('netherBrick', -2, 8, -3, 2, 8, -1);
  batch.fill('netherBrick', -1, 9, -2, 1, 9, -2);
  batch.set('goldBlock', 0, 10, -2);
  batch.set('goldBlock', 0, 11, -2);

  // Iconic Crimson Torii Gate in front (gz = 4)
  batch.set('obsidian', -2, 0, 4);
  batch.set('obsidian', 2, 0, 4);
  for (let y = 1; y <= 4; y++) {
    batch.set('netherBrick', -2, y, 4);
    batch.set('netherBrick', 2, y, 4);
  }
  // Lower tie beam
  for (let x = -2; x <= 2; x++) {
    batch.set('netherBrick', x, 3, 4);
  }
  // Wide sweeping top lintel with upturned tips
  for (let x = -3; x <= 3; x++) {
    batch.set('netherBrick', x, 4, 4);
  }
  batch.set('netherBrick', -4, 5, 4);
  batch.set('netherBrick', -3, 5, 4);
  batch.set('netherBrick', 3, 5, 4);
  batch.set('netherBrick', 4, 5, 4);
  batch.set('goldBlock', 0, 4, 4);
  batch.set('glowstone', 0, 3, 4);
}

function buildGymVoxels(batch: VoxelBatch): void {
  // Heavy Obsidian & Stone Brick foundation (9x7)
  batch.fill('obsidian', -4, 0, -3, 4, 0, 3);
  batch.fill('stoneBrick', -3, 0, -2, 3, 0, 2);

  // Stone Brick & Iron Block walls (gy = 1..4)
  batch.hollowWalls('stoneBrick', -4, 1, -3, 4, 4, 3);
  for (let y = 1; y <= 4; y++) {
    for (const cx of [-4, 4]) {
      for (const cz of [-3, 3]) {
        batch.set('ironBlock', cx, y, cz);
      }
    }
  }

  // Bright full glass-pane front wall (+Z)
  for (let y = 1; y <= 3; y++) {
    for (let x = -3; x <= 3; x++) {
      batch.set('glass', x, y, 3);
    }
  }
  // Entrance door cutout in center front
  batch.clear(0, 1, 3);
  batch.clear(0, 2, 3);
  // Interior glowstone lights visible through glass
  batch.set('glowstone', -2, 3, 1);
  batch.set('glowstone', 0, 3, 1);
  batch.set('glowstone', 2, 3, 1);

  // Side iron & glass windows
  for (const s of [-1, 1]) {
    for (let z = -1; z <= 1; z++) {
      batch.set('glass', s * 4, 2, z);
      batch.set('glass', s * 4, 3, z);
    }
  }

  // Roof deck with obsidian trim (gy = 5)
  batch.fill('ironBlock', -4, 5, -3, 4, 5, 3);
  batch.hollowWalls('obsidian', -4, 5, -3, 4, 5, 3);

  // Bold Iron & Obsidian Voxel Barbell mounted on the roof! (gy = 6..8)
  batch.set('ironBlock', -2, 6, 0);
  batch.set('ironBlock', 2, 6, 0);
  // Barbell shaft
  for (let x = -4; x <= 4; x++) {
    batch.set('ironBlock', x, 7, 0);
  }
  // Bold 3x3 obsidian weight plates with iron hubs at x = -3 and x = +3
  for (const wx of [-3, 3]) {
    for (let y = 6; y <= 8; y++) {
      for (let z = -1; z <= 1; z++) {
        batch.set(y === 7 && z === 0 ? 'ironBlock' : 'obsidian', wx, y, z);
      }
    }
  }
}

interface MoodPalette {
  skyHex: number;
  fogHex: number;
  sunColorHex: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  glowIntensity: number;
  starOpacity: number;
  showSun: boolean;
  showMoon: boolean;
}

const MOOD_PALETTES: Record<'day' | 'dusk' | 'night', MoodPalette> = {
  day: {
    skyHex: 0x78a7ff,
    fogHex: 0x78a7ff,
    sunColorHex: 0xfff8e2,
    sunIntensity: 1.45,
    sunPos: [26, 38, 20],
    hemiSkyHex: 0xcbe4ff,
    hemiGroundHex: 0x5c7848,
    hemiIntensity: 0.95,
    glowIntensity: 0.72,
    starOpacity: 0.0,
    showSun: true,
    showMoon: false,
  },
  dusk: {
    skyHex: 0xe8884f,
    fogHex: 0xe8884f,
    sunColorHex: 0xffb25e,
    sunIntensity: 1.3,
    sunPos: [34, 14, 18],
    hemiSkyHex: 0xffc08c,
    hemiGroundHex: 0x4d353a,
    hemiIntensity: 0.78,
    glowIntensity: 1.25,
    starOpacity: 0.28,
    showSun: true,
    showMoon: false,
  },
  night: {
    skyHex: 0x060918,
    fogHex: 0x060918,
    sunColorHex: 0x99b8ff,
    sunIntensity: 0.85,
    sunPos: [-24, 32, 18],
    hemiSkyHex: 0x3b548a,
    hemiGroundHex: 0x161d2e,
    hemiIntensity: 0.68,
    glowIntensity: 1.7,
    starOpacity: 1.0,
    showSun: false,
    showMoon: true,
  },
};

export function createMinecraftWorld(scene: THREE.Scene): MinecraftWorldHandle {
  const root = new THREE.Group();
  root.name = 'MinecraftWorldRoot';
  scene.add(root);

  const textures: MinecraftTextures = createMinecraftTextures();
  const geometries: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materialsToDispose.push(m);
    return m;
  };

  const sharedBoxGeo = trackGeo(new THREE.BoxGeometry(S, S, S));

  const grassSideMat = trackMat(new THREE.MeshLambertMaterial({ map: textures.grassSide }));
  const grassTopMat = trackMat(new THREE.MeshLambertMaterial({ map: textures.grassTop }));
  const dirtMat = trackMat(new THREE.MeshLambertMaterial({ map: textures.dirt }));
  const glowstoneMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: textures.glowstone,
      emissiveMap: textures.glowstone,
      emissive: new THREE.Color(0xffb444),
      emissiveIntensity: 0.65,
    })
  );

  const blockMaterials: Record<BlockType, THREE.Material | THREE.Material[]> = {
    grass: [grassSideMat, grassSideMat, grassTopMat, dirtMat, grassSideMat, grassSideMat],
    dirt: dirtMat,
    stoneBrick: trackMat(new THREE.MeshLambertMaterial({ map: textures.stoneBrick })),
    cobblestone: trackMat(new THREE.MeshLambertMaterial({ map: textures.cobblestone })),
    sandstone: trackMat(new THREE.MeshLambertMaterial({ map: textures.sandstone })),
    quartz: trackMat(new THREE.MeshLambertMaterial({ map: textures.quartz })),
    oakPlanks: trackMat(new THREE.MeshLambertMaterial({ map: textures.oakPlanks })),
    darkOakPlanks: trackMat(new THREE.MeshLambertMaterial({ map: textures.darkOakPlanks })),
    oakLog: trackMat(new THREE.MeshLambertMaterial({ map: textures.oakLog })),
    oakLeaves: trackMat(new THREE.MeshLambertMaterial({ map: textures.oakLeaves })),
    cherryLeaves: trackMat(new THREE.MeshLambertMaterial({ map: textures.cherryLeaves })),
    goldBlock: trackMat(new THREE.MeshLambertMaterial({ map: textures.goldBlock })),
    ironBlock: trackMat(new THREE.MeshLambertMaterial({ map: textures.ironBlock })),
    netherBrick: trackMat(new THREE.MeshLambertMaterial({ map: textures.netherBrick })),
    obsidian: trackMat(new THREE.MeshLambertMaterial({ map: textures.obsidian })),
    glass: trackMat(
      new THREE.MeshLambertMaterial({
        map: textures.glass,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    ),
    glowstone: glowstoneMat,
    water: trackMat(
      new THREE.MeshLambertMaterial({
        map: textures.water,
        transparent: true,
        opacity: 0.86,
      })
    ),
  };

  // ---- Lighting Rig ----
  const initPalette = MOOD_PALETTES.day;
  const skyColor = new THREE.Color(initPalette.skyHex);
  const fogColor = new THREE.Color(initPalette.fogHex);
  scene.background = skyColor;
  const fog = new THREE.Fog(fogColor.getHex(), 85, 220);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight(
    initPalette.hemiSkyHex,
    initPalette.hemiGroundHex,
    initPalette.hemiIntensity
  );
  root.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(initPalette.sunColorHex, initPalette.sunIntensity);
  sunLight.position.set(...initPalette.sunPos);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 90;
  const shadowExtent = 18;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  root.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0xc8e0ff, 0.28);
  fillLight.position.set(-22, 16, -18);
  root.add(fillLight);

  // ---- 3-Block Tall Tiered Voxel Island, Pier, Pathways, Fountains & Trees ----
  const islandGroup = new THREE.Group();
  islandGroup.name = 'MinecraftIsland';
  root.add(islandGroup);

  const islandBatch = new VoxelBatch();
  const R_PLATEAU = 24.8;
  const R_OUTER_LEDGE = 26.5;

  for (let gz = -27; gz <= 27; gz++) {
    for (let gx = -27; gx <= 27; gx++) {
      const r = Math.hypot(gx, gz);
      if (r > R_OUTER_LEDGE + 0.4) continue;

      // Subtle organic voxel edge jitter on the outermost cliff rim
      const edgeNoise = ((Math.abs(gx * 7 + gz * 13) % 5) - 2) * 0.22;
      if (r <= R_PLATEAU + edgeNoise * 0.6) {
        // Top vibrant grass surface (gy = -1, top face at y = 0)
        islandBatch.set('grass', gx, -1, gz);
        if (r >= 21.6) {
          // 1-block dirt layer + 2-block cobblestone/stone-brick cliff dipping into ocean
          islandBatch.set('dirt', gx, -2, gz);
          islandBatch.set((gx + gz) % 3 === 0 ? 'cobblestone' : 'stoneBrick', gx, -3, gz);
          islandBatch.set((gx + gz) % 2 === 0 ? 'cobblestone' : 'stoneBrick', gx, -4, gz);
        }
      } else if (r <= R_OUTER_LEDGE + edgeNoise) {
        // Stepped lower rocky shore ledge rising out of the water
        islandBatch.set('cobblestone', gx, -2, gz);
        islandBatch.set((gx + gz) % 2 === 0 ? 'stoneBrick' : 'cobblestone', gx, -3, gz);
        islandBatch.set('cobblestone', gx, -4, gz);
      }
    }
  }

  // Diagonal Cobblestone Pathways from Central Dais to all 4 outer buildings (±12, ±12)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let t = 4; t <= 12; t++) {
        const cx = sx * t;
        const cz = sz * t;
        for (let oz = -1; oz <= 1; oz++) {
          for (let ox = -1; ox <= 1; ox++) {
            islandBatch.set('cobblestone', cx + ox, -1, cz + oz);
          }
        }
      }
      // Courtyard cobblestone pad around each outer building (9x9)
      for (let dz = -4; dz <= 4; dz++) {
        for (let dx = -4; dx <= 4; dx++) {
          if (Math.abs(dx) === 4 || Math.abs(dz) === 4) {
            islandBatch.set('stoneBrick', sx * 12 + dx, -1, sz * 12 + dz);
          } else {
            islandBatch.set('cobblestone', sx * 12 + dx, -1, sz * 12 + dz);
          }
        }
      }
    }
  }

  // Front promenade path & Oak Wood Pier/Dock (+Z front edge)
  for (let gz = 12; gz <= 24; gz++) {
    for (let gx = -1; gx <= 1; gx++) {
      islandBatch.set('cobblestone', gx, -1, gz);
    }
  }
  // Pathway lantern posts near pier entrance
  for (const lx of [-2, 2]) {
    islandBatch.set('oakLog', lx, 0, 22);
    islandBatch.set('glowstone', lx, 1, 22);
  }
  // Pier planks extending over the water (gx = -2..2, gz = 25..31, gy = -2)
  for (let gz = 25; gz <= 31; gz++) {
    for (let gx = -2; gx <= 2; gx++) {
      islandBatch.set('oakPlanks', gx, -2, gz);
    }
  }
  // Step down onto the pier at gz = 25
  for (let gx = -1; gx <= 1; gx++) {
    islandBatch.set('stoneBrick', gx, -2, 24);
  }
  // Pier support pilings dipping into water + glowing corner post lanterns
  for (const px of [-2, 2]) {
    for (const pz of [26, 28, 31]) {
      islandBatch.set('oakLog', px, -4, pz);
      islandBatch.set('oakLog', px, -3, pz);
      islandBatch.set('oakLog', px, -2, pz);
      if (pz === 26 || pz === 31) {
        islandBatch.set('oakLog', px, -1, pz);
        islandBatch.set('oakLog', px, 0, pz);
        islandBatch.set('glowstone', px, 1, pz);
      }
    }
  }

  // 4 Cardinal Voxel Water Fountains
  addCardinalFountain(islandBatch, 0, -9);
  addCardinalFountain(islandBatch, 0, 9);
  addCardinalFountain(islandBatch, -9, 0);
  addCardinalFountain(islandBatch, 9, 0);

  // Classic Minecraft Oak Trees in the garden wedges
  const oakSpots: [number, number][] = [
    [19, 4],
    [19, -4],
    [-19, 4],
    [-19, -4],
    [4, 19],
    [-4, 19],
    [4, -19],
    [-4, -19],
  ];
  for (const [tx, tz] of oakSpots) {
    addOakTree(islandBatch, tx, tz);
  }

  // Lush Minecraft 1.20 Cherry Blossom Trees beside the Dojo (SW: -12, +12)
  addCherryTree(islandBatch, -19, 10);
  addCherryTree(islandBatch, -10, 19);
  addCherryTree(islandBatch, -18, 15);

  // Raised Central Dais under Town Hall (gy = 0, directly beneath Town Hall's gy = 1 plinth)
  for (let dz = -5; dz <= 5; dz++) {
    for (let dx = -5; dx <= 5; dx++) {
      if (Math.abs(dx) === 5 && Math.abs(dz) === 5) continue;
      if (Math.abs(dx) === 5 || Math.abs(dz) === 5) {
        islandBatch.set('stoneBrick', dx, 0, dz);
      } else {
        islandBatch.set('sandstone', dx, 0, dz);
      }
    }
  }

  // ---- Surrounding Pixelated Minecraft Ocean Plane ----
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(360, 360));
  oceanGeo.rotateX(-Math.PI / 2);
  textures.water.repeat.set(88, 88);
  const oceanMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: textures.water,
    })
  );
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = -1.30;
  oceanMesh.receiveShadow = true;
  root.add(oceanMesh);

  // ---- Blocky White Minecraft Clouds (Single InstancedMesh) ----
  interface CloudCluster {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    speed: number;
  }
  const cloudClusters: CloudCluster[] = [
    { x: -34, y: 34.5, z: -26, sx: 6.4, sy: 1.0, sz: 3.6, speed: 0.42 },
    { x: -32, y: 34.5, z: -23.5, sx: 4.8, sy: 1.0, sz: 3.2, speed: 0.42 },
    { x: -12, y: 35.5, z: -38, sx: 8.2, sy: 1.0, sz: 4.4, speed: 0.36 },
    { x: 18, y: 34.0, z: -30, sx: 6.4, sy: 1.0, sz: 3.6, speed: 0.45 },
    { x: 20, y: 34.0, z: -27.5, sx: 3.6, sy: 1.0, sz: 2.6, speed: 0.45 },
    { x: 38, y: 35.2, z: -12, sx: 7.4, sy: 1.0, sz: 4.0, speed: 0.38 },
    { x: -42, y: 34.8, z: 6, sx: 6.6, sy: 1.0, sz: 3.6, speed: 0.4 },
    { x: -16, y: 36.2, z: 24, sx: 7.8, sy: 1.0, sz: 4.4, speed: 0.34 },
    { x: -13, y: 36.2, z: 27, sx: 4.2, sy: 1.0, sz: 2.8, speed: 0.34 },
    { x: 14, y: 34.6, z: 28, sx: 6.6, sy: 1.0, sz: 3.8, speed: 0.41 },
    { x: 36, y: 35.8, z: 18, sx: 5.8, sy: 1.0, sz: 3.6, speed: 0.39 },
    { x: 2, y: 36.8, z: -18, sx: 5.8, sy: 1.0, sz: 3.2, speed: 0.37 },
  ];
  const cloudUnitGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const cloudMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xf2f7ff,
      transparent: true,
      opacity: 0.85,
      fog: false,
    })
  );
  const cloudInst = new THREE.InstancedMesh(cloudUnitGeo, cloudMat, cloudClusters.length);
  cloudInst.frustumCulled = false;
  root.add(cloudInst);

  // ---- Square Minecraft Sun, Square Moon & Pixel Stars ----
  const sunGroup = new THREE.Group();
  const sunOuterMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffe46b, side: THREE.DoubleSide, fog: false })
  );
  const sunInnerMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xfffce0, side: THREE.DoubleSide, fog: false })
  );
  const sunOuter = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(8.4, 8.4)), sunOuterMat);
  const sunInner = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.2, 5.2)), sunInnerMat);
  sunInner.position.z = 0.05;
  sunGroup.add(sunOuter, sunInner);
  sunGroup.position.set(42, 46, -32);
  sunGroup.lookAt(0, 0, 0);
  root.add(sunGroup);

  const moonGroup = new THREE.Group();
  const moonOuterMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xe6efff, side: THREE.DoubleSide, fog: false })
  );
  const moonCraterMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xb7c7eb, side: THREE.DoubleSide, fog: false })
  );
  const moonOuter = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.4, 6.4)), moonOuterMat);
  const moonCrater1 = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.8, 1.8)), moonCraterMat);
  moonCrater1.position.set(-1.1, 0.9, 0.05);
  const moonCrater2 = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.2, 1.2)), moonCraterMat);
  moonCrater2.position.set(1.2, -1.0, 0.05);
  moonGroup.add(moonOuter, moonCrater1, moonCrater2);
  moonGroup.position.set(-38, 42, -32);
  moonGroup.lookAt(0, 0, 0);
  moonGroup.visible = false;
  root.add(moonGroup);

  const starCount = 180;
  const starPositions = new Float32Array(starCount * 3);
  let starSeed = 424242;
  const nextRand = () => {
    starSeed = (starSeed * 1664525 + 1013904223) >>> 0;
    return starSeed / 4294967296;
  };
  for (let i = 0; i < starCount; i++) {
    const theta = nextRand() * Math.PI * 2;
    const elev = 0.14 + nextRand() * (Math.PI * 0.45);
    const rad = 92;
    starPositions[i * 3] = rad * Math.cos(elev) * Math.cos(theta);
    starPositions[i * 3 + 1] = rad * Math.sin(elev) + 6;
    starPositions[i * 3 + 2] = rad * Math.cos(elev) * Math.sin(theta);
  }
  const starGeo = trackGeo(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xf4f7ff,
      size: 2.2,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    })
  );
  const stars = new THREE.Points(starGeo, starMat);
  root.add(stars);

  // ---- Build All 5 Landmarks & Unified Integer Voxel Grid ----
  const buildingGroups = {} as Record<BuildingId, THREE.Group>;
  const selectionRings = {} as Record<BuildingId, THREE.Mesh>;
  const buildingTransforms = {} as Record<BuildingId, BuildingGridTransform>;

  const builders: Record<BuildingId, (b: VoxelBatch) => void> = {
    townhall: buildTownHallVoxels,
    masjid: buildMasjidVoxels,
    restaurant: buildRestaurantVoxels,
    dojo: buildDojoVoxels,
    gym: buildGymVoxels,
  };

  interface WorldVoxel {
    type: BlockType;
    owner: VoxelOwner;
    gx: number;
    gy: number;
    gz: number;
  }

  interface CoordEntry {
    gx: number;
    gy: number;
    gz: number;
  }

  const baseVoxels = new Map<string, WorldVoxel>();
  const worldVoxels = new Map<string, WorldVoxel>();
  const ownerTypeBuckets = new Map<string, Map<string, CoordEntry>>();
  const ownerMeshes = new Map<string, THREE.InstancedMesh>();

  const setBaseVoxel = (gx: number, gy: number, gz: number, type: BlockType, owner: VoxelOwner) => {
    baseVoxels.set(`${gx},${gy},${gz}`, { type, owner, gx, gy, gz });
  };

  for (const cell of islandBatch.getCells()) {
    setBaseVoxel(cell.gx, cell.gy, cell.gz, cell.type, 'island');
  }

  for (const spec of BUILDING_LAYOUT) {
    const group = new THREE.Group();
    group.name = `MinecraftBuilding_${spec.id}`;
    group.userData.buildingId = spec.id;

    const t = getBuildingGridTransform(spec);
    buildingTransforms[spec.id] = t;

    const batch = new VoxelBatch();
    builders[spec.id](batch);
    for (const cell of batch.getCells()) {
      const rx = cell.gx * t.cos + cell.gz * t.sin;
      const rz = -cell.gx * t.sin + cell.gz * t.cos;
      setBaseVoxel(t.offsetX + rx, t.offsetY + cell.gy, t.offsetZ + rz, cell.type, spec.id);
    }

    // Square Minecraft selection frame at ground level
    const ringOuter = spec.ringRadius * 1.24;
    const ringInner = spec.ringRadius * 1.1;
    const ringGeo = trackGeo(new THREE.RingGeometry(ringInner, ringOuter, 4, 1));
    ringGeo.rotateZ(Math.PI / 4);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd566,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(t.offsetX * S, t.offsetY * S + 0.04, t.offsetZ * S);
    ringMesh.rotation.y = t.steps * (Math.PI / 2);
    group.add(ringMesh);

    root.add(group);
    buildingGroups[spec.id] = group;
    selectionRings[spec.id] = ringMesh;
  }

  const addToBucket = (owner: VoxelOwner, type: BlockType, key: string, gx: number, gy: number, gz: number) => {
    const bucketKey = `${owner}:${type}`;
    let bucket = ownerTypeBuckets.get(bucketKey);
    if (!bucket) {
      bucket = new Map<string, CoordEntry>();
      ownerTypeBuckets.set(bucketKey, bucket);
    }
    bucket.set(key, { gx, gy, gz });
  };

  const removeFromBucket = (owner: VoxelOwner, type: BlockType, key: string) => {
    const bucketKey = `${owner}:${type}`;
    const bucket = ownerTypeBuckets.get(bucketKey);
    if (!bucket) return;
    bucket.delete(key);
    if (bucket.size === 0) {
      ownerTypeBuckets.delete(bucketKey);
    }
  };

  const meshDummy = new THREE.Object3D();
  const getOwnerGroup = (owner: VoxelOwner): THREE.Group =>
    owner === 'island' ? islandGroup : buildingGroups[owner];

  const rebuildOwnerMesh = (owner: VoxelOwner, blockType: BlockType): void => {
    const bucketKey = `${owner}:${blockType}`;
    const parent = getOwnerGroup(owner);
    const existing = ownerMeshes.get(bucketKey);
    if (existing) {
      parent.remove(existing);
      existing.dispose();
      ownerMeshes.delete(bucketKey);
    }

    const bucket = ownerTypeBuckets.get(bucketKey);
    if (!bucket || bucket.size === 0) return;

    const inst = new THREE.InstancedMesh(sharedBoxGeo, blockMaterials[blockType], bucket.size);
    let idx = 0;
    for (const c of bucket.values()) {
      meshDummy.position.set(c.gx * S, (c.gy + 0.5) * S, c.gz * S);
      meshDummy.rotation.set(0, 0, 0);
      meshDummy.scale.set(1, 1, 1);
      meshDummy.updateMatrix();
      inst.setMatrixAt(idx, meshDummy.matrix);
      idx++;
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingBox();
    inst.computeBoundingSphere();

    const isTranslucent = blockType === 'glass' || blockType === 'water';
    inst.castShadow = !isTranslucent;
    inst.receiveShadow = true;
    if (owner !== 'island') {
      inst.userData.buildingId = owner;
    }
    parent.add(inst);
    ownerMeshes.set(bucketKey, inst);
  };

  // Initialize worldVoxels from baseVoxels, then apply saved edits from localStorage
  for (const [key, voxel] of baseVoxels.entries()) {
    worldVoxels.set(key, { ...voxel });
  }

  const edits = loadVoxelEdits();
  for (const [key, val] of Object.entries(edits)) {
    const coords = parseCoordKey(key);
    if (!coords) continue;
    const [gx, gy, gz] = coords;
    if (val === null) {
      if (baseVoxels.has(key)) {
        worldVoxels.delete(key);
      } else {
        delete edits[key];
      }
    } else {
      const base = baseVoxels.get(key);
      if (base && base.type === val) {
        delete edits[key];
      } else {
        const owner: VoxelOwner = base ? base.owner : 'island';
        worldVoxels.set(key, { type: val, owner, gx, gy, gz });
      }
    }
  }

  for (const [key, voxel] of worldVoxels.entries()) {
    addToBucket(voxel.owner, voxel.type, key, voxel.gx, voxel.gy, voxel.gz);
  }

  for (const bucketKey of ownerTypeBuckets.keys()) {
    const sep = bucketKey.indexOf(':');
    if (sep <= 0) continue;
    const owner = bucketKey.slice(0, sep) as VoxelOwner;
    const blockType = bucketKey.slice(sep + 1) as BlockType;
    rebuildOwnerMesh(owner, blockType);
  }

  // ---- Classic Minecraft Black Wireframe Selection Cube ----
  const highlightBoxTemp = new THREE.BoxGeometry(S * 1.012, S * 1.012, S * 1.012);
  const highlightEdgesGeo = trackGeo(new THREE.EdgesGeometry(highlightBoxTemp));
  highlightBoxTemp.dispose();
  const highlightMat = trackMat(
    new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.78 })
  );
  const targetHighlight = new THREE.LineSegments(highlightEdgesGeo, highlightMat);
  targetHighlight.visible = false;
  targetHighlight.raycast = () => {};
  root.add(targetHighlight);

  // ---- Town Hall Minecraft Beacon Beam ----
  const thTransform = buildingTransforms.townhall;
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(thTransform.offsetX * S, (thTransform.offsetY + 13.4) * S, thTransform.offsetZ * S);
  const beaconCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const beaconAuraMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x9af6ff,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const beaconCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 14.0, 0.18)), beaconCoreMat);
  beaconCore.position.y = 7.0;
  beaconCore.userData.buildingId = 'townhall';
  const beaconAura = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 14.0, 0.38)), beaconAuraMat);
  beaconAura.position.y = 7.0;
  beaconAura.userData.buildingId = 'townhall';
  beaconGroup.add(beaconCore, beaconAura);
  buildingGroups.townhall.add(beaconGroup);

  // ---- ESF BBQ Rising Voxel Smoke Cubes (Single InstancedMesh) ----
  const restTransform = buildingTransforms.restaurant;
  const smokeLocalX = 3;
  const smokeLocalZ = -2;
  const smokeWorldBaseX =
    (restTransform.offsetX + smokeLocalX * restTransform.cos + smokeLocalZ * restTransform.sin) * S;
  const smokeWorldBaseY = (restTransform.offsetY + 9.7) * S;
  const smokeWorldBaseZ =
    (restTransform.offsetZ - smokeLocalX * restTransform.sin + smokeLocalZ * restTransform.cos) * S;

  const smokeCount = 8;
  const smokeGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.22, 0.22));
  const smokeMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xe2e6ed,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    })
  );
  const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
  smokeInst.userData.buildingId = 'restaurant';
  buildingGroups.restaurant.add(smokeInst);

  // ---- Voxel Raycast (Amanatides-Woo 3D DDA), Editing & Collision Helpers ----
  const raycastVoxel = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist = 4.5
  ): VoxelHit | null => {
    const len = Math.hypot(dir.x, dir.y, dir.z);
    if (len < 1e-8 || maxDist <= 0) return null;
    const invLen = 1 / len;
    const dx = dir.x * invLen;
    const dy = dir.y * invLen;
    const dz = dir.z * invLen;

    const maxGridDist = maxDist / S;

    // Voxel (gx, gy, gz) spans [gx - 0.5, gx + 0.5]*S in X/Z and [gy, gy + 1]*S in Y
    const ox = origin.x / S + 0.5;
    const oy = origin.y / S;
    const oz = origin.z / S + 0.5;

    let gx = Math.floor(ox);
    let gy = Math.floor(oy);
    let gz = Math.floor(oz);

    let prevGx = gx;
    let prevGy = gy;
    let prevGz = gz;

    if (worldVoxels.has(`${gx},${gy},${gz}`)) {
      return { hit: [gx, gy, gz], adjacent: [prevGx, prevGy, prevGz] };
    }

    const EPS = 1e-10;
    const stepX = dx > EPS ? 1 : dx < -EPS ? -1 : 0;
    const stepY = dy > EPS ? 1 : dy < -EPS ? -1 : 0;
    const stepZ = dz > EPS ? 1 : dz < -EPS ? -1 : 0;

    const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
    const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Infinity;

    let tMaxX = stepX > 0 ? (gx + 1 - ox) / dx : stepX < 0 ? (gx - ox) / dx : Infinity;
    let tMaxY = stepY > 0 ? (gy + 1 - oy) / dy : stepY < 0 ? (gy - oy) / dy : Infinity;
    let tMaxZ = stepZ > 0 ? (gz + 1 - oz) / dz : stepZ < 0 ? (gz - oz) / dz : Infinity;

    const maxSteps = Math.ceil(maxGridDist * 3) + 8;
    for (let i = 0; i < maxSteps; i++) {
      prevGx = gx;
      prevGy = gy;
      prevGz = gz;

      let t: number;
      if (tMaxX < tMaxY) {
        if (tMaxX < tMaxZ) {
          t = tMaxX;
          gx += stepX;
          tMaxX += tDeltaX;
        } else {
          t = tMaxZ;
          gz += stepZ;
          tMaxZ += tDeltaZ;
        }
      } else {
        if (tMaxY < tMaxZ) {
          t = tMaxY;
          gy += stepY;
          tMaxY += tDeltaY;
        } else {
          t = tMaxZ;
          gz += stepZ;
          tMaxZ += tDeltaZ;
        }
      }

      if (t > maxGridDist) break;

      if (worldVoxels.has(`${gx},${gy},${gz}`)) {
        return { hit: [gx, gy, gz], adjacent: [prevGx, prevGy, prevGz] };
      }
    }

    return null;
  };

  const placeBlock = (gx: number, gy: number, gz: number, type: EditableBlockType): boolean => {
    if (!isEditableBlockType(type)) return false;
    const x = Math.round(gx);
    const y = Math.round(gy);
    const z = Math.round(gz);
    const key = `${x},${y},${z}`;
    if (worldVoxels.has(key)) return false;

    const base = baseVoxels.get(key);
    const owner: VoxelOwner = base ? base.owner : 'island';
    worldVoxels.set(key, { type, owner, gx: x, gy: y, gz: z });
    addToBucket(owner, type, key, x, y, z);

    if (base && base.type === type) {
      delete edits[key];
    } else {
      edits[key] = type;
    }

    rebuildOwnerMesh(owner, type);
    saveVoxelEdits(edits);
    return true;
  };

  const breakBlock = (gx: number, gy: number, gz: number): boolean => {
    const x = Math.round(gx);
    const y = Math.round(gy);
    const z = Math.round(gz);
    const key = `${x},${y},${z}`;
    const existing = worldVoxels.get(key);
    if (!existing) return false;

    worldVoxels.delete(key);
    removeFromBucket(existing.owner, existing.type, key);

    if (baseVoxels.has(key)) {
      edits[key] = null;
    } else {
      delete edits[key];
    }

    rebuildOwnerMesh(existing.owner, existing.type);
    saveVoxelEdits(edits);
    return true;
  };

  const hasSolidBlock = (gx: number, gy: number, gz: number): boolean => {
    const x = Math.round(gx);
    const y = Math.round(gy);
    const z = Math.round(gz);
    if (y < -4) return true;
    return worldVoxels.has(`${x},${y},${z}`);
  };

  const setTargetHighlight = (cell: [number, number, number] | null): void => {
    if (!cell) {
      targetHighlight.visible = false;
      return;
    }
    targetHighlight.position.set(cell[0] * S, (cell[1] + 0.5) * S, cell[2] * S);
    targetHighlight.visible = true;
  };

  const resetCustomEdits = (): void => {
    const dirtyBuckets = new Set<string>(ownerMeshes.keys());
    for (const k of Object.keys(edits)) {
      delete edits[k];
    }
    worldVoxels.clear();
    ownerTypeBuckets.clear();

    for (const [key, voxel] of baseVoxels.entries()) {
      worldVoxels.set(key, { ...voxel });
      addToBucket(voxel.owner, voxel.type, key, voxel.gx, voxel.gy, voxel.gz);
      dirtyBuckets.add(`${voxel.owner}:${voxel.type}`);
    }

    for (const bucketKey of dirtyBuckets) {
      const sep = bucketKey.indexOf(':');
      if (sep <= 0) continue;
      const owner = bucketKey.slice(0, sep) as VoxelOwner;
      const blockType = bucketKey.slice(sep + 1) as BlockType;
      rebuildOwnerMesh(owner, blockType);
    }

    saveVoxelEdits(edits);
  };

  const getEditCount = (): number => Object.keys(edits).length;

  // Pre-allocated helpers for zero-allocation 60fps update()
  const tmpDummy = new THREE.Object3D();
  const targetSky = new THREE.Color();
  const targetFog = new THREE.Color();
  const targetSunColor = new THREE.Color();
  const targetHemiSky = new THREE.Color();
  const targetHemiGround = new THREE.Color();
  const targetSunPos = new THREE.Vector3();
  const targetOrbPos = new THREE.Vector3();

  const updateClouds = (elapsed: number, reducedMotion: boolean) => {
    const t = reducedMotion ? 0 : elapsed;
    for (let i = 0; i < cloudClusters.length; i++) {
      const c = cloudClusters[i];
      const span = 104;
      const wrappedX = ((((c.x + t * c.speed) + span * 0.5) % span) + span) % span - span * 0.5;
      tmpDummy.position.set(wrappedX, c.y, c.z);
      tmpDummy.rotation.set(0, 0, 0);
      tmpDummy.scale.set(c.sx, c.sy, c.sz);
      tmpDummy.updateMatrix();
      cloudInst.setMatrixAt(i, tmpDummy.matrix);
    }
    cloudInst.instanceMatrix.needsUpdate = true;
  };

  const updateSmoke = (elapsed: number, reducedMotion: boolean) => {
    const t = reducedMotion ? 0.5 : elapsed;
    for (let i = 0; i < smokeCount; i++) {
      const phase = i / smokeCount;
      const cycle = (t * 0.34 + phase) % 1.0;
      const rise = cycle * 2.1;
      const driftX = Math.sin(t * 1.4 + i * 1.3) * 0.16 * cycle;
      const driftZ = Math.cos(t * 1.1 + i * 0.9) * 0.14 * cycle;
      const puffScale = Math.sin(cycle * Math.PI) * (0.65 + cycle * 0.65);

      tmpDummy.position.set(smokeWorldBaseX + driftX, smokeWorldBaseY + rise, smokeWorldBaseZ + driftZ);
      tmpDummy.rotation.set(cycle * 0.8, cycle * 1.2, 0);
      tmpDummy.scale.setScalar(Math.max(0.001, puffScale));
      tmpDummy.updateMatrix();
      smokeInst.setMatrixAt(i, tmpDummy.matrix);
    }
    smokeInst.instanceMatrix.needsUpdate = true;
  };

  // Initialize dynamic buffers on frame 0
  updateClouds(0, false);
  updateSmoke(0, false);

  const update = (
    elapsed: number,
    dt: number,
    mode: 'day' | 'dusk' | 'night',
    _camPos: THREE.Vector3,
    _targetPos: THREE.Vector3,
    reducedMotion: boolean
  ): void => {
    const p = MOOD_PALETTES[mode];
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-3.6 * Math.min(dt, 0.1));

    // Sky, Fog & Lighting transitions
    targetSky.setHex(p.skyHex);
    targetFog.setHex(p.fogHex);
    skyColor.lerp(targetSky, alpha);
    fogColor.lerp(targetFog, alpha);
    fog.color.copy(fogColor);

    targetSunColor.setHex(p.sunColorHex);
    sunLight.color.lerp(targetSunColor, alpha);
    sunLight.intensity += (p.sunIntensity - sunLight.intensity) * alpha;
    targetSunPos.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]);
    sunLight.position.lerp(targetSunPos, alpha);

    targetHemiSky.setHex(p.hemiSkyHex);
    targetHemiGround.setHex(p.hemiGroundHex);
    hemiLight.color.lerp(targetHemiSky, alpha);
    hemiLight.groundColor.lerp(targetHemiGround, alpha);
    hemiLight.intensity += (p.hemiIntensity - hemiLight.intensity) * alpha;

    glowstoneMat.emissiveIntensity += (p.glowIntensity - glowstoneMat.emissiveIntensity) * alpha;
    starMat.opacity += (p.starOpacity - starMat.opacity) * alpha;
    stars.visible = starMat.opacity > 0.02;

    // Square Sun & Moon positioning
    sunGroup.visible = p.showSun;
    if (p.showSun) {
      targetOrbPos.set(p.sunPos[0] * 1.7, p.sunPos[1] * 1.35, p.sunPos[2] * 1.7);
      sunGroup.position.lerp(targetOrbPos, alpha);
      sunGroup.lookAt(0, 0, 0);
    }
    moonGroup.visible = p.showMoon;
    if (p.showMoon) {
      targetOrbPos.set(p.sunPos[0] * 1.7, p.sunPos[1] * 1.35, p.sunPos[2] * 1.7);
      moonGroup.position.lerp(targetOrbPos, alpha);
      moonGroup.lookAt(0, 0, 0);
    }

    // Animated Minecraft effects (paused gracefully when reducedMotion is enabled)
    if (!reducedMotion) {
      updateClouds(elapsed, false);
      updateSmoke(elapsed, false);

      textures.water.offset.x = (elapsed * 0.035) % 1;
      textures.water.offset.y = (elapsed * 0.022) % 1;

      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.4);
      beaconGroup.rotation.y = elapsed * 0.7;
      beaconCoreMat.opacity = 0.33 + pulse * 0.1;
      beaconAuraMat.opacity = 0.32 + pulse * 0.1;
      beaconAura.scale.set(1 + pulse * 0.08, 1, 1 + pulse * 0.08);
    }
  };

  const dispose = (): void => {
    scene.remove(root);
    for (const inst of ownerMeshes.values()) {
      inst.dispose();
    }
    ownerMeshes.clear();
    for (const g of geometries) {
      g.dispose();
    }
    for (const m of materialsToDispose) {
      m.dispose();
    }
    for (const tex of Object.values(textures) as THREE.CanvasTexture[]) {
      tex.dispose();
    }
  };

  return {
    root,
    buildingGroups,
    selectionRings,
    raycastVoxel,
    placeBlock,
    breakBlock,
    hasSolidBlock,
    setTargetHighlight,
    resetCustomEdits,
    getEditCount,
    update,
    dispose,
  };
}
