import type { BuildingId } from '../types/phoenix';

export type BuildingBlockType =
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

export interface VoxelCell {
  type: BuildingBlockType;
  gx: number;
  gy: number;
  gz: number;
}

export interface BuildingSignAnchor {
  lx: number;
  ly: number;
  lz: number;
  localYaw: number;
}

export class VoxelBatch {
  private cells = new Map<string, VoxelCell>();

  set(type: BuildingBlockType, gx: number, gy: number, gz: number): void {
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
    type: BuildingBlockType,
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

  getCells(): IterableIterator<VoxelCell> {
    return this.cells.values();
  }
}

function fillHollowBox(
  batch: VoxelBatch,
  type: BuildingBlockType,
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
          batch.set(type, x, y, z);
        }
      }
    }
  }
}

function isChamferPerimeter(
  x: number,
  z: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  maxDiagSum: number
): boolean {
  if (x < minX || x > maxX || z < minZ || z > maxZ || x + z > maxDiagSum) {
    return false;
  }
  return (
    x === minX ||
    x === maxX ||
    z === minZ ||
    z === maxZ ||
    x + z === maxDiagSum ||
    x + z === maxDiagSum - 1
  );
}

function fillChamferFloor(
  batch: VoxelBatch,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  maxDiagSum: number,
  gy: number,
  picker: (x: number, z: number) => BuildingBlockType
): void {
  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      if (x + z <= maxDiagSum) {
        batch.set(picker(x, z), x, gy, z);
      }
    }
  }
}

function fillChamferWalls(
  batch: VoxelBatch,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  maxDiagSum: number,
  y0: number,
  y1: number,
  picker: (x: number, y: number, z: number) => BuildingBlockType
): void {
  for (let y = y0; y <= y1; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        if (isChamferPerimeter(x, z, minX, maxX, minZ, maxZ, maxDiagSum)) {
          batch.set(picker(x, y, z), x, y, z);
        }
      }
    }
  }
}

function clearDiagonalPortal(
  batch: VoxelBatch,
  minDiagSum: number,
  maxDiagSum: number,
  maxTransverseDiff: number,
  y0: number,
  y1: number
): void {
  for (let y = y0; y <= y1; y++) {
    for (let z = 0; z <= maxDiagSum; z++) {
      for (let x = 0; x <= maxDiagSum; x++) {
        const sum = x + z;
        if (sum >= minDiagSum && sum <= maxDiagSum && Math.abs(x - z) <= maxTransverseDiff) {
          batch.clear(x, y, z);
        }
      }
    }
  }
}

// =============================================================================
// 1. TOWN HALL HQ — Erbil Citadel Royal Keep (faces +Z, skylight open at 0,0)
// =============================================================================
function buildTownHallVoxels(batch: VoxelBatch): void {
  // Terraced stone & quartz floor (local gy = -1, seated on central dais)
  for (let z = -7; z <= 7; z++) {
    for (let x = -7; x <= 7; x++) {
      if (Math.abs(x) === 7 && Math.abs(z) === 7) continue;
      if (Math.abs(x) === 7 || Math.abs(z) === 7) {
        batch.set('stoneBrick', x, -1, z);
      } else if (Math.abs(x) <= 1 && z >= -4 && z <= 6) {
        batch.set(x === 0 ? 'netherBrick' : 'goldBlock', x, -1, z);
      } else if (Math.abs(x) === 6 || Math.abs(z) === 6) {
        batch.set('quartz', x, -1, z);
      } else {
        batch.set((x + z) % 2 === 0 ? 'quartz' : 'sandstone', x, -1, z);
      }
    }
  }

  // Sweeping +Z South entrance landing & stepped threshold
  for (let x = -3; x <= 3; x++) {
    batch.set(Math.abs(x) <= 2 ? 'quartz' : 'stoneBrick', x, -1, 7);
  }
  for (let x = -2; x <= 2; x++) {
    batch.set(Math.abs(x) <= 1 ? 'quartz' : 'stoneBrick', x, -2, 8);
  }
  // Flanking South stair plinths & braziers
  for (const sx of [-4, 4]) {
    batch.set('stoneBrick', sx, -1, 7);
    batch.set('quartz', sx, 0, 7);
    batch.set('glowstone', sx, 1, 7);
  }

  // Recessed main citadel walls ([-6..6], gy = 0..6)
  fillHollowBox(batch, 'stoneBrick', -6, 0, -6, 6, 0, 6);
  fillHollowBox(batch, 'sandstone', -6, 1, -6, 6, 5, 6);
  fillHollowBox(batch, 'quartz', -6, 6, -6, 6, 6, 6);

  // Outer projecting quartz pilasters (1-block layered facade depth)
  for (const p of [-3, 0, 3]) {
    for (let y = 0; y <= 6; y++) {
      const mat: BuildingBlockType = y === 6 ? 'goldBlock' : 'quartz';
      batch.set(mat, -7, y, p);
      batch.set(mat, 7, y, p);
      if (p !== 0) {
        batch.set(mat, p, y, -7);
      }
    }
  }
  for (let y = 0; y <= 6; y++) {
    batch.set(y === 6 ? 'goldBlock' : 'quartz', 0, y, -7);
  }

  // Grand recessed +Z Entrance Arch & Portico (gz = 6..7)
  for (const px of [-3, -2, 2, 3]) {
    for (let y = 0; y <= 5; y++) {
      if (Math.abs(px) === 3 && y === 5) continue;
      batch.set(y === 0 ? 'stoneBrick' : 'quartz', px, y, 7);
    }
  }
  // Architrave & golden keystone header (gy = 4..5 at gz = 7)
  for (let x = -2; x <= 2; x++) {
    batch.set('goldBlock', x, 4, 7);
    batch.set(Math.abs(x) === 2 ? 'quartz' : 'goldBlock', x, 5, 7);
  }
  batch.set('quartz', 0, 6, 7);
  batch.set('goldBlock', -1, 6, 7);
  batch.set('goldBlock', 1, 6, 7);
  // Flanking glowing portal lanterns
  batch.set('glowstone', -3, 2, 7);
  batch.set('glowstone', 3, 2, 7);
  batch.set('glowstone', -3, 4, 7);
  batch.set('glowstone', 3, 4, 7);

  // Clear wide 3x4 walk-in portal on +Z (gx = -1..1, gy = 0..3)
  for (let y = 0; y <= 3; y++) {
    for (let x = -1; x <= 1; x++) {
      batch.clear(x, y, 6);
      batch.clear(x, y, 7);
    }
  }
  batch.set('goldBlock', -1, 3, 6);
  batch.set('goldBlock', 1, 3, 6);
  batch.clear(0, 3, 6);
  batch.clear(-1, 3, 6);
  batch.clear(1, 3, 6);

  // Recessed tall stained-glass windows with stoneBrick sills & glowstone headers
  for (const s of [-1, 1]) {
    for (const gz of [-2, -1, 1, 2]) {
      batch.set('stoneBrick', s * 7, 1, gz);
      for (let y = 1; y <= 4; y++) {
        batch.set('glass', s * 6, y, gz);
      }
    }
    batch.set('glowstone', s * 6, 5, -2);
    batch.set('glowstone', s * 6, 5, 2);
  }
  for (const gx of [-2, -1, 1, 2]) {
    batch.set('stoneBrick', gx, 1, -7);
    for (let y = 1; y <= 4; y++) {
      batch.set('glass', gx, y, -6);
    }
  }
  batch.set('glowstone', -2, 5, -6);
  batch.set('glowstone', 2, 5, -6);

  // 4 Corner Watch-Turrets with golden crenellations & glowstone braziers (gy = 0..10)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx = sx * 6;
      const cz = sz * 6;
      // Anchor corner block down to dais rim
      batch.set('stoneBrick', sx * 7, -2, sz * 7);
      batch.set('stoneBrick', sx * 7, -1, sz * 7);

      for (let y = 0; y <= 8; y++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const tx = cx + dx;
            const tz = cz + dz;
            if (dx === 0 && dz === 0 && y <= 7) continue;
            const isOuterCorner = Math.abs(dx) === 1 && Math.abs(dz) === 1;
            const mat: BuildingBlockType =
              y === 0
                ? 'stoneBrick'
                : isOuterCorner
                  ? 'quartz'
                  : y === 8
                    ? 'quartz'
                    : 'sandstone';
            batch.set(mat, tx, y, tz);
          }
        }
      }
      // Turret upper flared gallery & arrow slits
      batch.set('glass', cx + sx, 6, cz);
      batch.set('glass', cx, 6, cz + sz);

      // Crenellated goldBlock merlons + central glowstone brazier (gy = 9..10)
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          batch.set('stoneBrick', cx + dx, 9, cz + dz);
          if (Math.abs(dx) === 1 && Math.abs(dz) === 1) {
            batch.set('goldBlock', cx + dx, 10, cz + dz);
          }
        }
      }
      batch.set('goldBlock', cx, 9, cz);
      batch.set('glowstone', cx, 10, cz);
    }
  }

  // Interior: 4 vaulted quartz columns & upper arches
  for (const cx of [-3, 3]) {
    for (const cz of [-3, 3]) {
      for (let y = 0; y <= 6; y++) {
        batch.set(y === 0 || y === 6 ? 'goldBlock' : 'quartz', cx, y, cz);
      }
    }
  }
  for (let i = -3; i <= 3; i++) {
    batch.set('quartz', i, 6, -3);
    batch.set('quartz', i, 6, 3);
    batch.set('quartz', -3, 6, i);
    batch.set('quartz', 3, 6, i);
  }

  // Interior: Central 3x3 Gold Beacon Pedestal (gy = 0), keeping (0, 1.., 0) OPEN for Beacon!
  batch.fill('goldBlock', -1, 0, -1, 1, 0, 1);

  // Interior: Throne / Map-Table Dais along back wall (-Z)
  batch.fill('quartz', -2, 0, -5, 2, 0, -4);
  batch.set('goldBlock', -2, 0, -4);
  batch.set('goldBlock', 2, 0, -4);
  batch.set('netherBrick', 0, 0, -5);
  batch.set('netherBrick', 0, 1, -5);
  batch.set('goldBlock', -1, 0, -5);
  batch.set('goldBlock', 1, 0, -5);
  batch.set('goldBlock', 0, 2, -5);
  batch.set('goldBlock', 0, 3, -5);
  batch.set('glowstone', -2, 1, -5);
  batch.set('glowstone', 2, 1, -5);

  // Interior: Side council map-tables
  for (const sx of [-4, 4]) {
    batch.set('darkOakPlanks', sx, 0, -2);
    batch.set('oakPlanks', sx, 0, -1);
    batch.set('darkOakPlanks', sx, 0, 0);
  }

  // Roof deck rim (gy = 7) with open central skylight vault
  for (let z = -6; z <= 6; z++) {
    for (let x = -6; x <= 6; x++) {
      if (Math.abs(x) >= 4 || Math.abs(z) >= 4) {
        batch.set('quartz', x, 7, z);
      }
    }
  }
  // Crenellated gold parapet around roof deck (gy = 8)
  for (let i = -4; i <= 4; i += 2) {
    batch.set('goldBlock', i, 8, -6);
    batch.set('goldBlock', i, 8, 6);
    batch.set('goldBlock', -6, 8, i);
    batch.set('goldBlock', 6, 8, i);
  }

  // Hanging interior chandelier ring suspended around the beacon shaft (gy = 7..8)
  for (const [cx, cz] of [
    [-2, 0],
    [2, 0],
    [0, -2],
    [0, 2],
  ]) {
    batch.set('ironBlock', cx, 8, cz);
    batch.set('glowstone', cx, 7, cz);
  }

  // Hollow stepped Royal Gold & Quartz Dome (gy = 7..13) with open skylight at (0, 0)
  fillHollowBox(batch, 'quartz', -4, 7, -4, 4, 8, 4);
  for (const cx of [-4, 4]) {
    for (const cz of [-4, 4]) {
      batch.clear(cx, 7, cz);
      batch.clear(cx, 8, cz);
    }
  }
  for (const s of [-1, 1]) {
    batch.set('glass', s * 4, 8, 0);
    batch.set('glass', 0, 8, s * 4);
  }

  fillHollowBox(batch, 'goldBlock', -3, 9, -3, 3, 10, 3);
  for (const cx of [-3, 3]) {
    for (const cz of [-3, 3]) {
      batch.clear(cx, 10, cz);
    }
  }

  fillHollowBox(batch, 'goldBlock', -2, 11, -2, 2, 11, 2);
  for (const cx of [-2, 2]) {
    for (const cz of [-2, 2]) {
      batch.clear(cx, 11, cz);
    }
  }

  fillHollowBox(batch, 'goldBlock', -1, 12, -1, 1, 12, 1);
  batch.set('glass', -1, 12, 0);
  batch.set('glass', 1, 12, 0);
  batch.set('glass', 0, 12, -1);
  batch.set('glass', 0, 12, 1);
  batch.set('goldBlock', -1, 13, 0);
  batch.set('goldBlock', 1, 13, 0);
  batch.set('goldBlock', 0, 13, -1);
  batch.set('goldBlock', 0, 13, 1);

  // Guarantee beacon shaft (gx=0, gz=0) is completely open from gy=1 through gy=14
  for (let y = 1; y <= 14; y++) {
    batch.clear(0, y, 0);
  }
}

// =============================================================================
// 2. MASJID — Grand Islamic Mosque (45° chamfered iwan facing +X, +Z)
// =============================================================================
function buildMasjidVoxels(batch: VoxelBatch): void {
  // Geometric quartz & sandstone prayer floor with Qibla prayer-row lines (gy = -1)
  fillChamferFloor(batch, -6, 6, -6, 6, 7, -1, (x, z) => {
    if (x === -6 || z === -6 || x === 6 || z === 6 || x + z === 7) {
      return 'quartz';
    }
    const rowSum = x + z;
    if (rowSum === -2 || rowSum === 0 || rowSum === 2) {
      return x === z ? 'goldBlock' : 'darkOakPlanks';
    }
    return (Math.abs(x) + Math.abs(z)) % 2 === 0 ? 'quartz' : 'sandstone';
  });

  // Stepped quartz entrance threshold along 45° diagonal approach (x + z = 8..9)
  for (let z = 2; z <= 7; z++) {
    for (let x = 2; x <= 7; x++) {
      const s = x + z;
      if ((s === 8 || s === 9) && Math.abs(x - z) <= 3) {
        batch.set(s === 8 ? 'quartz' : 'sandstone', x, -1, z);
      }
    }
  }
  // Low flanking lantern pedestals beside the steps
  batch.set('quartz', 6, 0, 3);
  batch.set('glowstone', 6, 1, 3);
  batch.set('quartz', 3, 0, 6);
  batch.set('glowstone', 3, 1, 6);

  // Recessed Sanctuary Walls ([-6..6], chamfer x + z <= 7, gy = 0..6)
  fillChamferWalls(batch, -6, 6, -6, 6, 7, 0, 6, (x, y, z) => {
    const isCorner =
      (x === -6 && z === 6) ||
      (x === 6 && z === -6) ||
      (x === 6 && z === 1) ||
      (x === 1 && z === 6);
    if (y === 0) return 'quartz';
    if (y === 5) return 'quartz';
    if (y === 6) return (x + z) % 2 === 0 ? 'goldBlock' : 'quartz';
    if (isCorner) return 'quartz';
    return 'sandstone';
  });

  // Outer projecting quartz pilasters along back & sides
  for (const p of [-3, 0]) {
    for (let y = 0; y <= 6; y++) {
      const mat: BuildingBlockType = y === 6 ? 'goldBlock' : 'quartz';
      batch.set(mat, -7, y, p);
      batch.set(mat, p, y, -7);
    }
  }
  for (let y = 0; y <= 6; y++) {
    const mat: BuildingBlockType = y === 6 ? 'goldBlock' : 'quartz';
    batch.set(mat, 7, y, -3);
    batch.set(mat, -3, y, 7);
  }

  // Grand 45° Chamfered Front Iwan Portal (x + z = 8, from (6,2) to (2,6))
  for (let y = 0; y <= 6; y++) {
    batch.set(y === 6 ? 'goldBlock' : 'quartz', 6, y, 2);
    batch.set(y === 6 ? 'goldBlock' : 'quartz', 2, y, 6);
  }
  // Pointed iwan arch lintel across gy = 5..6 on x + z = 8
  for (const [ax, az] of [
    [5, 3],
    [4, 4],
    [3, 5],
  ]) {
    batch.set('quartz', ax, 5, az);
    batch.set(ax === 4 ? 'goldBlock' : 'quartz', ax, 6, az);
  }
  batch.set('goldBlock', 4, 5, 4);
  batch.set('goldBlock', 5, 4, 3);
  batch.set('goldBlock', 3, 4, 5);
  // Iwan entry sconces
  batch.set('glowstone', 6, 3, 2);
  batch.set('glowstone', 2, 3, 6);

  // Clear spacious 45° iwan walk-in opening (gy = 0..4, |x - z| <= 2)
  clearDiagonalPortal(batch, 6, 8, 2, 0, 4);
  batch.set('goldBlock', 5, 4, 3);
  batch.set('goldBlock', 3, 4, 5);

  // Recessed arched stained-glass windows on back & side walls
  for (const pos of [-2, 1]) {
    for (let y = 1; y <= 3; y++) {
      batch.set('glass', -6, y, pos);
      batch.set('glass', pos, y, -6);
    }
    batch.set('glowstone', -6, 4, pos);
    batch.set('glowstone', pos, 4, -6);
  }
  for (const pos of [-4, -1]) {
    for (let y = 1; y <= 3; y++) {
      batch.set('glass', 6, y, pos);
      batch.set('glass', pos, y, 6);
    }
    batch.set('glowstone', 6, 4, pos);
    batch.set('glowstone', pos, 4, 6);
  }

  // Interior: Carved Glowing Mihrab Niche at Qibla corner (-5, -5) / (-6, -6)
  for (let y = 0; y <= 4; y++) {
    batch.clear(-5, y, -5);
    batch.set('goldBlock', -6, y, -5);
    batch.set('goldBlock', -5, y, -6);
    batch.set('quartz', -6, y, -6);
  }
  batch.set('glowstone', -6, 3, -6);
  batch.set('goldBlock', -5, 4, -5);
  // Stepped oak Minbar beside Mihrab
  batch.set('oakPlanks', -3, 0, -5);
  batch.fill('oakPlanks', -4, 0, -5, -4, 1, -5);
  batch.set('darkOakPlanks', -4, 2, -5);
  batch.set('goldBlock', -4, 3, -5);

  // Interior: 4 Prayer Hall Columns framing the central dome
  for (const [cx, cz] of [
    [-3, 3],
    [3, -3],
    [-4, -1],
    [-1, -4],
  ]) {
    for (let y = 0; y <= 5; y++) {
      batch.set(y === 0 || y === 5 ? 'quartz' : 'sandstone', cx, y, cz);
    }
  }

  // Roof deck (gy = 6) leaving circular dome opening clear
  for (let z = -6; z <= 6; z++) {
    for (let x = -6; x <= 6; x++) {
      if (x + z > 7) continue;
      if (x * x + z * z > 10) {
        batch.set('sandstone', x, 6, z);
      }
    }
  }
  // Crenellated quartz & gold parapet (gy = 7)
  fillChamferWalls(batch, -6, 6, -6, 6, 7, 7, 7, (x, _y, z) =>
    (x + z) % 2 === 0 ? 'quartz' : 'goldBlock'
  );
  for (let z = -6; z <= 6; z++) {
    for (let x = -6; x <= 6; x++) {
      if (isChamferPerimeter(x, z, -6, 6, -6, 6, 7) && (x - z) % 2 !== 0 && x + z < 7) {
        batch.clear(x, 7, z);
      }
    }
  }

  // Multi-Tiered Sculpted Quartz & Gold Central Dome + Crescent Finial (gy = 7..16)
  for (let z = -4; z <= 4; z++) {
    for (let x = -4; x <= 4; x++) {
      const r2 = x * x + z * z;
      if (r2 >= 10 && r2 <= 17) {
        batch.set('quartz', x, 7, z);
        batch.set(Math.abs(x) === 0 || Math.abs(z) === 0 ? 'glass' : 'quartz', x, 8, z);
      }
      if (r2 >= 7 && r2 <= 13) {
        batch.set('quartz', x, 9, z);
      }
      if (r2 >= 5 && r2 <= 10) {
        batch.set('goldBlock', x, 10, z);
      }
      if (r2 >= 2 && r2 <= 6) {
        batch.set('goldBlock', x, 11, z);
      }
      if (r2 >= 1 && r2 <= 3) {
        batch.set('goldBlock', x, 12, z);
      }
    }
  }
  batch.fill('goldBlock', -1, 13, -1, 1, 13, 1);
  batch.set('goldBlock', 0, 14, 0);
  batch.set('glowstone', 0, 15, 0);
  batch.set('goldBlock', -1, 16, 0);
  batch.set('goldBlock', 0, 16, 0);
  batch.set('goldBlock', 1, 16, 0);

  // Hanging Glowstone Chandelier suspended under central dome (gy = 5..12)
  for (let y = 7; y <= 12; y++) {
    batch.set('ironBlock', 0, y, 0);
  }
  batch.set('goldBlock', 0, 6, 0);
  batch.set('glowstone', 0, 5, 0);
  for (const [dx, dz] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]) {
    batch.set('glowstone', dx, 6, dz);
    batch.set('goldBlock', dx * 2, 6, dz * 2);
  }

  // Tall Slender Corner Minaret at back corner (-6, -6) (gy = 0..18)
  for (let y = 0; y <= 6; y++) {
    const mat: BuildingBlockType = y % 3 === 0 ? 'quartz' : 'sandstone';
    batch.set(mat, -6, y, -6);
    batch.set('quartz', -7, y, -6);
    batch.set('quartz', -6, y, -7);
    if (y >= 4) {
      batch.set('sandstone', -5, y, -6);
      batch.set('sandstone', -6, y, -5);
    }
  }
  for (let y = 7; y <= 11; y++) {
    batch.set(y === 11 ? 'goldBlock' : y % 2 === 0 ? 'quartz' : 'sandstone', -6, y, -6);
  }
  // Viewing balcony at gy = 12
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      batch.set(dx === 0 && dz === 0 ? 'sandstone' : 'quartz', -6 + dx, 12, -6 + dz);
    }
  }
  batch.set('glowstone', -7, 13, -7);
  batch.set('glowstone', -5, 13, -7);
  batch.set('glowstone', -7, 13, -5);
  batch.set('glowstone', -5, 13, -5);
  // Glowstone lantern spire (gy = 13..18)
  batch.set('quartz', -6, 13, -6);
  batch.set('glowstone', -6, 14, -6);
  batch.set('glowstone', -6, 15, -6);
  batch.set('quartz', -6, 16, -6);
  batch.set('goldBlock', -6, 17, -6);
  batch.set('goldBlock', -6, 18, -6);
}

// =============================================================================
// 3. PHOENIX GYM — Modern Industrial Fitness Temple (45° chamfered front +X,+Z)
// =============================================================================
function buildGymVoxels(batch: VoxelBatch): void {
  // Obsidian rubber lifting floor + stoneBrick walkways + oak sparring ring (gy = -1)
  fillChamferFloor(batch, -6, 6, -6, 6, 7, -1, (x, z) => {
    if (x >= -5 && x <= -1 && z >= -5 && z <= -1) {
      const onRingEdge = x === -5 || x === -1 || z === -5 || z === -1;
      return onRingEdge ? 'darkOakPlanks' : 'oakPlanks';
    }
    if (Math.abs(x - z) <= 2 && x + z >= 0) {
      return 'stoneBrick';
    }
    return Math.abs(x) === 6 || Math.abs(z) === 6 || x + z === 7 ? 'obsidian' : 'obsidian';
  });

  // Front 45° entry apron (x + z = 8..9)
  for (let z = 2; z <= 7; z++) {
    for (let x = 2; x <= 7; x++) {
      const s = x + z;
      if ((s === 8 || s === 9) && Math.abs(x - z) <= 3) {
        batch.set(s === 8 ? 'ironBlock' : 'stoneBrick', x, -1, z);
      }
    }
  }

  // Recessed Floor-to-Ceiling Glass Curtain Walls ([-6..6], chamfer x + z <= 7, gy = 0..5)
  fillChamferWalls(batch, -6, 6, -6, 6, 7, 0, 5, (x, y, z) => {
    if (y === 5) return 'ironBlock';
    if (y === 0 && (x === -6 || z === -6)) return 'obsidian';
    return 'glass';
  });

  // Bold Obsidian & IronBlock Exoskeleton Pillars (1 block proud at ±7 & chamfer corners)
  for (let y = 0; y <= 6; y++) {
    const colMat: BuildingBlockType = y % 2 === 0 ? 'obsidian' : 'ironBlock';
    for (const [px, pz] of [
      [-7, -7],
      [-7, -3],
      [-7, 1],
      [-7, 6],
      [-3, -7],
      [1, -7],
      [6, -7],
      [7, -3],
      [7, 1],
      [1, 7],
      [-3, 7],
    ]) {
      batch.set(colMat, px, y, pz);
    }
    // Front 45° chamfer portal mega-columns at (6, 2) and (2, 6) (x + z = 8)
    batch.set(y === 6 ? 'ironBlock' : 'obsidian', 6, y, 2);
    batch.set(y === 6 ? 'ironBlock' : 'obsidian', 2, y, 6);
  }

  // Clear spacious double-height 45° glass-and-iron entrance (gy = 0..4, |x - z| <= 2)
  clearDiagonalPortal(batch, 6, 8, 2, 0, 4);

  // Dramatic 45° Cantilevered Double-Height Entrance Canopy (gy = 5, x + z = 8..9)
  for (let z = 2; z <= 7; z++) {
    for (let x = 2; x <= 7; x++) {
      const s = x + z;
      if ((s === 8 || s === 9) && Math.abs(x - z) <= 3) {
        const isEdge = s === 9 || Math.abs(x - z) === 3;
        batch.set(isEdge ? 'obsidian' : 'ironBlock', x, 5, z);
      }
    }
  }
  // Glowing soffit lights tucked under canopy corners
  batch.set('glowstone', 5, 4, 3);
  batch.set('glowstone', 3, 4, 5);
  batch.set('glowstone', 6, 3, 2);
  batch.set('glowstone', 2, 3, 6);

  // Cantilevered Rooftop Deck (gy = 6, [-7..7], chamfer x + z <= 9) + Glowstone Strips
  fillChamferFloor(batch, -7, 7, -7, 7, 9, 6, (x, z) => {
    const isRim =
      Math.abs(x) === 7 || Math.abs(z) === 7 || x + z === 9 || x + z === 8;
    return isRim ? 'obsidian' : 'ironBlock';
  });
  // Rooftop glass safety parapet & glowing perimeter strips (gy = 7)
  fillChamferWalls(batch, -7, 7, -7, 7, 9, 7, 7, (x, _y, z) => {
    if ((Math.abs(x) === 7 && Math.abs(z) === 7) || (x === 7 && z === 2) || (x === 2 && z === 7)) {
      return 'ironBlock';
    }
    return (x + z) % 3 === 0 ? 'glowstone' : 'glass';
  });

  // Interior overhead glowstone light strips (gy = 5)
  for (let i = -4; i <= 2; i++) {
    batch.set('glowstone', i, 5, -3);
    batch.set('glowstone', -3, 5, i);
  }

  // Interior: Dark-Oak & Gold Sparring Ring Corner Posts ([-5..-1] x [-5..-1])
  for (const rx of [-5, -1]) {
    for (const rz of [-5, -1]) {
      batch.set('goldBlock', rx, 0, rz);
      batch.set('goldBlock', rx, 1, rz);
    }
  }

  // Interior: 2 Iron Barbell Squat / Bench Stations along -X and -Z
  // Station 1 (along -X: gx = -5, gz = 1..4)
  batch.set('ironBlock', -5, 0, 1);
  batch.set('ironBlock', -5, 1, 1);
  batch.set('ironBlock', -5, 0, 3);
  batch.set('ironBlock', -5, 1, 3);
  batch.set('obsidian', -5, 2, 1);
  batch.set('ironBlock', -5, 2, 2);
  batch.set('obsidian', -5, 2, 3);
  batch.set('darkOakPlanks', -4, 0, 2);
  batch.set('darkOakPlanks', -3, 0, 2);

  // Station 2 (along -Z: gz = -5, gx = 1..3)
  batch.set('ironBlock', 1, 0, -5);
  batch.set('ironBlock', 1, 1, -5);
  batch.set('ironBlock', 3, 0, -5);
  batch.set('ironBlock', 3, 1, -5);
  batch.set('obsidian', 1, 2, -5);
  batch.set('ironBlock', 2, 2, -5);
  batch.set('obsidian', 3, 2, -5);
  batch.set('darkOakPlanks', 2, 0, -4);
  batch.set('darkOakPlanks', 2, 0, -3);

  // Dumbbell racks
  for (const [dx, dz] of [
    [4, -5],
    [5, -4],
    [-5, 5],
  ]) {
    batch.set('ironBlock', dx, 0, dz);
    batch.set('obsidian', dx, 1, dz);
  }

  // Monumental Rooftop Voxel Barbell aligned broadside to 45° front (gy = 7..10)
  batch.set('ironBlock', -1, 7, 1);
  batch.set('ironBlock', 1, 7, -1);
  for (let t = -4; t <= 4; t++) {
    batch.set('ironBlock', t, 8, -t);
  }
  for (const c of [-3, 3]) {
    const cx = c;
    const cz = -c;
    for (let y = 7; y <= 9; y++) {
      for (let d = -1; d <= 1; d++) {
        const px = cx + d;
        const pz = cz + d;
        batch.set(y === 8 && d === 0 ? 'ironBlock' : 'obsidian', px, y, pz);
      }
    }
  }
}

// =============================================================================
// 4. ESF BBQ — Warm Ember Smokehouse (45° chamfered porch facing +X, +Z)
// =============================================================================
export const ESF_CHIMNEY_LOCAL: readonly [number, number, number] = [-4, 12, -4];

function buildRestaurantVoxels(batch: VoxelBatch): void {
  // Floor: Warm oakPlanks cabin floor + cobblestone wrapping porch (gy = -1)
  fillChamferFloor(batch, -6, 6, -6, 6, 6, -1, (x, z) =>
    x === -6 || z === -6 || x + z === 6 ? 'cobblestone' : 'oakPlanks'
  );
  // Wrapping covered porch deck around (+X, +Z) corner (x + z = 7..9)
  for (let z = 0; z <= 7; z++) {
    for (let x = 0; x <= 7; x++) {
      const s = x + z;
      if (s >= 7 && s <= 9 && x <= 7 && z <= 7) {
        batch.set(s === 9 ? 'stoneBrick' : 'cobblestone', x, -1, z);
      }
    }
  }

  // Timber-Framed Smokehouse Cabin Walls ([-6..6], chamfer x + z <= 6, gy = 0..4)
  fillChamferWalls(batch, -6, 6, -6, 6, 6, 0, 4, (x, y, z) => {
    const isTimberCorner =
      (x === -6 && z === -6) ||
      (x === 6 && z === -6) ||
      (x === -6 && z === 6) ||
      (x === 6 && z === 0) ||
      (x === 0 && z === 6);
    if (isTimberCorner) return 'oakLog';
    if (y === 0) return 'cobblestone';
    if (y === 4) return 'oakLog';
    return y === 2 ? 'netherBrick' : 'darkOakPlanks';
  });

  // Warm glowing tavern windows
  for (const pos of [-2, 1]) {
    batch.set('glass', -6, 1, pos);
    batch.set('glass', -6, 2, pos);
    batch.set('glass', pos, 1, -6);
    batch.set('glass', pos, 2, -6);
  }
  for (const pos of [-4, -2]) {
    batch.set('glass', 6, 1, pos);
    batch.set('glass', 6, 2, pos);
    batch.set('glass', pos, 1, 6);
    batch.set('glass', pos, 2, 6);
  }
  // Porch flanking cabin windows on x + z = 6
  batch.set('glass', 5, 1, 1);
  batch.set('glass', 5, 2, 1);
  batch.set('glass', 1, 1, 5);
  batch.set('glass', 1, 2, 5);

  // Clear wide 45° walk-in cabin doorway (x + z = 5..6, |x - z| <= 2, gy = 0..3)
  clearDiagonalPortal(batch, 5, 6, 2, 0, 3);

  // Wrapping OakLog & DarkOakPlanks Covered Porch at (+X, +Z) (gy = 0..5)
  for (let y = 0; y <= 3; y++) {
    batch.set('oakLog', 6, y, 3);
    batch.set('oakLog', 3, y, 6);
    batch.set('oakLog', 7, y, 1);
    batch.set('oakLog', 1, y, 7);
  }
  // Porch sloped roof canopy (gy = 4..5, x + z = 7..9)
  for (let z = 0; z <= 7; z++) {
    for (let x = 0; x <= 7; x++) {
      const s = x + z;
      if (s === 7 || s === 8) {
        batch.set(s === 7 ? 'netherBrick' : 'darkOakPlanks', x, 4, z);
      } else if (s === 9) {
        batch.set('darkOakPlanks', x, 4, z);
      }
    }
  }
  // Glowing outdoor string-lanterns along the porch eaves (outside central walk path)
  batch.set('glowstone', 6, 3, 2);
  batch.set('glowstone', 2, 3, 6);
  batch.set('glowstone', 7, 3, 1);
  batch.set('glowstone', 1, 3, 7);

  // Multi-Tiered Stepped Timber & NetherBrick Smokehouse Roof (gy = 5..8)
  fillChamferFloor(batch, -7, 7, -7, 7, 7, 5, (x, z) =>
    Math.abs(x) === 7 || Math.abs(z) === 7 || x + z === 7 ? 'darkOakPlanks' : 'netherBrick'
  );
  fillChamferFloor(batch, -5, 5, -5, 5, 5, 6, (x, z) =>
    Math.abs(x) === 5 || Math.abs(z) === 5 || x + z === 5 ? 'netherBrick' : 'darkOakPlanks'
  );
  fillChamferFloor(batch, -3, 3, -3, 3, 3, 7, (x, z) =>
    Math.abs(x) === 3 || Math.abs(z) === 3 || x + z === 3 ? 'darkOakPlanks' : 'oakPlanks'
  );
  batch.fill('netherBrick', -1, 8, -1, 1, 8, 1);
  batch.clear(1, 8, 1);

  // Interior: Blazing Hearth Pit & Tapered StoneBrick/Cobblestone BBQ Chimney at (-4, gy, -4)
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = -4 + dx;
      const cz = -4 + dz;
      for (let y = 0; y <= 3; y++) {
        if (dx === 1 && dz === 1 && y <= 1) continue; // open hearth facing dining room
        if (dx === 0 && dz === 0 && y <= 1) {
          batch.set('glowstone', cx, y, cz);
        } else {
          batch.set(y === 3 ? 'stoneBrick' : 'cobblestone', cx, y, cz);
        }
      }
    }
  }
  batch.set('netherBrick', -3, 2, -3);
  // Mid tapered chimney stack (gy = 4..8)
  for (let y = 4; y <= 8; y++) {
    batch.set(y % 2 === 0 ? 'cobblestone' : 'stoneBrick', -4, y, -4);
    if (y <= 7) {
      batch.set('stoneBrick', -5, y, -4);
      batch.set('stoneBrick', -4, y, -5);
    }
  }
  // Slender upper flue crowned at ESF_CHIMNEY_LOCAL = [-4, 12, -4]
  batch.set('cobblestone', -4, 9, -4);
  batch.set('stoneBrick', -4, 10, -4);
  batch.set('cobblestone', -4, 11, -4);
  batch.set('stoneBrick', ESF_CHIMNEY_LOCAL[0], ESF_CHIMNEY_LOCAL[1], ESF_CHIMNEY_LOCAL[2]);

  // Interior: Long Serving Counter along -X wall (gx = -5, gz = -1..3)
  for (let z = -1; z <= 3; z++) {
    batch.set(z === 3 ? 'oakPlanks' : 'darkOakPlanks', -5, 0, z);
  }
  batch.set('glowstone', -5, 3, 1);

  // Interior: Oak Dining Booths & Overhead Smokehouse Lanterns
  batch.set('oakLog', 3, 0, -4);
  batch.set('oakPlanks', 4, 0, -4);
  batch.set('darkOakPlanks', 3, 0, -5);

  batch.set('oakLog', -1, 0, -4);
  batch.set('oakPlanks', 0, 0, -4);
  batch.set('darkOakPlanks', -1, 0, -5);

  batch.set('oakLog', -2, 0, 3);
  batch.set('oakPlanks', -3, 0, 3);
  batch.set('darkOakPlanks', -2, 0, 4);

  batch.set('glowstone', 0, 4, -1);
  batch.set('glowstone', 2, 4, -3);
}

// =============================================================================
// 5. PHOENIX DOJO — Multi-Tiered Japanese Pagoda + 45° Torii Gate (+X, +Z)
// =============================================================================
function buildDojoVoxels(batch: VoxelBatch): void {
  // Stepped stoneBrick foundation skirt ([-6..6], chamfer x + z <= 7, gy = -1)
  fillChamferFloor(batch, -6, 6, -6, 6, 7, -1, () => 'stoneBrick');
  // Inner tatami oakPlanks & darkOakPlanks floor ([-5..5], chamfer x + z <= 6, gy = -1)
  fillChamferFloor(batch, -5, 5, -5, 5, 6, -1, (x, z) => {
    if (Math.abs(x) === 5 || Math.abs(z) === 5 || x + z === 6) {
      return 'darkOakPlanks';
    }
    return x === 0 || z === 0 ? 'darkOakPlanks' : 'oakPlanks';
  });

  // Diagonal stoneBrick walkway from Torii Gate (x + z = 10..11) to Dojo portal
  for (let z = 3; z <= 7; z++) {
    for (let x = 3; x <= 7; x++) {
      const s = x + z;
      if (s >= 7 && s <= 11 && Math.abs(x - z) <= 1) {
        batch.set('stoneBrick', x, -1, z);
      }
    }
  }

  // Tier 1 Shoji Sanctuary Walls ([-5..5], chamfer x + z <= 6, gy = 0..4)
  fillChamferWalls(batch, -5, 5, -5, 5, 6, 0, 4, (x, y, z) => {
    const isPillar =
      (x === -5 && z === -5) ||
      (x === 5 && z === -5) ||
      (x === -5 && z === 5) ||
      (x === 5 && z === 1) ||
      (x === 1 && z === 5);
    if (isPillar || y === 4) return 'oakLog';
    if (y === 0) return 'stoneBrick';
    return 'quartz';
  });

  // Shoji glass windows along back & side walls
  for (const pos of [-2, 1]) {
    for (let y = 1; y <= 2; y++) {
      batch.set('glass', -5, y, pos);
      batch.set('glass', pos, y, -5);
    }
  }
  for (const pos of [-3, -1]) {
    for (let y = 1; y <= 2; y++) {
      batch.set('glass', 5, y, pos);
      batch.set('glass', pos, y, 5);
    }
  }

  // Clear wide 45° Dojo front portal (x + z = 5..6, |x - z| <= 2, gy = 0..3)
  clearDiagonalPortal(batch, 5, 6, 2, 0, 3);
  batch.set('netherBrick', 4, 3, 2);
  batch.set('netherBrick', 2, 3, 4);

  // Interior: Glowing Sensei Shrine Alcove at back corner (-4, -4)
  batch.fill('darkOakPlanks', -4, 0, -4, -3, 0, -3);
  batch.set('goldBlock', -4, 1, -4);
  batch.set('netherBrick', -4, 2, -4);
  batch.set('glowstone', -4, 3, -4);
  batch.set('glowstone', -4, 1, -2);
  batch.set('glowstone', -2, 1, -4);

  // Interior: Corner lanterns & hanging punching bag
  batch.set('darkOakPlanks', -4, 0, 4);
  batch.set('glowstone', -4, 1, 4);
  batch.set('darkOakPlanks', 4, 0, -4);
  batch.set('glowstone', 4, 1, -4);

  for (let i = -3; i <= 3; i++) {
    batch.set('oakLog', i, 4, -2);
  }
  batch.set('ironBlock', 2, 3, -2);
  batch.set('obsidian', 2, 2, -2);
  batch.set('obsidian', 2, 1, -2);

  // Tier 1 Sweeping Flared Pagoda Roof ([-7..7], chamfer x + z <= 8, gy = 5..6)
  fillChamferFloor(batch, -7, 7, -7, 7, 8, 5, (x, z) => {
    const isOuterEave =
      Math.abs(x) === 7 || Math.abs(z) === 7 || x + z === 8 || x + z === 7;
    return isOuterEave ? 'netherBrick' : 'darkOakPlanks';
  });
  // Hollow out interior ceiling cavity under Tier 1 roof so interior stays tall
  for (let z = -3; z <= 3; z++) {
    for (let x = -3; x <= 3; x++) {
      if (x + z <= 4) {
        batch.clear(x, 5, z);
      }
    }
  }
  // Upturned pagoda corner tips (gy = 6) + warm glowing under-eave lanterns (gy = 4)
  for (const [tx, tz] of [
    [-7, -7],
    [7, -7],
    [-7, 7],
    [7, 1],
    [1, 7],
  ]) {
    batch.set('netherBrick', tx, 6, tz);
  }
  for (const [lx, lz] of [
    [-6, -6],
    [6, -6],
    [-6, 6],
    [6, 1],
    [1, 6],
  ]) {
    batch.set('glowstone', lx, 4, lz);
  }

  // Tier 2 Upper Sanctum ([-3..3], chamfer x + z <= 4, gy = 6..9)
  fillChamferWalls(batch, -3, 3, -3, 3, 4, 6, 9, (x, y, z) => {
    const isCorner =
      (x === -3 && z === -3) ||
      (x === 3 && z === -3) ||
      (x === -3 && z === 3) ||
      (x === 3 && z === 1) ||
      (x === 1 && z === 3);
    if (isCorner || y === 9) return 'oakLog';
    if (y === 7 || y === 8) {
      if (x === 0 || z === 0 || x + z === 4) return 'glass';
    }
    return 'quartz';
  });
  batch.set('glowstone', 0, 8, 0);
  batch.set('glowstone', 2, 8, 2);

  // Tier 2 Sweeping Flared Pagoda Roof + Golden Spire (gy = 10..15)
  fillChamferFloor(batch, -5, 5, -5, 5, 6, 10, (x, z) => {
    const isOuter = Math.abs(x) === 5 || Math.abs(z) === 5 || x + z === 6;
    return isOuter ? 'netherBrick' : 'darkOakPlanks';
  });
  for (const [tx, tz] of [
    [-5, -5],
    [5, -5],
    [-5, 5],
    [5, 1],
    [1, 5],
  ]) {
    batch.set('netherBrick', tx, 11, tz);
  }
  fillChamferFloor(batch, -3, 3, -3, 3, 4, 11, () => 'netherBrick');
  batch.fill('darkOakPlanks', -1, 12, -1, 1, 12, 1);
  batch.set('goldBlock', 0, 13, 0);
  batch.set('goldBlock', 0, 14, 0);
  batch.set('goldBlock', 0, 15, 0);

  // Cherry Blossom Bonsai Corner Accents at (-7, 5) and (5, -7)
  for (const [bx, bz] of [
    [-7, 5],
    [5, -7],
  ]) {
    batch.set('oakLog', bx, 0, bz);
    batch.set('oakLog', bx, 1, bz);
    batch.set('oakLog', bx, 2, bz);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        batch.set('cherryLeaves', bx + dx, 3, bz + dz);
      }
    }
    batch.set('cherryLeaves', bx, 4, bz);
  }

  // Iconic Crimson Torii Gate framing the 45° diagonal approach (x + z = 10)
  for (const [px, pz] of [
    [7, 3],
    [3, 7],
  ]) {
    batch.set('obsidian', px, 0, pz);
    for (let y = 1; y <= 4; y++) {
      batch.set('netherBrick', px, y, pz);
    }
  }
  // Nuki & Kasagi lintels across x + z = 10 (gy = 4..5)
  for (let i = 0; i <= 4; i++) {
    const x = 7 - i;
    const z = 3 + i;
    batch.set('netherBrick', x, 4, z);
    batch.set('netherBrick', x, 5, z);
  }
  batch.set('goldBlock', 5, 5, 5);
  // Flared Torii wingtips (2, 8) and (8, 2)
  batch.set('netherBrick', 8, 5, 2);
  batch.set('netherBrick', 8, 6, 2);
  batch.set('netherBrick', 2, 5, 8);
  batch.set('netherBrick', 2, 6, 8);
  // Torii pillar lanterns (outside walk center)
  batch.set('glowstone', 6, 3, 4);
  batch.set('glowstone', 4, 3, 6);
}

// =============================================================================
// EXPORTS
// =============================================================================
export const BUILDING_VOXEL_BUILDERS: Record<BuildingId, (batch: VoxelBatch) => void> = {
  townhall: buildTownHallVoxels,
  masjid: buildMasjidVoxels,
  restaurant: buildRestaurantVoxels,
  dojo: buildDojoVoxels,
  gym: buildGymVoxels,
};

export const BUILDING_SIGN_ANCHORS: Record<BuildingId, BuildingSignAnchor> = {
  townhall: {
    lx: 0,
    ly: 5.65,
    lz: 7.72,
    localYaw: 0,
  },
  masjid: {
    lx: 4.65,
    ly: 5.55,
    lz: 4.65,
    localYaw: Math.PI / 4,
  },
  gym: {
    lx: 5.18,
    ly: 5.45,
    lz: 5.18,
    localYaw: Math.PI / 4,
  },
  restaurant: {
    lx: 5.18,
    ly: 4.95,
    lz: 5.18,
    localYaw: Math.PI / 4,
  },
  dojo: {
    lx: 5.68,
    ly: 5.15,
    lz: 5.68,
    localYaw: Math.PI / 4,
  },
};
