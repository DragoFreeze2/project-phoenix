import * as THREE from 'three';
import type { BuildingId } from '../types/phoenix';

export interface BuildingSignTransform {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  steps: number; // 0 = +Z, 1 = +X, 2 = -Z, 3 = -X
  cos: number;
  sin: number;
}

export interface MinecraftSignsHandle {
  group: THREE.Group;
  update: (mode: 'day' | 'dusk' | 'night', dt: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

interface SignSpec {
  id: BuildingId;
  label: string;
  boardColor: string;
  borderColor: string;
  textColor: string;
  frameHex: number;
  widthVoxels: number;
  lx: number;
  ly: number;
  lz: number;
  seed: number;
}

const SIGN_HEIGHT_VOXELS = 1.35;
const SIGN_DEPTH_VOXELS = 0.28;
const GRID_HEIGHT = 40;
const GLYPH_HEIGHT = 7;
const SHADOW_COLOR = '#0b0c10';

const MOOD_EMISSIVE: Record<'day' | 'dusk' | 'night', number> = {
  day: 0.35,
  dusk: 0.72,
  night: 0.95,
};

const SIGN_SPECS: readonly SignSpec[] = [
  {
    id: 'townhall',
    label: 'PHOENIX HQ',
    boardColor: '#141824',
    borderColor: '#e8b84b',
    textColor: '#fff2c6',
    frameHex: 0x1e2230,
    widthVoxels: 5.2,
    lx: 0,
    ly: 5.85,
    lz: 6.72,
    seed: 1101,
  },
  {
    id: 'gym',
    label: 'PHOENIX GYM',
    boardColor: '#111827',
    borderColor: '#38bdf8',
    textColor: '#e0f2fe',
    frameHex: 0x1a2232,
    widthVoxels: 5.2,
    lx: 0,
    ly: 5.95,
    lz: 5.72,
    seed: 2202,
  },
  {
    id: 'masjid',
    label: 'MASJID',
    boardColor: '#0f201a',
    borderColor: '#d4af37',
    textColor: '#fef3c7',
    frameHex: 0x172b24,
    widthVoxels: 3.8,
    lx: 0,
    ly: 5.85,
    lz: 6.72,
    seed: 3303,
  },
  {
    id: 'restaurant',
    label: 'ESF',
    boardColor: '#1f110d',
    borderColor: '#f97316',
    textColor: '#ffedd5',
    frameHex: 0x2b1a14,
    widthVoxels: 3.8,
    lx: 0,
    ly: 4.6,
    lz: 6.72,
    seed: 4404,
  },
  {
    id: 'dojo',
    label: 'PHOENIX DOJO',
    boardColor: '#1c0e14',
    borderColor: '#ef4444',
    textColor: '#fee2e2',
    frameHex: 0x28151d,
    widthVoxels: 5.2,
    lx: 0,
    ly: 4.7,
    lz: 7.72,
    seed: 5505,
  },
];

// Authentic 5x7 (3x7 for narrow I/1) Mojangles-inspired pixel bitmap glyphs.
const PIXEL_FONT: Record<string, readonly string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#..##', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.###.', '#...#', '#....', '.###.', '....#', '#...#', '.###.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#..##', '#.#.#', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['.#.', '##.', '.#.', '.#.', '.#.', '.#.', '###'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  ' ': ['...', '...', '...', '...', '...', '...', '...'],
  '!': ['#', '#', '#', '#', '#', '.', '#'],
  '?': ['.###.', '#...#', '....#', '..##.', '..#..', '.....', '..#..'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  ',': ['..', '..', '..', '..', '..', '.#', '#.'],
  ':': ['.', '.', '#', '.', '#', '.', '.'],
  ';': ['..', '..', '.#', '..', '.#', '.#', '#.'],
  '-': ['....', '....', '....', '####', '....', '....', '....'],
  _: ['....', '....', '....', '....', '....', '....', '####'],
  "'": ['#', '#', '.', '.', '.', '.', '.'],
  '"': ['#.#', '#.#', '...', '...', '...', '...', '...'],
  '/': ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '(': ['.#', '#.', '#.', '#.', '#.', '#.', '.#'],
  ')': ['#.', '.#', '.#', '.#', '.#', '.#', '#.'],
};

const FALLBACK_GLYPH: readonly string[] = PIXEL_FONT['?'];

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function getGlyph(ch: string): readonly string[] {
  return PIXEL_FONT[ch.toUpperCase()] ?? FALLBACK_GLYPH;
}

function measurePixelTextWidth(text: string): number {
  if (text.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const glyph = getGlyph(text[i]);
    total += glyph[0].length;
    if (i < text.length - 1) total += 1;
  }
  return total;
}

function drawPixelTextPass(
  ctx: CanvasRenderingContext2D,
  text: string,
  startX: number,
  startY: number,
  scale: number,
  color: string
): void {
  ctx.fillStyle = color;
  let cursorX = startX;
  for (let i = 0; i < text.length; i++) {
    const glyph = getGlyph(text[i]);
    const glyphW = glyph[0].length;
    for (let row = 0; row < GLYPH_HEIGHT; row++) {
      const line = glyph[row];
      for (let col = 0; col < glyphW; col++) {
        if (line[col] === '#') {
          ctx.fillRect(cursorX + col * scale, startY + row * scale, scale, scale);
        }
      }
    }
    cursorX += (glyphW + 1) * scale;
  }
}

function createFrameTexture(): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    const rng = mulberry32(88421);
    ctx.fillStyle = '#d4d4d8';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const rowShade = y % 4 === 0 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.04)';
      ctx.fillStyle = rowShade;
      ctx.fillRect(0, y, size, 1);
      for (let x = 0; x < size; x++) {
        const n = rng();
        if (n < 0.22) {
          ctx.fillStyle = 'rgba(0,0,0,0.16)';
          ctx.fillRect(x, y, 1, 1);
        } else if (n > 0.84) {
          ctx.fillStyle = 'rgba(255,255,255,0.10)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createSignFaceTexture(spec: SignSpec): THREE.CanvasTexture {
  const boardAspect = spec.widthVoxels / SIGN_HEIGHT_VOXELS;
  const gridWidth = Math.round(GRID_HEIGHT * boardAspect);
  const gridHeight = GRID_HEIGHT;

  const canvas = document.createElement('canvas');
  canvas.width = gridWidth;
  canvas.height = gridHeight;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    const rng = mulberry32(spec.seed);

    // Base dark oak/obsidian plaque fill
    ctx.fillStyle = spec.boardColor;
    ctx.fillRect(0, 0, gridWidth, gridHeight);

    // Classic Minecraft horizontal plank bands (8px rows) + pixel wood/stone grain
    const plankHeight = 8;
    for (let y = 0; y < gridHeight; y++) {
      if (y % plankHeight === 0) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.fillRect(0, y, gridWidth, 1);
      } else if (y % plankHeight === 1) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.fillRect(0, y, gridWidth, 1);
      }
      for (let x = 0; x < gridWidth; x++) {
        const r = rng();
        if (r < 0.14) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.20)';
          ctx.fillRect(x, y, 1, 1);
        } else if (r > 0.91) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    // Staggered vertical plank joints
    const numPlanks = Math.ceil(gridHeight / plankHeight);
    for (let row = 0; row < numPlanks; row++) {
      const jointX = Math.floor(((row * 37 + spec.seed) % (gridWidth - 24)) + 12);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.fillRect(jointX, row * plankHeight, 1, plankHeight);
    }

    // Crisp 1px pixel bevel on the outer edge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.fillRect(0, 0, gridWidth, 1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillRect(0, gridHeight - 1, gridWidth, 1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(0, 0, 1, gridHeight);
    ctx.fillRect(gridWidth - 1, 0, 1, gridHeight);

    // Crisp 1px pixel border at inset 1 + 1px dark inner recessed edge at inset 2
    ctx.fillStyle = spec.borderColor;
    ctx.fillRect(1, 1, gridWidth - 2, 1);
    ctx.fillRect(1, gridHeight - 2, gridWidth - 2, 1);
    ctx.fillRect(1, 1, 1, gridHeight - 2);
    ctx.fillRect(gridWidth - 2, 1, 1, gridHeight - 2);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillRect(2, 2, gridWidth - 4, 1);
    ctx.fillRect(2, gridHeight - 3, gridWidth - 4, 1);
    ctx.fillRect(2, 2, 1, gridHeight - 4);
    ctx.fillRect(gridWidth - 3, 2, 1, gridHeight - 4);

    // 4 crisp 2x2 pixel corner rivets with highlight dot
    const rivetCoords: readonly [number, number][] = [
      [4, 4],
      [gridWidth - 6, 4],
      [4, gridHeight - 6],
      [gridWidth - 6, gridHeight - 6],
    ];
    for (const [rx, ry] of rivetCoords) {
      ctx.fillStyle = SHADOW_COLOR;
      ctx.fillRect(rx + 1, ry + 1, 2, 2);
      ctx.fillStyle = spec.borderColor;
      ctx.fillRect(rx, ry, 2, 2);
      ctx.fillStyle = spec.textColor;
      ctx.fillRect(rx, ry, 1, 1);
    }

    // Choose largest integer pixel scale with generous margin inside the border + rivets
    const rawTextWidth = measurePixelTextWidth(spec.label);
    const maxW = gridWidth - 14;
    const maxH = gridHeight - 12;
    let scale = 1;
    for (let s = 3; s >= 1; s--) {
      if (rawTextWidth * s + s <= maxW && GLYPH_HEIGHT * s + s <= maxH) {
        scale = s;
        break;
      }
    }

    const textX = Math.floor((gridWidth - (rawTextWidth * scale + scale)) / 2);
    const textY = Math.floor((gridHeight - (GLYPH_HEIGHT * scale + scale)) / 2);

    // Classic Minecraft 1px-grid dark drop shadow (x + scale, y + scale) then crisp foreground
    drawPixelTextPass(ctx, spec.label, textX + scale, textY + scale, scale, SHADOW_COLOR);
    drawPixelTextPass(ctx, spec.label, textX, textY, scale, spec.textColor);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const noopRaycast = (): void => {};

export function createMinecraftBuildingSigns(
  transforms: Record<BuildingId, BuildingSignTransform>,
  voxelSize: number,
  anchors?: Partial<Record<BuildingId, { lx: number; ly: number; lz: number; localYaw: number }>>
): MinecraftSignsHandle {
  const S = voxelSize;
  const group = new THREE.Group();
  group.name = 'MinecraftBuildingSigns';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.CanvasTexture[] = [];
  const frontMaterials: THREE.MeshLambertMaterial[] = [];

  const sharedFrameTex = createFrameTexture();
  textures.push(sharedFrameTex);

  const bracketGeo = new THREE.BoxGeometry(0.26 * S, 0.24 * S, 0.24 * S);
  geometries.push(bracketGeo);

  const boardHeight = SIGN_HEIGHT_VOXELS * S;
  const boardDepth = SIGN_DEPTH_VOXELS * S;
  let currentEmissive = MOOD_EMISSIVE.day;

  for (const spec of SIGN_SPECS) {
    const t = transforms[spec.id];
    const anchor = anchors?.[spec.id];
    const lx = anchor?.lx ?? spec.lx;
    const ly = anchor?.ly ?? spec.ly;
    const lz = anchor?.lz ?? spec.lz;
    const localYaw = anchor?.localYaw ?? 0;

    const signGroup = new THREE.Group();
    signGroup.name = `MinecraftSign_${spec.id}`;

    const rx = lx * t.cos + lz * t.sin;
    const rz = -lx * t.sin + lz * t.cos;
    signGroup.position.set(
      (t.offsetX + rx) * S,
      (t.offsetY + ly) * S,
      (t.offsetZ + rz) * S
    );
    signGroup.rotation.y = t.steps * (Math.PI / 2) + localYaw;

    const boardWidth = spec.widthVoxels * S;
    const boardGeo = new THREE.BoxGeometry(boardWidth, boardHeight, boardDepth);
    geometries.push(boardGeo);

    const faceTex = createSignFaceTexture(spec);
    textures.push(faceTex);

    const frontMat = new THREE.MeshLambertMaterial({
      map: faceTex,
      emissiveMap: faceTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: currentEmissive,
    });
    materials.push(frontMat);
    frontMaterials.push(frontMat);

    const frameMat = new THREE.MeshLambertMaterial({
      color: spec.frameHex,
      map: sharedFrameTex,
    });
    materials.push(frameMat);

    const boardMesh = new THREE.Mesh(boardGeo, [
      frameMat,
      frameMat,
      frameMat,
      frameMat,
      frontMat,
      frameMat,
    ]);
    boardMesh.castShadow = true;
    boardMesh.receiveShadow = true;
    boardMesh.raycast = noopRaycast;
    signGroup.add(boardMesh);

    // Two top mounting bracket/post blocks bridging the plaque back into the facade
    const bracketX = boardWidth * 0.3;
    const bracketY = 0.22 * S;
    const bracketZ = -0.16 * S;
    for (const dir of [-1, 1]) {
      const bracket = new THREE.Mesh(bracketGeo, frameMat);
      bracket.position.set(dir * bracketX, bracketY, bracketZ);
      bracket.castShadow = true;
      bracket.receiveShadow = true;
      bracket.raycast = noopRaycast;
      signGroup.add(bracket);
    }

    group.add(signGroup);
  }

  const update = (
    mode: 'day' | 'dusk' | 'night',
    dt: number,
    reducedMotion: boolean
  ): void => {
    const target = MOOD_EMISSIVE[mode];
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-3.6 * Math.min(dt, 0.1));
    currentEmissive += (target - currentEmissive) * alpha;
    for (let i = 0; i < frontMaterials.length; i++) {
      frontMaterials[i].emissiveIntensity = currentEmissive;
    }
  };

  const dispose = (): void => {
    group.clear();
    for (let i = 0; i < geometries.length; i++) {
      geometries[i].dispose();
    }
    for (let i = 0; i < materials.length; i++) {
      materials[i].dispose();
    }
    for (let i = 0; i < textures.length; i++) {
      textures[i].dispose();
    }
  };

  return {
    group,
    update,
    dispose,
  };
}
