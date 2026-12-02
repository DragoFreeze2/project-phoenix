import * as THREE from 'three';

export interface MinecraftPhoenixMobHandle {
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

interface EmberParticle {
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

const ORBIT_RX = 3.9;
const ORBIT_RZ = 3.7;
const ORBIT_SPEED = 0.52;
const BASE_HEIGHT = 7.4;
const BOB_AMPLITUDE = 0.45;
const BOB_FREQ = 1.1;
const FLAP_FREQ = 4.3;
const REDUCED_MOTION_THETA = 0.65;
const EMBER_COUNT = 18;

export function createMinecraftPhoenixMob(voxelSize: number): MinecraftPhoenixMobHandle {
  const s = voxelSize > 0 ? voxelSize : 0.45;

  const group = new THREE.Group();
  group.name = 'MinecraftPhoenixMob';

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

  // Fiery Minecraft Phoenix palette (MeshLambertMaterial, subtle emissives, zero PointLights)
  const crimsonMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xc82818,
    })
  );
  const orangeMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xff6a1a,
      emissive: 0x3b1200,
      emissiveIntensity: 0.35,
    })
  );
  const goldMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xffc83b,
      emissive: 0x7c3b00,
      emissiveIntensity: 0.48,
    })
  );
  const breastMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xffe28a,
      emissive: 0x4b2600,
      emissiveIntensity: 0.25,
    })
  );
  const charcoalMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0x261d1a,
    })
  );
  const eyeMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xfff2a6,
      emissive: 0xffd24d,
      emissiveIntensity: 1.4,
    })
  );
  const wingtipGlowMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xffd95a,
      emissive: 0xff8c1a,
      emissiveIntensity: 1.15,
    })
  );
  const emberOrangeMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xff9a2e,
      emissive: 0xff6a1a,
      emissiveIntensity: 1.3,
    })
  );
  const emberGoldMat = trackMat(
    new THREE.MeshLambertMaterial({
      color: 0xffd95a,
      emissive: 0xffb830,
      emissiveIntensity: 1.45,
    })
  );

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    castShadow = true
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    if (rx !== 0 || ry !== 0 || rz !== 0) {
      mesh.rotation.set(rx, ry, rz);
    }
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    mesh.raycast = NOOP_RAYCAST;
    parent.add(mesh);
    return mesh;
  };

  // Root rig positioned along the flight path; local +Z is forward, +Y is up, +X is left wing
  const phoenixRig = new THREE.Group();
  phoenixRig.rotation.order = 'YXZ';
  group.add(phoenixRig);

  const torsoGroup = new THREE.Group();
  phoenixRig.add(torsoGroup);

  // --- Torso & Warm Cream-Gold Breast ---
  addBox(torsoGroup, 0.96 * s, 0.62 * s, 1.56 * s, crimsonMat, 0, 0.14 * s, 0);
  addBox(torsoGroup, 0.42 * s, 0.18 * s, 1.18 * s, orangeMat, 0, 0.5 * s, -0.08 * s);
  addBox(torsoGroup, 0.26 * s, 0.15 * s, 0.56 * s, goldMat, 0, 0.59 * s, -0.24 * s);
  addBox(torsoGroup, 1.06 * s, 0.34 * s, 1.32 * s, orangeMat, 0, 0.02 * s, 0.06 * s);
  addBox(torsoGroup, 0.84 * s, 0.54 * s, 1.34 * s, breastMat, 0, -0.18 * s, 0.18 * s);
  addBox(torsoGroup, 0.46 * s, 0.24 * s, 1.02 * s, goldMat, 0, -0.44 * s, 0.26 * s);
  addBox(torsoGroup, 0.72 * s, 0.44 * s, 0.42 * s, crimsonMat, 0, 0.06 * s, -0.84 * s);

  // Shoulder mantle plumage (left +X, right -X)
  for (const side of [1, -1] as const) {
    addBox(torsoGroup, 0.34 * s, 0.38 * s, 0.72 * s, crimsonMat, side * 0.54 * s, 0.18 * s, 0.22 * s);
    addBox(torsoGroup, 0.28 * s, 0.14 * s, 0.54 * s, goldMat, side * 0.56 * s, 0.41 * s, 0.2 * s);
  }

  // --- Tucked Talons Underneath ---
  for (const side of [1, -1] as const) {
    // Feathered thigh
    addBox(torsoGroup, 0.24 * s, 0.28 * s, 0.36 * s, crimsonMat, side * 0.28 * s, -0.44 * s, -0.22 * s, 0.35);
    // Tarsus leg
    addBox(torsoGroup, 0.14 * s, 0.16 * s, 0.38 * s, charcoalMat, side * 0.28 * s, -0.56 * s, -0.42 * s, -0.25);
    // 3-toed tucked claws
    addBox(torsoGroup, 0.08 * s, 0.1 * s, 0.26 * s, charcoalMat, side * 0.28 * s, -0.62 * s, -0.64 * s, 0.45);
    addBox(torsoGroup, 0.07 * s, 0.09 * s, 0.2 * s, charcoalMat, side * 0.2 * s, -0.61 * s, -0.6 * s, 0.45, 0.12 * side);
    addBox(torsoGroup, 0.07 * s, 0.09 * s, 0.2 * s, charcoalMat, side * 0.36 * s, -0.61 * s, -0.6 * s, 0.45, -0.12 * side);
  }

  // --- Neck, Head, Hooked Beak, Eyes & 3-Feather Crown Crest ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.22 * s, 0.76 * s);
  torsoGroup.add(headPivot);

  addBox(headPivot, 0.56 * s, 0.68 * s, 0.54 * s, crimsonMat, 0, 0.26 * s, 0.18 * s, 0.22);
  addBox(headPivot, 0.44 * s, 0.54 * s, 0.26 * s, breastMat, 0, 0.2 * s, 0.36 * s, 0.22);
  addBox(headPivot, 0.64 * s, 0.18 * s, 0.58 * s, goldMat, 0, 0.08 * s, 0.14 * s);

  // Blocky head
  addBox(headPivot, 0.76 * s, 0.7 * s, 0.8 * s, crimsonMat, 0, 0.68 * s, 0.42 * s);
  addBox(headPivot, 0.8 * s, 0.14 * s, 0.36 * s, orangeMat, 0, 0.86 * s, 0.66 * s);

  for (const side of [1, -1] as const) {
    // Cheek tufts
    addBox(headPivot, 0.1 * s, 0.34 * s, 0.52 * s, orangeMat, side * 0.39 * s, 0.58 * s, 0.38 * s);
    // Bright emissive golden eyes
    addBox(headPivot, 0.1 * s, 0.18 * s, 0.2 * s, eyeMat, side * 0.37 * s, 0.72 * s, 0.64 * s, 0, 0, 0, false);
  }

  // Hooked beak
  addBox(headPivot, 0.32 * s, 0.22 * s, 0.44 * s, charcoalMat, 0, 0.64 * s, 0.96 * s);
  addBox(headPivot, 0.24 * s, 0.24 * s, 0.16 * s, charcoalMat, 0, 0.5 * s, 1.14 * s);
  addBox(headPivot, 0.24 * s, 0.12 * s, 0.3 * s, charcoalMat, 0, 0.5 * s, 0.88 * s);

  // 3-feather crown crest
  addBox(headPivot, 0.16 * s, 0.42 * s, 0.2 * s, orangeMat, 0, 1.12 * s, 0.26 * s, -0.52);
  addBox(headPivot, 0.14 * s, 0.32 * s, 0.16 * s, wingtipGlowMat, 0, 1.38 * s, 0.06 * s, -0.68);
  for (const side of [1, -1] as const) {
    addBox(headPivot, 0.13 * s, 0.34 * s, 0.16 * s, goldMat, side * 0.22 * s, 1.06 * s, 0.22 * s, -0.58, 0, -side * 0.28);
    addBox(
      headPivot,
      0.11 * s,
      0.22 * s,
      0.14 * s,
      wingtipGlowMat,
      side * 0.31 * s,
      1.24 * s,
      0.04 * s,
      -0.72,
      0,
      -side * 0.34
    );
  }

  // --- Articulated Left & Right Wings (inner + outer pivots for lagged flapping) ---
  const buildWing = (side: 1 | -1) => {
    const innerPivot = new THREE.Group();
    innerPivot.position.set(side * 0.48 * s, 0.2 * s, 0.22 * s);
    torsoGroup.add(innerPivot);

    // Inner wing leading spar & secondary feather deck
    addBox(innerPivot, 1.7 * s, 0.22 * s, 0.56 * s, crimsonMat, side * 0.85 * s, 0, 0);
    addBox(innerPivot, 1.56 * s, 0.16 * s, 0.62 * s, orangeMat, side * 0.8 * s, -0.02 * s, -0.42 * s);
    addBox(innerPivot, 0.75 * s, 0.12 * s, 0.44 * s, goldMat, side * 0.46 * s, -0.04 * s, -0.82 * s);
    addBox(innerPivot, 0.82 * s, 0.12 * s, 0.5 * s, goldMat, side * 1.2 * s, -0.04 * s, -0.86 * s);

    const outerPivot = new THREE.Group();
    outerPivot.position.set(side * 1.68 * s, 0, -0.04 * s);
    innerPivot.add(outerPivot);

    // Outer wing spar, primary deck & stepped glowing pinions (~3.70 world unit total span at s=0.45)
    addBox(outerPivot, 1.52 * s, 0.18 * s, 0.44 * s, orangeMat, side * 0.76 * s, 0, -0.04 * s);
    addBox(outerPivot, 1.36 * s, 0.14 * s, 0.52 * s, goldMat, side * 0.68 * s, -0.02 * s, -0.42 * s);
    addBox(outerPivot, 0.56 * s, 0.11 * s, 0.56 * s, goldMat, side * 0.44 * s, -0.03 * s, -0.82 * s);
    addBox(outerPivot, 0.62 * s, 0.11 * s, 0.48 * s, wingtipGlowMat, side * 1.02 * s, -0.02 * s, -0.72 * s);
    addBox(outerPivot, 0.58 * s, 0.12 * s, 0.32 * s, wingtipGlowMat, side * 1.66 * s, 0.02 * s, -0.18 * s);

    const tipAnchor = new THREE.Object3D();
    tipAnchor.position.set(side * 1.92 * s, 0.02 * s, -0.24 * s);
    outerPivot.add(tipAnchor);

    return { innerPivot, outerPivot, tipAnchor };
  };

  const leftWing = buildWing(1);
  const rightWing = buildWing(-1);

  // --- Sweeping Layered Tail Feathers (5 undulating blocky plumes) ---
  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, 0.06 * s, -0.92 * s);
  torsoGroup.add(tailRoot);

  const tailSpecs: Array<{
    yaw: number;
    pitch: number;
    width: number;
    seg1: number;
    seg2: number;
    tip: number;
    phase: number;
    hasAnchor?: boolean;
  }> = [
    { yaw: 0, pitch: -0.06, width: 0.28 * s, seg1: 1.05 * s, seg2: 0.95 * s, tip: 0.55 * s, phase: 0, hasAnchor: true },
    { yaw: 0.26, pitch: -0.02, width: 0.24 * s, seg1: 0.85 * s, seg2: 0.78 * s, tip: 0.46 * s, phase: 0.55 },
    { yaw: -0.26, pitch: -0.02, width: 0.24 * s, seg1: 0.85 * s, seg2: 0.78 * s, tip: 0.46 * s, phase: 0.55 },
    { yaw: 0.52, pitch: 0.03, width: 0.2 * s, seg1: 0.68 * s, seg2: 0.62 * s, tip: 0.38 * s, phase: 1.1 },
    { yaw: -0.52, pitch: 0.03, width: 0.2 * s, seg1: 0.68 * s, seg2: 0.62 * s, tip: 0.38 * s, phase: 1.1 },
  ];

  const tailPlumes: TailPlumeRig[] = [];
  const tailTipAnchor = new THREE.Object3D();

  for (const spec of tailSpecs) {
    const basePivot = new THREE.Group();
    basePivot.rotation.set(spec.pitch, spec.yaw, 0);
    tailRoot.add(basePivot);

    addBox(basePivot, spec.width, 0.11 * s, spec.seg1, crimsonMat, 0, 0, -spec.seg1 * 0.5);

    const midPivot = new THREE.Group();
    midPivot.position.set(0, 0, -spec.seg1 * 0.92);
    basePivot.add(midPivot);

    addBox(midPivot, spec.width * 0.9, 0.1 * s, spec.seg2, orangeMat, 0, 0, -spec.seg2 * 0.5);

    const tipPivot = new THREE.Group();
    tipPivot.position.set(0, 0, -spec.seg2 * 0.92);
    midPivot.add(tipPivot);

    addBox(tipPivot, spec.width * 1.15, 0.1 * s, spec.tip, wingtipGlowMat, 0, 0, -spec.tip * 0.5);

    if (spec.hasAnchor) {
      tailTipAnchor.position.set(0, 0, -spec.tip * 0.9);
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

  // --- Trailing Fiery Ember Particle Pool (18 pre-allocated tiny cubes, zero per-frame allocations) ---
  const emberGeo = trackGeo(new THREE.BoxGeometry(0.11 * s, 0.11 * s, 0.11 * s));
  const embers: EmberParticle[] = [];
  for (let i = 0; i < EMBER_COUNT; i++) {
    const mat = i % 2 === 0 ? emberOrangeMat : emberGoldMat;
    const mesh = new THREE.Mesh(emberGeo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.raycast = NOOP_RAYCAST;
    group.add(mesh);

    // Distribute emitters: heavy tail trail + periodic wingtip sparks
    const emitterIndex = i % 3 === 0 ? 0 : i % 3 === 1 ? (i % 2 === 0 ? 1 : 0) : i % 2 === 1 ? 2 : 0;
    const maxAge = 0.9 + (i % 5) * 0.16;
    embers.push({
      mesh,
      emitterIndex,
      vx: 0,
      vy: -0.45,
      vz: 0,
      rx: 1.6 + (i % 3) * 0.7,
      ry: 2.1 - (i % 4) * 0.4,
      age: (i / EMBER_COUNT) * maxAge,
      maxAge,
      baseScale: 0.78 + (i % 4) * 0.2,
    });
  }

  // Pre-allocated scratch buffers for zero-allocation update()
  const _invGroupMatrix = new THREE.Matrix4();
  const _tailPos = new THREE.Vector3();
  const _leftTipPos = new THREE.Vector3();
  const _rightTipPos = new THREE.Vector3();

  let lcgState = 0x51a3f29d;
  const nextRand = (): number => {
    lcgState = (Math.imul(lcgState, 1664525) + 1013904223) >>> 0;
    return lcgState / 4294967296;
  };

  const applyFlightPose = (theta: number, yPos: number, verticalBobPhase: number, flapPhase: number, staticPose: boolean): void => {
    const px = Math.cos(theta) * ORBIT_RX;
    const pz = Math.sin(theta) * ORBIT_RZ;
    const vx = -Math.sin(theta) * ORBIT_RX * ORBIT_SPEED;
    const vz = Math.cos(theta) * ORBIT_RZ * ORBIT_SPEED;

    const yaw = Math.atan2(vx, vz);
    const pitch = staticPose ? -0.05 : -Math.cos(verticalBobPhase) * 0.18;
    const bankRoll = staticPose ? 0.14 : 0.24 + Math.sin(flapPhase) * 0.035;

    phoenixRig.position.set(px, yPos, pz);
    phoenixRig.rotation.set(pitch, yaw, bankRoll);

    if (staticPose) {
      torsoGroup.position.y = 0;
      headPivot.rotation.set(0.06, 0, 0);
      leftWing.innerPivot.rotation.z = 0.22;
      leftWing.outerPivot.rotation.z = -0.14;
      rightWing.innerPivot.rotation.z = -0.22;
      rightWing.outerPivot.rotation.z = 0.14;

      for (let i = 0; i < tailPlumes.length; i++) {
        const plume = tailPlumes[i];
        plume.basePivot.rotation.x = plume.basePitch - 0.04;
        plume.midPivot.rotation.x = -0.06;
        plume.tipPivot.rotation.x = 0.05;
      }
    } else {
      const innerFlap = Math.sin(flapPhase) * 0.44 + 0.08;
      const outerFlap = Math.sin(flapPhase - 0.72) * 0.52;

      // Subtle body counter-heave opposite the wing downstroke
      torsoGroup.position.y = -Math.sin(flapPhase) * 0.11 * s;
      headPivot.rotation.set(Math.sin(flapPhase - 0.35) * 0.05, 0, 0);

      leftWing.innerPivot.rotation.z = innerFlap;
      leftWing.outerPivot.rotation.z = outerFlap;
      rightWing.innerPivot.rotation.z = -innerFlap;
      rightWing.outerPivot.rotation.z = -outerFlap;

      for (let i = 0; i < tailPlumes.length; i++) {
        const plume = tailPlumes[i];
        const wave1 = Math.sin(flapPhase - 0.45 - plume.phaseOffset) * 0.13;
        const wave2 = Math.sin(flapPhase - 1.15 - plume.phaseOffset) * 0.16;
        const wave3 = Math.sin(flapPhase - 1.85 - plume.phaseOffset) * 0.2;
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

  const respawnEmber = (ember: EmberParticle, driftDirX: number, driftDirZ: number, initialAge: number): void => {
    const src = getEmitterPos(ember.emitterIndex);
    const spread = 0.14 * s;
    ember.mesh.position.set(
      src.x + (nextRand() - 0.5) * spread,
      src.y + (nextRand() - 0.5) * spread,
      src.z + (nextRand() - 0.5) * spread
    );
    ember.vx = driftDirX * (0.28 + nextRand() * 0.35) + (nextRand() - 0.5) * 0.32;
    ember.vy = -(0.34 + nextRand() * 0.36);
    ember.vz = driftDirZ * (0.28 + nextRand() * 0.35) + (nextRand() - 0.5) * 0.32;
    ember.age = initialAge;
  };

  // Seed initial pose & static ember trail cleanly on construction
  applyFlightPose(0, BASE_HEIGHT, 0, 0, false);
  syncEmitterAnchors();
  for (let i = 0; i < embers.length; i++) {
    const e = embers[i];
    const progress = e.age / e.maxAge;
    respawnEmber(e, 1, -0.35, e.age);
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
          // Calm static trailing embers behind the hovered Phoenix
          e.mesh.position.set(
            src.x + progress * 0.45 * Math.cos(REDUCED_MOTION_THETA),
            src.y - progress * 0.45,
            src.z + progress * 0.45 * Math.sin(REDUCED_MOTION_THETA)
          );
          e.mesh.scale.setScalar(Math.max(0.001, e.baseScale * (1 - progress)));
        }
      }
      prevReducedMotion = true;
      return;
    }

    prevReducedMotion = false;

    const theta = elapsed * ORBIT_SPEED;
    const yPos = BASE_HEIGHT + Math.sin(elapsed * BOB_FREQ) * BOB_AMPLITUDE;
    const flapPhase = elapsed * FLAP_FREQ;

    applyFlightPose(theta, yPos, elapsed * BOB_FREQ, flapPhase, false);
    syncEmitterAnchors();

    // Outward radial + slightly trailing direction for newly spawned embers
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
