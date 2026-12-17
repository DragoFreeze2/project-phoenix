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

export interface BuildingSignAnchorOverride {
  lx: number;
  ly: number;
  lz: number;
  localYaw: number;
}

export interface MinecraftSignsHandle {
  group: THREE.Group;
  update: (mode: 'day' | 'dusk' | 'night', dt: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

interface SignSpec {
  id: BuildingId;
  label: string;
  widthVoxels: number;
  lx: number;
  ly: number;
  lz: number;
  seed: number;
}

const SIGN_HEIGHT_VOXELS = 1.75;
const SIGN_DEPTH_VOXELS = 0.30;
const GRID_HEIGHT = 40;
const GLYPH_HEIGHT = 7;

const OAK_PLANK_BANDS: readonly number[] = [7, 6, 7, 7, 6, 7];
const OAK_PLANK_COLORS: readonly string[] = ['#b9925a', '#ad8750', '#c49e64', '#a07b47'];
const OAK_SEAM_COLOR = '#7d5d33';
const OAK_BEVEL_HIGHLIGHT = '#d4b17b';
const OAK_BEVEL_SHADOW = '#6b4e29';
const OAK_POST_COLOR = '#8d6a3b';
const OAK_INK_COLOR = '#1f150c';
const OAK_TEXT_HIGHLIGHT = '#d4b37f';

const MOOD_EMISSIVE: Record<'day' | 'dusk' | 'night', number> = {
  day: 0.12,
  dusk: 0.38,
  night: 0.58,
};

const SIGN_SPECS: readonly SignSpec[] = [
  {
    id: 'townhall',
    label: 'PHOENIX HQ',
    widthVoxels: 6.8,
    lx: 0,
    ly: 5.85,
    lz: 6.72,
    seed: 1101,
  },
  {
    id: 'gym',
    label: 'PHOENIX GYM',
    widthVoxels: 6.8,
    lx: 0,
    ly: 5.95,
    lz: 5.72,
    seed: 2202,
  },
  {
    id: 'masjid',
    label: 'MASJID',
    widthVoxels: 5.0,
    lx: 0,
    ly: 5.85,
    lz: 6.72,
    seed: 3303,
  },
  {
    id: 'restaurant',
    label: 'ESF',
    widthVoxels: 5.0,
    lx: 0,
    ly: 4.6,
    lz: 6.72,
    seed: 4404,
  },
  {
    id: 'dojo',
    label: 'PHOENIX DOJO',
    widthVoxels: 6.8,
    lx: 0,
    ly: 4.7,
    lz: 7.72,
    seed: 5505,
  },
  {
    id: 'university',
    label: 'UKH UNI',
    widthVoxels: 5.0,
    lx: 0,
    ly: 6.25,
    lz: 10.72,
    seed: 6606,
  },
  {
    id: 'cinema',
    label: 'CINEMA',
    widthVoxels: 5.4,
    lx: 0,
    ly: 6.25,
    lz: 10.72,
    seed: 7707,
  },
  {
    id: 'vault',
    label: 'VAULT',
    widthVoxels: 5.0,
    lx: 0,
    ly: 8.5,
    lz: 10.72,
    seed: 8808,
  },
];

// Authentic 5x7 (3x7 for narrow I/1) Mojangles pixel bitmap glyphs.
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

function paintOakPlankSurface(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  plankBands: readonly number[],
  seed: number
): void {
  const rng = mulberry32(seed);
  const colorOffset = seed % OAK_PLANK_COLORS.length;

  let currentY = 0;
  for (let bandIdx = 0; bandIdx < plankBands.length; bandIdx++) {
    const bandH = plankBands[bandIdx];
    const bandColor = OAK_PLANK_COLORS[(bandIdx + colorOffset) % OAK_PLANK_COLORS.length];

    ctx.fillStyle = bandColor;
    ctx.fillRect(0, currentY, width, bandH);

    // Subtle warm top highlight strip inside each plank below the seam
    if (bandIdx > 0) {
      ctx.fillStyle = OAK_SEAM_COLOR;
      ctx.fillRect(0, currentY, width, 1);
      if (bandH > 2) {
        ctx.fillStyle = 'rgba(255, 232, 188, 0.14)';
        ctx.fillRect(0, currentY + 1, width, 1);
      }
    }

    // Staggered vertical plank joint
    if (width >= 24) {
      const jointX = Math.floor(((bandIdx * 37 + seed) % (width - 16)) + 8);
      ctx.fillStyle = OAK_SEAM_COLOR;
      ctx.fillRect(jointX, currentY, 1, bandH);
    }

    // Subtle deterministic horizontal oak pixel grain
    for (let y = currentY + (bandIdx > 0 ? 1 : 0); y < currentY + bandH; y++) {
      for (let x = 0; x < width; x++) {
        const n = rng();
        if (n < 0.065) {
          ctx.fillStyle = 'rgba(107, 78, 41, 0.28)';
          const streakLen = x + 1 < width && rng() < 0.45 ? 2 : 1;
          ctx.fillRect(x, y, streakLen, 1);
          if (streakLen === 2) x++;
        } else if (n > 0.945) {
          ctx.fillStyle = 'rgba(232, 200, 146, 0.22)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    currentY += bandH;
  }

  // 1px warm bevel highlight on top/left and dark oak shadow edge on bottom/right
  ctx.fillStyle = OAK_BEVEL_HIGHLIGHT;
  ctx.fillRect(0, 0, width, 1);
  ctx.fillRect(0, 0, 1, height - 1);

  ctx.fillStyle = OAK_BEVEL_SHADOW;
  ctx.fillRect(0, height - 1, width, 1);
  ctx.fillRect(width - 1, 1, 1, height - 1);
}

function createNearestCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.anisotropy = 8;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createOakSideTexture(): THREE.CanvasTexture {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    paintOakPlankSurface(ctx, size, size, [6, 6, 6, 6], 88421);
  }
  return createNearestCanvasTexture(canvas);
}

function createOakPostTexture(): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    const rng = mulberry32(49103);
    ctx.fillStyle = OAK_POST_COLOR;
    ctx.fillRect(0, 0, size, size);

    for (let x = 0; x < size; x++) {
      if (x % 4 === 0) {
        ctx.fillStyle = 'rgba(107, 78, 41, 0.25)';
        ctx.fillRect(x, 0, 1, size);
      }
      for (let y = 0; y < size; y++) {
        const n = rng();
        if (n < 0.14) {
          ctx.fillStyle = 'rgba(107, 78, 41, 0.30)';
          ctx.fillRect(x, y, 1, 1);
        } else if (n > 0.88) {
          ctx.fillStyle = 'rgba(196, 158, 100, 0.24)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    ctx.fillStyle = '#a07b47';
    ctx.fillRect(0, 0, size, 1);
    ctx.fillRect(0, 0, 1, size - 1);
    ctx.fillStyle = OAK_BEVEL_SHADOW;
    ctx.fillRect(0, size - 1, size, 1);
    ctx.fillRect(size - 1, 1, 1, size - 1);
  }
  return createNearestCanvasTexture(canvas);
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

    paintOakPlankSurface(ctx, gridWidth, gridHeight, OAK_PLANK_BANDS, spec.seed);

    // Choose largest integer pixel scale with clean margin inside the oak bevel
    const rawTextWidth = measurePixelTextWidth(spec.label);
    const maxW = gridWidth - 12;
    const maxH = gridHeight - 10;
    let scale = 1;
    for (let s = 4; s >= 1; s--) {
      if (rawTextWidth * s + 1 <= maxW && GLYPH_HEIGHT * s + 1 <= maxH) {
        scale = s;
        break;
      }
    }

    const textX = Math.floor((gridWidth - (rawTextWidth * scale + 1)) / 2);
    const textY = Math.floor((gridHeight - (GLYPH_HEIGHT * scale + 1)) / 2);

    // Subtle crisp 1px warm engraved highlight edge, then classic dark Minecraft oak ink
    drawPixelTextPass(ctx, spec.label, textX + 1, textY + 1, scale, OAK_TEXT_HIGHLIGHT);
    drawPixelTextPass(ctx, spec.label, textX, textY, scale, OAK_INK_COLOR);
  }

  return createNearestCanvasTexture(canvas);
}

const noopRaycast = (): void => {};

export function createMinecraftBuildingSigns(
  transforms: Record<BuildingId, BuildingSignTransform>,
  voxelSize: number,
  anchors?: Partial<Record<BuildingId, BuildingSignAnchorOverride>>
): MinecraftSignsHandle {
  const S = voxelSize;
  const group = new THREE.Group();
  group.name = 'MinecraftBuildingSigns';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.CanvasTexture[] = [];
  const frontMaterials: THREE.MeshLambertMaterial[] = [];
  const sideMaterials: THREE.MeshLambertMaterial[] = [];

  const sharedOakSideTex = createOakSideTexture();
  const sharedOakPostTex = createOakPostTexture();
  textures.push(sharedOakSideTex, sharedOakPostTex);

  const postMat = new THREE.MeshLambertMaterial({
    map: sharedOakPostTex,
  });
  materials.push(postMat);

  const bracketGeo = new THREE.BoxGeometry(0.30 * S, 0.34 * S, 0.34 * S);
  geometries.push(bracketGeo);

  const boardHeight = SIGN_HEIGHT_VOXELS * S;
  const boardDepth = SIGN_DEPTH_VOXELS * S;
  let currentEmissive = MOOD_EMISSIVE.day;

  const sideMat = new THREE.MeshLambertMaterial({
    map: sharedOakSideTex,
    emissiveMap: sharedOakSideTex,
    emissive: new THREE.Color(0xffe4b5),
    emissiveIntensity: currentEmissive * 0.75,
  });
  materials.push(sideMat);
  sideMaterials.push(sideMat);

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
      emissive: new THREE.Color(0xffe4b5),
      emissiveIntensity: currentEmissive,
    });
    materials.push(frontMat);
    frontMaterials.push(frontMat);

    const boardMesh = new THREE.Mesh(boardGeo, [
      sideMat,
      sideMat,
      sideMat,
      sideMat,
      frontMat,
      sideMat,
    ]);
    boardMesh.castShadow = true;
    boardMesh.receiveShadow = true;
    boardMesh.raycast = noopRaycast;
    signGroup.add(boardMesh);

    // Two blocky oak-wood mounting posts/brackets bridging into the building facade
    const bracketX = boardWidth * 0.28;
    const bracketY = 0.14 * S;
    const bracketZ = -0.22 * S;
    for (const dir of [-1, 1]) {
      const bracket = new THREE.Mesh(bracketGeo, postMat);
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
    for (let i = 0; i < sideMaterials.length; i++) {
      sideMaterials[i].emissiveIntensity = currentEmissive * 0.75;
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
