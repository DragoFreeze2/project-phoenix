import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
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
  markers: BuildingMarkerInfo[];
}

interface BuildingSpec {
  id: BuildingId;
  pos: [number, number, number];
  labelHeight: number;
  focusOffset: [number, number, number];
}

const BUILDING_SPECS: BuildingSpec[] = [
  { id: 'townhall', pos: [0, 0, 0], labelHeight: 5.5, focusOffset: [5.5, 6.2, 7.5] },
  { id: 'masjid', pos: [6.8, 0, -1.0], labelHeight: 4.8, focusOffset: [4.8, 5.2, 6.4] },
  { id: 'gym', pos: [-6.0, 0, -3.8], labelHeight: 3.6, focusOffset: [-4.4, 5.0, 6.4] },
  { id: 'kitchen', pos: [-5.2, 0, 4.6], labelHeight: 3.4, focusOffset: [-4.5, 4.8, 6.2] },
  { id: 'restaurant', pos: [5.2, 0, 4.8], labelHeight: 3.8, focusOffset: [4.6, 5.0, 6.4] },
  { id: 'datacenter', pos: [3.6, 0, -6.4], labelHeight: 4.1, focusOffset: [4.6, 5.0, 6.0] },
  { id: 'dojo', pos: [-7.0, 0, 0.8], labelHeight: 3.8, focusOffset: [-5.0, 4.8, 6.0] },
];

const OVERVIEW_POS = new THREE.Vector3(14.5, 13.8, 17.2);
const OVERVIEW_TARGET = new THREE.Vector3(0, 0.8, 0.4);

function tagGroup(group: THREE.Object3D, buildingId: BuildingId) {
  group.userData.buildingId = buildingId;
  group.traverse((child) => {
    child.userData.buildingId = buildingId;
  });
}

function makeMat(color: number, roughness = 0.78, metalness = 0.08, emissive = 0x000000, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

function createTree(x: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11 * scale, 0.16 * scale, 0.85 * scale, 7),
    makeMat(0x5c4330, 0.9)
  );
  trunk.position.y = 0.42 * scale;
  trunk.castShadow = true;
  g.add(trunk);

  const foliage1 = new THREE.Mesh(
    new THREE.ConeGeometry(0.55 * scale, 1.3 * scale, 7),
    makeMat(0x4b6b4d, 0.85)
  );
  foliage1.position.y = 1.25 * scale;
  foliage1.castShadow = true;
  g.add(foliage1);

  const foliage2 = new THREE.Mesh(
    new THREE.ConeGeometry(0.4 * scale, 0.95 * scale, 7),
    makeMat(0x5d805c, 0.85)
  );
  foliage2.position.y = 1.8 * scale;
  foliage2.castShadow = true;
  g.add(foliage2);

  g.position.set(x, 0, z);
  return g;
}

function createLamp(x: number, z: number, bulbMats: THREE.MeshStandardMaterial[]): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.4, 6), makeMat(0x2a2623, 0.5, 0.5));
  pole.position.y = 0.7;
  pole.castShadow = true;
  g.add(pole);

  const bulbMat = makeMat(0xffd28a, 0.2, 0, 0xffa64d, 1.4);
  bulbMats.push(bulbMat);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), bulbMat);
  bulb.position.y = 1.46;
  g.add(bulb);

  g.position.set(x, 0, z);
  return g;
}

export const CityCanvas: React.FC<CityCanvasProps> = ({
  selectedBuilding,
  onSelectBuilding,
  phoenixScore,
  buildingVitality,
  timeOfDay,
  solarPhase,
  showLabels,
  markers,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const markerElsRef = useRef<Record<string, HTMLButtonElement | null>>({});

  // Keep reactive props in refs for the Three.js animation loop without rebuilding the scene
  const selectedRef = useRef<BuildingId | null>(selectedBuilding);
  const scoreRef = useRef<number>(phoenixScore);
  const vitalityRef = useRef<Record<BuildingId, number>>(buildingVitality);
  const timeModeRef = useRef<TimeOfDayMode>(timeOfDay);
  const solarPhaseRef = useRef<'night' | 'dawn' | 'day' | 'dusk'>(solarPhase);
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
    onSelectRef.current = onSelectBuilding;
  }, [onSelectBuilding]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x161210, 0.017);

    const camera = new THREE.PerspectiveCamera(42, host.clientWidth / Math.max(1, host.clientHeight), 0.5, 140);
    camera.position.copy(OVERVIEW_POS);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.target.copy(OVERVIEW_TARGET);
    controls.minDistance = 9.5;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI / 2.25;
    controls.minPolarAngle = 0.34;
    controls.panSpeed = 0.65;

    // Lights
    const hemiLight = new THREE.HemisphereLight(0xfde6c8, 0x2a2018, 0.72);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffcb90, 1.55);
    sunLight.position.set(16, 22, 12);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 60;
    const d = 16;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x88a4c4, 0.45);
    rimLight.position.set(-14, 10, -14);
    scene.add(rimLight);

    // Central Ember Point Light (scales with Phoenix score)
    const phoenixLight = new THREE.PointLight(0xe06b36, 3.2, 16, 1.5);
    phoenixLight.position.set(0, 4.9, 0);
    scene.add(phoenixLight);

    // ---- Ground Island ----
    const islandGroup = new THREE.Group();

    // Deep obsidian bedrock base
    const baseRock = new THREE.Mesh(
      new THREE.CylinderGeometry(11.8, 9.2, 2.2, 12),
      makeMat(0x211c18, 0.92, 0.05)
    );
    baseRock.position.y = -1.3;
    baseRock.receiveShadow = true;
    islandGroup.add(baseRock);

    // Warm sandstone plateau top
    const plateau = new THREE.Mesh(
      new THREE.CylinderGeometry(12.2, 11.7, 0.52, 12),
      makeMat(0x3a3229, 0.88, 0.04)
    );
    plateau.position.y = -0.26;
    plateau.receiveShadow = true;
    islandGroup.add(plateau);

    // Subtle stone perimeter ring
    const trimRing = new THREE.Mesh(
      new THREE.TorusGeometry(11.95, 0.14, 8, 48),
      makeMat(0x52473b, 0.82)
    );
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 0.02;
    islandGroup.add(trimRing);

    // Central stone plaza disc
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.35, 0.14, 16),
      makeMat(0x4d4338, 0.84)
    );
    plaza.position.y = 0.06;
    plaza.receiveShadow = true;
    islandGroup.add(plaza);

    // Radial stone paths from Town Hall to each building
    const pathMat = makeMat(0x594d40, 0.88);
    for (const spec of BUILDING_SPECS) {
      if (spec.id === 'townhall') continue;
      const dx = spec.pos[0];
      const dz = spec.pos[2];
      const len = Math.hypot(dx, dz);
      const path = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, len - 1.2), pathMat);
      path.position.set(dx * 0.5, 0.03, dz * 0.5);
      path.rotation.y = Math.atan2(dx, dz);
      path.receiveShadow = true;
      islandGroup.add(path);
    }

    // Trees & Streetlamps around the city
    const lampBulbMats: THREE.MeshStandardMaterial[] = [];
    const treeCoords: Array<[number, number, number]> = [
      [-2.8, -5.6, 1.05],
      [-9.2, -2.0, 0.95],
      [-8.5, 4.2, 1.0],
      [-1.5, 7.2, 0.9],
      [2.2, 7.6, 1.1],
      [8.6, 3.0, 0.95],
      [8.4, -4.4, 1.0],
      [0.4, -8.4, 1.1],
      [-3.2, 2.2, 0.72],
      [3.1, 2.0, 0.72],
    ];
    for (const [tx, tz, sc] of treeCoords) {
      islandGroup.add(createTree(tx, tz, sc));
    }

    const lampCoords: Array<[number, number]> = [
      [2.8, 0.4],
      [-2.8, 0.4],
      [0.4, 3.0],
      [0.4, -3.0],
      [4.2, 2.6],
      [-4.0, -1.6],
    ];
    for (const [lx, lz] of lampCoords) {
      islandGroup.add(createLamp(lx, lz, lampBulbMats));
    }

    scene.add(islandGroup);

    // ---- Build the 7 Landmarks ----
    const buildingGroups: Record<BuildingId, THREE.Group> = {} as Record<BuildingId, THREE.Group>;
    const buildingWindowMats: Record<BuildingId, THREE.MeshStandardMaterial[]> = {
      townhall: [],
      masjid: [],
      gym: [],
      kitchen: [],
      restaurant: [],
      datacenter: [],
      dojo: [],
    };
    const buildingRingMats: Record<BuildingId, THREE.MeshStandardMaterial> = {} as Record<
      BuildingId,
      THREE.MeshStandardMaterial
    >;

    const addBuildingPad = (parent: THREE.Group, id: BuildingId, radius: number, accentHex: number) => {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius + 0.2, 0.2, 16),
        makeMat(0x2b2520, 0.85)
      );
      pad.position.y = 0.1;
      pad.receiveShadow = true;
      parent.add(pad);

      const ringMat = makeMat(accentHex, 0.35, 0.2, accentHex, 0.4);
      buildingRingMats[id] = ringMat;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.04, 0.06, 8, 32), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.21;
      parent.add(ring);
    };

    // Animated parts references
    let phoenixCrystal: THREE.Mesh | null = null;
    const dcFans: THREE.Object3D[] = [];
    let dcDish: THREE.Object3D | null = null;
    const smokeParticles: Array<{ mesh: THREE.Mesh; origin: THREE.Vector3; speed: number; phase: number }> = [];

    const addSmokeStack = (parent: THREE.Group, x: number, y: number, z: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const p = new THREE.Mesh(
          new THREE.SphereGeometry(0.16 + i * 0.04, 7, 7),
          new THREE.MeshStandardMaterial({
            color: 0xd9cec2,
            transparent: true,
            opacity: 0.35,
            roughness: 1,
          })
        );
        p.position.set(x, y, z);
        parent.add(p);
        smokeParticles.push({
          mesh: p,
          origin: new THREE.Vector3(x, y, z),
          speed: 0.45 + Math.random() * 0.2,
          phase: (i / count) * Math.PI * 2,
        });
      }
    };

    // 1. TOWN HALL / PHOENIX SPIRE
    {
      const g = new THREE.Group();
      addBuildingPad(g, 'townhall', 2.4, 0xdf6a35);

      const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.0, 1.35, 8), makeMat(0x6e6255, 0.78));
      tier1.position.y = 0.88;
      tier1.castShadow = true;
      tier1.receiveShadow = true;
      g.add(tier1);

      const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.45, 1.5, 8), makeMat(0x877868, 0.72));
      tier2.position.y = 2.25;
      tier2.castShadow = true;
      g.add(tier2);

      const crown = new THREE.Mesh(new THREE.ConeGeometry(1.22, 1.15, 8), makeMat(0xc55b2d, 0.55, 0.25));
      crown.position.y = 3.55;
      crown.castShadow = true;
      g.add(crown);

      // Spire & Hovering Phoenix Flame Crystal
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.9, 6), makeMat(0xd2a258, 0.35, 0.7));
      pillar.position.y = 4.25;
      g.add(pillar);

      const flameMat = makeMat(0xff9452, 0.2, 0.1, 0xdf6a35, 1.6);
      buildingWindowMats.townhall.push(flameMat);
      phoenixCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), flameMat);
      phoenixCrystal.position.y = 5.0;
      g.add(phoenixCrystal);

      // Warm illuminated windows around octagon
      const winMat = makeMat(0xffcf88, 0.3, 0, 0xffa24b, 0.95);
      buildingWindowMats.townhall.push(winMat);
      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2;
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.12), winMat);
        win.position.set(Math.sin(angle) * 1.32, 2.15, Math.cos(angle) * 1.32);
        win.rotation.y = angle;
        g.add(win);
      }

      g.position.set(0, 0, 0);
      tagGroup(g, 'townhall');
      scene.add(g);
      buildingGroups.townhall = g;
    }

    // 2. MASJID
    {
      const g = new THREE.Group();
      addBuildingPad(g, 'masjid', 2.25, 0xd2a258);

      const hall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.55, 2.4), makeMat(0xd8cbb8, 0.78));
      hall.position.y = 0.98;
      hall.castShadow = true;
      hall.receiveShadow = true;
      g.add(hall);

      // Main Burnished Gold Dome
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.05, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
        makeMat(0xc99c4f, 0.36, 0.62)
      );
      dome.position.y = 1.72;
      dome.castShadow = true;
      g.add(dome);

      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.55, 6), makeMat(0xe7c47a, 0.25, 0.8));
      finial.position.y = 2.95;
      g.add(finial);

      // Slender Minaret
      const minaret = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 3.6, 10), makeMat(0xd8cbb8, 0.75));
      minaret.position.set(-1.35, 2.0, -0.95);
      minaret.castShadow = true;
      g.add(minaret);

      const balcony = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.34, 0.22, 10), makeMat(0xc99c4f, 0.4, 0.5));
      balcony.position.set(-1.35, 3.25, -0.95);
      g.add(balcony);

      const minCap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.72, 10), makeMat(0xc99c4f, 0.35, 0.6));
      minCap.position.set(-1.35, 4.12, -0.95);
      g.add(minCap);

      // Arched Warm Sanctuary Door & Windows
      const archMat = makeMat(0xffdca0, 0.3, 0, 0xe8b45c, 1.0);
      buildingWindowMats.masjid.push(archMat);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.0, 0.14), archMat);
      door.position.set(0, 0.7, 1.18);
      g.add(door);

      for (const sx of [-0.82, 0.82]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.58, 0.14), archMat);
        w.position.set(sx, 1.05, 1.18);
        g.add(w);
      }

      g.position.set(6.8, 0, -1.0);
      g.rotation.y = -0.55;
      tagGroup(g, 'masjid');
      scene.add(g);
      buildingGroups.masjid = g;
    }

    // 3. IRON LOFT GYM
    {
      const g = new THREE.Group();
      addBuildingPad(g, 'gym', 2.15, 0xc76d42);

      const body = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.65, 2.1), makeMat(0x3a3736, 0.74, 0.22));
      body.position.y = 1.02;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      const roofAccent = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.22, 2.26), makeMat(0x252220, 0.6, 0.35));
      roofAccent.position.y = 1.92;
      g.add(roofAccent);

      // Iconic Rooftop Barbell Monument
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 8), makeMat(0xb8b2aa, 0.3, 0.8));
      bar.rotation.z = Math.PI / 2;
      bar.position.y = 2.55;
      g.add(bar);

      const plateMat = makeMat(0xdf6a35, 0.45, 0.35);
      for (const px of [-0.88, -0.7, 0.7, 0.88]) {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.11, 14), plateMat);
        plate.rotation.z = Math.PI / 2;
        plate.position.set(px, 2.55, 0);
        plate.castShadow = true;
        g.add(plate);
      }

      // Loft Glass Front
      const winMat = makeMat(0xffc785, 0.25, 0.1, 0xe88948, 0.9);
      buildingWindowMats.gym.push(winMat);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.95, 0.12), winMat);
      glass.position.set(0, 1.05, 1.04);
      g.add(glass);

      g.position.set(-6.0, 0, -3.8);
      g.rotation.y = 0.68;
      tagGroup(g, 'gym');
      scene.add(g);
      buildingGroups.gym = g;
    }

    // 4. THE KITCHEN (Hearth & Recipe Studio)
    {
      const g = new THREE.Group();
      addBuildingPad(g, 'kitchen', 2.0, 0x7da87e);

      const house = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.45, 2.0), makeMat(0xcbbda8, 0.82));
      house.position.y = 0.92;
      house.castShadow = true;
      house.receiveShadow = true;
      g.add(house);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.1, 4), makeMat(0xb85838, 0.72));
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 2.18;
      roof.castShadow = true;
      g.add(roof);

      // Stone Chimney + Rising Steam
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.2, 0.42), makeMat(0x5e5248, 0.88));
      chimney.position.set(0.62, 2.32, -0.35);
      chimney.castShadow = true;
      g.add(chimney);
      addSmokeStack(g, 0.62, 3.0, -0.35, 3);

      // Herb Planter Box
      const planter = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 0.45), makeMat(0x634733, 0.88));
      planter.position.set(0, 0.34, 1.26);
      g.add(planter);
      const herbs = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.32), makeMat(0x5d8d5e, 0.85));
      herbs.position.set(0, 0.55, 1.26);
      g.add(herbs);

      const winMat = makeMat(0xffe1a6, 0.3, 0, 0xf2b75c, 0.9);
      buildingWindowMats.kitchen.push(winMat);
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.65, 0.12), winMat);
      win.position.set(0, 1.05, 0.98);
      g.add(win);

      g.position.set(-5.2, 0, 4.6);
      g.rotation.y = 2.3;
      tagGroup(g, 'kitchen');
      scene.add(g);
      buildingGroups.kitchen = g;
    }

    // 5. RESTAURANT HQ — EMBER SMOKE & FLAVOR (BBQ Smokehouse)
    {
      const g = new THREE.Group();
      addBuildingPad(g, 'restaurant', 2.25, 0xe06b36);

      const main = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.5, 2.1), makeMat(0x593a2b, 0.82));
      main.position.y = 0.95;
      main.castShadow = true;
      main.receiveShadow = true;
      g.add(main);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.24, 2.4), makeMat(0x2d241f, 0.72));
      roof.position.y = 1.82;
      roof.castShadow = true;
      g.add(roof);

      // Front Awning
      const awning = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 0.85), makeMat(0xc9542b, 0.75));
      awning.position.set(0, 1.48, 1.32);
      awning.rotation.x = 0.28;
      g.add(awning);

      // Classic Offset BBQ Barrel Smoker + Tall Smokestack
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.25, 12), makeMat(0x1f1d1c, 0.42, 0.68));
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(1.58, 0.72, 0.2);
      barrel.castShadow = true;
      g.add(barrel);

      const firebox = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 0.52), makeMat(0x292422, 0.5, 0.5));
      firebox.position.set(2.15, 0.52, 0.2);
      g.add(firebox);

      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.8, 8), makeMat(0x1b1918, 0.45, 0.65));
      stack.position.set(1.18, 1.65, 0.2);
      stack.castShadow = true;
      g.add(stack);
      addSmokeStack(g, 1.18, 2.65, 0.2, 5);

      const winMat = makeMat(0xffba6b, 0.28, 0, 0xe06b36, 1.05);
      buildingWindowMats.restaurant.push(winMat);
      const storefront = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.82, 0.12), winMat);
      storefront.position.set(0, 0.86, 1.04);
      g.add(storefront);

      g.position.set(5.2, 0, 4.8);
      g.rotation.y = -2.35;
      tagGroup(g, 'restaurant');
      scene.add(g);
      buildingGroups.restaurant = g;
    }

    // 6. THE DATA CENTER (Ironic AI Vault)
    {
      const g = new THREE.Group();
      addBuildingPad(g, 'datacenter', 2.1, 0x6f9e76);

      const monolith = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.4, 2.0), makeMat(0x212326, 0.42, 0.48));
      monolith.position.y = 1.4;
      monolith.castShadow = true;
      monolith.receiveShadow = true;
      g.add(monolith);

      // Server Rack Horizontal Status Bars
      const ledMat = makeMat(0x88c994, 0.2, 0.2, 0x6f9e76, 1.25);
      buildingWindowMats.datacenter.push(ledMat);
      for (let i = 0; i < 4; i++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.09, 0.08), ledMat);
        bar.position.set(0, 0.72 + i * 0.45, 1.01);
        g.add(bar);
      }

      // Twin Rotating Roof Cooling Fans
      for (const fx of [-0.55, 0.55]) {
        const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.22, 12), makeMat(0x363a3e, 0.4, 0.6));
        housing.position.set(fx, 2.71, 0);
        g.add(housing);

        const rotor = new THREE.Group();
        const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.14), makeMat(0xd2a258, 0.35, 0.6));
        const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.68), makeMat(0xd2a258, 0.35, 0.6));
        rotor.add(blade1, blade2);
        rotor.position.set(fx, 2.83, 0);
        g.add(rotor);
        dcFans.push(rotor);
      }

      // Sweeping Satellite Dish
      const dishGroup = new THREE.Group();
      const dish = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45),
        makeMat(0xcac4bc, 0.35, 0.45)
      );
      dish.rotation.x = Math.PI * 0.7;
      dishGroup.add(dish);
      dishGroup.position.set(0, 3.1, -0.5);
      g.add(dishGroup);
      dcDish = dishGroup;

      g.position.set(3.6, 0, -6.4);
      g.rotation.y = -0.45;
      tagGroup(g, 'datacenter');
      scene.add(g);
      buildingGroups.datacenter = g;
    }

    // 7. THE DOJO (Boxing & Martial Arts)
    {
      const g = new THREE.Group();
      addBuildingPad(g, 'dojo', 2.1, 0xc6534b);

      const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 2.2), makeMat(0x42352c, 0.8));
      base.position.y = 0.85;
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);

      // Tier 1 Pagoda Roof
      const roof1 = new THREE.Mesh(new THREE.ConeGeometry(2.15, 0.72, 4), makeMat(0x2b2625, 0.65));
      roof1.rotation.y = Math.PI / 4;
      roof1.position.y = 1.85;
      roof1.castShadow = true;
      g.add(roof1);

      // Upper Lantern Chamber
      const upper = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.72, 1.35), makeMat(0x9a3d34, 0.72));
      upper.position.y = 2.38;
      upper.castShadow = true;
      g.add(upper);

      // Tier 2 Pagoda Roof
      const roof2 = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.65, 4), makeMat(0x2b2625, 0.65));
      roof2.rotation.y = Math.PI / 4;
      roof2.position.y = 3.04;
      roof2.castShadow = true;
      g.add(roof2);

      // Warm Shoji Paper Screens
      const shojiMat = makeMat(0xffe6b8, 0.35, 0, 0xe8a45c, 0.9);
      buildingWindowMats.dojo.push(shojiMat);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.82, 0.12), shojiMat);
      screen.position.set(0, 0.85, 1.09);
      g.add(screen);

      g.position.set(-7.0, 0, 0.8);
      g.rotation.y = 1.45;
      tagGroup(g, 'dojo');
      scene.add(g);
      buildingGroups.dojo = g;
    }

    // ---- Camera Transition State ----
    let animatingCamera = false;
    const desiredCamPos = OVERVIEW_POS.clone();
    const desiredTarget = OVERVIEW_TARGET.clone();
    let prevSelected: BuildingId | null = null;

    controls.addEventListener('start', () => {
      animatingCamera = false;
    });

    // ---- Raycasting Tap / Click Detection ----
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 8) return; // User dragged to orbit

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const targets = Object.values(buildingGroups);
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.buildingId as BuildingId | undefined;
        if (hitId) {
          onSelectRef.current(hitId);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ---- Resize Observer ----
    const handleResize = () => {
      if (!host) return;
      const w = host.clientWidth;
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(host);

    // ---- Animation Loop ----
    const clock = new THREE.Clock();
    const tempVec = new THREE.Vector3();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      // Detect selection change to trigger smooth camera glide
      const sel = selectedRef.current;
      if (sel !== prevSelected) {
        prevSelected = sel;
        if (sel) {
          const spec = BUILDING_SPECS.find((b) => b.id === sel);
          if (spec) {
            desiredTarget.set(spec.pos[0], 1.3, spec.pos[2]);
            desiredCamPos.set(
              spec.pos[0] + spec.focusOffset[0],
              spec.focusOffset[1],
              spec.pos[2] + spec.focusOffset[2]
            );
            animatingCamera = true;
          }
        } else {
          desiredTarget.copy(OVERVIEW_TARGET);
          desiredCamPos.copy(OVERVIEW_POS);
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

      // Dynamic Time-of-Day Atmosphere
      const effectiveMode =
        timeModeRef.current === 'auto'
          ? solarPhaseRef.current === 'dawn'
            ? 'dusk'
            : solarPhaseRef.current
          : timeModeRef.current;

      const bgColor =
        effectiveMode === 'day'
          ? 0x2a2622
          : effectiveMode === 'dusk'
          ? 0x1d1613
          : 0x111011;
      scene.background = new THREE.Color(bgColor);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.setHex(bgColor);
      }

      if (effectiveMode === 'day') {
        sunLight.intensity = 2.05;
        sunLight.color.setHex(0xfff0d4);
        hemiLight.intensity = 1.05;
      } else if (effectiveMode === 'dusk') {
        sunLight.intensity = 1.5;
        sunLight.color.setHex(0xffa663);
        hemiLight.intensity = 0.68;
      } else {
        sunLight.intensity = 0.55;
        sunLight.color.setHex(0x9ab4db);
        hemiLight.intensity = 0.36;
      }

      // Lamps glow brighter at dusk/night
      const lampStrength = effectiveMode === 'day' ? 0.2 : effectiveMode === 'dusk' ? 1.3 : 2.0;
      for (const m of lampBulbMats) {
        m.emissiveIntensity = lampStrength;
      }

      // Phoenix Spire Flame Crystal animation scaled by daily Phoenix Score
      const scoreNorm = Math.max(0.15, scoreRef.current / 100);
      if (phoenixCrystal) {
        phoenixCrystal.rotation.y = t * 0.9;
        phoenixCrystal.position.y = 4.95 + Math.sin(t * 2.2) * 0.14;
        const crystalScale = 0.78 + scoreNorm * 0.55;
        phoenixCrystal.scale.setScalar(crystalScale);
      }
      phoenixLight.intensity = 1.8 + scoreNorm * 3.8 + Math.sin(t * 3.0) * 0.25;

      // Building selection elevation & vitality glow
      for (const spec of BUILDING_SPECS) {
        const grp = buildingGroups[spec.id];
        const isSel = sel === spec.id;
        const targetY = isSel ? 0.26 : 0;
        grp.position.y += (targetY - grp.position.y) * 0.14;

        const vit = vitalityRef.current[spec.id] ?? 0.25;
        const winGlow = (effectiveMode === 'day' ? 0.25 : 0.65) + vit * 1.15;
        for (const mat of buildingWindowMats[spec.id]) {
          mat.emissiveIntensity = winGlow;
        }
        buildingRingMats[spec.id].emissiveIntensity = isSel ? 1.5 : 0.25 + vit * 0.65;
      }

      // Data Center rotating fans & sweeping dish
      for (const fan of dcFans) {
        fan.rotation.y = t * 4.5;
      }
      if (dcDish) {
        dcDish.rotation.y = Math.sin(t * 0.6) * 0.85;
      }

      // Smoke & Kitchen steam wisps
      for (const sp of smokeParticles) {
        const cycle = ((t * sp.speed + sp.phase) % 2.4) / 2.4;
        sp.mesh.position.set(
          sp.origin.x + Math.sin(t * 1.3 + sp.phase) * 0.16 * cycle,
          sp.origin.y + cycle * 1.75,
          sp.origin.z + Math.cos(t * 1.1 + sp.phase) * 0.12 * cycle
        );
        sp.mesh.scale.setScalar(0.65 + cycle * 1.25);
        const mat = sp.mesh.material as THREE.MeshStandardMaterial;
        mat.opacity = (1 - cycle) * 0.36;
      }

      controls.update();
      renderer.render(scene, camera);

      // Update 2D projected marker DOM positions smoothly without triggering React re-renders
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
        const sx = (tempVec.x * 0.5 + 0.5) * width;
        const sy = (-tempVec.y * 0.5 + 0.5) * height;
        el.style.opacity = '1';
        el.style.left = `${sx}px`;
        el.style.top = `${sy}px`;
      }
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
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
