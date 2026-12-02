import * as THREE from 'three';
import type { BuildingId } from '../types/phoenix';
import { BUILDING_LAYOUT } from './environment';
import { createMinecraftTextures, type MinecraftTextures } from './minecraftTextures';

export interface MinecraftWorldHandle {
  root: THREE.Group;
  buildingGroups: Record<BuildingId, THREE.Group>;
  selectionRings: Record<BuildingId, THREE.Mesh>;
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

const S = 0.45; // Voxel unit size (12 * 0.45 = 5.40, aligning cleanly to BUILDING_LAYOUT)

type BlockType =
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

  flush(
    parent: THREE.Group,
    boxGeo: THREE.BoxGeometry,
    materials: Record<BlockType, THREE.Material | THREE.Material[]>,
    options?: {
      buildingId?: BuildingId;
      originY?: number;
      castShadow?: boolean;
      receiveShadow?: boolean;
    }
  ): THREE.InstancedMesh[] {
    const buckets = new Map<BlockType, VoxelCell[]>();
    for (const cell of this.cells.values()) {
      let arr = buckets.get(cell.type);
      if (!arr) {
        arr = [];
        buckets.set(cell.type, arr);
      }
      arr.push(cell);
    }

    const originY = options?.originY ?? 0;
    const dummy = new THREE.Object3D();
    const created: THREE.InstancedMesh[] = [];

    for (const [blockType, list] of buckets.entries()) {
      const mat = materials[blockType];
      const inst = new THREE.InstancedMesh(boxGeo, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        dummy.position.set(c.gx * S, originY + (c.gy + 0.5) * S, c.gz * S);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingBox();
      inst.computeBoundingSphere();

      const isTranslucent = blockType === 'glass' || blockType === 'water';
      inst.castShadow = (options?.castShadow ?? true) && !isTranslucent;
      inst.receiveShadow = options?.receiveShadow ?? true;
      if (options?.buildingId) {
        inst.userData.buildingId = options.buildingId;
      }
      parent.add(inst);
      created.push(inst);
    }

    return created;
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

  islandBatch.flush(islandGroup, sharedBoxGeo, blockMaterials, {
    castShadow: true,
    receiveShadow: true,
  });

  // Raised Central Dais under Town Hall (flush with Town Hall's y = 0.52 elevation)
  const daisBatch = new VoxelBatch();
  for (let dz = -5; dz <= 5; dz++) {
    for (let dx = -5; dx <= 5; dx++) {
      if (Math.abs(dx) === 5 && Math.abs(dz) === 5) continue;
      if (Math.abs(dx) === 5 || Math.abs(dz) === 5) {
        daisBatch.set('stoneBrick', dx, 0, dz);
      } else {
        daisBatch.set('sandstone', dx, 0, dz);
      }
    }
  }
  daisBatch.flush(islandGroup, sharedBoxGeo, blockMaterials, {
    originY: 0.52 - S,
    castShadow: true,
    receiveShadow: true,
  });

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

  // ---- Build All 5 Landmarks ----
  const buildingGroups = {} as Record<BuildingId, THREE.Group>;
  const selectionRings = {} as Record<BuildingId, THREE.Mesh>;

  const builders: Record<BuildingId, (b: VoxelBatch) => void> = {
    townhall: buildTownHallVoxels,
    masjid: buildMasjidVoxels,
    restaurant: buildRestaurantVoxels,
    dojo: buildDojoVoxels,
    gym: buildGymVoxels,
  };

  for (const spec of BUILDING_LAYOUT) {
    const group = new THREE.Group();
    group.name = `MinecraftBuilding_${spec.id}`;
    group.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    group.rotation.y = spec.rotY;
    group.userData.buildingId = spec.id;

    const batch = new VoxelBatch();
    builders[spec.id](batch);
    batch.flush(group, sharedBoxGeo, blockMaterials, {
      buildingId: spec.id,
      castShadow: true,
      receiveShadow: true,
    });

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
    ringMesh.position.y = 0.04;
    group.add(ringMesh);

    root.add(group);
    buildingGroups[spec.id] = group;
    selectionRings[spec.id] = ringMesh;
  }

  // ---- Town Hall Minecraft Beacon Beam ----
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(0, 13.4 * S, 0);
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
    const baseX = 3 * S;
    const baseY = 9.7 * S;
    const baseZ = -2 * S;
    for (let i = 0; i < smokeCount; i++) {
      const phase = i / smokeCount;
      const cycle = (t * 0.34 + phase) % 1.0;
      const rise = cycle * 2.1;
      const driftX = Math.sin(t * 1.4 + i * 1.3) * 0.16 * cycle;
      const driftZ = Math.cos(t * 1.1 + i * 0.9) * 0.14 * cycle;
      const puffScale = Math.sin(cycle * Math.PI) * (0.65 + cycle * 0.65);

      tmpDummy.position.set(baseX + driftX, baseY + rise, baseZ + driftZ);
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
      beaconCoreMat.opacity = 0.33 + pulse * 0.10;
      beaconAuraMat.opacity = 0.32 + pulse * 0.10;
      beaconAura.scale.set(1 + pulse * 0.08, 1, 1 + pulse * 0.08);
    }
  };

  const dispose = (): void => {
    scene.remove(root);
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
    update,
    dispose,
  };
}
