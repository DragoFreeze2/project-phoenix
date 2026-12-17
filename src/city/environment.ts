import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildingId } from '../types/phoenix';
import type { MoodConfig } from './atmosphere';
import { createPlazaMaps, createTravertineMaps } from './textures';

/**
 * Merges static THREE.Mesh children inside a group by shared material & shadow flags
 * to drastically cut draw calls while preserving 100% of geometric detail & raycasting.
 */
export function optimizeStaticGroup(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();

  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      meshes: THREE.Mesh[];
    }
  >();

  // Mark descendants of any noMerge container as noMerge
  const skipSet = new Set<THREE.Object3D>();
  root.traverse((obj) => {
    if (obj.userData.noMerge) {
      obj.traverse((child) => skipSet.add(child));
    }
  });

  root.traverse((obj) => {
    if (skipSet.has(obj)) return;
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh) return;
    if (Array.isArray(obj.material)) return;
    if (obj.material instanceof THREE.ShaderMaterial) return;
    if (obj.material.transparent) return;
    if (obj.geometry.getAttribute('color')) return; // keep vertex-colored mountains separate

    const key = `${obj.material.uuid}_${obj.castShadow ? 1 : 0}_${obj.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: obj.material,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        meshes: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(obj);
  });

  const relMatrix = new THREE.Matrix4();
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;
    const prepared: THREE.BufferGeometry[] = [];
    for (const mesh of bucket.meshes) {
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      relMatrix.multiplyMatrices(invRoot, mesh.matrixWorld);
      g.applyMatrix4(relMatrix);
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      const posAttr = g.getAttribute('position');
      if (!g.getAttribute('uv')) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
      }
      // Strip non-standard attributes so mergeGeometries never fails on mismatch
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          g.deleteAttribute(attrName);
        }
      }
      prepared.push(g);
    }

    const merged = mergeGeometries(prepared, false);
    prepared.forEach((g) => g.dispose());
    if (!merged) continue;

    for (const mesh of bucket.meshes) {
      mesh.parent?.remove(mesh);
      mesh.geometry.dispose();
    }

    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    if (root.userData.buildingId) {
      mergedMesh.userData.buildingId = root.userData.buildingId;
    }
    root.add(mergedMesh);
  }
}

export interface BuildingPlacement {
  id: BuildingId;
  pos: [number, number, number];
  rotY: number;
  labelHeight: number;
  focusTargetY: number;
  focusOffset: [number, number, number];
  ringRadius: number;
}

/** Single source of truth for all 8 Erbil Citadel landmarks, avenues, bridges & camera targets. */
export const BUILDING_LAYOUT: BuildingPlacement[] = [
  {
    id: 'townhall',
    pos: [0, 0.52, 0],
    rotY: 0,
    labelHeight: 7.45,
    focusTargetY: 3.1,
    focusOffset: [0, 5.2, 11.2],
    ringRadius: 2.38,
  },
  {
    id: 'masjid',
    pos: [5.4, 0, -5.4],
    rotY: -Math.PI / 4,
    labelHeight: 5.55,
    focusTargetY: 2.35,
    focusOffset: [-5.6, 4.0, 5.6],
    ringRadius: 2.55,
  },
  {
    id: 'restaurant',
    pos: [5.4, 0, 5.4],
    rotY: (-3 * Math.PI) / 4,
    labelHeight: 3.35,
    focusTargetY: 1.5,
    focusOffset: [-5.6, 3.4, -5.6],
    ringRadius: 2.55,
  },
  {
    id: 'dojo',
    pos: [-5.4, 0, 5.4],
    rotY: (3 * Math.PI) / 4,
    labelHeight: 4.35,
    focusTargetY: 1.85,
    focusOffset: [5.6, 3.6, -5.6],
    ringRadius: 2.55,
  },
  {
    id: 'gym',
    pos: [-5.4, 0, -5.4],
    rotY: Math.PI / 4,
    labelHeight: 3.55,
    focusTargetY: 1.65,
    focusOffset: [5.6, 3.6, 5.6],
    ringRadius: 2.35,
  },
  {
    id: 'university',
    pos: [0, 0, -7.8],
    rotY: 0,
    labelHeight: 6.4,
    focusTargetY: 2.6,
    focusOffset: [0, 4.6, 8.8],
    ringRadius: 2.45,
  },
  {
    id: 'cinema',
    pos: [-7.8, 0, 0],
    rotY: Math.PI / 2,
    labelHeight: 5.4,
    focusTargetY: 2.35,
    focusOffset: [8.6, 4.4, 0],
    ringRadius: 2.45,
  },
  {
    id: 'vault',
    pos: [7.8, 0, 0],
    rotY: -Math.PI / 2,
    labelHeight: 5.1,
    focusTargetY: 2.25,
    focusOffset: [-8.6, 4.4, 0],
    ringRadius: 2.45,
  },
];

const SEA_WATER_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SEA_WATER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyMid;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vWorldPos;

  void main() {
    vec2 p = vWorldPos.xz;
    float r = length(p);

    // Distance-attenuated gentle swells + fine shimmer ripples (eliminates horizon banding)
    float camDist = length(cameraPosition - vWorldPos);
    float waveFade = smoothstep(72.0, 16.0, camDist);
    float w1 = sin(p.x * 0.65 + p.y * 0.48 + uTime * 0.72) * cos(p.y * 0.52 - uTime * 0.55);
    float w2 = sin(p.x * 1.45 - p.y * 1.22 - uTime * 1.15) * 0.45;
    float w3 = cos(r * 1.85 - uTime * 1.25) * 0.25;
    float amp = 0.032 * waveFade + 0.004;
    vec3 N = normalize(vec3((w1 + w2) * amp, 1.0, (w2 - w3) * amp));

    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 3.4);

    // Subtle coastal shallow turquoise near citadel cliffs -> deeper cobalt basin outward
    float coast = 1.0 - smoothstep(12.2, 26.0, r);
    vec3 waterBase = mix(uDeepColor, uShallowColor, coast * 0.72);

    // Balanced sky reflection (preserves deep turquoise/blue water tint instead of washing to grey)
    vec3 skyRefl = mix(uSkyMid, uSkyHorizon, clamp(fresnel * 1.15, 0.0, 1.0));
    vec3 col = mix(waterBase, skyRefl, clamp(0.14 + fresnel * 0.54, 0.0, 0.68));

    // Sun / moon shimmer path across the water
    vec3 L = normalize(vec3(uSunDir.x, max(0.14, uSunDir.y + 0.16), uSunDir.z));
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 110.0) * 1.55 + pow(max(dot(N, H), 0.0), 22.0) * 0.24;
    col += uSunColor * spec * (0.4 + 0.6 * fresnel);

    // Gentle concentric shoreline ripple foam right against the citadel retaining wall
    float shoreDist = r - 12.45;
    float foamWave = 0.5 + 0.5 * sin(shoreDist * 9.0 - uTime * 2.1 + w1 * 1.4);
    float shoreMask = smoothstep(1.35, 0.0, abs(shoreDist - 0.35)) * smoothstep(0.35, 0.85, foamWave);
    col = mix(col, mix(uSkyHorizon, vec3(1.0), 0.35), shoreMask * 0.28);

    // Soft atmospheric horizon mist blending gently into mountain base without wiping mid-water color
    float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity * 0.78, 2.0));
    float radialFade = smoothstep(64.0, 152.0, r);
    col = mix(col, uFogColor, clamp(max(fogFactor * 0.85, radialFade * 0.78), 0.0, 0.88));

    gl_FragColor = vec4(col, 1.0);
  }
`;

const CANAL_WATER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunColor;
  uniform float uLampStrength;

  varying vec3 vWorldPos;

  void main() {
    vec2 p = vWorldPos.xz;
    float r = length(p);
    float ang = atan(p.y, p.x);

    // Subtle concentric ripples & warm caustic shimmer inside reflecting canal
    float c1 = sin(p.x * 4.2 + uTime * 1.35) * cos(p.y * 4.2 - uTime * 1.1);
    float c2 = sin(ang * 8.0 + r * 6.5 - uTime * 1.8);
    float caustic = smoothstep(0.15, 0.92, 0.5 + 0.35 * c1 + 0.22 * c2);

    vec3 N = normalize(vec3(c1 * 0.06, 1.0, c2 * 0.05));
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);

    vec3 baseCol = mix(uDeepColor, uShallowColor, 0.48 + caustic * 0.32);
    vec3 col = mix(baseCol, uSkyHorizon, clamp(0.18 + fresnel * 0.58, 0.0, 0.78));

    // Warm golden Town Hall spire & lantern reflection shimmer
    float warmGlint = pow(caustic, 3.0) * (0.14 + uLampStrength * 0.14);
    col += uSunColor * warmGlint;

    gl_FragColor = vec4(col, 0.94);
  }
`;

/** Sculpted concentric Zagros mountain silhouette ring with vertex altitude shading. */
function createZagrosMountainRing(
  innerR: number,
  outerR: number,
  maxHeight: number,
  seedPhase: number,
  color: THREE.Color
): THREE.Mesh {
  const segs = 96;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const baseTint = new THREE.Color(0xcbd6df);
  const peakTint = new THREE.Color(0x8a95a3);
  const tmpCol = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    // Multi-harmonic Zagros ridge profile
    const h1 = Math.sin(a * 5.0 + seedPhase) * 0.5 + 0.5;
    const h2 = Math.cos(a * 11.0 - seedPhase * 1.4) * 0.5 + 0.5;
    const h3 = Math.sin(a * 19.0 + seedPhase * 2.1) * 0.5 + 0.5;
    const h4 = Math.abs(Math.sin(a * 3.0 + seedPhase * 0.7));
    const ridgeH =
      maxHeight * (0.28 + 0.44 * Math.pow(h1, 1.4) + 0.2 * h2 + 0.08 * h3) * (0.72 + 0.28 * h4);

    // Inner shoreline foot (y = -2.5) softened with light horizon mist
    positions.push(ca * innerR, -2.5, sa * innerR);
    colors.push(baseTint.r, baseTint.g, baseTint.b);

    // Mountain ridge crest
    const midR = innerR + (outerR - innerR) * 0.46;
    positions.push(ca * midR, -2.5 + ridgeH, sa * midR);
    const peakMix = Math.min(1, ridgeH / maxHeight);
    tmpCol.copy(baseTint).lerp(peakTint, 0.35 + peakMix * 0.55);
    colors.push(tmpCol.r, tmpCol.g, tmpCol.b);

    // Outer foot
    positions.push(ca * outerR, -2.8, sa * outerR);
    colors.push(baseTint.r * 0.9, baseTint.g * 0.9, baseTint.b * 0.9);
  }

  for (let i = 0; i < segs; i++) {
    const base = i * 3;
    const next = (i + 1) * 3;
    // Inner face (facing inward toward citadel)
    indices.push(base, base + 1, next);
    indices.push(next, base + 1, next + 1);
    // Outer face
    indices.push(base + 1, base + 2, next + 1);
    indices.push(next + 1, base + 2, next + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: color.clone(),
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.02,
    flatShading: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  return mesh;
}

/** True arched limestone footbridge spanning the reflecting canal (zero water Z-fighting). */
function createArchedBridgeGeometry(width: number, span: number, archRise: number): THREE.ExtrudeGeometry {
  const half = span * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-half, -0.08);
  s.lineTo(-half, 0.04);
  s.quadraticCurveTo(0, archRise + 0.14, half, 0.04);
  s.lineTo(half, -0.08);
  s.lineTo(half - 0.14, -0.08);
  s.quadraticCurveTo(0, archRise - 0.02, -half + 0.14, -0.08);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  // Center width along Z, then rotate so span runs along Z and width runs along X
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(Math.PI / 2);
  return geo;
}

export interface EnvironmentSystem {
  group: THREE.Group;
  update: (elapsed: number, mood: MoodConfig, reducedMotion: boolean) => void;
  updateFoliageOcclusion: (
    camPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    dt: number,
    reducedMotion: boolean
  ) => void;
}

export function createCitadelEnvironment(scene: THREE.Scene, initialMood: MoodConfig): EnvironmentSystem {
  const group = new THREE.Group();

  const plazaMaps = createPlazaMaps();
  const travertineMaps = createTravertineMaps(4, 1);
  const stoneDetailMaps = createTravertineMaps(2, 2);

  const travertineMat = new THREE.MeshStandardMaterial({
    map: travertineMaps.map,
    bumpMap: travertineMaps.bumpMap,
    bumpScale: 0.035,
    roughnessMap: travertineMaps.roughnessMap,
    roughness: 0.86,
    metalness: 0.04,
  });

  const limestoneTrimMat = new THREE.MeshStandardMaterial({
    map: stoneDetailMaps.map,
    bumpMap: stoneDetailMaps.bumpMap,
    bumpScale: 0.028,
    roughnessMap: stoneDetailMaps.roughnessMap,
    color: 0xe6dac4,
    roughness: 0.82,
    metalness: 0.05,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd8a856,
    roughness: 0.28,
    metalness: 0.84,
  });

  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: 0x3b3530,
    roughness: 0.9,
    metalness: 0.06,
  });

  // =========================================================================
  // 1. VAST SURROUNDING GLSL REFLECTIVE WATER SEA (y = -2.2)
  // =========================================================================
  const seaUniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: initialMood.waterDeep.clone() },
    uShallowColor: { value: initialMood.waterShallow.clone() },
    uSkyHorizon: { value: initialMood.horizon.clone() },
    uSkyMid: { value: initialMood.mid.clone() },
    uSunDir: { value: initialMood.skySunDir.clone() },
    uSunColor: { value: initialMood.waterSpecular.clone() },
    uFogColor: { value: initialMood.fogColor.clone() },
    uFogDensity: { value: initialMood.fogDensity },
  };
  const seaMesh = new THREE.Mesh(
    new THREE.CircleGeometry(156, 72),
    new THREE.ShaderMaterial({
      uniforms: seaUniforms,
      vertexShader: SEA_WATER_VERTEX,
      fragmentShader: SEA_WATER_FRAGMENT,
      fog: false,
    })
  );
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.y = -2.2;
  group.add(seaMesh);

  // =========================================================================
  // 2. LAYERED DISTANT ZAGROS MOUNTAIN SILHOUETTES (2 concentric rings)
  // =========================================================================
  const mountainNear = createZagrosMountainRing(62, 82, 13.5, 0.7, initialMood.mountainNear);
  const mountainFar = createZagrosMountainRing(84, 112, 22.0, 2.35, initialMood.mountainFar);
  group.add(mountainNear, mountainFar);

  // =========================================================================
  // 3. TIER 0 — FORTIFIED ERBIL CITADEL BASTION CLIFFS (y = -2.25 .. 0.0)
  // =========================================================================
  // Wet dark-stone shoreline plinth rising from water
  const shoreline = new THREE.Mesh(
    new THREE.CylinderGeometry(12.48, 12.92, 0.42, 48),
    new THREE.MeshStandardMaterial({ color: 0x433b33, roughness: 0.72, metalness: 0.12 })
  );
  shoreline.position.y = -2.08;
  shoreline.receiveShadow = true;
  group.add(shoreline);

  // Main fortified sandstone bastion wall
  const bastionWall = new THREE.Mesh(
    new THREE.CylinderGeometry(12.16, 12.56, 2.02, 48, 1, true),
    travertineMat
  );
  bastionWall.position.y = -1.01;
  bastionWall.receiveShadow = true;
  bastionWall.castShadow = true;
  group.add(bastionWall);

  // 16 Instanced Architectural Stone Buttress Piers + 16 Recessed Blind-Arch Alcoves
  const buttressCount = 16;
  const buttressGeo = new THREE.BoxGeometry(0.68, 2.12, 0.62);
  const buttressInst = new THREE.InstancedMesh(buttressGeo, limestoneTrimMat, buttressCount);
  buttressInst.castShadow = true;
  buttressInst.receiveShadow = true;

  const alcoveGeo = new THREE.BoxGeometry(1.38, 1.16, 0.07);
  const alcoveMat = new THREE.MeshStandardMaterial({
    map: stoneDetailMaps.map,
    bumpMap: stoneDetailMaps.bumpMap,
    bumpScale: 0.03,
    color: 0xb7a68e,
    roughness: 0.92,
    metalness: 0.03,
  });
  const alcoveInst = new THREE.InstancedMesh(alcoveGeo, alcoveMat, buttressCount);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < buttressCount; i++) {
    const a = (i / buttressCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 12.34, -1.02, Math.sin(a) * 12.34);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    buttressInst.setMatrixAt(i, dummy.matrix);

    const aMid = a + Math.PI / buttressCount;
    dummy.position.set(Math.cos(aMid) * 12.32, -0.96, Math.sin(aMid) * 12.32);
    dummy.rotation.set(0, -aMid + Math.PI / 2, 0);
    dummy.updateMatrix();
    alcoveInst.setMatrixAt(i, dummy.matrix);
  }
  buttressInst.instanceMatrix.needsUpdate = true;
  alcoveInst.instanceMatrix.needsUpdate = true;
  group.add(buttressInst, alcoveInst);

  // Carved Stone Promenade Parapet Rim & 32 Instanced Brass Bollards
  const parapet = new THREE.Mesh(new THREE.TorusGeometry(12.06, 0.22, 10, 64), limestoneTrimMat);
  parapet.rotation.x = Math.PI / 2;
  parapet.position.y = 0.08;
  parapet.receiveShadow = true;
  parapet.castShadow = true;
  group.add(parapet);

  const bollardCount = 32;
  const bollardGeo = new THREE.CylinderGeometry(0.055, 0.075, 0.34, 8);
  const bollardInst = new THREE.InstancedMesh(bollardGeo, brassMat, bollardCount);
  for (let i = 0; i < bollardCount; i++) {
    const a = (i / bollardCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 12.06, 0.34, Math.sin(a) * 12.06);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollardInst.setMatrixAt(i, dummy.matrix);
  }
  bollardInst.instanceMatrix.needsUpdate = true;
  group.add(bollardInst);

  // =========================================================================
  // 4. TIER 1 — SUNLIT TRAVERTINE PLAZA, GARDEN WEDGES & RADIAL AVENUES
  // =========================================================================
  const plazaDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(12.08, 12.08, 0.24, 64),
    new THREE.MeshStandardMaterial({
      map: plazaMaps.map,
      bumpMap: plazaMaps.bumpMap,
      bumpScale: 0.025,
      roughnessMap: plazaMaps.roughnessMap,
      roughness: 0.85,
      metalness: 0.05,
    })
  );
  plazaDeck.position.y = -0.12;
  plazaDeck.receiveShadow = true;
  group.add(plazaDeck);

  // Compute outer building angles sorted around the circle for clean midpoints
  const outerSpecs = BUILDING_LAYOUT.filter((b) => b.id !== 'townhall');
  const outerAngles = outerSpecs
    .map((b) => ({
      spec: b,
      angle: Math.atan2(b.pos[0], b.pos[2]), // 0 = +Z, +PI/2 = +X
    }))
    .sort((a, b) => a.angle - b.angle);

  // 4 Landscaped Cardinal Courtyard Garden Lawns (olive-emerald stepped turf wedges between avenues)
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0x4f6d43,
    roughness: 0.92,
    metalness: 0.02,
  });
  const gardenMidAngles: number[] = [];

  for (let i = 0; i < outerAngles.length; i++) {
    const a0 = outerAngles[i].angle;
    const a1 = i < outerAngles.length - 1 ? outerAngles[i + 1].angle : outerAngles[0].angle + Math.PI * 2;
    const mid = (a0 + a1) * 0.5;
    gardenMidAngles.push(mid);

    // Subtle wedge garden bed nestled safely between r=4.55 and r=10.65, well clear of 4-quadrant buildings
    const halfSpan = Math.min(0.3, (a1 - a0) * 0.28);
    const shape = new THREE.Shape();
    const rIn = 4.55;
    const rOut = 10.65;
    const steps = 10;
    for (let s = 0; s <= steps; s++) {
      const ang = mid - halfSpan + (s / steps) * (halfSpan * 2);
      const x = Math.sin(ang) * rOut;
      const y = Math.cos(ang) * rOut;
      if (s === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    for (let s = steps; s >= 0; s--) {
      const ang = mid - halfSpan + (s / steps) * (halfSpan * 2);
      shape.lineTo(Math.sin(ang) * rIn, Math.cos(ang) * rIn);
    }
    shape.closePath();

    // Stone curb underneath lawn
    const curbGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.07,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.06,
      bevelSegments: 1,
    });
    curbGeo.rotateX(Math.PI / 2);
    // Note: rotateX(+PI/2) maps (x, y, z) -> (x, -z, y), so shape (sin(a)*r, cos(a)*r) maps cleanly to (sin(a)*r, y, cos(a)*r)!
    const curbMesh = new THREE.Mesh(curbGeo, limestoneTrimMat);
    curbMesh.position.y = 0.07;
    curbMesh.receiveShadow = true;
    group.add(curbMesh);

    const lawnGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false });
    lawnGeo.rotateX(Math.PI / 2);
    const lawnMesh = new THREE.Mesh(lawnGeo, grassMat);
    lawnMesh.position.y = 0.095;
    lawnMesh.receiveShadow = true;
    group.add(lawnMesh);
  }

  // 4 Clean Radial Travertine Avenues (strictly outside canal r=3.55..5.65 — ZERO water Z-fighting!)
  const avenueMat = new THREE.MeshStandardMaterial({
    map: stoneDetailMaps.map,
    bumpMap: stoneDetailMaps.bumpMap,
    bumpScale: 0.02,
    color: 0xdfd3be,
    roughness: 0.8,
    metalness: 0.06,
  });
  const bridgeGeo = createArchedBridgeGeometry(1.16, 1.32, 0.24);
  const railGeo = createArchedBridgeGeometry(0.1, 1.32, 0.36);

  for (const spec of outerSpecs) {
    const dx = spec.pos[0];
    const dz = spec.pos[2];
    const dist = Math.hypot(dx, dz);
    const ux = dx / dist;
    const uz = dz / dist;
    const yaw = Math.atan2(dx, dz);

    // Outer avenue from canal rim (3.55) to building threshold (dist - 1.55)
    const startR = 3.55;
    const endR = Math.max(startR + 1.0, dist - 1.55);
    const segLen = endR - startR;
    const midR = (startR + endR) * 0.5;

    const ave = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.05, segLen), avenueMat);
    ave.position.set(ux * midR, 0.025, uz * midR);
    ave.rotation.y = yaw;
    ave.receiveShadow = true;
    group.add(ave);

    // Subtle brass center guide strip along every diagonal avenue
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.056, segLen - 0.18), brassMat);
    strip.position.set(ux * midR, 0.028, uz * midR);
    strip.rotation.y = yaw;
    group.add(strip);

    // Arched Stone Footbridge crossing the central reflecting canal (r = 3.02)
    const bridge = new THREE.Mesh(bridgeGeo, limestoneTrimMat);
    bridge.position.set(ux * 3.02, 0.02, uz * 3.02);
    bridge.rotation.y = yaw;
    bridge.castShadow = true;
    bridge.receiveShadow = true;
    group.add(bridge);

    // Low sculpted stone bridge parapets on both sides
    const perpX = Math.cos(yaw);
    const perpZ = -Math.sin(yaw);
    for (const side of [-0.54, 0.54]) {
      const rail = new THREE.Mesh(railGeo, limestoneTrimMat);
      rail.position.set(ux * 3.02 + perpX * side, 0.04, uz * 3.02 + perpZ * side);
      rail.rotation.y = yaw;
      group.add(rail);
    }
  }

  // =========================================================================
  // 5. TIER 2 — RECESSED GLSL REFLECTING CANAL & CENTRAL ACROPOLIS PODIUM
  // =========================================================================
  const canalBed = new THREE.Mesh(new THREE.RingGeometry(2.45, 3.55, 56), darkStoneMat);
  canalBed.rotation.x = -Math.PI / 2;
  canalBed.position.y = -0.005;
  group.add(canalBed);

  const canalUniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: initialMood.waterDeep.clone() },
    uShallowColor: { value: initialMood.waterShallow.clone() },
    uSkyHorizon: { value: initialMood.horizon.clone() },
    uSunColor: { value: initialMood.waterSpecular.clone() },
    uLampStrength: { value: initialMood.lampStrength },
  };
  const canalWater = new THREE.Mesh(
    new THREE.RingGeometry(2.54, 3.46, 64),
    new THREE.ShaderMaterial({
      uniforms: canalUniforms,
      vertexShader: SEA_WATER_VERTEX,
      fragmentShader: CANAL_WATER_FRAGMENT,
      transparent: true,
    })
  );
  canalWater.rotation.x = -Math.PI / 2;
  canalWater.position.y = 0.032;
  group.add(canalWater);

  // Carved inner & outer canal curbs
  const outerCanalCurb = new THREE.Mesh(new THREE.TorusGeometry(3.52, 0.09, 8, 56), limestoneTrimMat);
  outerCanalCurb.rotation.x = Math.PI / 2;
  outerCanalCurb.position.y = 0.06;
  group.add(outerCanalCurb);

  const innerCanalCurb = new THREE.Mesh(new THREE.TorusGeometry(2.56, 0.09, 8, 48), limestoneTrimMat);
  innerCanalCurb.rotation.x = Math.PI / 2;
  innerCanalCurb.position.y = 0.08;
  group.add(innerCanalCurb);

  // Elevated Central Limestone Acropolis Podium (y = 0.0 -> +0.52)
  const podiumStep1 = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.66, 0.28, 16), travertineMat);
  podiumStep1.position.y = 0.14;
  podiumStep1.receiveShadow = true;
  podiumStep1.castShadow = true;
  group.add(podiumStep1);

  const podiumStep2 = new THREE.Mesh(new THREE.CylinderGeometry(2.38, 2.48, 0.24, 16), limestoneTrimMat);
  podiumStep2.position.y = 0.4;
  podiumStep2.receiveShadow = true;
  podiumStep2.castShadow = true;
  group.add(podiumStep2);

  const podiumBrassRim = new THREE.Mesh(new THREE.TorusGeometry(2.39, 0.035, 8, 48), brassMat);
  podiumBrassRim.rotation.x = Math.PI / 2;
  podiumBrassRim.position.y = 0.52;
  group.add(podiumBrassRim);

  // =========================================================================
  // 6. INSTANCED 3-SPECIES BOTANICAL SUITE & HERITAGE STREET LAMPS
  // =========================================================================
  // --- Species 1: Slender Mediterranean / Erbil Cypresses (InstancedMesh) ---
  const cypressCoords: Array<[number, number, number]> = [];
  for (let i = 0; i < gardenMidAngles.length; i++) {
    const a = gardenMidAngles[i];
    // Two tall sentinel cypresses framing each cardinal garden wedge + outer promenade accent
    cypressCoords.push([Math.sin(a - 0.14) * 9.8, Math.cos(a - 0.14) * 9.8, 1.08 + (i % 2) * 0.18]);
    cypressCoords.push([Math.sin(a + 0.14) * 9.6, Math.cos(a + 0.14) * 9.6, 0.95 + ((i + 1) % 2) * 0.15]);
    cypressCoords.push([Math.sin(a) * 10.75, Math.cos(a) * 10.75, 1.2]);
  }

  const barkMat = new THREE.MeshStandardMaterial({ color: 0x543c2c, roughness: 0.92 });
  const cypressDarkMat = new THREE.MeshStandardMaterial({ color: 0x2a4930, roughness: 0.86 });
  const cypressMidMat = new THREE.MeshStandardMaterial({ color: 0x375d3b, roughness: 0.84 });

  const cCount = cypressCoords.length;
  const cTrunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.08, 0.55, 6), barkMat, cCount);
  const cTier1Inst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.34, 1.35, 7), cypressDarkMat, cCount);
  const cTier2Inst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.27, 1.15, 7), cypressMidMat, cCount);
  const cTier3Inst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.18, 0.92, 7), cypressDarkMat, cCount);
  cTier1Inst.castShadow = true;
  cTier2Inst.castShadow = true;

  cypressCoords.forEach(([x, z, sc], i) => {
    const rot = i * 1.17;
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(sc, sc, sc);

    dummy.position.set(x, 0.27 * sc, z);
    dummy.updateMatrix();
    cTrunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 0.98 * sc, z);
    dummy.updateMatrix();
    cTier1Inst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 1.55 * sc, z);
    dummy.updateMatrix();
    cTier2Inst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 2.08 * sc, z);
    dummy.updateMatrix();
    cTier3Inst.setMatrixAt(i, dummy.matrix);
  });
  cTrunkInst.instanceMatrix.needsUpdate = true;
  cTier1Inst.instanceMatrix.needsUpdate = true;
  cTier2Inst.instanceMatrix.needsUpdate = true;
  cTier3Inst.instanceMatrix.needsUpdate = true;
  group.add(cTrunkInst, cTier1Inst, cTier2Inst, cTier3Inst);

  // --- Species 2: Branching Courtyard Olive & Shade Trees in Raised Stone Planters ---
  const oliveCoords: Array<[number, number, number]> = [];
  for (let i = 0; i < gardenMidAngles.length; i++) {
    const a = gardenMidAngles[i];
    oliveCoords.push([Math.sin(a) * 6.55, Math.cos(a) * 6.55, 0.96 + (i % 2) * 0.14]);
    oliveCoords.push([Math.sin(a + 0.08) * 8.45, Math.cos(a + 0.08) * 8.45, 0.88 + ((i + 1) % 3) * 0.1]);
  }
  const oCount = oliveCoords.length;
  const oliveLeaf1 = new THREE.MeshStandardMaterial({ color: 0x5c784c, roughness: 0.86, flatShading: true });
  const oliveLeaf2 = new THREE.MeshStandardMaterial({ color: 0x73905e, roughness: 0.84, flatShading: true });

  const oPlanterInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.46, 0.52, 0.28, 8), limestoneTrimMat, oCount);
  const oTrunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.11, 0.92, 6), barkMat, oCount);
  const oCanopy1 = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.52, 1), oliveLeaf1, oCount);
  const oCanopy2 = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.4, 1), oliveLeaf2, oCount);
  const oCanopy3 = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.36, 1), oliveLeaf1, oCount);
  oCanopy1.castShadow = true;
  oCanopy2.castShadow = true;

  oliveCoords.forEach(([x, z, sc], i) => {
    const yaw = i * 2.13;
    dummy.position.set(x, 0.14, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    oPlanterInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 0.65 * sc, z);
    dummy.rotation.set(0.08, yaw, -0.1);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    oTrunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x - 0.06 * sc, 1.32 * sc, z + 0.04 * sc);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(sc * 1.15, sc * 0.78, sc * 1.1);
    dummy.updateMatrix();
    oCanopy1.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x + Math.cos(yaw) * 0.34 * sc, 1.18 * sc, z + Math.sin(yaw) * 0.34 * sc);
    dummy.scale.set(sc * 1.05, sc * 0.72, sc * 1.0);
    dummy.updateMatrix();
    oCanopy2.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x - Math.cos(yaw) * 0.3 * sc, 1.48 * sc, z - Math.sin(yaw) * 0.25 * sc);
    dummy.scale.set(sc * 0.95, sc * 0.68, sc * 0.95);
    dummy.updateMatrix();
    oCanopy3.setMatrixAt(i, dummy.matrix);
  });
  oPlanterInst.instanceMatrix.needsUpdate = true;
  oTrunkInst.instanceMatrix.needsUpdate = true;
  oCanopy1.instanceMatrix.needsUpdate = true;
  oCanopy2.instanceMatrix.needsUpdate = true;
  oCanopy3.instanceMatrix.needsUpdate = true;
  group.add(oPlanterInst, oTrunkInst, oCanopy1, oCanopy2, oCanopy3);

  // --- Species 3: Trimmed Courtyard Hedges (InstancedMesh) ---
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x3b5d38, roughness: 0.9 });
  const hedgeCount = gardenMidAngles.length * 3;
  const hedgeInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.05, 0.34, 0.34), hedgeMat, hedgeCount);
  hedgeInst.castShadow = true;
  hedgeInst.receiveShadow = true;
  let hi = 0;
  for (const a of gardenMidAngles) {
    for (const [r, da] of [
      [5.15, -0.14],
      [5.15, 0.14],
      [7.65, -0.11],
    ] as const) {
      const ang = a + da;
      dummy.position.set(Math.sin(ang) * r, 0.22, Math.cos(ang) * r);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hedgeInst.setMatrixAt(hi++, dummy.matrix);
    }
  }
  hedgeInst.instanceMatrix.needsUpdate = true;
  group.add(hedgeInst);

  // --- Ornate Heritage Street Lamps (InstancedMesh — 3 draw calls total for all 12 lamps!) ---
  const lampCoords: Array<[number, number]> = [];
  for (const a of gardenMidAngles) {
    lampCoords.push([Math.sin(a) * 4.05, Math.cos(a) * 4.05]);
    lampCoords.push([Math.sin(a) * 11.2, Math.cos(a) * 11.2]);
  }
  const lampCount = lampCoords.length;
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.42, metalness: 0.72 });
  const lampGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffebc2,
    emissive: 0xffa644,
    emissiveIntensity: initialMood.lampStrength,
    roughness: 0.18,
  });

  const lPoleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.036, 0.072, 1.62, 7), ironMat, lampCount);
  const lCapInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.22, 0.16, 6), ironMat, lampCount);
  const lBulbInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.095, 0.075, 0.24, 6), lampGlassMat, lampCount);
  lPoleInst.castShadow = true;

  lampCoords.forEach(([lx, lz], i) => {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);

    dummy.position.set(lx, 0.81, lz);
    dummy.updateMatrix();
    lPoleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 1.72, lz);
    dummy.updateMatrix();
    lCapInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, 1.54, lz);
    dummy.updateMatrix();
    lBulbInst.setMatrixAt(i, dummy.matrix);
  });
  lPoleInst.instanceMatrix.needsUpdate = true;
  lCapInst.instanceMatrix.needsUpdate = true;
  lBulbInst.instanceMatrix.needsUpdate = true;
  group.add(lPoleInst, lCapInst, lBulbInst);

  // --- Carved Stone & Cedar Canal Promenade Benches (InstancedMesh) ---
  const benchCount = gardenMidAngles.length;
  const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0x6f4c34, roughness: 0.78 });
  const benchSeatInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.98, 0.08, 0.34), benchWoodMat, benchCount);
  const benchBaseInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.84, 0.24, 0.28), limestoneTrimMat, benchCount);

  gardenMidAngles.forEach((a, i) => {
    const r = 3.92;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);

    dummy.position.set(x, 0.28, z);
    dummy.updateMatrix();
    benchSeatInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 0.12, z);
    dummy.updateMatrix();
    benchBaseInst.setMatrixAt(i, dummy.matrix);
  });
  benchSeatInst.instanceMatrix.needsUpdate = true;
  benchBaseInst.instanceMatrix.needsUpdate = true;
  group.add(benchSeatInst, benchBaseInst);

  // --- Symmetrical Cardinal Garden Stone Lantern Pillars (InstancedMesh) ---
  const gLanternCount = gardenMidAngles.length;
  const gLanternPlinth = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.34, 0.34, 8), limestoneTrimMat, gLanternCount);
  const gLanternCore = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.14, 0.28, 6), lampGlassMat, gLanternCount);
  const gLanternCap = new THREE.InstancedMesh(new THREE.ConeGeometry(0.28, 0.22, 8), ironMat, gLanternCount);
  gLanternPlinth.castShadow = true;

  gardenMidAngles.forEach((a, i) => {
    const r = 9.65;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);

    dummy.position.set(x, 0.22, z);
    dummy.updateMatrix();
    gLanternPlinth.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 0.52, z);
    dummy.updateMatrix();
    gLanternCore.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 0.76, z);
    dummy.updateMatrix();
    gLanternCap.setMatrixAt(i, dummy.matrix);
  });
  gLanternPlinth.instanceMatrix.needsUpdate = true;
  gLanternCore.instanceMatrix.needsUpdate = true;
  gLanternCap.instanceMatrix.needsUpdate = true;
  group.add(gLanternPlinth, gLanternCore, gLanternCap);

  optimizeStaticGroup(group);
  scene.add(group);

  const nearMat = mountainNear.material as THREE.MeshStandardMaterial;
  const farMat = mountainFar.material as THREE.MeshStandardMaterial;

  const cypressState = cypressCoords.map(([x, z, sc], i) => ({
    x,
    z,
    sc,
    rot: i * 1.17,
    curScale: 1,
  }));
  const oliveState = oliveCoords.map(([x, z, sc], i) => {
    const yaw = i * 2.13;
    return {
      x,
      z,
      sc,
      yaw,
      cosY: Math.cos(yaw),
      sinY: Math.sin(yaw),
      curScale: 1,
    };
  });

  const occSeg = new THREE.Vector3();
  const occDummy = new THREE.Object3D();

  const computeTreeTargetScale = (tx: number, ty: number, tz: number, camPos: THREE.Vector3, segLenSq: number): number => {
    const dx = tx - camPos.x;
    const dy = ty - camPos.y;
    const dz = tz - camPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    let target = 1;

    if (distSq < 4.84) {
      const dist = Math.sqrt(distSq);
      const u = Math.max(0, Math.min(1, (dist - 0.55) / (2.2 - 0.55)));
      target = 0.02 + u * u * (3 - 2 * u) * 0.98;
    }

    if (distSq < 12.25 && segLenSq > 1e-4) {
      const t = (dx * occSeg.x + dy * occSeg.y + dz * occSeg.z) / segLenSq;
      if (t > 0 && t < 0.88) {
        const px = dx - t * occSeg.x;
        const py = dy - t * occSeg.y;
        const pz = dz - t * occSeg.z;
        const perpSq = px * px + py * py + pz * pz;
        if (perpSq < 0.9025) {
          const perp = Math.sqrt(perpSq);
          const u = Math.max(0, Math.min(1, (perp - 0.45) / (0.95 - 0.45)));
          const blockTarget = 0.02 + u * u * (3 - 2 * u) * 0.98;
          if (blockTarget < target) target = blockTarget;
        }
      }
    }

    return target;
  };

  const updateFoliageOcclusion = (
    camPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    dt: number,
    reducedMotion: boolean
  ) => {
    occSeg.copy(targetPos).sub(camPos);
    const segLenSq = occSeg.lengthSq();
    const lerpAlpha = reducedMotion ? 1 : Math.min(1, dt * 10);

    let cypressDirty = false;
    for (let i = 0; i < cypressState.length; i++) {
      const c = cypressState[i];
      const target = computeTreeTargetScale(c.x, 1.25 * c.sc, c.z, camPos, segLenSq);
      let next = c.curScale + (target - c.curScale) * lerpAlpha;
      if (Math.abs(target - next) < 0.002) next = target;
      if (Math.abs(next - c.curScale) > 0.001) {
        c.curScale = next;
        cypressDirty = true;
        const effSc = c.sc * next;
        occDummy.rotation.set(0, c.rot, 0);
        occDummy.scale.set(effSc, effSc, effSc);

        occDummy.position.set(c.x, 0.27 * effSc, c.z);
        occDummy.updateMatrix();
        cTrunkInst.setMatrixAt(i, occDummy.matrix);

        occDummy.position.set(c.x, 0.98 * effSc, c.z);
        occDummy.updateMatrix();
        cTier1Inst.setMatrixAt(i, occDummy.matrix);

        occDummy.position.set(c.x, 1.55 * effSc, c.z);
        occDummy.updateMatrix();
        cTier2Inst.setMatrixAt(i, occDummy.matrix);

        occDummy.position.set(c.x, 2.08 * effSc, c.z);
        occDummy.updateMatrix();
        cTier3Inst.setMatrixAt(i, occDummy.matrix);
      }
    }
    if (cypressDirty) {
      cTrunkInst.instanceMatrix.needsUpdate = true;
      cTier1Inst.instanceMatrix.needsUpdate = true;
      cTier2Inst.instanceMatrix.needsUpdate = true;
      cTier3Inst.instanceMatrix.needsUpdate = true;
    }

    let oliveDirty = false;
    const anchorY = 0.28;
    for (let i = 0; i < oliveState.length; i++) {
      const o = oliveState[i];
      const target = computeTreeTargetScale(o.x, 1.15 * o.sc, o.z, camPos, segLenSq);
      let next = o.curScale + (target - o.curScale) * lerpAlpha;
      if (Math.abs(target - next) < 0.002) next = target;
      if (Math.abs(next - o.curScale) > 0.001) {
        o.curScale = next;
        oliveDirty = true;
        const effSc = o.sc * next;

        occDummy.position.set(o.x, anchorY + (0.65 * o.sc - anchorY) * next, o.z);
        occDummy.rotation.set(0.08, o.yaw, -0.1);
        occDummy.scale.set(effSc, effSc, effSc);
        occDummy.updateMatrix();
        oTrunkInst.setMatrixAt(i, occDummy.matrix);

        occDummy.position.set(
          o.x - 0.06 * effSc,
          anchorY + (1.32 * o.sc - anchorY) * next,
          o.z + 0.04 * effSc
        );
        occDummy.rotation.set(0, o.yaw, 0);
        occDummy.scale.set(effSc * 1.15, effSc * 0.78, effSc * 1.1);
        occDummy.updateMatrix();
        oCanopy1.setMatrixAt(i, occDummy.matrix);

        occDummy.position.set(
          o.x + o.cosY * 0.34 * effSc,
          anchorY + (1.18 * o.sc - anchorY) * next,
          o.z + o.sinY * 0.34 * effSc
        );
        occDummy.scale.set(effSc * 1.05, effSc * 0.72, effSc * 1.0);
        occDummy.updateMatrix();
        oCanopy2.setMatrixAt(i, occDummy.matrix);

        occDummy.position.set(
          o.x - o.cosY * 0.3 * effSc,
          anchorY + (1.48 * o.sc - anchorY) * next,
          o.z - o.sinY * 0.25 * effSc
        );
        occDummy.scale.set(effSc * 0.95, effSc * 0.68, effSc * 0.95);
        occDummy.updateMatrix();
        oCanopy3.setMatrixAt(i, occDummy.matrix);
      }
    }
    if (oliveDirty) {
      oTrunkInst.instanceMatrix.needsUpdate = true;
      oCanopy1.instanceMatrix.needsUpdate = true;
      oCanopy2.instanceMatrix.needsUpdate = true;
      oCanopy3.instanceMatrix.needsUpdate = true;
    }
  };

  const update = (elapsed: number, mood: MoodConfig, reducedMotion: boolean) => {
    const t = reducedMotion ? 0 : elapsed;

    seaUniforms.uTime.value = t;
    seaUniforms.uDeepColor.value.copy(mood.waterDeep);
    seaUniforms.uShallowColor.value.copy(mood.waterShallow);
    seaUniforms.uSkyHorizon.value.copy(mood.horizon);
    seaUniforms.uSkyMid.value.copy(mood.mid);
    seaUniforms.uSunDir.value.copy(mood.skySunDir);
    seaUniforms.uSunColor.value.copy(mood.waterSpecular);
    seaUniforms.uFogColor.value.copy(mood.fogColor);
    seaUniforms.uFogDensity.value = mood.fogDensity;

    canalUniforms.uTime.value = t;
    canalUniforms.uDeepColor.value.copy(mood.waterDeep);
    canalUniforms.uShallowColor.value.copy(mood.waterShallow);
    canalUniforms.uSkyHorizon.value.copy(mood.horizon);
    canalUniforms.uSunColor.value.copy(mood.waterSpecular);
    canalUniforms.uLampStrength.value = mood.lampStrength;

    nearMat.color.copy(mood.mountainNear);
    farMat.color.copy(mood.mountainFar);

    lampGlassMat.emissiveIntensity = mood.lampStrength;
  };

  return { group, update, updateFoliageOcclusion };
}
