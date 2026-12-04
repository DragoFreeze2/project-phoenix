import * as THREE from 'three';

export interface CitadelPhoenixHandle {
  group: THREE.Group;
  update: (elapsed: number, dt: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

interface TailPlumeRig {
  basePivot: THREE.Group;
  midPivot: THREE.Group;
  lowerPivot: THREE.Group;
  tipPivot: THREE.Group;
  phaseOffset: number;
  basePitch: number;
  baseYaw: number;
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
const EMBER_COUNT = 28;

export function createCitadelPhoenix(): CitadelPhoenixHandle {
  const group = new THREE.Group();
  group.name = 'CitadelPhoenix';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };

  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  const trackTex = <T extends THREE.Texture>(tex: T): T => {
    textures.push(tex);
    return tex;
  };

  // Sculpted Classic Citadel Phoenix Palette (crimson -> flame-orange -> molten-gold gradation)
  const crimsonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.4,
      metalness: 0.16,
      emissive: 0x450a0a,
      emissiveIntensity: 0.22,
    })
  );

  const deepCrimsonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      roughness: 0.44,
      metalness: 0.14,
      emissive: 0x380606,
      emissiveIntensity: 0.16,
    })
  );

  const orangeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.34,
      metalness: 0.18,
      emissive: 0x8a300f,
      emissiveIntensity: 0.36,
    })
  );

  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.26,
      metalness: 0.46,
      emissive: 0xa1490a,
      emissiveIntensity: 0.48,
    })
  );

  const breastGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfcd34d,
      roughness: 0.38,
      metalness: 0.22,
      emissive: 0x92400e,
      emissiveIntensity: 0.32,
    })
  );

  const primaryPinionMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfde047,
      roughness: 0.22,
      metalness: 0.24,
      emissive: 0xffa61a,
      emissiveIntensity: 1.45,
    })
  );

  const flameTipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      roughness: 0.2,
      metalness: 0.18,
      emissive: 0xffb326,
      emissiveIntensity: 1.52,
    })
  );

  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      roughness: 0.14,
      metalness: 0.12,
      emissive: 0xffd147,
      emissiveIntensity: 2.2,
    })
  );

  const beakMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x261d17,
      roughness: 0.22,
      metalness: 0.64,
      emissive: 0x2b1906,
      emissiveIntensity: 0.18,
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
      emissiveIntensity: 1.6,
    })
  );

  const emberFlameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfdba74,
      roughness: 0.24,
      metalness: 0.1,
      emissive: 0xff7b1c,
      emissiveIntensity: 1.45,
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
   * Soft radial-gradient aura texture for the phoenix core sprite.
   */
  const createAuraTexture = (): THREE.CanvasTexture => {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const c = size * 0.5;
      const grad = ctx.createRadialGradient(c, c, 2, c, c, c);
      grad.addColorStop(0.0, 'rgba(255, 248, 214, 0.92)');
      grad.addColorStop(0.24, 'rgba(255, 192, 74, 0.56)');
      grad.addColorStop(0.56, 'rgba(255, 108, 24, 0.2)');
      grad.addColorStop(1.0, 'rgba(205, 38, 10, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return trackTex(tex);
  };

  /**
   * Tapered twist-free swept tube along a 3D curve using parallel-transport frames.
   * Ideal for S-curved necks and gracefully arcing crest shafts without Frenet inflection flips.
   */
  const createTaperedTubeGeo = (
    curve: THREE.CatmullRomCurve3,
    tubularSegments: number,
    radialSegments: number,
    radiusStart: number,
    radiusEnd: number,
    widthScale = 1,
    heightScale = 1,
    initialHint = new THREE.Vector3(1, 0, 0)
  ): THREE.BufferGeometry => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const prevNormal = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const binormal = new THREE.Vector3();
    const point = new THREE.Vector3();
    const tangent = new THREE.Vector3();

    for (let i = 0; i <= tubularSegments; i++) {
      const t = i / tubularSegments;
      curve.getPointAt(t, point);
      curve.getTangentAt(t, tangent).normalize();

      if (i === 0) {
        normal.copy(initialHint).addScaledVector(tangent, -initialHint.dot(tangent));
        if (normal.lengthSq() < 1e-6) {
          normal.set(0, 1, 0).addScaledVector(tangent, -tangent.y);
        }
        normal.normalize();
      } else {
        normal.copy(prevNormal).addScaledVector(tangent, -prevNormal.dot(tangent)).normalize();
      }
      prevNormal.copy(normal);
      binormal.crossVectors(tangent, normal).normalize();

      const r = radiusStart + (radiusEnd - radiusStart) * t;
      for (let j = 0; j <= radialSegments; j++) {
        const v = (j / radialSegments) * Math.PI * 2;
        const cx = Math.cos(v) * r * widthScale;
        const cy = Math.sin(v) * r * heightScale;

        positions.push(
          point.x + cx * normal.x + cy * binormal.x,
          point.y + cx * normal.y + cy * binormal.y,
          point.z + cx * normal.z + cy * binormal.z
        );
        uvs.push(j / radialSegments, t);
      }
    }

    const stride = radialSegments + 1;
    for (let i = 0; i < tubularSegments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return trackGeo(geo);
  };

  /**
   * Sculpted overlapping feather scale / mantle plate pointing toward -Z with slight camber.
   */
  const createFeatherPlateGeo = (
    length: number,
    width: number,
    thickness: number,
    archDrop = 0.015
  ): THREE.ExtrudeGeometry => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(width * 0.56, length * 0.18, width * 0.44, length * 0.66, 0, length);
    shape.bezierCurveTo(-width * 0.44, length * 0.66, -width * 0.56, length * 0.18, 0, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: thickness * 0.45,
      bevelSize: width * 0.055,
      bevelSegments: 2,
      curveSegments: 8,
    });
    geo.translate(0, 0, -thickness * 0.5);
    geo.rotateX(-Math.PI / 2);

    if (archDrop !== 0) {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const zNorm = Math.max(0, -pos.getZ(i) / length);
        pos.setY(i, pos.getY(i) - archDrop * zNorm * zNorm);
      }
      geo.computeVertexNormals();
    }
    return trackGeo(geo);
  };

  /**
   * Tapered curved wing feather blade extruded in XZ plane pointing outward along side * X
   * and sweeping backward toward -Z, with optional gentle upward tip curl for primary pinions.
   */
  const createWingFeatherGeo = (
    length: number,
    width: number,
    thickness: number,
    sweepBack: number,
    tipLift: number,
    side: 1 | -1
  ): THREE.ExtrudeGeometry => {
    const raw: Array<[number, number]> = [
      [0, width * 0.16],
      [length * 0.2, width * 0.44],
      [length * 0.52, width * 0.35 - sweepBack * 0.18],
      [length * 0.82, width * 0.14 - sweepBack * 0.58],
      [length, -sweepBack],
      [length * 0.78, -width * 0.28 - sweepBack * 0.62],
      [length * 0.44, -width * 0.48 - sweepBack * 0.22],
      [length * 0.14, -width * 0.36],
      [0, -width * 0.14],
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

    if (tipLift !== 0) {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const spanNorm = Math.max(0, (side * pos.getX(i)) / length);
        pos.setY(i, pos.getY(i) + tipLift * spanNorm * spanNorm);
      }
      geo.computeVertexNormals();
    }
    return trackGeo(geo);
  };

  /**
   * Tapered flowing tail feather segment pointing toward -Z with graceful arch.
   */
  const createTailPlumeGeo = (
    length: number,
    width: number,
    thickness: number,
    camber = 0.02
  ): THREE.ExtrudeGeometry => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(width * 0.52, length * 0.22, width * 0.46, length * 0.72, 0, length);
    shape.bezierCurveTo(-width * 0.46, length * 0.72, -width * 0.52, length * 0.22, 0, 0);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: thickness * 0.42,
      bevelSize: width * 0.05,
      bevelSegments: 2,
      curveSegments: 10,
    });
    geo.translate(0, 0, -thickness * 0.5);
    geo.rotateX(-Math.PI / 2);

    if (camber !== 0) {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const zNorm = Math.max(0, -pos.getZ(i) / length);
        pos.setY(i, pos.getY(i) + camber * Math.sin(zNorm * Math.PI));
      }
      geo.computeVertexNormals();
    }
    return trackGeo(geo);
  };

  /**
   * Sculpted flame-shaped lanceolate plume tip pointing toward -Z.
   */
  const createFlameTipGeo = (
    length: number,
    width: number,
    thickness: number,
    ornateDiamond = false
  ): THREE.ExtrudeGeometry => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    if (ornateDiamond) {
      // Ornate diamond-flame ocellus silhouette with pinched base and sweeping spear tip
      shape.bezierCurveTo(width * 0.34, length * 0.14, width * 0.78, length * 0.34, width * 0.62, length * 0.48);
      shape.bezierCurveTo(width * 0.42, length * 0.64, width * 0.16, length * 0.84, 0, length);
      shape.bezierCurveTo(-width * 0.16, length * 0.84, -width * 0.42, length * 0.64, -width * 0.62, length * 0.48);
      shape.bezierCurveTo(-width * 0.78, length * 0.34, -width * 0.34, length * 0.14, 0, 0);
    } else {
      shape.bezierCurveTo(width * 0.64, length * 0.22, width * 0.36, length * 0.64, 0, length);
      shape.bezierCurveTo(-width * 0.36, length * 0.64, -width * 0.64, length * 0.22, 0, 0);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: thickness * 0.45,
      bevelSize: width * 0.06,
      bevelSegments: 2,
      curveSegments: 10,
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

  // --- 1. Sculpted Aerodynamic Avian Torso (LatheGeometry + Vertex-Sculpted Keel, Zero Basic Spheres!) ---
  const torsoSpline = new THREE.SplineCurve([
    new THREE.Vector2(0.0, -0.52),
    new THREE.Vector2(0.042, -0.49),
    new THREE.Vector2(0.088, -0.39),
    new THREE.Vector2(0.136, -0.25),
    new THREE.Vector2(0.175, -0.09),
    new THREE.Vector2(0.204, 0.07),
    new THREE.Vector2(0.208, 0.19),
    new THREE.Vector2(0.178, 0.28),
    new THREE.Vector2(0.126, 0.34),
    new THREE.Vector2(0.068, 0.375),
    new THREE.Vector2(0.0, 0.39),
  ]);
  const torsoPts = torsoSpline.getPoints(28);
  torsoPts[0].x = 0;
  torsoPts[torsoPts.length - 1].x = 0;

  const torsoGeo = trackGeo(new THREE.LatheGeometry(torsoPts, 24));
  torsoGeo.rotateX(Math.PI / 2);
  {
    const pos = torsoGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      // Broader soaring raptor silhouette + sculpted ventral breast keel & sleek dorsal arch
      const nextX = vx * 1.14;
      let nextY = vy * 0.84;
      if (vy < 0) {
        const keelFactor = Math.max(0, 1 - Math.abs(vx) / 0.14);
        const chestBand = Math.max(0, 1 - Math.abs(vz - 0.08) / 0.34);
        nextY -= 0.032 * keelFactor * chestBand;
      } else {
        nextY *= 0.94;
      }
      pos.setXYZ(i, nextX, nextY, vz);
    }
    torsoGeo.computeVertexNormals();
  }
  addMesh(torsoGroup, torsoGeo, crimsonMat);

  // Sculpted Golden Breast Keel Shield (LatheGeometry sculpted ventral plate hugging the chest)
  const breastSpline = new THREE.SplineCurve([
    new THREE.Vector2(0.0, -0.22),
    new THREE.Vector2(0.055, -0.17),
    new THREE.Vector2(0.115, -0.04),
    new THREE.Vector2(0.138, 0.12),
    new THREE.Vector2(0.116, 0.25),
    new THREE.Vector2(0.068, 0.32),
    new THREE.Vector2(0.0, 0.345),
  ]);
  const breastPts = breastSpline.getPoints(18);
  breastPts[0].x = 0;
  breastPts[breastPts.length - 1].x = 0;
  const breastKeelGeo = trackGeo(new THREE.LatheGeometry(breastPts, 18));
  breastKeelGeo.rotateX(Math.PI / 2);
  addMesh(torsoGroup, breastKeelGeo, breastGoldMat, 0, -0.058, 0.05, -0.1, 0, 0, 1.06, 0.72, 1.0);

  // Overlapping Sculpted Breast Keel Feather Scales (golden -> flame-orange -> crimson belly blend)
  const breastScaleGeo = createFeatherPlateGeo(0.18, 0.11, 0.014, 0.018);
  const breastRows: Array<{ z: number; y: number; pitch: number; mat: THREE.Material; spread: number }> = [
    { z: 0.31, y: -0.05, pitch: -0.44, mat: goldMat, spread: 0.065 },
    { z: 0.21, y: -0.105, pitch: -0.24, mat: breastGoldMat, spread: 0.085 },
    { z: 0.09, y: -0.132, pitch: -0.08, mat: orangeMat, spread: 0.08 },
    { z: -0.04, y: -0.126, pitch: 0.06, mat: crimsonMat, spread: 0.065 },
  ];
  for (const row of breastRows) {
    addMesh(torsoGroup, breastScaleGeo, row.mat, 0, row.y, row.z, row.pitch, 0, 0, 1.08, 1, 1);
    for (const side of [1, -1] as const) {
      addMesh(
        torsoGroup,
        breastScaleGeo,
        row.mat,
        side * row.spread,
        row.y + 0.016,
        row.z - 0.02,
        row.pitch,
        -side * 0.22,
        side * 0.45,
        0.9,
        1,
        0.92
      );
    }
  }

  // Overlapping Dorsal Feather Mantle Plates (crimson -> flame-orange -> molten-gold spine crests)
  const dorsalPlateGeo = createFeatherPlateGeo(0.24, 0.145, 0.016, 0.022);
  const dorsalRows: Array<{ z: number; y: number; pitch: number; mat: THREE.Material; scale: number }> = [
    { z: 0.25, y: 0.128, pitch: 0.22, mat: deepCrimsonMat, scale: 1.02 },
    { z: 0.11, y: 0.148, pitch: 0.1, mat: crimsonMat, scale: 1.08 },
    { z: -0.04, y: 0.142, pitch: 0.02, mat: orangeMat, scale: 1.0 },
    { z: -0.19, y: 0.116, pitch: -0.08, mat: goldMat, scale: 0.9 },
    { z: -0.32, y: 0.076, pitch: -0.14, mat: orangeMat, scale: 0.78 },
  ];
  for (const row of dorsalRows) {
    addMesh(torsoGroup, dorsalPlateGeo, row.mat, 0, row.y, row.z, row.pitch, 0, 0, row.scale, 1, row.scale);
  }

  // Sculpted Shoulder Mantle Plates & Feathered Raptor Thighs + Tucked Obsidian Talons
  const shoulderPlateGeo = createFeatherPlateGeo(0.23, 0.125, 0.015, 0.02);
  const thighSpline = new THREE.SplineCurve([
    new THREE.Vector2(0.0, -0.11),
    new THREE.Vector2(0.042, -0.08),
    new THREE.Vector2(0.062, 0.0),
    new THREE.Vector2(0.048, 0.07),
    new THREE.Vector2(0.0, 0.1),
  ]);
  const thighPts = thighSpline.getPoints(12);
  thighPts[0].x = 0;
  thighPts[thighPts.length - 1].x = 0;
  const thighGeo = trackGeo(new THREE.LatheGeometry(thighPts, 12));
  thighGeo.rotateX(Math.PI / 2);

  const tarsusGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.011, 0.17, 8));
  const clawGeo = trackGeo(new THREE.ConeGeometry(0.011, 0.072, 6));

  for (const side of [1, -1] as const) {
    // Layered shoulder scapular mantle plates blending torso into wing root
    addMesh(
      torsoGroup,
      shoulderPlateGeo,
      deepCrimsonMat,
      side * 0.135,
      0.112,
      0.21,
      0.12,
      side * 0.24,
      -side * 0.24,
      0.95,
      1,
      1
    );
    addMesh(
      torsoGroup,
      shoulderPlateGeo,
      orangeMat,
      side * 0.155,
      0.098,
      0.08,
      0.04,
      side * 0.28,
      -side * 0.26,
      0.86,
      1,
      0.94
    );
    addMesh(
      torsoGroup,
      shoulderPlateGeo,
      goldMat,
      side * 0.138,
      0.085,
      -0.06,
      -0.05,
      side * 0.22,
      -side * 0.2,
      0.78,
      1,
      0.88
    );

    // Sculpted feathered thigh + slender obsidian tarsus + 3 tucked raptor claws
    addMesh(torsoGroup, thighGeo, deepCrimsonMat, side * 0.096, -0.092, -0.08, 0.42, side * 0.08, 0, 0.9, 1.15, 1.0);
    addMesh(torsoGroup, tarsusGeo, obsidianMat, side * 0.096, -0.145, -0.185, 1.18, 0, 0);
    addMesh(torsoGroup, clawGeo, obsidianMat, side * 0.096, -0.174, -0.275, -Math.PI * 0.58, 0, 0);
    addMesh(
      torsoGroup,
      clawGeo,
      obsidianMat,
      side * 0.077,
      -0.17,
      -0.264,
      -Math.PI * 0.56,
      0.22 * side,
      0,
      0.85,
      0.85,
      0.85
    );
    addMesh(
      torsoGroup,
      clawGeo,
      obsidianMat,
      side * 0.115,
      -0.17,
      -0.264,
      -Math.PI * 0.56,
      -0.22 * side,
      0,
      0.85,
      0.85,
      0.85
    );
  }

  // --- 2. Tapered S-Curved Neck, Hackle Collar, Fierce Falcon Head & 5-Plume Crown ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.052, 0.275);
  torsoGroup.add(headPivot);

  // Smoothly tapered S-curved feathered neck emerging seamlessly from the chest
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.03, -0.07),
    new THREE.Vector3(0, 0.065, 0.075),
    new THREE.Vector3(0, 0.185, 0.165),
    new THREE.Vector3(0, 0.265, 0.238),
  ]);
  const neckGeo = createTaperedTubeGeo(neckCurve, 18, 14, 0.112, 0.056, 1.06, 0.96);
  addMesh(headPivot, neckGeo, crimsonMat);

  // Sculpted golden throat band running up the anterior S-curve
  const throatCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.045, -0.01),
    new THREE.Vector3(0, 0.052, 0.112),
    new THREE.Vector3(0, 0.168, 0.195),
    new THREE.Vector3(0, 0.242, 0.256),
  ]);
  const throatGeo = createTaperedTubeGeo(throatCurve, 16, 12, 0.074, 0.036, 1.08, 0.85);
  addMesh(headPivot, throatGeo, breastGoldMat);

  // Flared Collar of Golden & Flame-Orange Neck Hackle Feathers
  const hackleGeo = createFeatherPlateGeo(0.185, 0.072, 0.012, 0.022);
  const hackleCount = 11;
  for (let i = 0; i < hackleCount; i++) {
    const u = (i / (hackleCount - 1)) * 2 - 1; // -1..1 around collar
    const angle = u * 1.48;
    const mat = i % 2 === 0 ? goldMat : orangeMat;
    addMesh(
      headPivot,
      hackleGeo,
      mat,
      Math.sin(angle) * 0.088,
      0.042 + Math.cos(angle) * 0.056,
      0.052 + Math.cos(angle) * 0.034,
      0.34 - Math.cos(angle) * 0.16,
      Math.sin(angle) * 0.72,
      -Math.sin(angle) * 0.55
    );
  }

  // Sculpted Fierce Falcon/Phoenix Cranium (custom LatheGeometry with flattened crown & tapered muzzle)
  const skullSpline = new THREE.SplineCurve([
    new THREE.Vector2(0.0, -0.105),
    new THREE.Vector2(0.052, -0.085),
    new THREE.Vector2(0.084, -0.02),
    new THREE.Vector2(0.082, 0.04),
    new THREE.Vector2(0.062, 0.092),
    new THREE.Vector2(0.036, 0.128),
    new THREE.Vector2(0.0, 0.14),
  ]);
  const skullPts = skullSpline.getPoints(18);
  skullPts[0].x = 0;
  skullPts[skullPts.length - 1].x = 0;
  const skullGeo = trackGeo(new THREE.LatheGeometry(skullPts, 20));
  skullGeo.rotateX(Math.PI / 2);
  {
    const pos = skullGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i) * 0.94;
      let vy = pos.getY(i) * 0.88;
      const vz = pos.getZ(i);
      if (vy > 0.02) {
        // Sleek swept falcon crown plane
        vy *= 0.9;
      }
      if (vy < -0.01 && vz > 0.02) {
        // Tapered Raptor cheek tuck under the eyes
        vx *= 0.88;
      }
      pos.setXYZ(i, vx, vy, vz);
    }
    skullGeo.computeVertexNormals();
  }
  addMesh(headPivot, skullGeo, crimsonMat, 0, 0.278, 0.268);

  // Angular Falcon Supraorbital Brow Ridges, Cheek Plumes & Glowing Molten-Gold Eyes
  const browShape = new THREE.Shape();
  browShape.moveTo(-0.045, 0.008);
  browShape.lineTo(0.038, -0.004);
  browShape.lineTo(0.048, -0.016);
  browShape.lineTo(-0.025, -0.012);
  browShape.closePath();
  const browGeo = trackGeo(
    new THREE.ExtrudeGeometry(browShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
  );
  browGeo.translate(0, 0, -0.011);
  browGeo.rotateY(Math.PI / 2); // length along -Z..+Z, extruded thickness along X

  const eyeGeo = trackGeo(new THREE.OctahedronGeometry(0.021, 1));
  const cheekPlumeGeo = createFeatherPlateGeo(0.14, 0.045, 0.009, 0.014);

  for (const side of [1, -1] as const) {
    // Fierce angular brow ridge angled forward-downward over the eye
    addMesh(
      headPivot,
      browGeo,
      goldMat,
      side * 0.056,
      0.308,
      0.31,
      0.16,
      side * 0.28,
      -side * 0.22
    );

    // Swept flame-orange cheek plume
    addMesh(
      headPivot,
      cheekPlumeGeo,
      orangeMat,
      side * 0.064,
      0.242,
      0.265,
      -0.12,
      side * 0.34,
      -side * 0.14
    );

    // Glowing molten-gold eye (emissive: 0xffd147, emissiveIntensity: 2.2)
    addMesh(
      headPivot,
      eyeGeo,
      eyeMat,
      side * 0.059,
      0.286,
      0.324,
      0.1,
      side * 0.24,
      0,
      0.72,
      0.86,
      1.12,
      false
    );
  }

  // Sculpted Golden Cere & Curved Hooked Dark-Gold/Obsidian Raptor Beak
  const cereSpline = new THREE.SplineCurve([
    new THREE.Vector2(0.0, -0.028),
    new THREE.Vector2(0.036, -0.01),
    new THREE.Vector2(0.032, 0.014),
    new THREE.Vector2(0.0, 0.032),
  ]);
  const cerePts = cereSpline.getPoints(10);
  cerePts[0].x = 0;
  cerePts[cerePts.length - 1].x = 0;
  const cereGeo = trackGeo(new THREE.LatheGeometry(cerePts, 12));
  cereGeo.rotateX(Math.PI / 2);
  addMesh(headPivot, cereGeo, goldMat, 0, 0.272, 0.376, 0.14, 0, 0, 0.94, 0.8, 1.0);

  // Curved hooked upper raptor mandible (side-profile ExtrudeGeometry along X)
  const upperBeakShape = new THREE.Shape();
  upperBeakShape.moveTo(0, 0.024);
  upperBeakShape.bezierCurveTo(0.055, 0.026, 0.105, 0.008, 0.128, -0.044);
  upperBeakShape.bezierCurveTo(0.112, -0.028, 0.095, -0.012, 0.072, -0.008);
  upperBeakShape.lineTo(0, -0.01);
  upperBeakShape.closePath();
  const upperBeakGeo = trackGeo(
    new THREE.ExtrudeGeometry(upperBeakShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 10,
    })
  );
  upperBeakGeo.translate(0, 0, -0.014);
  // Rotate -PI/2 around Y: 2D +X -> +Z (forward), 2D +Y -> +Y (up)
  upperBeakGeo.rotateY(-Math.PI / 2);
  addMesh(headPivot, upperBeakGeo, beakMat, 0, 0.265, 0.382);

  // Fitted lower mandible
  const lowerBeakShape = new THREE.Shape();
  lowerBeakShape.moveTo(0, 0.002);
  lowerBeakShape.lineTo(0.088, -0.004);
  lowerBeakShape.lineTo(0.072, -0.018);
  lowerBeakShape.lineTo(0, -0.022);
  lowerBeakShape.closePath();
  const lowerBeakGeo = trackGeo(
    new THREE.ExtrudeGeometry(lowerBeakShape, {
      depth: 0.02,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
  );
  lowerBeakGeo.translate(0, 0, -0.01);
  lowerBeakGeo.rotateY(-Math.PI / 2);
  addMesh(headPivot, lowerBeakGeo, beakMat, 0, 0.252, 0.378);

  // Dramatic Swept-Back 5-Feather Fiery Crown Crest with Glowing Tips
  const centerCrestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.335, 0.265),
    new THREE.Vector3(0, 0.455, 0.14),
    new THREE.Vector3(0, 0.495, -0.03),
    new THREE.Vector3(0, 0.435, -0.22),
  ]);
  const centerCrestGeo = createTaperedTubeGeo(centerCrestCurve, 16, 8, 0.02, 0.008);
  addMesh(headPivot, centerCrestGeo, goldMat);

  const centerCrestTipGeo = createFlameTipGeo(0.175, 0.072, 0.014, true);
  addMesh(headPivot, centerCrestTipGeo, flameTipMat, 0, 0.435, -0.21, -0.34, 0, 0);

  const midCrestTipGeo = createFlameTipGeo(0.135, 0.056, 0.012);
  const outerCrestTipGeo = createFlameTipGeo(0.115, 0.048, 0.01);
  for (const side of [1, -1] as const) {
    // Plumes 2 & 3: upper-mid arching crest plumes
    const midCrestCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.026, 0.328, 0.258),
      new THREE.Vector3(side * 0.068, 0.422, 0.125),
      new THREE.Vector3(side * 0.105, 0.43, -0.045),
      new THREE.Vector3(side * 0.126, 0.375, -0.175),
    ]);
    const midCrestGeo = createTaperedTubeGeo(midCrestCurve, 14, 7, 0.015, 0.006);
    addMesh(headPivot, midCrestGeo, orangeMat);
    addMesh(
      headPivot,
      midCrestTipGeo,
      flameTipMat,
      side * 0.126,
      0.375,
      -0.165,
      -0.3,
      side * 0.24,
      0
    );

    // Plumes 4 & 5: lower-outer swept ear/crest plumes
    const outerCrestCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.046, 0.312, 0.252),
      new THREE.Vector3(side * 0.102, 0.358, 0.12),
      new THREE.Vector3(side * 0.142, 0.335, -0.055),
    ]);
    const outerCrestGeo = createTaperedTubeGeo(outerCrestCurve, 12, 7, 0.013, 0.005);
    addMesh(headPivot, outerCrestGeo, crimsonMat);
    addMesh(
      headPivot,
      outerCrestTipGeo,
      flameTipMat,
      side * 0.142,
      0.335,
      -0.045,
      -0.18,
      side * 0.36,
      0
    );
  }

  // --- 3. Heroic Layered Wings (~4.31 World-Unit Wingspan, 3 Overlapping Feather Tiers) ---
  const buildWing = (side: 1 | -1) => {
    const innerPivot = new THREE.Group();
    innerPivot.position.set(side * 0.16, 0.066, 0.105);
    torsoGroup.add(innerPivot);

    // Arched inner leading-edge wing spar (TubeGeometry)
    const innerSparCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0.02),
      new THREE.Vector3(side * 0.24, 0.036, 0.042),
      new THREE.Vector3(side * 0.5, 0.038, 0.012),
      new THREE.Vector3(side * 0.72, 0.022, -0.025),
    ]);
    const innerSparGeo = trackGeo(new THREE.TubeGeometry(innerSparCurve, 14, 0.032, 10, false));
    addMesh(innerPivot, innerSparGeo, crimsonMat);

    // Tier 1: Inner Crimson Covert Feathers (6 overlapping upper coverts)
    const covertGeo = createWingFeatherGeo(0.42, 0.14, 0.016, 0.16, 0.0, side);
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      addMesh(
        innerPivot,
        covertGeo,
        i < 4 ? crimsonMat : orangeMat,
        side * (0.04 + t * 0.54),
        0.026 + Math.sin(t * Math.PI) * 0.016,
        0.015 - t * 0.028,
        0.03,
        side * (1.24 - t * 0.24),
        0
      );
    }

    // Tier 2: Mid Flame-Orange Secondary Feathers (7 sweeping inner flight feathers)
    const secondaryGeo = createWingFeatherGeo(0.66, 0.155, 0.014, 0.22, 0.015, side);
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      addMesh(
        innerPivot,
        secondaryGeo,
        i < 5 ? orangeMat : goldMat,
        side * (0.04 + t * 0.58),
        0.008 + Math.sin(t * Math.PI) * 0.012,
        -0.025 - t * 0.03,
        0,
        side * (1.36 - t * 0.3),
        side * 0.02
      );
    }

    // Outer Articulated Wrist Pivot
    const outerPivot = new THREE.Group();
    outerPivot.position.set(side * 0.72, 0.022, -0.025);
    innerPivot.add(outerPivot);

    // Arched outer leading-edge wrist/pinion spar (TubeGeometry)
    const outerSparCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.2, 0.028, -0.025),
      new THREE.Vector3(side * 0.42, 0.026, -0.085),
      new THREE.Vector3(side * 0.6, 0.036, -0.165),
    ]);
    const outerSparGeo = trackGeo(new THREE.TubeGeometry(outerSparCurve, 12, 0.022, 9, false));
    addMesh(outerPivot, outerSparGeo, orangeMat);

    // Wrist covert accent feathers bridging Tier 1 -> Tier 3
    const wristCovertGeo = createWingFeatherGeo(0.34, 0.105, 0.013, 0.14, 0.01, side);
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      addMesh(
        outerPivot,
        wristCovertGeo,
        i < 2 ? orangeMat : goldMat,
        side * (0.04 + t * 0.36),
        0.024 + t * 0.004,
        -0.018 - t * 0.055,
        0.02,
        side * (0.92 - t * 0.26),
        side * 0.03
      );
    }

    // Tier 3: 8 Long, Fanned, Slightly Upturned Glowing Molten-Gold Primary Pinions
    // Total wingspan: 2 * (0.16 + 0.72 + 0.54 + 0.80*cos(0.22) - 0.22*sin(0.22)) ~= 4.31 world units
    const primaryInnerGeo = createWingFeatherGeo(0.64, 0.125, 0.013, 0.2, 0.032, side);
    const primaryMidGeo = createWingFeatherGeo(0.74, 0.115, 0.012, 0.22, 0.052, side);
    const primaryOuterGeo = createWingFeatherGeo(0.8, 0.102, 0.011, 0.22, 0.072, side);

    const primarySpecs = [
      { x: 0.04, y: 0.006, z: -0.03, yaw: 0.98, lift: 0.02, geo: primaryInnerGeo, mat: goldMat },
      { x: 0.13, y: 0.01, z: -0.04, yaw: 0.84, lift: 0.03, geo: primaryInnerGeo, mat: primaryPinionMat },
      { x: 0.22, y: 0.014, z: -0.055, yaw: 0.7, lift: 0.04, geo: primaryMidGeo, mat: primaryPinionMat },
      { x: 0.31, y: 0.018, z: -0.075, yaw: 0.56, lift: 0.05, geo: primaryMidGeo, mat: primaryPinionMat },
      { x: 0.39, y: 0.022, z: -0.095, yaw: 0.44, lift: 0.065, geo: primaryOuterGeo, mat: primaryPinionMat },
      { x: 0.46, y: 0.026, z: -0.115, yaw: 0.34, lift: 0.08, geo: primaryOuterGeo, mat: primaryPinionMat },
      { x: 0.51, y: 0.03, z: -0.138, yaw: 0.26, lift: 0.095, geo: primaryOuterGeo, mat: primaryPinionMat },
      { x: 0.54, y: 0.034, z: -0.155, yaw: 0.22, lift: 0.11, geo: primaryOuterGeo, mat: primaryPinionMat },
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
        side * p.yaw,
        side * p.lift
      );
    }

    const tipAnchor = new THREE.Object3D();
    tipAnchor.position.set(side * 1.27, 0.19, -0.54);
    outerPivot.add(tipAnchor);

    return { innerPivot, outerPivot, tipAnchor };
  };

  const leftWing = buildWing(1);
  const rightWing = buildWing(-1);

  // --- 4. Long Flowing Flame-Ribbon Tail (5 Sweeping Plumes, ~2.6 World Units Long) ---
  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, 0.006, -0.46);
  torsoGroup.add(tailRoot);

  const tailSpecs: Array<{
    yaw: number;
    pitch: number;
    width: number;
    seg1: number;
    seg2: number;
    seg3: number;
    tipLen: number;
    phase: number;
    ornateCenter?: boolean;
  }> = [
    // Center royal flame-ribbon plume: 0.78*0.88 + 0.74*0.88 + 0.68*0.88 + 0.66 ~= 2.60 world units
    { yaw: 0, pitch: -0.04, width: 0.155, seg1: 0.78, seg2: 0.74, seg3: 0.68, tipLen: 0.66, phase: 0, ornateCenter: true },
    { yaw: 0.17, pitch: -0.015, width: 0.13, seg1: 0.62, seg2: 0.58, seg3: 0.54, tipLen: 0.5, phase: 0.55 },
    { yaw: -0.17, pitch: -0.015, width: 0.13, seg1: 0.62, seg2: 0.58, seg3: 0.54, tipLen: 0.5, phase: 0.55 },
    { yaw: 0.35, pitch: 0.015, width: 0.108, seg1: 0.48, seg2: 0.44, seg3: 0.4, tipLen: 0.4, phase: 1.1 },
    { yaw: -0.35, pitch: 0.015, width: 0.108, seg1: 0.48, seg2: 0.44, seg3: 0.4, tipLen: 0.4, phase: 1.1 },
  ];

  const tailPlumes: TailPlumeRig[] = [];
  const tailTipAnchor = new THREE.Object3D();

  for (const spec of tailSpecs) {
    const basePivot = new THREE.Group();
    basePivot.rotation.set(spec.pitch, spec.yaw, 0);
    tailRoot.add(basePivot);

    const seg1Geo = createTailPlumeGeo(spec.seg1, spec.width, 0.014, 0.022);
    addMesh(basePivot, seg1Geo, crimsonMat);

    const midPivot = new THREE.Group();
    midPivot.position.set(0, 0, -spec.seg1 * 0.88);
    basePivot.add(midPivot);

    const seg2Geo = createTailPlumeGeo(spec.seg2, spec.width * 0.88, 0.012, 0.02);
    addMesh(midPivot, seg2Geo, orangeMat);

    const lowerPivot = new THREE.Group();
    lowerPivot.position.set(0, 0, -spec.seg2 * 0.88);
    midPivot.add(lowerPivot);

    const seg3Geo = createTailPlumeGeo(spec.seg3, spec.width * 0.76, 0.011, 0.018);
    addMesh(lowerPivot, seg3Geo, goldMat);

    const tipPivot = new THREE.Group();
    tipPivot.position.set(0, 0, -spec.seg3 * 0.88);
    lowerPivot.add(tipPivot);

    const tipGeo = createFlameTipGeo(
      spec.tipLen,
      spec.width * (spec.ornateCenter ? 1.28 : 1.08),
      0.011,
      Boolean(spec.ornateCenter)
    );
    addMesh(tipPivot, tipGeo, flameTipMat);

    if (spec.ornateCenter) {
      tailTipAnchor.position.set(0, 0, -spec.tipLen * 0.88);
      tipPivot.add(tailTipAnchor);
    }

    tailPlumes.push({
      basePivot,
      midPivot,
      lowerPivot,
      tipPivot,
      phaseOffset: spec.phase,
      basePitch: spec.pitch,
      baseYaw: spec.yaw,
    });
  }

  // --- 5. Subtle Fiery Core Aura Sprite & 28 Pre-Allocated Trailing Ember Sparks ---
  const auraTexture = createAuraTexture();
  const auraMat = trackMat(
    new THREE.SpriteMaterial({
      map: auraTexture,
      color: 0xffb347,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    })
  );
  const auraSprite = new THREE.Sprite(auraMat);
  auraSprite.name = 'CitadelPhoenixAura';
  auraSprite.position.set(0, 0.02, 0.08);
  auraSprite.scale.set(2.15, 2.15, 1);
  auraSprite.raycast = NOOP_RAYCAST;
  torsoGroup.add(auraSprite);

  const emberGeo = trackGeo(new THREE.OctahedronGeometry(0.052, 0));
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
      leftWing.innerPivot.rotation.z = 0.18;
      leftWing.outerPivot.rotation.z = -0.1;
      rightWing.innerPivot.rotation.z = -0.18;
      rightWing.outerPivot.rotation.z = 0.1;
      auraMat.opacity = 0.38;

      for (let i = 0; i < tailPlumes.length; i++) {
        const plume = tailPlumes[i];
        plume.basePivot.rotation.set(plume.basePitch - 0.04, plume.baseYaw, 0);
        plume.midPivot.rotation.set(-0.05, 0, 0);
        plume.lowerPivot.rotation.set(0.04, 0, 0);
        plume.tipPivot.rotation.set(0.06, 0, 0);
      }
    } else {
      const innerFlap = Math.sin(flapPhase) * 0.4 + 0.08;
      const outerFlap = Math.sin(flapPhase - 0.72) * 0.48;

      // Subtle body counter-heave opposite wing downstroke
      torsoGroup.position.y = -Math.sin(flapPhase) * 0.045;
      headPivot.rotation.set(Math.sin(flapPhase - 0.35) * 0.052, 0, 0);
      auraMat.opacity = 0.36 + Math.sin(flapPhase * 0.85) * 0.08;

      leftWing.innerPivot.rotation.z = innerFlap;
      leftWing.outerPivot.rotation.z = outerFlap;
      rightWing.innerPivot.rotation.z = -innerFlap;
      rightWing.outerPivot.rotation.z = -outerFlap;

      for (let i = 0; i < tailPlumes.length; i++) {
        const plume = tailPlumes[i];
        const wave1 = Math.sin(flapPhase - 0.4 - plume.phaseOffset) * 0.08;
        const wave2 = Math.sin(flapPhase - 1.35 - plume.phaseOffset) * 0.11;
        const wave3 = Math.sin(flapPhase - 2.3 - plume.phaseOffset) * 0.14;
        const wave4 = Math.sin(flapPhase - 3.25 - plume.phaseOffset) * 0.18;
        const sway = Math.sin(flapPhase * 0.7 - plume.phaseOffset) * 0.032;
        plume.basePivot.rotation.set(plume.basePitch + wave1, plume.baseYaw + sway * 0.5, 0);
        plume.midPivot.rotation.set(wave2, sway * 0.75, 0);
        plume.lowerPivot.rotation.set(wave3, sway, 0);
        plume.tipPivot.rotation.set(wave4, sway * 1.15, 0);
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
    const spread = 0.08;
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
