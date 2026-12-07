import * as THREE from 'three';
import type { BuildingId } from '../types/phoenix';
import { BUILDING_LAYOUT, type BuildingPlacement } from './environment';
import { createMinecraftTextures, type MinecraftTextures } from './minecraftTextures';
import { createMinecraftBuildingSigns } from './minecraftSigns';
import {
  createMinecraftPhoenixMob,
  type MinecraftPhoenixMobHandle,
  type PhoenixRideState,
} from './minecraftPhoenixMob';

export type { PhoenixRideState };
import {
  VoxelBatch,
  BUILDING_VOXEL_BUILDERS,
  BUILDING_SIGN_ANCHORS,
  ESF_CHIMNEY_LOCAL,
} from './minecraftBuildings';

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
  phoenixMob: MinecraftPhoenixMobHandle;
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
    reducedMotion: boolean,
    phoenixPower?: number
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

export const MC_GRID_OFFSETS: Record<BuildingId, [number, number, number]> = {
  townhall: [0, 1, 0],
  masjid: [33, 0, -33],
  restaurant: [33, 0, 33],
  dojo: [-33, 0, 33],
  gym: [-33, 0, -33],
  university: [0, 0, -45],
  neural: [-45, 0, 0],
};

const MC_GRID_STEPS: Record<BuildingId, number> = {
  townhall: 0,    // faces +Z (South, toward front pier)
  gym: 0,         // NW corner -> local (+X, +Z) faces SE toward Town Hall
  dojo: 1,        // SW corner -> local (+X, +Z) faces NE toward Town Hall
  restaurant: 2,  // SE corner -> local (+X, +Z) faces NW toward Town Hall
  masjid: 3,      // NE corner -> local (+X, +Z) faces SW toward Town Hall
  university: 0,  // North axial crown -> faces +Z (South) straight toward Town Hall HQ
  neural: 1,      // West axial landmark -> local +Z rotates to +X (East) straight toward Town Hall HQ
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
  blockLightStrength: number;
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
    blockLightStrength: 0.34,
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
    glowIntensity: 1.45,
    blockLightStrength: 0.58,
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
    glowIntensity: 1.85,
    blockLightStrength: 0.88,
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

  float oceanHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float oceanNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = oceanHash(i);
    float b = oceanHash(i + vec2(1.0, 0.0));
    float c = oceanHash(i + vec2(0.0, 1.0));
    float d = oceanHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float oceanFbm(vec2 p, float t) {
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    float sum = 0.0;
    vec2 p1 = p * 1.0 + vec2(t * 0.28, -t * 0.19);
    sum += (oceanNoise(p1) - 0.5) * 0.56;
    vec2 p2 = (rot * p) * 2.13 + vec2(-t * 0.34, t * 0.25);
    sum += (oceanNoise(p2) - 0.5) * 0.28;
    vec2 p3 = (rot * (rot * p)) * 4.47 + vec2(t * 0.41, t * 0.31);
    sum += (oceanNoise(p3) - 0.5) * 0.16;
    return sum;
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float distFromCenter = length(p);
    vec3 viewVec = cameraPosition - vWorldPos;
    float camDist = length(viewVec);
    vec3 V = viewVec / max(camDist, 0.0001);

    float rippleAtten = smoothstep(140.0, 18.0, camDist);

    // Organic non-repeating 3-octave rotated FBM height field + finite-difference normal
    vec2 fp = p * 0.36;
    float h0 = oceanFbm(fp, uTime);
    float eps = 0.08;
    float hx = oceanFbm(fp + vec2(eps, 0.0), uTime);
    float hz = oceanFbm(fp + vec2(0.0, eps), uTime);
    float dHdx = ((hx - h0) / eps) * 0.11 * rippleAtten;
    float dHdz = ((hz - h0) / eps) * 0.11 * rippleAtten;
    vec3 N = normalize(vec3(-dHdx, 1.0, -dHdz));
    float waveHeight = h0 * 0.18;

    // Close-up Minecraft water texture smoothly faded out into open FBM ocean at distance
    vec2 waterUv = vWorldPos.xz * 0.18 + vec2(uTime * 0.055, uTime * 0.032) + N.xz * 0.32;
    vec3 texSample = texture2D(uWaterTex, waterUv).rgb;
    float texDetail = clamp(dot(texSample, vec3(0.30, 0.59, 0.11)) * 1.55, 0.58, 1.42);
    float texFade = 1.0 - smoothstep(14.0, 42.0, camDist);

    float shallowMask = 1.0 - smoothstep(uIslandRadius - 0.6, uIslandRadius + 16.5, distFromCenter);
    vec3 depthCol = mix(uDeepColor, uShallowColor, shallowMask);
    float moodLuma = clamp(max(uShallowColor.r, max(uShallowColor.g, uShallowColor.b)) * 1.45, 0.18, 1.2);
    vec3 texWater = mix(depthCol * texDetail, texSample * moodLuma, 0.34);
    vec3 openOcean = depthCol * (0.94 + h0 * 0.14);
    vec3 waterBase = mix(openOcean, texWater, texFade);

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

    // Soft cyan-white shoreline foam shimmer dynamically tracking uIslandRadius
    float shoreBand = smoothstep(uIslandRadius - 0.55, uIslandRadius + 0.05, distFromCenter) * (1.0 - smoothstep(uIslandRadius + 0.25, uIslandRadius + 1.25, distFromCenter));
    float foamWave = 0.5 + 0.5 * sin(distFromCenter * 8.5 - uTime * 2.4 + waveHeight * 24.0);
    float foamMask = shoreBand * smoothstep(0.26, 0.84, foamWave);
    vec3 foamCol = mix(vec3(0.76, 0.97, 1.0), uSkyHorizon, 0.35);
    col = mix(col, foamCol, foamMask * 0.54);

    // Smooth endless-ocean horizon fog blend into uSkyHorizon
    float distFog = smoothstep(150.0, 560.0, camDist);
    float radialFog = smoothstep(260.0, 640.0, distFromCenter);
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

function attachBlockLightShader(
  mat: THREE.MeshLambertMaterial,
  uStrength: { value: number },
  uLightVol: { value: THREE.Data3DTexture }
): void {
  const prevCacheKey =
    mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey
      ? mat.customProgramCacheKey.bind(mat)
      : null;
  mat.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return base ? `${base}|phoenix-mc-blocklight-v3` : 'phoenix-mc-blocklight-v3';
  };

  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) {
      prevOnBeforeCompile.call(mat, shader, renderer);
    }
    shader.uniforms.uBlockLightStrength = uStrength;
    shader.uniforms.uLightVol = uLightVol;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vBlockWorldPos;
varying vec3 vBlockWorldNormal;`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vec4 mcBlockWorldPos = vec4(transformed, 1.0);
vec3 mcBlockWorldNorm = normal;
#ifdef USE_INSTANCING
  mcBlockWorldPos = instanceMatrix * mcBlockWorldPos;
  mcBlockWorldNorm = mat3(instanceMatrix) * mcBlockWorldNorm;
#endif
mcBlockWorldPos = modelMatrix * mcBlockWorldPos;
vBlockWorldPos = mcBlockWorldPos.xyz;
vBlockWorldNormal = normalize(mat3(modelMatrix) * mcBlockWorldNorm);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler3D uLightVol;
uniform float uBlockLightStrength;
varying vec3 vBlockWorldPos;
varying vec3 vBlockWorldNormal;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
vec3 lightSamplePos = vBlockWorldPos + normalize(vBlockWorldNormal) * (0.48 * 0.45);
vec3 lightUvw = vec3(
  (lightSamplePos.x / 0.45 + 64.5) / 128.0,
  (lightSamplePos.y / 0.45 + 4.0) / 32.0,
  (lightSamplePos.z / 0.45 + 64.5) / 128.0
);
float inVol = step(0.0, lightUvw.x) * step(lightUvw.x, 1.0)
            * step(0.0, lightUvw.y) * step(lightUvw.y, 1.0)
            * step(0.0, lightUvw.z) * step(lightUvw.z, 1.0);
float smoothBlockLight = inVol * texture(uLightVol, clamp(lightUvw, 0.0, 1.0)).r;
totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.30) * smoothBlockLight * uBlockLightStrength;`
      );
  };
}

interface GlassFaceDef {
  nx: number;
  ny: number;
  nz: number;
  ux: number;
  uy: number;
  uz: number;
  vx: number;
  vy: number;
  vz: number;
}

const GLASS_FACES: ReadonlyArray<GlassFaceDef> = [
  // +X: U = -Z, V = +Y
  { nx: 1, ny: 0, nz: 0, ux: 0, uy: 0, uz: -1, vx: 0, vy: 1, vz: 0 },
  // -X: U = +Z, V = +Y
  { nx: -1, ny: 0, nz: 0, ux: 0, uy: 0, uz: 1, vx: 0, vy: 1, vz: 0 },
  // +Y: U = +X, V = -Z
  { nx: 0, ny: 1, nz: 0, ux: 1, uy: 0, uz: 0, vx: 0, vy: 0, vz: -1 },
  // -Y: U = +X, V = +Z
  { nx: 0, ny: -1, nz: 0, ux: 1, uy: 0, uz: 0, vx: 0, vy: 0, vz: 1 },
  // +Z: U = +X, V = +Y
  { nx: 0, ny: 0, nz: 1, ux: 1, uy: 0, uz: 0, vx: 0, vy: 1, vz: 0 },
  // -Z: U = -X, V = +Y
  { nx: 0, ny: 0, nz: -1, ux: -1, uy: 0, uz: 0, vx: 0, vy: 1, vz: 0 },
];

function attachConnectedGlassShader(mat: THREE.MeshLambertMaterial): void {
  const prevCacheKey =
    mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey
      ? mat.customProgramCacheKey.bind(mat)
      : null;
  mat.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return base ? `${base}|phoenix-mc-connected-glass-v2` : 'phoenix-mc-connected-glass-v2';
  };

  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) {
      prevOnBeforeCompile.call(mat, shader, renderer);
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aGlassEdge;
varying vec4 vGlassEdge;
varying vec2 vGlassUv;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
vGlassEdge = aGlassEdge;
vGlassUv = uv;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vGlassEdge;
varying vec2 vGlassUv;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float edge = 1.0 / 16.0;
bool onBorder = (vGlassEdge.x > 0.5 && vGlassUv.x < edge) ||
                (vGlassEdge.y > 0.5 && vGlassUv.x > 1.0 - edge) ||
                (vGlassEdge.z > 0.5 && vGlassUv.y < edge) ||
                (vGlassEdge.w > 0.5 && vGlassUv.y > 1.0 - edge);
if (onBorder) {
  diffuseColor = vec4(0.92, 0.97, 1.0, 0.88);
} else {
  vec2 px = floor(clamp(vGlassUv, 0.0, 0.9999) * 16.0);
  bool hasLeft = vGlassEdge.x > 0.5;
  bool hasRight = vGlassEdge.y > 0.5;
  bool hasBottom = vGlassEdge.z > 0.5;
  bool hasTop = vGlassEdge.w > 0.5;

  // Classic Minecraft outer-corner diagonal glints
  bool tlGlint = hasLeft && hasTop && (
    (px.x == 3.0 && px.y == 10.0) ||
    (px.x == 4.0 && px.y == 11.0) ||
    (px.x == 5.0 && px.y == 12.0) ||
    (px.x == 4.0 && px.y == 10.0) ||
    (px.x == 5.0 && px.y == 11.0)
  );
  bool brGlint = hasRight && hasBottom && (
    (px.x == 10.0 && px.y == 3.0) ||
    (px.x == 11.0 && px.y == 4.0) ||
    (px.x == 12.0 && px.y == 5.0)
  );

  // Subtle staggered Minecraft diagonal pixel reflection marks across interior panes
  vec3 gCell = floor(vBlockWorldPos / 0.45 + 0.01);
  float cellHash = fract(sin(dot(gCell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  bool streakA = cellHash < 0.36 && (
    (px.x == 3.0 && px.y == 9.0) ||
    (px.x == 4.0 && px.y == 10.0) ||
    (px.x == 5.0 && px.y == 11.0) ||
    (px.x == 6.0 && px.y == 12.0) ||
    (px.x == 5.0 && px.y == 10.0)
  );
  bool streakB = cellHash >= 0.36 && cellHash < 0.68 && (
    (px.x == 9.0 && px.y == 4.0) ||
    (px.x == 10.0 && px.y == 5.0) ||
    (px.x == 11.0 && px.y == 6.0)
  );
  bool streakC = cellHash >= 0.68 && cellHash < 0.86 && (
    (px.x == 6.0 && px.y == 6.0) ||
    (px.x == 7.0 && px.y == 7.0) ||
    (px.x == 8.0 && px.y == 8.0)
  );

  // Subtle Fresnel sky reflection sheen across the connected pane
  vec3 gViewDir = normalize(cameraPosition - vBlockWorldPos);
  float gFresnel = pow(clamp(1.0 - abs(dot(normalize(vBlockWorldNormal), gViewDir)), 0.0, 1.0), 2.4);

  if (tlGlint || brGlint) {
    diffuseColor = vec4(0.97, 0.99, 1.0, 0.74);
  } else if (streakA || streakB || streakC) {
    diffuseColor = vec4(0.95, 0.98, 1.0, 0.56 + gFresnel * 0.18);
  } else {
    diffuseColor = vec4(mix(vec3(0.82, 0.93, 0.99), vec3(0.95, 0.99, 1.0), gFresnel * 0.65), 0.22 + gFresnel * 0.24);
  }
}`
      );
  };
}

/**
 * Enriches each walkable building's interior voxel layout with signature furnishings,
 * warm interior lighting, and floor patterns while guaranteeing wide, unobstructed
 * doorways (3+ blocks wide, 4+ blocks tall) and flush walkable floors.
 */
function enrichBuildingInterior(id: BuildingId, batch: VoxelBatch): void {
  switch (id) {
    case 'townhall': {
      // Grand central Phoenix Strategy Table surrounding the flush beacon shaft (0, y, 0)
      // Keeps (0, y, 0) 100% open for the sky beam and leaves 7-block-wide walkable corridors on all sides.
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          batch.set('obsidian', sx, 0, sz);
          batch.set('goldBlock', sx, 1, sz);
        }
      }
      for (const [tx, tz] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        batch.set('goldBlock', tx, 0, tz);
        batch.set('glass', tx, 1, tz);
      }
      // Four corner command council seats around the strategy table
      for (const sx of [-3, 3]) {
        for (const sz of [-3, 3]) {
          batch.set('darkOakPlanks', sx, 0, sz);
        }
      }

      // Regal crimson & gold Phoenix wall banners flanking all 4 grand portals + warm wall sconces
      for (const wall of [-8, 8]) {
        for (const offset of [-3, 3]) {
          // Along X = ±8 walls
          batch.set('goldBlock', wall, 2, offset);
          batch.set('netherBrick', wall, 3, offset);
          batch.set('netherBrick', wall, 4, offset);
          batch.set('goldBlock', wall, 5, offset);
          batch.set('glowstone', wall, 6, offset);
          // Along Z = ±8 walls
          batch.set('goldBlock', offset, 2, wall);
          batch.set('netherBrick', offset, 3, wall);
          batch.set('netherBrick', offset, 4, wall);
          batch.set('goldBlock', offset, 5, wall);
          batch.set('glowstone', offset, 6, wall);
        }
        for (const sOffset of [-6, 6]) {
          batch.set('obsidian', wall, 2, sOffset);
          batch.set('glowstone', wall, 3, sOffset);
          batch.set('obsidian', sOffset, 2, wall);
          batch.set('glowstone', sOffset, 3, wall);
        }
      }

      // Inner lower glowing chandelier tier above the Phoenix Strategy Table (gy = 7..8)
      for (const [cx, cz] of [
        [-2, 0],
        [2, 0],
        [0, -2],
        [0, 2],
      ]) {
        batch.set('goldBlock', cx, 8, cz);
        batch.set('glowstone', cx, 7, cz);
      }
      break;
    }

    case 'masjid': {
      // Rich woven crimson & gold interior prayer hall carpet with Qibla saf rows (gy = -1)
      for (let z = -8; z <= 8; z++) {
        for (let x = -8; x <= 8; x++) {
          const sum = x + z;
          if (sum > 9) continue;
          const isOuterBorder = x === -8 || z === -8 || x === 8 || z === 8 || sum === 9;
          const isCarpetTrim = x === -7 || z === -7 || x === 7 || z === 7 || sum === 8;
          if (isOuterBorder) {
            batch.set('quartz', x, -1, z);
          } else if (isCarpetTrim) {
            batch.set(sum % 2 === 0 ? 'goldBlock' : 'sandstone', x, -1, z);
          } else if (sum === -5 || sum === -1 || sum === 3 || sum === 7) {
            // Qibla prayer-row divider lines facing (-9, -9)
            batch.set(x === z ? 'goldBlock' : 'quartz', x, -1, z);
          } else if (Math.abs(x) + Math.abs(z) <= 2) {
            // Central woven medallion under the dome
            batch.set(x === 0 && z === 0 ? 'goldBlock' : 'sandstone', x, -1, z);
          } else {
            batch.set('netherBrick', x, -1, z);
          }
        }
      }

      // Enhanced Qibla Mihrab niche framing at (-9, -9) with warm inner glow
      for (let y = 0; y <= 6; y++) {
        const frameMat = y === 0 || y === 6 ? 'goldBlock' : 'quartz';
        batch.set(frameMat, -9, y, -7);
        batch.set(frameMat, -7, y, -9);
      }
      batch.set('glowstone', -9, 2, -9);
      batch.set('glowstone', -9, 4, -9);
      batch.set('goldBlock', -8, 5, -9);
      batch.set('goldBlock', -9, 5, -8);

      // Clean 4-step ascending Minbar pulpit beside Mihrab (-4..-7, gy, -8)
      batch.set('oakPlanks', -4, 0, -8);
      batch.set('oakPlanks', -5, 0, -8);
      batch.set('oakPlanks', -5, 1, -8);
      batch.set('darkOakPlanks', -6, 0, -8);
      batch.set('darkOakPlanks', -6, 1, -8);
      batch.set('oakPlanks', -6, 2, -8);
      batch.set('darkOakPlanks', -7, 0, -8);
      batch.set('darkOakPlanks', -7, 1, -8);
      batch.set('darkOakPlanks', -7, 2, -8);
      batch.set('goldBlock', -7, 3, -8);
      batch.set('glowstone', -7, 4, -8);

      // Warm interior column lanterns & lower chandelier tier for serene illumination
      for (const [lx, lz] of [
        [-4, -3],
        [-3, -4],
        [4, 0],
        [0, 4],
        [-5, 3],
        [3, -5],
      ]) {
        batch.set('glowstone', lx, 4, lz);
      }
      for (const [cx, cz] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        batch.set('glowstone', cx, 5, cz);
      }
      break;
    }

    case 'gym': {
      // Rubberized dark floor lifting-platform inlays & gold boxing ring corner accents (gy = -1)
      for (let z = 0; z <= 6; z++) {
        if (z === 3) continue;
        batch.set('ironBlock', -7, -1, z);
        batch.set('obsidian', -6, -1, z);
        batch.set('obsidian', -5, -1, z);
      }
      for (let x = 0; x <= 2; x++) {
        batch.set('ironBlock', x, -1, -7);
      }

      // Upgraded Squat / Bench Press silhouettes with barbell shafts + padded crimson benches
      // Rack 1 (-X wall, gz = 0..2)
      batch.set('ironBlock', -8, 2, 1);
      batch.set('obsidian', -7, 2, 0);
      batch.set('obsidian', -7, 2, 2);
      batch.set('netherBrick', -6, 0, 1);
      batch.set('netherBrick', -5, 0, 1);
      // Rack 2 (-X wall, gz = 4..6)
      batch.set('ironBlock', -8, 2, 5);
      batch.set('obsidian', -7, 2, 4);
      batch.set('obsidian', -7, 2, 6);
      batch.set('netherBrick', -6, 0, 5);
      batch.set('netherBrick', -5, 0, 5);
      // Rack 3 (-Z wall, gx = 0..2)
      batch.set('ironBlock', 1, 2, -8);
      batch.set('obsidian', 0, 2, -7);
      batch.set('obsidian', 2, 2, -7);
      batch.set('netherBrick', 1, 0, -6);
      batch.set('netherBrick', 1, 0, -5);

      // Extended Dumbbell Rack along -Z wall (gx = 3..7, gz = -8) with overhead light bar
      for (let x = 3; x <= 7; x++) {
        batch.set('ironBlock', x, 0, -8);
        batch.set(x % 2 === 0 ? 'obsidian' : 'goldBlock', x, 1, -8);
      }
      batch.set('glowstone', 4, 4, -8);
      batch.set('glowstone', 5, 4, -8);
      batch.set('glowstone', 6, 4, -8);

      // Bright parallel overhead glowstone skylight strips across the gym ceiling (gy = 8)
      for (const sx of [-5, 0, 4]) {
        for (let z = -7; z <= 5; z++) {
          if (sx + z <= 8) {
            batch.set('glowstone', sx, 8, z);
          }
        }
      }
      break;
    }

    case 'university': {
      // Flush academic stage dais inlay (gy = -1) & professor lectern desk lamp
      for (let z = -7; z <= -5; z++) {
        for (let x = -3; x <= 3; x++) {
          batch.set(Math.abs(x) === 3 || z === -5 ? 'goldBlock' : 'quartz', x, -1, z);
        }
      }
      batch.set('darkOakPlanks', -2, 0, -6);
      batch.set('glowstone', -2, 1, -6);

      // Smartboard wall gold trim & overhead wash lights
      for (let x = -3; x <= 3; x++) {
        batch.set(Math.abs(x) === 2 ? 'glowstone' : 'goldBlock', x, 4, -8);
      }
      batch.set('glowstone', -3, 5, -7);
      batch.set('glowstone', 0, 5, -7);
      batch.set('glowstone', 3, 5, -7);

      // Additional rear tiered lecture hall desk row (gz = 3, flanking center aisle gx = -2..2)
      for (const side of [-1, 1]) {
        for (let dx = 3; dx <= 5; dx++) {
          const bx = side * dx;
          batch.set('darkOakPlanks', bx, 0, 3);
          batch.set('oakPlanks', bx, 1, 3);
        }
      }
      // Subtle recessed floor aisle lights along center walkway
      for (const az of [-4, -1, 2, 5]) {
        batch.set('glowstone', -2, -1, az);
        batch.set('glowstone', 2, -1, az);
      }

      // Warm suspended ceiling lamps over the lecture hall tiers
      for (const [lx, lz] of [
        [-4, -3],
        [4, -3],
        [-4, 2],
        [4, 2],
      ]) {
        batch.set('ironBlock', lx, 9, lz);
        batch.set('ironBlock', lx, 8, lz);
        batch.set('glowstone', lx, 7, lz);
      }
      break;
    }

    case 'dojo': {
      // Traditional Tatami Mat center arena with crimson sparring border & gold crest (gy = -1)
      for (let z = -4; z <= 4; z++) {
        for (let x = -4; x <= 4; x++) {
          if (x + z > 6) continue;
          const ring = Math.max(Math.abs(x), Math.abs(z));
          if (x === 0 && z === 0) {
            batch.set('goldBlock', x, -1, z);
          } else if (ring === 3) {
            batch.set('netherBrick', x, -1, z);
          } else if (ring === 4) {
            batch.set('darkOakPlanks', x, -1, z);
          } else {
            batch.set((x + z) % 2 === 0 ? 'sandstone' : 'oakPlanks', x, -1, z);
          }
        }
      }

      // Red & wood trim interior pillars tucked cleanly along the inner walls
      for (const [px, pz] of [
        [-5, 2],
        [2, -5],
        [-5, -2],
        [-2, -5],
      ]) {
        batch.set('oakLog', px, 0, pz);
        batch.set('netherBrick', px, 1, pz);
        batch.set('oakLog', px, 2, pz);
        batch.set('netherBrick', px, 3, pz);
        batch.set('goldBlock', px, 4, pz);
      }

      // Wooden training dummy along -X back wall (gx = -5, gz = 0)
      batch.set('oakLog', -5, 0, 0);
      batch.set('oakLog', -5, 1, 0);
      batch.set('goldBlock', -5, 2, 0);
      batch.set('oakPlanks', -5, 1, -1);
      batch.set('oakPlanks', -5, 1, 1);

      // Martial-arts weapon rack along -Z back wall (gz = -5, gx = -1..1)
      for (let x = -1; x <= 1; x++) {
        batch.set('darkOakPlanks', x, 0, -5);
        batch.set('ironBlock', x, 1, -5);
      }
      batch.set('netherBrick', 0, 2, -5);
      batch.set('goldBlock', 0, 3, -5);

      // Warm overhead paper-lantern lighting around the tatami arena
      for (const [lx, lz] of [
        [-3, 1],
        [1, -3],
        [3, -1],
        [-1, 3],
        [-3, -3],
      ]) {
        batch.set('glowstone', lx, 5, lz);
      }
      break;
    }

    case 'restaurant': {
      // Warm glowing BBQ grill counter & overhead iron exhaust hood along -X wall
      batch.set('glowstone', -7, 0, -1);
      batch.set('glowstone', -7, 0, 1);
      for (let z = -2; z <= 2; z++) {
        batch.set('ironBlock', -7, 3, z);
      }
      // Cozy bar stools facing the grill counter (leaving center floor wide open)
      for (const sz of [-1, 1, 3]) {
        batch.set('oakLog', -5, 0, sz);
      }
      // Warm amber overhead smokehouse lanterns
      batch.set('glowstone', 2, 5, -1);
      batch.set('glowstone', -2, 5, 2);
      batch.set('glowstone', 0, 5, -4);
      break;
    }

    case 'neural': {
      // Central glass-encased Server / Matrix Pillar connecting floor hub (0, -1, 0) to suspended neural core (0, 6, 0)
      batch.set('obsidian', 0, 0, 0);
      for (let y = 1; y <= 4; y++) {
        batch.set('glass', 0, y, 0);
      }
      batch.set('goldBlock', 0, 5, 0);

      // Recessed perimeter floor glow nodes for crisp futuristic visibility
      for (const sx of [-4, 4]) {
        for (const sz of [-4, 4]) {
          batch.set('glowstone', sx, -1, sz);
        }
      }
      break;
    }
  }
}

export function createMinecraftWorld(
  scene: THREE.Scene,
  shadowMapSize = 2048
): MinecraftWorldHandle {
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
  const uBlockLightStrength = { value: initPalette.blockLightStrength };

  // ---- 3D Smooth Lightmap Volume (128x32x128 hardware-trilinear Data3DTexture) ----
  const LIGHT_VOL_W = 128;
  const LIGHT_VOL_H = 32;
  const LIGHT_VOL_D = 128;
  const LIGHT_MIN_X = -64;
  const LIGHT_MIN_Y = -4;
  const LIGHT_MIN_Z = -64;
  const LIGHT_VOL_SIZE = LIGHT_VOL_W * LIGHT_VOL_H * LIGHT_VOL_D;
  const LIGHT_STRIDE_Y = LIGHT_VOL_W;
  const LIGHT_STRIDE_Z = LIGHT_VOL_W * LIGHT_VOL_H;

  const lightVolData = new Uint8Array(LIGHT_VOL_SIZE);
  const lightRawBuf = new Float32Array(LIGHT_VOL_SIZE);
  const lightVolTex = new THREE.Data3DTexture(lightVolData, LIGHT_VOL_W, LIGHT_VOL_H, LIGHT_VOL_D);
  lightVolTex.format = THREE.RedFormat;
  lightVolTex.type = THREE.UnsignedByteType;
  lightVolTex.minFilter = THREE.LinearFilter;
  lightVolTex.magFilter = THREE.LinearFilter;
  lightVolTex.wrapS = THREE.ClampToEdgeWrapping;
  lightVolTex.wrapT = THREE.ClampToEdgeWrapping;
  lightVolTex.wrapR = THREE.ClampToEdgeWrapping;
  lightVolTex.unpackAlignment = 1;
  lightVolTex.needsUpdate = true;
  const uLightVol = { value: lightVolTex };

  const oceanUniforms = {
    uTime: { value: 0 },
    uWaterTex: { value: textures.water },
    uSunDir: { value: currentOrbDir.clone() },
    uSunColor: { value: oceanSunColor },
    uSkyTop: { value: skyZenith },
    uSkyHorizon: { value: skyHorizon },
    uDeepColor: { value: oceanDeepColor },
    uShallowColor: { value: oceanShallowColor },
    uIslandRadius: { value: 62.0 * S },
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

  const glassMeshMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: textures.glass,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  attachConnectedGlassShader(glassMeshMat);
  attachBlockLightShader(glassMeshMat, uBlockLightStrength, uLightVol);

  const patchedBlockLightMats = new Set<THREE.MeshLambertMaterial>();
  for (const entry of Object.values(blockMaterials)) {
    const mats = Array.isArray(entry) ? entry : [entry];
    for (const mat of mats) {
      if (
        mat instanceof THREE.MeshLambertMaterial &&
        mat !== glowstoneMat &&
        !patchedBlockLightMats.has(mat)
      ) {
        patchedBlockLightMats.add(mat);
        attachBlockLightShader(mat, uBlockLightStrength, uLightVol);
      }
    }
  }

  scene.background = skyColor;
  const fog = new THREE.Fog(fogColor.getHex(), 180, 640);
  scene.fog = fog;

  const skyDomeUniforms = {
    uZenith: { value: skyZenith },
    uHorizon: { value: skyHorizon },
    uSunDir: { value: currentOrbDir.clone() },
    uSunGlowColor: { value: sunGlowColor },
    uSunGlowStrength: { value: initPalette.sunGlowStrength },
  };
  const skyDomeGeo = trackGeo(new THREE.SphereGeometry(680, 24, 16));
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
  sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 110;
  const shadowExtent = 30;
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

  // ---- 3-Block Tall Tiered Voxel Island (radius 62.0), Grand Pier, Wide 45° Royal Avenues, Fountains & Trees ----
  const islandGroup = new THREE.Group();
  islandGroup.name = 'MinecraftIsland';
  root.add(islandGroup);

  const islandBatch = new VoxelBatch();
  const R_PLATEAU = 62.0;
  const R_OUTER_LEDGE = 64.5;

  for (let gz = -66; gz <= 66; gz++) {
    for (let gx = -66; gx <= 66; gx++) {
      // Leave clean water channel under the grand front pier (Math.abs(gx) <= 5 && gz >= 61)
      if (Math.abs(gx) <= 5 && gz >= 61) continue;
      const r = Math.hypot(gx, gz);
      if (r > R_OUTER_LEDGE + 0.4) continue;

      const edgeNoise = ((Math.abs(gx * 7 + gz * 13) % 5) - 2) * 0.22;
      if (r <= R_PLATEAU + edgeNoise * 0.6) {
        islandBatch.set('grass', gx, -1, gz);
        // 60fps surface-only optimization inside r < 57.5; cliff skirt only on perimeter & pier channel bank
        if (r >= 57.5 || (Math.abs(gx) <= 6 && gz >= 60)) {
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

  // Cleanly paved Central Courtyard Plaza around Town Hall (-13..13 at gy = -1)
  for (let gz = -13; gz <= 13; gz++) {
    for (let gx = -13; gx <= 13; gx++) {
      const isBorder = Math.abs(gx) === 13 || Math.abs(gz) === 13;
      islandBatch.set(isBorder ? 'cobblestone' : 'stoneBrick', gx, -1, gz);
    }
  }

  // 4 Wide 5–6 Block 45° Diagonal Royal Avenues from Town Hall courtyard (t = 12..26) to all 4 outer entrances
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    for (let t = 12; t <= 26; t++) {
      for (let o = -2; o <= 2; o++) {
        const mat = Math.abs(o) <= 1 ? 'stoneBrick' : 'cobblestone';
        islandBatch.set(mat, sx * (t + o), -1, sz * (t - o));
        if (o <= 1) {
          islandBatch.set(mat, sx * (t + o + 1), -1, sz * (t - o));
        }
      }
    }
    for (const t of [16, 22]) {
      for (const o of [-3, 3]) {
        const lx = sx * (t + o);
        const lz = sz * (t - o);
        islandBatch.set('oakLog', lx, 0, lz);
        islandBatch.set('glowstone', lx, 1, lz);
      }
    }
  }

  // Cardinal 5-block StoneBrick & Cobblestone Avenue on East side (gx = 13..24)
  for (let t = 13; t <= 24; t++) {
    for (let w = -2; w <= 2; w++) {
      const mat = Math.abs(w) === 2 ? 'cobblestone' : 'stoneBrick';
      islandBatch.set(mat, t, -1, w);
    }
  }

  // Wide West Royal Avenue: 7 blocks wide (gz = -3..3, gx = -34..-13 at gy = -1) connecting Town Hall HQ to Neural Lab
  for (let gx = -34; gx <= -13; gx++) {
    for (let gz = -3; gz <= 3; gz++) {
      islandBatch.set(Math.abs(gz) === 3 ? 'cobblestone' : 'stoneBrick', gx, -1, gz);
    }
  }

  // Wide North Royal Avenue: 7 blocks wide (gx = -3..3, gz = -34..-13 at gy = -1) connecting Town Hall HQ to UKH University
  for (let gz = -34; gz <= -13; gz++) {
    for (let gx = -3; gx <= 3; gx++) {
      islandBatch.set(Math.abs(gx) === 3 ? 'cobblestone' : 'stoneBrick', gx, -1, gz);
    }
  }

  // Fountain plaza aprons (7x7) for 4 clean symmetrical framing fountains (clear of North & West avenues)
  const FOUNTAIN_CENTERS: ReadonlyArray<readonly [number, number]> = [
    [-18, -32],
    [18, -32],
    [-12, 48],
    [12, 48],
  ];
  for (const [fx, fz] of FOUNTAIN_CENTERS) {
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
  // Cobblestone connectors from the South promenade to the two flanking South fountains
  for (const sx of [-1, 1]) {
    for (let gx = 4; gx <= 8; gx++) {
      for (let gz = 47; gz <= 49; gz++) {
        islandBatch.set('cobblestone', sx * gx, -1, gz);
      }
    }
  }

  // South Grand Promenade: 7 blocks wide (gx = -3..3, gz = 12..61 at gy = -1)
  for (let gz = 12; gz <= 61; gz++) {
    for (let gx = -3; gx <= 3; gx++) {
      islandBatch.set(Math.abs(gx) === 3 ? 'cobblestone' : 'stoneBrick', gx, -1, gz);
    }
  }

  // Lantern posts framing North & West Royal Avenues, East avenue & South Grand Promenade
  for (const [lx, lz] of [
    [-4, -17],
    [4, -17],
    [-4, -23],
    [4, -23],
    [-4, -29],
    [4, -29],
    [-17, -4],
    [-17, 4],
    [-23, -4],
    [-23, 4],
    [-29, -4],
    [-29, 4],
    [18, -3],
    [18, 3],
    [-4, 16],
    [4, 16],
    [-4, 24],
    [4, 24],
    [-4, 32],
    [4, 32],
    [-4, 40],
    [4, 40],
    [-4, 56],
    [4, 56],
  ]) {
    islandBatch.set('oakLog', lx, 0, lz);
    islandBatch.set('glowstone', lx, 1, lz);
  }

  // Grand Front Oak Pier / Bridge (gz = 61..78, width 9 blocks gx = -4..4)
  for (let gz = 61; gz <= 78; gz++) {
    for (let gx = -4; gx <= 4; gx++) {
      const isEdge = Math.abs(gx) === 4 || gz === 78;
      islandBatch.set(isEdge ? 'darkOakPlanks' : 'oakPlanks', gx, -1, gz);
    }
  }
  // Pier railings (gx = ±4, gz = 61..78), oakLog pilings dipping into the ocean, and glowstone lantern posts every 5 blocks
  for (const px of [-4, 4]) {
    for (let gz = 61; gz <= 78; gz++) {
      const isPost = (gz - 61) % 5 === 0;
      if (isPost) {
        for (let py = -4; py <= 1; py++) {
          islandBatch.set('oakLog', px, py, gz);
        }
        islandBatch.set('glowstone', px, 2, gz);
      } else {
        islandBatch.set('darkOakPlanks', px, 0, gz);
      }
    }
  }

  // Framing Voxel Water Fountains (clear of all diagonal walkways, central avenues & building footprints)
  for (const [fx, fz] of FOUNTAIN_CENTERS) {
    addCardinalFountain(islandBatch, fx, fz);
  }

  // Classic Minecraft Oak Trees in the outer garden wedges around the expanded R = 62 island
  const oakSpots: [number, number][] = [
    [49, 10],
    [49, -10],
    [-53, 15],
    [-53, -15],
    [14, -49],
    [-14, -49],
    [20, -48],
    [-20, -48],
    [26, 49],
    [49, -22],
    [49, 22],
    [-49, -22],
    [36, 12],
    [36, -12],
    [-41, -17],
  ];
  const isBlockedByNorthAxis = (gx: number, gz: number): boolean =>
    (Math.abs(gx) <= 13 && gz <= -31 && gz >= -58) ||
    (Math.abs(gx) <= 5 && gz <= -11 && gz >= -35);
  const isBlockedByWestAxis = (gx: number, gz: number): boolean =>
    (gx <= -31 && gx >= -58 && Math.abs(gz) <= 13) ||
    (gx <= -11 && gx >= -35 && Math.abs(gz) <= 5);
  for (const [tx, tz] of oakSpots) {
    if (!isBlockedByNorthAxis(tx, tz) && !isBlockedByWestAxis(tx, tz)) {
      addOakTree(islandBatch, tx, tz);
    }
  }

  // 4 Lush Cherry Blossom Trees framing the Dojo (SW: -33, +33)
  addCherryTree(islandBatch, -49, 22);
  addCherryTree(islandBatch, -39, 17);
  addCherryTree(islandBatch, -24, 49);
  addCherryTree(islandBatch, -14, 36);

  // ---- BSL / Complementary Shader Endless Ocean (Subdivided PlaneGeometry + Custom ShaderMaterial) ----
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(1600, 1600, 96, 96));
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
  oceanMesh.frustumCulled = false;
  oceanMesh.castShadow = false;
  oceanMesh.receiveShadow = false;
  oceanMesh.raycast = () => {};
  root.add(oceanMesh);

  // ---- Cardinal Fountain Splash Droplet Pool (4 droplets per fountain) ----
  const SPLASH_COUNT = FOUNTAIN_CENTERS.length * 4;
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

  // ---- Skybox-Locked Square Minecraft Sun, Square Moon & Pixel Stars (distance 560) ----
  const SKYBOX_ORB_DIST = 560;
  const noopOrbRaycast = (): void => {};

  const sunGroup = new THREE.Group();
  sunGroup.frustumCulled = false;
  sunGroup.renderOrder = -8;
  const sunHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffe46b,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      fog: false,
      depthWrite: false,
    })
  );
  const sunOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffdf6e,
      side: THREE.DoubleSide,
      fog: false,
      depthWrite: false,
    })
  );
  const sunInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfffce0,
      side: THREE.DoubleSide,
      fog: false,
      depthWrite: false,
    })
  );
  const sunHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(112, 112)), sunHaloMat);
  const sunOuter = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(76, 76)), sunOuterMat);
  const sunInner = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(66, 66)), sunInnerMat);
  sunOuter.position.z = 0.2;
  sunInner.position.z = 0.4;
  for (const m of [sunHalo, sunOuter, sunInner]) {
    m.frustumCulled = false;
    m.renderOrder = -8;
    m.raycast = noopOrbRaycast;
  }
  sunGroup.add(sunHalo, sunOuter, sunInner);
  sunGroup.position.copy(currentOrbDir).multiplyScalar(SKYBOX_ORB_DIST);
  sunGroup.lookAt(0, 0, 0);
  root.add(sunGroup);

  const moonGroup = new THREE.Group();
  moonGroup.frustumCulled = false;
  moonGroup.renderOrder = -8;
  const moonHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x9ebcff,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      fog: false,
      depthWrite: false,
    })
  );
  const moonOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe6efff,
      side: THREE.DoubleSide,
      fog: false,
      depthWrite: false,
    })
  );
  const moonCraterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xb7c7eb,
      side: THREE.DoubleSide,
      fog: false,
      depthWrite: false,
    })
  );
  const moonHalo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(84, 84)), moonHaloMat);
  const moonOuter = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(50, 50)), moonOuterMat);
  const moonCrater1 = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(14, 14)), moonCraterMat);
  moonOuter.position.z = 0.2;
  moonCrater1.position.set(-8.5, 7.0, 0.4);
  const moonCrater2 = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.5, 9.5)), moonCraterMat);
  moonCrater2.position.set(9.5, -8.0, 0.4);
  for (const m of [moonHalo, moonOuter, moonCrater1, moonCrater2]) {
    m.frustumCulled = false;
    m.renderOrder = -8;
    m.raycast = noopOrbRaycast;
  }
  moonGroup.add(moonHalo, moonOuter, moonCrater1, moonCrater2);
  moonGroup.position.copy(currentOrbDir).multiplyScalar(SKYBOX_ORB_DIST);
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
    const rad = SKYBOX_ORB_DIST;
    starPositions[i * 3] = rad * Math.cos(elev) * Math.cos(theta);
    starPositions[i * 3 + 1] = rad * Math.sin(elev) + 18;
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
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  stars.raycast = noopOrbRaycast;
  root.add(stars);

  // ---- Build All 7 Landmarks & Unified Integer Voxel Grid ----
  const buildingGroups = {} as Record<BuildingId, THREE.Group>;
  const selectionRings = {} as Record<BuildingId, THREE.Mesh>;
  const buildingTransforms = {} as Record<BuildingId, BuildingGridTransform>;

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
  const baseWaterSources = new Map<string, CoordEntry>();
  const worldVoxels = new Map<string, WorldVoxel>();
  const glowstoneCells = new Map<string, CoordEntry>();
  const ownerTypeBuckets = new Map<string, Map<string, CoordEntry>>();
  const ownerMeshes = new Map<string, THREE.InstancedMesh | THREE.Mesh>();

  const LIGHT_DIRS: ReadonlyArray<readonly [number, number, number]> = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const airLightMap = new Map<string, number>();

  const isLightPassable = (gx: number, gy: number, gz: number): boolean => {
    const v = worldVoxels.get(`${gx},${gy},${gz}`);
    return v === undefined || v.type === 'glass' || v.type === 'water';
  };

  const isInLightVol = (gx: number, gy: number, gz: number): boolean =>
    gx >= LIGHT_MIN_X &&
    gx < LIGHT_MIN_X + LIGHT_VOL_W &&
    gy >= LIGHT_MIN_Y &&
    gy < LIGHT_MIN_Y + LIGHT_VOL_H &&
    gz >= LIGHT_MIN_Z &&
    gz < LIGHT_MIN_Z + LIGHT_VOL_D;

  const getLightVolIdx = (gx: number, gy: number, gz: number): number =>
    gx - LIGHT_MIN_X + (gy - LIGHT_MIN_Y) * LIGHT_STRIDE_Y + (gz - LIGHT_MIN_Z) * LIGHT_STRIDE_Z;

  const recomputeBlockLight = (): void => {
    airLightMap.clear();
    lightRawBuf.fill(0);
    lightVolData.fill(0);

    if (glowstoneCells.size === 0) {
      lightVolTex.needsUpdate = true;
      return;
    }

    const qx: number[] = [];
    const qy: number[] = [];
    const qz: number[] = [];
    const ql: number[] = [];

    for (const [key, cell] of glowstoneCells.entries()) {
      airLightMap.set(key, 15);
      qx.push(cell.gx);
      qy.push(cell.gy);
      qz.push(cell.gz);
      ql.push(15);
      if (isInLightVol(cell.gx, cell.gy, cell.gz)) {
        lightRawBuf[getLightVolIdx(cell.gx, cell.gy, cell.gz)] = 1.0;
      }
    }

    let head = 0;
    while (head < qx.length) {
      const cx = qx[head];
      const cy = qy[head];
      const cz = qz[head];
      const curLevel = ql[head];
      head++;

      const nextLevel = curLevel - 1;
      if (nextLevel <= 0) continue;

      for (let d = 0; d < 6; d++) {
        const nx = cx + LIGHT_DIRS[d][0];
        const ny = cy + LIGHT_DIRS[d][1];
        const nz = cz + LIGHT_DIRS[d][2];
        if (!isLightPassable(nx, ny, nz)) continue;
        const nKey = `${nx},${ny},${nz}`;
        if (nextLevel > (airLightMap.get(nKey) ?? 0)) {
          airLightMap.set(nKey, nextLevel);
          qx.push(nx);
          qy.push(ny);
          qz.push(nz);
          ql.push(nextLevel);
        }
      }
    }

    // 1. Fill raw light values for lit passable cells and propagate 0.65 * max(6 orthogonal air neighbors)
    //    into adjacent solid non-glowstone cells to prevent dark edge/corner seams during trilinear filtering.
    for (let i = glowstoneCells.size; i < qx.length; i++) {
      const gx = qx[i];
      const gy = qy[i];
      const gz = qz[i];
      const raw = Math.pow(ql[i] / 15, 1.85);
      if (isInLightVol(gx, gy, gz)) {
        lightRawBuf[getLightVolIdx(gx, gy, gz)] = raw;
      }
      const wallBleed = 0.65 * raw;
      for (let d = 0; d < 6; d++) {
        const nx = gx + LIGHT_DIRS[d][0];
        const ny = gy + LIGHT_DIRS[d][1];
        const nz = gz + LIGHT_DIRS[d][2];
        if (!isInLightVol(nx, ny, nz)) continue;
        if (isLightPassable(nx, ny, nz)) continue;
        if (glowstoneCells.has(`${nx},${ny},${nz}`)) continue;
        const nIdx = getLightVolIdx(nx, ny, nz);
        if (wallBleed > lightRawBuf[nIdx]) {
          lightRawBuf[nIdx] = wallBleed;
        }
      }
    }

    // 2. Run 1 fast 3D smoothing pass: smoothed = 0.52 * center + 0.48 * avg(6 neighbors)
    for (let iz = 0; iz < LIGHT_VOL_D; iz++) {
      const zOff = iz * LIGHT_STRIDE_Z;
      for (let iy = 0; iy < LIGHT_VOL_H; iy++) {
        const yzOff = zOff + iy * LIGHT_STRIDE_Y;
        for (let ix = 0; ix < LIGHT_VOL_W; ix++) {
          const idx = yzOff + ix;
          const center = lightRawBuf[idx];
          const nx0 = ix > 0 ? lightRawBuf[idx - 1] : 0;
          const nx1 = ix + 1 < LIGHT_VOL_W ? lightRawBuf[idx + 1] : 0;
          const ny0 = iy > 0 ? lightRawBuf[idx - LIGHT_STRIDE_Y] : 0;
          const ny1 = iy + 1 < LIGHT_VOL_H ? lightRawBuf[idx + LIGHT_STRIDE_Y] : 0;
          const nz0 = iz > 0 ? lightRawBuf[idx - LIGHT_STRIDE_Z] : 0;
          const nz1 = iz + 1 < LIGHT_VOL_D ? lightRawBuf[idx + LIGHT_STRIDE_Z] : 0;
          const neighborSum = nx0 + nx1 + ny0 + ny1 + nz0 + nz1;
          if (center === 0 && neighborSum === 0) continue;
          const smoothed = 0.52 * center + 0.48 * (neighborSum / 6);
          lightVolData[idx] = Math.min(255, Math.round(smoothed * 255));
        }
      }
    }

    lightVolTex.needsUpdate = true;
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
    BUILDING_VOXEL_BUILDERS[spec.id](batch);
    enrichBuildingInterior(spec.id, batch);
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

  const buildingSigns = createMinecraftBuildingSigns(buildingTransforms, S, BUILDING_SIGN_ANCHORS);
  root.add(buildingSigns.group);

  const phoenixMob = createMinecraftPhoenixMob(S);
  phoenixMob.group.position.y = 2.6;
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
      if (existing instanceof THREE.InstancedMesh) {
        existing.dispose();
      } else {
        existing.geometry.dispose();
      }
      ownerMeshes.delete(bucketKey);
    }

    const bucket = ownerTypeBuckets.get(bucketKey);
    if (!bucket || bucket.size === 0) return;

    const ox = owner === 'island' ? 0 : buildingTransforms[owner].offsetX;
    const oz = owner === 'island' ? 0 : buildingTransforms[owner].offsetZ;
    let hasActivePop = false;
    for (let i = 0; i < popPool.length; i++) {
      if (popPool[i].active) {
        hasActivePop = true;
        break;
      }
    }

    if (blockType === 'glass') {
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const glassEdges: number[] = [];
      const indices: number[] = [];
      const half = S * 0.5;
      let vertBase = 0;

      const isGlassCell = (gx: number, gy: number, gz: number): boolean =>
        worldVoxels.get(`${gx},${gy},${gz}`)?.type === 'glass';

      for (const c of bucket.values()) {
        if (hasActivePop) {
          const cellKey = `${c.gx},${c.gy},${c.gz}`;
          let popHidden = false;
          for (let i = 0; i < popPool.length; i++) {
            if (popPool[i].active && popPool[i].key === cellKey) {
              popHidden = true;
              break;
            }
          }
          if (popHidden) continue;
        }

        const cx = (c.gx - ox) * S;
        const cy = (c.gy + 0.5) * S;
        const cz = (c.gz - oz) * S;

        for (let fIdx = 0; fIdx < 6; fIdx++) {
          const f = GLASS_FACES[fIdx];
          if (isGlassCell(c.gx + f.nx, c.gy + f.ny, c.gz + f.nz)) {
            continue;
          }

          const drawLeft = isGlassCell(c.gx - f.ux, c.gy - f.uy, c.gz - f.uz) ? 0 : 1;
          const drawRight = isGlassCell(c.gx + f.ux, c.gy + f.uy, c.gz + f.uz) ? 0 : 1;
          const drawBottom = isGlassCell(c.gx - f.vx, c.gy - f.vy, c.gz - f.vz) ? 0 : 1;
          const drawTop = isGlassCell(c.gx + f.vx, c.gy + f.vy, c.gz + f.vz) ? 0 : 1;

          const fx = cx + f.nx * half;
          const fy = cy + f.ny * half;
          const fz = cz + f.nz * half;

          // v0: uv(0,0) = -U - V
          positions.push(
            fx + (-f.ux - f.vx) * half,
            fy + (-f.uy - f.vy) * half,
            fz + (-f.uz - f.vz) * half
          );
          // v1: uv(1,0) = +U - V
          positions.push(
            fx + (f.ux - f.vx) * half,
            fy + (f.uy - f.vy) * half,
            fz + (f.uz - f.vz) * half
          );
          // v2: uv(1,1) = +U + V
          positions.push(
            fx + (f.ux + f.vx) * half,
            fy + (f.uy + f.vy) * half,
            fz + (f.uz + f.vz) * half
          );
          // v3: uv(0,1) = -U + V
          positions.push(
            fx + (-f.ux + f.vx) * half,
            fy + (-f.uy + f.vy) * half,
            fz + (-f.uz + f.vz) * half
          );

          normals.push(
            f.nx, f.ny, f.nz,
            f.nx, f.ny, f.nz,
            f.nx, f.ny, f.nz,
            f.nx, f.ny, f.nz
          );
          uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
          glassEdges.push(
            drawLeft, drawRight, drawBottom, drawTop,
            drawLeft, drawRight, drawBottom, drawTop,
            drawLeft, drawRight, drawBottom, drawTop,
            drawLeft, drawRight, drawBottom, drawTop
          );
          indices.push(vertBase, vertBase + 1, vertBase + 2, vertBase, vertBase + 2, vertBase + 3);
          vertBase += 4;
        }
      }

      if (positions.length === 0) return;

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setAttribute('aGlassEdge', new THREE.Float32BufferAttribute(glassEdges, 4));
      geo.setIndex(indices);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();

      const glassMesh = new THREE.Mesh(geo, glassMeshMat);
      glassMesh.castShadow = false;
      glassMesh.receiveShadow = true;
      glassMesh.renderOrder = 2;
      if (owner !== 'island') {
        glassMesh.userData.buildingId = owner;
      }
      parent.add(glassMesh);
      ownerMeshes.set(bucketKey, glassMesh);
      return;
    }

    const inst = new THREE.InstancedMesh(sharedBoxGeo, blockMaterials[blockType], bucket.size);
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

    const isTranslucent = blockType === 'water';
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
  const WATER_MAX_XZ = 66;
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

  let cachedEditCount = Object.keys(edits).length;
  const syncEdits = (): void => {
    cachedEditCount = Object.keys(edits).length;
    saveVoxelEdits(edits);
  };

  for (const [key, voxel] of worldVoxels.entries()) {
    addToBucket(voxel.owner, voxel.type, key, voxel.gx, voxel.gy, voxel.gz);
    if (voxel.type === 'glowstone') {
      glowstoneCells.set(key, {
        gx: voxel.gx,
        gy: voxel.gy,
        gz: voxel.gz,
      });
    }
  }

  recomputeBlockLight();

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

  // ---- Authentic Town Hall Flush Floor Beacon (inside (0, -1, 0) glass voxel) + Dual-Layer Rotating Sky Beam ----
  const thTransform = buildingTransforms.townhall;
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(0, (thTransform.offsetY - 1) * S, 0);

  // 1. Obsidian base plate seated at bottom inside the flush floor glass voxel
  const beaconObsidian = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(S * 0.78, S * 0.22, S * 0.78)),
    blockMaterials.obsidian
  );
  beaconObsidian.position.y = S * 0.115;
  beaconObsidian.castShadow = false;
  beaconObsidian.receiveShadow = false;
  beaconObsidian.renderOrder = 1;
  beaconObsidian.userData.buildingId = 'townhall';

  // 2. Bright glowing Nether Star core centered inside the flush floor glass voxel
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

  // Dual-layer rotating Beacon Beam rising straight from the flush floor star through the skylight (height = 44)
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

  beaconGroup.add(beaconObsidian, beaconStarMesh, beaconCore, beaconAura);
  buildingGroups.townhall.add(beaconGroup);

  // ---- Neural Lab Glowing Blue Server / Matrix Pillar (inside (0, 1..4, 0) glass column) ----
  const neuralTransform = buildingTransforms.neural;
  const neuralMatrixGroup = new THREE.Group();
  neuralMatrixGroup.name = 'NeuralMatrixPillar';
  neuralMatrixGroup.position.set(0, neuralTransform.offsetY * S, 0);

  const neuralCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  const neuralAuraMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  const neuralRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );

  const neuralCoreMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(S * 0.42, S * 4.0, S * 0.42)),
    neuralCoreMat
  );
  neuralCoreMesh.position.y = S * 3.0;
  neuralCoreMesh.castShadow = false;
  neuralCoreMesh.receiveShadow = false;
  neuralCoreMesh.renderOrder = 3;
  neuralCoreMesh.userData.buildingId = 'neural';

  const neuralAuraMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(S * 0.68, S * 3.9, S * 0.68)),
    neuralAuraMat
  );
  neuralAuraMesh.position.y = S * 3.0;
  neuralAuraMesh.castShadow = false;
  neuralAuraMesh.receiveShadow = false;
  neuralAuraMesh.renderOrder = 4;
  neuralAuraMesh.userData.buildingId = 'neural';

  const neuralRingGeo = trackGeo(new THREE.RingGeometry(S * 0.56, S * 0.72, 4, 1));
  neuralRingGeo.rotateX(-Math.PI / 2);
  const neuralRings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(neuralRingGeo, neuralRingMat);
    ring.position.y = S * (1.8 + i * 1.15);
    ring.castShadow = false;
    ring.receiveShadow = false;
    ring.renderOrder = 4;
    ring.userData.buildingId = 'neural';
    neuralMatrixGroup.add(ring);
    neuralRings.push(ring);
  }

  // Subtle glowing cyan server LED strip along the North Mainframe console (local gz = -7 -> rotated)
  const mfRx = -6.45 * neuralTransform.sin;
  const mfRz = -6.45 * neuralTransform.cos;
  const mfStripGeo = trackGeo(new THREE.BoxGeometry(S * 0.12, S * 1.4, S * 2.4));
  const mfStrip = new THREE.Mesh(mfStripGeo, neuralCoreMat);
  mfStrip.position.set(mfRx * S, S * 2.0, mfRz * S);
  mfStrip.castShadow = false;
  mfStrip.receiveShadow = false;
  mfStrip.renderOrder = 3;
  mfStrip.userData.buildingId = 'neural';

  neuralMatrixGroup.add(neuralCoreMesh, neuralAuraMesh, mfStrip);
  buildingGroups.neural.add(neuralMatrixGroup);

  // ---- ESF BBQ Rising Voxel Smoke Cubes (Single InstancedMesh, local to buildingGroups.restaurant) ----
  const restTransform = buildingTransforms.restaurant;
  const [cx, cy, cz] = ESF_CHIMNEY_LOCAL;
  const rx = cx * restTransform.cos + cz * restTransform.sin;
  const rz = -cx * restTransform.sin + cz * restTransform.cos;
  const smokeWorldBaseX = rx * S;
  const smokeWorldBaseY = (restTransform.offsetY + cy + 1.1) * S;
  const smokeWorldBaseZ = rz * S;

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
      syncEdits();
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
      });
    }

    recomputeBlockLight();
    spawnPlacePop(x, y, z, owner, type, key);
    rebuildOwnerMesh(owner, type);
    if (type === 'glass') {
      const rebuiltGlassOwners = new Set<VoxelOwner>([owner]);
      for (let d = 0; d < 6; d++) {
        const nv = worldVoxels.get(
          `${x + LIGHT_DIRS[d][0]},${y + LIGHT_DIRS[d][1]},${z + LIGHT_DIRS[d][2]}`
        );
        if (nv && nv.type === 'glass' && !rebuiltGlassOwners.has(nv.owner)) {
          rebuiltGlassOwners.add(nv.owner);
          rebuildOwnerMesh(nv.owner, 'glass');
        }
      }
    }
    syncEdits();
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
      syncEdits();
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
    }

    if (baseVoxels.has(key) || baseWaterSources.has(key)) {
      edits[key] = null;
    } else {
      delete edits[key];
    }

    recomputeBlockLight();
    spawnBreakDebris(x, y, z, existing.type);
    rebuildOwnerMesh(existing.owner, existing.type);
    if (existing.type === 'glass') {
      const rebuiltGlassOwners = new Set<VoxelOwner>([existing.owner]);
      for (let d = 0; d < 6; d++) {
        const nv = worldVoxels.get(
          `${x + LIGHT_DIRS[d][0]},${y + LIGHT_DIRS[d][1]},${z + LIGHT_DIRS[d][2]}`
        );
        if (nv && nv.type === 'glass' && !rebuiltGlassOwners.has(nv.owner)) {
          rebuiltGlassOwners.add(nv.owner);
          rebuildOwnerMesh(nv.owner, 'glass');
        }
      }
    }
    if (hasAdjacentWater(x, y, z)) {
      rebuildWaterMesh();
    }
    markWaterDirty();
    syncEdits();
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
        });
      }
      dirtyBuckets.add(`${voxel.owner}:${voxel.type}`);
    }

    recomputeBlockLight();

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

    syncEdits();
  };

  const getEditCount = (): number => cachedEditCount;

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
    reducedMotion: boolean,
    phoenixPower = 0.5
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
    uBlockLightStrength.value += (p.blockLightStrength - uBlockLightStrength.value) * alpha;
    // Hijri lunar-phase crescent moon & 280 twinkling stars are rendered by livingAtmosphere.ts
    starMat.opacity = 0;
    stars.visible = false;

    buildingSigns.update(mode, dt, reducedMotion);
    phoenixMob.update(elapsed, dt, reducedMotion, camPos);

    // Endless Ocean & Skybox-Locked Sky Dome, Sun positioning
    oceanMesh.position.set(camPos.x, oceanMesh.position.y, camPos.z);
    skyDome.position.copy(camPos);

    targetOrbPos.set(p.orbPos[0], p.orbPos[1], p.orbPos[2]);
    targetOrbDir.copy(targetOrbPos).normalize();
    currentOrbDir.lerp(targetOrbDir, alpha).normalize();
    skyDomeUniforms.uSunDir.value.copy(currentOrbDir);
    oceanUniforms.uSunDir.value.copy(currentOrbDir);

    sunGroup.visible = p.showSun;
    if (p.showSun) {
      sunGroup.position.copy(camPos).addScaledVector(currentOrbDir, SKYBOX_ORB_DIST);
      sunGroup.lookAt(camPos);
    }
    moonGroup.visible = false;

    // Animated Minecraft effects (paused gracefully when reducedMotion is enabled)
    if (!reducedMotion) {
      updateClouds(elapsed, false);
      updateSmoke(elapsed, false);
      updateFountainSplashes(elapsed);

      oceanUniforms.uTime.value = elapsed;
      uWindTime.value = elapsed;

      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.6);
      const powerNorm = Math.max(0.15, Math.min(1, phoenixPower));
      beaconStarMat.color.copy(starColorLow).lerp(starColorHigh, pulse);
      beaconStarMesh.scale.setScalar(0.92 + powerNorm * 0.14 + pulse * 0.08);
      beaconCore.rotation.y = elapsed * (1.1 + powerNorm * 0.6);
      beaconAura.rotation.y = -elapsed * 0.9;
      beaconAuraMat.opacity = 0.18 + powerNorm * 0.22 + pulse * 0.06;

      neuralCoreMesh.rotation.y = elapsed * 0.75;
      neuralAuraMat.opacity = 0.24 + pulse * 0.1;
      for (let i = 0; i < neuralRings.length; i++) {
        neuralRings[i].rotation.y = elapsed * (i % 2 === 0 ? 1.15 : -0.95) + i * 0.8;
      }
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
    for (const mesh of ownerMeshes.values()) {
      if (mesh instanceof THREE.InstancedMesh) {
        mesh.dispose();
      } else {
        mesh.geometry.dispose();
      }
    }
    ownerMeshes.clear();
    glowstoneCells.clear();
    airLightMap.clear();
    lightVolTex.dispose();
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
    phoenixMob,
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
