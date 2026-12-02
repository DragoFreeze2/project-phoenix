import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createAtmosphereSystem, type AtmosphereMood } from '../city/atmosphere';
import { buildAllCityLandmarks } from '../city/buildings';
import { BUILDING_LAYOUT, createCitadelEnvironment } from '../city/environment';
import { createMinecraftWorld, type MinecraftWorldHandle } from '../city/minecraftWorld';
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

export interface CityCanvasProps {
  selectedBuilding: BuildingId | null;
  onSelectBuilding: (id: BuildingId) => void;
  /** Fired the moment the 3D camera finishes flying to the front of a building */
  onCameraArrived?: (id: BuildingId) => void;
  phoenixScore: number;
  buildingVitality: Record<BuildingId, number>;
  timeOfDay: TimeOfDayMode;
  solarPhase: 'night' | 'dawn' | 'day' | 'dusk';
  visualMode?: VisualMode;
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

function getOverviewFrame(width: number, height: number): { pos: THREE.Vector3; dist: number; fov: number } {
  const aspect = width / Math.max(1, height);
  const isPortrait = aspect < 0.85;
  const fov = getCameraFov(width, height);
  const vFovRad = (fov * Math.PI) / 180;
  const tanHalfV = Math.tan(vFovRad * 0.5);
  const tanHalfH = tanHalfV * aspect;

  const horizHalf = isPortrait ? 12.1 : 13.8;
  const vertHalf = isPortrait ? 9.4 : 8.4;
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

/**
 * Attaches a 4x4 Bayer screen-door dither fade to opaque building materials without
 * mutating `transparent` or `depthWrite` (eliminates multi-mesh / InstancedMesh x-ray flicker).
 * Returns false for additive/particle materials so they can continue using simple opacity fade.
 */
function attachDitherFade(mat: THREE.Material, uFade: { value: number }): boolean {
  if (
    mat.blending === THREE.AdditiveBlending ||
    mat instanceof THREE.PointsMaterial ||
    mat instanceof THREE.SpriteMaterial
  ) {
    return false;
  }
  if (
    !(
      mat instanceof THREE.MeshStandardMaterial ||
      mat instanceof THREE.MeshLambertMaterial ||
      mat instanceof THREE.MeshPhongMaterial ||
      mat instanceof THREE.MeshBasicMaterial
    )
  ) {
    return false;
  }

  const prevCacheKey =
    mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey
      ? mat.customProgramCacheKey.bind(mat)
      : null;
  mat.customProgramCacheKey = () => {
    const base = prevCacheKey ? prevCacheKey() : '';
    return base ? `${base}|phoenix-dither-fade-v1` : 'phoenix-dither-fade-v1';
  };

  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) {
      prevOnBeforeCompile.call(mat, shader, renderer);
    }
    shader.uniforms.uPhoenixFade = uFade;
    shader.fragmentShader = shader.fragmentShader.replace(
      /void\s+main\s*\(\s*\)\s*\{/,
      `uniform float uPhoenixFade;
void main() {
  if (uPhoenixFade < 0.995) {
    vec2 p = mod(floor(gl_FragCoord.xy), 4.0);
    int idx = int(p.x) + int(p.y) * 4;
    float thresh = 0.0;
    if (idx == 0) thresh = 0.0625; else if (idx == 1) thresh = 0.5625; else if (idx == 2) thresh = 0.1875; else if (idx == 3) thresh = 0.6875;
    else if (idx == 4) thresh = 0.8125; else if (idx == 5) thresh = 0.3125; else if (idx == 6) thresh = 0.9375; else if (idx == 7) thresh = 0.4375;
    else if (idx == 8) thresh = 0.25; else if (idx == 9) thresh = 0.75; else if (idx == 10) thresh = 0.125; else if (idx == 11) thresh = 0.625;
    else if (idx == 12) thresh = 1.0; else if (idx == 13) thresh = 0.5; else if (idx == 14) thresh = 0.875; else thresh = 0.375;
    if (uPhoenixFade < thresh) discard;
  }`
    );
  };

  return true;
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

export const CityCanvas: React.FC<CityCanvasProps> = ({
  selectedBuilding,
  onSelectBuilding,
  onCameraArrived,
  phoenixScore,
  buildingVitality,
  timeOfDay,
  solarPhase,
  visualMode = 'citadel',
  showLabels,
  autoOrbit,
  resetSignal,
  cameraCommand = null,
  compassNeedleRef,
  onTopDownChange,
  markers,
  isOverlayOpen = false,
  desktopDrawerWidth = 0,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const markerElsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const markerSizesRef = useRef<Record<string, { w: number; h: number }>>({});
  const [webglError, setWebglError] = useState<string | null>(null);

  const selectedRef = useRef<BuildingId | null>(selectedBuilding);
  const scoreRef = useRef<number>(phoenixScore);
  const vitalityRef = useRef<Record<BuildingId, number>>(buildingVitality);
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
    const dprCap = (narrow: boolean) => Math.min(window.devicePixelRatio || 1, narrow ? 1.5 : 2);
    renderer.setPixelRatio(dprCap(isNarrow0));
    renderer.setSize(width0, height0);
    renderer.shadowMap.enabled = true;
    // Use THREE.PCFShadowMap (THREE.PCFSoftShadowMap is removed in Three r187+)
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = isMinecraft ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isMinecraft ? 1.0 : 1.02;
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

    const frame0 = getOverviewFrame(width0, height0);
    const camera = new THREE.PerspectiveCamera(frame0.fov, width0 / height0, 0.5, 280);
    camera.position.copy(frame0.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.screenSpacePanning = false; // Pan smoothly along the horizontal island plane (never into the sky/underground)
    controls.zoomToCursor = true;
    controls.target.copy(OVERVIEW_TARGET);
    controls.minDistance = 5.4;
    controls.maxDistance = Math.max(85, frame0.dist * 1.45);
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
    const landmarks = isMinecraft ? null : buildAllCityLandmarks(scene);
    const mcWorld: MinecraftWorldHandle | null = isMinecraft ? createMinecraftWorld(scene) : null;
    const buildingGroups: Record<BuildingId, THREE.Group> = mcWorld
      ? mcWorld.buildingGroups
      : landmarks!.groups;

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

    // ---- Per-Building Occlusion & Proximity Fade Metadata (built ONCE at init) ----
    interface BuildingFadeMaterial {
      mat: THREE.Material;
      origOpacity: number;
      usesDither: boolean;
    }

    interface BuildingFadeEntry {
      id: BuildingId;
      localBox: THREE.Box3;
      outerLocalBox: THREE.Box3;
      invMatrixWorld: THREE.Matrix4;
      worldCenter: THREE.Vector3;
      worldRadius: number;
      uFade: { value: number };
      materials: BuildingFadeMaterial[];
      currentFade: number;
      appliedFade: number;
      isFaded: boolean;
    }

    const buildingFadeEntries: BuildingFadeEntry[] = [];
    const buildingFadeMap: Record<BuildingId, number> = {
      townhall: 1,
      masjid: 1,
      gym: 1,
      restaurant: 1,
      dojo: 1,
    };

    {
      const claimedByOtherBuilding = new Set<THREE.Material>();
      const buildingGroupSet = new Set<THREE.Object3D>(Object.values(buildingGroups));
      const isInsideAnyBuilding = (obj: THREE.Object3D): boolean => {
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (buildingGroupSet.has(cur)) return true;
          cur = cur.parent;
        }
        return false;
      };
      // Protect shared terrain/island/prop materials from being mutated by any building's fade shader
      scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || isInsideAnyBuilding(obj)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m) claimedByOtherBuilding.add(m);
        }
      });

      const tmpWorldBox = new THREE.Box3();
      const tmpSphere = new THREE.Sphere();

      for (const spec of BUILDING_LAYOUT) {
        const id = spec.id;
        const group = buildingGroups[id];
        const ringMesh = mcWorld ? mcWorld.selectionRings[id] : null;
        const ringMat = landmarks ? landmarks.selectionRings[id] : null;
        const clonedForThisBuilding = new Map<THREE.Material, THREE.Material>();
        const seenInThisBuilding = new Set<THREE.Material>();
        const uFade = { value: 1.0 };
        const materials: BuildingFadeMaterial[] = [];

        const savedPosX = group.position.x;
        const savedPosY = group.position.y;
        const savedPosZ = group.position.z;
        const savedRotY = group.rotation.y;
        group.position.set(0, 0, 0);
        group.rotation.y = 0;
        group.updateMatrixWorld(true);

        const localBox = new THREE.Box3();
        group.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          if (ringMesh && obj === ringMesh) return;
          if (Array.isArray(obj.material)) {
            if (ringMat && obj.material.includes(ringMat)) return;
            for (let i = 0; i < obj.material.length; i++) {
              const m = obj.material[i];
              let targetMat = m;
              if (claimedByOtherBuilding.has(m)) {
                const cloned = clonedForThisBuilding.get(m) ?? m.clone();
                clonedForThisBuilding.set(m, cloned);
                obj.material[i] = cloned;
                targetMat = cloned;
              }
              if (!seenInThisBuilding.has(targetMat)) {
                seenInThisBuilding.add(targetMat);
                materials.push({
                  mat: targetMat,
                  origOpacity: targetMat.opacity,
                  usesDither: attachDitherFade(targetMat, uFade),
                });
              }
            }
          } else if (obj.material && obj.material !== ringMat) {
            const m = obj.material;
            let targetMat = m;
            if (claimedByOtherBuilding.has(m)) {
              const cloned = clonedForThisBuilding.get(m) ?? m.clone();
              clonedForThisBuilding.set(m, cloned);
              obj.material = cloned;
              targetMat = cloned;
            }
            if (!seenInThisBuilding.has(targetMat)) {
              seenInThisBuilding.add(targetMat);
              materials.push({
                mat: targetMat,
                origOpacity: targetMat.opacity,
                usesDither: attachDitherFade(targetMat, uFade),
              });
            }
          } else {
            return;
          }
          localBox.expandByObject(obj);
        });

        if (landmarks) {
          for (let wi = 0; wi < landmarks.windowMats[id].length; wi++) {
            const wm = landmarks.windowMats[id][wi];
            const cloned = clonedForThisBuilding.get(wm);
            if (cloned instanceof THREE.MeshStandardMaterial) {
              landmarks.windowMats[id][wi] = cloned;
            }
          }
        }

        for (const m of seenInThisBuilding) {
          claimedByOtherBuilding.add(m);
        }

        group.position.set(savedPosX, savedPosY, savedPosZ);
        group.rotation.y = savedRotY;
        group.updateMatrixWorld(true);

        const invMatrixWorld = group.matrixWorld.clone().invert();
        tmpWorldBox.copy(localBox).applyMatrix4(group.matrixWorld);
        tmpWorldBox.getBoundingSphere(tmpSphere);

        buildingFadeEntries.push({
          id,
          localBox,
          outerLocalBox: localBox.clone().expandByScalar(0.85),
          invMatrixWorld,
          worldCenter: tmpSphere.center.clone(),
          worldRadius: tmpSphere.radius,
          uFade,
          materials,
          currentFade: 1,
          appliedFade: 1,
          isFaded: false,
        });
      }
    }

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
        const minTopDist = narrow ? 30 : 26;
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
      const ov = getOverviewFrame(w, h);
      controls.maxDistance = Math.max(85, ov.dist * 1.45);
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
      const hits = raycaster.intersectObjects(Object.values(buildingGroups), true);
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

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);

    // Desktop keyboard navigation (WASD / Arrows pan, Q/E orbit, +/- zoom, R reset, T tilt)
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
      pressedKeys.delete(e.key.toLowerCase());
    };

    const onWindowBlur = () => {
      pressedKeys.clear();
      activePointers.clear();
      wasMultiTouch = false;
      isPointerDragging = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    const handleResize = () => {
      if (!host) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      const narrow = w < 900;
      const nextFrame = getOverviewFrame(w, h);

      camera.fov = nextFrame.fov;
      camera.aspect = w / h;
      if (currentDrawerOffset > 0.5 && !narrow) {
        camera.setViewOffset(w, h, currentDrawerOffset, 0, w, h);
      } else {
        camera.clearViewOffset();
      }
      camera.updateProjectionMatrix();

      controls.rotateSpeed = narrow ? 0.65 : 0.78;
      controls.maxDistance = Math.max(85, nextFrame.dist * 1.45);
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

    // Reusable projected marker structs (zero per-frame GC allocations!)
    const projectedMarkers: Array<{
      id: BuildingId;
      el: HTMLButtonElement;
      x: number;
      y: number;
      w: number;
      h: number;
      visible: boolean;
      depth: number;
    }> = [];

    const ringOpacities: Record<BuildingId, number> = {
      townhall: 0,
      masjid: 0,
      gym: 0,
      restaurant: 0,
      dojo: 0,
    };

    // Pre-allocated scratch math objects for 60fps zero-GC occlusion & proximity checks
    const _occSeg = new THREE.Vector3();
    const _occToObj = new THREE.Vector3();
    const _occClosest = new THREE.Vector3();
    const _occLocalCam = new THREE.Vector3();
    const _occLocalStart = new THREE.Vector3();
    const _occLocalEnd = new THREE.Vector3();
    const _occHitIn = new THREE.Vector3();
    const _occHitOut = new THREE.Vector3();
    const _occMid = new THREE.Vector3();
    const _occRayFwd = new THREE.Ray();
    const _occRayBack = new THREE.Ray();
    let anyBuildingFading = false;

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

      // GPU Saver: throttle background 3D redraws while an overlay/drawer is open & camera is settled
      const stateChanged =
        animatingCamera ||
        sel !== prevSelected ||
        targetMood !== prevMood ||
        resetSigRef.current !== prevResetSig ||
        hasNewCmd ||
        pressedKeys.size > 0 ||
        anyBuildingFading;
      const throttleMs = isNarrow ? 280 : 65;
      if (overlayOpen && !stateChanged && now - lastRenderNow < throttleMs) {
        return;
      }
      lastRenderNow = now;
      prevMood = targetMood;

      if (!reducedMotion) {
        elapsed += dt;
      }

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
            const targetVec = new THREE.Vector3(spec.pos[0], spec.pos[1] + spec.focusTargetY, spec.pos[2]);
            const camVec = new THREE.Vector3(
              spec.pos[0] + spec.focusOffset[0],
              spec.pos[1] + spec.focusOffset[1],
              spec.pos[2] + spec.focusOffset[2]
            );
            startCameraFlight(camVec, targetVec, 0.85, sel, now, true);
          }
        } else {
          const ov = getOverviewFrame(width, height);
          controls.maxDistance = Math.max(85, ov.dist * 1.45);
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
      if (mcWorld) {
        const mcMode: 'day' | 'dusk' | 'night' = targetMood === 'dawn' ? 'dusk' : targetMood;
        mcWorld.update(elapsed, dt, mcMode, camera.position, controls.target, reducedMotion);
      }

      if (landmarks && atmosphere && phoenixLight && masjidUplight && bbqGlow && emberGeo && emberMat) {
        // Local architectural accent lights scale subtly with night/dusk ambiance
        const nightBias = 0.55 + atmosphere.current.lampStrength * 0.45;
        masjidUplight.intensity = 1.15 * nightBias;
        bbqGlow.intensity = 1.45 * nightBias;

        // ---- Phoenix Spire Flame, Wings & Astrolabe ----
        const scoreNorm = Math.max(0.2, scoreRef.current / 100);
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

      controls.enableDamping = !animatingCamera;
      controls.update();

      // Softly keep camera target grounded over the Erbil Citadel island (never lost in empty sea/sky)
      const prevTx = controls.target.x;
      const prevTy = controls.target.y;
      const prevTz = controls.target.z;
      const targetRad = Math.hypot(prevTx, prevTz);
      if (targetRad > MAX_PAN_RADIUS) {
        const s = MAX_PAN_RADIUS / targetRad;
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

      // ---- Camera-Occlusion & Close-Proximity Building + Foliage Fading (Zero-Allocation 60fps) ----
      _occSeg.copy(controls.target).sub(camera.position);
      const occSegLenSq = _occSeg.lengthSq();
      const occSegLen = occSegLenSq > 1e-6 ? Math.sqrt(occSegLenSq) : 0;
      const fadeLerp = reducedMotion ? 1 : Math.min(1, dt * 10);
      anyBuildingFading = false;

      for (let bi = 0; bi < buildingFadeEntries.length; bi++) {
        const b = buildingFadeEntries[bi];
        let targetFade = 1.0;

        // Condition A — Blocking line of sight only when zoomed in (camera.position -> controls.target)
        if (b.id !== sel && occSegLen > 0.85 && occSegLen < 17) {
          _occToObj.copy(b.worldCenter).sub(camera.position);
          const distCamToObj = _occToObj.length();
          const tProj = _occToObj.dot(_occSeg) / occSegLenSq;
          if (tProj > 0 && tProj < 0.88 && distCamToObj < occSegLen - 0.8) {
            _occClosest.copy(camera.position).addScaledVector(_occSeg, tProj);
            const perpDist = _occClosest.distanceTo(b.worldCenter);
            if (perpDist < b.worldRadius * 1.15 + 0.9) {
              _occLocalStart.copy(camera.position).applyMatrix4(b.invMatrixWorld);
              _occLocalEnd.copy(controls.target).applyMatrix4(b.invMatrixWorld);
              _occRayFwd.origin.copy(_occLocalStart);
              _occRayFwd.direction.copy(_occLocalEnd).sub(_occLocalStart).divideScalar(occSegLen);

              if (_occRayFwd.intersectBox(b.outerLocalBox, _occHitIn)) {
                const tIn = _occLocalStart.distanceTo(_occHitIn);
                if (tIn < occSegLen * 0.9) {
                  _occRayBack.origin.copy(_occLocalEnd);
                  _occRayBack.direction.copy(_occRayFwd.direction).negate();
                  const hasOut = _occRayBack.intersectBox(b.outerLocalBox, _occHitOut);
                  const tOutFromStart = hasOut
                    ? Math.max(tIn, occSegLen - _occLocalEnd.distanceTo(_occHitOut))
                    : occSegLen * 0.9;
                  const tMid = Math.min(occSegLen * 0.9, 0.5 * (tIn + Math.min(occSegLen, tOutFromStart)));
                  _occMid.copy(_occLocalStart).addScaledVector(_occRayFwd.direction, tMid);
                  const distSegToBox = b.localBox.distanceToPoint(_occMid);
                  if (distSegToBox < 0.85) {
                    const u = Math.max(0, Math.min(1, (distSegToBox - 0.25) / (0.85 - 0.25)));
                    const smoothU = u * u * (3 - 2 * u);
                    const fadeA = 0.22 + smoothU * (1.0 - 0.22);
                    if (fadeA < targetFade) targetFade = fadeA;
                  }
                }
              }
            }
          }
        }

        // Condition B — Camera too close / clipping into building bounding box
        _occLocalCam.copy(camera.position).applyMatrix4(b.invMatrixWorld);
        const distToBox = b.localBox.distanceToPoint(_occLocalCam);
        if (distToBox < 2.2) {
          let fadeB: number;
          if (distToBox < 0.25) {
            fadeB = 0.0;
          } else {
            const u = Math.max(0, Math.min(1, (distToBox - 0.25) / (2.2 - 0.25)));
            const smoothU = u * u * (3 - 2 * u);
            fadeB = 0.22 + smoothU * (1.0 - 0.22);
          }
          if (fadeB < targetFade) targetFade = fadeB;
        }

        let nextFade = b.currentFade + (targetFade - b.currentFade) * fadeLerp;
        if (Math.abs(targetFade - nextFade) < 0.002) nextFade = targetFade;
        if (Math.abs(nextFade - targetFade) > 0.002) {
          anyBuildingFading = true;
        }
        b.currentFade = nextFade;
        buildingFadeMap[b.id] = nextFade;

        if (nextFade < 0.995) {
          if (!b.isFaded || Math.abs(nextFade - b.appliedFade) > 0.001) {
            b.isFaded = true;
            b.appliedFade = nextFade;
            b.uFade.value = nextFade;
            for (let mi = 0; mi < b.materials.length; mi++) {
              const entry = b.materials[mi];
              if (!entry.usesDither) {
                entry.mat.opacity = entry.origOpacity * nextFade;
              }
            }
            if (b.id === 'dojo' && landmarks) {
              (landmarks.animated.sakuraPetals.material as THREE.PointsMaterial).opacity = 0.9 * nextFade;
            }
          }
        } else if (b.isFaded) {
          b.isFaded = false;
          b.appliedFade = 1.0;
          b.uFade.value = 1.0;
          for (let mi = 0; mi < b.materials.length; mi++) {
            const entry = b.materials[mi];
            if (!entry.usesDither) {
              entry.mat.opacity = entry.origOpacity;
            }
          }
          if (b.id === 'dojo' && landmarks) {
            (landmarks.animated.sakuraPetals.material as THREE.PointsMaterial).opacity = 0.9;
          }
        }
      }

      if (landmarks && buildingFadeMap.restaurant < 0.995) {
        for (let si = 0; si < landmarks.animated.smokeSprites.length; si++) {
          (landmarks.animated.smokeSprites[si].sprite.material as THREE.SpriteMaterial).opacity *=
            buildingFadeMap.restaurant;
        }
      }

      environment?.updateFoliageOcclusion(camera.position, controls.target, dt, reducedMotion);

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

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // ---- Clamped, Collision-Free GPU translate3d 2D Markers ----
      const hideMarkers = overlayOpen || !showLabelsRef.current;
      projectedMarkers.length = 0;

      const visibleRight = isNarrow ? width : Math.max(320, width - activeDrawerW);
      const topSafe = isNarrow ? 74 : 80;
      const bottomSafe = isNarrow ? 94 : 92;

      for (const spec of BUILDING_LAYOUT) {
        const el = markerElsRef.current[spec.id];
        if (!el) continue;

        if (hideMarkers) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        tempVec.set(spec.pos[0], spec.pos[1] + spec.labelHeight, spec.pos[2]);
        tempVec.project(camera);

        if (tempVec.z > 1 || tempVec.z < -1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }

        const sz = markerSizesRef.current[spec.id] ?? { w: isNarrow ? 74 : 122, h: 28 };
        const halfW = sz.w * 0.5;
        const rawX = (tempVec.x * 0.5 + 0.5) * width;
        const rawY = (-tempVec.y * 0.5 + 0.5) * height;

        const clampedX = Math.max(halfW + 10, Math.min(visibleRight - halfW - 10, rawX));
        const clampedY = Math.max(topSafe + sz.h, Math.min(height - bottomSafe, rawY));

        projectedMarkers.push({
          id: spec.id,
          el,
          x: clampedX,
          y: clampedY,
          w: sz.w,
          h: sz.h,
          visible: true,
          depth: tempVec.z,
        });
      }

      // Lightweight 3-pass screen-space overlap separation so NO two labels ever collide!
      if (projectedMarkers.length > 1) {
        const padX = 8;
        const padY = 6;
        for (let pass = 0; pass < 3; pass++) {
          for (let i = 0; i < projectedMarkers.length; i++) {
            const a = projectedMarkers[i];
            for (let j = i + 1; j < projectedMarkers.length; j++) {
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

      for (const pm of projectedMarkers) {
        const dimmed = sel !== null && sel !== pm.id;
        let op = dimmed ? 0.38 : 1;
        const bFade = buildingFadeMap[pm.id];
        if (bFade < 0.6) {
          op *= 0.25 + (bFade / 0.6) * 0.75;
        }
        pm.el.style.opacity = op === 1 ? '1' : op.toFixed(2);
        pm.el.style.pointerEvents = 'auto';
        pm.el.style.transform = `translate3d(${Math.round(pm.x)}px, ${Math.round(pm.y)}px, 0) translate(-50%, -100%)`;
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
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      // Complete recursive GPU memory disposal (ZERO leaks on unmount / StrictMode!)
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
  }, [visualMode]);

  const hideLayer = !showLabels || isOverlayOpen;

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
          style={hideLayer ? { opacity: 0, visibility: 'hidden', pointerEvents: 'none' } : undefined}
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
