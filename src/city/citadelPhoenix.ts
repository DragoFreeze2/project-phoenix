import * as THREE from 'three';

export interface CitadelPhoenixHandle {
  group: THREE.Group;
  update: (elapsed: number, dt: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

interface TailPlumeRig {
  basePivot: THREE.Group;
  midPivot: THREE.Group;
  tipPivot: THREE.Group;
  phaseOffset: number;
  basePitch: number;
}

interface EmberSpark {
  mesh: THREE.Mesh;
  emitterIndex: number; // 0 = tail, 1 = left wingtip, 2 = right wingtip
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  age: number;
  maxAge: number;
  baseScale: number;
}

const NOOP_RAYCAST = (): void => {};

const ORBIT_RX = 3.6;
const ORBIT_RZ = 3.4;
const ORBIT_SPEED = 0.48;
const BASE_HEIGHT = 7.9;
const BOB_AMPLITUDE = 0.42;
const BOB_FREQ = 1.15;
const FLAP_FREQ = 4.1;
const REDUCED_MOTION_THETA = 0.65;
const EMBER_COUNT = 20;

export function createCitadelPhoenix(): CitadelPhoenixHandle {
  const group = new THREE.Group();
  group.name = 'CitadelPhoenix';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };

  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  // Sculpted Classic Citadel Phoenix Palette (MeshStandardMaterial with radiant bloom-ready tips & eyes)
  const crimsonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.42,
      metalness: 0.14,
      emissive: 0x3b0707,
      emissiveIntensity: 0.18,
    })
  );

  const orangeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.36,
      metalness: 0.16,
      emissive: 0x7c2d12,
      emissiveIntensity: 0.32,
    })
  );

  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.28,
      metalness: 0.44,
      emissive: 0x92400e,
      emissiveIntensity: 0.42,
    })
  );

  const breastMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      roughness: 0.48,
      metalness: 0.08,
      emissive: 0x78350f,
      emissiveIntensity: 0.22,
    })
  );

  const flameTipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      roughness: 0.22,
      metalness: 0.2,
      emissive: 0xffb326,
      emissiveIntensity: 1.5,
    })
  );

  const obsidianMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c1917,
      roughness: 0.24,
      metalness: 0.56,
    })
  );

  const emberGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      roughness: 0.2,
      metalness: 0.1,
      emissive: 0xffb326,
      emissiveIntensity: 1.55,
    })
  );

  const emberFlameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfdba74,
      roughness: 0.24,
      metalness: 0.1,
      emissive: 0xff7b1c,
      emissiveIntensity: 1.4,
    })
  );

  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
    castShadow = true
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (rx !== 0 || ry !== 0 || rz !== 0) {
      mesh.rotation.set(rx, ry, rz);
    }
    if (sx !== 1 || sy !== 1 || sz !== 1) {
      mesh.scale.set(sx, sy, sz);
    }
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    mesh.raycast = NOOP_RAYCAST;
    parent.add(mesh);
    return mesh;
  };

  /**
   * Tapered curved wing feather blade extruded in XZ plane pointing outward along side * X
   * and sweeping backward toward -Z. Always keeps positive outward winding (no negative scale).
   */
  const createWingFeatherGeo = (
    length: number,
    width: number,
    thickness: number,
    sweepBack: number,
    side: 1 | -1
  ): THREE.ExtrudeGeometry => {
    const raw: Array<[number, number]> = [
      [0, width * 0.18],
      [length * 0.22, width * 0.42],
      [length * 0.55, width * 0.34 - sweepBack * 0.18],
      [length * 0.84, width * 0.14 - sweepBack * 0.58],
      [length, -sweepBack],
      [length * 0.78, -width * 0.28 - sweepBack * 0.62],
      [length * 0.44, -width * 0.46 - sweepBack * 0.22],
      [length * 0.14, -width * 0.36],
      [0, -width * 0.16],
    ];

    const mapped = raw.map(([px, py]) => [side * px, py] as [number, number]);
    if (side === -1) mapped.reverse();

    const shape = new THREE.Shape();
    shape.moveTo(mapped[0][0], mapped[0][1]);
    for (let i = 1; i < mapped.length; i++) {
      shape.lineTo(mapped[i][0], mapped[i][1]);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: thickness * 0.42,
      bevelSize: width * 0.055,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -thickness * 0.5);
    // Rotate +PI/2 around X: 2D +Y (leading edge) -> +Z, -Y (sweepBack) -> -Z
    geo.rotateX(Math.PI / 2);
    return trackGeo(geo);
  };

  /**
   * Tapered flowing tail feather segment pointing toward -Z.
   */
  const createTailPlumeGeo = (length: number, width: number, thickness: number): THREE.ExtrudeGeometry => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(width * 0.54, length * 0.24, width * 0.44, length * 0.72, 0, length);
    shape.bezierCurveTo(-width * 0.44, length * 0.72, -width * 0.54, length * 0.24, 0, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: thickness * 0.4,
      bevelSize: width * 0.05,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -thickness * 0.5);
    // Rotate -PI/2 around X: 2D +Y (length) -> -Z (backward)
    geo.rotateX(-Math.PI / 2);
    return trackGeo(geo);
  };

  /**
   * Sculpted flame-shaped lanceolate ocellus tip pointing toward -Z.
   */
  const createFlameTipGeo = (length: number, width: number, thickness: number): THREE.ExtrudeGeometry => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(width * 0.65, length * 0.22, width * 0.36, length * 0.64, 0, length);
    shape.bezierCurveTo(-width * 0.36, length * 0.64, -width * 0.65, length * 0.22, 0, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: thickness * 0.45,
      bevelSize: width * 0.06,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -thickness * 0.5);
    geo.rotateX(-Math.PI / 2);
    return trackGeo(geo);
  };

  // Root rig positioned along the flight path; local +Z is forward, +Y is up, +X is left wing
  const phoenixRig = new THREE.Group();
  phoenixRig.rotation.order = 'YXZ';
  group.add(phoenixRig);

  const torsoGroup = new THREE.Group();
  phoenixRig.add(torsoGroup);

  // --- Sculpted Aerodynamic Torso, Cream-Gold Breast & Mantle Plumage ---
  const unitSphereGeo = trackGeo(new THREE.SphereGeometry(1, 20, 14));
  const backScaleGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.22, 10));
  const rumpConeGeo = trackGeo(new THREE.ConeGeometry(0.142, 0.36, 16));

  // Main streamlined fuselage
  addMesh(torsoGroup, unitSphereGeo, crimsonMat, 0, 0.02, 0, 0, 0, 0, 0.185, 0.155, 0.43);
  // Warm cream-gold keel & breast
  addMesh(torsoGroup, unitSphereGeo, breastMat, 0, -0.048, 0.085, -0.14, 0, 0, 0.148, 0.132, 0.34);
  // Upper chest molten-orange collar swell
  addMesh(torsoGroup, unitSphereGeo, orangeMat, 0, 0.008, 0.23, -0.22, 0, 0, 0.118, 0.102, 0.2);
  // Tapering tail-base cone
  addMesh(torsoGroup, rumpConeGeo, crimsonMat, 0, 0.012, -0.34, -Math.PI * 0.5, 0, 0);

  // Overlapping dorsal spine plumes
  addMesh(torsoGroup, backScaleGeo, orangeMat, 0, 0.135, 0.12, -Math.PI * 0.44, 0, 0, 1.15, 1.0, 0.65);
  addMesh(torsoGroup, backScaleGeo, goldMat, 0, 0.125, -0.04, -Math.PI * 0.46, 0, 0, 1.05, 1.15, 0.6);
  addMesh(torsoGroup, backScaleGeo, orangeMat, 0, 0.105, -0.2, -Math.PI * 0.48, 0, 0, 0.9, 1.1, 0.55);

  // Shoulder mantle plumage & tucked aerodynamic talons
  const tarsusGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.012, 0.16, 8));
  const clawGeo = trackGeo(new THREE.ConeGeometry(0.011, 0.068, 6));

  for (const side of [1, -1] as const) {
    // Sculpted shoulder fairing
    addMesh(torsoGroup, unitSphereGeo, crimsonMat, side * 0.135, 0.068, 0.12, 0.08, -side * 0.22, 0, 0.092, 0.065, 0.175);
    addMesh(torsoGroup, backScaleGeo, goldMat, side * 0.13, 0.095, 0.03, -Math.PI * 0.45, -side * 0.18, 0, 0.72, 0.9, 0.48);

    // Feathered thigh + slender obsidian tarsus + 3 tucked claws
    addMesh(torsoGroup, unitSphereGeo, crimsonMat, side * 0.085, -0.105, -0.08, 0.35, 0, 0, 0.048, 0.068, 0.075);
    addMesh(torsoGroup, tarsusGeo, obsidianMat, side * 0.085, -0.145, -0.175, 1.18, 0, 0);
    addMesh(torsoGroup, clawGeo, obsidianMat, side * 0.085, -0.172, -0.262, -Math.PI * 0.58, 0, 0);
    addMesh(torsoGroup, clawGeo, obsidianMat, side * 0.066, -0.168, -0.252, -Math.PI * 0.56, 0.22 * side, 0, 0.85, 0.85, 0.85);
    addMesh(torsoGroup, clawGeo, obsidianMat, side * 0.104, -0.168, -0.252, -Math.PI * 0.56, -0.22 * side, 0, 0.85, 0.85, 0.85);
  }

  // --- Sleek Sculpted Neck, Head, Curved Golden Crest & Hooked Obsidian Beak ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.075, 0.31);
  torsoGroup.add(headPivot);

  // Graceful S-curved neck
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.025, -0.04),
    new THREE.Vector3(0, 0.08, 0.08),
    new THREE.Vector3(0, 0.205, 0.165),
    new THREE.Vector3(0, 0.268, 0.235),
  ]);
  const neckGeo = trackGeo(new THREE.TubeGeometry(neckCurve, 16, 0.068, 12, false));
  addMesh(headPivot, neckGeo, crimsonMat);

  const throatCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.035, 0.005),
    new THREE.Vector3(0, 0.07, 0.115),
    new THREE.Vector3(0, 0.19, 0.195),
    new THREE.Vector3(0, 0.245, 0.25),
  ]);
  const throatGeo = trackGeo(new THREE.TubeGeometry(throatCurve, 14, 0.048, 10, false));
  addMesh(headPivot, throatGeo, breastMat);

  // Radial neck ruff hackle feathers
  const hackleGeo = trackGeo(new THREE.ConeGeometry(0.032, 0.14, 8));
  for (let i = 0; i < 7; i++) {
    const angle = ((i - 3) / 3) * 1.15;
    addMesh(
      headPivot,
      hackleGeo,
      i % 2 === 0 ? goldMat : orangeMat,
      Math.sin(angle) * 0.072,
      0.035 + Math.cos(angle) * 0.04,
      0.04 + Math.cos(angle) * 0.03,
      -Math.PI * 0.62,
      -angle * 0.55,
      0
    );
  }

  // Sculpted noble raptor skull
  const headGeo = trackGeo(new THREE.SphereGeometry(0.096, 18, 14));
  addMesh(headPivot, headGeo, crimsonMat, 0, 0.278, 0.268, 0, 0, 0, 0.88, 0.88, 1.2);

  // Fierce brow ridges, cheek plumes & radiant golden eyes
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.022, 12, 10));
  const cheekPlumeGeo = trackGeo(new THREE.ConeGeometry(0.024, 0.135, 8));
  for (const side of [1, -1] as const) {
    // Brow ridge
    addMesh(headPivot, unitSphereGeo, goldMat, side * 0.056, 0.314, 0.305, 0.15, side * 0.24, -side * 0.18, 0.024, 0.015, 0.055);
    // Swept cheek plume
    addMesh(headPivot, cheekPlumeGeo, orangeMat, side * 0.072, 0.245, 0.24, -Math.PI * 0.52, -side * 0.35, 0);
    // Radiant emissive eye
    addMesh(headPivot, eyeGeo, flameTipMat, side * 0.068, 0.292, 0.318, 0, 0, 0, 0.85, 0.95, 1.0, false);
  }

  // Golden cere & hooked obsidian raptor beak
  addMesh(headPivot, unitSphereGeo, goldMat, 0, 0.272, 0.365, 0.1, 0, 0, 0.036, 0.024, 0.028);
  const upperBeakGeo = trackGeo(new THREE.ConeGeometry(0.036, 0.145, 10));
  const hookBeakGeo = trackGeo(new THREE.ConeGeometry(0.018, 0.068, 8));
  const lowerBeakGeo = trackGeo(new THREE.ConeGeometry(0.024, 0.095, 8));
  addMesh(headPivot, upperBeakGeo, obsidianMat, 0, 0.262, 0.42, Math.PI * 0.55, 0, 0);
  addMesh(headPivot, hookBeakGeo, obsidianMat, 0, 0.234, 0.484, Math.PI * 0.84, 0, 0);
  addMesh(headPivot, lowerBeakGeo, obsidianMat, 0, 0.242, 0.408, Math.PI * 0.5, 0, 0);

  // Curved Golden Crest (3 sweeping curved crest plumes arcing gracefully from the crown)
  const centerCrestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.34, 0.25),
    new THREE.Vector3(0, 0.445, 0.14),
    new THREE.Vector3(0, 0.475, -0.02),
    new THREE.Vector3(0, 0.425, -0.17),
  ]);
  const centerCrestGeo = trackGeo(new THREE.TubeGeometry(centerCrestCurve, 14, 0.015, 8, false));
  addMesh(headPivot, centerCrestGeo, goldMat);

  const crestFlameTipGeo = createFlameTipGeo(0.14, 0.065, 0.016);
  addMesh(headPivot, crestFlameTipGeo, flameTipMat, 0, 0.425, -0.16, -0.32, 0, 0);

  const sideCrestTipGeo = createFlameTipGeo(0.105, 0.048, 0.012);
  for (const side of [1, -1] as const) {
    const sideCrestCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.032, 0.33, 0.24),
      new THREE.Vector3(side * 0.082, 0.4, 0.12),
      new THREE.Vector3(side * 0.115, 0.38, -0.04),
    ]);
    const sideCrestGeo = trackGeo(new THREE.TubeGeometry(sideCrestCurve, 12, 0.011, 7, false));
    addMesh(headPivot, sideCrestGeo, orangeMat);
    addMesh(headPivot, sideCrestTipGeo, flameTipMat, side * 0.115, 0.38, -0.03, -0.22, -side * 0.28, 0);
  }

  // --- Articulated 2-Segment Sweeping Wings (~3.23 world-unit wingspan) ---
  const innerSparGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.024, 0.57, 10));
  const outerSparGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.011, 0.58, 10));

  const buildWing = (side: 1 | -1) => {
    const innerPivot = new THREE.Group();
    innerPivot.position.set(side * 0.13, 0.062, 0.085);
    torsoGroup.add(innerPivot);

    // Inner leading wing spar
    addMesh(innerPivot, innerSparGeo, crimsonMat, side * 0.285, 0.004, 0.01, 0, 0, Math.PI / 2);

    // Sculpted upper covert feathers (crimson & molten amber-orange)
    const covertGeo = createWingFeatherGeo(0.35, 0.115, 0.016, 0.14, side);
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      addMesh(
        innerPivot,
        covertGeo,
        i < 2 ? crimsonMat : orangeMat,
        side * (0.05 + t * 0.34),
        0.022 - t * 0.005,
        -0.02 - t * 0.01,
        0,
        -side * (1.28 - t * 0.16),
        0
      );
    }

    // Secondary flight feathers (sweeping trailing inner deck)
    const secondaryGeo = createWingFeatherGeo(0.5, 0.13, 0.014, 0.18, side);
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      addMesh(
        innerPivot,
        secondaryGeo,
        i % 2 === 0 ? orangeMat : goldMat,
        side * (0.06 + t * 0.4),
        0.004 - t * 0.004,
        -0.05 - t * 0.015,
        0,
        -side * (1.36 - t * 0.22),
        0
      );
    }

    const outerPivot = new THREE.Group();
    outerPivot.position.set(side * 0.56, 0, -0.01);
    innerPivot.add(outerPivot);

    // Outer swept pinion spar
    addMesh(outerPivot, outerSparGeo, orangeMat, side * 0.275, 0.002, -0.05, 0, -side * 0.18, Math.PI / 2);

    // Wrist covert accent blades
    const wristCovertGeo = createWingFeatherGeo(0.28, 0.09, 0.013, 0.12, side);
    for (let i = 0; i < 3; i++) {
      const t = i / 2;
      addMesh(
        outerPivot,
        wristCovertGeo,
        goldMat,
        side * (0.03 + t * 0.2),
        0.018 - t * 0.004,
        -0.02 - t * 0.025,
        0,
        -side * (0.92 - t * 0.22),
        0
      );
    }

    // 7 Fanned Tapered Primary Feathers (~1.62 half-span -> ~3.23 total wingspan)
    const primaryInnerGeo = createWingFeatherGeo(0.5, 0.11, 0.013, 0.2, side);
    const primaryMidGeo = createWingFeatherGeo(0.58, 0.1, 0.012, 0.22, side);
    const primaryOuterGeo = createWingFeatherGeo(0.64, 0.088, 0.011, 0.22, side);

    const primarySpecs = [
      { x: 0.03, y: 0.002, z: -0.045, yaw: 1.05, geo: primaryInnerGeo, mat: orangeMat },
      { x: 0.1, y: 0.004, z: -0.055, yaw: 0.88, geo: primaryInnerGeo, mat: goldMat },
      { x: 0.17, y: 0.006, z: -0.065, yaw: 0.72, geo: primaryMidGeo, mat: goldMat },
      { x: 0.23, y: 0.008, z: -0.075, yaw: 0.56, geo: primaryMidGeo, mat: flameTipMat },
      { x: 0.27, y: 0.01, z: -0.085, yaw: 0.4, geo: primaryOuterGeo, mat: flameTipMat },
      { x: 0.29, y: 0.012, z: -0.085, yaw: 0.26, geo: primaryOuterGeo, mat: flameTipMat },
      { x: 0.3, y: 0.014, z: -0.075, yaw: 0.14, geo: primaryOuterGeo, mat: flameTipMat },
    ];

    for (let i = 0; i < primarySpecs.length; i++) {
      const p = primarySpecs[i];
      addMesh(
        outerPivot,
        p.geo,
        p.mat,
        side * p.x,
        p.y,
        p.z,
        0,
        -side * p.yaw,
        side * (0.02 * i * 0.3)
      );
    }

    const tipAnchor = new THREE.Object3D();
    tipAnchor.position.set(side * 0.82, 0.02, -0.17);
    outerPivot.add(tipAnchor);

    return { innerPivot, outerPivot, tipAnchor };
  };

  const leftWing = buildWing(1);
  const rightWing = buildWing(-1);

  // --- 5 Flowing Undulating Tail Plumes ---
  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, 0.01, -0.43);
  torsoGroup.add(tailRoot);

  const tailSpecs: Array<{
    yaw: number;
    pitch: number;
    width: number;
    seg1: number;
    seg2: number;
    tipLen: number;
    phase: number;
    hasAnchor?: boolean;
  }> = [
    { yaw: 0, pitch: -0.05, width: 0.15, seg1: 0.48, seg2: 0.44, tipLen: 0.34, phase: 0, hasAnchor: true },
    { yaw: 0.22, pitch: -0.02, width: 0.125, seg1: 0.4, seg2: 0.36, tipLen: 0.28, phase: 0.55 },
    { yaw: -0.22, pitch: -0.02, width: 0.125, seg1: 0.4, seg2: 0.36, tipLen: 0.28, phase: 0.55 },
    { yaw: 0.44, pitch: 0.02, width: 0.105, seg1: 0.32, seg2: 0.28, tipLen: 0.22, phase: 1.1 },
    { yaw: -0.44, pitch: 0.02, width: 0.105, seg1: 0.32, seg2: 0.28, tipLen: 0.22, phase: 1.1 },
  ];

  const tailPlumes: TailPlumeRig[] = [];
  const tailTipAnchor = new THREE.Object3D();

  for (const spec of tailSpecs) {
    const basePivot = new THREE.Group();
    basePivot.rotation.set(spec.pitch, spec.yaw, 0);
    tailRoot.add(basePivot);

    const seg1Geo = createTailPlumeGeo(spec.seg1, spec.width, 0.014);
    addMesh(basePivot, seg1Geo, crimsonMat);

    const midPivot = new THREE.Group();
    midPivot.position.set(0, 0, -spec.seg1 * 0.88);
    basePivot.add(midPivot);

    const seg2Geo = createTailPlumeGeo(spec.seg2, spec.width * 0.86, 0.012);
    addMesh(midPivot, seg2Geo, orangeMat);

    const tipPivot = new THREE.Group();
    tipPivot.position.set(0, 0, -spec.seg2 * 0.88);
    midPivot.add(tipPivot);

    const tipGeo = createFlameTipGeo(spec.tipLen, spec.width * 1.15, 0.011);
    addMesh(tipPivot, tipGeo, flameTipMat);

    if (spec.hasAnchor) {
      tailTipAnchor.position.set(0, 0, -spec.tipLen * 0.88);
      tipPivot.add(tailTipAnchor);
    }

    tailPlumes.push({
      basePivot,
      midPivot,
      tipPivot,
      phaseOffset: spec.phase,
      basePitch: spec.pitch,
    });
  }

  // --- Pre-allocated Pool of 20 Glowing Golden Ember Sparks (Zero per-frame allocations) ---
  const emberGeo = trackGeo(new THREE.OctahedronGeometry(0.055, 0));
  const embers: EmberSpark[] = [];
  for (let i = 0; i < EMBER_COUNT; i++) {
    const mat = i % 3 === 0 ? emberFlameMat : emberGoldMat;
    const mesh = new THREE.Mesh(emberGeo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.raycast = NOOP_RAYCAST;
    group.add(mesh);

    // 50% tail sparks, 25% left wingtip sparks, 25% right wingtip sparks
    const emitterIndex = i % 4 === 1 ? 1 : i % 4 === 3 ? 2 : 0;
    const maxAge = 0.92 + (i % 5) * 0.16;
    embers.push({
      mesh,
      emitterIndex,
      vx: 0,
      vy: -0.35,
      vz: 0,
      rx: 1.8 + (i % 3) * 0.65,
      ry: 2.2 - (i % 4) * 0.35,
      age: (i / EMBER_COUNT) * maxAge,
      maxAge,
      baseScale: 0.72 + (i % 4) * 0.18,
    });
  }

  // Pre-allocated scratch buffers for zero-allocation update()
  const _invGroupMatrix = new THREE.Matrix4();
  const _tailPos = new THREE.Vector3();
  const _leftTipPos = new THREE.Vector3();
  const _rightTipPos = new THREE.Vector3();

  let lcgState = 0x72c9b41d;
  const nextRand = (): number => {
    lcgState = (Math.imul(lcgState, 1664525) + 1013904223) >>> 0;
    return lcgState / 4294967296;
  };

  const applyFlightPose = (
    theta: number,
    yPos: number,
    verticalBobPhase: number,
    flapPhase: number,
    staticPose: boolean
  ): void => {
    const px = Math.cos(theta) * ORBIT_RX;
    const pz = Math.sin(theta) * ORBIT_RZ;
    const vx = -Math.sin(theta) * ORBIT_RX * ORBIT_SPEED;
    const vz = Math.cos(theta) * ORBIT_RZ * ORBIT_SPEED;

    const yaw = Math.atan2(vx, vz);
    const pitch = staticPose ? -0.06 : -Math.cos(verticalBobPhase) * 0.2;
    const bankRoll = staticPose ? 0.16 : 0.26 + Math.sin(flapPhase) * 0.035;

    phoenixRig.position.set(px, yPos, pz);
    phoenixRig.rotation.set(pitch, yaw, bankRoll);

    if (staticPose) {
      torsoGroup.position.y = 0;
      headPivot.rotation.set(0.05, 0, 0);
      leftWing.innerPivot.rotation.z = 0.2;
      leftWing.outerPivot.rotation.z = -0.12;
      rightWing.innerPivot.rotation.z = -0.2;
      rightWing.outerPivot.rotation.z = 0.12;

      for (let i = 0; i < tailPlumes.length; i++) {
        const plume = tailPlumes[i];
        plume.basePivot.rotation.x = plume.basePitch - 0.04;
        plume.midPivot.rotation.x = -0.06;
        plume.tipPivot.rotation.x = 0.05;
      }
    } else {
      const innerFlap = Math.sin(flapPhase) * 0.42 + 0.08;
      const outerFlap = Math.sin(flapPhase - 0.72) * 0.5;

      // Subtle body counter-heave opposite wing downstroke
      torsoGroup.position.y = -Math.sin(flapPhase) * 0.045;
      headPivot.rotation.set(Math.sin(flapPhase - 0.35) * 0.055, 0, 0);

      leftWing.innerPivot.rotation.z = innerFlap;
      leftWing.outerPivot.rotation.z = outerFlap;
      rightWing.innerPivot.rotation.z = -innerFlap;
      rightWing.outerPivot.rotation.z = -outerFlap;

      for (let i = 0; i < tailPlumes.length; i++) {
        const plume = tailPlumes[i];
        const wave1 = Math.sin(flapPhase - 0.45 - plume.phaseOffset) * 0.13;
        const wave2 = Math.sin(flapPhase - 1.15 - plume.phaseOffset) * 0.17;
        const wave3 = Math.sin(flapPhase - 1.85 - plume.phaseOffset) * 0.22;
        plume.basePivot.rotation.x = plume.basePitch + wave1;
        plume.midPivot.rotation.x = wave2;
        plume.tipPivot.rotation.x = wave3;
      }
    }
  };

  const getEmitterPos = (emitterIndex: number): THREE.Vector3 => {
    if (emitterIndex === 1) return _leftTipPos;
    if (emitterIndex === 2) return _rightTipPos;
    return _tailPos;
  };

  const syncEmitterAnchors = (): void => {
    group.updateMatrixWorld(true);
    _invGroupMatrix.copy(group.matrixWorld).invert();

    tailTipAnchor.getWorldPosition(_tailPos).applyMatrix4(_invGroupMatrix);
    leftWing.tipAnchor.getWorldPosition(_leftTipPos).applyMatrix4(_invGroupMatrix);
    rightWing.tipAnchor.getWorldPosition(_rightTipPos).applyMatrix4(_invGroupMatrix);
  };

  const respawnEmber = (
    ember: EmberSpark,
    driftDirX: number,
    driftDirZ: number,
    initialAge: number
  ): void => {
    const src = getEmitterPos(ember.emitterIndex);
    const spread = 0.07;
    ember.mesh.position.set(
      src.x + (nextRand() - 0.5) * spread,
      src.y + (nextRand() - 0.5) * spread,
      src.z + (nextRand() - 0.5) * spread
    );
    ember.vx = driftDirX * (0.24 + nextRand() * 0.32) + (nextRand() - 0.5) * 0.28;
    ember.vy = -(0.28 + nextRand() * 0.34);
    ember.vz = driftDirZ * (0.24 + nextRand() * 0.32) + (nextRand() - 0.5) * 0.28;
    ember.age = initialAge;
  };

  // Seed initial pose & ember wake cleanly on construction
  applyFlightPose(0, BASE_HEIGHT, 0, 0, false);
  syncEmitterAnchors();
  for (let i = 0; i < embers.length; i++) {
    const e = embers[i];
    const progress = e.age / e.maxAge;
    respawnEmber(e, 1, -0.3, e.age);
    e.mesh.position.x += e.vx * e.age;
    e.mesh.position.y += e.vy * e.age;
    e.mesh.position.z += e.vz * e.age;
    e.mesh.scale.setScalar(Math.max(0.001, e.baseScale * (1 - progress)));
  }

  let prevReducedMotion = false;

  const update = (elapsed: number, dt: number, reducedMotion: boolean): void => {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);

    if (reducedMotion) {
      applyFlightPose(REDUCED_MOTION_THETA, BASE_HEIGHT, 0, 0, true);
      if (!prevReducedMotion) {
        syncEmitterAnchors();
        for (let i = 0; i < embers.length; i++) {
          const e = embers[i];
          const progress = (i + 0.5) / embers.length;
          e.age = progress * e.maxAge;
          const src = getEmitterPos(e.emitterIndex);
          e.mesh.position.set(
            src.x + progress * 0.42 * Math.cos(REDUCED_MOTION_THETA),
            src.y - progress * 0.42,
            src.z + progress * 0.42 * Math.sin(REDUCED_MOTION_THETA)
          );
          e.mesh.scale.setScalar(Math.max(0.001, e.baseScale * (1 - progress)));
        }
      }
      prevReducedMotion = true;
      return;
    }

    prevReducedMotion = false;

    const theta = elapsed * ORBIT_SPEED;
    const bobPhase = elapsed * BOB_FREQ;
    const yPos = BASE_HEIGHT + Math.sin(bobPhase) * BOB_AMPLITUDE;
    const flapPhase = elapsed * FLAP_FREQ;

    applyFlightPose(theta, yPos, bobPhase, flapPhase, false);
    syncEmitterAnchors();

    const outwardX = Math.cos(theta);
    const outwardZ = Math.sin(theta);

    for (let i = 0; i < embers.length; i++) {
      const e = embers[i];
      e.age += safeDt;
      if (e.age >= e.maxAge) {
        respawnEmber(e, outwardX, outwardZ, e.age % e.maxAge);
      } else {
        e.mesh.position.x += e.vx * safeDt;
        e.mesh.position.y += e.vy * safeDt;
        e.mesh.position.z += e.vz * safeDt;
      }

      e.mesh.rotation.x += e.rx * safeDt;
      e.mesh.rotation.y += e.ry * safeDt;

      const lifeT = e.age / e.maxAge;
      const scale = Math.max(0.001, e.baseScale * (1 - lifeT * lifeT));
      e.mesh.scale.setScalar(scale);
    }
  };

  const dispose = (): void => {
    group.removeFromParent();
    for (let i = 0; i < geometries.length; i++) {
      geometries[i].dispose();
    }
    for (let i = 0; i < materials.length; i++) {
      materials[i].dispose();
    }
  };

  return {
    group,
    update,
    dispose,
  };
}
