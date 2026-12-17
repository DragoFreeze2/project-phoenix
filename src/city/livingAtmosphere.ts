import * as THREE from 'three';
import type { BuildingId } from '../types/phoenix';
import type { AtmosphereMood } from './atmosphere';

export interface CityVitalitySnapshot {
  /** 0..1: obligatory prayers kept today / 5 */
  masjidGlow: number;
  /** 0..1: today's promises kept ratio + active streak */
  phoenixPower: number;
  /** true when a workout or cardio session is logged today */
  gymActive: boolean;
  /** true when UKH attendance/tasks are active & on track */
  uniActive: boolean;
}

export const DEFAULT_CITY_VITALITY: CityVitalitySnapshot = {
  masjidGlow: 0.2,
  phoenixPower: 0.35,
  gymActive: false,
  uniActive: false,
};

export interface LivingAtmosphereOptions {
  isMinecraft: boolean;
  buildingPositions: Record<BuildingId, THREE.Vector3>;
  doorwayPositions?: Partial<Record<BuildingId, THREE.Vector3>>;
  date?: Date;
}

export interface LivingAtmosphereUpdateParams {
  elapsed: number;
  dt: number;
  mood: AtmosphereMood;
  camPos: THREE.Vector3;
  vitality: CityVitalitySnapshot;
  weatherTint: number;
  nearbyBuilding: BuildingId | null;
  isFps: boolean;
  reducedMotion: boolean;
}

export interface LivingAtmosphereHandle {
  root: THREE.Group;
  update: (params: LivingAtmosphereUpdateParams) => void;
  dispose: () => void;
}

const BUILDING_ACCENT_HEX: Record<BuildingId, number> = {
  townhall: 0xf59e0b,
  masjid: 0x10b981,
  gym: 0xef4444,
  restaurant: 0xf97316,
  dojo: 0xec4899,
  university: 0xd4a84b,
  cinema: 0xe11d48,
  vault: 0x059669,
};

/** Deterministic PRNG for stars, clouds, birds, fireflies, and embers. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes approximate synodic lunar phase [0..1) and Hijri lunar day (1..30)
 * from a reference new moon epoch (2000-01-06T18:14:00Z).
 */
export function computeLunarPhase(date: Date = new Date()): { phase: number; hijriDay: number } {
  const SYNODIC_MONTH_MS = 29.53058867 * 86_400_000;
  const NEW_MOON_EPOCH_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
  const raw = (date.getTime() - NEW_MOON_EPOCH_MS) / SYNODIC_MONTH_MS;
  const phase = ((raw % 1) + 1) % 1;
  const hijriDay = Math.min(30, Math.max(1, Math.floor(phase * 29.53058867) + 1));
  return { phase, hijriDay };
}

/** Creates a reusable soft radial glow texture for fireflies, embers, and vitality halos. */
function createSoftGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 252, 240, 0.78)');
  grad.addColorStop(0.52, 'rgba(255, 240, 205, 0.26)');
  grad.addColorStop(1, 'rgba(255, 235, 190, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Renders a procedural Hijri lunar-phase crescent/gibbous moon with atmospheric halo.
 * Even near new moon, preserves a delicate poetic hilal crescent sliver.
 */
function createLunarPhaseTexture(phaseInput: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size * 0.5;
  const cy = size * 0.5;
  const radius = 50;

  // Keep a slender visible crescent even on astronomical new moon
  let phase = ((phaseInput % 1) + 1) % 1;
  if (phase < 0.065) phase = 0.075;
  else if (phase > 0.935) phase = 0.925;

  const isWaxing = phase < 0.5;
  const illumination = 0.5 * (1 - Math.cos(phase * Math.PI * 2));

  // Soft outer moonlight halo
  const haloGrad = ctx.createRadialGradient(cx, cy, radius * 0.55, cx, cy, size * 0.49);
  const haloAlpha = 0.24 + illumination * 0.2;
  haloGrad.addColorStop(0, `rgba(218, 232, 255, ${haloAlpha.toFixed(3)})`);
  haloGrad.addColorStop(0.45, `rgba(168, 198, 255, ${(haloAlpha * 0.42).toFixed(3)})`);
  haloGrad.addColorStop(1, 'rgba(130, 165, 240, 0)');
  ctx.fillStyle = haloGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle earthshine on dark side of the lunar disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(135, 160, 210, 0.09)';
  ctx.fill();
  ctx.restore();

  // Clip to lunar disc and paint sunlit portion via exact terminator ellipse
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  // Base sunlit surface with subtle warm-silver gradient
  const moonGrad = ctx.createRadialGradient(
    cx + (isWaxing ? radius * 0.22 : -radius * 0.22),
    cy - radius * 0.16,
    radius * 0.1,
    cx,
    cy,
    radius * 1.15
  );
  moonGrad.addColorStop(0, '#fffdf5');
  moonGrad.addColorStop(0.65, '#f2eee0');
  moonGrad.addColorStop(1, '#cfd9ee');

  // Build sunlit region path
  const terminatorCos = Math.cos(phase * Math.PI * 2);
  const terminatorRx = Math.abs(terminatorCos) * radius;

  ctx.beginPath();
  if (isWaxing) {
    // Right semicircle is lit
    ctx.arc(cx, cy, radius, -Math.PI * 0.5, Math.PI * 0.5, false);
    // Terminator curves from bottom to top
    if (terminatorCos > 0) {
      // Crescent: terminator bows to the right
      ctx.ellipse(cx, cy, Math.max(0.5, terminatorRx), radius, 0, Math.PI * 0.5, -Math.PI * 0.5, true);
    } else {
      // Gibbous: terminator bows to the left
      ctx.ellipse(cx, cy, Math.max(0.5, terminatorRx), radius, 0, Math.PI * 0.5, -Math.PI * 0.5, false);
    }
  } else {
    // Waning: left semicircle is lit
    ctx.arc(cx, cy, radius, Math.PI * 0.5, -Math.PI * 0.5, false);
    if (terminatorCos > 0) {
      // Waning crescent: terminator bows to the left
      ctx.ellipse(cx, cy, Math.max(0.5, terminatorRx), radius, 0, -Math.PI * 0.5, Math.PI * 0.5, true);
    } else {
      // Waning gibbous: terminator bows to the right
      ctx.ellipse(cx, cy, Math.max(0.5, terminatorRx), radius, 0, -Math.PI * 0.5, Math.PI * 0.5, false);
    }
  }
  ctx.closePath();
  ctx.fillStyle = moonGrad;
  ctx.fill();

  // Subtle lunar maria accents clipped inside lit region
  ctx.clip();
  ctx.fillStyle = 'rgba(155, 170, 200, 0.22)';
  ctx.beginPath();
  ctx.arc(cx - 12, cy - 10, 13, 0, Math.PI * 2);
  ctx.arc(cx + 15, cy + 8, 10, 0, Math.PI * 2);
  ctx.arc(cx + 4, cy - 22, 8, 0, Math.PI * 2);
  ctx.arc(cx - 18, cy + 16, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Creates a vertical soft-fade gradient texture for doorway threshold shimmer. */
function createShimmerBeamTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createLinearGradient(0, 64, 0, 0);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.35)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

const TWINKLE_STAR_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vTwinkle;
  varying vec3 vColor;

  void main() {
    vColor = aColor;
    vTwinkle = 0.52 + 0.48 * sin(uTime * aSpeed + aPhase);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * uPixelRatio * (0.8 + 0.35 * vTwinkle);
  }
`;

const TWINKLE_STAR_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying float vTwinkle;
  varying vec3 vColor;

  void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float dist = length(centered);
    if (dist > 0.5) discard;
    float core = smoothstep(0.5, 0.05, dist);
    float alpha = core * core * vTwinkle * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

interface CloudPuff {
  clusterIdx: number;
  baseX: number;
  y: number;
  z: number;
  ox: number;
  oy: number;
  oz: number;
  sx: number;
  sy: number;
  sz: number;
  speed: number;
}

interface BirdSeed {
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  baseY: number;
  bobAmp: number;
  orbitSpeed: number;
  phase: number;
  flapSpeed: number;
  scale: number;
  figureEight: boolean;
}

interface FireflySeed {
  baseX: number;
  baseY: number;
  baseZ: number;
  driftX: number;
  driftY: number;
  driftZ: number;
  speed: number;
  phase: number;
}

interface EmberSeed {
  angle: number;
  radius: number;
  speed: number;
  offset: number;
  swirl: number;
}

export function createLivingAtmosphere(
  scene: THREE.Scene,
  options: LivingAtmosphereOptions
): LivingAtmosphereHandle {
  const { isMinecraft, buildingPositions, doorwayPositions } = options;
  const rand = mulberry32(isMinecraft ? 409611 : 731923);

  const root = new THREE.Group();
  root.name = 'LivingAtmosphereRoot';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture | null>(t: T): T => {
    if (t) textures.push(t);
    return t;
  };

  const noopRaycast = (): void => {};

  const softGlowTex = trackTex(createSoftGlowTexture());
  const shimmerTex = trackTex(createShimmerBeamTexture());

  // =========================================================================
  // 1. HIJRI LUNAR-PHASE CRESCENT MOON (Sky-locked, fades to 0 by day)
  // =========================================================================
  const { phase: lunarPhase } = computeLunarPhase(options.date ?? new Date());
  const moonTex = trackTex(createLunarPhaseTexture(lunarPhase));
  const moonDist = isMinecraft ? 440 : 124;
  const moonScale = isMinecraft ? 82 : 24;
  const moonDir = new THREE.Vector3(-0.46, 0.5, -0.73).normalize();

  const moonMat = trackMat(
    new THREE.SpriteMaterial({
      map: moonTex ?? undefined,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      blending: THREE.NormalBlending,
    })
  );
  const moonSprite = new THREE.Sprite(moonMat);
  moonSprite.name = 'LivingLunarMoon';
  moonSprite.scale.set(moonScale, moonScale, 1);
  moonSprite.frustumCulled = false;
  moonSprite.renderOrder = -7;
  moonSprite.raycast = noopRaycast;
  moonSprite.visible = false;
  root.add(moonSprite);

  // =========================================================================
  // 2. 280 TWINKLING STARS AT NIGHT / DUSK (Single GPU Shader Draw Call)
  // =========================================================================
  const STAR_COUNT = 280;
  const starRadius = isMinecraft ? 490 : 134;
  const starPos = new Float32Array(STAR_COUNT * 3);
  const starSize = new Float32Array(STAR_COUNT);
  const starPhase = new Float32Array(STAR_COUNT);
  const starSpeed = new Float32Array(STAR_COUNT);
  const starColor = new Float32Array(STAR_COUNT * 3);
  const starPalette = [
    [0.95, 0.97, 1.0],
    [0.84, 0.91, 1.0],
    [1.0, 0.95, 0.84],
    [0.78, 0.88, 1.0],
  ];

  for (let i = 0; i < STAR_COUNT; i++) {
    const theta = rand() * Math.PI * 2;
    const elev = 0.14 + Math.pow(rand(), 0.78) * (Math.PI * 0.44);
    const cosE = Math.cos(elev);
    starPos[i * 3] = starRadius * cosE * Math.cos(theta);
    starPos[i * 3 + 1] = starRadius * Math.sin(elev);
    starPos[i * 3 + 2] = starRadius * cosE * Math.sin(theta);

    const isBright = rand() > 0.82;
    starSize[i] = isBright ? 3.2 + rand() * 2.2 : 1.5 + rand() * 1.5;
    starPhase[i] = rand() * Math.PI * 2;
    starSpeed[i] = 1.2 + rand() * 2.8;

    const c = starPalette[Math.floor(rand() * starPalette.length)];
    starColor[i * 3] = c[0];
    starColor[i * 3 + 1] = c[1];
    starColor[i * 3 + 2] = c[2];
  }

  const starGeo = trackGeo(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
  starGeo.setAttribute('aSpeed', new THREE.BufferAttribute(starSpeed, 1));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(starColor, 3));

  const starUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
  };
  const starMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: TWINKLE_STAR_VERTEX,
      fragmentShader: TWINKLE_STAR_FRAGMENT,
      uniforms: starUniforms,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.name = 'LivingTwinklingStars';
  starPoints.frustumCulled = false;
  starPoints.renderOrder = -8;
  starPoints.raycast = noopRaycast;
  starPoints.visible = false;
  root.add(starPoints);

  // =========================================================================
  // 3. DRIFTING LAYERED 3D CLOUDS (16 Lightweight Clusters, 1 Draw Call)
  // =========================================================================
  const CLOUD_CLUSTER_COUNT = 16;
  const cloudPuffs: CloudPuff[] = [];
  const cloudSpanX = isMinecraft ? 140 : 108;
  const cloudSpanZ = isMinecraft ? 120 : 88;
  const cloudMinY = isMinecraft ? 39 : 21;
  const cloudRangeY = isMinecraft ? 8 : 7;

  for (let c = 0; c < CLOUD_CLUSTER_COUNT; c++) {
    const baseX = (rand() - 0.5) * cloudSpanX;
    const baseZ = (rand() - 0.5) * cloudSpanZ;
    const baseY = cloudMinY + rand() * cloudRangeY;
    const speed = (isMinecraft ? 0.42 : 0.34) + rand() * 0.36;
    const scaleMult = isMinecraft ? 1.25 : 0.92;

    // Main central cloud slab
    const mainSx = (4.8 + rand() * 4.2) * scaleMult;
    const mainSy = (0.85 + rand() * 0.45) * scaleMult;
    const mainSz = (2.8 + rand() * 2.2) * scaleMult;
    cloudPuffs.push({
      clusterIdx: c,
      baseX,
      y: baseY,
      z: baseZ,
      ox: 0,
      oy: 0,
      oz: 0,
      sx: mainSx,
      sy: mainSy,
      sz: mainSz,
      speed,
    });

    // Upper crown puff (gives layered 3D volume)
    cloudPuffs.push({
      clusterIdx: c,
      baseX,
      y: baseY,
      z: baseZ,
      ox: (rand() - 0.5) * mainSx * 0.28,
      oy: mainSy * 0.55,
      oz: (rand() - 0.5) * mainSz * 0.22,
      sx: mainSx * (0.52 + rand() * 0.18),
      sy: mainSy * 0.85,
      sz: mainSz * (0.58 + rand() * 0.18),
      speed,
    });

    // Trailing side puff
    cloudPuffs.push({
      clusterIdx: c,
      baseX,
      y: baseY,
      z: baseZ,
      ox: (rand() > 0.5 ? 1 : -1) * mainSx * 0.38,
      oy: -mainSy * 0.12,
      oz: (rand() - 0.5) * mainSz * 0.36,
      sx: mainSx * (0.46 + rand() * 0.16),
      sy: mainSy * 0.72,
      sz: mainSz * (0.52 + rand() * 0.18),
      speed,
    });
  }

  const cloudGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const cloudMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf6faff,
      transparent: true,
      opacity: isMinecraft ? 0.52 : 0.72,
      fog: false,
      depthWrite: false,
    })
  );
  const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudPuffs.length);
  cloudInst.name = 'LivingClouds';
  cloudInst.castShadow = false;
  cloudInst.receiveShadow = false;
  cloudInst.frustumCulled = false;
  cloudInst.raycast = noopRaycast;
  root.add(cloudInst);

  // =========================================================================
  // 4. DAYTIME SOARING BIRDS (9 Animated V-Wing Birds, 2 Draw Calls)
  // =========================================================================
  const BIRD_COUNT = 9;
  const birdSeeds: BirdSeed[] = [];
  const masjidPos = buildingPositions.masjid;
  const townPos = buildingPositions.townhall;

  for (let i = 0; i < BIRD_COUNT; i++) {
    const aroundMasjid = i < 4;
    const anchor = aroundMasjid ? masjidPos : townPos;
    const spread = isMinecraft ? 1.55 : 1.0;
    birdSeeds.push({
      centerX: anchor.x + (rand() - 0.5) * 4 * spread,
      centerZ: anchor.z + (rand() - 0.5) * 4 * spread,
      radiusX: (aroundMasjid ? 4.2 + rand() * 4.5 : 6.8 + rand() * 6.5) * spread,
      radiusZ: (aroundMasjid ? 3.8 + rand() * 4.2 : 6.2 + rand() * 6.0) * spread,
      baseY: (isMinecraft ? 12.5 : 8.8) + rand() * (isMinecraft ? 6.5 : 5.2),
      bobAmp: 0.35 + rand() * 0.45,
      orbitSpeed: (0.18 + rand() * 0.14) * (i % 2 === 0 ? 1 : -1),
      phase: rand() * Math.PI * 2,
      flapSpeed: 5.5 + rand() * 2.5,
      scale: (isMinecraft ? 0.36 : 0.26) + rand() * 0.1,
      figureEight: i % 3 === 0,
    });
  }

  // Build swept left & right wing geometries pivoted cleanly at x = 0 (body centerline)
  const makeWingGeo = (side: -1 | 1): THREE.BufferGeometry => {
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      0, 0, 0.24,
      0, 0, -0.26,
      side * 1.0, 0.04, -0.18,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    return trackGeo(geo);
  };

  const birdMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x2a2f3d,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    })
  );
  const leftWingInst = new THREE.InstancedMesh(makeWingGeo(-1), birdMat, BIRD_COUNT);
  const rightWingInst = new THREE.InstancedMesh(makeWingGeo(1), birdMat, BIRD_COUNT);
  leftWingInst.name = 'LivingBirdsLeft';
  rightWingInst.name = 'LivingBirdsRight';
  leftWingInst.frustumCulled = false;
  rightWingInst.frustumCulled = false;
  leftWingInst.raycast = noopRaycast;
  rightWingInst.raycast = noopRaycast;
  root.add(leftWingInst, rightWingInst);

  // =========================================================================
  // 5. NIGHTTIME FIREFLIES (64 Warm Golden Drifting Fireflies)
  // =========================================================================
  const FIREFLY_COUNT = 64;
  const fireflySeeds: FireflySeed[] = [];
  const fireflyPositions = new Float32Array(FIREFLY_COUNT * 3);

  for (let i = 0; i < FIREFLY_COUNT; i++) {
    let bx: number;
    let bz: number;
    if (i < 24) {
      // Cluster around Masjid courtyard
      const a = rand() * Math.PI * 2;
      const r = (isMinecraft ? 2.8 : 1.4) + rand() * (isMinecraft ? 5.8 : 3.2);
      bx = masjidPos.x + Math.cos(a) * r;
      bz = masjidPos.z + Math.sin(a) * r;
    } else {
      // Scatter around courtyard trees, avenues, and garden edges
      const a = rand() * Math.PI * 2;
      const r = (isMinecraft ? 5.5 : 3.0) + rand() * (isMinecraft ? 14.5 : 7.5);
      bx = Math.cos(a) * r;
      bz = Math.sin(a) * r;
    }
    const by = 0.55 + rand() * (isMinecraft ? 2.6 : 1.9);
    fireflySeeds.push({
      baseX: bx,
      baseY: by,
      baseZ: bz,
      driftX: 0.35 + rand() * 0.65,
      driftY: 0.2 + rand() * 0.38,
      driftZ: 0.35 + rand() * 0.65,
      speed: 0.55 + rand() * 0.75,
      phase: rand() * Math.PI * 2,
    });
    fireflyPositions[i * 3] = bx;
    fireflyPositions[i * 3 + 1] = by;
    fireflyPositions[i * 3 + 2] = bz;
  }

  const fireflyGeo = trackGeo(new THREE.BufferGeometry());
  const fireflyPosAttr = new THREE.BufferAttribute(fireflyPositions, 3);
  fireflyGeo.setAttribute('position', fireflyPosAttr);

  const fireflyMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xffdf78,
      map: softGlowTex ?? undefined,
      size: isMinecraft ? 0.34 : 0.28,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const fireflyPoints = new THREE.Points(fireflyGeo, fireflyMat);
  fireflyPoints.name = 'LivingFireflies';
  fireflyPoints.frustumCulled = false;
  fireflyPoints.raycast = noopRaycast;
  fireflyPoints.visible = false;
  root.add(fireflyPoints);

  // =========================================================================
  // 6. RISING PHOENIX EMBERS (72 Vitality-Reactive Sparks from Town Hall)
  // =========================================================================
  const EMBER_COUNT = 72;
  const emberSeeds: EmberSeed[] = [];
  const emberPositions = new Float32Array(EMBER_COUNT * 3);
  for (let i = 0; i < EMBER_COUNT; i++) {
    emberSeeds.push({
      angle: rand() * Math.PI * 2,
      radius: (isMinecraft ? 0.55 : 0.35) + rand() * (isMinecraft ? 2.6 : 1.8),
      speed: 0.28 + rand() * 0.44,
      offset: rand() * 6.0,
      swirl: 0.24 + rand() * 0.32,
    });
  }
  const emberGeo = trackGeo(new THREE.BufferGeometry());
  const emberPosAttr = new THREE.BufferAttribute(emberPositions, 3);
  emberGeo.setAttribute('position', emberPosAttr);

  const emberMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xffa64d,
      map: softGlowTex ?? undefined,
      size: isMinecraft ? 0.38 : 0.3,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.name = 'LivingPhoenixEmbers';
  emberPoints.frustumCulled = false;
  emberPoints.raycast = noopRaycast;
  root.add(emberPoints);

  // =========================================================================
  // 7. HABIT-REACTIVE CITY VITALITY HALOS (Masjid, Phoenix, Gym, UKH Uni)
  // =========================================================================
  const makeVitalityHalo = (
    name: string,
    hex: number,
    pos: THREE.Vector3,
    offsetY: number,
    baseScale: number
  ): { sprite: THREE.Sprite; mat: THREE.SpriteMaterial; baseScale: number } => {
    const mat = trackMat(
      new THREE.SpriteMaterial({
        map: softGlowTex ?? undefined,
        color: hex,
        transparent: true,
        opacity: 0.15,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const sprite = new THREE.Sprite(mat);
    sprite.name = name;
    sprite.position.set(pos.x, pos.y + offsetY, pos.z);
    sprite.scale.set(baseScale, baseScale, 1);
    sprite.raycast = noopRaycast;
    root.add(sprite);
    return { sprite, mat, baseScale };
  };

  const masjidHalo = makeVitalityHalo(
    'LivingMasjidRadiance',
    0x34d399,
    buildingPositions.masjid,
    isMinecraft ? 6.2 : 4.2,
    isMinecraft ? 7.2 : 4.4
  );
  const masjidGoldHalo = makeVitalityHalo(
    'LivingMasjidGoldCore',
    0xfbbf24,
    buildingPositions.masjid,
    isMinecraft ? 6.4 : 4.35,
    isMinecraft ? 4.4 : 2.7
  );
  const phoenixHalo = makeVitalityHalo(
    'LivingPhoenixRadiance',
    0xff8c38,
    buildingPositions.townhall,
    isMinecraft ? 7.4 : 5.7,
    isMinecraft ? 7.8 : 4.8
  );
  const gymHalo = makeVitalityHalo(
    'LivingGymSkylight',
    0xff6b4a,
    buildingPositions.gym,
    isMinecraft ? 4.4 : 2.5,
    isMinecraft ? 6.2 : 3.6
  );
  const uniHalo = makeVitalityHalo(
    'LivingUniLanternGlow',
    0xeab308,
    buildingPositions.university,
    isMinecraft ? 4.2 : 3.1,
    isMinecraft ? 6.0 : 3.8
  );

  // =========================================================================
  // 8. DOORWAY THRESHOLD BEACON / SHIMMER (Walking Mode Proximity Indicator)
  // =========================================================================
  const thresholdGroup = new THREE.Group();
  thresholdGroup.name = 'LivingDoorwayThreshold';
  thresholdGroup.visible = false;

  const thresholdRingGeo = trackGeo(new THREE.RingGeometry(0.62, 0.92, 32));
  const thresholdRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const thresholdRing = new THREE.Mesh(thresholdRingGeo, thresholdRingMat);
  thresholdRing.rotation.x = -Math.PI * 0.5;
  thresholdRing.position.y = 0.04;
  thresholdRing.raycast = noopRaycast;

  const thresholdBeamGeo = trackGeo(new THREE.CylinderGeometry(0.76, 0.84, 1.35, 24, 1, true));
  const thresholdBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      map: shimmerTex ?? undefined,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const thresholdBeam = new THREE.Mesh(thresholdBeamGeo, thresholdBeamMat);
  thresholdBeam.position.y = 0.7;
  thresholdBeam.raycast = noopRaycast;

  thresholdGroup.add(thresholdRing, thresholdBeam);
  root.add(thresholdGroup);

  scene.add(root);

  // =========================================================================
  // PRE-ALLOCATED SCRATCH OBJECTS (ZERO PER-FRAME GC ALLOCATIONS!)
  // =========================================================================
  const tmpDummy = new THREE.Object3D();
  const tmpBirdPos = new THREE.Vector3();
  const tmpWingPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const tmpScale = new THREE.Vector3(1, 1, 1);
  const tmpMatrix = new THREE.Matrix4();

  const cloudDayColor = new THREE.Color(0xf6faff);
  const cloudDuskColor = new THREE.Color(0xffbf86);
  const cloudNightColor = new THREE.Color(0x3a4c70);
  const cloudOvercastColor = new THREE.Color(0x6b7d94);
  const cloudTargetColor = new THREE.Color();

  const birdDayColor = new THREE.Color(0x232938);
  const birdDuskColor = new THREE.Color(0x1f1924);

  const masjidEmerald = new THREE.Color(0x34d399);
  const masjidGold = new THREE.Color(0xfbbf24);
  const thresholdTargetColor = new THREE.Color(0xf59e0b);

  // Smoothed state values
  let curMoonOp = 0;
  let curStarOp = 0;
  let curBirdOp = 0.85;
  let curFireflyOp = 0;
  let curMasjidGlow = DEFAULT_CITY_VITALITY.masjidGlow;
  let curPhoenixPower = DEFAULT_CITY_VITALITY.phoenixPower;
  let curGymGlow = 0.12;
  let curUniGlow = 0.12;
  let curThresholdOp = 0;
  let activeThresholdId: BuildingId | null = null;

  const updateClouds = (t: number) => {
    const halfSpan = cloudSpanX * 0.5;
    for (let i = 0; i < cloudPuffs.length; i++) {
      const p = cloudPuffs[i];
      const wrappedX = ((((p.baseX + t * p.speed + halfSpan) % cloudSpanX) + cloudSpanX) % cloudSpanX) - halfSpan;
      tmpDummy.position.set(wrappedX + p.ox, p.y + p.oy, p.z + p.oz);
      tmpDummy.rotation.set(0, 0, 0);
      tmpDummy.scale.set(p.sx, p.sy, p.sz);
      tmpDummy.updateMatrix();
      cloudInst.setMatrixAt(i, tmpDummy.matrix);
    }
    cloudInst.instanceMatrix.needsUpdate = true;
  };

  const updateBirds = (t: number) => {
    for (let i = 0; i < BIRD_COUNT; i++) {
      const b = birdSeeds[i];
      const a = t * b.orbitSpeed + b.phase;
      const x = b.centerX + Math.cos(a) * b.radiusX;
      const z = b.figureEight
        ? b.centerZ + Math.sin(a * 2) * b.radiusZ * 0.65
        : b.centerZ + Math.sin(a) * b.radiusZ;
      const y = b.baseY + Math.sin(t * 0.9 + b.phase) * b.bobAmp;

      // Tangent velocity for heading yaw
      const vx = -Math.sin(a) * b.radiusX * b.orbitSpeed;
      const vz = b.figureEight
        ? Math.cos(a * 2) * 2 * b.radiusZ * 0.65 * b.orbitSpeed
        : Math.cos(a) * b.radiusZ * b.orbitSpeed;
      const headingYaw = Math.atan2(vx, vz);

      // Periodic glide vs gentle wingbeat
      const glideWave = Math.sin(t * 0.55 + b.phase);
      const flapAmp = glideWave > 0.35 ? 0.08 : 0.48;
      const flapAngle = Math.sin(t * b.flapSpeed + b.phase) * flapAmp + 0.14;
      const bankRoll = b.orbitSpeed > 0 ? -0.14 : 0.14;

      tmpBirdPos.set(x, y, z);
      tmpScale.setScalar(b.scale);

      // Left wing
      tmpEuler.set(0, headingYaw, bankRoll - flapAngle, 'YXZ');
      tmpQuat.setFromEuler(tmpEuler);
      tmpWingPos.copy(tmpBirdPos);
      tmpMatrix.compose(tmpWingPos, tmpQuat, tmpScale);
      leftWingInst.setMatrixAt(i, tmpMatrix);

      // Right wing
      tmpEuler.set(0, headingYaw, bankRoll + flapAngle, 'YXZ');
      tmpQuat.setFromEuler(tmpEuler);
      tmpMatrix.compose(tmpWingPos, tmpQuat, tmpScale);
      rightWingInst.setMatrixAt(i, tmpMatrix);
    }
    leftWingInst.instanceMatrix.needsUpdate = true;
    rightWingInst.instanceMatrix.needsUpdate = true;
  };

  // Initialize frame 0 buffers
  updateClouds(0);
  updateBirds(0);

  const update = (params: LivingAtmosphereUpdateParams): void => {
    const { elapsed, dt, mood, camPos, vitality, weatherTint, nearbyBuilding, isFps, reducedMotion } = params;
    const t = reducedMotion ? 0 : elapsed;
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-3.4 * Math.min(dt, 0.1));
    const fastAlpha = reducedMotion ? 1 : 1 - Math.exp(-6.5 * Math.min(dt, 0.1));

    const isNight = mood === 'night';
    const isDuskOrDawn = mood === 'dusk' || mood === 'dawn';
    const clearSkyFactor = Math.max(0.22, 1 - weatherTint * 0.82);

    // 1. Hijri Lunar-Phase Crescent Moon
    const targetMoonOp = (isNight ? 0.98 : isDuskOrDawn ? 0.42 : 0.0) * clearSkyFactor;
    curMoonOp += (targetMoonOp - curMoonOp) * alpha;
    moonMat.opacity = curMoonOp;
    moonSprite.visible = curMoonOp > 0.015;
    if (moonSprite.visible) {
      moonSprite.position.copy(camPos).addScaledVector(moonDir, moonDist);
    }

    // 2. Twinkling Starfield
    const targetStarOp = (isNight ? 0.96 : isDuskOrDawn ? 0.34 : 0.0) * clearSkyFactor;
    curStarOp += (targetStarOp - curStarOp) * alpha;
    starUniforms.uOpacity.value = curStarOp;
    starUniforms.uTime.value = t;
    starPoints.visible = curStarOp > 0.015;
    if (starPoints.visible) {
      starPoints.position.copy(camPos);
    }

    // 3. Drifting Layered 3D Clouds
    if (isNight) {
      cloudTargetColor.copy(cloudNightColor);
    } else if (isDuskOrDawn) {
      cloudTargetColor.copy(cloudDuskColor);
    } else {
      cloudTargetColor.copy(cloudDayColor);
    }
    if (weatherTint > 0.01) {
      cloudTargetColor.lerp(cloudOvercastColor, Math.min(0.85, weatherTint * 1.1));
    }
    cloudMat.color.lerp(cloudTargetColor, alpha);
    const baseCloudOp = isMinecraft
      ? isNight
        ? 0.28
        : isDuskOrDawn
          ? 0.46
          : 0.54
      : isNight
        ? 0.38
        : isDuskOrDawn
          ? 0.72
          : 0.78;
    const targetCloudOp = Math.min(0.92, baseCloudOp + weatherTint * 0.22);
    cloudMat.opacity += (targetCloudOp - cloudMat.opacity) * alpha;
    if (!reducedMotion) {
      updateClouds(t);
    }

    // 4. Daytime Soaring Birds
    const targetBirdOp = (isNight ? 0.0 : isDuskOrDawn ? 0.62 : 0.88) * Math.max(0, 1 - weatherTint * 1.45);
    curBirdOp += (targetBirdOp - curBirdOp) * alpha;
    birdMat.opacity = curBirdOp;
    birdMat.color.lerp(isDuskOrDawn ? birdDuskColor : birdDayColor, alpha);
    const showBirds = curBirdOp > 0.02;
    leftWingInst.visible = showBirds;
    rightWingInst.visible = showBirds;
    if (showBirds && !reducedMotion) {
      updateBirds(t);
    }

    // 5. Nighttime Fireflies
    const targetFireflyOp = (isNight ? 0.86 : isDuskOrDawn ? 0.46 : 0.0) * Math.max(0.25, 1 - weatherTint * 0.8);
    curFireflyOp += (targetFireflyOp - curFireflyOp) * alpha;
    const fireflyPulse = reducedMotion ? 1 : 0.82 + 0.18 * Math.sin(t * 2.4);
    fireflyMat.opacity = curFireflyOp * fireflyPulse;
    fireflyPoints.visible = curFireflyOp > 0.015;
    if (fireflyPoints.visible && !reducedMotion) {
      for (let i = 0; i < FIREFLY_COUNT; i++) {
        const s = fireflySeeds[i];
        fireflyPositions[i * 3] = s.baseX + Math.sin(t * s.speed + s.phase) * s.driftX;
        fireflyPositions[i * 3 + 1] = s.baseY + Math.sin(t * s.speed * 1.35 + s.phase * 1.7) * s.driftY;
        fireflyPositions[i * 3 + 2] = s.baseZ + Math.cos(t * s.speed * 0.92 + s.phase) * s.driftZ;
      }
      fireflyPosAttr.needsUpdate = true;
    }

    // 6. Habit-Reactive Vitality Smoothing
    const targetMasjid = Math.max(0, Math.min(1, vitality.masjidGlow));
    const targetPhoenix = Math.max(0.08, Math.min(1, vitality.phoenixPower));
    const targetGym = vitality.gymActive ? 1.0 : 0.14;
    const targetUni = vitality.uniActive ? 1.0 : 0.14;

    curMasjidGlow += (targetMasjid - curMasjidGlow) * alpha;
    curPhoenixPower += (targetPhoenix - curPhoenixPower) * alpha;
    curGymGlow += (targetGym - curGymGlow) * alpha;
    curUniGlow += (targetUni - curUniGlow) * alpha;

    // Rising Phoenix Embers (density & rise height scale with phoenixPower!)
    const activeEmbers = Math.max(12, Math.round(EMBER_COUNT * (0.22 + curPhoenixPower * 0.78)));
    const emberRiseHeight = (isMinecraft ? 6.2 : 4.2) + curPhoenixPower * (isMinecraft ? 7.8 : 5.4);
    const emberBaseY = townPos.y + (isMinecraft ? 2.2 : 1.4);
    for (let i = 0; i < EMBER_COUNT; i++) {
      if (i >= activeEmbers) {
        emberPositions[i * 3] = 0;
        emberPositions[i * 3 + 1] = -999;
        emberPositions[i * 3 + 2] = 0;
        continue;
      }
      const s = emberSeeds[i];
      const cycle = ((t * (s.speed * (0.8 + curPhoenixPower * 0.55)) + s.offset) % 6.0) / 6.0;
      const a = s.angle + t * s.swirl;
      const r = s.radius * (1 - cycle * 0.45);
      emberPositions[i * 3] = townPos.x + Math.cos(a) * r;
      emberPositions[i * 3 + 1] = emberBaseY + cycle * emberRiseHeight;
      emberPositions[i * 3 + 2] = townPos.z + Math.sin(a) * r;
    }
    emberPosAttr.needsUpdate = true;
    const emberTimeMult = isNight ? 1.0 : isDuskOrDawn ? 0.88 : 0.58;
    emberMat.opacity = (0.28 + curPhoenixPower * 0.64) * emberTimeMult;

    // 7. Habit-Reactive Landmark Glow Halos
    const nightBoost = isNight ? 1.15 : isDuskOrDawn ? 0.92 : 0.48;
    const haloPulse = reducedMotion ? 0 : Math.sin(t * 2.1) * 0.06;

    // Masjid emerald-gold dome radiance
    masjidHalo.mat.color.copy(masjidEmerald).lerp(masjidGold, curMasjidGlow * 0.38);
    masjidHalo.mat.opacity = (0.08 + curMasjidGlow * 0.62) * nightBoost;
    masjidHalo.sprite.scale.setScalar(masjidHalo.baseScale * (0.82 + curMasjidGlow * 0.45 + haloPulse));

    masjidGoldHalo.mat.opacity = (0.04 + curMasjidGlow * 0.52) * nightBoost;
    masjidGoldHalo.sprite.scale.setScalar(masjidGoldHalo.baseScale * (0.78 + curMasjidGlow * 0.48 - haloPulse));

    // Central Phoenix monument fire halo
    phoenixHalo.mat.opacity = (0.14 + curPhoenixPower * 0.68) * nightBoost;
    phoenixHalo.sprite.scale.setScalar(phoenixHalo.baseScale * (0.76 + curPhoenixPower * 0.56 + haloPulse));

    // Phoenix Gym skylight warmth
    gymHalo.mat.opacity = curGymGlow * 0.52 * nightBoost;
    gymHalo.sprite.scale.setScalar(gymHalo.baseScale * (0.78 + curGymGlow * 0.36));

    // UKH University courtyard lantern glow
    uniHalo.mat.opacity = curUniGlow * 0.54 * nightBoost;
    uniHalo.sprite.scale.setScalar(uniHalo.baseScale * (0.78 + curUniGlow * 0.36));

    // 8. Walking Mode Doorway Threshold Beacon / Shimmer
    const showThreshold = isFps && nearbyBuilding !== null;
    if (showThreshold && nearbyBuilding) {
      if (activeThresholdId !== nearbyBuilding) {
        activeThresholdId = nearbyBuilding;
        const doorPos = doorwayPositions?.[nearbyBuilding] ?? buildingPositions[nearbyBuilding];
        thresholdGroup.position.set(doorPos.x, doorPos.y, doorPos.z);
        thresholdTargetColor.setHex(BUILDING_ACCENT_HEX[nearbyBuilding]);
        thresholdRingMat.color.copy(thresholdTargetColor);
        thresholdBeamMat.color.copy(thresholdTargetColor);
      }
    }
    const targetThresholdOp = showThreshold ? 1.0 : 0.0;
    curThresholdOp += (targetThresholdOp - curThresholdOp) * fastAlpha;
    thresholdGroup.visible = curThresholdOp > 0.015;
    if (thresholdGroup.visible) {
      const shimmerPulse = reducedMotion ? 1.0 : 0.82 + 0.18 * Math.sin(t * 3.8);
      thresholdRingMat.opacity = curThresholdOp * 0.72 * shimmerPulse;
      thresholdBeamMat.opacity = curThresholdOp * 0.34 * shimmerPulse;
      const ringScale = reducedMotion ? 1.0 : 0.96 + 0.08 * Math.sin(t * 2.6);
      thresholdRing.scale.setScalar(ringScale);
      thresholdBeam.rotation.y = t * 0.65;
    }
  };

  const dispose = (): void => {
    scene.remove(root);
    cloudInst.dispose();
    leftWingInst.dispose();
    rightWingInst.dispose();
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
    root,
    update,
    dispose,
  };
}
