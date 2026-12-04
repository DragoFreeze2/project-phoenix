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

  get(gx: number, gy: number, gz: number): BuildingBlockType | undefined {
    const x = Math.round(gx);
    const y = Math.round(gy);
    const z = Math.round(gz);
    return this.cells.get(`${x},${y},${z}`)?.type;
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
    for (let z = -2; z <= maxDiagSum; z++) {
      for (let x = -2; x <= maxDiagSum; x++) {
        const sum = x + z;
        if (sum >= minDiagSum && sum <= maxDiagSum && Math.abs(x - z) <= maxTransverseDiff) {
          batch.clear(x, y, z);
        }
      }
    }
  }
}

interface ConstructionScaffoldingTower {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  baseY?: number;
  topY: number;
  catwalkYs: readonly number[];
  poleXs?: readonly number[];
  poleZs?: readonly number[];
  ladderPos?: readonly [number, number];
  lampPoles?: ReadonlyArray<readonly [number, number]>;
  bridges?: ReadonlyArray<{
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    y: number;
  }>;
}

interface ConstructionBarricadeRun {
  cells: ReadonlyArray<readonly [number, number]>;
}

interface ConstructionSupplyStack {
  x0: number;
  z0: number;
  baseLayout: ReadonlyArray<readonly [number, number, BuildingBlockType]>;
  topLayout?: ReadonlyArray<readonly [number, number, BuildingBlockType]>;
}

interface ConstructionHoistCrane {
  mastX: number;
  mastZ: number;
  baseY?: number;
  topY: number;
  boomDx: number;
  boomDz: number;
  boomLength: number;
  cableDrop: number;
  crateMaterial?: BuildingBlockType;
  counterweightMaterial?: BuildingBlockType;
}

interface ConstructionSiteOptions {
  scaffoldingTowers: readonly ConstructionScaffoldingTower[];
  barricades: readonly ConstructionBarricadeRun[];
  supplyStacks: readonly ConstructionSupplyStack[];
  crane: ConstructionHoistCrane;
}

function applyMinecraftConstructionSite(batch: VoxelBatch, opts: ConstructionSiteOptions): void {
  // 1. Multi-level timber scaffolding towers (oakLog poles + oakPlanks catwalks + ladders + glowstone lamps)
  for (const tower of opts.scaffoldingTowers) {
    const minX = Math.min(tower.x0, tower.x1);
    const maxX = Math.max(tower.x0, tower.x1);
    const minZ = Math.min(tower.z0, tower.z1);
    const maxZ = Math.max(tower.z0, tower.z1);
    const baseY = tower.baseY ?? 0;

    const poleXs =
      tower.poleXs ??
      (maxX - minX >= 4
        ? [minX, Math.round((minX + maxX) / 2), maxX]
        : minX === maxX
          ? [minX]
          : [minX, maxX]);
    const poleZs =
      tower.poleZs ??
      (maxZ - minZ >= 4
        ? [minZ, Math.round((minZ + maxZ) / 2), maxZ]
        : minZ === maxZ
          ? [minZ]
          : [minZ, maxZ]);

    // Catwalk decks
    for (const cy of tower.catwalkYs) {
      batch.fill('oakPlanks', minX, cy, minZ, maxX, cy, maxZ);
    }

    // Vertical oakLog support poles
    for (const px of poleXs) {
      for (const pz of poleZs) {
        for (let y = baseY; y <= tower.topY; y++) {
          batch.set('oakLog', px, y, pz);
        }
      }
    }

    // Climbable ladder rungs along specified pole bay
    if (tower.ladderPos && tower.catwalkYs.length > 0) {
      const [lx, lz] = tower.ladderPos;
      const topCatwalk = Math.max(...tower.catwalkYs);
      for (let y = baseY; y <= topCatwalk; y++) {
        if (!tower.catwalkYs.includes(y)) {
          batch.set('oakPlanks', lx, y, lz);
        }
      }
    }

    // Optional catwalk bridges stepping onto roof work zones
    if (tower.bridges) {
      for (const br of tower.bridges) {
        batch.fill('oakPlanks', br.x0, br.y, br.z0, br.x1, br.y, br.z1);
      }
    }

    // Warm glowstone work-lamps atop corner poles
    if (tower.lampPoles) {
      for (const [lx, lz] of tower.lampPoles) {
        batch.set('glowstone', lx, tower.topY + 1, lz);
      }
    }
  }

  // 2. Yellow-and-black hazard caution barricades (goldBlock + obsidian at gy = 0)
  for (const run of opts.barricades) {
    for (let i = 0; i < run.cells.length; i++) {
      const [bx, bz] = run.cells[i];
      batch.set(i % 2 === 0 ? 'goldBlock' : 'obsidian', bx, 0, bz);
    }
  }

  // 3. Neat raw material supply stacks near scaffolding
  for (const stack of opts.supplyStacks) {
    for (const [dx, dz, mat] of stack.baseLayout) {
      batch.set(mat, stack.x0 + dx, 0, stack.z0 + dz);
    }
    if (stack.topLayout) {
      for (const [dx, dz, mat] of stack.topLayout) {
        batch.set(mat, stack.x0 + dx, 1, stack.z0 + dz);
      }
    }
  }

  // 4. L-shaped wooden/iron hoist crane rising above scaffolding corner with dangling supply crate
  const { crane } = opts;
  const craneBaseY = crane.baseY ?? 0;
  const cwMat: BuildingBlockType = crane.counterweightMaterial ?? 'ironBlock';
  const crateMat: BuildingBlockType = crane.crateMaterial ?? 'oakPlanks';

  for (let y = craneBaseY; y <= crane.topY; y++) {
    const isCollar = y === crane.topY - 1 || (y > craneBaseY && (y - craneBaseY) % 4 === 0);
    batch.set(isCollar ? 'ironBlock' : 'oakLog', crane.mastX, y, crane.mastZ);
  }
  batch.set('glowstone', crane.mastX, crane.topY + 1, crane.mastZ);

  // Rear counterweight block
  batch.set(cwMat, crane.mastX - crane.boomDx, crane.topY - 1, crane.mastZ - crane.boomDz);
  batch.set(cwMat, crane.mastX - crane.boomDx, crane.topY, crane.mastZ - crane.boomDz);

  // Diagonal knee-brace under jib boom
  batch.set('oakLog', crane.mastX + crane.boomDx, crane.topY - 1, crane.mastZ + crane.boomDz);

  // Horizontal jib boom
  for (let i = 1; i <= crane.boomLength; i++) {
    const bx = crane.mastX + crane.boomDx * i;
    const bz = crane.mastZ + crane.boomDz * i;
    batch.set(i === crane.boomLength || i % 3 === 0 ? 'ironBlock' : 'oakLog', bx, crane.topY, bz);
  }

  // Hoist cable & dangling 2-block supply crate
  const tipX = crane.mastX + crane.boomDx * crane.boomLength;
  const tipZ = crane.mastZ + crane.boomDz * crane.boomLength;
  for (let d = 1; d <= crane.cableDrop; d++) {
    batch.set('ironBlock', tipX, crane.topY - d, tipZ);
  }
  const crateY = crane.topY - crane.cableDrop - 1;
  batch.set(crateMat, tipX, crateY, tipZ);
  batch.set(crateMat, tipX - crane.boomDx, crateY, tipZ - crane.boomDz);
}

// =============================================================================
// 1. TOWN HALL HQ — Medieval Erbil Citadel Fortress Keep (4-way walk-through, flush floor beacon)
// =============================================================================
function buildTownHallVoxels(batch: VoxelBatch): void {
  const CARDINALS: ReadonlyArray<readonly [number, number, number, number]> = [
    [0, 1, 1, 0],   // +Z South
    [0, -1, 1, 0],  // -Z North
    [1, 0, 0, 1],   // +X East
    [-1, 0, 0, 1],  // -X West
  ];

  // Fortress plinth foundation & vaulted floor with 4-way compass inlay ([-10..10], gy = -2..-1)
  for (let z = -10; z <= 10; z++) {
    for (let x = -10; x <= 10; x++) {
      const inTurret = Math.abs(x) >= 7 && Math.abs(z) >= 7;
      if (Math.abs(x) === 10 || Math.abs(z) === 10) {
        if (!inTurret) continue;
      }
      batch.set(x === 0 && z === 0 ? 'goldBlock' : 'obsidian', x, -2, z);

      const inCorridor =
        (Math.abs(x) <= 2 && Math.abs(z) <= 9) || (Math.abs(z) <= 2 && Math.abs(x) <= 9);
      if (x === 0 && z === 0) {
        // Flush walkable glass floor casing for the central floor Beacon
        batch.set('glass', x, -1, z);
      } else if (inCorridor) {
        if (x === 0 || z === 0) {
          batch.set('goldBlock', x, -1, z);
        } else if (Math.abs(x) === 1 || Math.abs(z) === 1) {
          batch.set('quartz', x, -1, z);
        } else {
          batch.set('stoneBrick', x, -1, z);
        }
      } else if (inTurret || Math.abs(x) === 9 || Math.abs(z) === 9) {
        batch.set('stoneBrick', x, -1, z);
      } else {
        batch.set((x + z) % 2 === 0 ? 'stoneBrick' : 'darkOakPlanks', x, -1, z);
      }
    }
  }

  // Sweeping Stepped Stone-Brick Staircases & Gatehouse Landings on ALL 4 Cardinal Sides (dist = 10..12)
  for (const [dx, dz, tx, tz] of CARDINALS) {
    const setDir = (dist: number, trans: number, gy: number, mat: BuildingBlockType) => {
      batch.set(mat, dx * dist + tx * trans, gy, dz * dist + tz * trans);
    };

    for (let trans = -5; trans <= 5; trans++) {
      const topMat: BuildingBlockType =
        trans === 0 ? 'goldBlock' : Math.abs(trans) === 1 ? 'quartz' : 'stoneBrick';
      setDir(10, trans, -1, topMat);
      setDir(10, trans, -2, 'obsidian');
      setDir(11, trans, -2, Math.abs(trans) <= 3 ? 'stoneBrick' : 'obsidian');
    }
    for (let trans = -4; trans <= 4; trans++) {
      setDir(12, trans, -2, Math.abs(trans) <= 2 ? 'stoneBrick' : 'obsidian');
    }
    // Flanking stair bastions & blazing braziers
    for (const st of [-5, 5]) {
      setDir(11, st, -1, 'obsidian');
      setDir(11, st, 0, 'stoneBrick');
      setDir(11, st, 1, 'goldBlock');
      setDir(11, st, 2, 'glowstone');
    }
  }

  // Main Fortress Keep Perimeter Walls ([-9..9], gy = 0..9)
  for (let y = 0; y <= 9; y++) {
    for (let z = -9; z <= 9; z++) {
      for (let x = -9; x <= 9; x++) {
        if (Math.abs(x) !== 9 && Math.abs(z) !== 9) continue;
        let mat: BuildingBlockType = 'stoneBrick';
        if (y === 0 || y === 4 || y === 8) {
          mat = 'obsidian';
        } else if (y === 9) {
          mat = (x + z) % 2 === 0 ? 'stoneBrick' : 'obsidian';
        }
        batch.set(mat, x, y, z);
      }
    }
  }

  // Crenellated Castle Battlements along Keep Curtain Walls (gy = 10, clear of all 4 gatehouse arches)
  for (let i = -6; i <= 6; i += 2) {
    if (Math.abs(i) >= 4) {
      batch.set('stoneBrick', i, 10, -9);
      batch.set('stoneBrick', i, 10, 9);
      batch.set('stoneBrick', -9, 10, i);
      batch.set('stoneBrick', 9, 10, i);
    }
  }

  // Tall Stained-Glass Lancet Windows with Glowstone Sconces flanking all 4 facades (±5 on ±9 walls)
  for (const s of [-1, 1]) {
    for (const p of [-5, 5]) {
      for (let y = 2; y <= 6; y++) {
        batch.set('glass', s * 9, y, p);
        batch.set('glass', p, y, s * 9);
      }
      batch.set('glowstone', s * 9, 7, p);
      batch.set('glowstone', p, 7, s * 9);
    }
  }

  // Grand Recessed 5x5 Walk-In Gatehouse Arches on ALL 4 Cardinal Sides (dist = 9..10, trans = -4..4)
  for (const [dx, dz, tx, tz] of CARDINALS) {
    const setDir = (dist: number, trans: number, gy: number, mat: BuildingBlockType) => {
      batch.set(mat, dx * dist + tx * trans, gy, dz * dist + tz * trans);
    };
    const clearDir = (dist: number, trans: number, gy: number) => {
      batch.clear(dx * dist + tx * trans, gy, dz * dist + tz * trans);
    };

    // Flanking gatehouse buttress piers (trans = ±4, dist = 10)
    for (const bx of [-4, 4]) {
      for (let y = 0; y <= 9; y++) {
        setDir(10, bx, y, y === 0 || y === 4 || y === 8 ? 'obsidian' : 'stoneBrick');
      }
      setDir(10, bx, 10, 'goldBlock');
      setDir(10, bx, 3, 'glowstone');
    }
    // Inner doorway jambs (trans = ±3, dist = 10)
    for (const px of [-3, 3]) {
      for (let y = 0; y <= 5; y++) {
        setDir(10, px, y, y === 0 || y === 5 ? 'goldBlock' : 'obsidian');
      }
    }
    // Gatehouse Architrave & Gold/Obsidian Lintel Header (gy = 5..9 at dist = 10)
    for (let t = -3; t <= 3; t++) {
      setDir(10, t, 5, Math.abs(t) === 3 ? 'obsidian' : 'goldBlock');
      setDir(10, t, 6, Math.abs(t) <= 1 ? 'goldBlock' : 'obsidian');
      setDir(10, t, 7, Math.abs(t) === 3 ? 'netherBrick' : 'stoneBrick');
      setDir(10, t, 8, t === 0 ? 'goldBlock' : Math.abs(t) === 3 ? 'glowstone' : 'obsidian');
      setDir(10, t, 9, t % 2 === 0 ? 'stoneBrick' : 'obsidian');
    }
    // Stepped arch corbel crown inside dist = 9 above the 5x5 opening (gy = 5)
    setDir(9, -2, 5, 'goldBlock');
    setDir(9, 2, 5, 'goldBlock');
    setDir(9, -1, 5, 'obsidian');
    setDir(9, 0, 5, 'goldBlock');
    setDir(9, 1, 5, 'obsidian');

    // Clear spacious 5x5 walk-in portal (trans = -2..2, gy = 0..4, dist = 8..10)
    for (let dist = 8; dist <= 10; dist++) {
      for (let y = 0; y <= 4; y++) {
        for (let t = -2; t <= 2; t++) {
          clearDir(dist, t, y);
        }
      }
    }
  }

  // 4 Towering Corner Castle Watch-Turrets ([±7..±10], gy = 0..16)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const xMin = sx < 0 ? -10 : 7;
      const xMax = sx < 0 ? -7 : 10;
      const zMin = sz < 0 ? -10 : 7;
      const zMax = sz < 0 ? -7 : 10;

      for (let y = 0; y <= 13; y++) {
        for (let z = zMin; z <= zMax; z++) {
          for (let x = xMin; x <= xMax; x++) {
            const isEdge = x === xMin || x === xMax || z === zMin || z === zMax;
            if (!isEdge) continue;
            const isCorner = (x === xMin || x === xMax) && (z === zMin || z === zMax);
            const isOuterFace =
              (sx < 0 ? x === xMin : x === xMax) || (sz < 0 ? z === zMin : z === zMax);
            let mat: BuildingBlockType = 'stoneBrick';
            if (y === 0 || y === 5 || y === 10 || y === 13) {
              mat = 'obsidian';
            } else if (isCorner) {
              mat = 'obsidian';
            } else if (isOuterFace && y >= 6 && y <= 9 && (x === xMin + 1 || x === xMax - 1) && (z === zMin + 1 || z === zMax - 1)) {
              mat = 'netherBrick';
            }
            batch.set(mat, x, y, z);
          }
        }
      }

      // Turret royal netherBrick vertical banners on exterior mid-shafts
      const outerX = sx < 0 ? xMin : xMax;
      const outerZ = sz < 0 ? zMin : zMax;
      const midX1 = xMin + 1;
      const midX2 = xMin + 2;
      const midZ1 = zMin + 1;
      const midZ2 = zMin + 2;
      for (let y = 6; y <= 11; y++) {
        const bMat: BuildingBlockType = y === 11 ? 'goldBlock' : 'netherBrick';
        batch.set(bMat, outerX, y, midZ1);
        batch.set(bMat, outerX, y, midZ2);
        batch.set(bMat, midX1, y, outerZ);
        batch.set(bMat, midX2, y, outerZ);
      }
      // Turret arrow slits (glass)
      batch.set('glass', outerX, 3, midZ1);
      batch.set('glass', outerX, 3, midZ2);
      batch.set('glass', midX1, 3, outerZ);
      batch.set('glass', midX2, 3, outerZ);

      // Turret upper flared gallery & floor (gy = 14)
      for (let z = zMin; z <= zMax; z++) {
        for (let x = xMin; x <= xMax; x++) {
          const isEdge = x === xMin || x === xMax || z === zMin || z === zMax;
          batch.set(isEdge ? 'obsidian' : 'darkOakPlanks', x, 14, z);
        }
      }
      // StoneBrick crenellations & obsidian trim (gy = 15..16)
      for (let z = zMin; z <= zMax; z++) {
        for (let x = xMin; x <= xMax; x++) {
          const isEdge = x === xMin || x === xMax || z === zMin || z === zMax;
          const isCorner = (x === xMin || x === xMax) && (z === zMin || z === zMax);
          if (!isEdge) continue;
          batch.set('stoneBrick', x, 15, z);
          if (isCorner) {
            batch.set('obsidian', x, 15, z);
            batch.set('glowstone', x, 16, z);
          } else if ((x + z) % 2 === 0) {
            batch.set('stoneBrick', x, 16, z);
          }
        }
      }
      // Central turret brazier pedestal
      batch.set('goldBlock', midX1, 15, midZ1);
      batch.set('goldBlock', midX2, 15, midZ2);
      batch.set('glowstone', midX1, 16, midZ2);
      batch.set('glowstone', midX2, 16, midZ1);
    }
  }

  // Roof Curtain Deck (gy = 9) leaving grand [-4..4] x [-4..4] central atrium skylight open
  for (let z = -8; z <= 8; z++) {
    for (let x = -8; x <= 8; x++) {
      if (Math.abs(x) >= 5 || Math.abs(z) >= 5) {
        batch.set((x + z) % 2 === 0 ? 'stoneBrick' : 'darkOakPlanks', x, 9, z);
      }
    }
  }

  // High Overhead Iron & Glowstone Chandelier Ring surrounding Beacon Shaft (gy = 8..9, leaving gy = 0..7 100% open!)
  for (const [ax, az] of [
    [-4, 0],
    [4, 0],
    [0, -4],
    [0, 4],
  ]) {
    batch.set('ironBlock', ax, 9, az);
  }
  for (const [cx, cz] of [
    [-3, 0],
    [3, 0],
    [0, -3],
    [0, 3],
    [-2, -2],
    [2, -2],
    [-2, 2],
    [2, 2],
  ]) {
    batch.set('ironBlock', cx, 9, cz);
    batch.set('glowstone', cx, 8, cz);
  }

  // Stepped Obsidian + GoldBlock Open Skylight Roof Crown (gy = 10..15, NO white dome!)
  fillHollowBox(batch, 'obsidian', -5, 10, -5, 5, 11, 5);
  for (const s of [-1, 1]) {
    for (const k of [-2, 0, 2]) {
      batch.set('glass', s * 5, 11, k);
      batch.set('glass', k, 11, s * 5);
    }
    batch.set('goldBlock', s * 5, 11, s * 5);
  }

  fillHollowBox(batch, 'stoneBrick', -4, 12, -4, 4, 12, 4);
  fillHollowBox(batch, 'obsidian', -4, 13, -4, 4, 13, 4);
  for (const s of [-1, 1]) {
    batch.set('goldBlock', s * 4, 13, 0);
    batch.set('goldBlock', 0, 13, s * 4);
    batch.set('goldBlock', s * 4, 13, s * 4);
  }

  fillHollowBox(batch, 'goldBlock', -3, 14, -3, 3, 14, 3);
  for (const cx of [-3, 3]) {
    for (const cz of [-3, 3]) {
      batch.set('obsidian', cx, 14, cz);
      batch.set('glowstone', cx, 15, cz);
    }
  }

  fillHollowBox(batch, 'obsidian', -2, 15, -2, 2, 15, 2);
  for (const s of [-1, 1]) {
    batch.set('goldBlock', s * 2, 15, 0);
    batch.set('goldBlock', 0, 15, s * 2);
  }

  // Guarantee central Beacon shaft (gx=0, gz=0) is completely unobstructed gy = 0..25 above the flush gy = -1 glass block
  for (let y = 0; y <= 25; y++) {
    batch.clear(0, y, 0);
  }
}

// =============================================================================
// 2. MASJID — Radiant White & Sandstone Grand Mosque (45° iwan facing +X, +Z)
// =============================================================================
function buildMasjidVoxels(batch: VoxelBatch): void {
  // Radiant quartz & sandstone prayer hall floor with Qibla prayer-row lines (gy = -1)
  fillChamferFloor(batch, -9, 9, -9, 9, 11, -1, (x, z) => {
    if (x === -9 || z === -9 || x === 9 || z === 9 || x + z === 11) {
      return 'quartz';
    }
    const rowSum = x + z;
    if (rowSum === -5 || rowSum === -1 || rowSum === 3 || rowSum === 7) {
      return x === z ? 'goldBlock' : 'darkOakPlanks';
    }
    return (Math.abs(x) + Math.abs(z)) % 2 === 0 ? 'quartz' : 'sandstone';
  });

  // Stepped quartz entrance plaza along 45° diagonal approach (x + z = 12..15)
  for (let z = 3; z <= 10; z++) {
    for (let x = 3; x <= 10; x++) {
      const s = x + z;
      if (s >= 12 && s <= 15 && Math.abs(x - z) <= 6) {
        batch.set(s % 2 === 0 ? 'quartz' : 'sandstone', x, -1, z);
      }
    }
  }

  // Ornamental oakLeaves courtyard garden planters flanking the plaza
  for (const [px, pz] of [
    [10, 4],
    [4, 10],
    [10, -2],
    [-2, 10],
  ]) {
    batch.set('sandstone', px, -1, pz);
    batch.set('sandstone', px, 0, pz);
    batch.set('oakLeaves', px, 1, pz);
    batch.set('oakLeaves', px, 2, pz);
  }
  // Entrance plaza lantern bollards
  batch.set('quartz', 9, 0, 5);
  batch.set('glowstone', 9, 1, 5);
  batch.set('quartz', 5, 0, 9);
  batch.set('glowstone', 5, 1, 9);

  // Recessed Sanctuary Walls ([-9..9], chamfer x + z <= 11, gy = 0..8)
  fillChamferWalls(batch, -9, 9, -9, 9, 11, 0, 8, (x, y, z) => {
    const isCorner =
      (x === -9 && z === -9) ||
      (x === -9 && z === 9) ||
      (x === 9 && z === -9) ||
      (x === 9 && z === 2) ||
      (x === 2 && z === 9);
    if (y === 0 || y === 7) return 'quartz';
    if (y === 8) return (x + z) % 2 === 0 ? 'goldBlock' : 'quartz';
    if (isCorner) return 'quartz';
    return 'sandstone';
  });

  // Outer Colonnaded Side Arcade Pilasters (at ±10, gy = 0..8)
  for (const p of [-6, -3, 0, 3]) {
    for (let y = 0; y <= 8; y++) {
      const mat: BuildingBlockType = y === 8 ? 'goldBlock' : 'quartz';
      batch.set(mat, -10, y, p);
      batch.set(mat, p, y, -10);
      if (p <= 0) {
        batch.set(mat, 10, y, p);
        batch.set(mat, p, y, 10);
      }
    }
  }
  // Arcade arches connecting pilasters at gy = 6..8
  for (let i = -8; i <= 1; i++) {
    batch.set('quartz', 10, 7, i);
    batch.set('goldBlock', 10, 8, i);
    batch.set('quartz', i, 7, 10);
    batch.set('goldBlock', i, 8, 10);
  }
  for (let i = -8; i <= 5; i++) {
    batch.set('quartz', -10, 7, i);
    batch.set('goldBlock', -10, 8, i);
    batch.set('quartz', i, 7, -10);
    batch.set('goldBlock', i, 8, -10);
  }

  // Sweeping 45° Grand Quartz & GoldBlock Iwan Portal (x + z = 12, from (9,3) to (3,9))
  for (let y = 0; y <= 10; y++) {
    const mat: BuildingBlockType = y >= 9 ? 'goldBlock' : 'quartz';
    batch.set(mat, 9, y, 3);
    batch.set(mat, 3, y, 9);
  }
  // Grand arched iwan header across gy = 6..9 on x + z = 12
  for (let i = 4; i <= 8; i++) {
    const x = i;
    const z = 12 - i;
    batch.set(Math.abs(x - z) === 4 ? 'quartz' : 'goldBlock', x, 6, z);
    batch.set('quartz', x, 7, z);
    batch.set(Math.abs(x - z) <= 2 ? 'goldBlock' : 'quartz', x, 8, z);
    if (Math.abs(x - z) <= 2) {
      batch.set('quartz', x, 9, z);
    }
  }
  batch.set('goldBlock', 6, 10, 6);
  // Iwan sconces
  batch.set('glowstone', 9, 4, 3);
  batch.set('glowstone', 3, 4, 9);

  // Clear grand 45° walk-in portal (x + z = 9..13, |x - z| <= 4 -> ~7 blocks wide, gy = 0..5 -> 6 blocks tall!)
  clearDiagonalPortal(batch, 9, 13, 4, 0, 5);

  // Recessed Arched Stained-Glass Windows along side & back colonnades
  for (const pos of [-5, -2, 1, 4]) {
    for (let y = 1; y <= 5; y++) {
      batch.set('glass', -9, y, pos);
      batch.set('glass', pos, y, -9);
    }
    batch.set('quartz', -9, 6, pos);
    batch.set('quartz', pos, 6, -9);
    batch.set('glowstone', -9, 5, pos);
    batch.set('glowstone', pos, 5, -9);
  }
  for (const pos of [-7, -4, -1]) {
    for (let y = 1; y <= 5; y++) {
      batch.set('glass', 9, y, pos);
      batch.set('glass', pos, y, 9);
    }
    batch.set('quartz', 9, 6, pos);
    batch.set('quartz', pos, 6, 9);
  }

  // Interior: Carved Glowing Mihrab Niche at Qibla corner (-8, -8) & (-9, -9)
  for (let y = 0; y <= 6; y++) {
    batch.clear(-8, y, -8);
    batch.set('goldBlock', -9, y, -8);
    batch.set('goldBlock', -8, y, -9);
    batch.set('quartz', -9, y, -9);
  }
  batch.set('glowstone', -9, 4, -9);
  batch.set('goldBlock', -8, 6, -8);
  // Stepped oak & gold Minbar pulpit beside Mihrab
  batch.set('oakPlanks', -5, 0, -8);
  batch.fill('oakPlanks', -6, 0, -8, -6, 1, -8);
  batch.fill('darkOakPlanks', -7, 0, -8, -7, 2, -8);
  batch.set('goldBlock', -7, 3, -8);
  batch.set('glowstone', -7, 4, -8);

  // Interior: 8 Sandstone & Quartz Prayer Hall Columns supporting the dome drum
  for (const [cx, cz] of [
    [-5, 2],
    [2, -5],
    [-5, -2],
    [-2, -5],
    [-2, 5],
    [5, -2],
    [-4, -4],
    [4, 1],
    [1, 4],
  ]) {
    for (let y = 0; y <= 7; y++) {
      batch.set(y === 0 || y === 7 ? 'quartz' : 'sandstone', cx, y, cz);
    }
  }

  // Roof Terrace Deck (gy = 8) leaving central circular dome drum opening clear (r^2 > 26)
  for (let z = -9; z <= 9; z++) {
    for (let x = -9; x <= 9; x++) {
      if (x + z > 11) continue;
      if (x * x + z * z > 26) {
        batch.set((x + z) % 2 === 0 ? 'sandstone' : 'quartz', x, 8, z);
      }
    }
  }
  // Crenellated quartz & gold parapet (gy = 9)
  fillChamferWalls(batch, -9, 9, -9, 9, 11, 9, 9, (x, _y, z) =>
    (x + z) % 2 === 0 ? 'quartz' : 'goldBlock'
  );
  for (let z = -9; z <= 9; z++) {
    for (let x = -9; x <= 9; x++) {
      if (isChamferPerimeter(x, z, -9, 9, -9, 9, 11) && (x - z) % 2 !== 0 && x + z < 11) {
        batch.clear(x, 9, z);
      }
    }
  }

  // Massive Multi-Tier Sculpted Quartz & GoldBlock Central Dome (gy = 9..17) + Crescent Finial (gy = 18..20)
  for (let z = -6; z <= 6; z++) {
    for (let x = -6; x <= 6; x++) {
      const r2 = x * x + z * z;
      // Drum with clerestory stained glass (gy = 9..11)
      if (r2 >= 25 && r2 <= 34) {
        batch.set('quartz', x, 9, z);
        batch.set(Math.abs(x) <= 1 || Math.abs(z) <= 1 ? 'glass' : 'quartz', x, 10, z);
        batch.set('goldBlock', x, 11, z);
      }
      // Sculpted dome shell (gy = 12..17)
      if (r2 >= 20 && r2 <= 30) {
        batch.set('quartz', x, 12, z);
      }
      if (r2 >= 15 && r2 <= 25) {
        batch.set(Math.abs(x) === 0 || Math.abs(z) === 0 ? 'goldBlock' : 'quartz', x, 13, z);
      }
      if (r2 >= 10 && r2 <= 18) {
        batch.set('quartz', x, 14, z);
      }
      if (r2 >= 5 && r2 <= 12) {
        batch.set((x + z) % 2 === 0 ? 'quartz' : 'goldBlock', x, 15, z);
      }
      if (r2 >= 2 && r2 <= 6) {
        batch.set('goldBlock', x, 16, z);
      }
      if (r2 >= 1 && r2 <= 3) {
        batch.set('goldBlock', x, 17, z);
      }
    }
  }
  batch.set('goldBlock', 0, 17, 0);
  // Golden Crescent Finial (gy = 18..20)
  batch.set('goldBlock', 0, 18, 0);
  batch.set('glowstone', 0, 19, 0);
  batch.set('goldBlock', -1, 20, 0);
  batch.set('goldBlock', 0, 20, 0);
  batch.set('goldBlock', 1, 20, 0);
  batch.set('goldBlock', -1, 21, 0);
  batch.set('goldBlock', 1, 21, 0);

  // Grand Suspended Glowstone Chandelier under Central Dome (gy = 5..16)
  for (let y = 8; y <= 16; y++) {
    batch.set('ironBlock', 0, y, 0);
  }
  batch.set('goldBlock', 0, 7, 0);
  batch.set('glowstone', 0, 5, 0);
  for (const [dx, dz] of [
    [-2, 0],
    [2, 0],
    [0, -2],
    [0, 2],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    batch.set('goldBlock', dx, 7, dz);
    batch.set('glowstone', dx, 6, dz);
  }

  // TWIN Slender Corner Minarets symmetrical across 45° diagonal: (-9, +7) and (+7, -9), rising to gy = 23
  for (const [mx, mz] of [
    [-9, 7],
    [7, -9],
  ]) {
    // Minaret square plinth base (gy = 0..8)
    for (let y = 0; y <= 8; y++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const isCorner = Math.abs(dx) === 1 && Math.abs(dz) === 1;
          batch.set(isCorner || y === 8 ? 'quartz' : 'sandstone', mx + dx, y, mz + dz);
        }
      }
    }
    // Slender quartz shaft (gy = 9..19)
    for (let y = 9; y <= 19; y++) {
      const sMat: BuildingBlockType = y % 3 === 0 ? 'sandstone' : 'quartz';
      batch.set(sMat, mx, y, mz);
      batch.set('quartz', mx - 1, y, mz);
      batch.set('quartz', mx + 1, y, mz);
      batch.set('quartz', mx, y, mz - 1);
      batch.set('quartz', mx, y, mz + 1);
    }
    // Lower & Upper GoldBlock Balconies (gy = 14 and gy = 19)
    for (const by of [14, 19]) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          batch.set(dx === 0 && dz === 0 ? 'quartz' : 'goldBlock', mx + dx, by, mz + dz);
        }
      }
      batch.set('glowstone', mx - 1, by + 1, mz - 1);
      batch.set('glowstone', mx + 1, by + 1, mz - 1);
      batch.set('glowstone', mx - 1, by + 1, mz + 1);
      batch.set('glowstone', mx + 1, by + 1, mz + 1);
    }
    // Lantern Spire (gy = 20..23)
    batch.set('quartz', mx, 20, mz);
    batch.set('glowstone', mx, 21, mz);
    batch.set('goldBlock', mx, 22, mz);
    batch.set('goldBlock', mx, 23, mz);
  }
}

// =============================================================================
// 3. PHOENIX GYM — Monumental Modern Athletic Arena (45° chamfered front +X,+Z)
// =============================================================================
function buildGymVoxels(batch: VoxelBatch): void {
  // Arena rubber floor, stoneBrick central promenade, & boxing/MMA ring platform (gy = -1)
  fillChamferFloor(batch, -9, 9, -9, 9, 11, -1, (x, z) => {
    if (x >= -7 && x <= -2 && z >= -7 && z <= -2) {
      const onRingEdge = x === -7 || x === -2 || z === -7 || z === -2;
      return onRingEdge ? 'darkOakPlanks' : 'oakPlanks';
    }
    if (Math.abs(x - z) <= 3 && x + z >= 0) {
      return 'stoneBrick';
    }
    return 'obsidian';
  });

  // Front 45° Arena Entrance Plaza Apron (x + z = 12..15)
  for (let z = 3; z <= 10; z++) {
    for (let x = 3; x <= 10; x++) {
      const s = x + z;
      if (s >= 12 && s <= 15 && Math.abs(x - z) <= 6) {
        batch.set(s === 12 || s === 15 ? 'ironBlock' : 'stoneBrick', x, -1, z);
      }
    }
  }

  // Double-Height Recessed Glass Curtain Walls ([-9..9], chamfer x + z <= 11, gy = 0..8)
  fillChamferWalls(batch, -9, 9, -9, 9, 11, 0, 8, (x, y, z) => {
    if (y === 0) return 'obsidian';
    if (y === 4 || y === 8) return 'ironBlock';
    if ((x === -9 || z === -9) && (Math.abs(x) === 5 || Math.abs(z) === 5)) return 'obsidian';
    return 'glass';
  });

  // Monumental Obsidian & IronBlock Architectural Exoskeleton Ribs (at ±10 & chamfer corners, gy = 0..9)
  for (let y = 0; y <= 9; y++) {
    const colMat: BuildingBlockType = y % 2 === 0 ? 'obsidian' : 'ironBlock';
    for (const [px, pz] of [
      [-10, -10],
      [-10, -5],
      [-10, 0],
      [-10, 5],
      [-10, 10],
      [-5, -10],
      [0, -10],
      [5, -10],
      [10, -10],
      [10, -5],
      [10, 0],
      [0, 10],
      [-5, 10],
    ]) {
      batch.set(colMat, px, y, pz);
    }
    // Twin 45° Mega-Columns flanking the entrance at (9, 3) and (3, 9) (x + z = 12)
    batch.set(y === 9 ? 'ironBlock' : 'obsidian', 9, y, 3);
    batch.set(y === 9 ? 'ironBlock' : 'obsidian', 3, y, 9);
    // Outrigger struts at (10, 3) and (3, 10)
    batch.set(colMat, 10, y, 3);
    batch.set(colMat, 3, y, 10);
  }

  // Clear wide double-height 45° walk-in portal (x + z = 9..14, |x - z| <= 4 -> ~7 wide, gy = 0..5 -> 6 tall!)
  clearDiagonalPortal(batch, 9, 14, 4, 0, 5);

  // Dramatic Cantilevered 45° Entrance Canopy (gy = 6..7, x + z = 12..14)
  for (let z = 3; z <= 10; z++) {
    for (let x = 3; x <= 10; x++) {
      const s = x + z;
      if (s >= 12 && s <= 14 && Math.abs(x - z) <= 5) {
        const isEdge = s === 14 || Math.abs(x - z) === 5;
        batch.set(isEdge ? 'obsidian' : 'ironBlock', x, 6, z);
        if (s <= 14 && Math.abs(x - z) <= 4) {
          batch.set(s === 14 ? 'obsidian' : 'ironBlock', x, 7, z);
        }
      }
    }
  }
  // Glowing soffit downlights tucked under canopy at gy = 6 (flush ceiling) & outer corner posts
  for (const [gx, gz] of [
    [8, 5],
    [7, 6],
    [6, 7],
    [5, 8],
  ]) {
    batch.set('glowstone', gx, 6, gz);
  }
  batch.set('glowstone', 9, 4, 3);
  batch.set('glowstone', 3, 4, 9);

  // Rooftop Outdoor Turf & Track Deck (gy = 9, [-10..10], chamfer x + z <= 13)
  fillChamferFloor(batch, -10, 10, -10, 10, 13, 9, (x, z) => {
    const isOuterRim =
      Math.abs(x) === 10 || Math.abs(z) === 10 || x + z === 13 || x + z === 12;
    if (isOuterRim) return 'ironBlock';
    const isTrackLane =
      Math.abs(x) === 8 || Math.abs(z) === 8 || Math.abs(x) === 7 || Math.abs(z) === 7 || x + z === 10 || x + z === 9;
    if (isTrackLane) return 'obsidian';
    return 'grass';
  });
  // Track lane markings & rooftop safety glass/glowstone parapet (gy = 10)
  fillChamferWalls(batch, -10, 10, -10, 10, 13, 10, 10, (x, _y, z) => {
    if (
      (Math.abs(x) === 10 && Math.abs(z) === 10) ||
      (x === 10 && z === 3) ||
      (x === 3 && z === 10)
    ) {
      return 'ironBlock';
    }
    return (x + z) % 3 === 0 ? 'glowstone' : 'glass';
  });

  // Giant Iconic Rooftop Voxel Barbell aligned broadside to 45° front (gy = 10..16)
  for (const [cx, cz] of [
    [-2, 2],
    [2, -2],
  ]) {
    batch.set('obsidian', cx, 10, cz);
    batch.set('obsidian', cx, 11, cz);
    batch.set('ironBlock', cx, 12, cz);
  }
  // Long steel barbell shaft with gold collar rings
  for (let t = -7; t <= 7; t++) {
    const isCollar = Math.abs(t) === 3 || Math.abs(t) === 7;
    batch.set(isCollar ? 'goldBlock' : 'ironBlock', t, 13, -t);
  }
  // Double-stacked heavy obsidian & iron weight plates at t = ±4, ±5 (gy = 10..16)
  for (const c of [-5, -4, 4, 5]) {
    const isInner = Math.abs(c) === 4;
    const halfY = isInner ? 3 : 2;
    for (let dy = -halfY; dy <= halfY; dy++) {
      for (let d = -2; d <= 2; d++) {
        if (Math.abs(dy) === halfY && Math.abs(d) === 2) continue;
        const px = c + d;
        const pz = -c + d;
        const mat =
          dy === 0 && d === 0
            ? 'goldBlock'
            : Math.abs(dy) <= 1 && Math.abs(d) <= 1
              ? 'ironBlock'
              : 'obsidian';
        batch.set(mat, px, 13 + dy, pz);
      }
    }
  }

  // Interior: Overhead Glowstone Arena Light Rig (gy = 8)
  for (let i = -6; i <= 4; i++) {
    batch.set('glowstone', i, 8, -4);
    batch.set('glowstone', -4, 8, i);
  }

  // Interior: Boxing / MMA Ring Corner Posts & Ropes ([-7..-2] x [-7..-2])
  for (const rx of [-7, -2]) {
    for (const rz of [-7, -2]) {
      batch.set('goldBlock', rx, 0, rz);
      batch.set('obsidian', rx, 1, rz);
      batch.set('glowstone', rx, 2, rz);
    }
  }

  // Interior: 3 Heavy Squat / Bench Racks along -X and -Z walls
  // Rack 1 (-X wall, gz = 0..2)
  for (const z of [0, 2]) {
    batch.set('ironBlock', -8, 0, z);
    batch.set('ironBlock', -8, 1, z);
    batch.set('ironBlock', -8, 2, z);
    batch.set('obsidian', -8, 3, z);
  }
  batch.set('ironBlock', -8, 3, 1);
  batch.set('darkOakPlanks', -6, 0, 1);
  batch.set('darkOakPlanks', -5, 0, 1);

  // Rack 2 (-X wall, gz = 4..6)
  for (const z of [4, 6]) {
    batch.set('ironBlock', -8, 0, z);
    batch.set('ironBlock', -8, 1, z);
    batch.set('ironBlock', -8, 2, z);
    batch.set('obsidian', -8, 3, z);
  }
  batch.set('ironBlock', -8, 3, 5);
  batch.set('darkOakPlanks', -6, 0, 5);
  batch.set('darkOakPlanks', -5, 0, 5);

  // Rack 3 (-Z wall, gx = 0..2)
  for (const x of [0, 2]) {
    batch.set('ironBlock', x, 0, -8);
    batch.set('ironBlock', x, 1, -8);
    batch.set('ironBlock', x, 2, -8);
    batch.set('obsidian', x, 3, -8);
  }
  batch.set('ironBlock', 1, 3, -8);
  batch.set('darkOakPlanks', 1, 0, -6);
  batch.set('darkOakPlanks', 1, 0, -5);

  // Dumbbell Wall (gx = 4..8, gz = -8)
  for (let x = 4; x <= 7; x++) {
    batch.set('ironBlock', x, 0, -8);
    batch.set('obsidian', x, 1, -8);
  }

  // Locker & Juice Bar Counter near East/North alcove (gx = 7..8, gz = -6..-3)
  for (let z = -6; z <= -3; z++) {
    batch.set('oakPlanks', 7, 0, z);
    batch.set(z % 2 === 0 ? 'quartz' : 'glass', 8, 1, z);
  }
  batch.set('glowstone', 8, 3, -4);
}

// =============================================================================
// 4. ESF BBQ — Grand Timber & Brick Smokehouse Lodge (45° porch facing +X, +Z)
// =============================================================================
export const ESF_CHIMNEY_LOCAL: readonly [number, number, number] = [-6, 16, -6];

function buildRestaurantVoxels(batch: VoxelBatch): void {
  // Floor: Warm oakPlanks smokehouse floor + cobblestone wrapping porch deck (gy = -1)
  fillChamferFloor(batch, -8, 8, -8, 8, 9, -1, (x, z) =>
    x === -8 || z === -8 || x + z === 9 ? 'cobblestone' : 'oakPlanks'
  );
  // Wide Wrapping Covered Porch Deck around (+X, +Z) and flanks (x + z = 10..13, [-9..9])
  for (let z = -6; z <= 9; z++) {
    for (let x = -6; x <= 9; x++) {
      const s = x + z;
      if (s >= 10 && s <= 13 && (x >= -1 || z >= -1)) {
        batch.set(s === 13 ? 'stoneBrick' : 'cobblestone', x, -1, z);
      }
    }
  }
  // Side porch aprons for outdoor picnic tables
  batch.fill('cobblestone', -6, -1, 9, -1, -1, 9);
  batch.fill('cobblestone', 9, -1, -6, 9, -1, -1);

  // Timber & NetherBrick Smokehouse Cabin Walls ([-8..8], chamfer x + z <= 9, gy = 0..5)
  fillChamferWalls(batch, -8, 8, -8, 8, 9, 0, 5, (x, y, z) => {
    const isTimberCorner =
      (x === -8 && z === -8) ||
      (x === 8 && z === -8) ||
      (x === -8 && z === 8) ||
      (x === 8 && z === 1) ||
      (x === 1 && z === 8);
    if (isTimberCorner) return 'oakLog';
    if (y === 0) return 'cobblestone';
    if (y === 5) return 'oakLog';
    return y === 2 || y === 3 ? 'netherBrick' : 'darkOakPlanks';
  });

  // Warm Tavern Glass Windows
  for (const pos of [-5, -1, 3]) {
    for (let y = 1; y <= 3; y++) {
      batch.set('glass', -8, y, pos);
      batch.set('glass', pos, y, -8);
    }
    batch.set('glowstone', -8, 4, pos);
    batch.set('glowstone', pos, 4, -8);
  }
  for (const pos of [-5, -2]) {
    for (let y = 1; y <= 3; y++) {
      batch.set('glass', 8, y, pos);
      batch.set('glass', pos, y, 8);
    }
  }
  // Porch flanking cabin windows on x + z = 9
  for (const [wx, wz] of [
    [7, 2],
    [2, 7],
  ]) {
    batch.set('glass', wx, 1, wz);
    batch.set('glass', wx, 2, wz);
    batch.set('glass', wx, 3, wz);
  }

  // Clear wide 45° walk-in smokehouse entrance (x + z = 7..13, |x - z| <= 4 -> ~7 wide, gy = 0..4 -> 5 tall!)
  clearDiagonalPortal(batch, 7, 13, 4, 0, 4);

  // Wrapping OakLog Porch Columns & Covered Porch Canopy (gy = 0..5, x + z = 10..12)
  for (let y = 0; y <= 4; y++) {
    batch.set('oakLog', 9, y, 3);
    batch.set('oakLog', 3, y, 9);
    batch.set('oakLog', 9, y, -3);
    batch.set('oakLog', -3, y, 9);
  }
  for (let z = -3; z <= 9; z++) {
    for (let x = -3; x <= 9; x++) {
      const s = x + z;
      if (s >= 10 && s <= 12 && (x >= 0 || z >= 0)) {
        batch.set(s === 12 ? 'netherBrick' : 'darkOakPlanks', x, 5, z);
      }
      // Raised timber porch pediment fascia above the 45° entrance
      if (s === 12 && Math.abs(x - z) <= 4) {
        batch.set(Math.abs(x - z) <= 2 ? 'oakLog' : 'netherBrick', x, 6, z);
      }
    }
  }
  // Warm hanging glowstone string-lanterns under porch eaves (outside walk path)
  batch.set('glowstone', 9, 4, 3);
  batch.set('glowstone', 3, 4, 9);
  batch.set('glowstone', 8, 4, 4);
  batch.set('glowstone', 4, 4, 8);
  batch.set('glowstone', 9, 4, -3);
  batch.set('glowstone', -3, 4, 9);

  // Outdoor Picnic Tables on Porch Wings
  for (const [tx, tz] of [
    [9, -5],
    [-5, 9],
  ]) {
    batch.set('oakLog', tx, 0, tz);
    batch.set('oakPlanks', tx, 0, tz + (tx > 0 ? 1 : 0));
    batch.set('oakPlanks', tx + (tz > 0 ? 1 : 0), 0, tz);
  }

  // Steep Stepped Dark-Oak & NetherBrick Gable Smokehouse Roof (gy = 6..11)
  fillChamferFloor(batch, -9, 9, -9, 9, 10, 6, (x, z) =>
    Math.abs(x) === 9 || Math.abs(z) === 9 || x + z === 10 ? 'darkOakPlanks' : 'netherBrick'
  );
  // Hollow out interior ceiling cavity at gy = 6 so hall stays spacious
  for (let z = -6; z <= 6; z++) {
    for (let x = -6; x <= 6; x++) {
      if (x + z <= 7) {
        batch.clear(x, 6, z);
      }
    }
  }
  fillChamferFloor(batch, -7, 7, -7, 7, 8, 7, (x, z) =>
    Math.abs(x) === 7 || Math.abs(z) === 7 || x + z === 8 ? 'netherBrick' : 'darkOakPlanks'
  );
  fillChamferFloor(batch, -5, 5, -5, 5, 6, 8, (x, z) =>
    Math.abs(x) === 5 || Math.abs(z) === 5 || x + z === 6 ? 'darkOakPlanks' : 'oakPlanks'
  );
  fillChamferFloor(batch, -3, 3, -3, 3, 4, 9, (x, z) =>
    Math.abs(x) === 3 || Math.abs(z) === 3 || x + z === 4 ? 'netherBrick' : 'darkOakPlanks'
  );
  batch.fill('darkOakPlanks', -2, 10, -2, 2, 10, 2);
  batch.fill('netherBrick', -1, 11, -1, 1, 11, 1);

  // Towering Tapered Cobblestone/StoneBrick BBQ Smoker Chimney at (-6, gy, -6) -> ESF_CHIMNEY_LOCAL = [-6, 16, -6]
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = -6 + dx;
      const cz = -6 + dz;
      for (let y = 0; y <= 5; y++) {
        // Double-wide open blazing hearth facing the dining room (+X, +Z)
        if ((dx === 1 || dz === 1) && !(dx === -1 && dz === -1) && y <= 1) continue;
        if ((dx === 0 && dz === 0 && y <= 1) || (dx === 0 && dz === 1 && y === 0) || (dx === 1 && dz === 0 && y === 0)) {
          batch.set('glowstone', cx, y, cz);
        } else {
          batch.set(y >= 4 ? 'stoneBrick' : 'cobblestone', cx, y, cz);
        }
      }
    }
  }
  batch.set('netherBrick', -5, 2, -5);
  // Mid tapered chimney stack rising through roof (gy = 6..12)
  for (let y = 6; y <= 12; y++) {
    batch.set(y % 2 === 0 ? 'cobblestone' : 'stoneBrick', -6, y, -6);
    if (y <= 10) {
      batch.set('stoneBrick', -7, y, -6);
      batch.set('stoneBrick', -6, y, -7);
    }
  }
  // Slender upper chimney flue crowned at ESF_CHIMNEY_LOCAL = [-6, 16, -6] (open sky above!)
  batch.set('cobblestone', -6, 13, -6);
  batch.set('stoneBrick', -6, 14, -6);
  batch.set('cobblestone', -6, 15, -6);
  batch.set('stoneBrick', ESF_CHIMNEY_LOCAL[0], ESF_CHIMNEY_LOCAL[1], ESF_CHIMNEY_LOCAL[2]);

  // Interior: Long Open Kitchen Counter along -X wall (gx = -7, gz = -2..4)
  for (let z = -2; z <= 4; z++) {
    batch.set(z === 4 ? 'oakPlanks' : 'darkOakPlanks', -7, 0, z);
  }
  batch.set('glowstone', -7, 4, 1);

  // Interior: Heavy Timber Dining Booths & Overhead Glowstone Chandeliers
  for (const [bx, bz] of [
    [4, -6],
    [-1, -6],
    [-3, 5],
    [5, -2],
  ]) {
    batch.set('oakLog', bx, 0, bz);
    batch.set('oakPlanks', bx + 1, 0, bz);
    batch.set('darkOakPlanks', bx, 0, bz - 1);
  }
  batch.set('glowstone', 0, 6, -1);
  batch.set('glowstone', 2, 6, -4);
  batch.set('glowstone', -3, 6, 2);

  // Unfinished Smokehouse Roof Framing: Carve East-North & South-West roof bays while keeping chimney (-6, 16, -6) intact
  for (let y = 7; y <= 11; y++) {
    for (let z = -7; z <= 0; z++) {
      for (let x = 1; x <= 7; x++) {
        batch.clear(x, y, z);
      }
    }
  }
  for (let y = 7; y <= 9; y++) {
    for (let z = 1; z <= 6; z++) {
      for (let x = -7; x <= -2; x++) {
        if (x + z <= 7) {
          batch.clear(x, y, z);
        }
      }
    }
  }
  // Partial peak cutout on +X side
  for (let y = 10; y <= 11; y++) {
    for (let z = -2; z <= 1; z++) {
      for (let x = 0; x <= 2; x++) {
        batch.clear(x, y, z);
      }
    }
  }

  // Exposed oakLog rafters & darkOakPlanks purlins across the carved roof bays
  batch.fill('oakLog', 0, 10, -4, 0, 10, 1);
  batch.fill('oakLog', -1, 11, -2, -1, 11, 1);
  for (const rz of [-6, -4, -1]) {
    batch.fill('oakLog', 1, 7, rz, 6, 7, rz);
    batch.fill('oakLog', 1, 8, rz, 4, 8, rz);
    batch.fill('oakLog', 1, 9, rz, 2, 9, rz);
  }
  batch.fill('darkOakPlanks', 3, 8, -6, 3, 8, -1);
  for (const rz of [2, 5]) {
    batch.fill('oakLog', -6, 7, rz, -2, 7, rz);
  }
  batch.fill('oakLog', -4, 8, 1, -2, 8, 1);
  batch.fill('oakLog', -4, 8, 2, -2, 8, 2);
  batch.fill('darkOakPlanks', -4, 7, 1, -4, 7, 5);

  // Construction scaffolding, caution barricades, material stacks & hoist crane (clear of entrance, sign & chimney)
  applyMinecraftConstructionSite(batch, {
    scaffoldingTowers: [
      {
        x0: -11,
        z0: -3,
        x1: -10,
        z1: 3,
        topY: 8,
        catwalkYs: [3, 7],
        ladderPos: [-10, 0],
        lampPoles: [
          [-11, -3],
          [-11, 3],
        ],
        bridges: [{ x0: -9, z0: 2, x1: -7, z1: 3, y: 7 }],
      },
      {
        x0: 1,
        z0: -11,
        x1: 6,
        z1: -10,
        topY: 9,
        catwalkYs: [4, 8],
        poleXs: [1, 3, 6],
        ladderPos: [3, -10],
        lampPoles: [[1, -11]],
        bridges: [{ x0: 3, z0: -9, x1: 4, z1: -7, y: 8 }],
      },
    ],
    barricades: [
      {
        cells: [
          [10, -7],
          [10, -8],
          [10, -9],
          [9, -9],
          [8, -9],
        ],
      },
      {
        cells: [
          [-7, 10],
          [-8, 10],
          [-9, 10],
          [-9, 9],
          [-9, 8],
        ],
      },
      {
        cells: [
          [-10, -8],
          [-10, -9],
          [-9, -10],
          [-8, -10],
        ],
      },
    ],
    supplyStacks: [
      {
        x0: -11,
        z0: 5,
        baseLayout: [
          [0, 0, 'oakPlanks'],
          [1, 0, 'oakPlanks'],
          [0, 1, 'cobblestone'],
          [1, 1, 'netherBrick'],
        ],
        topLayout: [
          [0, 0, 'oakPlanks'],
          [1, 1, 'ironBlock'],
        ],
      },
      {
        x0: -2,
        z0: -11,
        baseLayout: [
          [0, 0, 'cobblestone'],
          [1, 0, 'netherBrick'],
          [0, 1, 'netherBrick'],
          [1, 1, 'oakPlanks'],
        ],
        topLayout: [
          [0, 0, 'cobblestone'],
          [1, 1, 'oakPlanks'],
        ],
      },
    ],
    crane: {
      mastX: 6,
      mastZ: -10,
      topY: 14,
      boomDx: 0,
      boomDz: 1,
      boomLength: 5,
      cableDrop: 2,
      crateMaterial: 'oakPlanks',
      counterweightMaterial: 'ironBlock',
    },
  });
}

// =============================================================================
// 5. PHOENIX DOJO — Iconic 3-Tier Japanese Pagoda + 45° Torii Gate (+X, +Z)
// =============================================================================
function buildDojoVoxels(batch: VoxelBatch): void {
  // Stepped stoneBrick citadel base ([-8..8], chamfer x + z <= 10, gy = -1)
  fillChamferFloor(batch, -8, 8, -8, 8, 10, -1, () => 'stoneBrick');
  // Inner tatami oakPlanks & darkOakPlanks training floor ([-6..6], chamfer x + z <= 8, gy = -1)
  fillChamferFloor(batch, -6, 6, -6, 6, 8, -1, (x, z) => {
    if (Math.abs(x) === 6 || Math.abs(z) === 6 || x + z === 8) {
      return 'darkOakPlanks';
    }
    return x === 0 || z === 0 ? 'darkOakPlanks' : 'oakPlanks';
  });

  // Diagonal stoneBrick walkway from Torii Gate (x + z = 13..15) into Dojo portal
  for (let z = 3; z <= 10; z++) {
    for (let x = 3; x <= 10; x++) {
      const s = x + z;
      if (s >= 9 && s <= 15 && Math.abs(x - z) <= 3) {
        batch.set(Math.abs(x - z) <= 1 ? 'stoneBrick' : 'cobblestone', x, -1, z);
      }
    }
  }

  // Tier 1 Shoji Sanctuary Walls ([-6..6], chamfer x + z <= 8, gy = 0..5)
  fillChamferWalls(batch, -6, 6, -6, 6, 8, 0, 5, (x, y, z) => {
    const isPillar =
      (x === -6 && z === -6) ||
      (x === 6 && z === -6) ||
      (x === -6 && z === 6) ||
      (x === 6 && z === 2) ||
      (x === 2 && z === 6);
    if (isPillar || y === 5) return 'oakLog';
    if (y === 0) return 'stoneBrick';
    return 'quartz';
  });

  // Shoji glass lattice windows
  for (const pos of [-3, 0, 3]) {
    for (let y = 1; y <= 3; y++) {
      batch.set('glass', -6, y, pos);
      batch.set('glass', pos, y, -6);
    }
  }
  for (const pos of [-4, -1]) {
    for (let y = 1; y <= 3; y++) {
      batch.set('glass', 6, y, pos);
      batch.set('glass', pos, y, 6);
    }
  }

  // Clear wide 45° walk-in Dojo portal (x + z = 7..9, |x - z| <= 3 -> 5+ wide, gy = 0..4 -> 5 tall!)
  clearDiagonalPortal(batch, 7, 9, 3, 0, 4);
  batch.set('netherBrick', 5, 5, 3);
  batch.set('netherBrick', 3, 5, 5);
  batch.set('goldBlock', 4, 5, 4);

  // Interior: Glowing Sensei Shrine Alcove at back corner (-5, -5)
  batch.fill('darkOakPlanks', -5, 0, -5, -4, 0, -4);
  batch.set('goldBlock', -5, 1, -5);
  batch.set('netherBrick', -5, 2, -5);
  batch.set('glowstone', -5, 3, -5);
  batch.set('glowstone', -5, 1, -3);
  batch.set('glowstone', -3, 1, -5);

  // Interior: Corner lanterns, weapon rack & hanging punching bags
  batch.set('darkOakPlanks', -5, 0, 5);
  batch.set('glowstone', -5, 1, 5);
  batch.set('darkOakPlanks', 5, 0, -5);
  batch.set('glowstone', 5, 1, -5);

  for (let i = -4; i <= 4; i++) {
    batch.set('oakLog', i, 5, -2);
  }
  batch.set('ironBlock', 3, 4, -2);
  batch.set('obsidian', 3, 3, -2);
  batch.set('obsidian', 3, 2, -2);
  batch.set('ironBlock', -2, 4, -2);
  batch.set('obsidian', -2, 3, -2);
  batch.set('obsidian', -2, 2, -2);

  // Tier 1 Dramatic Overhanging Flared Pagoda Roof ([-8..8], chamfer x + z <= 9, gy = 6..7)
  fillChamferFloor(batch, -8, 8, -8, 8, 9, 6, (x, z) => {
    const isOuterEave =
      Math.abs(x) === 8 || Math.abs(z) === 8 || x + z === 9 || x + z === 8;
    return isOuterEave ? 'netherBrick' : 'darkOakPlanks';
  });
  for (let z = -4; z <= 4; z++) {
    for (let x = -4; x <= 4; x++) {
      if (x + z <= 5) {
        batch.clear(x, 6, z);
      }
    }
  }
  for (const [tx, tz] of [
    [-8, -8],
    [8, -8],
    [-8, 8],
    [8, 1],
    [1, 8],
  ]) {
    batch.set('netherBrick', tx, 7, tz);
  }
  for (const [lx, lz] of [
    [-7, -7],
    [7, -7],
    [-7, 7],
    [7, 1],
    [1, 7],
  ]) {
    batch.set('glowstone', lx, 5, lz);
  }

  // Tier 2 Middle Pagoda Sanctum ([-5..5], chamfer x + z <= 7, gy = 7..10)
  fillChamferWalls(batch, -5, 5, -5, 5, 7, 7, 10, (x, y, z) => {
    const isCorner =
      (x === -5 && z === -5) ||
      (x === 5 && z === -5) ||
      (x === -5 && z === 5) ||
      (x === 5 && z === 2) ||
      (x === 2 && z === 5);
    if (isCorner || y === 10) return 'oakLog';
    if ((y === 8 || y === 9) && (Math.abs(x) <= 1 || Math.abs(z) <= 1 || Math.abs(x - z) <= 1)) {
      return 'glass';
    }
    return 'quartz';
  });
  batch.set('glowstone', 0, 9, 0);

  // Tier 2 Dramatic Overhanging Flared Pagoda Roof ([-7..7], chamfer x + z <= 9, gy = 11..12)
  fillChamferFloor(batch, -7, 7, -7, 7, 9, 11, (x, z) => {
    const isOuter = Math.abs(x) === 7 || Math.abs(z) === 7 || x + z === 9 || x + z === 8;
    return isOuter ? 'netherBrick' : 'darkOakPlanks';
  });
  for (const [tx, tz] of [
    [-7, -7],
    [7, -7],
    [-7, 7],
    [7, 2],
    [2, 7],
  ]) {
    batch.set('netherBrick', tx, 12, tz);
  }
  for (const [lx, lz] of [
    [-6, -6],
    [6, -6],
    [-6, 6],
    [6, 2],
    [2, 6],
  ]) {
    batch.set('glowstone', lx, 10, lz);
  }

  // Tier 3 Upper Pagoda Lantern Chamber ([-3..3], chamfer x + z <= 4, gy = 12..15)
  fillChamferWalls(batch, -3, 3, -3, 3, 4, 12, 15, (x, y, z) => {
    const isCorner =
      (x === -3 && z === -3) ||
      (x === 3 && z === -3) ||
      (x === -3 && z === 3) ||
      (x === 3 && z === 1) ||
      (x === 1 && z === 3);
    if (isCorner || y === 15) return 'oakLog';
    if (y === 13 || y === 14) return 'glass';
    return 'quartz';
  });
  batch.set('glowstone', 0, 14, 0);

  // Tier 3 Dramatic Overhanging Flared Pagoda Roof ([-5..5], chamfer x + z <= 6, gy = 16..17) + Golden Spire (gy = 18..21)
  fillChamferFloor(batch, -5, 5, -5, 5, 6, 16, (x, z) => {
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
    batch.set('netherBrick', tx, 17, tz);
  }
  fillChamferFloor(batch, -3, 3, -3, 3, 4, 17, () => 'netherBrick');
  batch.fill('darkOakPlanks', -1, 18, -1, 1, 18, 1);
  for (let y = 19; y <= 21; y++) {
    batch.set('goldBlock', 0, y, 0);
  }

  // Lush Sakura Cherry Blossom Trees Flanking the Entrance at (9, 2) and (2, 9)
  for (const [bx, bz] of [
    [9, 2],
    [2, 9],
  ]) {
    for (let y = 0; y <= 3; y++) {
      batch.set('oakLog', bx, y, bz);
    }
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        batch.set('cherryLeaves', bx + dx, 3, bz + dz);
        batch.set('cherryLeaves', bx + dx, 4, bz + dz);
      }
    }
    batch.set('cherryLeaves', bx, 5, bz);
  }

  // Grand Crimson NetherBrick + GoldBlock Torii Gate straddling 45° diagonal approach (x + z = 13)
  for (const [px, pz] of [
    [9, 4],
    [4, 9],
  ]) {
    batch.set('obsidian', px, 0, pz);
    for (let y = 1; y <= 5; y++) {
      batch.set('netherBrick', px, y, pz);
    }
  }
  // Nuki & Kasagi crossbeams across x + z = 13 (gy = 6..7, leaving gy = 0..5 = 6 blocks tall clear!)
  for (let i = 0; i <= 5; i++) {
    const x = 9 - i;
    const z = 4 + i;
    batch.set('netherBrick', x, 6, z);
    batch.set('netherBrick', x, 7, z);
  }
  batch.set('goldBlock', 7, 7, 6);
  batch.set('goldBlock', 6, 7, 7);
  // Flared Torii wingtips inside [-10..10]
  batch.set('netherBrick', 10, 7, 3);
  batch.set('netherBrick', 10, 8, 3);
  batch.set('netherBrick', 3, 7, 10);
  batch.set('netherBrick', 3, 8, 10);
  // Torii pillar lanterns (outside walk-in path)
  batch.set('glowstone', 9, 4, 4);
  batch.set('glowstone', 4, 4, 9);

  // Unfinished Upper Pagoda Roof Framing (Tier 3 & Tier 2 carved bays with exposed oakLog cantilever rafters)
  for (let y = 16; y <= 17; y++) {
    for (let z = -5; z <= 1; z++) {
      for (let x = 1; x <= 5; x++) {
        if (x + z <= 6) {
          batch.clear(x, y, z);
        }
      }
    }
    for (let z = -3; z <= 2; z++) {
      for (let x = -5; x <= -4; x++) {
        batch.clear(x, y, z);
      }
    }
  }
  for (const rz of [-4, -1, 1]) {
    for (let x = 1; x <= 5; x++) {
      if (x + rz <= 6) {
        batch.set('oakLog', x, 16, rz);
      }
    }
  }
  batch.fill('darkOakPlanks', 3, 16, -4, 3, 16, 1);
  batch.fill('oakLog', -5, 16, -2, -4, 16, -2);
  batch.fill('oakLog', -5, 16, 1, -4, 16, 1);

  for (let y = 11; y <= 12; y++) {
    for (let z = -4; z <= 3; z++) {
      for (let x = -7; x <= -5; x++) {
        batch.clear(x, y, z);
      }
    }
    for (let z = -7; z <= -5; z++) {
      for (let x = -2; x <= 5; x++) {
        batch.clear(x, y, z);
      }
    }
  }
  for (const rz of [-3, 0, 3]) {
    batch.fill('oakLog', -7, 11, rz, -5, 11, rz);
  }
  batch.fill('darkOakPlanks', -6, 11, -3, -6, 11, 3);
  for (const rx of [-1, 2, 5]) {
    batch.fill('oakLog', rx, 11, -7, rx, 11, -5);
  }
  batch.fill('darkOakPlanks', -1, 11, -6, 5, 11, -6);

  // Construction scaffolding, caution barricades, material stacks & hoist crane (clear of Torii, sakura & sign)
  applyMinecraftConstructionSite(batch, {
    scaffoldingTowers: [
      {
        x0: -10,
        z0: -4,
        x1: -9,
        z1: 3,
        topY: 13,
        catwalkYs: [4, 8, 12],
        ladderPos: [-10, 0],
        lampPoles: [
          [-10, -4],
          [-10, 3],
        ],
        bridges: [{ x0: -8, z0: -1, x1: -6, z1: 0, y: 12 }],
      },
      {
        x0: -2,
        z0: -10,
        x1: 4,
        z1: -9,
        topY: 14,
        catwalkYs: [4, 8, 12],
        poleXs: [-2, 1, 4],
        ladderPos: [1, -10],
        lampPoles: [[-2, -10]],
        bridges: [{ x0: 1, z0: -8, x1: 2, z1: -6, y: 12 }],
      },
    ],
    barricades: [
      {
        cells: [
          [9, -5],
          [9, -6],
          [9, -7],
          [9, -8],
          [8, -9],
          [7, -9],
        ],
      },
      {
        cells: [
          [-5, 9],
          [-6, 9],
          [-7, 9],
          [-8, 9],
          [-9, 8],
          [-9, 7],
        ],
      },
      {
        cells: [
          [-9, -7],
          [-9, -8],
          [-9, -9],
          [-8, -9],
          [-7, -9],
        ],
      },
    ],
    supplyStacks: [
      {
        x0: -10,
        z0: 4,
        baseLayout: [
          [0, 0, 'oakPlanks'],
          [1, 0, 'oakPlanks'],
          [0, 1, 'netherBrick'],
          [1, 1, 'cobblestone'],
        ],
        topLayout: [
          [0, 0, 'netherBrick'],
          [1, 1, 'oakPlanks'],
        ],
      },
      {
        x0: -5,
        z0: -10,
        baseLayout: [
          [0, 0, 'cobblestone'],
          [1, 0, 'cobblestone'],
          [0, 1, 'oakPlanks'],
          [1, 1, 'ironBlock'],
        ],
        topLayout: [
          [0, 0, 'oakPlanks'],
          [1, 1, 'netherBrick'],
        ],
      },
    ],
    crane: {
      mastX: 4,
      mastZ: -10,
      topY: 19,
      boomDx: 0,
      boomDz: 1,
      boomLength: 7,
      cableDrop: 2,
      crateMaterial: 'oakPlanks',
      counterweightMaterial: 'ironBlock',
    },
  });
}

// =============================================================================
// 6. UKH UNIVERSITY — Grand Collegiate Clocktower Hall (faces +Z South)
// =============================================================================
function buildUniversityVoxels(batch: VoxelBatch): void {
  // Campus stoneBrick foundation & warm academic floor ([-10..10], gy = -2..-1)
  for (let z = -10; z <= 10; z++) {
    for (let x = -10; x <= 10; x++) {
      batch.set('stoneBrick', x, -2, z);
      if (Math.abs(x) === 10 || Math.abs(z) === 10) {
        batch.set(Math.abs(x) === 10 && Math.abs(z) === 10 ? 'stoneBrick' : 'sandstone', x, -1, z);
      } else if (Math.abs(x) === 9 || Math.abs(z) === 9) {
        batch.set('stoneBrick', x, -1, z);
      } else if (Math.abs(x) <= 2 && z >= -7 && z <= 8) {
        batch.set(Math.abs(x) <= 1 ? 'quartz' : 'sandstone', x, -1, z);
      } else {
        batch.set((x + z) % 2 === 0 ? 'oakPlanks' : 'darkOakPlanks', x, -1, z);
      }
    }
  }

  // Sweeping +Z South Grand Steps (gz = 10..11) leading into the 5x5 portico entrance
  for (let x = -6; x <= 6; x++) {
    batch.set('stoneBrick', x, -2, 10);
    batch.set(Math.abs(x) <= 2 ? 'quartz' : Math.abs(x) <= 5 ? 'sandstone' : 'stoneBrick', x, -1, 10);
  }
  for (let x = -5; x <= 5; x++) {
    batch.set('stoneBrick', x, -2, 11);
    batch.set(Math.abs(x) <= 2 ? 'sandstone' : 'stoneBrick', x, -1, 11);
  }
  // Flanking South approach lantern bollards & courtyard greenery (outside walk-in path)
  for (const sx of [-5, 5]) {
    batch.set('stoneBrick', sx, 0, 11);
    batch.set('goldBlock', sx, 1, 11);
    batch.set('glowstone', sx, 2, 11);
  }
  for (const sx of [-8, 8]) {
    batch.set('stoneBrick', sx, 0, 10);
    batch.set('oakLeaves', sx, 1, 10);
    batch.set('oakLeaves', sx, 2, 10);
  }

  // Main Collegiate Hall Perimeter Walls ([-9..9], gy = 0..8)
  for (let y = 0; y <= 8; y++) {
    for (let z = -9; z <= 9; z++) {
      for (let x = -9; x <= 9; x++) {
        if (Math.abs(x) !== 9 && Math.abs(z) !== 9) continue;
        const isCorner = Math.abs(x) === 9 && Math.abs(z) === 9;
        let mat: BuildingBlockType = 'sandstone';
        if (y === 0 || y === 7 || isCorner) {
          mat = 'stoneBrick';
        } else if (y === 4) {
          mat = 'stoneBrick';
        } else if (y === 8) {
          mat = (x + z) % 2 === 0 ? 'quartz' : 'sandstone';
        }
        batch.set(mat, x, y, z);
      }
    }
  }

  // Exterior Academic Pilasters / Buttresses framing symmetrical study wings (at ±10, gy = 0..8)
  for (const p of [-9, -4, 4, 9]) {
    for (let y = 0; y <= 8; y++) {
      const mat: BuildingBlockType = y === 0 || y === 4 || y === 7 ? 'stoneBrick' : y === 8 ? 'quartz' : 'sandstone';
      batch.set(mat, -10, y, p);
      batch.set(mat, 10, y, p);
      batch.set(mat, p, y, -10);
    }
  }
  for (const sx of [-9, -5, 5, 9]) {
    for (let y = 0; y <= 8; y++) {
      const mat: BuildingBlockType = y === 0 || y === 4 || y === 7 ? 'stoneBrick' : y === 8 ? 'quartz' : 'sandstone';
      batch.set(mat, sx, y, 10);
    }
  }

  // Tall Arched Glass Library Windows on West (-X) & East (+X) Study Wings
  for (const sx of [-9, 9]) {
    // Flanking North & South bay windows (gz = -7..-6 and gz = 6..7)
    for (const gz of [-7, -6, 6, 7]) {
      for (let y = 1; y <= 5; y++) {
        batch.set('glass', sx, y, gz);
      }
      batch.set('quartz', sx, 6, gz);
    }
    // Central grand arched library lancet window (gz = -1..1)
    for (let gz = -1; gz <= 1; gz++) {
      const topY = gz === 0 ? 6 : 5;
      for (let y = 1; y <= topY; y++) {
        batch.set('glass', sx, y, gz);
      }
      batch.set('quartz', sx, topY + 1, gz);
    }
  }

  // Tall Arched Glass Library Windows on North (-Z) & South (+Z) Flanking Wings
  for (const gx of [-7, -6, 6, 7]) {
    for (let y = 1; y <= 5; y++) {
      batch.set('glass', gx, y, -9);
      batch.set('glass', gx, y, 9);
    }
    batch.set('quartz', gx, 6, -9);
    batch.set('quartz', gx, 6, 9);
  }

  // Grand Quartz Columned South (+Z) Portico (gx = -5..5, gz = 10)
  for (const cx of [-5, -3, 3, 5]) {
    for (let y = 0; y <= 5; y++) {
      batch.set('quartz', cx, y, 10);
    }
  }
  // Portico Architrave, Frieze (sign mount surface at gz = 10, gy = 6), Cornice & Pediment
  for (let x = -5; x <= 5; x++) {
    batch.set('quartz', x, 5, 10);
    batch.set(x === 0 ? 'goldBlock' : 'sandstone', x, 6, 10);
    batch.set(Math.abs(x) <= 4 ? 'quartz' : 'stoneBrick', x, 7, 10);
  }
  for (let x = -4; x <= 4; x++) {
    batch.set(Math.abs(x) === 4 ? 'quartz' : 'darkOakPlanks', x, 8, 10);
  }
  for (let x = -2; x <= 2; x++) {
    batch.set(x === 0 ? 'goldBlock' : 'darkOakPlanks', x, 9, 10);
  }
  // Recessed warm portico sconces on South inner wall (gz = 9, flanking entrance)
  batch.set('glowstone', -4, 3, 9);
  batch.set('glowstone', 4, 3, 9);

  // Clear spacious 5x5 walk-in South entrance (gx = -2..2, gy = 0..4, gz = 8..11)
  for (let z = 8; z <= 11; z++) {
    for (let y = 0; y <= 4; y++) {
      for (let x = -2; x <= 2; x++) {
        batch.clear(x, y, z);
      }
    }
  }

  // DarkOakPlanks Pitched Mansard / Gable Roof (gy = 9..11) with StoneBrick Dormers
  for (let z = -10; z <= 10; z++) {
    for (let x = -10; x <= 10; x++) {
      if (Math.abs(x) >= 9 || Math.abs(z) >= 9) {
        if (z === 10 && Math.abs(x) <= 4) continue;
        batch.set('darkOakPlanks', x, 9, z);
      }
    }
  }
  for (let z = -8; z <= 8; z++) {
    for (let x = -8; x <= 8; x++) {
      if (Math.abs(x) >= 7 || Math.abs(z) >= 7) {
        batch.set('darkOakPlanks', x, 10, z);
      }
    }
  }
  for (let z = -6; z <= 6; z++) {
    for (let x = -6; x <= 6; x++) {
      if (Math.abs(x) >= 4 || Math.abs(z) >= 4) {
        batch.set('darkOakPlanks', x, 11, z);
      }
    }
  }
  // Cardinal Roof Dormers with Glass Transoms (N, E, W)
  for (const s of [-1, 1]) {
    for (let gz = -1; gz <= 1; gz++) {
      batch.set('glass', s * 9, 10, gz);
      batch.set('stoneBrick', s * 9, 11, gz);
    }
    batch.set('quartz', s * 9, 12, 0);
  }
  for (let gx = -1; gx <= 1; gx++) {
    batch.set('glass', gx, 10, -9);
    batch.set('stoneBrick', gx, 11, -9);
  }
  batch.set('quartz', 0, 12, -9);

  // Rooftop Collegiate Terrace Collar around Clocktower Base (gy = 12, [-5..5])
  fillHollowBox(batch, 'stoneBrick', -5, 12, -5, 5, 12, 5);
  for (const sx of [-5, 5]) {
    for (const sz of [-5, 5]) {
      batch.set('goldBlock', sx, 13, sz);
    }
  }

  // Soaring Central Collegiate Clocktower ([-3..3], gy = 11..18) + Spire (gy = 19..22)
  // Floor plate & belfry shaft (gy = 11..15)
  batch.fill('sandstone', -3, 11, -3, 3, 11, 3);
  for (let y = 12; y <= 15; y++) {
    for (let z = -3; z <= 3; z++) {
      for (let x = -3; x <= 3; x++) {
        if (Math.abs(x) !== 3 && Math.abs(z) !== 3) continue;
        const isCorner = Math.abs(x) === 3 && Math.abs(z) === 3;
        const isWindow =
          (y === 13 || y === 14) &&
          ((Math.abs(x) === 3 && z === 0) || (Math.abs(z) === 3 && x === 0));
        if (isWindow) {
          batch.set('glass', x, y, z);
        } else if (isCorner || y === 12) {
          batch.set('stoneBrick', x, y, z);
        } else if (y === 15 && (Math.abs(x) <= 2 || Math.abs(z) <= 2)) {
          batch.set('goldBlock', x, y, z);
        } else {
          batch.set('sandstone', x, y, z);
        }
      }
    }
  }
  // Belfry interior glowstone core
  batch.set('glowstone', 0, 14, 0);

  // 4-Sided Golden-Trimmed Glowstone Clock Dials (gy = 16..18)
  for (let y = 16; y <= 18; y++) {
    for (let z = -3; z <= 3; z++) {
      for (let x = -3; x <= 3; x++) {
        if (Math.abs(x) !== 3 && Math.abs(z) !== 3) continue;
        const isCorner = Math.abs(x) === 3 && Math.abs(z) === 3;
        const onZFace = Math.abs(z) === 3 && Math.abs(x) <= 2;
        const onXFace = Math.abs(x) === 3 && Math.abs(z) <= 2;
        if (isCorner) {
          batch.set(y === 18 ? 'goldBlock' : 'stoneBrick', x, y, z);
        } else if (onZFace) {
          if (Math.abs(x) === 2) {
            batch.set('goldBlock', x, y, z);
          } else if (x === 0 && y === 17) {
            batch.set('obsidian', x, y, z);
          } else {
            batch.set('glowstone', x, y, z);
          }
        } else if (onXFace) {
          if (Math.abs(z) === 2) {
            batch.set('goldBlock', x, y, z);
          } else if (z === 0 && y === 17) {
            batch.set('obsidian', x, y, z);
          } else {
            batch.set('glowstone', x, y, z);
          }
        }
      }
    }
  }

  // Clocktower Cornice & Steep DarkOakPlanks + GoldBlock Spire (gy = 19..22)
  for (let z = -3; z <= 3; z++) {
    for (let x = -3; x <= 3; x++) {
      const isCorner = Math.abs(x) === 3 && Math.abs(z) === 3;
      const isDialCrown = (Math.abs(x) === 3 && Math.abs(z) <= 1) || (Math.abs(z) === 3 && Math.abs(x) <= 1);
      batch.set(isCorner || isDialCrown ? 'goldBlock' : 'darkOakPlanks', x, 19, z);
    }
  }
  batch.fill('darkOakPlanks', -2, 20, -2, 2, 20, 2);
  for (const sx of [-2, 2]) {
    for (const sz of [-2, 2]) {
      batch.set('goldBlock', sx, 20, sz);
    }
  }
  batch.fill('darkOakPlanks', -1, 21, -1, 1, 21, 1);
  batch.set('goldBlock', 0, 21, 0);
  batch.set('goldBlock', 0, 22, 0);

  // Interior: 4 Grand Quartz & Sandstone Nave Columns framing the Lecture Hall (gy = 0..8)
  for (const px of [-6, 6]) {
    for (const pz of [-4, 4]) {
      for (let y = 0; y <= 8; y++) {
        batch.set(y === 0 || y >= 7 ? 'quartz' : 'sandstone', px, y, pz);
      }
    }
  }

  // Interior: Front Obsidian Smart-Board / Chalkboard Wall (gz = -8, gx = -4..4)
  for (let x = -3; x <= 3; x++) {
    batch.set('darkOakPlanks', x, 0, -8);
    batch.set('obsidian', x, 1, -8);
    batch.set('obsidian', x, 2, -8);
    batch.set('obsidian', x, 3, -8);
    batch.set(Math.abs(x) === 2 ? 'glowstone' : 'oakLog', x, 4, -8);
  }
  for (let y = 0; y <= 4; y++) {
    batch.set('oakLog', -4, y, -8);
    batch.set('oakLog', 4, y, -8);
  }
  // Professor's podium facing the lecture hall
  batch.set('darkOakPlanks', 0, 0, -6);
  batch.set('goldBlock', 0, 1, -6);

  // Interior: Tiered OakPlanks Lecture Hall Benches (flanking center aisle gx = -2..2)
  for (const side of [-1, 1]) {
    for (let dx = 3; dx <= 5; dx++) {
      const bx = side * dx;
      // Front tier (gz = -4)
      batch.set('oakPlanks', bx, 0, -4);
      // Middle tier (gz = -2)
      batch.set('darkOakPlanks', bx, 0, -2);
      batch.set('oakPlanks', bx, 1, -2);
      // Upper tier (gz = 0..1)
      batch.set('darkOakPlanks', bx, 0, 1);
      batch.set('oakPlanks', bx, 1, 1);
    }
  }

  // Interior: West Library Bookshelves & Study Desks (gx = -8..-6)
  for (const bz of [-8, -5, -4, 4, 5, 8]) {
    batch.set('oakLog', -8, 0, bz);
    batch.set('darkOakPlanks', -8, 1, bz);
    batch.set('oakPlanks', -8, 2, bz);
    batch.set('darkOakPlanks', -8, 3, bz);
  }
  for (let z = -2; z <= 2; z++) {
    batch.set(Math.abs(z) === 2 ? 'oakLog' : 'darkOakPlanks', -7, 0, z);
  }
  batch.set('glowstone', -7, 1, 0);

  // Interior: East Library Bookshelves & Study Desk (gx = 7..8)
  for (const bz of [4, 5, 8]) {
    batch.set('oakLog', 8, 0, bz);
    batch.set('darkOakPlanks', 8, 1, bz);
    batch.set('oakPlanks', 8, 2, bz);
    batch.set('darkOakPlanks', 8, 3, bz);
  }
  for (let z = -2; z <= 2; z++) {
    batch.set(Math.abs(z) === 2 ? 'oakLog' : 'darkOakPlanks', 7, 0, z);
  }
  batch.set('glowstone', 7, 1, 0);

  // Interior: Northeast Glowing AI / Computing Lab Desk Corner (gx = 6..8, gz = -8..-5)
  batch.set('darkOakPlanks', 6, 0, -8);
  batch.set('ironBlock', 7, 0, -8);
  batch.set('ironBlock', 8, 0, -8);
  batch.set('darkOakPlanks', 8, 0, -7);
  batch.set('ironBlock', 8, 0, -6);
  batch.set('quartz', 6, 1, -8);
  batch.set('glowstone', 7, 1, -8);
  batch.set('glowstone', 8, 1, -7);
  batch.set('ironBlock', 8, 1, -6);
  batch.set('glowstone', 8, 2, -6);
  batch.set('oakPlanks', 6, 0, -6);

  // Interior: Warm Suspended Glowstone Chandeliers (Central Hall & Study Wings)
  batch.set('ironBlock', 0, 10, -1);
  batch.set('ironBlock', 0, 9, -1);
  batch.set('ironBlock', 0, 8, -1);
  batch.set('goldBlock', 0, 7, -1);
  for (const [cx, cz] of [
    [-2, -1],
    [2, -1],
    [0, -3],
    [0, 1],
  ]) {
    batch.set('darkOakPlanks', cx, 8, cz);
    batch.set('glowstone', cx, 7, cz);
  }
  for (const [wx, wz] of [
    [-7, -5],
    [-7, 5],
    [7, -5],
    [7, 5],
  ]) {
    batch.set('ironBlock', wx, 9, wz);
    batch.set('ironBlock', wx, 8, wz);
    batch.set('glowstone', wx, 7, wz);
  }
}

// =============================================================================
// 7. NEURAL LAB (AI LAB) — Futuristic Glass-and-Quartz Neural Observatory (faces +Z)
// =============================================================================
function buildNeuralLabVoxels(batch: VoxelBatch): void {
  const inOctagon = (x: number, z: number): boolean =>
    Math.abs(x) <= 9 && Math.abs(z) <= 9 && Math.abs(x) + Math.abs(z) <= 14;

  const isOctagonWall = (x: number, z: number): boolean => {
    if (!inOctagon(x, z)) return false;
    const absSum = Math.abs(x) + Math.abs(z);
    return Math.abs(x) === 9 || Math.abs(z) === 9 || absSum === 14 || absSum === 13;
  };

  // Octagonal obsidian plinth foundation & circular quartz/obsidian observation floor (gy = -2..-1)
  for (let z = -9; z <= 9; z++) {
    for (let x = -9; x <= 9; x++) {
      if (!inOctagon(x, z)) continue;
      batch.set('obsidian', x, -2, z);

      const r2 = x * x + z * z;
      let floorMat: BuildingBlockType = 'quartz';
      if (x === 0 && z === 0) {
        floorMat = 'goldBlock';
      } else if (Math.abs(x) <= 1 && z >= 4) {
        floorMat = x === 0 ? 'quartz' : 'obsidian';
      } else if (r2 <= 9) {
        floorMat = 'quartz';
      } else if (r2 <= 16) {
        floorMat = 'obsidian';
      } else if (r2 <= 36) {
        floorMat = 'quartz';
      } else if (r2 <= 49) {
        floorMat = 'obsidian';
      }
      batch.set(floorMat, x, -1, z);
    }
  }

  // Grand +Z stepped entrance plaza (gz = 10..11)
  for (let x = -5; x <= 5; x++) {
    batch.set('obsidian', x, -2, 10);
    batch.set(Math.abs(x) <= 2 ? 'quartz' : 'obsidian', x, -1, 10);
  }
  for (let x = -4; x <= 4; x++) {
    batch.set('obsidian', x, -2, 11);
    batch.set(Math.abs(x) <= 2 ? 'quartz' : 'obsidian', x, -1, 11);
  }
  // Flanking +Z tech lantern bollards at gz = 11 (outside gx = -2..2 walk path)
  for (const sx of [-4, 4]) {
    batch.set('obsidian', sx, 0, 11);
    batch.set('ironBlock', sx, 1, 11);
    batch.set('glowstone', sx, 2, 11);
  }

  // Sleek Octagonal Glass Observatory Perimeter Walls (gy = 0..9)
  for (let y = 0; y <= 9; y++) {
    for (let z = -9; z <= 9; z++) {
      for (let x = -9; x <= 9; x++) {
        if (!isOctagonWall(x, z)) continue;
        const isVertex =
          (Math.abs(x) === 5 && Math.abs(z) === 9) ||
          (Math.abs(x) === 9 && Math.abs(z) === 5);
        const isDiagMid = Math.abs(x) === 7 && Math.abs(z) === 7;

        let mat: BuildingBlockType = 'glass';
        if (y === 0 || y === 9) {
          mat = 'obsidian';
        } else if (y === 8) {
          mat = 'quartz';
        } else if (isVertex || isDiagMid) {
          mat = y === 4 ? 'obsidian' : 'quartz';
        }
        batch.set(mat, x, y, z);
      }
    }
  }

  // Outer Exoskeleton Quartz & Obsidian Structural Ribs (at ±10 and chamfer diagonals, gy = 0..9)
  const ribCoords: ReadonlyArray<readonly [number, number]> = [
    [-5, -10],
    [5, -10],
    [-2, -10],
    [2, -10],
    [-10, -5],
    [-10, 5],
    [-10, -2],
    [-10, 2],
    [10, -5],
    [10, 5],
    [10, -2],
    [10, 2],
    [-5, 10],
    [5, 10],
    [-8, -7],
    [-7, -8],
    [8, -7],
    [7, -8],
    [-8, 7],
    [-7, 8],
    [8, 7],
    [7, 8],
  ];
  for (const [rx, rz] of ribCoords) {
    batch.set('obsidian', rx, -2, rz);
    batch.set('obsidian', rx, -1, rz);
    for (let y = 0; y <= 9; y++) {
      const mat: BuildingBlockType =
        y === 0 || y === 5 || y === 9 ? 'obsidian' : 'quartz';
      batch.set(mat, rx, y, rz);
    }
  }

  // Grand +Z Tech Arch Portal (gz = 9..10, framing unobstructed 5x5 opening gx = -2..2, gy = 0..4)
  // Outer framing piers at gx = ±4, gz = 10
  for (const px of [-4, 4]) {
    for (let y = 0; y <= 9; y++) {
      batch.set(y === 0 || y === 9 ? 'obsidian' : 'quartz', px, y, 10);
    }
    batch.set('glowstone', px, 3, 10);
  }
  // Inner ironBlock & goldBlock tech arch jambs at gx = ±3, gz = 10
  for (const jx of [-3, 3]) {
    batch.set('obsidian', jx, 0, 10);
    batch.set('ironBlock', jx, 1, 10);
    batch.set('goldBlock', jx, 2, 10);
    batch.set('ironBlock', jx, 3, 10);
    batch.set('ironBlock', jx, 4, 10);
    batch.set('goldBlock', jx, 5, 10);
    batch.set('ironBlock', jx, 6, 10);
    batch.set('quartz', jx, 7, 10);
  }
  // Tech arch lintel & sign mounting frieze at gz = 10 (gy = 5..8, gx = -2..2)
  for (let x = -2; x <= 2; x++) {
    batch.set(x === 0 || Math.abs(x) === 2 ? 'goldBlock' : 'ironBlock', x, 5, 10);
    batch.set(x === 0 ? 'goldBlock' : 'ironBlock', x, 6, 10);
    batch.set(x === 0 ? 'goldBlock' : 'quartz', x, 7, 10);
    batch.set(Math.abs(x) <= 1 ? 'goldBlock' : 'obsidian', x, 8, 10);
  }
  // Inner portal transom & lintel at gz = 9 (gy = 5..7)
  for (let x = -2; x <= 2; x++) {
    batch.set(x === 0 ? 'goldBlock' : 'ironBlock', x, 5, 9);
    batch.set('glass', x, 6, 9);
    batch.set('glass', x, 7, 9);
  }

  // Guarantee 100% unobstructed 5x5 walk-in portal (gx = -2..2, gy = 0..4, gz = 7..11)
  for (let z = 7; z <= 11; z++) {
    for (let y = 0; y <= 4; y++) {
      for (let x = -2; x <= 2; x++) {
        batch.clear(x, y, z);
      }
    }
  }

  // Roof Collar Deck at gy = 9 leaving central circular dome opening (r2 < 42) open to interior
  for (let z = -9; z <= 9; z++) {
    for (let x = -9; x <= 9; x++) {
      if (!inOctagon(x, z)) continue;
      const r2 = x * x + z * z;
      if (r2 >= 42) {
        const isRim = isOctagonWall(x, z);
        const isCardinalRib = x === 0 || z === 0;
        const mat: BuildingBlockType = isRim
          ? 'obsidian'
          : isCardinalRib
            ? 'quartz'
            : (x + z) % 2 === 0
              ? 'quartz'
              : 'obsidian';
        batch.set(mat, x, 9, z);
      }
    }
  }
  // Crown accents on octagon corners at gy = 10
  for (const sx of [-5, 5]) {
    for (const sz of [-9, 9]) {
      batch.set('goldBlock', sx, 10, sz);
      batch.set('goldBlock', sz, 10, sx);
    }
  }

  // Dramatic Stepped Glass + IronBlock + GoldBlock Observatory Dome (gy = 10..17)
  const domeTiers: ReadonlyArray<{
    y: number;
    minR2: number;
    maxR2: number;
    ringGold?: boolean;
  }> = [
    { y: 10, minR2: 40, maxR2: 56 },
    { y: 11, minR2: 34, maxR2: 46 },
    { y: 12, minR2: 26, maxR2: 38, ringGold: true },
    { y: 13, minR2: 20, maxR2: 30 },
    { y: 14, minR2: 13, maxR2: 22, ringGold: true },
    { y: 15, minR2: 7, maxR2: 15 },
    { y: 16, minR2: 3, maxR2: 9, ringGold: true },
    { y: 17, minR2: 0, maxR2: 4 },
  ];

  for (const tier of domeTiers) {
    for (let z = -8; z <= 8; z++) {
      for (let x = -8; x <= 8; x++) {
        const r2 = x * x + z * z;
        if (r2 < tier.minR2 || r2 > tier.maxR2) continue;

        const isRib = x === 0 || z === 0 || Math.abs(x) === Math.abs(z);
        let mat: BuildingBlockType = 'glass';
        if (tier.y === 10) {
          mat = isRib ? 'quartz' : 'ironBlock';
        } else if (tier.y === 17) {
          mat = r2 === 0 ? 'goldBlock' : isRib ? 'ironBlock' : 'goldBlock';
        } else if (tier.ringGold && isRib) {
          mat = 'goldBlock';
        } else if (isRib) {
          mat = 'ironBlock';
        } else if (tier.ringGold && r2 >= tier.maxR2 - 4) {
          mat = 'ironBlock';
        }
        batch.set(mat, x, tier.y, z);
      }
    }
  }

  // Glowing Glowstone & GoldBlock Antenna / Beacon Finial (gy = 18..20)
  batch.set('goldBlock', 0, 18, 0);
  batch.set('ironBlock', -1, 18, 0);
  batch.set('ironBlock', 1, 18, 0);
  batch.set('ironBlock', 0, 18, -1);
  batch.set('ironBlock', 0, 18, 1);
  batch.set('glowstone', 0, 19, 0);
  batch.set('goldBlock', 0, 20, 0);

  // Iconic Interior: Suspended Glowing 3D Voxel Neural Network Sculpture (gy = 6..12)
  // Layer 1 (Input ring, gy = 6) & Lower Hub
  batch.set('goldBlock', 0, 6, 0);
  for (const [nx, nz] of [
    [-3, 0],
    [3, 0],
    [0, -3],
    [0, 3],
  ]) {
    batch.set('glowstone', nx, 6, nz);
  }
  // Layer 1 horizontal synapse links to central lower hub
  for (const s of [-1, 1]) {
    batch.set('glass', s, 6, 0);
    batch.set('ironBlock', s * 2, 6, 0);
    batch.set('glass', 0, 6, s);
    batch.set('ironBlock', 0, 6, s * 2);
  }

  // Layer 1 -> Layer 2 ascending synapse bridges (gy = 7..8)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      batch.set('glass', sx * 3, 7, sz);
      batch.set('ironBlock', sx * 3, 8, sz * 2);
      batch.set('glass', sx, 7, sz * 3);
      batch.set('ironBlock', sx * 2, 8, sz * 3);
    }
  }
  // Vertical core spine (gy = 7..11)
  batch.set('glass', 0, 7, 0);
  batch.set('ironBlock', 0, 8, 0);
  batch.set('glowstone', 0, 9, 0);
  batch.set('goldBlock', 0, 10, 0);
  batch.set('glass', 0, 11, 0);

  // Layer 2 (Hidden layer ring, gy = 8..9)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      batch.set('glowstone', sx * 3, 9, sz * 3);
      batch.set('glass', sx, 9, sz);
      batch.set('ironBlock', sx * 2, 9, sz * 2);
    }
  }
  for (const [cx, cz] of [
    [-4, 0],
    [4, 0],
    [0, -4],
    [0, 4],
  ]) {
    batch.set('goldBlock', cx, 8, cz);
    const sx = Math.sign(cx);
    const sz = Math.sign(cz);
    batch.set('glass', sx, 9, sz);
    batch.set('glass', sx * 2, 8, sz * 2);
    batch.set('ironBlock', sx * 3, 8, sz * 3);
  }

  // Layer 2 -> Layer 3 converging synapses & Upper Output Neurons (gy = 10..12)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      batch.set('glass', sx * 2, 10, sz * 2);
      batch.set('ironBlock', sx, 11, sz);
    }
  }
  for (const [ux, uz] of [
    [-2, 0],
    [2, 0],
    [0, -2],
    [0, 2],
  ]) {
    const sx = Math.sign(ux);
    const sz = Math.sign(uz);
    batch.set('glass', sx * 3, 9, sz * 3);
    batch.set('ironBlock', sx * 2, 10, sz * 2);
    batch.set('glowstone', ux, 11, uz);
    batch.set('glass', sx, 12, sz);
  }
  // Apex Output Neuron (gy = 12)
  batch.set('glowstone', 0, 12, 0);

  // Interior: Flanking Obsidian + Glass Console Desks along Side Walls (gx = ±7, gz = -3..3)
  for (const sx of [-1, 1]) {
    const deskX = sx * 7;
    for (let z = -3; z <= 3; z++) {
      batch.set('obsidian', deskX, 0, z);
      if (Math.abs(z) <= 2) {
        batch.set(z % 2 === 0 ? 'glass' : 'ironBlock', deskX, 1, z);
      }
    }
    // Glowing console core behind center terminal
    batch.set('glowstone', sx * 8, 1, 0);
  }

  // Interior: North Mainframe Observation Console (-Z wall, gz = -7, gx = -2..2)
  for (const px of [-2, 2]) {
    batch.set('obsidian', px, 0, -7);
    batch.set('obsidian', px, 1, -7);
    batch.set('glowstone', px, 2, -7);
    batch.set('obsidian', px, 3, -7);
    batch.set('ironBlock', px, 4, -7);
  }
  for (let x = -1; x <= 1; x++) {
    batch.set('obsidian', x, 0, -7);
    batch.set('glass', x, 1, -7);
    batch.set('glass', x, 2, -7);
    batch.set(x === 0 ? 'goldBlock' : 'ironBlock', x, 3, -7);
  }

  // Unfinished Observatory Dome Framing: Carve glass infill bays while keeping exposed ironBlock/goldBlock ribs
  for (let y = 11; y <= 16; y++) {
    for (let z = -6; z <= 0; z++) {
      for (let x = 1; x <= 6; x++) {
        if (batch.get(x, y, z) === 'glass') {
          batch.clear(x, y, z);
        }
      }
    }
  }
  for (let y = 11; y <= 15; y++) {
    for (let z = -2; z <= 5; z++) {
      for (let x = -7; x <= -2; x++) {
        if (batch.get(x, y, z) === 'glass') {
          batch.clear(x, y, z);
        }
      }
    }
  }
  // Exposed oakLog & ironBlock temporary dome framing beams across open bays (clear of interior neural core)
  batch.fill('oakLog', 2, 12, -5, 5, 12, -5);
  batch.fill('ironBlock', 4, 13, -3, 4, 13, -1);
  batch.fill('oakLog', -5, 12, 1, -5, 12, 3);
  batch.fill('ironBlock', -4, 13, 1, -4, 13, 3);

  // Construction scaffolding, caution barricades, material stacks & hoist crane (clear of +Z portal & sign)
  applyMinecraftConstructionSite(batch, {
    scaffoldingTowers: [
      {
        x0: -12,
        z0: -4,
        x1: -11,
        z1: 4,
        topY: 12,
        catwalkYs: [4, 8, 12],
        ladderPos: [-12, 0],
        lampPoles: [
          [-12, -4],
          [-12, 4],
        ],
        bridges: [{ x0: -10, z0: 0, x1: -7, z1: 1, y: 11 }],
      },
      {
        x0: 11,
        z0: -4,
        x1: 12,
        z1: 4,
        topY: 13,
        catwalkYs: [4, 8, 12],
        ladderPos: [12, 0],
        lampPoles: [[12, 4]],
        bridges: [{ x0: 7, z0: -1, x1: 10, z1: 0, y: 11 }],
      },
    ],
    barricades: [
      {
        cells: [
          [6, 10],
          [7, 10],
          [8, 9],
          [9, 8],
          [10, 7],
        ],
      },
      {
        cells: [
          [-6, 10],
          [-7, 10],
          [-8, 9],
          [-9, 8],
          [-10, 7],
        ],
      },
      {
        cells: [
          [8, -9],
          [9, -8],
          [10, -7],
        ],
      },
      {
        cells: [
          [-8, -9],
          [-9, -8],
          [-10, -7],
        ],
      },
    ],
    supplyStacks: [
      {
        x0: -12,
        z0: 5,
        baseLayout: [
          [0, 0, 'ironBlock'],
          [1, 0, 'oakPlanks'],
          [0, 1, 'cobblestone'],
          [1, 1, 'ironBlock'],
        ],
        topLayout: [
          [0, 0, 'ironBlock'],
          [1, 1, 'oakPlanks'],
        ],
      },
      {
        x0: 11,
        z0: 5,
        baseLayout: [
          [0, 0, 'cobblestone'],
          [1, 0, 'netherBrick'],
          [0, 1, 'oakPlanks'],
          [1, 1, 'ironBlock'],
        ],
        topLayout: [
          [0, 0, 'oakPlanks'],
          [1, 1, 'cobblestone'],
        ],
      },
    ],
    crane: {
      mastX: 11,
      mastZ: -4,
      topY: 18,
      boomDx: -1,
      boomDz: 0,
      boomLength: 7,
      cableDrop: 2,
      crateMaterial: 'ironBlock',
      counterweightMaterial: 'ironBlock',
    },
  });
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
  university: buildUniversityVoxels,
  neural: buildNeuralLabVoxels,
};

export const BUILDING_SIGN_ANCHORS: Record<BuildingId, BuildingSignAnchor> = {
  townhall: {
    lx: 0,
    ly: 6.25,
    lz: 10.72,
    localYaw: 0,
  },
  masjid: {
    lx: 6.68,
    ly: 7.15,
    lz: 6.68,
    localYaw: Math.PI / 4,
  },
  gym: {
    lx: 7.68,
    ly: 7.1,
    lz: 7.68,
    localYaw: Math.PI / 4,
  },
  restaurant: {
    lx: 6.68,
    ly: 6.05,
    lz: 6.68,
    localYaw: Math.PI / 4,
  },
  dojo: {
    lx: 7.18,
    ly: 6.95,
    lz: 7.18,
    localYaw: Math.PI / 4,
  },
  university: {
    lx: 0,
    ly: 6.25,
    lz: 10.72,
    localYaw: 0,
  },
  neural: {
    lx: 0,
    ly: 6.25,
    lz: 10.72,
    localYaw: 0,
  },
};
