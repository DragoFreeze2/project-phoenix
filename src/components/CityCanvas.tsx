import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createAtmosphereSystem, type AtmosphereMood } from '../city/atmosphere';
import { buildAllCityLandmarks } from '../city/buildings';
import { createCitadelPhoenix, type CitadelPhoenixHandle } from '../city/citadelPhoenix';
import { BUILDING_LAYOUT, createCitadelEnvironment } from '../city/environment';
import {
  createLivingAtmosphere,
  DEFAULT_CITY_VITALITY,
  type CityVitalitySnapshot,
} from '../city/livingAtmosphere';
import {
  createMinecraftWorld,
  HOTBAR_BLOCKS,
  VOXEL_SIZE,
  type EditableBlockType,
  type MinecraftWorldHandle,
  type PhoenixRideState,
} from '../city/minecraftWorld';
import type { ErbilWeatherSnapshot } from '../services/erbilWeather';
import { triggerHaptic } from '../services/haptics';
import type { BuildingId, TimeOfDayMode, VisualMode } from '../types/phoenix';

export interface BuildingMarkerInfo {
  id: BuildingId;
  name: string;
  meta: string;
  color: string;
}

export interface CameraCommand {
  id: number;
  type: 'reset' | 'zoomIn' | 'zoomOut' | 'toggleTilt';
}

export interface FpsControllerHandle {
  breakTargeted: () => void;
  placeTargeted: (blockType: EditableBlockType) => void;
  toggleFly: () => void;
  jump: () => void;
  setMove: (forward: number, right: number) => void;
  setLookRate: (yawRate: number, pitchRate: number) => void;
  setVertical: (up: boolean, down: boolean) => void;
  resetEdits: () => void;
  whistlePhoenix: () => void;
  mountPhoenix: () => void;
  dismountPhoenix: () => void;
}

export interface FpsStateSnapshot {
  flyMode: boolean;
  hasTarget: boolean;
  editCount: number;
  nearbyBuilding: BuildingId | null;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  phoenixState: PhoenixRideState;
  canWhistlePhoenix: boolean;
  canMountPhoenix: boolean;
}

/** Horizontal XZ detection radius in Minecraft blocks for entering/approaching each building's interior & doorway. */
const FPS_BUILDING_DETECT_RADIUS_BLOCKS: Record<BuildingId, number> = {
  townhall: 10.5,
  masjid: 10.5,
  gym: 10.5,
  university: 10.5,
  dojo: 9.5,
  restaurant: 9.5,
  cinema: 9.5,
  vault: 9.5,
};

export interface CityCanvasProps {
  selectedBuilding: BuildingId | null;
  onSelectBuilding: (id: BuildingId) => void;
  /** Fired the moment the 3D camera finishes flying to the front of a building */
  onCameraArrived?: (id: BuildingId) => void;
  phoenixScore: number;
  buildingVitality: Record<BuildingId, number>;
  /** Live habit-reactive vitality snapshot driving Masjid glow, Phoenix embers, Gym skylight, and UKH lanterns */
  cityVitality?: CityVitalitySnapshot;
  timeOfDay: TimeOfDayMode;
  solarPhase: 'night' | 'dawn' | 'day' | 'dusk';
  visualMode?: VisualMode;
  mcPackRevision?: number;
  showLabels: boolean;
  autoOrbit: boolean;
  resetSignal: number;
  /** Optional imperative camera command (zoomIn, zoomOut, toggleTilt, reset) */
  cameraCommand?: CameraCommand | null;
  /** Direct DOM ref to rotate the HUD compass icon with live camera azimuth (zero React re-renders) */
  compassNeedleRef?: React.RefObject<SVGSVGElement | null>;
  /** Fires only when camera pitch crosses between 3D diorama and Top-down bird's-eye angle */
  onTopDownChange?: (isTopDown: boolean) => void;
  markers: BuildingMarkerInfo[];
  /** True when any modal or building sheet is open — hides 3D labels cleanly and throttles background GPU load on mobile */
  isOverlayOpen?: boolean;
  /** Width in px of open right-hand desktop drawer (0 when closed or on mobile) so 3D camera centers selected landmark in left visible stage */
  desktopDrawerWidth?: number;
  /** First-Person Walk/Fly mode (Minecraft visualMode only) */
  fpsMode?: boolean;
  selectedBlock?: EditableBlockType;
  fpsActionRef?: React.MutableRefObject<FpsControllerHandle | null>;
  onFpsStateChange?: (s: FpsStateSnapshot) => void;
  onSelectHotbarBlock?: (b: EditableBlockType) => void;
  /** Optional live Erbil weather snapshot for atmosphere tinting & rain particles */
  liveWeather?: ErbilWeatherSnapshot | null;
}

const OVERVIEW_TARGET = new THREE.Vector3(0, 1.35, 0.1);
const OVERVIEW_AZIMUTH = (22 * Math.PI) / 180; // ~22 deg South-Southeast so all landmarks sit in distinct screen columns
const MAX_PAN_RADIUS = 17.5;
const MIN_TARGET_Y = 0.45;
const MAX_TARGET_Y = 4.2;
const MIN_CAM_Y = 1.65;
const AUTO_ORBIT_IDLE_MS = 4500;

function getCameraFov(width: number, height: number): number {
  const aspect = width / Math.max(1, height);
  return aspect < 0.85 ? 48 : 42;
}

function getOverviewFrame(
  width: number,
  height: number,
  isMinecraft = false
): { pos: THREE.Vector3; dist: number; fov: number } {
  const aspect = width / Math.max(1, height);
  const isPortrait = aspect < 0.85;
  const fov = getCameraFov(width, height);
  const vFovRad = (fov * Math.PI) / 180;
  const tanHalfV = Math.tan(vFovRad * 0.5);
  const tanHalfH = tanHalfV * aspect;

  const horizHalf = isMinecraft ? (isPortrait ? 21.5 : 23.8) : isPortrait ? 12.1 : 13.8;
  const vertHalf = isMinecraft ? (isPortrait ? 15.8 : 14.2) : isPortrait ? 9.4 : 8.4;
  const distH = horizHalf / Math.max(0.12, tanHalfH);
  const distV = vertHalf / Math.max(0.12, tanHalfV);
  const dist = Math.max(distH, distV);

  // Lower architectural diorama pitch (~19 deg desktop, ~22 deg portrait) frames cliffs, reflective sea & Zagros skyline!
  const pitchRad = ((isPortrait ? 22.5 : 19.0) * Math.PI) / 180;
  const horizDist = dist * Math.cos(pitchRad);
  const pos = new THREE.Vector3(
    OVERVIEW_TARGET.x + Math.sin(OVERVIEW_AZIMUTH) * horizDist,
    OVERVIEW_TARGET.y + Math.sin(pitchRad) * dist,
    OVERVIEW_TARGET.z + Math.cos(OVERVIEW_AZIMUTH) * horizDist
  );

  return { pos, dist, fov };
}

function resolveMood(timeOfDay: TimeOfDayMode, solarPhase: AtmosphereMood): AtmosphereMood {
  if (timeOfDay === 'auto') return solarPhase;
  return timeOfDay;
}

function disposeMaterialAndMaps(mat: THREE.Material, disposedTex: Set<THREE.Texture>): void {
  const m = mat as unknown as Record<string, unknown>;
  const mapKeys = ['map', 'bumpMap', 'roughnessMap', 'emissiveMap', 'normalMap', 'alphaMap', 'metalnessMap'];
  for (const key of mapKeys) {
    const val = m[key];
    if (val instanceof THREE.Texture && !disposedTex.has(val)) {
      disposedTex.add(val);
      val.dispose();
    }
  }
  mat.dispose();
}

function disposeSceneResources(scene: THREE.Scene): void {
  const disposedGeo = new Set<THREE.BufferGeometry>();
  const disposedMat = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  scene.traverse((obj) => {
    const meshLike = obj as { geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[] };
    if (!(obj instanceof THREE.Sprite) && meshLike.geometry && !disposedGeo.has(meshLike.geometry)) {
      disposedGeo.add(meshLike.geometry);
      meshLike.geometry.dispose();
    }
    if (meshLike.material) {
      const mats = Array.isArray(meshLike.material) ? meshLike.material : [meshLike.material];
      for (const mat of mats) {
        if (!disposedMat.has(mat)) {
          disposedMat.add(mat);
          disposeMaterialAndMaps(mat, disposedTex);
        }
      }
    }
  });
}

const patchedDomeMaterials = new WeakSet<THREE.Material>();

/**
 * Attaches a GPU per-pixel 4x4 Bayer screen-door dither fade inside an invisible
 * camera-centered dome (`smoothstep(1.35, 4.4, length(mvPosition.xyz))`).
 * Works identically for regular Mesh and InstancedMesh on WebGL1/WebGL2 with zero
 * CPU cost and without mutating `transparent` or `depthWrite` (zero z-sorting glitches).
 */
function attachCameraDomeFade(
  mat: THREE.Material,
  domeEnabledUniform: { value: number }
): void {
  if (patchedDomeMaterials.has(mat)) return;
  if (
    mat.blending === THREE.AdditiveBlending ||
    mat instanceof THREE.PointsMaterial ||
    mat instanceof THREE.SpriteMaterial
  ) {
    return;
  }
  if (
    !(
      mat instanceof THREE.MeshStandardMaterial ||
      mat instanceof THREE.MeshLambertMaterial ||
      mat instanceof THREE.MeshPhongMaterial ||
      mat instanceof THREE.MeshBasicMaterial
    )
  ) {
    return;
  }
  if (mat.fog === false) {
    return;
  }
  patchedDomeMaterials.add(mat);

  const prevCacheKey =
    mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey
      ? mat.customProgramCacheKey.bind(mat)
      : null;
  mat.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return base ? `${base}|phoenix-cam-dome-v2` : 'phoenix-cam-dome-v2';
  };

  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) {
      prevOnBeforeCompile.call(mat, shader, renderer);
    }
    if (!shader.vertexShader.includes('#include <project_vertex>')) {
      return;
    }
    const vMainRe = /void\s+main\s*\(\s*\)\s*\{/;
    const fMainRe = /void\s+main\s*\(\s*\)\s*\{/;
    if (!vMainRe.test(shader.vertexShader) || !fMainRe.test(shader.fragmentShader)) {
      return;
    }

    shader.uniforms.uPhoenixDomeEnabled = domeEnabledUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        vMainRe,
        `varying float vPhoenixCamDist;
void main() {`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vPhoenixCamDist = length(mvPosition.xyz);`
      );

    shader.fragmentShader = shader.fragmentShader.replace(
      fMainRe,
      `uniform float uPhoenixDomeEnabled;
varying float vPhoenixCamDist;
void main() {
  if (uPhoenixDomeEnabled > 0.01) {
    float domeOuter = mix(0.25, 4.4, uPhoenixDomeEnabled);
    float domeInner = mix(0.05, 1.35, uPhoenixDomeEnabled);
    float phoenixFade = smoothstep(domeInner, domeOuter, vPhoenixCamDist);
    if (phoenixFade < 0.995) {
      vec2 p = mod(floor(gl_FragCoord.xy), 4.0);
      int idx = int(p.x) + int(p.y) * 4;
      float thresh = 0.0;
      if (idx == 0) thresh = 0.0625; else if (idx == 1) thresh = 0.5625; else if (idx == 2) thresh = 0.1875; else if (idx == 3) thresh = 0.6875;
      else if (idx == 4) thresh = 0.8125; else if (idx == 5) thresh = 0.3125; else if (idx == 6) thresh = 0.9375; else if (idx == 7) thresh = 0.4375;
      else if (idx == 8) thresh = 0.25; else if (idx == 9) thresh = 0.75; else if (idx == 10) thresh = 0.125; else if (idx == 11) thresh = 0.625;
      else if (idx == 12) thresh = 1.0; else if (idx == 13) thresh = 0.5; else if (idx == 14) thresh = 0.875; else thresh = 0.375;
      if (phoenixFade < thresh) discard;
    }
  }`
    );
  };
}

/** Deterministic PRNG for Phoenix ember seeds */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lightweight procedural vertical raindrop streak texture for Points rain particles */
function createRainStreakTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createLinearGradient(0, 0, 0, 32);
  grad.addColorStop(0, 'rgba(205, 228, 255, 0)');
  grad.addColorStop(0.28, 'rgba(215, 236, 255, 0.78)');
  grad.addColorStop(0.75, 'rgba(235, 246, 255, 0.95)');
  grad.addColorStop(1, 'rgba(205, 228, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(3, 0, 2, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export const CityCanvas: React.FC<CityCanvasProps> = ({
  selectedBuilding,
  onSelectBuilding,
  onCameraArrived,
  phoenixScore,
  buildingVitality,
  cityVitality = DEFAULT_CITY_VITALITY,
  timeOfDay,
  solarPhase,
  visualMode = 'citadel',
  mcPackRevision = 0,
  showLabels,
  autoOrbit,
  resetSignal,
  cameraCommand = null,
  compassNeedleRef,
  onTopDownChange,
  markers,
  isOverlayOpen = false,
  desktopDrawerWidth = 0,
  fpsMode = false,
  selectedBlock = 'stoneBrick',
  fpsActionRef,
  onFpsStateChange,
  onSelectHotbarBlock,
  liveWeather = null,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const markerElsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const markerSizesRef = useRef<Record<string, { w: number; h: number }>>({});
  const [webglError, setWebglError] = useState<string | null>(null);

  const selectedRef = useRef<BuildingId | null>(selectedBuilding);
  const scoreRef = useRef<number>(phoenixScore);
  const vitalityRef = useRef<Record<BuildingId, number>>(buildingVitality);
  const cityVitalityRef = useRef<CityVitalitySnapshot>(cityVitality);
  const timeModeRef = useRef<TimeOfDayMode>(timeOfDay);
  const solarPhaseRef = useRef<AtmosphereMood>(solarPhase);
  const showLabelsRef = useRef<boolean>(showLabels);
  const autoOrbitRef = useRef<boolean>(autoOrbit);
  const resetSigRef = useRef<number>(resetSignal);
  const cameraCmdRef = useRef<CameraCommand | null>(cameraCommand);
  const compassRefRef = useRef<React.RefObject<SVGSVGElement | null> | undefined>(compassNeedleRef);
  const onTopDownRef = useRef(onTopDownChange);
  const isOverlayOpenRef = useRef<boolean>(isOverlayOpen);
  const drawerWidthRef = useRef<number>(desktopDrawerWidth);
  const onSelectRef = useRef(onSelectBuilding);
  const onArrivedRef = useRef(onCameraArrived);
  const fpsModeRef = useRef<boolean>(Boolean(fpsMode && visualMode === 'minecraft'));
  const selectedBlockRef = useRef<EditableBlockType>(selectedBlock);
  const fpsActionPropRef = useRef(fpsActionRef);
  const onFpsStateChangeRef = useRef(onFpsStateChange);
  const onSelectHotbarBlockRef = useRef(onSelectHotbarBlock);
  const liveWeatherRef = useRef<ErbilWeatherSnapshot | null>(liveWeather);

  useEffect(() => {
    selectedRef.current = selectedBuilding;
    if (webglError && selectedBuilding) {
      onArrivedRef.current?.(selectedBuilding);
    }
  }, [selectedBuilding, webglError]);
  useEffect(() => {
    scoreRef.current = phoenixScore;
  }, [phoenixScore]);
  useEffect(() => {
    vitalityRef.current = buildingVitality;
  }, [buildingVitality]);
  useEffect(() => {
    cityVitalityRef.current = cityVitality;
  }, [cityVitality]);
  useEffect(() => {
    timeModeRef.current = timeOfDay;
  }, [timeOfDay]);
  useEffect(() => {
    solarPhaseRef.current = solarPhase;
  }, [solarPhase]);
  useEffect(() => {
    showLabelsRef.current = showLabels;
  }, [showLabels]);
  useEffect(() => {
    autoOrbitRef.current = autoOrbit;
  }, [autoOrbit]);
  useEffect(() => {
    resetSigRef.current = resetSignal;
  }, [resetSignal]);
  useEffect(() => {
    cameraCmdRef.current = cameraCommand;
  }, [cameraCommand]);
  useEffect(() => {
    compassRefRef.current = compassNeedleRef;
  }, [compassNeedleRef]);
  useEffect(() => {
    onTopDownRef.current = onTopDownChange;
  }, [onTopDownChange]);
  useEffect(() => {
    isOverlayOpenRef.current = isOverlayOpen;
  }, [isOverlayOpen]);
  useEffect(() => {
    drawerWidthRef.current = desktopDrawerWidth;
  }, [desktopDrawerWidth]);
  useEffect(() => {
    onSelectRef.current = onSelectBuilding;
  }, [onSelectBuilding]);
  useEffect(() => {
    onArrivedRef.current = onCameraArrived;
  }, [onCameraArrived]);
  useEffect(() => {
    fpsModeRef.current = Boolean(fpsMode && visualMode === 'minecraft');
  }, [fpsMode, visualMode]);
  useEffect(() => {
    selectedBlockRef.current = selectedBlock;
  }, [selectedBlock]);
  useEffect(() => {
    fpsActionPropRef.current = fpsActionRef;
  }, [fpsActionRef]);
  useEffect(() => {
    onFpsStateChangeRef.current = onFpsStateChange;
  }, [onFpsStateChange]);
  useEffect(() => {
    onSelectHotbarBlockRef.current = onSelectHotbarBlock;
  }, [onSelectHotbarBlock]);
  useEffect(() => {
    liveWeatherRef.current = liveWeather;
  }, [liveWeather]);

  // Measure marker pill sizes outside the animation loop whenever marker content changes
  useEffect(() => {
    const measure = () => {
      for (const m of markers) {
        const el = markerElsRef.current[m.id];
        if (el) {
          markerSizesRef.current[m.id] = {
            w: el.offsetWidth || 96,
            h: el.offsetHeight || 28,
          };
        }
      }
    };
    const id = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(id);
  }, [markers, showLabels]);

  const mcRebuildKey = visualMode === 'minecraft' ? mcPackRevision : 0;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const width0 = Math.max(1, host.clientWidth);
    const height0 = Math.max(1, host.clientHeight);
    const isNarrow0 = width0 < 900;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      queueMicrotask(() => {
        setWebglError('3D city view is unavailable because WebGL could not be initialized on this device.');
      });
      return;
    }

    const isMinecraft = visualMode === 'minecraft';
    const isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    const dprCap = (narrow: boolean) => {
      const rawDpr = window.devicePixelRatio || 1;
      if (narrow && isTouchDevice) return Math.min(rawDpr, 1.5);
      if (narrow || isTouchDevice) return Math.min(rawDpr, 1.75);
      return Math.min(rawDpr, 2);
    };
    renderer.setPixelRatio(dprCap(isNarrow0));
    renderer.setSize(width0, height0);
    renderer.shadowMap.enabled = true;
    // Use THREE.PCFShadowMap (THREE.PCFSoftShadowMap is removed in Three r187+)
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = isMinecraft ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isMinecraft ? 1.0 : 1.02;
    renderer.domElement.style.touchAction = 'none';
    host.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics context was interrupted. Tap a building below to continue.');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();

    const frame0 = getOverviewFrame(width0, height0, isMinecraft);
    const camera = new THREE.PerspectiveCamera(frame0.fov, width0 / height0, 0.5, 1400);
    camera.position.copy(frame0.pos);
    scene.add(camera);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.screenSpacePanning = false; // Pan smoothly along the horizontal island plane (never into the sky/underground)
    controls.zoomToCursor = true;
    controls.target.copy(OVERVIEW_TARGET);
    controls.minDistance = 5.4;
    controls.maxDistance = Math.max(isMinecraft ? 140 : 85, frame0.dist * 1.45);
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minPolarAngle = 0.14; // Allows crisp bird's-eye top-down inspection
    controls.rotateSpeed = isNarrow0 ? 0.65 : 0.78;
    controls.zoomSpeed = 1.15;
    controls.panSpeed = 0.85;
    controls.autoRotateSpeed = 0.34;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    // ---- 3D World Landmarks (Erbil Citadel OR Minecraft Voxel World) ----
    const shadowMapSize = isNarrow0 ? 1024 : 2048;
    const landmarks = isMinecraft ? null : buildAllCityLandmarks(scene);
    const mcWorld: MinecraftWorldHandle | null = isMinecraft
      ? createMinecraftWorld(scene, shadowMapSize)
      : null;
    const buildingGroups: Record<BuildingId, THREE.Group> = mcWorld
      ? mcWorld.buildingGroups
      : landmarks!.groups;
    const buildingGroupList: THREE.Group[] = Object.values(buildingGroups);

    const setSelectionRingOpacity = (id: BuildingId, opacity: number) => {
      if (mcWorld) {
        const ringMat = mcWorld.selectionRings[id]?.material;
        if (Array.isArray(ringMat)) {
          for (let i = 0; i < ringMat.length; i++) {
            ringMat[i].opacity = opacity;
          }
        } else if (ringMat) {
          ringMat.opacity = opacity;
        }
      } else if (landmarks) {
        landmarks.selectionRings[id].opacity = opacity;
      }
    };

    // ---- Physically-Ordered Atmosphere, Starfield & Procedural Sky PMREM (Citadel Mode; Minecraft manages its own sky/sun/moon/fog) ----
    const initialMood = resolveMood(timeModeRef.current, solarPhaseRef.current);
    const atmosphere = landmarks
      ? createAtmosphereSystem(
          scene,
          renderer,
          landmarks.softGlowTexture,
          initialMood,
          isNarrow0 ? 1024 : 2048
        )
      : null;

    // ---- 3-Tier Erbil Citadel Oasis World, GLSL Reflective Sea/Canal, Zagros Mountains & Instanced Nature ----
    const environment = atmosphere ? createCitadelEnvironment(scene, atmosphere.current) : null;

    // ---- Soaring Sculpted 3D Phoenix above Classic Town Hall HQ ----
    const citadelPhoenix: CitadelPhoenixHandle | null = !isMinecraft ? createCitadelPhoenix() : null;
    if (citadelPhoenix) {
      scene.add(citadelPhoenix.group);
    }

    // ---- Universal Camera-Dome Per-Pixel Bayer Dither Fade (applied once to entire scene) ----
    const domeEnabledUniform = { value: fpsModeRef.current ? 0.0 : 1.0 };
    {
      const skipMeshes = new Set<THREE.Object3D>();
      const skipMaterials = new Set<THREE.Material>();
      for (const spec of BUILDING_LAYOUT) {
        if (mcWorld) {
          const ring = mcWorld.selectionRings[spec.id];
          if (ring) {
            skipMeshes.add(ring);
            const rm = ring.material;
            if (Array.isArray(rm)) {
              for (let i = 0; i < rm.length; i++) skipMaterials.add(rm[i]);
            } else if (rm) {
              skipMaterials.add(rm);
            }
          }
        }
        if (landmarks) {
          skipMaterials.add(landmarks.selectionRings[spec.id]);
        }
      }

      const SKIP_NAME_RE = /(sky|water|ocean|cloud|sun|moon|star|ring)/i;
      const isSkippedObject = (obj: THREE.Object3D): boolean => {
        if (skipMeshes.has(obj)) return true;
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (cur.name && SKIP_NAME_RE.test(cur.name)) return true;
          cur = cur.parent;
        }
        return false;
      };

      scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (isSkippedObject(obj)) return;
        const isFlatPlazaDisk =
          obj.geometry instanceof THREE.CylinderGeometry &&
          (obj.geometry.parameters?.radiusTop ?? 0) >= 11 &&
          (obj.geometry.parameters?.height ?? 1) <= 0.35;
        if (obj.geometry instanceof THREE.PlaneGeometry || isFlatPlazaDisk) return;

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (let i = 0; i < mats.length; i++) {
          const mat = mats[i];
          if (mat && !skipMaterials.has(mat)) {
            attachCameraDomeFade(mat, domeEnabledUniform);
          }
        }
      });
    }

    // ---- Real-Time Living Sky, Birds, Fireflies, Vitality Halos & Doorway Shimmer ----
    const livingBuildingPositions = {} as Record<BuildingId, THREE.Vector3>;
    const livingDoorwayPositions: Partial<Record<BuildingId, THREE.Vector3>> = {};
    for (const spec of BUILDING_LAYOUT) {
      if (mcWorld) {
        const gp = buildingGroups[spec.id].position;
        livingBuildingPositions[spec.id] = new THREE.Vector3(gp.x, gp.y, gp.z);
        const dOff: Record<BuildingId, [number, number]> = {
          townhall: [0, 9.5 * VOXEL_SIZE],
          masjid: [-7.5 * VOXEL_SIZE, 7.5 * VOXEL_SIZE],
          gym: [7.5 * VOXEL_SIZE, 7.5 * VOXEL_SIZE],
          dojo: [7.5 * VOXEL_SIZE, -7.5 * VOXEL_SIZE],
          restaurant: [-7.5 * VOXEL_SIZE, -7.5 * VOXEL_SIZE],
          university: [0, 9.5 * VOXEL_SIZE],
          cinema: [9.5 * VOXEL_SIZE, 0],
          vault: [-9.5 * VOXEL_SIZE, 0],
        };
        const [ox, oz] = dOff[spec.id];
        livingDoorwayPositions[spec.id] = new THREE.Vector3(gp.x + ox, 0.04, gp.z + oz);
      } else {
        livingBuildingPositions[spec.id] = new THREE.Vector3(spec.pos[0], spec.pos[1], spec.pos[2]);
      }
    }
    const livingAtmosphere = createLivingAtmosphere(scene, {
      isMinecraft,
      buildingPositions: livingBuildingPositions,
      doorwayPositions: livingDoorwayPositions,
    });
    const livingUpdateParams = {
      elapsed: 0,
      dt: 0.016,
      mood: initialMood as AtmosphereMood,
      camPos: camera.position,
      vitality: cityVitalityRef.current,
      weatherTint: 0,
      nearbyBuilding: null as BuildingId | null,
      isFps: false,
      reducedMotion: false,
    };

    // ---- First-Person Held Voxel Block attached to Camera (Minecraft mode) ----
    let heldBlockGeo: THREE.BoxGeometry | null = null;
    let heldBlockMesh: THREE.Mesh | null = null;
    let lastHeldBlockType: EditableBlockType | null = null;
    if (mcWorld) {
      heldBlockGeo = new THREE.BoxGeometry(0.145, 0.145, 0.145);
      heldBlockMesh = new THREE.Mesh(heldBlockGeo, mcWorld.getBlockMaterial(selectedBlockRef.current));
      heldBlockMesh.name = 'FpsHeldBlock';
      heldBlockMesh.visible = false;
      heldBlockMesh.castShadow = false;
      heldBlockMesh.receiveShadow = false;
      heldBlockMesh.frustumCulled = false;
      heldBlockMesh.raycast = () => {};
      lastHeldBlockType = selectedBlockRef.current;
      camera.add(heldBlockMesh);
    }

    // ---- Warm Architectural Local Accent Lights & Embers (Citadel Mode) ----
    let phoenixLight: THREE.PointLight | null = null;
    let masjidUplight: THREE.PointLight | null = null;
    let bbqGlow: THREE.PointLight | null = null;
    let emberGeo: THREE.BufferGeometry | null = null;
    let emberMat: THREE.PointsMaterial | null = null;
    const emberCount = 54;
    const emberSeeds: Array<{ angle: number; radius: number; speed: number; offset: number }> = [];

    if (!isMinecraft) {
      phoenixLight = new THREE.PointLight(0xf68a3e, 3.8, 20, 1.4);
      phoenixLight.position.set(0, 6.4, 0);
      scene.add(phoenixLight);

      const masjidSpec = BUILDING_LAYOUT.find((b) => b.id === 'masjid')!;
      masjidUplight = new THREE.PointLight(0xf2c268, 1.9, 10, 1.7);
      masjidUplight.position.set(masjidSpec.pos[0], 3.1, masjidSpec.pos[2] + 0.4);
      scene.add(masjidUplight);

      const bbqSpec = BUILDING_LAYOUT.find((b) => b.id === 'restaurant')!;
      bbqGlow = new THREE.PointLight(0xff9244, 2.2, 9.5, 1.7);
      bbqGlow.position.set(bbqSpec.pos[0] + 0.2, 2.0, bbqSpec.pos[2] + 0.8);
      scene.add(bbqGlow);

      // ---- Soft Circular Rising Phoenix Ember Sprites (ZERO square Minecraft confetti!) ----
      const emberRand = mulberry32(81921);
      emberGeo = new THREE.BufferGeometry();
      const emberPos = new Float32Array(emberCount * 3);
      for (let i = 0; i < emberCount; i++) {
        emberSeeds.push({
          angle: emberRand() * Math.PI * 2,
          radius: 0.38 + emberRand() * 2.1,
          speed: 0.32 + emberRand() * 0.42,
          offset: emberRand() * 5.5,
        });
      }
      emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
      emberMat = new THREE.PointsMaterial({
        color: 0xffb866,
        map: landmarks!.softGlowTexture,
        size: 0.34,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        alphaTest: 0.02,
      });
      scene.add(new THREE.Points(emberGeo, emberMat));
    }

    // ---- Lightweight Erbil Live Weather Rain Particle System (450 streaks, zero per-frame allocations) ----
    const RAIN_COUNT = 450;
    const RAIN_SPAN_XZ = 28;
    const RAIN_HALF_XZ = RAIN_SPAN_XZ * 0.5;
    const RAIN_SPAN_Y = 20;
    const RAIN_HALF_Y = RAIN_SPAN_Y * 0.5;
    const rainRand = mulberry32(94731);
    const rainPositions = new Float32Array(RAIN_COUNT * 3);
    const rainSpeeds = new Float32Array(RAIN_COUNT);
    for (let i = 0; i < RAIN_COUNT; i++) {
      rainPositions[i * 3] = (rainRand() - 0.5) * RAIN_SPAN_XZ;
      rainPositions[i * 3 + 1] = (rainRand() - 0.5) * RAIN_SPAN_Y;
      rainPositions[i * 3 + 2] = (rainRand() - 0.5) * RAIN_SPAN_XZ;
      rainSpeeds[i] = 11.5 + rainRand() * 6.0;
    }
    const rainGeo = new THREE.BufferGeometry();
    const rainPosAttr = new THREE.BufferAttribute(rainPositions, 3);
    rainGeo.setAttribute('position', rainPosAttr);
    const rainStreakTex = createRainStreakTexture();
    const rainMat = new THREE.PointsMaterial({
      color: 0xcbe2ff,
      map: rainStreakTex ?? undefined,
      size: isMinecraft ? 0.34 : 0.42,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const rainPoints = new THREE.Points(rainGeo, rainMat);
    rainPoints.name = 'WeatherRain';
    rainPoints.visible = false;
    rainPoints.frustumCulled = false;
    rainPoints.raycast = () => {};
    scene.add(rainPoints);

    const overcastDayColor = new THREE.Color(0x74879c);
    const overcastNightColor = new THREE.Color(0x141d2e);
    let weatherTintCurrent = 0;
    let prevWeatherCondition: ErbilWeatherSnapshot['condition'] | null = null;

    // ---- Half-Resolution Selective Bloom Post-Processing (Citadel Mode only; Minecraft renders directly for razor-sharp pixels) ----
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isMinecraft) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width0 / 2)), Math.max(1, Math.floor(height0 / 2))),
        atmosphere ? atmosphere.current.bloomStrength : 0.22,
        0.55,
        atmosphere ? atmosphere.current.bloomThreshold : 0.9
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // ---- Reduced Motion & Visibility Listeners ----
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    motionQuery.addEventListener('change', onMotionChange);

    // ---- Camera Transitions, Drawer Offset, Multi-Touch Guard & Keyboard Nav ----
    let animatingCamera = false;
    let flightStartNow = 0;
    let flightDurationMs = 850;
    let flightArcLift = 0;
    let flightTargetBuilding: BuildingId | null = null;
    const flightStartPos = frame0.pos.clone();
    const flightStartTarget = OVERVIEW_TARGET.clone();
    const desiredCamPos = frame0.pos.clone();
    const desiredTarget = OVERVIEW_TARGET.clone();
    const tmpSpherical = new THREE.Spherical();
    const tmpOffset = new THREE.Vector3();
    const tmpForward = new THREE.Vector3();
    const tmpRight = new THREE.Vector3();
    const upAxis = new THREE.Vector3(0, 1, 0);
    let currentDrawerOffset = 0;
    let prevSelected: BuildingId | null = null;
    let prevResetSig = resetSigRef.current;
    let prevCameraCmdId = cameraCmdRef.current?.id ?? 0;
    let hoveredBuilding: BuildingId | null = null;
    let userInteracting = false;
    let lastUserInteractNow = 0;
    let lastCompassDeg = Number.NaN;
    let prevIsTopDown: boolean | null = null;

    const startCameraFlight = (
      toPos: THREE.Vector3,
      toTarget: THREE.Vector3,
      durationSec: number,
      arrivingId: BuildingId | null,
      nowMs: number,
      allowArc = true
    ) => {
      flightStartPos.copy(camera.position);
      flightStartTarget.copy(controls.target);
      desiredCamPos.copy(toPos);
      desiredTarget.copy(toTarget);
      const travelDist = flightStartPos.distanceTo(toPos);
      flightArcLift = allowArc ? Math.min(3.8, Math.max(0, (travelDist - 7) * 0.16)) : 0;
      flightStartNow = nowMs;
      flightDurationMs = Math.max(50, durationSec * 1000);
      flightTargetBuilding = arrivingId;
      animatingCamera = true;
    };

    const runZoomStep = (factor: number, nowMs: number) => {
      tmpOffset.copy(camera.position).sub(controls.target);
      const curDist = tmpOffset.length();
      const nextDist = Math.max(controls.minDistance, Math.min(controls.maxDistance, curDist * factor));
      if (Math.abs(nextDist - curDist) < 0.05) return;
      tmpOffset.setLength(nextDist);
      const nextPos = controls.target.clone().add(tmpOffset);
      nextPos.y = Math.max(MIN_CAM_Y, nextPos.y);
      startCameraFlight(nextPos, controls.target.clone(), 0.34, null, nowMs, false);
    };

    const runToggleTilt = (nowMs: number, narrow: boolean) => {
      tmpOffset.copy(camera.position).sub(controls.target);
      tmpSpherical.setFromVector3(tmpOffset);
      const goingTopDown = tmpSpherical.phi > 0.72;
      tmpSpherical.phi = goingTopDown ? 0.42 : narrow ? 1.18 : 1.24;
      if (goingTopDown) {
        const minTopDist = isMinecraft ? (narrow ? 42 : 36) : narrow ? 30 : 26;
        if (tmpSpherical.radius < minTopDist) {
          tmpSpherical.radius = Math.min(controls.maxDistance, minTopDist);
        }
      }
      tmpOffset.setFromSpherical(tmpSpherical);
      const nextPos = controls.target.clone().add(tmpOffset);
      nextPos.y = Math.max(MIN_CAM_Y, nextPos.y);
      startCameraFlight(nextPos, controls.target.clone(), 0.52, null, nowMs, false);
    };

    const runOverviewReset = (nowMs: number) => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      const ov = getOverviewFrame(w, h, isMinecraft);
      controls.maxDistance = Math.max(isMinecraft ? 140 : 85, ov.dist * 1.45);
      startCameraFlight(ov.pos, OVERVIEW_TARGET, 0.72, null, nowMs, true);
    };

    controls.addEventListener('start', () => {
      userInteracting = true;
      animatingCamera = false;
      if (flightTargetBuilding) {
        const pending = flightTargetBuilding;
        flightTargetBuilding = null;
        onArrivedRef.current?.(pending);
      }
    });

    controls.addEventListener('end', () => {
      userInteracting = false;
      lastUserInteractNow = performance.now();
    });

    // ---- First-Person Minecraft Walk/Fly Controller ----
    const PLAYER_HALF_W = 0.15;
    const PLAYER_HEIGHT = 0.85;
    const EYE_HEIGHT = 0.82;
    const WALK_SPEED = 3.8;
    const FLY_SPEED = 5.2;
    const RIDE_SPEED = WALK_SPEED * 1.85;
    const RIDE_VERT_SPEED = 5.8;
    const GRAVITY = -14;
    const JUMP_VEL = 5.4;

    let wasFps = false;
    let fpsFlyMode = false;
    let fpsGrounded = true;
    let fpsVelY = 0;
    let fpsYaw = 0;
    let fpsPitch = -0.05;
    const fpsPos = new THREE.Vector3(0, 0.0, 12.2);
    const fpsAimDir = new THREE.Vector3();
    const tmpPhoenixPos = new THREE.Vector3();
    const tmpToPhoenix = new THREE.Vector3();
    const tmpWhistleTarget = new THREE.Vector3();
    let fpsMoveFwd = 0;
    let fpsMoveRight = 0;
    let fpsLookYawRate = 0;
    let fpsLookPitchRate = 0;
    let fpsAscend = false;
    let fpsDescend = false;
    let fpsAimHit: { hit: [number, number, number]; adjacent: [number, number, number] } | null = null;
    let fpsLastSpaceTap = 0;
    let lastReportedFly: boolean | null = null;
    let lastReportedHasTarget: boolean | null = null;
    let lastReportedEditCount: number | null = null;
    let lastReportedNearbyBuilding: BuildingId | null | undefined = undefined;
    let lastReportedPhoenixState: PhoenixRideState | null = null;
    let lastReportedCanWhistle: boolean | null = null;
    let lastReportedCanMount: boolean | null = null;
    let lastReportedPlayerX = Number.NaN;
    let lastReportedPlayerZ = Number.NaN;
    let lastReportedPlayerYaw = Number.NaN;
    let lastCompassEmitNow = 0;
    let heldWalkPhase = 0;
    let heldSwingTimer = 0;
    let headBobPhase = 0;
    let headBobAmp = 0;
    let prevRideYaw = 0;
    let rideBankAngle = 0;
    let rideSpeedNorm = 0;
    let safeDismountGlide = false;
    const HELD_SWING_DURATION = 0.2;

    let audioCtx: AudioContext | null = null;
    let noiseBuffer: AudioBuffer | null = null;
    let wingNoiseBuffer: AudioBuffer | null = null;

    const getAudioCtx = (): AudioContext | null => {
      try {
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) return null;
        if (!audioCtx) {
          audioCtx = new AudioCtor();
        }
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume();
        }
        return audioCtx;
      } catch {
        return null;
      }
    };

    const playVoxelSound = (kind: 'break' | 'place') => {
      try {
        const ctx = getAudioCtx();
        if (!ctx) return;
        const nowT = ctx.currentTime;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        if (kind === 'break') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(155, nowT);
          osc.frequency.exponentialRampToValueAtTime(64, nowT + 0.075);
          gain.gain.setValueAtTime(0.085, nowT);
          gain.gain.exponentialRampToValueAtTime(0.001, nowT + 0.08);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(nowT);
          osc.stop(nowT + 0.085);

          if (!noiseBuffer) {
            const len = Math.floor(ctx.sampleRate * 0.05);
            noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) {
              data[i] = (Math.random() * 2 - 1) * (1 - i / len);
            }
          }
          const src = ctx.createBufferSource();
          src.buffer = noiseBuffer;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = 920;
          filter.Q.value = 1.4;
          const nGain = ctx.createGain();
          nGain.gain.setValueAtTime(0.045, nowT);
          nGain.gain.exponentialRampToValueAtTime(0.001, nowT + 0.048);
          src.connect(filter);
          filter.connect(nGain);
          nGain.connect(ctx.destination);
          src.start(nowT);
        } else {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(205, nowT);
          osc.frequency.exponentialRampToValueAtTime(315, nowT + 0.055);
          gain.gain.setValueAtTime(0.075, nowT);
          gain.gain.exponentialRampToValueAtTime(0.001, nowT + 0.06);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(nowT);
          osc.stop(nowT + 0.065);
        }
      } catch {
        // Ignore Web Audio errors on unsupported/restricted environments
      }
    };

    const playPhoenixWhistle = () => {
      triggerHaptic('medium');
      try {
        const ctx = getAudioCtx();
        if (!ctx) return;
        const nowT = ctx.currentTime;

        // Melodic 2-note rising-falling call with gentle vibrato
        const osc = ctx.createOscillator();
        const vibrato = ctx.createOscillator();
        const vibratoGain = ctx.createGain();
        const env = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(1140, nowT);
        osc.frequency.exponentialRampToValueAtTime(1580, nowT + 0.14);
        osc.frequency.setValueAtTime(1460, nowT + 0.19);
        osc.frequency.exponentialRampToValueAtTime(1820, nowT + 0.31);
        osc.frequency.exponentialRampToValueAtTime(1290, nowT + 0.46);

        vibrato.type = 'sine';
        vibrato.frequency.setValueAtTime(6.8, nowT);
        vibratoGain.gain.setValueAtTime(22, nowT);
        vibrato.connect(vibratoGain);
        vibratoGain.connect(osc.frequency);

        env.gain.setValueAtTime(0.0008, nowT);
        env.gain.exponentialRampToValueAtTime(0.11, nowT + 0.04);
        env.gain.exponentialRampToValueAtTime(0.025, nowT + 0.17);
        env.gain.exponentialRampToValueAtTime(0.125, nowT + 0.23);
        env.gain.exponentialRampToValueAtTime(0.0008, nowT + 0.48);

        osc.connect(env);
        env.connect(ctx.destination);
        osc.start(nowT);
        vibrato.start(nowT);
        osc.stop(nowT + 0.5);
        vibrato.stop(nowT + 0.5);
      } catch {
        // Ignore Web Audio errors on unsupported/restricted environments
      }
    };

    const playPhoenixWingbeat = () => {
      triggerHaptic('success');
      try {
        const ctx = getAudioCtx();
        if (!ctx) return;
        const nowT = ctx.currentTime;

        if (!wingNoiseBuffer) {
          const len = Math.floor(ctx.sampleRate * 0.38);
          wingNoiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
          const data = wingNoiseBuffer.getChannelData(0);
          for (let i = 0; i < len; i++) {
            const envT = Math.sin((i / len) * Math.PI);
            data[i] = (Math.random() * 2 - 1) * envT;
          }
        }

        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = wingNoiseBuffer;
        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.setValueAtTime(540, nowT);
        lowpass.frequency.exponentialRampToValueAtTime(175, nowT + 0.36);
        lowpass.Q.value = 0.9;

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.001, nowT);
        nGain.gain.exponentialRampToValueAtTime(0.16, nowT + 0.08);
        nGain.gain.exponentialRampToValueAtTime(0.001, nowT + 0.38);

        noiseSrc.connect(lowpass);
        lowpass.connect(nGain);
        nGain.connect(ctx.destination);
        noiseSrc.start(nowT);

        // Warm low wingbeat thump
        const thump = ctx.createOscillator();
        const tGain = ctx.createGain();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(118, nowT);
        thump.frequency.exponentialRampToValueAtTime(56, nowT + 0.24);
        tGain.gain.setValueAtTime(0.085, nowT);
        tGain.gain.exponentialRampToValueAtTime(0.001, nowT + 0.26);
        thump.connect(tGain);
        tGain.connect(ctx.destination);
        thump.start(nowT);
        thump.stop(nowT + 0.28);
      } catch {
        // Ignore Web Audio errors on unsupported/restricted environments
      }
    };

    let fpsLookPointerId: number | null = null;
    let fpsLookLastX = 0;
    let fpsLookLastY = 0;
    let fpsLookDownX = 0;
    let fpsLookDownY = 0;
    let fpsLookDownTime = 0;
    let fpsLookDidDrag = false;

    const getGroundY = (wx: number, wz: number, startY = 24): number => {
      if (!mcWorld) return 0;
      const gx = Math.floor(wx / VOXEL_SIZE + 0.5);
      const gz = Math.floor(wz / VOXEL_SIZE + 0.5);
      const maxGy = Math.min(54, Math.max(4, Math.floor(startY / VOXEL_SIZE) + 2));
      for (let gy = maxGy; gy >= -4; gy--) {
        if (
          mcWorld.hasSolidBlock(gx, gy, gz) &&
          !mcWorld.hasSolidBlock(gx, gy + 1, gz) &&
          !mcWorld.hasSolidBlock(gx, gy + 2, gz)
        ) {
          return (gy + 1) * VOXEL_SIZE;
        }
      }
      return 0;
    };

    const computeNearbyBuilding = (): BuildingId | null => {
      if (!mcWorld) return null;
      let nearest: BuildingId | null = null;
      let bestDistBlocks = Infinity;
      for (const spec of BUILDING_LAYOUT) {
        const grp = buildingGroups[spec.id];
        if (!grp) continue;
        const distBlocks = Math.hypot(fpsPos.x - grp.position.x, fpsPos.z - grp.position.z) / VOXEL_SIZE;
        const radius = FPS_BUILDING_DETECT_RADIUS_BLOCKS[spec.id];
        if (distBlocks <= radius && distBlocks < bestDistBlocks) {
          bestDistBlocks = distBlocks;
          nearest = spec.id;
        }
      }
      return nearest;
    };

    const emitFpsState = () => {
      if (!mcWorld) return;
      const phoenixState = mcWorld.phoenixMob.getState();
      const isRiding = phoenixState === 'riding';
      mcWorld.phoenixMob.getWorldPosition(tmpPhoenixPos);
      camera.getWorldDirection(fpsAimDir);
      tmpToPhoenix.copy(tmpPhoenixPos).sub(camera.position);
      const distToPhoenix = tmpToPhoenix.length();
      const lookDot = distToPhoenix > 0.001 ? fpsAimDir.dot(tmpToPhoenix) / distToPhoenix : 0;
      const lookingAtPhoenix = lookDot > 0.72;
      const horizDistToPhoenix = Math.hypot(tmpPhoenixPos.x - fpsPos.x, tmpPhoenixPos.z - fpsPos.z);
      const canWhistlePhoenix =
        (phoenixState === 'orbiting' || phoenixState === 'ascending') && lookingAtPhoenix;
      const canMountPhoenix = phoenixState === 'landed' && horizDistToPhoenix <= 8 * VOXEL_SIZE;

      const hasTarget = !isRiding && fpsAimHit !== null;
      const editCount = mcWorld.getEditCount();
      const nearbyBuilding = isRiding ? null : computeNearbyBuilding();
      const discreteChanged =
        fpsFlyMode !== lastReportedFly ||
        hasTarget !== lastReportedHasTarget ||
        editCount !== lastReportedEditCount ||
        nearbyBuilding !== lastReportedNearbyBuilding ||
        phoenixState !== lastReportedPhoenixState ||
        canWhistlePhoenix !== lastReportedCanWhistle ||
        canMountPhoenix !== lastReportedCanMount;
      const nowMs = performance.now();
      const poseMoved =
        Number.isNaN(lastReportedPlayerYaw) ||
        Math.abs(fpsPos.x - lastReportedPlayerX) > 0.08 ||
        Math.abs(fpsPos.z - lastReportedPlayerZ) > 0.08 ||
        Math.abs(fpsYaw - lastReportedPlayerYaw) > 0.015;
      const poseReady = poseMoved && nowMs - lastCompassEmitNow >= 50;

      if (discreteChanged || poseReady) {
        lastReportedFly = fpsFlyMode;
        lastReportedHasTarget = hasTarget;
        lastReportedEditCount = editCount;
        lastReportedNearbyBuilding = nearbyBuilding;
        lastReportedPhoenixState = phoenixState;
        lastReportedCanWhistle = canWhistlePhoenix;
        lastReportedCanMount = canMountPhoenix;
        lastReportedPlayerX = fpsPos.x;
        lastReportedPlayerZ = fpsPos.z;
        lastReportedPlayerYaw = fpsYaw;
        lastCompassEmitNow = nowMs;
        onFpsStateChangeRef.current?.({
          flyMode: fpsFlyMode,
          hasTarget,
          editCount,
          nearbyBuilding,
          playerX: fpsPos.x,
          playerZ: fpsPos.z,
          playerYaw: fpsYaw,
          phoenixState,
          canWhistlePhoenix,
          canMountPhoenix,
        });
      }
    };

    const collidesAt = (px: number, py: number, pz: number): boolean => {
      if (!mcWorld) return false;
      const eps = 1e-4;
      const minGx = Math.floor((px - PLAYER_HALF_W + eps) / VOXEL_SIZE + 0.5);
      const maxGx = Math.floor((px + PLAYER_HALF_W - eps) / VOXEL_SIZE + 0.5);
      const minGy = Math.floor((py + eps) / VOXEL_SIZE);
      const maxGy = Math.floor((py + PLAYER_HEIGHT - eps) / VOXEL_SIZE);
      const minGz = Math.floor((pz - PLAYER_HALF_W + eps) / VOXEL_SIZE + 0.5);
      const maxGz = Math.floor((pz + PLAYER_HALF_W - eps) / VOXEL_SIZE + 0.5);
      for (let gy = minGy; gy <= maxGy; gy++) {
        for (let gz = minGz; gz <= maxGz; gz++) {
          for (let gx = minGx; gx <= maxGx; gx++) {
            if (mcWorld.hasSolidBlock(gx, gy, gz)) return true;
          }
        }
      }
      return false;
    };

    const refreshFpsAim = () => {
      if (!mcWorld || !fpsModeRef.current) {
        fpsAimHit = null;
        return;
      }
      if (mcWorld.phoenixMob.getState() === 'riding') {
        fpsAimHit = null;
        mcWorld.setTargetHighlight(null);
        emitFpsState();
        return;
      }
      camera.getWorldDirection(fpsAimDir);
      fpsAimHit = mcWorld.raycastVoxel(camera.position, fpsAimDir, 4.8);
      mcWorld.setTargetHighlight(fpsAimHit ? fpsAimHit.hit : null);
      emitFpsState();
    };

    const fpsController: FpsControllerHandle = {
      breakTargeted: () => {
        if (!mcWorld || !fpsModeRef.current) return;
        if (mcWorld.phoenixMob.getState() === 'riding') return;
        heldSwingTimer = HELD_SWING_DURATION;
        if (!fpsAimHit) return;
        const [gx, gy, gz] = fpsAimHit.hit;
        if (mcWorld.breakBlock(gx, gy, gz)) {
          playVoxelSound('break');
          refreshFpsAim();
        }
      },
      placeTargeted: (blockType: EditableBlockType) => {
        if (!mcWorld || !fpsModeRef.current) return;
        if (mcWorld.phoenixMob.getState() === 'riding') return;
        heldSwingTimer = HELD_SWING_DURATION;
        if (!fpsAimHit) return;
        const [ax, ay, az] = fpsAimHit.adjacent;
        const vMinX = (ax - 0.5) * VOXEL_SIZE;
        const vMaxX = (ax + 0.5) * VOXEL_SIZE;
        const vMinY = ay * VOXEL_SIZE;
        const vMaxY = (ay + 1) * VOXEL_SIZE;
        const vMinZ = (az - 0.5) * VOXEL_SIZE;
        const vMaxZ = (az + 0.5) * VOXEL_SIZE;
        const overlapsPlayer =
          fpsPos.x + PLAYER_HALF_W > vMinX + 1e-4 &&
          fpsPos.x - PLAYER_HALF_W < vMaxX - 1e-4 &&
          fpsPos.y + PLAYER_HEIGHT > vMinY + 1e-4 &&
          fpsPos.y < vMaxY - 1e-4 &&
          fpsPos.z + PLAYER_HALF_W > vMinZ + 1e-4 &&
          fpsPos.z - PLAYER_HALF_W < vMaxZ - 1e-4;
        if (overlapsPlayer) return;
        if (mcWorld.placeBlock(ax, ay, az, blockType)) {
          playVoxelSound('place');
          refreshFpsAim();
        }
      },
      toggleFly: () => {
        if (!fpsModeRef.current) return;
        if (mcWorld?.phoenixMob.getState() === 'riding') return;
        fpsFlyMode = !fpsFlyMode;
        if (fpsFlyMode) {
          fpsVelY = 0;
          fpsGrounded = false;
          safeDismountGlide = false;
        }
        emitFpsState();
      },
      jump: () => {
        if (!fpsModeRef.current || fpsFlyMode) return;
        if (mcWorld?.phoenixMob.getState() === 'riding') return;
        if (fpsGrounded) {
          fpsVelY = JUMP_VEL;
          fpsGrounded = false;
        }
      },
      setMove: (forward: number, right: number) => {
        fpsMoveFwd = Math.max(-1, Math.min(1, forward));
        fpsMoveRight = Math.max(-1, Math.min(1, right));
      },
      setLookRate: (yawRate: number, pitchRate: number) => {
        fpsLookYawRate = Math.max(-6, Math.min(6, yawRate));
        fpsLookPitchRate = Math.max(-6, Math.min(6, pitchRate));
      },
      setVertical: (up: boolean, down: boolean) => {
        fpsAscend = up;
        fpsDescend = down;
      },
      resetEdits: () => {
        if (!mcWorld) return;
        mcWorld.resetCustomEdits();
        refreshFpsAim();
      },
      whistlePhoenix: () => {
        if (!mcWorld || !fpsModeRef.current) return;
        const st = mcWorld.phoenixMob.getState();
        if (st !== 'orbiting' && st !== 'ascending') return;
        const fwdX = -Math.sin(fpsYaw);
        const fwdZ = -Math.cos(fpsYaw);
        const landDist = 2.9;
        const tx = Math.max(-36, Math.min(36, fpsPos.x + fwdX * landDist));
        const tz = Math.max(-36, Math.min(36, fpsPos.z + fwdZ * landDist));
        const groundY = getGroundY(tx, tz, fpsPos.y + 3.0);
        tmpWhistleTarget.set(tx, groundY + 0.68, tz);
        const faceYaw = Math.atan2(fpsPos.x - tx, fpsPos.z - tz);
        mcWorld.phoenixMob.whistleTo(tmpWhistleTarget, faceYaw);
        playPhoenixWhistle();
        emitFpsState();
      },
      mountPhoenix: () => {
        if (!mcWorld || !fpsModeRef.current) return;
        if (mcWorld.phoenixMob.getState() !== 'landed') return;
        mcWorld.phoenixMob.getWorldPosition(tmpPhoenixPos);
        const groundY = getGroundY(tmpPhoenixPos.x, tmpPhoenixPos.z, tmpPhoenixPos.y + 2.5);
        fpsPos.set(tmpPhoenixPos.x, Math.max(tmpPhoenixPos.y + 0.55, groundY + 1.25), tmpPhoenixPos.z);
        fpsVelY = 0;
        fpsGrounded = false;
        safeDismountGlide = false;
        prevRideYaw = fpsYaw;
        rideBankAngle = 0;
        rideSpeedNorm = 0.25;
        fpsAimHit = null;
        mcWorld.setTargetHighlight(null);
        if (heldBlockMesh) heldBlockMesh.visible = false;
        mcWorld.phoenixMob.mount();
        camera.position.set(fpsPos.x, fpsPos.y + EYE_HEIGHT, fpsPos.z);
        mcWorld.phoenixMob.setRidingPose(camera.position, fpsYaw, fpsPitch, rideSpeedNorm, rideBankAngle);
        playPhoenixWingbeat();
        emitFpsState();
      },
      dismountPhoenix: () => {
        if (!mcWorld || !fpsModeRef.current) return;
        if (mcWorld.phoenixMob.getState() !== 'riding') return;
        mcWorld.phoenixMob.dismount();
        playPhoenixWingbeat();
        rideBankAngle = 0;
        rideSpeedNorm = 0;

        // Safe dismount: never trap player inside blocks; gentle slow-fall glide if mid-air
        const groundY = getGroundY(fpsPos.x, fpsPos.z, fpsPos.y + 1.0);
        if (collidesAt(fpsPos.x, fpsPos.y, fpsPos.z)) {
          fpsPos.y = Math.max(fpsPos.y, groundY);
        }
        if (fpsPos.y > groundY + 1.6 && !fpsFlyMode) {
          fpsVelY = -1.2;
          fpsGrounded = false;
          safeDismountGlide = true;
        } else {
          fpsPos.y = Math.max(fpsPos.y, groundY);
          fpsVelY = 0;
          fpsGrounded = true;
          safeDismountGlide = false;
        }
        if (heldBlockMesh) heldBlockMesh.visible = true;
        emitFpsState();
      },
    };

    const actionTarget = fpsActionPropRef.current;
    if (actionTarget) {
      actionTarget.current = mcWorld ? fpsController : null;
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const activePointers = new Set<number>();
    let wasMultiTouch = false;
    let isPointerDragging = false;
    let downX = 0;
    let downY = 0;
    let downTime = 0;
    let lastEmptyTapTime = 0;
    let lastEmptyTapX = 0;
    let lastEmptyTapY = 0;

    const getHitBuilding = (clientX: number, clientY: number): BuildingId | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(buildingGroupList, true);
      for (let i = 0; i < hits.length; i++) {
        let cur: THREE.Object3D | null = hits[i].object;
        while (cur) {
          const bid = cur.userData?.buildingId as BuildingId | undefined;
          if (bid) return bid;
          cur = cur.parent;
        }
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (fpsModeRef.current) {
        if (e.target !== renderer.domElement) return;
        if (fpsLookPointerId === null) {
          fpsLookPointerId = e.pointerId;
          fpsLookLastX = e.clientX;
          fpsLookLastY = e.clientY;
          fpsLookDownX = e.clientX;
          fpsLookDownY = e.clientY;
          fpsLookDownTime = performance.now();
          fpsLookDidDrag = false;
          try {
            renderer.domElement.setPointerCapture(e.pointerId);
          } catch {
            // Ignore if pointer capture is unsupported
          }
        }
        return;
      }

      activePointers.add(e.pointerId);
      if (activePointers.size > 1) {
        wasMultiTouch = true;
      } else {
        downX = e.clientX;
        downY = e.clientY;
        downTime = performance.now();
        isPointerDragging = false;
      }
      if (e.pointerType === 'mouse') {
        renderer.domElement.style.cursor = 'grabbing';
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (fpsModeRef.current) {
        if (e.target !== renderer.domElement) return;
        if (e.pointerId === fpsLookPointerId) {
          const dx = e.clientX - fpsLookLastX;
          const dy = e.clientY - fpsLookLastY;
          fpsLookLastX = e.clientX;
          fpsLookLastY = e.clientY;
          if (Math.hypot(e.clientX - fpsLookDownX, e.clientY - fpsLookDownY) > 5) {
            fpsLookDidDrag = true;
          }
          const sens = e.pointerType === 'touch' ? 0.0046 : 0.0028;
          fpsYaw -= dx * sens;
          fpsPitch = Math.max(-1.42, Math.min(1.42, fpsPitch - dy * sens));
        }
        return;
      }

      if (activePointers.size >= 1 && Math.hypot(e.clientX - downX, e.clientY - downY) > 6) {
        isPointerDragging = true;
      }
      if (e.pointerType !== 'mouse' || activePointers.size > 0) return;
      if (isOverlayOpenRef.current && host.clientWidth < 900) return;
      const hit = getHitBuilding(e.clientX, e.clientY);
      hoveredBuilding = hit;
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      if (fpsModeRef.current) {
        if (e.pointerId === fpsLookPointerId) {
          if (
            e.type === 'pointerup' &&
            e.pointerType === 'mouse' &&
            !fpsLookDidDrag &&
            performance.now() - fpsLookDownTime < 350
          ) {
            if (e.button === 0) {
              fpsController.breakTargeted();
            } else if (e.button === 2) {
              fpsController.placeTargeted(selectedBlockRef.current);
            }
          }
          fpsLookPointerId = null;
        }
        return;
      }

      activePointers.delete(e.pointerId);
      if (e.pointerType === 'mouse' && activePointers.size === 0) {
        renderer.domElement.style.cursor = hoveredBuilding ? 'pointer' : 'grab';
      }

      const cleanSingleTap =
        e.type === 'pointerup' &&
        !wasMultiTouch &&
        !isPointerDragging &&
        activePointers.size === 0 &&
        Math.hypot(e.clientX - downX, e.clientY - downY) <= 8 &&
        performance.now() - downTime < 450;

      if (cleanSingleTap) {
        const hit = getHitBuilding(e.clientX, e.clientY);
        if (hit) {
          lastEmptyTapTime = 0;
          onSelectRef.current(hit);
        } else {
          // Double-tap empty sky/water/ground -> smooth reset to full city overview!
          const nowMs = performance.now();
          if (
            nowMs - lastEmptyTapTime < 340 &&
            Math.hypot(e.clientX - lastEmptyTapX, e.clientY - lastEmptyTapY) < 30
          ) {
            lastEmptyTapTime = 0;
            runOverviewReset(nowMs);
          } else {
            lastEmptyTapTime = nowMs;
            lastEmptyTapX = e.clientX;
            lastEmptyTapY = e.clientY;
          }
        }
      }

      if (activePointers.size === 0) {
        wasMultiTouch = false;
        isPointerDragging = false;
      }
    };

    const onLostPointerCapture = (e: PointerEvent) => {
      if (fpsModeRef.current && e.pointerId === fpsLookPointerId) {
        fpsLookPointerId = null;
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (fpsModeRef.current) {
        e.preventDefault();
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('lostpointercapture', onLostPointerCapture);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    // Desktop keyboard navigation (WASD / Arrows pan, Q/E orbit, +/- zoom, R reset, T tilt; FPS walk/fly & edit)
    const pressedKeys = new Set<string>();
    const isTypingTarget = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      const tag = el?.tagName ?? '';
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el?.isContentEditable);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isOverlayOpenRef.current || isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      const key = e.key.toLowerCase();

      if (fpsModeRef.current) {
        const isRidingPhoenix = mcWorld?.phoenixMob.getState() === 'riding';
        if (
          ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(key)
        ) {
          pressedKeys.add(key);
          if (key.startsWith('arrow')) e.preventDefault();
        } else if (e.code === 'Space' || key === ' ') {
          e.preventDefault();
          pressedKeys.add(' ');
          if (!e.repeat && !isRidingPhoenix) {
            const nowTap = performance.now();
            if (nowTap - fpsLastSpaceTap < 300) {
              fpsLastSpaceTap = 0;
              fpsController.toggleFly();
            } else {
              fpsLastSpaceTap = nowTap;
              fpsController.jump();
            }
          }
        } else if (key === 'f' && !e.repeat) {
          if (lastReportedCanWhistle) {
            e.preventDefault();
            fpsController.whistlePhoenix();
          }
        } else if ((key === 'b' || key === 'q') && !e.repeat) {
          if (!isRidingPhoenix) {
            e.preventDefault();
            fpsController.breakTargeted();
          }
        } else if (key === 'e' && !e.repeat) {
          if (isRidingPhoenix) {
            e.preventDefault();
            fpsController.dismountPhoenix();
            return;
          }
          if (lastReportedCanMount) {
            e.preventDefault();
            fpsController.mountPhoenix();
            return;
          }
          if (lastReportedNearbyBuilding) {
            return;
          }
          e.preventDefault();
          fpsController.placeTargeted(selectedBlockRef.current);
        } else if (key === 'p' && !e.repeat) {
          if (!isRidingPhoenix) {
            e.preventDefault();
            fpsController.placeTargeted(selectedBlockRef.current);
          }
        } else if (e.key >= '1' && e.key <= '9') {
          const slot = HOTBAR_BLOCKS[Number(e.key) - 1];
          if (slot) onSelectHotbarBlockRef.current?.(slot.type);
        }
        return;
      }

      if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        pressedKeys.add(key);
        animatingCamera = false;
        lastUserInteractNow = performance.now();
        if (key.startsWith('arrow')) e.preventDefault();
      } else if (key === '+' || key === '=') {
        e.preventDefault();
        runZoomStep(0.76, performance.now());
      } else if (key === '-' || key === '_') {
        e.preventDefault();
        runZoomStep(1.32, performance.now());
      } else if (key === 'r') {
        e.preventDefault();
        runOverviewReset(performance.now());
      } else if (key === 't') {
        e.preventDefault();
        runToggleTilt(performance.now(), host.clientWidth < 900);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      pressedKeys.delete(key);
      if (e.code === 'Space') pressedKeys.delete(' ');
    };

    const onWindowBlur = () => {
      pressedKeys.clear();
      activePointers.clear();
      wasMultiTouch = false;
      isPointerDragging = false;
      fpsLookPointerId = null;
      fpsMoveFwd = 0;
      fpsMoveRight = 0;
      fpsLookYawRate = 0;
      fpsLookPitchRate = 0;
      fpsAscend = false;
      fpsDescend = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    const handleResize = () => {
      if (!host) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      const narrow = w < 900;
      const nextFrame = getOverviewFrame(w, h, isMinecraft);

      camera.fov = nextFrame.fov;
      camera.aspect = w / h;
      if (currentDrawerOffset > 0.5 && !narrow) {
        camera.setViewOffset(w, h, currentDrawerOffset, 0, w, h);
      } else {
        camera.clearViewOffset();
      }
      camera.updateProjectionMatrix();

      controls.rotateSpeed = narrow ? 0.65 : 0.78;
      controls.maxDistance = Math.max(isMinecraft ? 140 : 85, nextFrame.dist * 1.45);
      renderer.setPixelRatio(dprCap(narrow));
      renderer.setSize(w, h);
      if (composer && bloomPass) {
        composer.setSize(w, h);
        bloomPass.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
      }

      // Refresh cached marker dimensions on resize
      for (const spec of BUILDING_LAYOUT) {
        const el = markerElsRef.current[spec.id];
        if (el) {
          markerSizesRef.current[spec.id] = {
            w: el.offsetWidth || (narrow ? 76 : 124),
            h: el.offsetHeight || 28,
          };
        }
      }
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(host);

    // ---- Main Render & Animation Loop (performance.now() — ZERO deprecated THREE.Clock!) ----
    const tempVec = new THREE.Vector3();
    let rafId = 0;
    let isRunning = false;
    let lastNow = performance.now();
    let lastRenderNow = 0;
    let elapsed = 0;
    let prevMood: AtmosphereMood = initialMood;

    // Reusable projected marker pool & focus vectors (strictly zero per-frame GC allocations!)
    const tmpFocusTarget = new THREE.Vector3();
    const tmpFocusCam = new THREE.Vector3();
    const mcFocusMap: Record<
      BuildingId,
      { camOffset: [number, number, number]; targetOffset: [number, number, number] }
    > = {
      townhall: { camOffset: [0, 6.8, 15.2], targetOffset: [0, 3.6, 0] },
      gym: { camOffset: [7.4, 5.2, 7.4], targetOffset: [0.6, 2.8, 0.6] },
      masjid: { camOffset: [-7.4, 5.8, 7.4], targetOffset: [-0.6, 3.4, 0.6] },
      dojo: { camOffset: [7.4, 5.4, -7.4], targetOffset: [0.6, 3.0, -0.6] },
      restaurant: { camOffset: [-7.4, 4.8, -7.4], targetOffset: [-0.6, 2.6, -0.6] },
      university: { camOffset: [0, 5.4, 11.2], targetOffset: [0, 3.2, 0] },
      cinema: { camOffset: [11.2, 5.4, 0], targetOffset: [0, 3.2, 0] },
      vault: { camOffset: [-11.2, 5.4, 0], targetOffset: [0, 3.2, 0] },
    };
    const projectedMarkers: Array<{
      id: BuildingId;
      el: HTMLButtonElement | null;
      x: number;
      y: number;
      w: number;
      h: number;
      depth: number;
      camDist: number;
    }> = BUILDING_LAYOUT.map((spec) => ({
      id: spec.id,
      el: null,
      x: 0,
      y: 0,
      w: 96,
      h: 28,
      depth: 0,
      camDist: 0,
    }));

    const ringOpacities: Record<BuildingId, number> = {
      townhall: 0,
      masjid: 0,
      gym: 0,
      restaurant: 0,
      dojo: 0,
      university: 0,
      cinema: 0,
      vault: 0,
    };

    const tick = (now: number) => {
      if (!isRunning) return;
      rafId = requestAnimationFrame(tick);

      const dt = Math.min(0.1, Math.max(0.001, (now - lastNow) * 0.001));
      lastNow = now;

      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      const isNarrow = width < 900;
      const overlayOpen = isOverlayOpenRef.current;
      const sel = selectedRef.current;
      const targetMood = resolveMood(timeModeRef.current, solarPhaseRef.current);

      const activeCmd = cameraCmdRef.current;
      const hasNewCmd = activeCmd !== null && activeCmd.id !== prevCameraCmdId;

      const isFps = Boolean(fpsModeRef.current && mcWorld);
      if (isFps !== wasFps) {
        wasFps = isFps;
        if (isFps && mcWorld) {
          controls.enabled = false;
          animatingCamera = false;
          flightTargetBuilding = null;
          camera.near = 0.06;
          camera.updateProjectionMatrix();
          domeEnabledUniform.value = 0.0;
          fpsPos.set(0, 0.0, 12.2);
          fpsVelY = 0;
          fpsGrounded = true;
          fpsFlyMode = false;
          fpsYaw = 0;
          fpsPitch = -0.05;
          fpsMoveFwd = 0;
          fpsMoveRight = 0;
          fpsLookYawRate = 0;
          fpsLookPitchRate = 0;
          fpsAscend = false;
          fpsDescend = false;
          fpsLookPointerId = null;
          heldSwingTimer = 0;
          heldWalkPhase = 0;
          headBobPhase = 0;
          headBobAmp = 0;
          prevRideYaw = 0;
          rideBankAngle = 0;
          rideSpeedNorm = 0;
          safeDismountGlide = false;
          lastReportedFly = null;
          lastReportedHasTarget = null;
          lastReportedEditCount = null;
          lastReportedNearbyBuilding = undefined;
          lastReportedPhoenixState = null;
          lastReportedCanWhistle = null;
          lastReportedCanMount = null;
          lastReportedPlayerYaw = Number.NaN;
          lastCompassEmitNow = 0;
          camera.rotation.order = 'YXZ';
          camera.position.set(fpsPos.x, fpsPos.y + EYE_HEIGHT, fpsPos.z);
          camera.rotation.set(fpsPitch, fpsYaw, 0, 'YXZ');
          if (heldBlockMesh) heldBlockMesh.visible = true;
          refreshFpsAim();
        } else {
          controls.enabled = true;
          camera.rotation.order = 'XYZ';
          camera.near = 0.5;
          camera.updateProjectionMatrix();
          domeEnabledUniform.value = 1.0;
          fpsAimHit = null;
          fpsLookPointerId = null;
          fpsMoveFwd = 0;
          fpsMoveRight = 0;
          fpsLookYawRate = 0;
          fpsLookPitchRate = 0;
          fpsAscend = false;
          fpsDescend = false;
          heldSwingTimer = 0;
          headBobPhase = 0;
          headBobAmp = 0;
          rideBankAngle = 0;
          rideSpeedNorm = 0;
          safeDismountGlide = false;
          lastReportedNearbyBuilding = undefined;
          lastReportedPhoenixState = null;
          lastReportedCanWhistle = null;
          lastReportedCanMount = null;
          lastReportedPlayerYaw = Number.NaN;
          if (heldBlockMesh) heldBlockMesh.visible = false;
          mcWorld?.setTargetHighlight(null);
          mcWorld?.phoenixMob.resetToOrbit();
          runOverviewReset(now);
        }
      }

      // GPU Saver: throttle background 3D redraws while an overlay/drawer is open & camera is settled
      const activeWeather = timeModeRef.current === 'auto' ? liveWeatherRef.current : null;
      const weatherCondition = activeWeather?.condition ?? null;
      const stateChanged =
        isFps ||
        animatingCamera ||
        sel !== prevSelected ||
        targetMood !== prevMood ||
        weatherCondition !== prevWeatherCondition ||
        resetSigRef.current !== prevResetSig ||
        hasNewCmd ||
        pressedKeys.size > 0;
      const throttleMs = isNarrow ? 280 : 65;
      if (overlayOpen && !stateChanged && now - lastRenderNow < throttleMs) {
        return;
      }
      lastRenderNow = now;
      prevMood = targetMood;
      prevWeatherCondition = weatherCondition;

      if (!reducedMotion) {
        elapsed += dt;
      }

      if (isFps && mcWorld) {
        controls.autoRotate = false;
        if (overlayOpen && pressedKeys.size > 0) {
          pressedKeys.clear();
        }
        const physDt = Math.min(0.05, dt);
        if (fpsLookYawRate !== 0) {
          fpsYaw += fpsLookYawRate * physDt;
        }
        if (fpsLookPitchRate !== 0) {
          fpsPitch = Math.max(-1.42, Math.min(1.42, fpsPitch + fpsLookPitchRate * physDt));
        }

        let moveF = fpsMoveFwd;
        let moveR = fpsMoveRight;
        if (pressedKeys.has('w') || pressedKeys.has('arrowup')) moveF += 1;
        if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) moveF -= 1;
        if (pressedKeys.has('d') || pressedKeys.has('arrowright')) moveR += 1;
        if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) moveR -= 1;
        const moveLen = Math.hypot(moveF, moveR);
        if (moveLen > 1) {
          moveF /= moveLen;
          moveR /= moveLen;
        }

        const fwdX = -Math.sin(fpsYaw);
        const fwdZ = -Math.cos(fpsYaw);
        const rightX = Math.cos(fpsYaw);
        const rightZ = -Math.sin(fpsYaw);
        const isRidingPhoenix = mcWorld.phoenixMob.getState() === 'riding';

        if (isRidingPhoenix) {
          const vert =
            (fpsAscend || pressedKeys.has(' ') ? 1 : 0) -
            (fpsDescend || pressedKeys.has('shift') ? 1 : 0);
          const pitchLift =
            moveF > 0.12 && Math.abs(fpsPitch) > 0.1
              ? Math.sin(fpsPitch) * moveF * RIDE_SPEED * 0.55
              : 0;

          const dx = (fwdX * moveF + rightX * moveR) * RIDE_SPEED * physDt;
          const dz = (fwdZ * moveF + rightZ * moveR) * RIDE_SPEED * physDt;
          const dy = (vert * RIDE_VERT_SPEED + pitchLift) * physDt;

          fpsPos.x = Math.max(-48, Math.min(48, fpsPos.x + dx));
          fpsPos.z = Math.max(-48, Math.min(48, fpsPos.z + dz));
          const minRideY = getGroundY(fpsPos.x, fpsPos.z, fpsPos.y + 1.5) + 0.85;
          fpsPos.y = Math.max(minRideY, Math.min(34, fpsPos.y + dy));
          fpsVelY = 0;
          fpsGrounded = false;

          // Smooth banking roll into yaw turns and lateral strafe
          const yawRateEst = (fpsYaw - prevRideYaw) / Math.max(0.004, physDt);
          prevRideYaw = fpsYaw;
          const targetBank = Math.max(-0.36, Math.min(0.36, -yawRateEst * 0.14 - moveR * 0.24));
          const bankAlpha = reducedMotion ? 1 : 1 - Math.exp(-7.5 * physDt);
          rideBankAngle += (targetBank - rideBankAngle) * bankAlpha;

          const targetSpeedNorm = Math.min(1, Math.max(moveLen, Math.abs(vert) * 0.75));
          rideSpeedNorm += (targetSpeedNorm - rideSpeedNorm) * (1 - Math.exp(-6.0 * physDt));

          camera.position.set(fpsPos.x, fpsPos.y + EYE_HEIGHT, fpsPos.z);
          camera.rotation.set(fpsPitch, fpsYaw, -rideBankAngle * 0.36, 'YXZ');

          mcWorld.phoenixMob.setRidingPose(
            camera.position,
            fpsYaw,
            fpsPitch,
            rideSpeedNorm,
            rideBankAngle
          );

          if (heldBlockMesh) heldBlockMesh.visible = false;
          fpsAimHit = null;
          mcWorld.setTargetHighlight(null);
          emitFpsState();
        } else {
          const speed = fpsFlyMode ? FLY_SPEED : WALK_SPEED;
          const dx = (fwdX * moveF + rightX * moveR) * speed * physDt;
          const dz = (fwdZ * moveF + rightZ * moveR) * speed * physDt;

          // X-axis movement + 1-block auto-step
          if (dx !== 0) {
            if (!collidesAt(fpsPos.x + dx, fpsPos.y, fpsPos.z)) {
              fpsPos.x += dx;
            } else if (!fpsFlyMode && (fpsGrounded || fpsVelY >= -1.5)) {
              const stepY = (Math.floor((fpsPos.y + 0.02) / VOXEL_SIZE) + 1) * VOXEL_SIZE;
              if (
                stepY - fpsPos.y <= VOXEL_SIZE + 0.04 &&
                !collidesAt(fpsPos.x, stepY, fpsPos.z) &&
                !collidesAt(fpsPos.x + dx, stepY, fpsPos.z)
              ) {
                fpsPos.x += dx;
                fpsPos.y = stepY;
              }
            }
          }

          // Z-axis movement + 1-block auto-step
          if (dz !== 0) {
            if (!collidesAt(fpsPos.x, fpsPos.y, fpsPos.z + dz)) {
              fpsPos.z += dz;
            } else if (!fpsFlyMode && (fpsGrounded || fpsVelY >= -1.5)) {
              const stepY = (Math.floor((fpsPos.y + 0.02) / VOXEL_SIZE) + 1) * VOXEL_SIZE;
              if (
                stepY - fpsPos.y <= VOXEL_SIZE + 0.04 &&
                !collidesAt(fpsPos.x, stepY, fpsPos.z) &&
                !collidesAt(fpsPos.x, stepY, fpsPos.z + dz)
              ) {
                fpsPos.z += dz;
                fpsPos.y = stepY;
              }
            }
          }

          fpsPos.x = Math.max(-40, Math.min(40, fpsPos.x));
          fpsPos.z = Math.max(-40, Math.min(40, fpsPos.z));

          if (fpsFlyMode) {
            const vert =
              (fpsAscend || pressedKeys.has(' ') ? 1 : 0) -
              (fpsDescend || pressedKeys.has('shift') ? 1 : 0);
            const dy = vert * FLY_SPEED * physDt;
            if (dy !== 0 && !collidesAt(fpsPos.x, fpsPos.y + dy, fpsPos.z)) {
              fpsPos.y += dy;
            }
            fpsPos.y = Math.max(-0.95, Math.min(32, fpsPos.y));
            fpsVelY = 0;
            fpsGrounded = false;
            safeDismountGlide = false;
          } else {
            const maxFall = safeDismountGlide ? -3.4 : -22;
            const grav = safeDismountGlide ? GRAVITY * 0.25 : GRAVITY;
            fpsVelY = Math.max(maxFall, fpsVelY + grav * physDt);
            const dy = fpsVelY * physDt;
            if (!collidesAt(fpsPos.x, fpsPos.y + dy, fpsPos.z)) {
              fpsPos.y += dy;
              fpsGrounded = false;
            } else if (dy < 0) {
              const snapY = Math.floor((fpsPos.y + 1e-3) / VOXEL_SIZE) * VOXEL_SIZE;
              if (!collidesAt(fpsPos.x, snapY, fpsPos.z)) {
                fpsPos.y = snapY;
              }
              fpsVelY = 0;
              fpsGrounded = true;
              safeDismountGlide = false;
            } else {
              fpsVelY = 0;
            }
            if (fpsPos.y < -0.95) {
              fpsPos.y = -0.95;
              if (fpsVelY < 0) fpsVelY = 0;
              fpsGrounded = true;
              safeDismountGlide = false;
            }
          }

          // Smooth sinusoidal head-bob footsteps when walking on ground (damps cleanly to 0 when stopped, flying, or reducedMotion)
          const isWalkingOnGround = !reducedMotion && !fpsFlyMode && fpsGrounded && moveLen > 0.06;
          if (isWalkingOnGround) {
            const walkMag = Math.min(1, moveLen);
            headBobPhase += physDt * 9.2 * walkMag;
            headBobAmp += (walkMag - headBobAmp) * (1 - Math.exp(-10 * physDt));
          } else {
            headBobAmp += (0 - headBobAmp) * (reducedMotion ? 1 : 1 - Math.exp(-12 * physDt));
            if (headBobAmp < 0.001) headBobAmp = 0;
          }
          const headBobY = headBobAmp > 0 ? Math.sin(headBobPhase * 2) * 0.028 * headBobAmp : 0;
          const headBobRoll = headBobAmp > 0 ? Math.sin(headBobPhase) * 0.0085 * headBobAmp : 0;

          camera.position.set(fpsPos.x, fpsPos.y + EYE_HEIGHT + headBobY, fpsPos.z);
          camera.rotation.set(fpsPitch, fpsYaw, headBobRoll, 'YXZ');

          // Held-block hand: update material, responsive corner placement, figure-8 walk bob, and 0.20s swing
          if (heldBlockMesh) {
            heldBlockMesh.visible = true;
            const activeBlock = selectedBlockRef.current;
            if (lastHeldBlockType !== activeBlock) {
              lastHeldBlockType = activeBlock;
              heldBlockMesh.material = mcWorld.getBlockMaterial(activeBlock);
            }

            const d = 0.42;
            const halfH = d * Math.tan((camera.fov * Math.PI) / 360);
            const halfW = halfH * Math.max(0.4, camera.aspect);
            const handScale = Math.min(1.0, Math.max(0.5, halfW / 0.16));
            const baseX = Math.min(halfW * 0.65, halfH * 1.12);
            const baseY = -halfH * 0.6;
            const baseZ = -d;

            let bobX = 0;
            let bobY = 0;
            if (!reducedMotion) {
              if (moveLen > 0.05) {
                heldWalkPhase += physDt * 8.2 * Math.min(1, moveLen);
                const amp = Math.min(1, moveLen) * (fpsFlyMode ? 0.55 : 1.0);
                bobX = Math.sin(heldWalkPhase) * 0.014 * handScale * amp;
                bobY = Math.sin(heldWalkPhase * 2) * 0.01 * handScale * amp;
              } else {
                bobY = Math.sin(elapsed * 2.1) * 0.003 * handScale;
              }
            }

            let swingArc = 0;
            if (heldSwingTimer > 0) {
              heldSwingTimer = Math.max(0, heldSwingTimer - (reducedMotion ? HELD_SWING_DURATION : physDt));
              const p = 1 - heldSwingTimer / HELD_SWING_DURATION;
              swingArc = Math.sin(p * Math.PI);
            }

            heldBlockMesh.position.set(
              baseX + bobX - swingArc * 0.095 * handScale,
              baseY + bobY - swingArc * 0.055 * handScale,
              baseZ - swingArc * 0.135 * handScale
            );
            heldBlockMesh.rotation.set(
              0.14 - swingArc * 1.15,
              0.68 + swingArc * 0.55,
              -0.06 + swingArc * 0.44
            );
            heldBlockMesh.scale.setScalar(handScale);
          }

          refreshFpsAim();
        }
      } else {
        const idleEnoughForAutoOrbit = now - lastUserInteractNow > AUTO_ORBIT_IDLE_MS;
        controls.autoRotate =
          autoOrbitRef.current &&
          !sel &&
          !reducedMotion &&
          !overlayOpen &&
          !userInteracting &&
          !animatingCamera &&
          pressedKeys.size === 0 &&
          idleEnoughForAutoOrbit;

        if (resetSigRef.current !== prevResetSig) {
          prevResetSig = resetSigRef.current;
          runOverviewReset(now);
        }

        if (hasNewCmd && activeCmd) {
          prevCameraCmdId = activeCmd.id;
          lastUserInteractNow = now;
          if (activeCmd.type === 'reset') {
            runOverviewReset(now);
          } else if (activeCmd.type === 'zoomIn') {
            runZoomStep(0.74, now);
          } else if (activeCmd.type === 'zoomOut') {
            runZoomStep(1.34, now);
          } else if (activeCmd.type === 'toggleTilt') {
            runToggleTilt(now, isNarrow);
          }
        }

        if (sel !== prevSelected) {
          prevSelected = sel;
          if (sel) {
            const spec = BUILDING_LAYOUT.find((b) => b.id === sel);
            if (spec) {
              if (mcWorld) {
                const bx = buildingGroups[spec.id].position.x;
                const bz = buildingGroups[spec.id].position.z;
                const mf = mcFocusMap[spec.id];
                tmpFocusTarget.set(
                  bx + mf.targetOffset[0],
                  mf.targetOffset[1],
                  bz + mf.targetOffset[2]
                );
                tmpFocusCam.set(
                  bx + mf.camOffset[0],
                  mf.camOffset[1],
                  bz + mf.camOffset[2]
                );
                startCameraFlight(tmpFocusCam, tmpFocusTarget, 0.85, sel, now, true);
              } else {
                tmpFocusTarget.set(
                  spec.pos[0],
                  spec.pos[1] + spec.focusTargetY,
                  spec.pos[2]
                );
                tmpFocusCam.set(
                  spec.pos[0] + spec.focusOffset[0],
                  spec.pos[1] + spec.focusOffset[1],
                  spec.pos[2] + spec.focusOffset[2]
                );
                startCameraFlight(tmpFocusCam, tmpFocusTarget, 0.85, sel, now, true);
              }
            }
          } else {
            const ov = getOverviewFrame(width, height, isMinecraft);
            controls.maxDistance = Math.max(isMinecraft ? 140 : 85, ov.dist * 1.45);
            startCameraFlight(ov.pos, OVERVIEW_TARGET, 0.68, null, now, true);
          }
        }

        // Smooth keyboard pan (WASD / Arrows) & orbit (Q / E) on desktop
        if (pressedKeys.size > 0 && !overlayOpen) {
          const panDist = Math.max(6, camera.position.distanceTo(controls.target) * 0.52) * dt;
          camera.getWorldDirection(tmpForward);
          tmpForward.y = 0;
          if (tmpForward.lengthSq() > 1e-5) {
            tmpForward.normalize();
            tmpRight.crossVectors(tmpForward, upAxis).normalize();
            let moveF = 0;
            let moveR = 0;
            if (pressedKeys.has('w') || pressedKeys.has('arrowup')) moveF += 1;
            if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) moveF -= 1;
            if (pressedKeys.has('d') || pressedKeys.has('arrowright')) moveR += 1;
            if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) moveR -= 1;
            if (moveF !== 0 || moveR !== 0) {
              const len = Math.hypot(moveF, moveR);
              const dx = (tmpForward.x * (moveF / len) + tmpRight.x * (moveR / len)) * panDist;
              const dz = (tmpForward.z * (moveF / len) + tmpRight.z * (moveR / len)) * panDist;
              controls.target.x += dx;
              controls.target.z += dz;
              camera.position.x += dx;
              camera.position.z += dz;
            }
          }
          let orbitDir = 0;
          if (pressedKeys.has('q')) orbitDir -= 1;
          if (pressedKeys.has('e')) orbitDir += 1;
          if (orbitDir !== 0) {
            tmpOffset.copy(camera.position).sub(controls.target);
            tmpSpherical.setFromVector3(tmpOffset);
            tmpSpherical.theta += orbitDir * dt * 1.35;
            tmpOffset.setFromSpherical(tmpSpherical);
            camera.position.copy(controls.target).add(tmpOffset);
          }
        }

        // Smooth eased curved drone-arc flight to the front of the selected building (wall-clock synced)
        if (animatingCamera) {
          if (reducedMotion) {
            camera.position.copy(desiredCamPos);
            controls.target.copy(desiredTarget);
            animatingCamera = false;
            if (flightTargetBuilding) {
              const arrived = flightTargetBuilding;
              flightTargetBuilding = null;
              onArrivedRef.current?.(arrived);
            }
          } else {
            const rawT = Math.min(1, Math.max(0, (now - flightStartNow) / flightDurationMs));
            // Smooth cubic ease-in-out
            const eased = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
            camera.position.lerpVectors(flightStartPos, desiredCamPos, eased);
            if (flightArcLift > 0) {
              camera.position.y += Math.sin(Math.PI * eased) * flightArcLift;
            }
            controls.target.lerpVectors(flightStartTarget, desiredTarget, eased);
            if (rawT >= 1) {
              camera.position.copy(desiredCamPos);
              controls.target.copy(desiredTarget);
              animatingCamera = false;
              if (flightTargetBuilding) {
                const arrived = flightTargetBuilding;
                flightTargetBuilding = null;
                onArrivedRef.current?.(arrived);
              }
            }
          }
        }
      }

      // Desktop Drawer Optical Framing Offset (keeps focused building dead-center in left visible canvas!)
      const activeDrawerW = sel && !isNarrow ? Math.max(0, drawerWidthRef.current) : 0;
      const targetDrawerOffset = activeDrawerW * 0.5;
      const offsetAlpha = reducedMotion ? 1 : 1 - Math.exp(-7.5 * dt);
      const nextDrawerOffset = currentDrawerOffset + (targetDrawerOffset - currentDrawerOffset) * offsetAlpha;
      if (Math.abs(nextDrawerOffset - currentDrawerOffset) > 0.25 || (targetDrawerOffset === 0 && currentDrawerOffset > 0)) {
        currentDrawerOffset = nextDrawerOffset;
        if (currentDrawerOffset > 0.5) {
          camera.setViewOffset(width, height, currentDrawerOffset, 0, width, height);
        } else {
          currentDrawerOffset = 0;
          camera.clearViewOffset();
        }
      }

      // ---- Smooth 4-Mood Atmosphere & Procedural Environment / Minecraft World Update ----
      if (atmosphere) {
        atmosphere.update(dt, elapsed, targetMood, reducedMotion);
        if (bloomPass) {
          bloomPass.strength = atmosphere.current.bloomStrength;
          bloomPass.threshold = atmosphere.current.bloomThreshold;
        }
      } else if (bloomPass) {
        bloomPass.strength = targetMood === 'night' ? 0.32 : targetMood === 'dusk' || targetMood === 'dawn' ? 0.26 : 0.2;
        bloomPass.threshold = 0.88;
      }
      if (environment && atmosphere) {
        environment.update(elapsed, atmosphere.current, reducedMotion);
      }
      if (citadelPhoenix) {
        citadelPhoenix.update(elapsed, dt, reducedMotion);
      }
      const liveCityVitality = cityVitalityRef.current;
      if (mcWorld) {
        const mcMode: 'day' | 'dusk' | 'night' = targetMood === 'dawn' ? 'dusk' : targetMood;
        mcWorld.update(
          elapsed,
          dt,
          mcMode,
          camera.position,
          controls.target,
          reducedMotion,
          liveCityVitality.phoenixPower
        );
      }

      // ---- Gentle Erbil Live Weather Overcast Tint (auto mode only; never breaks Day/Dusk/Night overrides) ----
      const targetWeatherTint =
        weatherCondition === 'storm'
          ? 0.56
          : weatherCondition === 'rain'
            ? 0.4
            : weatherCondition === 'cloudy'
              ? 0.24
              : 0;
      const weatherAlpha = reducedMotion ? 1 : 1 - Math.exp(-2.8 * dt);
      weatherTintCurrent += (targetWeatherTint - weatherTintCurrent) * weatherAlpha;
      if (targetWeatherTint === 0 && weatherTintCurrent < 0.002) {
        weatherTintCurrent = 0;
      }
      if (weatherTintCurrent > 0.002) {
        const overcastRef = targetMood === 'night' ? overcastNightColor : overcastDayColor;
        if (atmosphere) {
          if (scene.fog instanceof THREE.FogExp2) {
            scene.fog.color.lerp(overcastRef, weatherTintCurrent * 0.62);
            scene.fog.density = atmosphere.current.fogDensity * (1 + weatherTintCurrent * 0.52);
          }
          if (atmosphere.skyDome.material instanceof THREE.ShaderMaterial) {
            const u = atmosphere.skyDome.material.uniforms;
            if (u.uCloudOpacity) {
              u.uCloudOpacity.value = Math.min(0.92, atmosphere.current.cloudOpacity + weatherTintCurrent * 0.45);
            }
            if (u.uSunDiscStrength) {
              u.uSunDiscStrength.value = atmosphere.current.sunDiscStrength * (1 - weatherTintCurrent * 0.65);
            }
          }
          atmosphere.sunLight.intensity = atmosphere.current.sunIntensity * (1 - weatherTintCurrent * 0.3);
          atmosphere.hemiLight.color.lerp(overcastRef, weatherTintCurrent * 0.32);
        } else if (mcWorld) {
          if (scene.fog instanceof THREE.FogExp2) {
            scene.fog.color.lerp(overcastRef, weatherTintCurrent * 0.52);
            scene.fog.density *= 1 + weatherTintCurrent * 0.38;
          } else if (scene.fog instanceof THREE.Fog) {
            scene.fog.color.lerp(overcastRef, weatherTintCurrent * 0.52);
          }
          if (scene.background instanceof THREE.Color) {
            scene.background.lerp(overcastRef, weatherTintCurrent * 0.42);
          }
        }
      }

      // ---- Living Sky, Hijri Moon, Twinkling Stars, Clouds, Birds, Fireflies, Vitality Halos & Doorway Beacon ----
      livingUpdateParams.elapsed = elapsed;
      livingUpdateParams.dt = dt;
      livingUpdateParams.mood = targetMood;
      livingUpdateParams.camPos = camera.position;
      livingUpdateParams.vitality = liveCityVitality;
      livingUpdateParams.weatherTint = weatherTintCurrent;
      livingUpdateParams.nearbyBuilding = isFps ? (lastReportedNearbyBuilding ?? null) : null;
      livingUpdateParams.isFps = isFps;
      livingUpdateParams.reducedMotion = reducedMotion;
      livingAtmosphere.update(livingUpdateParams);

      if (landmarks && atmosphere && phoenixLight && masjidUplight && bbqGlow && emberGeo && emberMat) {
        // Local architectural accent lights scale subtly with night/dusk ambiance & live habit vitality
        const nightBias = 0.55 + atmosphere.current.lampStrength * 0.45;
        masjidUplight.intensity = (0.95 + liveCityVitality.masjidGlow * 1.45) * nightBias;
        bbqGlow.intensity = 1.45 * nightBias;

        // ---- Phoenix Spire Flame, Wings & Astrolabe ----
        const scoreNorm = Math.max(0.2, Math.max(scoreRef.current / 100, liveCityVitality.phoenixPower));
        const anim = landmarks.animated;
        const t = reducedMotion ? 0 : elapsed;

        anim.phoenixCrystal.rotation.y = t * 1.02;
        anim.phoenixCrystal.position.y = 5.66 + Math.sin(t * 2.1) * 0.12;
        anim.phoenixCrystal.scale.setScalar(0.82 + scoreNorm * 0.5);
        anim.phoenixWings.position.y = 5.48 + Math.sin(t * 1.45) * 0.05;
        anim.astrolabe1.rotation.x = t * 0.52;
        anim.astrolabe1.rotation.y = t * 0.34;
        anim.astrolabe2.rotation.y = -t * 0.68;
        anim.astrolabe2.rotation.z = t * 0.4;
        phoenixLight.intensity = 2.2 + scoreNorm * 3.8 + Math.sin(t * 3.0) * 0.25;

        // Rising Soft-Glow Phoenix Embers
        const posAttr = emberGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < emberCount; i++) {
          const s = emberSeeds[i];
          const cycle = ((t * s.speed + s.offset) % 5.5) / 5.5;
          const a = s.angle + t * 0.24;
          const r = s.radius * (1 - cycle * 0.4);
          posAttr.setXYZ(i, Math.cos(a) * r, 1.4 + cycle * (5.2 + scoreNorm * 3.2), Math.sin(a) * r);
        }
        posAttr.needsUpdate = true;
        emberMat.opacity = (0.36 + scoreNorm * 0.52) * (targetMood === 'day' ? 0.6 : 1);

        // Soft Circular Drifting Sakura Petals beside Dojo
        const sakAttr = anim.sakuraPetals.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < anim.sakuraSeeds.length; i++) {
          const s = anim.sakuraSeeds[i];
          const cyc = ((t * s.speed + s.phase) % 2.4) / 2.4;
          sakAttr.setXYZ(
            i,
            s.x + Math.sin(t * 1.25 + s.phase) * 0.32,
            2.05 - cyc * 1.65,
            s.z + Math.cos(t * 1.05 + s.phase) * 0.28
          );
        }
        sakAttr.needsUpdate = true;

        // Soft Wispy Translucent Sprite Smoke Plumes (ESF BBQ woodsmoke)
        for (const sp of anim.smokeSprites) {
          const cycle = ((t * sp.speed + sp.phase) % 2.8) / 2.8;
          sp.sprite.position.set(
            sp.origin.x + Math.sin(t * 1.15 + sp.phase) * sp.drift * cycle,
            sp.origin.y + cycle * 2.15,
            sp.origin.z + Math.cos(t * 0.95 + sp.phase) * sp.drift * 0.72 * cycle
          );
          sp.sprite.scale.setScalar(sp.baseScale * (0.72 + cycle * 1.65));
          const fadeIn = Math.min(1, cycle * 4.5);
          const fadeOut = 1 - cycle;
          (sp.sprite.material as THREE.SpriteMaterial).opacity = fadeIn * fadeOut * sp.maxOpacity;
        }
      }

      // Grounded Architectural Selection Rings & Subtle Window Glow (ZERO building levitation!)
      const uiAlpha = reducedMotion ? 1 : 1 - Math.exp(-8.5 * dt);
      for (const spec of BUILDING_LAYOUT) {
        const isSel = sel === spec.id;
        const isHov = hoveredBuilding === spec.id;
        const targetRingOp = isSel ? 0.94 : isHov ? 0.52 : 0.0;
        ringOpacities[spec.id] += (targetRingOp - ringOpacities[spec.id]) * uiAlpha;
        setSelectionRingOpacity(spec.id, ringOpacities[spec.id]);

        if (landmarks && atmosphere) {
          const vit = vitalityRef.current[spec.id] ?? 0.25;
          const focusBoost = isSel ? 0.36 : isHov ? 0.2 : 0;
          const winGlow = atmosphere.current.windowBase + vit * 0.85 + focusBoost;
          for (const wMat of landmarks.windowMats[spec.id]) {
            wMat.emissiveIntensity = winGlow;
          }
        }
      }

      if (!isFps) {
        controls.enableDamping = !animatingCamera;
        controls.update();

        // Softly keep camera target grounded over the Erbil Citadel island (never lost in empty sea/sky)
        const prevTx = controls.target.x;
        const prevTy = controls.target.y;
        const prevTz = controls.target.z;
        const targetRad = Math.hypot(prevTx, prevTz);
        const maxPanRadius = isMinecraft ? 32.0 : MAX_PAN_RADIUS;
        if (targetRad > maxPanRadius) {
          const s = maxPanRadius / targetRad;
          controls.target.x = prevTx * s;
          controls.target.z = prevTz * s;
        }
        controls.target.y = Math.max(MIN_TARGET_Y, Math.min(MAX_TARGET_Y, prevTy));
        const dTx = controls.target.x - prevTx;
        const dTy = controls.target.y - prevTy;
        const dTz = controls.target.z - prevTz;
        if (dTx !== 0 || dTy !== 0 || dTz !== 0) {
          camera.position.x += dTx;
          camera.position.y += dTy;
          camera.position.z += dTz;
        }
        if (camera.position.y < MIN_CAM_Y) {
          camera.position.y = MIN_CAM_Y;
        }

        // Live 60fps HUD Compass needle rotation (zero React re-renders!)
        const compassEl = compassRefRef.current?.current;
        if (compassEl) {
          const deg = ((controls.getAzimuthalAngle() - OVERVIEW_AZIMUTH) * 180) / Math.PI;
          if (Number.isNaN(lastCompassDeg) || Math.abs(deg - lastCompassDeg) > 0.35) {
            lastCompassDeg = deg;
            compassEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;
          }
        }

        const isTopDownNow = controls.getPolarAngle() < 0.72;
        if (isTopDownNow !== prevIsTopDown) {
          prevIsTopDown = isTopDownNow;
          onTopDownRef.current?.(isTopDownNow);
        }
      }

      // ---- Lightweight Erbil Live Weather Rain Streaks (around camera in Orbit & Walking modes) ----
      const isRaining = weatherCondition === 'rain' || weatherCondition === 'storm';
      rainPoints.visible = isRaining;
      if (isRaining) {
        const isStorm = weatherCondition === 'storm';
        rainMat.opacity = isStorm ? 0.72 : 0.54;
        const fallDt = reducedMotion ? 0 : dt;
        const speedMult = isStorm ? 1.35 : 1.0;
        const windDx = (isStorm ? 2.4 : 0.65) * fallDt;
        const camX = camera.position.x;
        const camY = camera.position.y + 2.0;
        const camZ = camera.position.z;
        for (let i = 0; i < RAIN_COUNT; i++) {
          const i3 = i * 3;
          let rx = rainPositions[i3] + windDx - camX;
          let ry = rainPositions[i3 + 1] - rainSpeeds[i] * speedMult * fallDt - camY;
          let rz = rainPositions[i3 + 2] - camZ;

          rx = ((((rx + RAIN_HALF_XZ) % RAIN_SPAN_XZ) + RAIN_SPAN_XZ) % RAIN_SPAN_XZ) - RAIN_HALF_XZ;
          ry = ((((ry + RAIN_HALF_Y) % RAIN_SPAN_Y) + RAIN_SPAN_Y) % RAIN_SPAN_Y) - RAIN_HALF_Y;
          rz = ((((rz + RAIN_HALF_XZ) % RAIN_SPAN_XZ) + RAIN_SPAN_XZ) % RAIN_SPAN_XZ) - RAIN_HALF_XZ;

          rainPositions[i3] = camX + rx;
          rainPositions[i3 + 1] = camY + ry;
          rainPositions[i3 + 2] = camZ + rz;
        }
        rainPosAttr.needsUpdate = true;
      }

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // ---- Clamped, Collision-Free GPU translate3d 2D Markers (zero per-frame allocations) ----
      const hideMarkers = overlayOpen || isFps || !showLabelsRef.current;
      let projectedCount = 0;

      const visibleRight = isNarrow ? width : Math.max(320, width - activeDrawerW);
      const topSafe = isNarrow ? 74 : 80;
      const bottomSafe = isNarrow ? 94 : 92;

      for (let i = 0; i < BUILDING_LAYOUT.length; i++) {
        const spec = BUILDING_LAYOUT[i];
        const el = markerElsRef.current[spec.id];
        if (!el) continue;

        if (hideMarkers) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const bx = mcWorld ? buildingGroups[spec.id].position.x : spec.pos[0];
        const bz = mcWorld ? buildingGroups[spec.id].position.z : spec.pos[2];
        tempVec.set(bx, spec.pos[1] + spec.labelHeight + (mcWorld ? 1.4 : 0), bz);
        const camDist = camera.position.distanceTo(tempVec);
        tempVec.project(camera);

        if (tempVec.z > 1 || tempVec.z < -1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const sz = markerSizesRef.current[spec.id];
        const mw = sz ? sz.w : isNarrow ? 74 : 122;
        const mh = sz ? sz.h : 28;
        const halfW = mw * 0.5;
        const rawX = (tempVec.x * 0.5 + 0.5) * width;
        const rawY = (-tempVec.y * 0.5 + 0.5) * height;

        const clampedX = Math.max(halfW + 10, Math.min(visibleRight - halfW - 10, rawX));
        const clampedY = Math.max(topSafe + mh, Math.min(height - bottomSafe, rawY));

        const slot = projectedMarkers[projectedCount++];
        slot.id = spec.id;
        slot.el = el;
        slot.x = clampedX;
        slot.y = clampedY;
        slot.w = mw;
        slot.h = mh;
        slot.depth = tempVec.z;
        slot.camDist = camDist;
      }

      // Lightweight 3-pass screen-space overlap separation so NO two labels ever collide!
      if (projectedCount > 1) {
        const padX = 8;
        const padY = 6;
        for (let pass = 0; pass < 3; pass++) {
          for (let i = 0; i < projectedCount; i++) {
            const a = projectedMarkers[i];
            for (let j = i + 1; j < projectedCount; j++) {
              const b = projectedMarkers[j];
              const minDx = (a.w + b.w) * 0.5 + padX;
              const minDy = (a.h + b.h) * 0.5 + padY;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
                const overlapY = minDy - Math.abs(dy);
                const pushY = overlapY * 0.52;
                if (dy >= 0) {
                  a.y -= pushY;
                  b.y += pushY;
                } else {
                  a.y += pushY;
                  b.y -= pushY;
                }
                // Re-clamp safely within viewport
                a.y = Math.max(topSafe + a.h, Math.min(height - bottomSafe, a.y));
                b.y = Math.max(topSafe + b.h, Math.min(height - bottomSafe, b.y));
              }
            }
          }
        }
      }

      for (let i = 0; i < projectedCount; i++) {
        const pm = projectedMarkers[i];
        const el = pm.el;
        if (!el) continue;
        const dimmed = sel !== null && sel !== pm.id;
        let op = dimmed ? 0.38 : 1;
        if (pm.camDist < 4.0) {
          const t = Math.max(0, Math.min(1, (pm.camDist - 1.35) / (4.0 - 1.35)));
          const smoothT = t * t * (3 - 2 * t);
          op *= 0.15 + smoothT * 0.85;
        }
        el.style.opacity = op === 1 ? '1' : op.toFixed(2);
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${Math.round(pm.x)}px, ${Math.round(pm.y)}px, 0) translate(-50%, -100%)`;
      }
    };

    const startLoop = () => {
      if (isRunning) return;
      isRunning = true;
      lastNow = performance.now();
      rafId = requestAnimationFrame(tick);
    };
    const stopLoop = () => {
      isRunning = false;
      cancelAnimationFrame(rafId);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!document.hidden) {
      startLoop();
    }

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      motionQuery.removeEventListener('change', onMotionChange);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('lostpointercapture', onLostPointerCapture);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      if (actionTarget) {
        actionTarget.current = null;
      }

      // Complete recursive GPU memory disposal (ZERO leaks on unmount / StrictMode!)
      if (audioCtx) {
        try {
          void audioCtx.close();
        } catch {
          // Ignore close errors
        }
        audioCtx = null;
      }
      if (heldBlockMesh) {
        camera.remove(heldBlockMesh);
      }
      heldBlockGeo?.dispose();
      livingAtmosphere.dispose();
      citadelPhoenix?.dispose();
      mcWorld?.dispose();
      disposeSceneResources(scene);
      atmosphere?.dispose();
      bloomPass?.dispose();
      composer?.dispose();
      controls.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [visualMode, mcRebuildKey]);

  const hideLayer = true;

  return (
    <div className="city-canvas-host" ref={hostRef} aria-label="Interactive 3D Project Phoenix City">
      {webglError && (
        <div
          role="status"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            background: 'radial-gradient(circle at 50% 40%, #1d212b 0%, #0c0d10 100%)',
            color: '#efeae2',
            textAlign: 'center',
            zIndex: 3,
          }}
        >
          <div style={{ maxWidth: 360 }}>
            <strong style={{ display: 'block', marginBottom: 8 }}>
              {visualMode === 'minecraft' ? 'Minecraft Voxel View Paused' : 'Erbil Citadel View Paused'}
            </strong>
            <p style={{ opacity: 0.78, fontSize: 14, margin: 0 }}>{webglError}</p>
          </div>
        </div>
      )}

      {showLabels && (
        <div
          className="city-labels-layer"
          aria-hidden={hideLayer}
          inert={hideLayer || undefined}
          style={{ display: 'none', pointerEvents: 'none' }}
        >
          {markers.map((m) => (
            <button
              key={m.id}
              id={`marker-${m.id}`}
              ref={(el) => {
                markerElsRef.current[m.id] = el;
              }}
              type="button"
              className={`building-marker ${selectedBuilding === m.id ? 'active' : ''}`}
              style={{
                top: 0,
                left: 0,
                opacity: 0,
              }}
              onClick={() => onSelectBuilding(m.id)}
            >
              <span className="marker-dot" style={{ backgroundColor: m.color }} aria-hidden="true" />
              <span>{m.name}</span>
              {m.meta && <span className="marker-meta">{m.meta}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
