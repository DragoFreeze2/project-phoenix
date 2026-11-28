import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildAllCityLandmarks } from '../city/buildings';
import { createPlazaTexture } from '../city/textures';
import type { BuildingId, TimeOfDayMode } from '../types/phoenix';

export interface BuildingMarkerInfo {
  id: BuildingId;
  name: string;
  meta: string;
  color: string;
}

interface CityCanvasProps {
  selectedBuilding: BuildingId | null;
  onSelectBuilding: (id: BuildingId) => void;
  phoenixScore: number;
  buildingVitality: Record<BuildingId, number>;
  timeOfDay: TimeOfDayMode;
  solarPhase: 'night' | 'dawn' | 'day' | 'dusk';
  showLabels: boolean;
  autoOrbit: boolean;
  resetSignal: number;
  markers: BuildingMarkerInfo[];
}

interface BuildingSpec {
  id: BuildingId;
  pos: [number, number, number];
  labelHeight: number;
  focusOffset: [number, number, number];
}

const BUILDING_SPECS: BuildingSpec[] = [
  { id: 'townhall', pos: [0, 0, 0], labelHeight: 7.45, focusOffset: [6.0, 6.2, 8.2] },
  { id: 'masjid', pos: [6.8, 0, -1.0], labelHeight: 5.5, focusOffset: [5.0, 5.2, 6.8] },
  { id: 'gym', pos: [-6.0, 0, -3.8], labelHeight: 3.85, focusOffset: [-4.8, 5.0, 6.8] },
  { id: 'kitchen', pos: [-5.2, 0, 4.6], labelHeight: 3.4, focusOffset: [-4.6, 4.8, 6.5] },
  { id: 'restaurant', pos: [5.2, 0, 4.8], labelHeight: 3.3, focusOffset: [4.8, 4.9, 6.8] },
  { id: 'datacenter', pos: [3.6, 0, -6.4], labelHeight: 4.8, focusOffset: [4.8, 5.1, 6.4] },
  { id: 'dojo', pos: [-7.0, 0, 0.8], labelHeight: 4.5, focusOffset: [-5.2, 5.0, 6.4] },
];

const OVERVIEW_TARGET = new THREE.Vector3(0, 0.9, 0.4);

function getOverviewPos(width: number, height: number): THREE.Vector3 {
  const aspect = width / Math.max(1, height);
  const portraitScale = aspect < 0.85 ? Math.min(2.18, 0.98 / Math.max(0.42, aspect)) : 1;
  return new THREE.Vector3(16.2 * portraitScale, 12.2 * portraitScale, 19.6 * portraitScale);
}

const SKY_VERTEX = `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT = `
  uniform vec3 uTopColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  varying vec3 vWorldPos;
  void main() {
    float h = normalize(vWorldPos).y;
    // Map downward camera view rays (-0.52 .. +0.28) across rich twilight/sky gradient
    float t1 = smoothstep(-0.56, -0.14, h);
    float t2 = smoothstep(-0.18, 0.24, h);
    vec3 col = mix(uTopColor, uHorizonColor, t1);
    col = mix(col, uMidColor, t2);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function createOrganicTree(x: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08 * scale, 0.15 * scale, 0.9 * scale, 7),
    new THREE.MeshStandardMaterial({ color: 0x563e2c, roughness: 0.9 })
  );
  trunk.position.y = 0.45 * scale;
  trunk.castShadow = true;
  g.add(trunk);

  const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x456647, roughness: 0.84 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x5d825a, roughness: 0.82 });

  const puffs: Array<[number, number, number, number, boolean]> = [
    [0, 1.25, 0, 0.56, false],
    [0.26, 1.08, 0.18, 0.4, true],
    [-0.24, 1.12, -0.16, 0.38, false],
    [0.05, 1.68, -0.05, 0.36, true],
  ];
  for (const [px, py, pz, r, alt] of puffs) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r * scale, 1), alt ? leafMat2 : leafMat1);
    m.position.set(px * scale, py * scale, pz * scale);
    m.castShadow = true;
    g.add(m);
  }
  g.position.set(x, 0, z);
  return g;
}

function createStreetLamp(x: number, z: number, bulbMats: THREE.MeshStandardMaterial[]): THREE.Group {
  const g = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x24201d, roughness: 0.45, metalness: 0.65 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.068, 1.55, 7), darkMetal);
  pole.position.y = 0.78;
  pole.castShadow = true;
  g.add(pole);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.14, 6), darkMetal);
  cap.position.y = 1.66;
  g.add(cap);

  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe4ad,
    emissive: 0xffa84c,
    emissiveIntensity: 1.9,
    roughness: 0.15,
  });
  bulbMats.push(bulbMat);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 10), bulbMat);
  bulb.position.y = 1.52;
  g.add(bulb);

  g.position.set(x, 0, z);
  return g;
}

/** Sculpted rocky floating cliff underside so the island looks handcrafted, not a plain cylinder. */
function createFloatingIslandBase(): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(12.0, 5.2, 3.6, 20, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 1.55) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const n = Math.sin(ang * 5.0 + y * 1.4) * 0.65 + Math.cos(ang * 9.0 - y) * 0.35;
      const radial = Math.hypot(x, z);
      if (radial > 0.2) {
        const scale = (radial + n) / radial;
        pos.setX(i, x * scale);
        pos.setZ(i, z * scale);
      }
      if (y < -1.5) {
        pos.setY(i, y - Math.abs(Math.sin(ang * 3.0)) * 1.1);
      }
    }
  }
  geo.computeVertexNormals();
  const rock = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: 0x26201b, roughness: 0.94, metalness: 0.04, flatShading: true })
  );
  rock.position.y = -2.05;
  rock.receiveShadow = true;
  return rock;
}

export const CityCanvas: React.FC<CityCanvasProps> = ({
  selectedBuilding,
  onSelectBuilding,
  phoenixScore,
  buildingVitality,
  timeOfDay,
  solarPhase,
  showLabels,
  autoOrbit,
  resetSignal,
  markers,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const markerElsRef = useRef<Record<string, HTMLButtonElement | null>>({});

  const selectedRef = useRef<BuildingId | null>(selectedBuilding);
  const scoreRef = useRef<number>(phoenixScore);
  const vitalityRef = useRef<Record<BuildingId, number>>(buildingVitality);
  const timeModeRef = useRef<TimeOfDayMode>(timeOfDay);
  const solarPhaseRef = useRef<'night' | 'dawn' | 'day' | 'dusk'>(solarPhase);
  const autoOrbitRef = useRef<boolean>(autoOrbit);
  const resetSigRef = useRef<number>(resetSignal);
  const onSelectRef = useRef(onSelectBuilding);

  useEffect(() => {
    selectedRef.current = selectedBuilding;
  }, [selectedBuilding]);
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
    autoOrbitRef.current = autoOrbit;
  }, [autoOrbit]);
  useEffect(() => {
    resetSigRef.current = resetSignal;
  }, [resetSignal]);
  useEffect(() => {
    onSelectRef.current = onSelectBuilding;
  }, [onSelectBuilding]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x1d1614, 0.0115);

    const width0 = Math.max(1, host.clientWidth);
    const height0 = Math.max(1, host.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, width0 / height0, 0.5, 220);
    camera.position.copy(getOverviewPos(width0, height0));

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width0, height0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    host.appendChild(renderer.domElement);

    // Real PBR Environment Map for reflections on Masjid gold dome, water moat, steel & glass
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.42;

    // Selective Bloom Post-Processing (only glowing windows, flame & Edison bulbs > 1.14 bloom)
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(width0, height0), 0.34, 0.55, 1.14);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.target.copy(OVERVIEW_TARGET);
    controls.minDistance = 9.2;
    controls.maxDistance = 54;
    controls.maxPolarAngle = Math.PI / 2.22;
    controls.minPolarAngle = 0.32;
    controls.panSpeed = 0.65;
    controls.autoRotateSpeed = 0.42;

    // ---- Custom GLSL Atmospheric Sky Dome ----
    const skyUniforms = {
      uTopColor: { value: new THREE.Color(0x141524) },
      uMidColor: { value: new THREE.Color(0x2b222c) },
      uHorizonColor: { value: new THREE.Color(0x5a3525) },
    };
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(120, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    scene.add(skyDome);

    // ---- Lighting ----
    const hemiLight = new THREE.HemisphereLight(0xffe7c7, 0x29201a, 0.72);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffc98c, 1.8);
    sunLight.position.set(17, 23, 12);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 70;
    const d = 17;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0004;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x7fa4d4, 0.52);
    rimLight.position.set(-16, 12, -16);
    scene.add(rimLight);

    const phoenixLight = new THREE.PointLight(0xf07838, 4.2, 20, 1.4);
    phoenixLight.position.set(0, 5.7, 0);
    scene.add(phoenixLight);

    // Warm local accent lights at Masjid & BBQ Smokehouse
    const masjidGlow = new THREE.PointLight(0xf0be60, 1.8, 10, 1.8);
    masjidGlow.position.set(6.8, 2.8, -0.2);
    scene.add(masjidGlow);

    const bbqGlow = new THREE.PointLight(0xff8c42, 2.0, 10, 1.8);
    bbqGlow.position.set(5.2, 2.2, 5.2);
    scene.add(bbqGlow);

    // ---- Starfield & Celestial Orb ----
    const starGeo = new THREE.BufferGeometry();
    const starCount = 280;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.46;
      const radius = 78 + Math.random() * 14;
      starPos[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = radius * Math.cos(phi) + 4;
      starPos[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xfff0d6, size: 0.42, transparent: true, opacity: 0.72 });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const celestialMat = new THREE.MeshBasicMaterial({ color: 0xffd292 });
    const celestialOrb = new THREE.Mesh(new THREE.SphereGeometry(2.1, 20, 20), celestialMat);
    celestialOrb.position.set(-28, 24, -34);
    scene.add(celestialOrb);

    // ---- Sculpted Floating Citadel Island ----
    const islandGroup = new THREE.Group();
    const plazaTex = createPlazaTexture();

    islandGroup.add(createFloatingIslandBase());

    const plateau = new THREE.Mesh(
      new THREE.CylinderGeometry(12.35, 11.9, 0.56, 48),
      new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.82, metalness: 0.06 })
    );
    plateau.position.y = -0.26;
    plateau.receiveShadow = true;
    islandGroup.add(plateau);

    // Stone Curb Rim with Brass Cap
    const curb = new THREE.Mesh(
      new THREE.TorusGeometry(12.15, 0.18, 10, 64),
      new THREE.MeshStandardMaterial({ color: 0x5c4f42, roughness: 0.75, metalness: 0.14 })
    );
    curb.rotation.x = Math.PI / 2;
    curb.position.y = 0.06;
    islandGroup.add(curb);

    // Reflective Central Water Moat around Phoenix Citadel
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x1a3d47,
      roughness: 0.26,
      metalness: 0.52,
      emissive: 0x163842,
      emissiveIntensity: 0.36,
    });
    const moat = new THREE.Mesh(new THREE.RingGeometry(2.45, 3.38, 48), waterMat);
    moat.rotation.x = -Math.PI / 2;
    moat.position.y = 0.05;
    islandGroup.add(moat);

    const moatRim = new THREE.Mesh(
      new THREE.TorusGeometry(3.42, 0.09, 8, 48),
      new THREE.MeshStandardMaterial({ color: 0x7a6a58, roughness: 0.72, metalness: 0.15 })
    );
    moatRim.rotation.x = Math.PI / 2;
    moatRim.position.y = 0.09;
    islandGroup.add(moatRim);

    // Radial Stone Avenues connecting Town Hall to all 6 outer districts
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x625447, roughness: 0.82 });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x867563, roughness: 0.75 });
    for (const spec of BUILDING_SPECS) {
      if (spec.id === 'townhall') continue;
      const dx = spec.pos[0];
      const dz = spec.pos[2];
      const len = Math.hypot(dx, dz);
      const road = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.09, len - 1.2), roadMat);
      road.position.set(dx * 0.5, 0.048, dz * 0.5);
      road.rotation.y = Math.atan2(dx, dz);
      road.receiveShadow = true;
      islandGroup.add(road);

      // Subtle stone bridge lip crossing the moat
      const ux = dx / len;
      const uz = dz / len;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.15, 1.15), curbMat);
      bridge.position.set(ux * 2.92, 0.09, uz * 2.92);
      bridge.rotation.y = Math.atan2(dx, dz);
      bridge.receiveShadow = true;
      islandGroup.add(bridge);
    }

    // Lush Organic Trees & Glowing Street Lamps
    const lampBulbMats: THREE.MeshStandardMaterial[] = [];
    const treeCoords: Array<[number, number, number]> = [
      [-2.8, -6.0, 1.1],
      [-9.4, -2.2, 0.98],
      [-8.7, 4.4, 1.05],
      [-1.7, 7.8, 0.96],
      [2.4, 8.0, 1.14],
      [9.0, 3.1, 0.98],
      [8.6, -4.6, 1.06],
      [0.3, -8.8, 1.15],
      [-3.5, 2.3, 0.72],
      [3.4, 2.2, 0.74],
      [-9.3, 1.9, 0.85],
      [9.5, -1.2, 0.86],
      [-0.8, -6.5, 0.8],
      [7.4, 6.2, 0.88],
    ];
    for (const [tx, tz, sc] of treeCoords) {
      islandGroup.add(createOrganicTree(tx, tz, sc));
    }

    const lampCoords: Array<[number, number]> = [
      [3.7, 0.7],
      [-3.7, 0.7],
      [0.7, 3.8],
      [0.7, -3.8],
      [4.3, 2.7],
      [-4.1, -1.7],
      [5.5, -3.6],
      [-4.9, 2.6],
    ];
    for (const [lx, lz] of lampCoords) {
      islandGroup.add(createStreetLamp(lx, lz, lampBulbMats));
    }

    // Carved Stone & Cedar Park Benches around the plaza ring
    const benchWood = new THREE.MeshStandardMaterial({ color: 0x6b4b34, roughness: 0.82 });
    const benchStone = new THREE.MeshStandardMaterial({ color: 0x7b6e60, roughness: 0.85 });
    for (const ang of [0.78, 2.35, 3.92, 5.5]) {
      const bGrp = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.34), benchWood);
      seat.position.y = 0.28;
      const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.3), benchStone);
      leg1.position.set(-0.36, 0.12, 0);
      const leg2 = leg1.clone();
      leg2.position.x = 0.36;
      bGrp.add(seat, leg1, leg2);
      bGrp.position.set(Math.cos(ang) * 4.2, 0.02, Math.sin(ang) * 4.2);
      bGrp.rotation.y = -ang + Math.PI / 2;
      islandGroup.add(bGrp);
    }

    // Glowing Data Packet Orb gliding between Data Center (3.6, -6.4) and Town Hall (0, 0)
    const packetMat = new THREE.MeshStandardMaterial({
      color: 0xa4f4b6,
      emissive: 0x6ee08d,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    });
    const dataPacket = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), packetMat);
    dataPacket.position.set(1.8, 0.18, -3.2);
    islandGroup.add(dataPacket);

    // Soft Drifting Sculpted Clouds around the floating citadel
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xe6d6c8,
      transparent: true,
      opacity: 0.22,
      roughness: 1,
    });
    const clouds: Array<{ group: THREE.Group; radius: number; speed: number; angle: number; y: number }> = [];
    for (let i = 0; i < 6; i++) {
      const cg = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2 - p * 0.22, 1), cloudMat);
        puff.position.set((p - 1) * 0.95, p === 1 ? 0.35 : 0, (p % 2) * 0.3);
        puff.scale.set(1.3, 0.58, 0.95);
        cg.add(puff);
      }
      const rad = 26.5 + (i % 3) * 4.5;
      const ang = (i / 6) * Math.PI * 2;
      const cy = 9.5 + (i % 3) * 2.6;
      cg.position.set(Math.cos(ang) * rad, cy, Math.sin(ang) * rad);
      scene.add(cg);
      clouds.push({ group: cg, radius: rad, speed: 0.025 + (i % 2) * 0.015, angle: ang, y: cy });
    }

    scene.add(islandGroup);

    // ---- Rising Phoenix Ember Fireflies ----
    const emberCount = 60;
    const emberGeo = new THREE.BufferGeometry();
    const emberPos = new Float32Array(emberCount * 3);
    const emberSeeds: Array<{ angle: number; radius: number; speed: number; offset: number }> = [];
    for (let i = 0; i < emberCount; i++) {
      emberSeeds.push({
        angle: Math.random() * Math.PI * 2,
        radius: 0.4 + Math.random() * 2.4,
        speed: 0.34 + Math.random() * 0.45,
        offset: Math.random() * 6,
      });
    }
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    const emberMat = new THREE.PointsMaterial({
      color: 0xffb262,
      size: 0.24,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    scene.add(new THREE.Points(emberGeo, emberMat));

    // ---- Sculpted 7 Architectural Landmarks ----
    const landmarks = buildAllCityLandmarks(scene);

    // ---- Camera Transitions & Pointer Interaction ----
    let animatingCamera = false;
    const desiredCamPos = getOverviewPos(width0, height0);
    const desiredTarget = OVERVIEW_TARGET.clone();
    let prevSelected: BuildingId | null = null;
    let prevResetSig = resetSigRef.current;
    let hoveredBuilding: BuildingId | null = null;

    controls.addEventListener('start', () => {
      animatingCamera = false;
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const getHitBuilding = (clientX: number, clientY: number): BuildingId | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(Object.values(landmarks.groups), true);
      if (hits.length === 0) return null;
      return (hits[0].object.userData.buildingId as BuildingId | undefined) ?? null;
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const hit = getHitBuilding(e.clientX, e.clientY);
      hoveredBuilding = hit;
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) return;
      const hit = getHitBuilding(e.clientX, e.clientY);
      if (hit) onSelectRef.current(hit);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!host) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(host);

    // ---- Main Render & Animation Loop ----
    const clock = new THREE.Clock();
    const tempVec = new THREE.Vector3();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      controls.autoRotate = autoOrbitRef.current && !selectedRef.current;

      if (resetSigRef.current !== prevResetSig) {
        prevResetSig = resetSigRef.current;
        desiredTarget.copy(OVERVIEW_TARGET);
        desiredCamPos.copy(getOverviewPos(host.clientWidth, host.clientHeight));
        animatingCamera = true;
      }

      const sel = selectedRef.current;
      if (sel !== prevSelected) {
        prevSelected = sel;
        if (sel) {
          const spec = BUILDING_SPECS.find((b) => b.id === sel);
          if (spec) {
            desiredTarget.set(spec.pos[0], 1.45, spec.pos[2]);
            desiredCamPos.set(
              spec.pos[0] + spec.focusOffset[0],
              spec.focusOffset[1],
              spec.pos[2] + spec.focusOffset[2]
            );
            animatingCamera = true;
          }
        } else {
          desiredTarget.copy(OVERVIEW_TARGET);
          desiredCamPos.copy(getOverviewPos(host.clientWidth, host.clientHeight));
          animatingCamera = true;
        }
      }

      if (animatingCamera) {
        camera.position.lerp(desiredCamPos, 0.075);
        controls.target.lerp(desiredTarget, 0.085);
        if (camera.position.distanceTo(desiredCamPos) < 0.08) {
          animatingCamera = false;
        }
      }

      // Dynamic Sky Dome & Atmospheric Mood
      const effectiveMode =
        timeModeRef.current === 'auto'
          ? solarPhaseRef.current === 'dawn'
            ? 'dusk'
            : solarPhaseRef.current
          : timeModeRef.current;

      if (effectiveMode === 'day') {
        skyUniforms.uTopColor.value.setHex(0x28435e);
        skyUniforms.uHorizonColor.value.setHex(0x527a9e);
        skyUniforms.uMidColor.value.setHex(0xdcc7ab);
        if (scene.fog instanceof THREE.FogExp2) scene.fog.color.setHex(0x6e8599);
        sunLight.intensity = 1.75;
        sunLight.color.setHex(0xfff0d4);
        hemiLight.intensity = 0.82;
        scene.environmentIntensity = 0.52;
        starMat.opacity = 0.0;
        celestialMat.color.setHex(0xfff4cf);
        celestialOrb.position.set(22, 34, -30);
        bloomPass.strength = 0.2;
      } else if (effectiveMode === 'dusk') {
        skyUniforms.uTopColor.value.setHex(0x101322);
        skyUniforms.uHorizonColor.value.setHex(0x2d202b);
        skyUniforms.uMidColor.value.setHex(0x7c432b);
        if (scene.fog instanceof THREE.FogExp2) scene.fog.color.setHex(0x241a1d);
        sunLight.intensity = 1.38;
        sunLight.color.setHex(0xffa458);
        hemiLight.intensity = 0.58;
        scene.environmentIntensity = 0.42;
        starMat.opacity = 0.55;
        celestialMat.color.setHex(0xff9c50);
        celestialOrb.position.set(-28, 17, -36);
        bloomPass.strength = 0.36;
      } else {
        skyUniforms.uTopColor.value.setHex(0x070912);
        skyUniforms.uHorizonColor.value.setHex(0x111726);
        skyUniforms.uMidColor.value.setHex(0x1c2030);
        if (scene.fog instanceof THREE.FogExp2) scene.fog.color.setHex(0x0e111b);
        sunLight.intensity = 0.62;
        sunLight.color.setHex(0xa8c6ef);
        hemiLight.intensity = 0.38;
        scene.environmentIntensity = 0.3;
        starMat.opacity = 0.95;
        celestialMat.color.setHex(0xeaf3ff);
        celestialOrb.position.set(-22, 30, -32);
        bloomPass.strength = 0.46;
      }

      stars.rotation.y = t * 0.007;
      waterMat.emissiveIntensity = 0.32 + Math.sin(t * 1.7) * 0.12;
      cloudMat.opacity = effectiveMode === 'day' ? 0.34 : effectiveMode === 'dusk' ? 0.2 : 0.08;
      for (const cl of clouds) {
        const a = cl.angle + t * cl.speed;
        cl.group.position.set(Math.cos(a) * cl.radius, cl.y + Math.sin(t * 0.4 + cl.angle) * 0.25, Math.sin(a) * cl.radius);
        cl.group.rotation.y = -a;
      }
      const pktT = (t * 0.42) % 1;
      dataPacket.position.set(3.6 * (1 - pktT), 0.2 + Math.sin(pktT * Math.PI) * 0.22, -6.4 * (1 - pktT));

      const lampStrength = effectiveMode === 'day' ? 0.25 : effectiveMode === 'dusk' ? 1.8 : 2.5;
      for (const m of lampBulbMats) m.emissiveIntensity = lampStrength;

      // Phoenix Spire Flame, Wings & Astrolabe Rings
      const scoreNorm = Math.max(0.2, scoreRef.current / 100);
      const anim = landmarks.animated;
      anim.phoenixCrystal.rotation.y = t * 1.05;
      anim.phoenixCrystal.position.y = 5.6 + Math.sin(t * 2.2) * 0.15;
      anim.phoenixCrystal.scale.setScalar(0.8 + scoreNorm * 0.55);
      anim.phoenixWings.position.y = 5.45 + Math.sin(t * 1.5) * 0.06;
      anim.astrolabe1.rotation.x = t * 0.58;
      anim.astrolabe1.rotation.y = t * 0.36;
      anim.astrolabe2.rotation.y = -t * 0.72;
      anim.astrolabe2.rotation.z = t * 0.44;
      phoenixLight.intensity = 2.4 + scoreNorm * 4.4 + Math.sin(t * 3.1) * 0.3;

      // Rising Phoenix Ember Particles
      const posAttr = emberGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < emberCount; i++) {
        const s = emberSeeds[i];
        const cycle = ((t * s.speed + s.offset) % 5.5) / 5.5;
        const a = s.angle + t * 0.28;
        const r = s.radius * (1 - cycle * 0.38);
        posAttr.setXYZ(i, Math.cos(a) * r, 0.9 + cycle * (5.0 + scoreNorm * 3.4), Math.sin(a) * r);
      }
      posAttr.needsUpdate = true;
      emberMat.opacity = 0.38 + scoreNorm * 0.55;

      // Drifting Sakura Petals beside Dojo
      const sakAttr = anim.sakuraPetals.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < anim.sakuraSeeds.length; i++) {
        const s = anim.sakuraSeeds[i];
        const cyc = ((t * s.speed + s.phase) % 2.2) / 2.2;
        sakAttr.setXYZ(
          i,
          s.x + Math.sin(t * 1.4 + s.phase) * 0.32,
          2.1 - cyc * 1.7,
          s.z + Math.cos(t * 1.1 + s.phase) * 0.28
        );
      }
      sakAttr.needsUpdate = true;

      // Building Elevation & Vitality Glow
      for (const spec of BUILDING_SPECS) {
        const grp = landmarks.groups[spec.id];
        const isSel = sel === spec.id;
        const isHov = hoveredBuilding === spec.id;
        const targetY = isSel ? 0.3 : isHov ? 0.14 : 0;
        grp.position.y += (targetY - grp.position.y) * 0.15;

        const vit = vitalityRef.current[spec.id] ?? 0.25;
        const winGlow = (effectiveMode === 'day' ? 0.32 : 0.85) + vit * 1.15;
        for (const mat of landmarks.windowMats[spec.id]) {
          mat.emissiveIntensity = winGlow;
        }
        landmarks.ringMats[spec.id].emissiveIntensity = isSel ? 1.9 : isHov ? 1.25 : 0.35 + vit * 0.7;
      }

      anim.gymBarbell.rotation.y = Math.sin(t * 0.45) * 0.28;
      for (const fan of anim.dcFans) fan.rotation.y = t * 5.0;
      anim.dcDish.rotation.y = Math.sin(t * 0.65) * 0.9;
      anim.dcBeacon.emissiveIntensity = Math.sin(t * 4.2) > 0.2 ? 2.6 : 0.25;

      for (const sp of anim.smokeParticles) {
        const cycle = ((t * sp.speed + sp.phase) % 2.5) / 2.5;
        sp.mesh.position.set(
          sp.origin.x + Math.sin(t * 1.25 + sp.phase) * sp.drift * cycle,
          sp.origin.y + cycle * 2.1,
          sp.origin.z + Math.cos(t * 1.1 + sp.phase) * sp.drift * 0.7 * cycle
        );
        sp.mesh.scale.setScalar(0.65 + cycle * 1.45);
        (sp.mesh.material as THREE.MeshStandardMaterial).opacity = (1 - cycle) * 0.36;
      }

      controls.update();
      composer.render();

      // Update Projected 2D Architectural Markers
      const width = host.clientWidth;
      const height = host.clientHeight;
      for (const spec of BUILDING_SPECS) {
        const el = markerElsRef.current[spec.id];
        if (!el) continue;
        tempVec.set(spec.pos[0], spec.labelHeight, spec.pos[2]);
        tempVec.project(camera);
        if (tempVec.z > 1) {
          el.style.opacity = '0';
          continue;
        }
        el.style.opacity = '1';
        el.style.left = `${(tempVec.x * 0.5 + 0.5) * width}px`;
        el.style.top = `${(-tempVec.y * 0.5 + 0.5) * height}px`;
      }
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      plazaTex.dispose();
      landmarks.disposables.forEach((tex) => tex.dispose());
      envTex.dispose();
      pmrem.dispose();
      composer.dispose();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="city-canvas-host" ref={hostRef} aria-label="Interactive 3D Project Phoenix City">
      {showLabels && (
        <div className="city-labels-layer">
          {markers.map((m) => (
            <button
              key={m.id}
              id={`marker-${m.id}`}
              ref={(el) => {
                markerElsRef.current[m.id] = el;
              }}
              type="button"
              className={`building-marker ${selectedBuilding === m.id ? 'active' : ''}`}
              onClick={() => onSelectBuilding(m.id)}
            >
              <span className="marker-dot" style={{ backgroundColor: m.color }} />
              <span>{m.name}</span>
              {m.meta && <span className="marker-meta">{m.meta}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
