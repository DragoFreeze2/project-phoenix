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
const CANVAS_WIDTH = 512;
const CANVAS_HEIGHT = 128;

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

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function createFrameTexture(): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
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
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const rng = mulberry32(spec.seed);
    const boardAspect = spec.widthVoxels / SIGN_HEIGHT_VOXELS;
    const texAspect = CANVAS_WIDTH / CANVAS_HEIGHT;
    const xScale = texAspect / boardAspect;

    // Base dark obsidian/wood plaque fill
    ctx.fillStyle = spec.boardColor;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Subtle pixel-block wood/stone grain
    const cellSize = 8;
    for (let y = 0; y < CANVAS_HEIGHT; y += cellSize) {
      if (y % 32 === 0) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.fillRect(0, y, CANVAS_WIDTH, 2);
      } else if (y % 16 === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.fillRect(0, y, CANVAS_WIDTH, 2);
      }
      for (let x = 0; x < CANVAS_WIDTH; x += cellSize) {
        const r = rng();
        if (r < 0.24) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
          ctx.fillRect(x, y, cellSize, cellSize);
        } else if (r > 0.82) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
          ctx.fillRect(x, y, cellSize, cellSize);
        }
      }
    }

    // Subtle top/bottom bevel shading
    const bevelGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    bevelGrad.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
    bevelGrad.addColorStop(0.25, 'rgba(255, 255, 255, 0.0)');
    bevelGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0.0)');
    bevelGrad.addColorStop(1, 'rgba(0, 0, 0, 0.26)');
    ctx.fillStyle = bevelGrad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Pixel-style double border (compensated horizontally for mesh aspect ratio)
    const outerPadY = 6;
    const outerThickY = 5;
    const outerPadX = Math.round(outerPadY * xScale);
    const outerThickX = Math.round(outerThickY * xScale);

    ctx.fillStyle = spec.borderColor;
    // Outer border: top, bottom, left, right
    ctx.fillRect(outerPadX, outerPadY, CANVAS_WIDTH - outerPadX * 2, outerThickY);
    ctx.fillRect(
      outerPadX,
      CANVAS_HEIGHT - outerPadY - outerThickY,
      CANVAS_WIDTH - outerPadX * 2,
      outerThickY
    );
    ctx.fillRect(outerPadX, outerPadY, outerThickX, CANVAS_HEIGHT - outerPadY * 2);
    ctx.fillRect(
      CANVAS_WIDTH - outerPadX - outerThickX,
      outerPadY,
      outerThickX,
      CANVAS_HEIGHT - outerPadY * 2
    );

    // Inner hairline pixel border
    const innerPadY = 16;
    const innerThickY = 2;
    const innerPadX = Math.round(innerPadY * xScale);
    const innerThickX = Math.max(2, Math.round(innerThickY * xScale));

    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = spec.borderColor;
    ctx.fillRect(innerPadX, innerPadY, CANVAS_WIDTH - innerPadX * 2, innerThickY);
    ctx.fillRect(
      innerPadX,
      CANVAS_HEIGHT - innerPadY - innerThickY,
      CANVAS_WIDTH - innerPadX * 2,
      innerThickY
    );
    ctx.fillRect(innerPadX, innerPadY, innerThickX, CANVAS_HEIGHT - innerPadY * 2);
    ctx.fillRect(
      CANVAS_WIDTH - innerPadX - innerThickX,
      innerPadY,
      innerThickX,
      CANVAS_HEIGHT - innerPadY * 2
    );

    // 4 pixel corner rivets inside inner border
    const rivetW = Math.round(5 * xScale);
    const rivetH = 5;
    const rivetOffY = innerPadY + innerThickY + 3;
    const rivetOffX = innerPadX + innerThickX + Math.round(3 * xScale);
    ctx.globalAlpha = 0.92;
    ctx.fillRect(rivetOffX, rivetOffY, rivetW, rivetH);
    ctx.fillRect(CANVAS_WIDTH - rivetOffX - rivetW, rivetOffY, rivetW, rivetH);
    ctx.fillRect(rivetOffX, CANVAS_HEIGHT - rivetOffY - rivetH, rivetW, rivetH);
    ctx.fillRect(
      CANVAS_WIDTH - rivetOffX - rivetW,
      CANVAS_HEIGHT - rivetOffY - rivetH,
      rivetW,
      rivetH
    );
    ctx.restore();

    // Bold crisp monospace/blocky uppercase title with high-contrast drop shadow
    ctx.save();
    ctx.translate(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 2);
    ctx.scale(xScale, 1);

    const fontStack =
      '"Courier New", "Lucida Console", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    let fontSize = 56;
    ctx.font = `900 ${fontSize}px ${fontStack}`;
    const maxTextWidth = (CANVAS_WIDTH - (innerPadX + innerThickX + 18 * xScale) * 2) / xScale;
    const measured = ctx.measureText(spec.label).width;
    if (measured > maxTextWidth && measured > 0) {
      fontSize = Math.floor(fontSize * (maxTextWidth / measured));
      ctx.font = `900 ${fontSize}px ${fontStack}`;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Deep pixel drop shadow + dark outline for crisp legibility at any distance
    ctx.fillStyle = '#04060a';
    ctx.fillText(spec.label, 3.5, 4);

    ctx.lineWidth = 4;
    ctx.strokeStyle = '#04060a';
    ctx.lineJoin = 'round';
    ctx.strokeText(spec.label, 0, 0);

    // Main bright foreground text
    ctx.fillStyle = spec.textColor;
    ctx.fillText(spec.label, 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const noopRaycast = (): void => {};

export function createMinecraftBuildingSigns(
  transforms: Record<BuildingId, BuildingSignTransform>,
  voxelSize: number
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
    const signGroup = new THREE.Group();
    signGroup.name = `MinecraftSign_${spec.id}`;

    const rx = spec.lx * t.cos + spec.lz * t.sin;
    const rz = -spec.lx * t.sin + spec.lz * t.cos;
    signGroup.position.set(
      (t.offsetX + rx) * S,
      (t.offsetY + spec.ly) * S,
      (t.offsetZ + rz) * S
    );
    signGroup.rotation.y = t.steps * (Math.PI / 2);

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
