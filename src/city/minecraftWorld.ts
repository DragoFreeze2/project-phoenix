import * as THREE from 'three';
import type { BuildingId } from '../types/phoenix';
import { BUILDING_LAYOUT, type BuildingPlacement } from './environment';
import { createMinecraftTextures, type MinecraftTextures } from './minecraftTextures';
import { createMinecraftBuildingSigns } from './minecraftSigns';
import { createMinecraftPhoenixMob } from './minecraftPhoenixMob';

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
  | 'glowstone'
  | 'water';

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
  { type: 'water', label: 'Water', textureFile: 'water.png' },
];

export const VOXEL_SIZE = 0.45; // Voxel unit size (18 * 0.45 = 8.10 world units for outer buildings)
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
  getBlockMaterial: (type: EditableBlockType) => THREE.Material | THREE.Material[];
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

type BlockType = EditableBlockType;
type VoxelOwner = BuildingId | 'island';

const VOXEL_EDITS_STORAGE_KEY = 'phoenix_mc_voxel_edits_v2';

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
  'water',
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

const MC_GRID_OFFSETS: Record<BuildingId, [number, number, number]> = {
  townhall: [0, 1, 0],
  masjid: [18, 0, -18],
  restaurant: [18, 0, 18],
  dojo: [-18, 0, 18],
  gym: [-18, 0, -18],
};

const MC_GRID_STEPS: Record<BuildingId, number> = {
  townhall: 0,    // faces +Z (South, toward front pier)
  gym: 1,         // NW corner -> faces +X (East, toward center)
  dojo: 1,        // SW corner -> faces +X (East, toward center)
  masjid: 3,      // NE corner -> faces -X (West, toward center)
  restaurant: 3,  // SE corner -> faces -X (West, toward center)
};

function getBuildingGridTransform(spec: BuildingPlacement): BuildingGridTransform {
  const [offsetX, offsetY, offsetZ] = MC_GRID_OFFSETS[spec.id];
  const steps = MC_GRID_STEPS[spec.id];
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
  // Checkered Quartz & Sandstone floor at dais level (local gy = -1, world gy = 0)
  for (let z = -6; z <= 6; z++) {
    for (let x = -6; x <= 6; x++) {
      const isBorder = Math.abs(x) === 6 || Math.abs(z) === 6;
      const mat: BlockType = isBorder ? 'quartz' : (x + z) % 2 === 0 ? 'quartz' : 'sandstone';
      batch.set(mat, x, -1, z);
    }
  }

  // 13x13 Sandstone hall walls, 6 blocks tall (gy = 0..5)
  batch.hollowWalls('sandstone', -6, 0, -6, 6, 5, 6);

  // Exterior Quartz colonnade pillars (gy = 0..6)
  for (let y = 0; y <= 6; y++) {
    for (const px of [-6, 6]) {
      for (const pz of [-6, -3, 0, 3, 6]) {
        batch.set('quartz', px, y, pz);
      }
    }
    for (const pz of [-6, 6]) {
      for (const px of [-3, 3]) {
        batch.set('quartz', px, y, pz);
      }
    }
  }

  // Grand 3-block-wide x 3-block-tall arched front entrance (+Z)
  for (let y = 0; y <= 2; y++) {
    batch.clear(-1, y, 6);
    batch.clear(0, y, 6);
    batch.clear(1, y, 6);
  }
  batch.clear(0, 3, 6);
  batch.set('goldBlock', -2, 3, 6);
  batch.set('goldBlock', -1, 3, 6);
  batch.set('goldBlock', 0, 4, 6);
  batch.set('goldBlock', 1, 3, 6);
  batch.set('goldBlock', 2, 3, 6);
  batch.set('glowstone', -4, 2, 6);
  batch.set('glowstone', 4, 2, 6);
  batch.set('glowstone', -2, 4, 6);
  batch.set('glowstone', 2, 4, 6);

  // Tall side & rear glass windows with warm glowstone headers
  for (const s of [-1, 1]) {
    for (let y = 1; y <= 3; y++) {
      for (const gz of [-2, -1, 1, 2]) {
        batch.set('glass', s * 6, y, gz);
      }
    }
    batch.set('glowstone', s * 6, 4, -2);
    batch.set('glowstone', s * 6, 4, 2);
  }
  for (let y = 1; y <= 3; y++) {
    for (const gx of [-2, -1, 1, 2]) {
      batch.set('glass', gx, y, -6);
    }
  }
  batch.set('glowstone', -2, 4, -6);
  batch.set('glowstone', 2, 4, -6);

  // Interior: 4 Quartz columns framing the central hall (gy = 0..5)
  for (const cx of [-3, 3]) {
    for (const cz of [-3, 3]) {
      for (let y = 0; y <= 5; y++) {
        batch.set('quartz', cx, y, cz);
      }
    }
  }

  // Interior: Central 3x3 Gold Block Beacon Pedestal (gy = 0)
  batch.fill('goldBlock', -1, 0, -1, 1, 0, 1);

  // Interior: Raised Gold-Trimmed Podium / Throne along back wall (-Z)
  batch.fill('quartz', -2, 0, -5, 2, 0, -4);
  batch.set('goldBlock', -2, 0, -4);
  batch.set('goldBlock', 2, 0, -4);
  batch.set('netherBrick', 0, 0, -5);
  batch.set('goldBlock', -1, 0, -5);
  batch.set('goldBlock', 1, 0, -5);
  batch.set('goldBlock', 0, 1, -5);
  batch.set('goldBlock', 0, 2, -5);
  batch.set('glowstone', -2, 1, -5);
  batch.set('glowstone', 2, 1, -5);

  // Roof deck rim (gy = 6) with open center skylight into hollow dome
  for (let z = -6; z <= 6; z++) {
    for (let x = -6; x <= 6; x++) {
      if (Math.abs(x) >= 4 || Math.abs(z) >= 4) {
        batch.set('quartz', x, 6, z);
      }
    }
  }
  // Upper gold parapet gallery & corner glowstone braziers (gy = 7..8)
  batch.hollowWalls('goldBlock', -6, 7, -6, 6, 7, 6);
  for (const s of [-4, -2, 2, 4]) {
    batch.clear(s, 7, -6);
    batch.clear(s, 7, 6);
    batch.clear(-6, 7, s);
    batch.clear(6, 7, s);
  }
  for (const cx of [-6, 6]) {
    for (const cz of [-6, 6]) {
      batch.set('glowstone', cx, 8, cz);
    }
  }

  // Interior Hanging Glowstone Chandelier ring suspended around beacon shaft (gy = 6..7)
  for (const [cx, cz] of [
    [-2, 0],
    [2, 0],
    [0, -2],
    [0, 2],
  ]) {
    batch.set('ironBlock', cx, 7, cz);
    batch.set('glowstone', cx, 6, cz);
  }

  // Hollow Stepped Gold Block Dome (gy = 7..12)
  batch.hollowWalls('quartz', -4, 7, -4, 4, 7, 4);
  batch.clear(-4, 7, -4);
  batch.clear(4, 7, -4);
  batch.clear(-4, 7, 4);
  batch.clear(4, 7, 4);

  batch.hollowWalls('goldBlock', -4, 8, -4, 4, 8, 4);
  batch.clear(-4, 8, -4);
  batch.clear(4, 8, -4);
  batch.clear(-4, 8, 4);
  batch.clear(4, 8, 4);

  batch.hollowWalls('goldBlock', -3, 9, -3, 3, 10, 3);
  batch.clear(-3, 10, -3);
  batch.clear(3, 10, -3);
  batch.clear(-3, 10, 3);
  batch.clear(3, 10, 3);

  batch.hollowWalls('goldBlock', -2, 11, -2, 2, 11, 2);
  batch.clear(-2, 11, -2);
  batch.clear(2, 11, -2);
  batch.clear(-2, 11, 2);
  batch.clear(2, 11, 2);

  batch.fill('goldBlock', -1, 12, -1, 1, 12, 1);
  // Glass skylight apex so the central beacon beam shoots straight through the dome
  batch.set('glass', 0, 12, 0);
}

function buildMasjidVoxels(batch: VoxelBatch): void {
  // Clean sandstone & quartz prayer floor with dark-oak/gold prayer-row lines (gy = -1)
  for (let z = -6; z <= 6; z++) {
    for (let x = -6; x <= 6; x++) {
      if (Math.abs(x) === 6 || Math.abs(z) === 6) {
        batch.set('sandstone', x, -1, z);
      } else if (z === -3 || z === 0 || z === 3) {
        batch.set(x === 0 ? 'goldBlock' : 'darkOakPlanks', x, -1, z);
      } else {
        batch.set((x + z) % 2 === 0 ? 'sandstone' : 'quartz', x, -1, z);
      }
    }
  }
  // Front entrance landing step
  batch.fill('quartz', -1, -1, 7, 1, -1, 7);

  // 13x13 Sandstone sanctuary walls, 6 blocks tall (gy = 0..5)
  batch.hollowWalls('sandstone', -6, 0, -6, 6, 5, 6);
  for (let y = 0; y <= 5; y++) {
    for (const cx of [-6, 6]) {
      for (const cz of [-6, 6]) {
        batch.set('quartz', cx, y, cz);
      }
    }
  }
  batch.hollowWalls('quartz', -6, 5, -6, 6, 5, 6);

  // Wide 3-block-wide x 3-block-tall sandstone archway facing the plaza (+Z)
  for (let y = 0; y <= 2; y++) {
    batch.clear(-1, y, 6);
    batch.clear(0, y, 6);
    batch.clear(1, y, 6);
  }
  batch.clear(0, 3, 6);
  for (let y = 0; y <= 3; y++) {
    batch.set('quartz', -2, y, 6);
    batch.set('quartz', 2, y, 6);
  }
  batch.set('goldBlock', -1, 3, 6);
  batch.set('goldBlock', 0, 4, 6);
  batch.set('goldBlock', 1, 3, 6);
  batch.set('glowstone', -3, 2, 6);
  batch.set('glowstone', 3, 2, 6);

  // Glowing side & back windows
  for (const s of [-1, 1]) {
    for (const oz of [-3, 0, 3]) {
      batch.set('glass', s * 6, 1, oz);
      batch.set('glass', s * 6, 2, oz);
      batch.set('glowstone', s * 6, 3, oz);
    }
  }
  for (const ox of [-4, -3, 3, 4]) {
    batch.set('glass', ox, 2, -6);
    batch.set('glowstone', ox, 3, -6);
  }

  // Interior: Carved Mihrab niche on far Qibla wall (gz = -6..-7, gx = -1..1)
  batch.fill('sandstone', -1, 0, -7, 1, 4, -7);
  for (let y = 0; y <= 3; y++) {
    batch.clear(0, y, -6);
    batch.set('goldBlock', -1, y, -6);
    batch.set('goldBlock', 1, y, -6);
  }
  batch.set('goldBlock', 0, 4, -6);
  batch.set('glowstone', 0, 3, -7);

  // Interior: Stepped oak Minbar (3 steps) right beside the Mihrab (gx = 2, gz = -3..-5)
  batch.set('oakPlanks', 2, 0, -3);
  batch.fill('oakPlanks', 2, 0, -4, 2, 1, -4);
  batch.fill('oakPlanks', 2, 0, -5, 2, 2, -5);
  batch.set('darkOakPlanks', 2, 3, -5);
  batch.set('goldBlock', 2, 4, -5);

  // Interior: 4 sandstone prayer hall pillars (gy = 0..5)
  for (const px of [-4, 4]) {
    for (const pz of [-4, 4]) {
      batch.set('quartz', px, 0, pz);
      for (let y = 1; y <= 4; y++) {
        batch.set('sandstone', px, y, pz);
      }
      batch.set('quartz', px, 5, pz);
    }
  }

  // Roof deck rim (gy = 6) with open center under the hollow dome
  for (let z = -6; z <= 6; z++) {
    for (let x = -6; x <= 6; x++) {
      if (Math.abs(x) >= 4 || Math.abs(z) >= 4) {
        batch.set('sandstone', x, 6, z);
      }
    }
  }

  // Tall Hollow Stepped Gold Block Dome (gy = 6..13)
  batch.hollowWalls('quartz', -4, 6, -4, 4, 6, 4);
  batch.clear(-4, 6, -4);
  batch.clear(4, 6, -4);
  batch.clear(-4, 6, 4);
  batch.clear(4, 6, 4);

  batch.hollowWalls('goldBlock', -4, 7, -4, 4, 8, 4);
  batch.clear(-4, 7, -4);
  batch.clear(4, 7, -4);
  batch.clear(-4, 7, 4);
  batch.clear(4, 7, 4);
  batch.clear(-4, 8, -4);
  batch.clear(4, 8, -4);
  batch.clear(-4, 8, 4);
  batch.clear(4, 8, 4);

  batch.hollowWalls('goldBlock', -3, 9, -3, 3, 10, 3);
  batch.clear(-3, 10, -3);
  batch.clear(3, 10, -3);
  batch.clear(-3, 10, 3);
  batch.clear(3, 10, 3);

  batch.hollowWalls('goldBlock', -2, 11, -2, 2, 11, 2);
  batch.clear(-2, 11, -2);
  batch.clear(2, 11, -2);
  batch.clear(-2, 11, 2);
  batch.clear(2, 11, 2);

  batch.fill('goldBlock', -1, 12, -1, 1, 12, 1);
  batch.set('goldBlock', 0, 13, 0);

  // Hanging Glowstone Chandelier suspended from center of hollow dome (gy = 6..11)
  for (let y = 7; y <= 11; y++) {
    batch.set('ironBlock', 0, y, 0);
  }
  batch.set('goldBlock', 0, 6, 0);
  batch.set('glowstone', -1, 6, 0);
  batch.set('glowstone', 1, 6, 0);
  batch.set('glowstone', 0, 6, -1);
  batch.set('glowstone', 0, 6, 1);
  batch.set('goldBlock', -2, 6, 0);
  batch.set('goldBlock', 2, 6, 0);
  batch.set('goldBlock', 0, 6, -2);
  batch.set('goldBlock', 0, 6, 2);

  // Slender Minaret at back-right (gx = 6, gz = -6)
  for (let y = 0; y <= 11; y++) {
    batch.set('sandstone', 6, y, -6);
  }
  for (let dz = -7; dz <= -5; dz++) {
    for (let dx = 5; dx <= 7; dx++) {
      if (dx === 6 && dz === -6) continue;
      batch.set('quartz', dx, 11, dz);
    }
  }
  batch.set('glowstone', 5, 12, -6);
  batch.set('glowstone', 7, 12, -6);
  batch.set('glowstone', 6, 12, -5);
  batch.set('glowstone', 6, 12, -7);
  batch.set('glowstone', 6, 12, -6);
  batch.set('glowstone', 6, 13, -6);
  batch.set('quartz', 6, 14, -6);
  batch.set('goldBlock', 6, 15, -6);
  batch.set('goldBlock', 6, 16, -6);
}

function buildRestaurantVoxels(batch: VoxelBatch): void {
  // 11x11 footprint: Cabin (gx -5..5, gz -5..3) + Front covered porch (gz 4..5)
  batch.fill('oakPlanks', -5, -1, -5, 5, -1, 5);
  for (let x = -5; x <= 5; x++) {
    batch.set('cobblestone', x, -1, 5);
  }

  // Dark Oak & Oak Plank smokehouse cabin walls (gy = 0..4, 5 blocks tall)
  batch.hollowWalls('darkOakPlanks', -5, 0, -5, 5, 4, 3);
  for (let x = -4; x <= 4; x++) {
    batch.set('oakPlanks', x, 2, -5);
    batch.set('oakPlanks', x, 2, 3);
  }
  // Oak log corner & porch posts
  for (let y = 0; y <= 4; y++) {
    for (const cx of [-5, 5]) {
      batch.set('oakLog', cx, y, -5);
      batch.set('oakLog', cx, y, 3);
      batch.set('oakLog', cx, y, 5);
    }
    if (y <= 3) {
      batch.set('oakLog', -2, y, 5);
      batch.set('oakLog', 2, y, 5);
    }
  }

  // Wide 3-block walk-in front entrance (gx = -1..1, gy = 0..2, gz = 3)
  for (let y = 0; y <= 2; y++) {
    batch.clear(-1, y, 3);
    batch.clear(0, y, 3);
    batch.clear(1, y, 3);
  }
  // Warm diner front & side glass windows + porch lanterns
  for (let y = 1; y <= 2; y++) {
    for (const gx of [-4, -3, 3, 4]) {
      batch.set('glass', gx, y, 3);
    }
    for (const gz of [-2, -1, 0]) {
      batch.set('glass', -5, y, gz);
      batch.set('glass', 5, y, gz);
    }
  }
  batch.set('glowstone', -2, 2, 3);
  batch.set('glowstone', 2, 2, 3);
  batch.set('glowstone', -2, 3, 5);
  batch.set('glowstone', 2, 3, 5);

  // Interior: Long Serving Counter (left-back, gx = -4..-1, gz = -2)
  for (let x = -4; x <= -1; x++) {
    batch.set(x === -1 ? 'oakPlanks' : 'darkOakPlanks', x, 0, -2);
  }
  batch.set('glowstone', -3, 2, -4);

  // Interior: Glowing BBQ Brick Smoker Oven along back wall (gx = 2..4, gz = -4)
  batch.fill('cobblestone', 2, 0, -4, 4, 2, -4);
  batch.set('glowstone', 3, 0, -4);
  batch.set('glowstone', 3, 1, -4);
  batch.set('stoneBrick', 2, 3, -4);
  batch.set('stoneBrick', 3, 3, -4);
  batch.set('stoneBrick', 4, 3, -4);

  // Prominent cobblestone smoker chimney rising through roof (gx = 3, gz = -4, gy = 4..10)
  for (let y = 4; y <= 9; y++) {
    batch.set('cobblestone', 3, y, -4);
  }
  batch.set('stoneBrick', 3, 10, -4);

  // Interior: 2 Dining Tables with Benches (front-left and front-right)
  batch.set('oakLog', -3, 0, 0);
  batch.set('oakPlanks', -4, 0, 0);
  batch.set('oakPlanks', -3, 0, 1);

  batch.set('oakLog', 3, 0, 0);
  batch.set('oakPlanks', 4, 0, 0);
  batch.set('oakPlanks', 3, 0, 1);

  // Overhead warm smokehouse lanterns
  batch.set('glowstone', -2, 4, 0);
  batch.set('glowstone', 2, 4, 0);

  // Hollow Pitched Stepped Dark-Oak & Oak-Plank Gable Roof + Covered Porch Roof (gy = 4..8)
  batch.fill('darkOakPlanks', -6, 4, 4, 6, 4, 6);
  batch.fill('darkOakPlanks', -6, 4, -6, 6, 4, -4);
  batch.fill('darkOakPlanks', -6, 4, -3, -5, 4, 3);
  batch.fill('darkOakPlanks', 5, 4, -3, 6, 4, 3);

  batch.fill('darkOakPlanks', -6, 5, -4, 6, 5, -3);
  batch.fill('darkOakPlanks', -6, 5, 2, 6, 5, 3);
  batch.fill('oakPlanks', -6, 6, -2, 6, 6, -2);
  batch.fill('oakPlanks', -6, 6, 1, 6, 6, 1);
  batch.fill('oakPlanks', -6, 7, -1, 6, 7, 0);
  // Gable end fill at gx = ±5
  for (const gx of [-5, 5]) {
    batch.fill('darkOakPlanks', gx, 5, -2, gx, 5, 1);
    batch.fill('oakPlanks', gx, 6, -1, gx, 6, 0);
  }
}

function buildDojoVoxels(batch: VoxelBatch): void {
  // 11x11 Dojo footprint: Hall (gx -5..5, gz -6..4) + Torii gate out front (gz = 7)
  // Bright oak tatami mat floor framed with dark-oak border (gy = -1)
  for (let z = -6; z <= 4; z++) {
    for (let x = -5; x <= 5; x++) {
      const isBorder = Math.abs(x) === 5 || z === -6 || z === 4 || x === 0 || z === -1;
      batch.set(isBorder ? 'darkOakPlanks' : 'oakPlanks', x, -1, z);
    }
  }
  // Stone-brick approach walk from Torii gate to doorway
  batch.fill('stoneBrick', -1, -1, 5, 1, -1, 7);

  // Tier 1: White Quartz & Oak column Dojo walls (gy = 0..4, 5 blocks tall)
  batch.hollowWalls('quartz', -5, 0, -6, 5, 4, 4);
  for (let y = 0; y <= 4; y++) {
    for (const cx of [-5, 5]) {
      for (const cz of [-6, 4]) {
        batch.set('oakLog', cx, y, cz);
      }
    }
  }

  // Wide 3-block-wide x 3-block-tall front entrance (gx = -1..1, gy = 0..2, gz = 4)
  for (let y = 0; y <= 2; y++) {
    batch.clear(-1, y, 4);
    batch.clear(0, y, 4);
    batch.clear(1, y, 4);
  }
  for (let x = -2; x <= 2; x++) {
    batch.set('netherBrick', x, 3, 4);
  }

  // Shoji glass windows along side walls
  for (const sx of [-5, 5]) {
    for (let y = 1; y <= 2; y++) {
      for (const gz of [-3, -2, 0, 1]) {
        batch.set('glass', sx, y, gz);
      }
    }
  }

  // Interior: 4 Corner Glowstone Paper Lanterns
  for (const lx of [-4, 4]) {
    for (const lz of [-5, 3]) {
      batch.set('darkOakPlanks', lx, 0, lz);
      batch.set('glowstone', lx, 1, lz);
    }
  }

  // Interior: Raised Sensei Shrine Platform at the back (gz = -5..-4)
  batch.fill('darkOakPlanks', -2, 0, -5, 2, 0, -4);
  batch.set('goldBlock', 0, 1, -5);
  batch.set('netherBrick', 0, 2, -5);
  batch.set('glowstone', -2, 1, -5);
  batch.set('glowstone', 2, 1, -5);

  // Interior: Hanging Heavy Punching Bag suspended from ceiling beam (gx = -3, gz = -1)
  for (let x = -4; x <= 4; x++) {
    batch.set('oakLog', x, 5, -1);
  }
  batch.set('ironBlock', -3, 4, -1);
  batch.set('netherBrick', -3, 3, -1);
  batch.set('obsidian', -3, 2, -1);
  batch.set('obsidian', -3, 1, -1);

  // Sweeping Red Nether Brick Pagoda Roof 1 (hollow interior, gy = 5..6)
  batch.hollowWalls('netherBrick', -7, 5, -8, 7, 5, 6);
  batch.hollowWalls('netherBrick', -6, 5, -7, 6, 5, 5);
  batch.hollowWalls('netherBrick', -5, 6, -6, 5, 6, 4);
  for (const cx of [-7, 7]) {
    for (const cz of [-8, 6]) {
      batch.set('netherBrick', cx, 6, cz);
    }
  }

  // Tier 2: Upper hollow sanctum (gy = 6..7)
  batch.hollowWalls('quartz', -3, 6, -4, 3, 7, 2);
  for (let y = 6; y <= 7; y++) {
    for (const cx of [-3, 3]) {
      for (const cz of [-4, 2]) {
        batch.set('oakLog', cx, y, cz);
      }
    }
  }
  batch.set('glowstone', 0, 7, 2);
  batch.set('glowstone', -3, 7, -1);
  batch.set('glowstone', 3, 7, -1);

  // Sweeping Red Nether Brick Pagoda Roof 2 + Golden Finial (gy = 8..12)
  batch.fill('netherBrick', -5, 8, -6, 5, 8, 4);
  for (const cx of [-5, 5]) {
    for (const cz of [-6, 4]) {
      batch.set('netherBrick', cx, 9, cz);
    }
  }
  batch.fill('netherBrick', -3, 9, -4, 3, 9, 2);
  batch.fill('netherBrick', -1, 10, -2, 1, 10, 0);
  batch.set('goldBlock', 0, 11, -1);
  batch.set('goldBlock', 0, 12, -1);

  // Iconic Crimson Torii Gate out front (gz = 7, clear 3-block passage gx = -1..1)
  batch.set('obsidian', -2, 0, 7);
  batch.set('obsidian', 2, 0, 7);
  for (let y = 1; y <= 4; y++) {
    batch.set('netherBrick', -2, y, 7);
    batch.set('netherBrick', 2, y, 7);
  }
  for (let x = -3; x <= 3; x++) {
    batch.set('netherBrick', x, 3, 7);
  }
  for (let x = -4; x <= 4; x++) {
    batch.set('netherBrick', x, 4, 7);
  }
  batch.set('netherBrick', -5, 5, 7);
  batch.set('netherBrick', -4, 5, 7);
  batch.set('netherBrick', 4, 5, 7);
  batch.set('netherBrick', 5, 5, 7);
  batch.set('goldBlock', 0, 4, 7);
  batch.set('glowstone', 0, 3, 7);
}

function buildGymVoxels(batch: VoxelBatch): void {
  // 11x11 Stone-Brick & Obsidian rubber-mat floor (gy = -1)
  for (let z = -5; z <= 5; z++) {
    for (let x = -5; x <= 5; x++) {
      const inLiftingZone = Math.abs(x) >= 2 && Math.abs(x) <= 4 && z >= -4 && z <= 3;
      batch.set(inLiftingZone ? 'obsidian' : 'stoneBrick', x, -1, z);
    }
  }

  // Stone Brick & Iron Block walls (gy = 0..5, 6 blocks tall)
  batch.hollowWalls('stoneBrick', -5, 0, -5, 5, 5, 5);
  for (let y = 0; y <= 5; y++) {
    for (const cx of [-5, 5]) {
      for (const cz of [-5, 5]) {
        batch.set('ironBlock', cx, y, cz);
      }
    }
  }

  // Bright floor-to-ceiling glass storefront windows (+Z)
  for (let y = 0; y <= 4; y++) {
    for (let x = -4; x <= 4; x++) {
      batch.set('glass', x, y, 5);
    }
  }
  // Wide 3-block glass-framed front entrance (gx = -1..1, gy = 0..2, gz = 5)
  for (let y = 0; y <= 2; y++) {
    batch.clear(-1, y, 5);
    batch.clear(0, y, 5);
    batch.clear(1, y, 5);
  }
  for (let y = 0; y <= 3; y++) {
    batch.set('ironBlock', -2, y, 5);
    batch.set('ironBlock', 2, y, 5);
  }
  batch.set('ironBlock', -1, 3, 5);
  batch.set('ironBlock', 0, 3, 5);
  batch.set('ironBlock', 1, 3, 5);

  // Side glass windows
  for (const s of [-1, 1]) {
    for (let y = 1; y <= 3; y++) {
      for (let z = -2; z <= 2; z++) {
        batch.set('glass', s * 5, y, z);
      }
    }
  }

  // Interior: 2 Squat Rack / Bench Press Stations (left gx = -3, right gx = +3)
  for (const sx of [-3, 3]) {
    batch.set('ironBlock', sx - 1, 0, -3);
    batch.set('ironBlock', sx - 1, 1, -3);
    batch.set('ironBlock', sx + 1, 0, -3);
    batch.set('ironBlock', sx + 1, 1, -3);
    batch.set('obsidian', sx - 1, 2, -3);
    batch.set('ironBlock', sx, 2, -3);
    batch.set('obsidian', sx + 1, 2, -3);
    batch.set('darkOakPlanks', sx, 0, -2);
    batch.set('darkOakPlanks', sx, 0, -1);
  }

  // Interior: Dumbbell Rack along left side wall (gx = -4, gz = 1..3)
  batch.set('ironBlock', -4, 0, 1);
  batch.set('ironBlock', -4, 0, 2);
  batch.set('ironBlock', -4, 0, 3);
  batch.set('obsidian', -4, 1, 1);
  batch.set('obsidian', -4, 1, 3);

  // Roof deck with obsidian trim & overhead glowstone light strips (gy = 5..6)
  batch.fill('ironBlock', -5, 6, -5, 5, 6, 5);
  batch.hollowWalls('obsidian', -5, 6, -5, 5, 6, 5);
  for (let z = -3; z <= 3; z++) {
    batch.set('glowstone', -2, 5, z);
    batch.set('glowstone', 2, 5, z);
  }

  // Giant Iron & Obsidian Voxel Barbell mounted on the roof! (gy = 7..9)
  batch.set('ironBlock', -2, 7, 0);
  batch.set('ironBlock', 2, 7, 0);
  for (let x = -5; x <= 5; x++) {
    batch.set('ironBlock', x, 8, 0);
  }
  for (const wx of [-4, 4]) {
    for (let y = 7; y <= 9; y++) {
      for (let z = -1; z <= 1; z++) {
        batch.set(y === 8 && z === 0 ? 'ironBlock' : 'obsidian', wx, y, z);
      }
    }
  }
}

interface MoodPalette {
  skyHex: number;
  skyZenithHex: number;
  skyHorizonHex: number;
  fogHex: number;
  sunColorHex: number;
  sunGlowHex: number;
  sunGlowStrength: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  orbPos: [number, number, number];
  fillColorHex: number;
  fillIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  waterDeepHex: number;
  waterShallowHex: number;
  cloudTintHex: number;
  glowIntensity: number;
  glowLightIntensity: number;
  starOpacity: number;
  showSun: boolean;
  showMoon: boolean;
}

const MOOD_PALETTES: Record<'day' | 'dusk' | 'night', MoodPalette> = {
  day: {
    skyHex: 0xbce3ff,
    skyZenithHex: 0x2b6fe8,
    skyHorizonHex: 0xbce3ff,
    fogHex: 0xbce3ff,
    sunColorHex: 0xffe6ad,
    sunGlowHex: 0xffe49e,
    sunGlowStrength: 0.78,
    sunIntensity: 1.55,
    sunPos: [26, 38, 20],
    orbPos: [40, 44, -42],
    fillColorHex: 0x84b8ff,
    fillIntensity: 0.40,
    hemiSkyHex: 0xd4ebff,
    hemiGroundHex: 0x557544,
    hemiIntensity: 0.92,
    waterDeepHex: 0x0c4a8a,
    waterShallowHex: 0x20b4d6,
    cloudTintHex: 0xf4f8ff,
    glowIntensity: 1.05,
    glowLightIntensity: 2.6,
    starOpacity: 0.0,
    showSun: true,
    showMoon: false,
  },
  dusk: {
    skyHex: 0xf08749,
    skyZenithHex: 0x31245b,
    skyHorizonHex: 0xf08749,
    fogHex: 0xf08749,
    sunColorHex: 0xffa652,
    sunGlowHex: 0xff9b3d,
    sunGlowStrength: 1.25,
    sunIntensity: 1.42,
    sunPos: [34, 14, 18],
    orbPos: [46, 15, -42],
    fillColorHex: 0x7c74c8,
    fillIntensity: 0.36,
    hemiSkyHex: 0xffb984,
    hemiGroundHex: 0x442f3a,
    hemiIntensity: 0.78,
    waterDeepHex: 0x162447,
    waterShallowHex: 0x32647d,
    cloudTintHex: 0xffcaa6,
    glowIntensity: 1.55,
    glowLightIntensity: 4.2,
    starOpacity: 0.28,
    showSun: true,
    showMoon: false,
  },
  night: {
    skyHex: 0x121e3e,
    skyZenithHex: 0x040714,
    skyHorizonHex: 0x121e3e,
    fogHex: 0x121e3e,
    sunColorHex: 0x90b4ff,
    sunGlowHex: 0x8fb5ff,
    sunGlowStrength: 0.56,
    sunIntensity: 0.88,
    sunPos: [-24, 32, 18],
    orbPos: [-34, 38, -40],
    fillColorHex: 0x385898,
    fillIntensity: 0.28,
    hemiSkyHex: 0x38528a,
    hemiGroundHex: 0x141b2b,
    hemiIntensity: 0.62,
    waterDeepHex: 0x050d1e,
    waterShallowHex: 0x0f284b,
    cloudTintHex: 0x47597e,
    glowIntensity: 2.15,
    glowLightIntensity: 5.4,
    starOpacity: 1.0,
    showSun: false,
    showMoon: true,
  },
};

const MC_SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MC_SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunGlowColor;
  uniform float uSunGlowStrength;

  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = dir.y;

    float upT = pow(clamp(y, 0.0001, 1.0), 0.56);
    vec3 skyCol = mix(uHorizon, uZenith, upT);

    float horizonBand = exp(-abs(y) * 9.0);
    skyCol = mix(skyCol, uHorizon, horizonBand * 0.38);

    vec3 belowCol = mix(uHorizon, uZenith * 0.55, smoothstep(0.0, -0.35, y));
    vec3 col = mix(belowCol, skyCol, smoothstep(-0.04, 0.02, y));

    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0001);
    float haloWide = pow(sunDot, 5.0) * 0.36;
    float haloTight = pow(sunDot, 28.0) * 0.52;
    float aboveMask = smoothstep(-0.12, 0.08, y);
    col += uSunGlowColor * (haloWide + haloTight) * uSunGlowStrength * aboveMask;

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const MC_OCEAN_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float wx = wp.x;
    float wz = wp.z;
    wp.y += sin(wx * 0.9 + uTime * 1.8) * 0.05 + cos(wz * 1.1 - uTime * 1.4) * 0.04;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const MC_OCEAN_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uWaterTex;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform float uIslandRadius;

  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vec2 p = vWorldPos.xz;
    float distFromCenter = length(p);
    vec3 viewVec = cameraPosition - vWorldPos;
    float camDist = length(viewVec);
    vec3 V = viewVec / max(camDist, 0.0001);

    float rippleAtten = smoothstep(88.0, 14.0, camDist);

    // 3 overlapping directional ripple waves + analytical derivatives
    float p1 = p.x * 1.45 + p.y * 0.95 - uTime * 2.15;
    float p2 = -p.x * 1.15 + p.y * 1.65 + uTime * 1.75;
    float p3 = p.x * 0.60 - p.y * 2.05 - uTime * 2.60;

    float c1 = cos(p1) * 0.042;
    float c2 = cos(p2) * 0.034;
    float c3 = cos(p3) * 0.024;
    float waveHeight = sin(p1) * 0.042 + sin(p2) * 0.034 + sin(p3) * 0.024;

    float dHdx = (1.45 * c1 - 1.15 * c2 + 0.60 * c3) * rippleAtten;
    float dHdz = (0.95 * c1 + 1.65 * c2 - 2.05 * c3) * rippleAtten;
    vec3 N = normalize(vec3(-dHdx, 1.0, -dHdz));

    // Real Minecraft water texture (.mcpack compatible) with wave-distorted UVs
    vec2 waterUv = vUv * 120.0 + vec2(uTime * 0.055, uTime * 0.032) + N.xz * 0.32;
    vec3 texSample = texture2D(uWaterTex, waterUv).rgb;
    float texDetail = clamp(dot(texSample, vec3(0.30, 0.59, 0.11)) * 1.55, 0.58, 1.42);

    float shallowMask = 1.0 - smoothstep(uIslandRadius - 0.6, uIslandRadius + 14.5, distFromCenter);
    vec3 depthCol = mix(uDeepColor, uShallowColor, shallowMask);
    float moodLuma = clamp(max(uShallowColor.r, max(uShallowColor.g, uShallowColor.b)) * 1.45, 0.18, 1.2);
    vec3 waterBase = mix(depthCol * texDetail, texSample * moodLuma, 0.34);

    // Schlick Fresnel sky reflection
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(max(1.0 - NdotV, 0.0001), 5.0);
    vec3 reflectDir = reflect(-V, N);
    float skyMix = clamp(reflectDir.y * 0.85 + 0.12, 0.0001, 1.0);
    vec3 skyRefl = mix(uSkyHorizon, uSkyTop, pow(skyMix, 0.65));
    vec3 col = mix(waterBase, skyRefl, clamp(0.12 + fresnel * 0.72, 0.0, 0.84));

    // Sun / Moon specular sparkles across the waves
    vec3 sunDir = normalize(uSunDir);
    float specAlign = max(dot(reflectDir, sunDir), 0.0001);
    float specSharp = pow(specAlign, 96.0) * 1.65;
    float specSoft = pow(specAlign, 18.0) * 0.18;
    col += uSunColor * (specSharp + specSoft) * (0.35 + 0.65 * fresnel);

    // Soft cyan-white shoreline foam shimmer around uIslandRadius (15.2..16.8)
    float shoreBand = smoothstep(15.05, 15.65, distFromCenter) * (1.0 - smoothstep(15.85, 16.85, distFromCenter));
    float foamWave = 0.5 + 0.5 * sin(distFromCenter * 8.5 - uTime * 2.4 + waveHeight * 24.0);
    float foamMask = shoreBand * smoothstep(0.26, 0.84, foamWave);
    vec3 foamCol = mix(vec3(0.76, 0.97, 1.0), uSkyHorizon, 0.35);
    col = mix(col, foamCol, foamMask * 0.54);

    // Smooth distance fog blend into uSkyHorizon
    float radialFog = smoothstep(58.0, 114.0, distFromCenter);
    float distFog = smoothstep(68.0, 128.0, camDist);
    float fogAmt = clamp(max(radialFog, distFog), 0.0, 1.0);
    col = mix(col, uSkyHorizon, fogAmt);

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const MC_FOUNTAIN_WATER_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 mvPosition = vec4(position, 1.0);
    vec3 worldNormal = normal;
    #ifdef USE_INSTANCING
      mvPosition = instanceMatrix * mvPosition;
      worldNormal = mat3(instanceMatrix) * worldNormal;
    #endif
    vec4 worldPos = modelMatrix * mvPosition;
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * worldNormal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const MC_FOUNTAIN_WATER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uWaterTex;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vec3 viewVec = cameraPosition - vWorldPos;
    float camDist = length(viewVec);
    vec3 V = viewVec / max(camDist, 0.0001);

    vec3 baseN = normalize(vWorldNormal);
    bool isTop = abs(baseN.y) > 0.5;

    vec3 N;
    vec3 waterBase;

    if (isTop) {
      vec2 p = vWorldPos.xz;

      // Gentle animated rippling wave normal matching the ocean shader, preserving 45° slope normal
      float p1 = p.x * 5.2 + p.y * 3.6 - uTime * 2.35;
      float p2 = -p.x * 4.4 + p.y * 6.1 + uTime * 1.95;
      float p3 = p.x * 2.8 - p.y * 7.2 - uTime * 2.80;

      float c1 = cos(p1) * 0.048;
      float c2 = cos(p2) * 0.038;
      float c3 = cos(p3) * 0.026;

      float dHdx = (5.2 * c1 - 4.4 * c2 + 2.8 * c3) * 0.35;
      float dHdz = (3.6 * c1 + 6.1 * c2 - 7.2 * c3) * 0.35;
      N = normalize(baseN + vec3(-dHdx, 0.0, -dHdz));

      vec2 waterUv = vUv + vec2(uTime * 0.08, uTime * 0.05) + N.xz * 0.14;
      vec3 texSample = texture2D(uWaterTex, waterUv).rgb;
      float texDetail = clamp(dot(texSample, vec3(0.30, 0.59, 0.11)) * 1.55, 0.62, 1.42);

      vec3 depthCol = mix(uDeepColor, uShallowColor, 0.74);
      float moodLuma = clamp(max(uShallowColor.r, max(uShallowColor.g, uShallowColor.b)) * 1.45, 0.20, 1.2);
      waterBase = mix(depthCol * texDetail, texSample * moodLuma, 0.34);
    } else {
      // Vertical flowing faces: clean downward shader water matching the ocean (no cartoon stripes)
      float flowV = vUv.y + uTime * 0.72;
      float sideWave1 = sin(vWorldPos.y * 5.2 + (vWorldPos.x + vWorldPos.z) * 3.8 + uTime * 2.4);
      float sideWave2 = cos(vWorldPos.y * 7.6 - (vWorldPos.x - vWorldPos.z) * 4.6 - uTime * 1.9);

      vec3 safeSideN = isTop ? vec3(0.0, 0.0, 1.0) : baseN;
      vec3 tangentX = normalize(cross(vec3(0.0, 1.0, 0.0), safeSideN));
      N = normalize(baseN + tangentX * (sideWave1 * 0.045 + sideWave2 * 0.03) + vec3(0.0, sideWave2 * 0.035, 0.0));

      vec2 waterUv = vec2(vUv.x + sideWave1 * 0.008, flowV);
      vec3 texSample = texture2D(uWaterTex, waterUv).rgb;
      float texDetail = clamp(dot(texSample, vec3(0.30, 0.59, 0.11)) * 1.55, 0.65, 1.40);

      vec3 depthCol = mix(uDeepColor, uShallowColor, 0.68);
      float moodLuma = clamp(max(uShallowColor.r, max(uShallowColor.g, uShallowColor.b)) * 1.45, 0.20, 1.2);
      waterBase = mix(depthCol * texDetail, texSample * moodLuma, 0.36);
    }

    // Schlick Fresnel sky reflection
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(max(1.0 - NdotV, 0.0001), 5.0);
    vec3 reflectDir = reflect(-V, N);
    float skyMix = clamp(reflectDir.y * 0.85 + 0.12, 0.0001, 1.0);
    vec3 skyRefl = mix(uSkyHorizon, uSkyTop, pow(skyMix, 0.65));
    float reflWeight = clamp((isTop ? 0.14 : 0.12) + fresnel * (isTop ? 0.70 : 0.58), 0.0, 0.84);
    vec3 col = mix(waterBase, skyRefl, reflWeight);

    // Sun / Moon specular glints
    vec3 sunDir = normalize(uSunDir);
    float specAlign = max(dot(reflectDir, sunDir), 0.0001);
    float specSharp = pow(specAlign, 64.0) * 1.45;
    float specSoft = pow(specAlign, 16.0) * 0.20;
    col += uSunColor * (specSharp + specSoft) * (0.35 + 0.65 * fresnel);

    gl_FragColor = vec4(col, 0.78);
    #include <colorspace_fragment>
  }
`;

function attachLeafWindSway(
  mat: THREE.MeshLambertMaterial,
  windTimeUniform: { value: number }
): void {
  mat.customProgramCacheKey = () => 'phoenix-mc-leaf-wind-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWindTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 mcLeafWPos = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  mcLeafWPos = instanceMatrix * mcLeafWPos;
#endif
mcLeafWPos = modelMatrix * mcLeafWPos;
transformed.x += sin(uWindTime * 2.1 + mcLeafWPos.x * 0.9 + mcLeafWPos.z * 0.7) * 0.032;
transformed.z += cos(uWindTime * 1.7 + mcLeafWPos.z * 0.8) * 0.025;`
      );
  };
}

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
      emissiveIntensity: MOOD_PALETTES.day.glowIntensity,
    })
  );

  const uWindTime = { value: 0 };
  const oakLeavesMat = trackMat(new THREE.MeshLambertMaterial({ map: textures.oakLeaves }));
  const cherryLeavesMat = trackMat(new THREE.MeshLambertMaterial({ map: textures.cherryLeaves }));
  attachLeafWindSway(oakLeavesMat, uWindTime);
  attachLeafWindSway(cherryLeavesMat, uWindTime);

  // ---- BSL / Complementary Shader Lighting Rig Palette + Shared Water Uniforms ----
  const initPalette = MOOD_PALETTES.day;
  const skyColor = new THREE.Color(initPalette.skyHex);
  const skyZenith = new THREE.Color(initPalette.skyZenithHex);
  const skyHorizon = new THREE.Color(initPalette.skyHorizonHex);
  const fogColor = new THREE.Color(initPalette.fogHex);
  const sunGlowColor = new THREE.Color(initPalette.sunGlowHex);
  const oceanSunColor = new THREE.Color(initPalette.sunColorHex);
  const oceanDeepColor = new THREE.Color(initPalette.waterDeepHex);
  const oceanShallowColor = new THREE.Color(initPalette.waterShallowHex);
  const currentOrbDir = new THREE.Vector3(...initPalette.orbPos).normalize();
  let currentGlowLightIntensity = initPalette.glowLightIntensity;

  const oceanUniforms = {
    uTime: { value: 0 },
    uWaterTex: { value: textures.water },
    uSunDir: { value: currentOrbDir.clone() },
    uSunColor: { value: oceanSunColor },
    uSkyTop: { value: skyZenith },
    uSkyHorizon: { value: skyHorizon },
    uDeepColor: { value: oceanDeepColor },
    uShallowColor: { value: oceanShallowColor },
    uIslandRadius: { value: 15.6 },
  };

  const fountainWaterMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: oceanUniforms.uTime,
        uWaterTex: oceanUniforms.uWaterTex,
        uSunDir: oceanUniforms.uSunDir,
        uSunColor: oceanUniforms.uSunColor,
        uSkyTop: oceanUniforms.uSkyTop,
        uSkyHorizon: oceanUniforms.uSkyHorizon,
        uDeepColor: oceanUniforms.uDeepColor,
        uShallowColor: oceanUniforms.uShallowColor,
      },
      vertexShader: MC_FOUNTAIN_WATER_VERTEX,
      fragmentShader: MC_FOUNTAIN_WATER_FRAGMENT,
      transparent: true,
      depthWrite: true,
      fog: false,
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
    oakLeaves: oakLeavesMat,
    cherryLeaves: cherryLeavesMat,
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
    water: fountainWaterMat,
  };

  scene.background = skyColor;
  const fog = new THREE.Fog(fogColor.getHex(), 85, 220);
  scene.fog = fog;

  const skyDomeUniforms = {
    uZenith: { value: skyZenith },
    uHorizon: { value: skyHorizon },
    uSunDir: { value: currentOrbDir.clone() },
    uSunGlowColor: { value: sunGlowColor },
    uSunGlowStrength: { value: initPalette.sunGlowStrength },
  };
  const skyDomeGeo = trackGeo(new THREE.SphereGeometry(145, 24, 16));
  const skyDomeMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyDomeUniforms,
      vertexShader: MC_SKY_VERTEX,
      fragmentShader: MC_SKY_FRAGMENT,
    })
  );
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.name = 'MinecraftSkyDome';
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  skyDome.raycast = () => {};
  root.add(skyDome);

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
  const shadowExtent = 20;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  root.add(sunLight);

  const fillLight = new THREE.DirectionalLight(initPalette.fillColorHex, initPalette.fillIntensity);
  fillLight.position.set(-22, 16, -18);
  root.add(fillLight);

  // Dynamic reusable PointLight pool for world & player-placed glowstone blocks
  const GLOW_POOL_SIZE = 28;
  const glowLights: THREE.PointLight[] = [];
  for (let i = 0; i < GLOW_POOL_SIZE; i++) {
    const pt = new THREE.PointLight(0xffbe55, 0, 11.5, 1.4);
    pt.castShadow = false;
    pt.visible = true;
    root.add(pt);
    glowLights.push(pt);
  }

  // ---- 3-Block Tall Tiered Voxel Island (radius ~34), Pier, Avenues, Fountains & Trees ----
  const islandGroup = new THREE.Group();
  islandGroup.name = 'MinecraftIsland';
  root.add(islandGroup);

  const islandBatch = new VoxelBatch();
  const R_PLATEAU = 34.4;
  const R_OUTER_LEDGE = 36.1;

  for (let gz = -37; gz <= 37; gz++) {
    for (let gx = -37; gx <= 37; gx++) {
      // Leave clean water channel under the grand front pier (gz >= 34, gx = -3..3)
      if (Math.abs(gx) <= 3 && gz >= 34) continue;
      const r = Math.hypot(gx, gz);
      if (r > R_OUTER_LEDGE + 0.4) continue;

      const edgeNoise = ((Math.abs(gx * 7 + gz * 13) % 5) - 2) * 0.22;
      if (r <= R_PLATEAU + edgeNoise * 0.6) {
        islandBatch.set('grass', gx, -1, gz);
        if (r >= 31.4) {
          islandBatch.set('dirt', gx, -2, gz);
          islandBatch.set((gx + gz) % 3 === 0 ? 'cobblestone' : 'stoneBrick', gx, -3, gz);
          islandBatch.set((gx + gz) % 2 === 0 ? 'cobblestone' : 'stoneBrick', gx, -4, gz);
        }
      } else if (r <= R_OUTER_LEDGE + edgeNoise) {
        islandBatch.set('cobblestone', gx, -2, gz);
        islandBatch.set((gx + gz) % 2 === 0 ? 'stoneBrick' : 'cobblestone', gx, -3, gz);
        islandBatch.set('cobblestone', gx, -4, gz);
      }
    }
  }

  // Wide 3-block Diagonal Cobblestone Avenues from Central Dais to all 4 outer buildings (±18, ±18)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let t = 5; t <= 18; t++) {
        const cx = sx * t;
        const cz = sz * t;
        for (let oz = -1; oz <= 1; oz++) {
          for (let ox = -1; ox <= 1; ox++) {
            islandBatch.set('cobblestone', cx + ox, -1, cz + oz);
          }
        }
      }
      // Courtyard cobblestone pad around each outer building (13x13)
      for (let dz = -6; dz <= 6; dz++) {
        for (let dx = -6; dx <= 6; dx++) {
          if (Math.abs(dx) === 6 || Math.abs(dz) === 6) {
            islandBatch.set('stoneBrick', sx * 18 + dx, -1, sz * 18 + dz);
          } else {
            islandBatch.set('cobblestone', sx * 18 + dx, -1, sz * 18 + dz);
          }
        }
      }
    }
  }

  // Cardinal 3-block Cobblestone Avenues to the 4 Fountains (0, ±14) and (±14, 0)
  for (const s of [-1, 1]) {
    for (let t = 7; t <= 12; t++) {
      for (let w = -1; w <= 1; w++) {
        islandBatch.set('cobblestone', w, -1, s * t);
        islandBatch.set('cobblestone', s * t, -1, w);
      }
    }
  }
  // Fountain plaza aprons (7x7) so players can walk smoothly around every fountain
  for (const [fx, fz] of [
    [0, -14],
    [0, 14],
    [-14, 0],
    [14, 0],
  ]) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        islandBatch.set(
          Math.abs(dx) === 3 || Math.abs(dz) === 3 ? 'stoneBrick' : 'cobblestone',
          fx + dx,
          -1,
          fz + dz
        );
      }
    }
  }

  // Front 3-block Cobblestone Promenade & Grand Oak Pier/Dock (z = +34..+39)
  for (let gz = 17; gz <= 33; gz++) {
    for (let gx = -1; gx <= 1; gx++) {
      islandBatch.set('cobblestone', gx, -1, gz);
    }
  }
  // Extend North central avenue cleanly to gz = -19 so the North E-W walkways join seamlessly
  for (let gz = -19; gz <= -17; gz++) {
    for (let gx = -1; gx <= 1; gx++) {
      islandBatch.set('cobblestone', gx, -1, gz);
    }
  }
  // Symmetrical 3-block-wide East-West Doorway Walkways (gz = -19..-17 & +17..+19, gx = -12..+12)
  // Connects central N-S avenue directly to Gym (-12,-18), Masjid (+12,-18), Dojo (-12,+18), and ESF (+12,+18)
  for (const pathCenterZ of [-18, 18]) {
    for (let gx = -12; gx <= 12; gx++) {
      const centerMat: BlockType = Math.abs(gx) % 4 === 2 ? 'cobblestone' : 'stoneBrick';
      islandBatch.set('cobblestone', gx, -1, pathCenterZ - 1);
      islandBatch.set(centerMat, gx, -1, pathCenterZ);
      islandBatch.set('cobblestone', gx, -1, pathCenterZ + 1);
    }
  }
  // Subtle border oak-log/glowstone lantern posts flanking the North junction & 4 building path entrances
  for (const [lx, lz] of [
    [-2, -20],
    [2, -20],
    [-9, -20],
    [-9, -16],
    [9, -20],
    [9, -16],
    [-9, 16],
    [-9, 20],
    [9, 16],
    [9, 20],
  ]) {
    islandBatch.set('oakLog', lx, 0, lz);
    islandBatch.set('glowstone', lx, 1, lz);
  }
  // Avenue lantern posts along front promenade
  for (const lx of [-2, 2]) {
    for (const lz of [23, 32]) {
      islandBatch.set('oakLog', lx, 0, lz);
      islandBatch.set('glowstone', lx, 1, lz);
    }
  }
  // Step down onto the pier at gz = 33 -> pier deck at gz = 34..39 (gy = -2)
  for (let gx = -1; gx <= 1; gx++) {
    islandBatch.set('stoneBrick', gx, -2, 33);
  }
  for (let gz = 34; gz <= 39; gz++) {
    for (let gx = -2; gx <= 2; gx++) {
      islandBatch.set('oakPlanks', gx, -2, gz);
    }
  }
  // Pier support pilings dipping into ocean + glowing corner post lanterns
  for (const px of [-2, 2]) {
    for (const pz of [34, 36, 39]) {
      islandBatch.set('oakLog', px, -4, pz);
      islandBatch.set('oakLog', px, -3, pz);
      islandBatch.set('oakLog', px, -2, pz);
      if (pz === 34 || pz === 39) {
        islandBatch.set('oakLog', px, -1, pz);
        islandBatch.set('oakLog', px, 0, pz);
        islandBatch.set('glowstone', px, 1, pz);
      }
    }
  }

  // 4 Cardinal Voxel Water Fountains
  addCardinalFountain(islandBatch, 0, -14);
  addCardinalFountain(islandBatch, 0, 14);
  addCardinalFountain(islandBatch, -14, 0);
  addCardinalFountain(islandBatch, 14, 0);

  // Classic Minecraft Oak Trees in the outer garden wedges
  const oakSpots: [number, number][] = [
    [27, 6],
    [27, -6],
    [-27, 6],
    [-27, -6],
    [7, 27],
    [-7, 27],
    [7, -27],
    [-7, -27],
  ];
  for (const [tx, tz] of oakSpots) {
    addOakTree(islandBatch, tx, tz);
  }

  // 3 Lush Cherry Blossom Trees around the Dojo (SW: -18, +18)
  addCherryTree(islandBatch, -27, 14);
  addCherryTree(islandBatch, -11, 25);
  addCherryTree(islandBatch, -24, 8);

  // Raised Central Dais under Town Hall (world gy = 0)
  for (let dz = -7; dz <= 7; dz++) {
    for (let dx = -7; dx <= 7; dx++) {
      if (Math.abs(dx) === 7 && Math.abs(dz) === 7) continue;
      if (Math.abs(dx) === 7 || Math.abs(dz) === 7) {
        islandBatch.set('stoneBrick', dx, 0, dz);
      } else {
        islandBatch.set('sandstone', dx, 0, dz);
      }
    }
  }
  // Grand quartz front landing on the dais (gz = 7, gx = -2..2) + stepped threshold onto South avenue (gz = 8..10)
  for (let dx = -2; dx <= 2; dx++) {
    islandBatch.set('quartz', dx, 0, 7);
    islandBatch.set(Math.abs(dx) <= 1 ? 'quartz' : 'stoneBrick', dx, -1, 8);
  }
  for (let gz = 9; gz <= 10; gz++) {
    islandBatch.set('stoneBrick', 0, -1, gz);
  }

  // ---- BSL / Complementary Shader Ocean (Subdivided PlaneGeometry + Custom ShaderMaterial) ----
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(240, 240, 72, 72));
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: MC_OCEAN_VERTEX,
      fragmentShader: MC_OCEAN_FRAGMENT,
      fog: false,
    })
  );
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.name = 'MinecraftOcean';
  oceanMesh.position.y = -1.30;
  oceanMesh.castShadow = false;
  oceanMesh.receiveShadow = false;
  oceanMesh.raycast = () => {};
  root.add(oceanMesh);

  // ---- Cardinal Fountain Splash Droplet Pool (16 crisp blue-white cubes, 4 per fountain) ----
  const FOUNTAIN_CENTERS: ReadonlyArray<readonly [number, number]> = [
    [0, -14],
    [0, 14],
    [-14, 0],
    [14, 0],
  ];
  const SPLASH_COUNT = 16;
  const splashGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.07, 0.07));
  const splashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdcf4ff,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    })
  );
  const splashInst = new THREE.InstancedMesh(splashGeo, splashMat, SPLASH_COUNT);
  splashInst.frustumCulled = false;
  splashInst.castShadow = false;
  splashInst.receiveShadow = false;
  splashInst.raycast = () => {};
  root.add(splashInst);

  interface SplashDroplet {
    baseX: number;
    baseY: number;
    baseZ: number;
    angle: number;
    phase: number;
    speed: number;
    peak: number;
    rStart: number;
    rEnd: number;
  }
  const splashDroplets: SplashDroplet[] = [];
  for (let f = 0; f < FOUNTAIN_CENTERS.length; f++) {
    const [fx, fz] = FOUNTAIN_CENTERS[f];
    for (let d = 0; d < 4; d++) {
      splashDroplets.push({
        baseX: fx * S,
        baseY: S,
        baseZ: fz * S,
        angle: (d / 4) * Math.PI * 2 + f * 0.55 + 0.35,
        phase: (f * 0.23 + d * 0.27) % 1,
        speed: 1.05 + ((f + d) % 3) * 0.14,
        peak: 0.22 + ((f * 2 + d) % 4) * 0.045,
        rStart: 0.22,
        rEnd: 0.46 + (d % 2) * 0.08,
      });
    }
  }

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
  sunGroup.position.set(...initPalette.orbPos);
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
  moonGroup.position.set(...MOOD_PALETTES.night.orbPos);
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

  interface GlowstoneCell {
    gx: number;
    gy: number;
    gz: number;
    isUserPlaced: boolean;
  }

  interface GlowCandidate {
    wx: number;
    wy: number;
    wz: number;
    distSq: number;
  }

  const baseVoxels = new Map<string, WorldVoxel>();
  const baseWaterSources = new Map<string, CoordEntry>();
  const worldVoxels = new Map<string, WorldVoxel>();
  const glowstoneCells = new Map<string, GlowstoneCell>();
  const ownerTypeBuckets = new Map<string, Map<string, CoordEntry>>();
  const ownerMeshes = new Map<string, THREE.InstancedMesh>();

  let glowLightsDirty = true;
  let glowPoolSaturated = false;
  let activeGlowLightCount = 0;
  const lastGlowAssignCamPos = new THREE.Vector3(0, 10, 22);
  const userGlowCandidates: GlowCandidate[] = [];
  const worldGlowCandidates: GlowCandidate[] = [];
  const assignedGlowPositions: Array<{ wx: number; wy: number; wz: number }> = Array.from(
    { length: GLOW_POOL_SIZE },
    () => ({ wx: 0, wy: 0, wz: 0 })
  );

  const hasAdjacentGlowstone = (gx: number, gy: number, gz: number): boolean =>
    glowstoneCells.has(`${gx + 1},${gy},${gz}`) ||
    glowstoneCells.has(`${gx - 1},${gy},${gz}`) ||
    glowstoneCells.has(`${gx},${gy + 1},${gz}`) ||
    glowstoneCells.has(`${gx},${gy - 1},${gz}`) ||
    glowstoneCells.has(`${gx},${gy},${gz + 1}`) ||
    glowstoneCells.has(`${gx},${gy},${gz - 1}`);

  const sortGlowCandidates = (arr: GlowCandidate[], count: number): void => {
    for (let i = 1; i < count; i++) {
      const key = arr[i];
      const keyDist = key.distSq;
      let j = i - 1;
      while (j >= 0 && arr[j].distSq > keyDist) {
        arr[j + 1] = arr[j];
        j--;
      }
      arr[j + 1] = key;
    }
  };

  const assignGlowstoneLights = (camPos: THREE.Vector3): void => {
    let userCount = 0;
    let worldCount = 0;

    for (const cell of glowstoneCells.values()) {
      const { gx, gy, gz, isUserPlaced } = cell;
      let dx = 0;
      let dy = 0;
      let dz = 0;
      let openCount = 0;

      if (!worldVoxels.has(`${gx + 1},${gy},${gz}`)) {
        dx += 1;
        openCount++;
      }
      if (!worldVoxels.has(`${gx - 1},${gy},${gz}`)) {
        dx -= 1;
        openCount++;
      }
      if (!worldVoxels.has(`${gx},${gy + 1},${gz}`)) {
        dy += 1;
        openCount++;
      }
      if (!worldVoxels.has(`${gx},${gy - 1},${gz}`)) {
        dy -= 1;
        openCount++;
      }
      if (!worldVoxels.has(`${gx},${gy},${gz + 1}`)) {
        dz += 1;
        openCount++;
      }
      if (!worldVoxels.has(`${gx},${gy},${gz - 1}`)) {
        dz -= 1;
        openCount++;
      }

      if (openCount === 0) continue;

      let wx = gx * S;
      let wy = (gy + 0.5) * S;
      let wz = gz * S;
      const dirLen = Math.hypot(dx, dy, dz);
      if (dirLen > 0) {
        const offsetDist = (openCount <= 3 ? 0.62 : 0.22) * S;
        const scale = offsetDist / dirLen;
        wx += dx * scale;
        wy += dy * scale;
        wz += dz * scale;
      }

      const cdx = wx - camPos.x;
      const cdy = wy - camPos.y;
      const cdz = wz - camPos.z;
      const distSq = cdx * cdx + cdy * cdy + cdz * cdz;

      if (isUserPlaced) {
        if (userCount < userGlowCandidates.length) {
          const slot = userGlowCandidates[userCount];
          slot.wx = wx;
          slot.wy = wy;
          slot.wz = wz;
          slot.distSq = distSq;
        } else {
          userGlowCandidates.push({ wx, wy, wz, distSq });
        }
        userCount++;
      } else {
        if (worldCount < worldGlowCandidates.length) {
          const slot = worldGlowCandidates[worldCount];
          slot.wx = wx;
          slot.wy = wy;
          slot.wz = wz;
          slot.distSq = distSq;
        } else {
          worldGlowCandidates.push({ wx, wy, wz, distSq });
        }
        worldCount++;
      }
    }

    sortGlowCandidates(userGlowCandidates, userCount);
    sortGlowCandidates(worldGlowCandidates, worldCount);

    let assigned = 0;
    glowPoolSaturated = false;

    // Pass 1: Player-placed glowstone (minimum separation 1.1 world units -> distSq >= 1.21)
    for (let i = 0; i < userCount; i++) {
      const cand = userGlowCandidates[i];
      let tooClose = false;
      for (let j = 0; j < assigned; j++) {
        const a = assignedGlowPositions[j];
        const ax = cand.wx - a.wx;
        const ay = cand.wy - a.wy;
        const az = cand.wz - a.wz;
        if (ax * ax + ay * ay + az * az < 1.21) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      if (assigned >= GLOW_POOL_SIZE) {
        glowPoolSaturated = true;
        break;
      }
      assignedGlowPositions[assigned].wx = cand.wx;
      assignedGlowPositions[assigned].wy = cand.wy;
      assignedGlowPositions[assigned].wz = cand.wz;
      glowLights[assigned].position.set(cand.wx, cand.wy, cand.wz);
      assigned++;
    }

    // Pass 2: World glowstone (minimum separation 2.4 world units -> distSq >= 5.76)
    for (let i = 0; i < worldCount; i++) {
      const cand = worldGlowCandidates[i];
      let tooClose = false;
      for (let j = 0; j < assigned; j++) {
        const a = assignedGlowPositions[j];
        const ax = cand.wx - a.wx;
        const ay = cand.wy - a.wy;
        const az = cand.wz - a.wz;
        if (ax * ax + ay * ay + az * az < 5.76) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      if (assigned >= GLOW_POOL_SIZE) {
        glowPoolSaturated = true;
        break;
      }
      assignedGlowPositions[assigned].wx = cand.wx;
      assignedGlowPositions[assigned].wy = cand.wy;
      assignedGlowPositions[assigned].wz = cand.wz;
      glowLights[assigned].position.set(cand.wx, cand.wy, cand.wz);
      assigned++;
    }

    activeGlowLightCount = assigned;
    for (let i = assigned; i < GLOW_POOL_SIZE; i++) {
      glowLights[i].intensity = 0;
    }
    glowLightsDirty = false;
    lastGlowAssignCamPos.copy(camPos);
  };

  const setBaseVoxel = (gx: number, gy: number, gz: number, type: BlockType, owner: VoxelOwner) => {
    const key = `${gx},${gy},${gz}`;
    if (type === 'water') {
      baseVoxels.delete(key);
      baseWaterSources.set(key, { gx, gy, gz });
      return;
    }
    baseWaterSources.delete(key);
    baseVoxels.set(key, { type, owner, gx, gy, gz });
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
    group.position.set(t.offsetX * S, 0, t.offsetZ * S);

    const batch = new VoxelBatch();
    builders[spec.id](batch);
    for (const cell of batch.getCells()) {
      const rx = cell.gx * t.cos + cell.gz * t.sin;
      const rz = -cell.gx * t.sin + cell.gz * t.cos;
      setBaseVoxel(t.offsetX + rx, t.offsetY + cell.gy, t.offsetZ + rz, cell.type, spec.id);
    }

    // Square Minecraft selection frame at ground level
    const ringOuter = spec.ringRadius * 1.94;
    const ringInner = spec.ringRadius * 1.76;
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
    ringMesh.position.set(0, t.offsetY * S + 0.04, 0);
    ringMesh.rotation.y = t.steps * (Math.PI / 2);
    group.add(ringMesh);

    root.add(group);
    buildingGroups[spec.id] = group;
    selectionRings[spec.id] = ringMesh;
  }

  const buildingSigns = createMinecraftBuildingSigns(buildingTransforms, S);
  root.add(buildingSigns.group);

  const phoenixMob = createMinecraftPhoenixMob(S);
  root.add(phoenixMob.group);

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
    const ox = owner === 'island' ? 0 : buildingTransforms[owner].offsetX;
    const oz = owner === 'island' ? 0 : buildingTransforms[owner].offsetZ;
    let hasActivePop = false;
    for (let i = 0; i < popPool.length; i++) {
      if (popPool[i].active) {
        hasActivePop = true;
        break;
      }
    }
    let idx = 0;
    for (const c of bucket.values()) {
      let popHidden = false;
      if (hasActivePop) {
        const cellKey = `${c.gx},${c.gy},${c.gz}`;
        for (let i = 0; i < popPool.length; i++) {
          if (popPool[i].active && popPool[i].key === cellKey) {
            popHidden = true;
            break;
          }
        }
      }
      meshDummy.position.set((c.gx - ox) * S, (c.gy + 0.5) * S, (c.gz - oz) * S);
      meshDummy.rotation.set(0, 0, 0);
      meshDummy.scale.setScalar(popHidden ? 0.0001 : 1);
      meshDummy.updateMatrix();
      inst.setMatrixAt(idx, meshDummy.matrix);
      idx++;
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingBox();
    inst.computeBoundingSphere();

    const isTranslucent = blockType === 'glass' || blockType === 'water';
    inst.castShadow = !isTranslucent && blockType !== 'glowstone';
    inst.receiveShadow = true;
    if (owner !== 'island') {
      inst.userData.buildingId = owner;
    }
    parent.add(inst);
    ownerMeshes.set(bucketKey, inst);
  };

  // ---- Pre-allocated Zero-GC Break Shatter & Place Pop/Dust Pools ----
  const DEBRIS_PER_BREAK = 14;
  const DEBRIS_POOL_SIZE = 56;
  const DEBRIS_DURATION = 0.48;
  const DEBRIS_GRAVITY = -14;
  const debrisGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.11, 0.11));
  interface DebrisSlot {
    mesh: THREE.Mesh;
    active: boolean;
    age: number;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    ry: number;
    rz: number;
  }
  const debrisPool: DebrisSlot[] = [];
  for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
    const m = new THREE.Mesh(debrisGeo, blockMaterials.stoneBrick);
    m.visible = false;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    m.raycast = () => {};
    root.add(m);
    debrisPool.push({
      mesh: m,
      active: false,
      age: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
    });
  }
  let debrisCursor = 0;

  const POP_POOL_SIZE = 4;
  const POP_DURATION = 0.12;
  interface PopSlot {
    mesh: THREE.Mesh;
    active: boolean;
    age: number;
    owner: VoxelOwner;
    blockType: BlockType;
    key: string;
  }
  const popPool: PopSlot[] = [];
  for (let i = 0; i < POP_POOL_SIZE; i++) {
    const m = new THREE.Mesh(sharedBoxGeo, blockMaterials.stoneBrick);
    m.visible = false;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    m.raycast = () => {};
    root.add(m);
    popPool.push({
      mesh: m,
      active: false,
      age: 0,
      owner: 'island',
      blockType: 'stoneBrick',
      key: '',
    });
  }
  let popCursor = 0;

  const DUST_PER_PLACE = 6;
  const DUST_POOL_SIZE = 24;
  const DUST_DURATION = 0.22;
  const dustGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.055, 0.055));
  const dustMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  interface DustSlot {
    mesh: THREE.Mesh;
    active: boolean;
    age: number;
    vx: number;
    vy: number;
    vz: number;
  }
  const dustPool: DustSlot[] = [];
  for (let i = 0; i < DUST_POOL_SIZE; i++) {
    const m = new THREE.Mesh(dustGeo, dustMat);
    m.visible = false;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    m.raycast = () => {};
    root.add(m);
    dustPool.push({
      mesh: m,
      active: false,
      age: 0,
      vx: 0,
      vy: 0,
      vz: 0,
    });
  }
  let dustCursor = 0;

  const PLACE_CORNER_DIRS: ReadonlyArray<readonly [number, number, number]> = [
    [1, 1, 1],
    [-1, 1, 1],
    [1, 1, -1],
    [-1, 1, -1],
    [1, -0.5, 1],
    [-1, -0.5, -1],
  ];

  const spawnBreakDebris = (gx: number, gy: number, gz: number, type: BlockType): void => {
    const cx = gx * S;
    const cy = (gy + 0.5) * S;
    const cz = gz * S;
    const mat = blockMaterials[type];
    for (let i = 0; i < DEBRIS_PER_BREAK; i++) {
      const slot = debrisPool[debrisCursor];
      debrisCursor = (debrisCursor + 1) % DEBRIS_POOL_SIZE;

      const theta = (i / DEBRIS_PER_BREAK) * Math.PI * 2 + (Math.random() - 0.5) * 0.55;
      const hSpeed = 0.85 + Math.random() * 1.65;
      slot.active = true;
      slot.age = 0;
      slot.vx = Math.cos(theta) * hSpeed;
      slot.vz = Math.sin(theta) * hSpeed;
      slot.vy = 1.45 + Math.random() * 2.45;
      slot.rx = (Math.random() - 0.5) * 18;
      slot.ry = (Math.random() - 0.5) * 18;
      slot.rz = (Math.random() - 0.5) * 18;

      slot.mesh.material = mat;
      slot.mesh.position.set(
        cx + (Math.random() - 0.5) * 0.24,
        cy + (Math.random() - 0.5) * 0.24,
        cz + (Math.random() - 0.5) * 0.24
      );
      slot.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      slot.mesh.scale.setScalar(1);
      slot.mesh.visible = true;
    }
  };

  const spawnPlacePop = (
    gx: number,
    gy: number,
    gz: number,
    owner: VoxelOwner,
    type: EditableBlockType,
    key: string
  ): void => {
    const slot = popPool[popCursor];
    popCursor = (popCursor + 1) % POP_POOL_SIZE;
    if (slot.active) {
      slot.active = false;
      slot.mesh.visible = false;
      rebuildOwnerMesh(slot.owner, slot.blockType);
    }

    const cx = gx * S;
    const cy = (gy + 0.5) * S;
    const cz = gz * S;

    slot.active = true;
    slot.age = 0;
    slot.owner = owner;
    slot.blockType = type;
    slot.key = key;
    slot.mesh.material = blockMaterials[type];
    slot.mesh.position.set(cx, cy, cz);
    slot.mesh.rotation.set(0, 0, 0);
    slot.mesh.scale.setScalar(0.55);
    slot.mesh.visible = true;

    for (let i = 0; i < DUST_PER_PLACE; i++) {
      const dSlot = dustPool[dustCursor];
      dustCursor = (dustCursor + 1) % DUST_POOL_SIZE;
      const dir = PLACE_CORNER_DIRS[i];
      dSlot.active = true;
      dSlot.age = 0;
      dSlot.vx = dir[0] * (0.65 + Math.random() * 0.3);
      dSlot.vy = 0.28 + dir[1] * 0.35;
      dSlot.vz = dir[2] * (0.65 + Math.random() * 0.3);
      dSlot.mesh.position.set(cx + dir[0] * 0.2, cy + dir[1] * 0.18, cz + dir[2] * 0.2);
      dSlot.mesh.rotation.set(0, 0, 0);
      dSlot.mesh.scale.setScalar(1);
      dSlot.mesh.visible = true;
    }
  };

  // ---- Minecraft Cellular Water Automaton (Single Dynamic Sloped BufferGeometry Mesh) ----
  interface WaterCell {
    gx: number;
    gy: number;
    gz: number;
    level: number;
    falling: boolean;
  }

  const MAX_FLOWING_CELLS = 360;
  const WATER_TICK_INTERVAL = 0.2;
  const WATER_MIN_Y = -3;
  const WATER_MAX_Y = 32;
  const WATER_MAX_XZ = 38;
  const WATER_H_DIRS: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  const waterSources = new Map<string, CoordEntry>();
  let waterCells = new Map<string, WaterCell>();
  let waterDirty = false;
  let waterTickAccum = 0;

  let waterGeo = new THREE.BufferGeometry();
  const waterMesh = new THREE.Mesh(waterGeo, fountainWaterMat);
  waterMesh.name = 'MinecraftWater';
  waterMesh.frustumCulled = false;
  waterMesh.castShadow = false;
  waterMesh.receiveShadow = true;
  waterMesh.raycast = () => {};
  root.add(waterMesh);

  const isOpaqueSolidForWater = (gx: number, gy: number, gz: number): boolean => {
    const v = worldVoxels.get(`${gx},${gy},${gz}`);
    return v !== undefined && v.type !== 'glass';
  };

  const hasAdjacentWater = (gx: number, gy: number, gz: number): boolean => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (waterCells.has(`${gx + dx},${gy + dy},${gz + dz}`)) return true;
        }
      }
    }
    return false;
  };

  const cornerHeight = (
    gx: number,
    gy: number,
    gz: number,
    cell: WaterCell,
    dx: number,
    dz: number
  ): number => {
    if (cell.falling || waterCells.has(`${gx},${gy + 1},${gz}`)) {
      return 1.0;
    }
    for (let ox = dx - 1; ox <= dx; ox++) {
      for (let oz = dz - 1; oz <= dz; oz++) {
        if (waterCells.has(`${gx + ox},${gy + 1},${gz + oz}`)) {
          return 1.0;
        }
      }
    }
    let sum = 0;
    let count = 0;
    for (let ox = dx - 1; ox <= dx; ox++) {
      for (let oz = dz - 1; oz <= dz; oz++) {
        const nx = gx + ox;
        const nz = gz + oz;
        const nKey = `${nx},${gy},${nz}`;
        if (worldVoxels.has(nKey)) continue;
        const nCell = waterCells.get(nKey);
        if (nCell) {
          if (nCell.level === 8) {
            return 0.88;
          }
          sum += 0.12 + (nCell.level / 8) * 0.76;
          count++;
        } else {
          sum += 0.06;
          count++;
        }
      }
    }
    return count > 0 ? sum / count : 0.12 + (cell.level / 8) * 0.76;
  };

  const rebuildWaterMesh = (): void => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];

    const pushTri = (
      ax: number,
      ay: number,
      az: number,
      au: number,
      av: number,
      bx: number,
      by: number,
      bz: number,
      bu: number,
      bv: number,
      cx: number,
      cy: number,
      cz: number,
      cu: number,
      cv: number,
      nx: number,
      ny: number,
      nz: number
    ) => {
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      uvs.push(au, av, bu, bv, cu, cv);
    };

    const pushQuadWithNormal = (
      ax: number,
      ay: number,
      az: number,
      au: number,
      av: number,
      bx: number,
      by: number,
      bz: number,
      bu: number,
      bv: number,
      cx: number,
      cy: number,
      cz: number,
      cu: number,
      cv: number,
      dx: number,
      dy: number,
      dz: number,
      du: number,
      dv: number,
      nx: number,
      ny: number,
      nz: number
    ) => {
      pushTri(ax, ay, az, au, av, bx, by, bz, bu, bv, cx, cy, cz, cu, cv, nx, ny, nz);
      pushTri(ax, ay, az, au, av, cx, cy, cz, cu, cv, dx, dy, dz, du, dv, nx, ny, nz);
    };

    const pushSlopedTri = (
      ax: number,
      ay: number,
      az: number,
      au: number,
      av: number,
      bx: number,
      by: number,
      bz: number,
      bu: number,
      bv: number,
      cx: number,
      cy: number,
      cz: number,
      cu: number,
      cv: number
    ) => {
      const e1x = bx - ax;
      const e1y = by - ay;
      const e1z = bz - az;
      const e2x = cx - ax;
      const e2y = cy - ay;
      const e2z = cz - az;
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-8) {
        nx /= len;
        ny /= len;
        nz /= len;
      } else {
        nx = 0;
        ny = 1;
        nz = 0;
      }
      pushTri(ax, ay, az, au, av, bx, by, bz, bu, bv, cx, cy, cz, cu, cv, nx, ny, nz);
    };

    for (const cell of waterCells.values()) {
      const { gx, gy, gz } = cell;
      const x0 = (gx - 0.5) * S;
      const x1 = (gx + 0.5) * S;
      const y0 = gy * S;
      const z0 = (gz - 0.5) * S;
      const z1 = (gz + 0.5) * S;

      const h00 = cornerHeight(gx, gy, gz, cell, 0, 0);
      const h10 = cornerHeight(gx, gy, gz, cell, 1, 0);
      const h11 = cornerHeight(gx, gy, gz, cell, 1, 1);
      const h01 = cornerHeight(gx, gy, gz, cell, 0, 1);

      const y00 = (gy + h00) * S;
      const y10 = (gy + h10) * S;
      const y11 = (gy + h11) * S;
      const y01 = (gy + h01) * S;

      // Top face (culled only if another water cell sits directly above)
      if (!waterCells.has(`${gx},${gy + 1},${gz}`)) {
        pushSlopedTri(
          x0, y00, z0, 0, 1,
          x0, y01, z1, 0, 0,
          x1, y11, z1, 1, 0
        );
        pushSlopedTri(
          x0, y00, z0, 0, 1,
          x1, y11, z1, 1, 0,
          x1, y10, z0, 1, 1
        );
      }

      // Bottom face (emitted only against non-water, non-opaque cells below)
      if (!waterCells.has(`${gx},${gy - 1},${gz}`) && !isOpaqueSolidForWater(gx, gy - 1, gz)) {
        pushQuadWithNormal(
          x0, y0, z0, 0, 0,
          x1, y0, z0, 1, 0,
          x1, y0, z1, 1, 1,
          x0, y0, z1, 0, 1,
          0, -1, 0
        );
      }

      // +X side face
      if (!waterCells.has(`${gx + 1},${gy},${gz}`) && !isOpaqueSolidForWater(gx + 1, gy, gz)) {
        pushQuadWithNormal(
          x1, y0, z1, 0, 0,
          x1, y0, z0, 1, 0,
          x1, y10, z0, 1, h10,
          x1, y11, z1, 0, h11,
          1, 0, 0
        );
      }

      // -X side face
      if (!waterCells.has(`${gx - 1},${gy},${gz}`) && !isOpaqueSolidForWater(gx - 1, gy, gz)) {
        pushQuadWithNormal(
          x0, y0, z0, 0, 0,
          x0, y0, z1, 1, 0,
          x0, y01, z1, 1, h01,
          x0, y00, z0, 0, h00,
          -1, 0, 0
        );
      }

      // +Z side face
      if (!waterCells.has(`${gx},${gy},${gz + 1}`) && !isOpaqueSolidForWater(gx, gy, gz + 1)) {
        pushQuadWithNormal(
          x0, y0, z1, 0, 0,
          x1, y0, z1, 1, 0,
          x1, y11, z1, 1, h11,
          x0, y01, z1, 0, h01,
          0, 0, 1
        );
      }

      // -Z side face
      if (!waterCells.has(`${gx},${gy},${gz - 1}`) && !isOpaqueSolidForWater(gx, gy, gz - 1)) {
        pushQuadWithNormal(
          x1, y0, z0, 0, 0,
          x0, y0, z0, 1, 0,
          x0, y00, z0, 1, h00,
          x1, y10, z0, 0, h10,
          0, 0, -1
        );
      }
    }

    const nextGeo = new THREE.BufferGeometry();
    if (positions.length > 0) {
      nextGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      nextGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      nextGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      nextGeo.computeBoundingBox();
      nextGeo.computeBoundingSphere();
      waterMesh.visible = true;
    } else {
      waterMesh.visible = false;
    }
    const prevGeo = waterGeo;
    waterGeo = nextGeo;
    waterMesh.geometry = waterGeo;
    prevGeo.dispose();
  };

  const markWaterDirty = (): void => {
    if (!waterDirty) {
      waterDirty = true;
      waterTickAccum = WATER_TICK_INTERVAL * 0.75;
    }
  };

  const stepWaterSimulation = (): void => {
    const prevCells = waterCells;
    const nextCells = new Map<string, WaterCell>();
    let changed = false;
    let nonSourceCount = 0;

    // 1. Sources are guaranteed { level: 8, falling: false } unless plugged by solid block
    for (const [key, coord] of waterSources.entries()) {
      if (worldVoxels.has(key)) {
        waterSources.delete(key);
        changed = true;
        continue;
      }
      const prev = prevCells.get(key);
      if (!prev || prev.level !== 8 || prev.falling) {
        changed = true;
      }
      nextCells.set(key, {
        gx: coord.gx,
        gy: coord.gy,
        gz: coord.gz,
        level: 8,
        falling: false,
      });
    }

    const evaluateNonSourceCell = (
      key: string,
      gx: number,
      gy: number,
      gz: number,
      prev: WaterCell | undefined
    ): WaterCell | null => {
      if (gy < WATER_MIN_Y || gy > WATER_MAX_Y) return null;
      if (Math.abs(gx) > WATER_MAX_XZ || Math.abs(gz) > WATER_MAX_XZ) return null;
      if (worldVoxels.has(key) || waterSources.has(key)) return null;

      // Supported from directly above -> falling waterfall { level: 8, falling: true }
      const aboveKey = `${gx},${gy + 1},${gz}`;
      const above = prevCells.get(aboveKey);
      if (above && !worldVoxels.has(aboveKey)) {
        if (!prev || prev.level !== 8 || !prev.falling) {
          changed = true;
        }
        return { gx, gy, gz, level: 8, falling: true };
      }

      // Compute best horizontal neighbor support
      let maxHorizSupported = 0;
      for (let i = 0; i < 4; i++) {
        const nx = gx + WATER_H_DIRS[i][0];
        const nz = gz + WATER_H_DIRS[i][1];
        const nKey = `${nx},${gy},${nz}`;
        const nCell = prevCells.get(nKey);
        if (!nCell || worldVoxels.has(nKey)) continue;
        const nCanSpread =
          gy === WATER_MIN_Y ||
          worldVoxels.has(`${nx},${gy - 1},${nz}`) ||
          waterSources.has(nKey);
        if (!nCanSpread) continue;
        const contrib = nCell.falling ? 7 : nCell.level - 1;
        if (contrib > maxHorizSupported) {
          maxHorizSupported = contrib;
        }
      }

      if (!prev) {
        if (maxHorizSupported >= 1) {
          changed = true;
          return { gx, gy, gz, level: maxHorizSupported, falling: false };
        }
        return null;
      }

      if (!prev.falling && prev.level <= maxHorizSupported) {
        if (maxHorizSupported !== prev.level) {
          changed = true;
        }
        return { gx, gy, gz, level: maxHorizSupported, falling: false };
      }

      // Drain / recede tick-by-tick when current level exceeds supported level
      changed = true;
      const nextLevel = prev.level - 1;
      if (nextLevel >= 1) {
        return { gx, gy, gz, level: nextLevel, falling: false };
      }
      return null;
    };

    const newCandidates = new Map<string, CoordEntry>();
    const enqueueOutflowNeighbors = (gx: number, gy: number, gz: number, cell: WaterCell, isSource: boolean) => {
      if (gy > WATER_MIN_Y) {
        const belowKey = `${gx},${gy - 1},${gz}`;
        if (!worldVoxels.has(belowKey) && !prevCells.has(belowKey) && !waterSources.has(belowKey)) {
          newCandidates.set(belowKey, { gx, gy: gy - 1, gz });
        }
      }
      const canSpread =
        gy === WATER_MIN_Y ||
        worldVoxels.has(`${gx},${gy - 1},${gz}`) ||
        isSource;
      if (canSpread && (cell.falling || cell.level > 1)) {
        for (let i = 0; i < 4; i++) {
          const nx = gx + WATER_H_DIRS[i][0];
          const nz = gz + WATER_H_DIRS[i][1];
          if (Math.abs(nx) > WATER_MAX_XZ || Math.abs(nz) > WATER_MAX_XZ) continue;
          const nKey = `${nx},${gy},${nz}`;
          if (!worldVoxels.has(nKey) && !prevCells.has(nKey) && !waterSources.has(nKey)) {
            newCandidates.set(nKey, { gx: nx, gy, gz: nz });
          }
        }
      }
    };

    // 2. Evaluate all existing non-source water cells first (update / drain)
    for (const [key, prev] of prevCells.entries()) {
      const isSource = waterSources.has(key);
      enqueueOutflowNeighbors(prev.gx, prev.gy, prev.gz, prev, isSource);
      if (isSource) continue;
      if (worldVoxels.has(key)) {
        changed = true;
        continue;
      }
      const res = evaluateNonSourceCell(key, prev.gx, prev.gy, prev.gz, prev);
      if (res) {
        nextCells.set(key, res);
        nonSourceCount++;
      }
    }

    // Also enqueue outflow from any source not yet in prevCells
    for (const [key, coord] of waterSources.entries()) {
      if (!prevCells.has(key)) {
        enqueueOutflowNeighbors(
          coord.gx,
          coord.gy,
          coord.gz,
          { gx: coord.gx, gy: coord.gy, gz: coord.gz, level: 8, falling: false },
          true
        );
      }
    }

    // 3. Evaluate newly flooded candidate cells up to the 360 flowing-cell safety cap
    if (nonSourceCount < MAX_FLOWING_CELLS) {
      for (const [key, coord] of newCandidates.entries()) {
        if (nonSourceCount >= MAX_FLOWING_CELLS) break;
        const res = evaluateNonSourceCell(key, coord.gx, coord.gy, coord.gz, undefined);
        if (res) {
          nextCells.set(key, res);
          nonSourceCount++;
        }
      }
    }

    waterCells = nextCells;
    if (changed) {
      rebuildWaterMesh();
    } else {
      waterDirty = false;
    }
  };

  // Initialize worldVoxels & waterSources from base maps, then apply saved edits from localStorage
  for (const [key, voxel] of baseVoxels.entries()) {
    worldVoxels.set(key, { ...voxel });
  }
  for (const [key, coord] of baseWaterSources.entries()) {
    waterSources.set(key, { ...coord });
  }

  const edits = loadVoxelEdits();
  for (const [key, val] of Object.entries(edits)) {
    const coords = parseCoordKey(key);
    if (!coords) continue;
    const [gx, gy, gz] = coords;
    if (val === null) {
      if (baseVoxels.has(key)) {
        worldVoxels.delete(key);
      } else if (baseWaterSources.has(key)) {
        waterSources.delete(key);
      } else {
        delete edits[key];
      }
    } else if (val === 'water') {
      worldVoxels.delete(key);
      waterSources.set(key, { gx, gy, gz });
      if (baseWaterSources.has(key)) {
        delete edits[key];
      }
    } else {
      waterSources.delete(key);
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
    if (voxel.type === 'glowstone') {
      glowstoneCells.set(key, {
        gx: voxel.gx,
        gy: voxel.gy,
        gz: voxel.gz,
        isUserPlaced: edits[key] === 'glowstone',
      });
    }
  }

  for (const bucketKey of ownerTypeBuckets.keys()) {
    const sep = bucketKey.indexOf(':');
    if (sep <= 0) continue;
    const owner = bucketKey.slice(0, sep) as VoxelOwner;
    const blockType = bucketKey.slice(sep + 1) as BlockType;
    rebuildOwnerMesh(owner, blockType);
  }

  for (const [key, coord] of waterSources.entries()) {
    waterCells.set(key, { gx: coord.gx, gy: coord.gy, gz: coord.gz, level: 8, falling: false });
  }
  waterDirty = true;
  for (let i = 0; i < 24 && waterDirty; i++) {
    stepWaterSimulation();
  }
  waterDirty = false;
  waterTickAccum = 0;
  rebuildWaterMesh();

  assignGlowstoneLights(lastGlowAssignCamPos);
  for (let i = 0; i < activeGlowLightCount; i++) {
    glowLights[i].intensity = currentGlowLightIntensity;
  }
  glowLightsDirty = true;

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

  // ---- Authentic 3-Part Town Hall Minecraft Beacon + Dual-Layer Rotating Sky Beam ----
  const thTransform = buildingTransforms.townhall;
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(0, (thTransform.offsetY + 1) * S, 0);

  // 1. Obsidian base plate seated at bottom inside the glass casing
  const beaconObsidian = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(S * 0.78, S * 0.22, S * 0.78)),
    blockMaterials.obsidian
  );
  beaconObsidian.position.y = S * 0.115;
  beaconObsidian.castShadow = false;
  beaconObsidian.receiveShadow = false;
  beaconObsidian.renderOrder = 1;
  beaconObsidian.userData.buildingId = 'townhall';

  // 2. Bright glowing Nether Star core centered inside
  const beaconStarMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xc9fbff,
    })
  );
  const beaconStarMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(S * 0.54, S * 0.54, S * 0.54)),
    beaconStarMat
  );
  beaconStarMesh.position.y = S * 0.5;
  beaconStarMesh.castShadow = false;
  beaconStarMesh.receiveShadow = false;
  beaconStarMesh.renderOrder = 1;
  beaconStarMesh.userData.buildingId = 'townhall';

  // 3. Outer Glass casing
  const beaconGlassMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: textures.glass,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  const beaconGlassMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(S * 0.99, S * 0.99, S * 0.99)),
    beaconGlassMat
  );
  beaconGlassMesh.position.y = S * 0.5;
  beaconGlassMesh.castShadow = false;
  beaconGlassMesh.receiveShadow = false;
  beaconGlassMesh.renderOrder = 2;
  beaconGlassMesh.userData.buildingId = 'townhall';

  // Dual-layer rotating Beacon Beam rising straight through the skylight into the sky (height = 44)
  const beaconCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe8ffff,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      fog: false,
    })
  );
  const beaconAuraMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      fog: false,
    })
  );
  const beaconCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 44, 0.22)), beaconCoreMat);
  beaconCore.position.y = S * 0.5 + 22;
  beaconCore.castShadow = false;
  beaconCore.receiveShadow = false;
  beaconCore.renderOrder = 3;
  beaconCore.userData.buildingId = 'townhall';

  const beaconAura = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 44, 0.42)), beaconAuraMat);
  beaconAura.position.y = S * 0.5 + 22;
  beaconAura.castShadow = false;
  beaconAura.receiveShadow = false;
  beaconAura.renderOrder = 4;
  beaconAura.userData.buildingId = 'townhall';

  beaconGroup.add(beaconObsidian, beaconStarMesh, beaconGlassMesh, beaconCore, beaconAura);
  buildingGroups.townhall.add(beaconGroup);

  // ---- ESF BBQ Rising Voxel Smoke Cubes (Single InstancedMesh, local to buildingGroups.restaurant) ----
  const restTransform = buildingTransforms.restaurant;
  const smokeLocalX = 3;
  const smokeLocalZ = -4;
  const smokeWorldBaseX = (smokeLocalX * restTransform.cos + smokeLocalZ * restTransform.sin) * S;
  const smokeWorldBaseY = (restTransform.offsetY + 10.7) * S;
  const smokeWorldBaseZ = (-smokeLocalX * restTransform.sin + smokeLocalZ * restTransform.cos) * S;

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

    const initKey = `${gx},${gy},${gz}`;
    if (worldVoxels.has(initKey) || waterSources.has(initKey)) {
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

      const stepKey = `${gx},${gy},${gz}`;
      if (worldVoxels.has(stepKey) || waterSources.has(stepKey)) {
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

    if (type === 'water') {
      if (y < WATER_MIN_Y || y > WATER_MAX_Y) return false;
      if (Math.abs(x) > WATER_MAX_XZ || Math.abs(z) > WATER_MAX_XZ) return false;
      if (waterSources.has(key)) return false;

      waterSources.set(key, { gx: x, gy: y, gz: z });
      waterCells.set(key, { gx: x, gy: y, gz: z, level: 8, falling: false });

      if (baseWaterSources.has(key)) {
        delete edits[key];
      } else {
        edits[key] = 'water';
      }

      rebuildWaterMesh();
      markWaterDirty();
      saveVoxelEdits(edits);
      return true;
    }

    const base = baseVoxels.get(key);
    const owner: VoxelOwner = base ? base.owner : 'island';
    worldVoxels.set(key, { type, owner, gx: x, gy: y, gz: z });
    addToBucket(owner, type, key, x, y, z);

    const displacedSource = waterSources.delete(key);
    const displacedFlow = waterCells.delete(key);
    if (displacedSource || displacedFlow || hasAdjacentWater(x, y, z)) {
      rebuildWaterMesh();
      markWaterDirty();
    }

    if (base && base.type === type) {
      delete edits[key];
    } else {
      edits[key] = type;
    }

    if (type === 'glowstone') {
      glowstoneCells.set(key, {
        gx: x,
        gy: y,
        gz: z,
        isUserPlaced: edits[key] === 'glowstone',
      });
      glowLightsDirty = true;
    } else if (hasAdjacentGlowstone(x, y, z)) {
      glowLightsDirty = true;
    }

    spawnPlacePop(x, y, z, owner, type, key);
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

    if (!existing) {
      if (!waterSources.has(key)) return false;
      waterSources.delete(key);
      waterCells.delete(key);
      if (baseWaterSources.has(key) || baseVoxels.has(key)) {
        edits[key] = null;
      } else {
        delete edits[key];
      }
      spawnBreakDebris(x, y, z, 'water');
      rebuildWaterMesh();
      markWaterDirty();
      saveVoxelEdits(edits);
      return true;
    }

    for (let i = 0; i < popPool.length; i++) {
      if (popPool[i].active && popPool[i].key === key) {
        popPool[i].active = false;
        popPool[i].mesh.visible = false;
      }
    }

    worldVoxels.delete(key);
    removeFromBucket(existing.owner, existing.type, key);

    if (existing.type === 'glowstone') {
      glowstoneCells.delete(key);
      glowLightsDirty = true;
    } else if (hasAdjacentGlowstone(x, y, z)) {
      glowLightsDirty = true;
    }

    if (baseVoxels.has(key) || baseWaterSources.has(key)) {
      edits[key] = null;
    } else {
      delete edits[key];
    }

    spawnBreakDebris(x, y, z, existing.type);
    rebuildOwnerMesh(existing.owner, existing.type);
    if (hasAdjacentWater(x, y, z)) {
      rebuildWaterMesh();
    }
    markWaterDirty();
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
    for (let i = 0; i < debrisPool.length; i++) {
      debrisPool[i].active = false;
      debrisPool[i].mesh.visible = false;
    }
    for (let i = 0; i < popPool.length; i++) {
      popPool[i].active = false;
      popPool[i].mesh.visible = false;
    }
    for (let i = 0; i < dustPool.length; i++) {
      dustPool[i].active = false;
      dustPool[i].mesh.visible = false;
    }

    const dirtyBuckets = new Set<string>(ownerMeshes.keys());
    for (const k of Object.keys(edits)) {
      delete edits[k];
    }
    worldVoxels.clear();
    glowstoneCells.clear();
    ownerTypeBuckets.clear();

    for (const [key, voxel] of baseVoxels.entries()) {
      worldVoxels.set(key, { ...voxel });
      addToBucket(voxel.owner, voxel.type, key, voxel.gx, voxel.gy, voxel.gz);
      if (voxel.type === 'glowstone') {
        glowstoneCells.set(key, {
          gx: voxel.gx,
          gy: voxel.gy,
          gz: voxel.gz,
          isUserPlaced: false,
        });
      }
      dirtyBuckets.add(`${voxel.owner}:${voxel.type}`);
    }
    glowLightsDirty = true;

    for (const bucketKey of dirtyBuckets) {
      const sep = bucketKey.indexOf(':');
      if (sep <= 0) continue;
      const owner = bucketKey.slice(0, sep) as VoxelOwner;
      const blockType = bucketKey.slice(sep + 1) as BlockType;
      rebuildOwnerMesh(owner, blockType);
    }

    waterSources.clear();
    waterCells.clear();
    for (const [key, coord] of baseWaterSources.entries()) {
      waterSources.set(key, { ...coord });
      waterCells.set(key, { gx: coord.gx, gy: coord.gy, gz: coord.gz, level: 8, falling: false });
    }
    waterDirty = true;
    for (let i = 0; i < 24 && waterDirty; i++) {
      stepWaterSimulation();
    }
    waterDirty = false;
    waterTickAccum = 0;
    rebuildWaterMesh();

    saveVoxelEdits(edits);
  };

  const getEditCount = (): number => Object.keys(edits).length;

  const getBlockMaterial = (type: EditableBlockType): THREE.Material | THREE.Material[] =>
    blockMaterials[type];

  // Pre-allocated helpers for zero-allocation 60fps update()
  const tmpDummy = new THREE.Object3D();
  const targetSky = new THREE.Color();
  const targetSkyZenith = new THREE.Color();
  const targetSkyHorizon = new THREE.Color();
  const targetFog = new THREE.Color();
  const targetSunColor = new THREE.Color();
  const targetSunGlow = new THREE.Color();
  const targetFillColor = new THREE.Color();
  const targetHemiSky = new THREE.Color();
  const targetHemiGround = new THREE.Color();
  const targetDeepColor = new THREE.Color();
  const targetShallowColor = new THREE.Color();
  const targetCloudTint = new THREE.Color();
  const targetSunPos = new THREE.Vector3();
  const targetOrbPos = new THREE.Vector3();
  const targetOrbDir = new THREE.Vector3();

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

  const starColorLow = new THREE.Color(0x7ef3ff);
  const starColorHigh = new THREE.Color(0xc9fbff);

  const updateFountainSplashes = (elapsed: number) => {
    const activeWindow = 0.82;
    for (let i = 0; i < SPLASH_COUNT; i++) {
      const d = splashDroplets[i];
      const cycle = (elapsed * d.speed + d.phase) % 1.0;
      if (cycle >= activeWindow) {
        tmpDummy.position.set(d.baseX, d.baseY - 0.1, d.baseZ);
        tmpDummy.rotation.set(0, 0, 0);
        tmpDummy.scale.setScalar(0.0001);
      } else {
        const u = cycle / activeWindow;
        const arc = 4 * d.peak * u * (1 - u);
        const radius = d.rStart + (d.rEnd - d.rStart) * u;
        const sc = Math.sin(u * Math.PI);
        tmpDummy.position.set(
          d.baseX + Math.cos(d.angle) * radius,
          d.baseY + arc,
          d.baseZ + Math.sin(d.angle) * radius
        );
        tmpDummy.rotation.set(u * 3.1, u * 2.2, 0);
        tmpDummy.scale.setScalar(Math.max(0.001, 0.55 + sc * 0.55));
      }
      tmpDummy.updateMatrix();
      splashInst.setMatrixAt(i, tmpDummy.matrix);
    }
    splashInst.instanceMatrix.needsUpdate = true;
  };

  // Initialize dynamic buffers on frame 0
  updateClouds(0, false);
  updateSmoke(0, false);
  updateFountainSplashes(0);

  const update = (
    elapsed: number,
    dt: number,
    mode: 'day' | 'dusk' | 'night',
    camPos: THREE.Vector3,
    _targetPos: THREE.Vector3,
    reducedMotion: boolean
  ): void => {
    const p = MOOD_PALETTES[mode];
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-3.6 * Math.min(dt, 0.1));

    // Sky Dome, Ocean Palette, Fog & Lighting transitions
    targetSky.setHex(p.skyHex);
    targetSkyZenith.setHex(p.skyZenithHex);
    targetSkyHorizon.setHex(p.skyHorizonHex);
    targetFog.setHex(p.fogHex);
    skyColor.lerp(targetSky, alpha);
    skyZenith.lerp(targetSkyZenith, alpha);
    skyHorizon.lerp(targetSkyHorizon, alpha);
    fogColor.lerp(targetFog, alpha);
    fog.color.copy(fogColor);

    targetSunColor.setHex(p.sunColorHex);
    targetSunGlow.setHex(p.sunGlowHex);
    sunLight.color.lerp(targetSunColor, alpha);
    oceanSunColor.lerp(targetSunColor, alpha);
    sunGlowColor.lerp(targetSunGlow, alpha);
    skyDomeUniforms.uSunGlowStrength.value +=
      (p.sunGlowStrength - skyDomeUniforms.uSunGlowStrength.value) * alpha;
    sunLight.intensity += (p.sunIntensity - sunLight.intensity) * alpha;
    targetSunPos.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]);
    sunLight.position.lerp(targetSunPos, alpha);

    targetFillColor.setHex(p.fillColorHex);
    fillLight.color.lerp(targetFillColor, alpha);
    fillLight.intensity += (p.fillIntensity - fillLight.intensity) * alpha;

    targetHemiSky.setHex(p.hemiSkyHex);
    targetHemiGround.setHex(p.hemiGroundHex);
    hemiLight.color.lerp(targetHemiSky, alpha);
    hemiLight.groundColor.lerp(targetHemiGround, alpha);
    hemiLight.intensity += (p.hemiIntensity - hemiLight.intensity) * alpha;

    targetDeepColor.setHex(p.waterDeepHex);
    targetShallowColor.setHex(p.waterShallowHex);
    oceanDeepColor.lerp(targetDeepColor, alpha);
    oceanShallowColor.lerp(targetShallowColor, alpha);

    targetCloudTint.setHex(p.cloudTintHex);
    cloudMat.color.lerp(targetCloudTint, alpha);

    glowstoneMat.emissiveIntensity += (p.glowIntensity - glowstoneMat.emissiveIntensity) * alpha;
    starMat.opacity += (p.starOpacity - starMat.opacity) * alpha;
    stars.visible = starMat.opacity > 0.02;

    if (glowLightsDirty || (glowPoolSaturated && camPos.distanceToSquared(lastGlowAssignCamPos) > 2.25)) {
      assignGlowstoneLights(camPos);
    }
    currentGlowLightIntensity += (p.glowLightIntensity - currentGlowLightIntensity) * alpha;
    for (let i = 0; i < GLOW_POOL_SIZE; i++) {
      if (i < activeGlowLightCount) {
        const flicker = reducedMotion ? 1.0 : 1.0 + Math.sin(elapsed * 2.8 + i * 1.9) * 0.03;
        glowLights[i].intensity = currentGlowLightIntensity * flicker;
      } else {
        glowLights[i].intensity = 0;
      }
    }

    buildingSigns.update(mode, dt, reducedMotion);
    phoenixMob.update(elapsed, dt, reducedMotion);

    // Square Sun & Moon positioning + synced shader celestial direction
    targetOrbPos.set(p.orbPos[0], p.orbPos[1], p.orbPos[2]);
    targetOrbDir.copy(targetOrbPos).normalize();
    currentOrbDir.lerp(targetOrbDir, alpha).normalize();
    skyDomeUniforms.uSunDir.value.copy(currentOrbDir);
    oceanUniforms.uSunDir.value.copy(currentOrbDir);

    sunGroup.visible = p.showSun;
    if (p.showSun) {
      sunGroup.position.lerp(targetOrbPos, alpha);
      sunGroup.lookAt(0, 0, 0);
    }
    moonGroup.visible = p.showMoon;
    if (p.showMoon) {
      moonGroup.position.lerp(targetOrbPos, alpha);
      moonGroup.lookAt(0, 0, 0);
    }

    // Animated Minecraft effects (paused gracefully when reducedMotion is enabled)
    if (!reducedMotion) {
      updateClouds(elapsed, false);
      updateSmoke(elapsed, false);
      updateFountainSplashes(elapsed);

      oceanUniforms.uTime.value = elapsed;
      uWindTime.value = elapsed;

      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.6);
      beaconStarMat.color.copy(starColorLow).lerp(starColorHigh, pulse);
      beaconStarMesh.scale.setScalar(0.95 + pulse * 0.08);
      beaconCore.rotation.y = elapsed * 1.4;
      beaconAura.rotation.y = -elapsed * 0.9;
      beaconAuraMat.opacity = 0.27 + pulse * 0.06;
    }

    // Update transient break debris, place pop-in, and place dust pools
    const fxDt = Math.min(dt, 0.05);
    for (let i = 0; i < debrisPool.length; i++) {
      const p = debrisPool[i];
      if (!p.active) continue;
      p.age += reducedMotion ? DEBRIS_DURATION : fxDt;
      if (p.age >= DEBRIS_DURATION) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy += DEBRIS_GRAVITY * fxDt;
      p.mesh.position.x += p.vx * fxDt;
      p.mesh.position.y += p.vy * fxDt;
      p.mesh.position.z += p.vz * fxDt;
      p.mesh.rotation.x += p.rx * fxDt;
      p.mesh.rotation.y += p.ry * fxDt;
      p.mesh.rotation.z += p.rz * fxDt;
      const t = p.age / DEBRIS_DURATION;
      p.mesh.scale.setScalar(Math.max(0.001, 1 - t * t));
    }

    for (let i = 0; i < popPool.length; i++) {
      const p = popPool[i];
      if (!p.active) continue;
      p.age += reducedMotion ? POP_DURATION : fxDt;
      if (p.age >= POP_DURATION) {
        p.active = false;
        p.mesh.visible = false;
        rebuildOwnerMesh(p.owner, p.blockType);
        continue;
      }
      const t = p.age / POP_DURATION;
      let sc: number;
      if (t < 0.65) {
        const u = t / 0.65;
        const ease = 1 - (1 - u) * (1 - u);
        sc = 0.55 + (1.06 - 0.55) * ease;
      } else {
        const u = (t - 0.65) / 0.35;
        sc = 1.06 + (1.0 - 1.06) * u;
      }
      p.mesh.scale.setScalar(sc);
    }

    for (let i = 0; i < dustPool.length; i++) {
      const d = dustPool[i];
      if (!d.active) continue;
      d.age += reducedMotion ? DUST_DURATION : fxDt;
      if (d.age >= DUST_DURATION) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.mesh.position.x += d.vx * fxDt;
      d.mesh.position.y += d.vy * fxDt;
      d.mesh.position.z += d.vz * fxDt;
      const t = d.age / DUST_DURATION;
      d.mesh.scale.setScalar(Math.max(0.001, 1 - t));
    }

    // Step cellular water simulation at 5Hz (0.20s) only while unsettled
    if (waterDirty) {
      waterTickAccum += Math.min(dt, 0.1);
      if (waterTickAccum >= WATER_TICK_INTERVAL) {
        waterTickAccum -= WATER_TICK_INTERVAL;
        if (waterTickAccum > WATER_TICK_INTERVAL) waterTickAccum = 0;
        stepWaterSimulation();
      }
    }
  };

  const dispose = (): void => {
    scene.remove(root);
    buildingSigns.dispose();
    phoenixMob.dispose();
    for (const inst of ownerMeshes.values()) {
      inst.dispose();
    }
    ownerMeshes.clear();
    glowstoneCells.clear();
    for (let i = 0; i < glowLights.length; i++) {
      glowLights[i].dispose();
    }
    waterGeo.dispose();
    splashInst.dispose();
    cloudInst.dispose();
    smokeInst.dispose();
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
    getBlockMaterial,
    update,
    dispose,
  };
}
