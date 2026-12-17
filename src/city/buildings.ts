import * as THREE from 'three';
import type { BuildingId } from '../types/phoenix';
import { BUILDING_LAYOUT, optimizeStaticGroup } from './environment';
import {
  createArchedWindowMaps,
  createBrickMaps,
  createLoftWindowMaps,
  createRoofTileMaps,
  createShojiMaps,
  createSmokehouseWindowMaps,
  createSoftGlowSpriteTexture,
  createSoftSmokeTexture,
  createStuccoMaps,
  createTravertineMaps,
  createWoodPlankMaps,
  createZenGravelTexture,
} from './textures';

export interface SmokeSpriteItem {
  sprite: THREE.Sprite;
  origin: THREE.Vector3;
  speed: number;
  phase: number;
  drift: number;
  baseScale: number;
  maxOpacity: number;
}

export interface BuiltCityLandmarks {
  groups: Record<BuildingId, THREE.Group>;
  windowMats: Record<BuildingId, THREE.MeshStandardMaterial[]>;
  selectionRings: Record<BuildingId, THREE.MeshBasicMaterial>;
  softGlowTexture: THREE.CanvasTexture;
  animated: {
    phoenixCrystal: THREE.Mesh;
    astrolabe1: THREE.Mesh;
    astrolabe2: THREE.Mesh;
    phoenixWings: THREE.Group;
    smokeSprites: SmokeSpriteItem[];
    sakuraPetals: THREE.Points;
    sakuraSeeds: Array<{ x: number; y: number; z: number; speed: number; phase: number }>;
  };
}

function tagGroup(group: THREE.Group, id: BuildingId) {
  optimizeStaticGroup(group);
  group.userData.buildingId = id;
  group.traverse((c) => {
    c.userData.buildingId = id;
  });
}

function mat(
  color: number,
  roughness = 0.76,
  metalness = 0.08,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity });
}

/** Deterministic PRNG for building micro-details & petal seeds. */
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
 * Properly mirrored feathered Phoenix wing geometry with POSITIVE outward triangle winding
 * (NEVER uses negative scale.x = -1, eliminating backface inversion completely!).
 */
function createPhoenixWingGeometry(mirrored: boolean): THREE.ExtrudeGeometry {
  const pts: Array<[number, number]> = [
    [0.0, 0.0],
    [0.36, 0.08],
    [0.72, 0.34],
    [1.04, 0.78],
    [1.18, 1.24],
    [1.02, 1.62],
    [0.76, 1.26],
    [0.82, 1.06],
    [0.54, 0.96],
    [0.64, 0.72],
    [0.34, 0.62],
    [0.42, 0.38],
    [0.08, 0.28],
  ];

  const mapped = pts.map(([x, y]) => [mirrored ? -x : x, y] as [number, number]);
  if (mirrored) mapped.reverse();

  const s = new THREE.Shape();
  s.moveTo(mapped[0][0], mapped[0][1]);
  for (let i = 1; i < mapped.length; i++) {
    s.lineTo(mapped[i][0], mapped[i][1]);
  }
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.075,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  geo.translate(0, -0.55, -0.0375);
  return geo;
}

/** Graceful pointed Islamic / Ottoman ogee cupola profile via LatheGeometry. */
function createOgeeDomeGeometry(radius: number, height: number, radialSegs = 32): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Slight graceful swell above drum + smooth pointed ogee curve to finial
    const r = radius * Math.sin(Math.pow(1 - t, 0.76) * Math.PI * 0.56);
    const y = Math.pow(t, 0.92) * height;
    pts.push(new THREE.Vector2(Math.max(0.002, r), y));
  }
  return new THREE.LatheGeometry(pts, radialSegs);
}

/** True pointed Islamic arch cutout frame (ExtrudeGeometry with authentic pointed ogee arch hole). */
function createPointedArchFrameGeometry(
  outerW: number,
  outerH: number,
  archW: number,
  archH: number,
  depth: number
): THREE.ExtrudeGeometry {
  const hw = outerW * 0.5;
  const ahw = archW * 0.5;
  const springY = archH * 0.62;

  const frame = new THREE.Shape();
  frame.moveTo(-hw, 0);
  frame.lineTo(hw, 0);
  frame.lineTo(hw, outerH);
  frame.lineTo(-hw, outerH);
  frame.closePath();

  const hole = new THREE.Path();
  hole.moveTo(-ahw, 0.02);
  hole.lineTo(ahw, 0.02);
  hole.lineTo(ahw, springY);
  hole.quadraticCurveTo(ahw * 0.96, archH * 0.88, 0, archH);
  hole.quadraticCurveTo(-ahw * 0.96, archH * 0.88, -ahw, springY);
  hole.closePath();
  frame.holes.push(hole);

  return new THREE.ExtrudeGeometry(frame, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 1,
  });
}

/** Pointed arch inner glowing glass panel matching createPointedArchFrameGeometry. */
function createPointedArchPaneGeometry(archW: number, archH: number): THREE.ShapeGeometry {
  const ahw = archW * 0.5;
  const springY = archH * 0.62;
  const s = new THREE.Shape();
  s.moveTo(-ahw, 0);
  s.lineTo(ahw, 0);
  s.lineTo(ahw, springY);
  s.quadraticCurveTo(ahw * 0.96, archH * 0.88, 0, archH);
  s.quadraticCurveTo(-ahw * 0.96, archH * 0.88, -ahw, springY);
  s.closePath();
  return new THREE.ShapeGeometry(s, 12);
}

/** Rounded tall classical arch window frame & recessed glass for Town Hall octagonal lantern. */
function createRoundedArchFrameGeometry(
  outerW: number,
  outerH: number,
  archW: number,
  archH: number,
  depth: number
): THREE.ExtrudeGeometry {
  const hw = outerW * 0.5;
  const ahw = archW * 0.5;
  const springY = archH - ahw;

  const frame = new THREE.Shape();
  frame.moveTo(-hw, 0);
  frame.lineTo(hw, 0);
  frame.lineTo(hw, outerH);
  frame.lineTo(-hw, outerH);
  frame.closePath();

  const hole = new THREE.Path();
  hole.moveTo(-ahw, 0.04);
  hole.lineTo(ahw, 0.04);
  hole.lineTo(ahw, springY);
  hole.absarc(0, springY, ahw, 0, Math.PI, false);
  hole.lineTo(-ahw, 0.04);
  hole.closePath();
  frame.holes.push(hole);

  return new THREE.ExtrudeGeometry(frame, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
}

function createRoundedArchPaneGeometry(archW: number, archH: number): THREE.ShapeGeometry {
  const ahw = archW * 0.5;
  const springY = archH - ahw;
  const s = new THREE.Shape();
  s.moveTo(-ahw, 0);
  s.lineTo(ahw, 0);
  s.lineTo(ahw, springY);
  s.absarc(0, springY, ahw, 0, Math.PI, false);
  s.closePath();
  return new THREE.ShapeGeometry(s, 12);
}

/**
 * Watertight solid pentagonal house body (walls + closed triangular gable ends in one ExtrudeGeometry!).
 * Eliminates hollow triangular gaps under pitched roofs completely.
 */
function createGabledHouseBodyGeometry(
  lengthX: number,
  wallHeight: number,
  depthZ: number,
  gableRise: number
): THREE.ExtrudeGeometry {
  const hz = depthZ * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hz, 0);
  s.lineTo(hz, 0);
  s.lineTo(hz, wallHeight);
  s.lineTo(0, wallHeight + gableRise);
  s.lineTo(-hz, wallHeight);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, { depth: lengthX, bevelEnabled: false });
  geo.translate(0, 0, -lengthX * 0.5);
  // Rotate so length runs along X, depth along Z, height along Y
  geo.rotateY(Math.PI / 2);
  return geo;
}

/**
 * True sweeping concave Japanese Irimoya / Pagoda roof geometry with curved upturned corner eaves!
 * Replaces stacked rectangular LEGO shoeboxes completely.
 */
function createSweptPagodaRoofGeometry(
  baseW: number,
  baseD: number,
  topW: number,
  topD: number,
  height: number,
  cornerUpturn = 0.24
): THREE.BufferGeometry {
  const rings = 9;
  const segsPerSide = 6;
  const ringVerts = segsPerSide * 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r++) {
    const v = r / rings; // 0 = outer eave, 1 = upper ridge
    // Concave sweep profile: steep near peak, gently flaring outward near eaves
    const profileT = Math.pow(v, 0.68);
    const hw = THREE.MathUtils.lerp(baseW * 0.5, topW * 0.5, profileT);
    const hd = THREE.MathUtils.lerp(baseD * 0.5, topD * 0.5, profileT);
    const yBase = Math.pow(v, 1.58) * height;
    const eaveWeight = Math.pow(1 - v, 1.9);

    for (let i = 0; i < ringVerts; i++) {
      const side = Math.floor(i / segsPerSide);
      const uSide = (i % segsPerSide) / segsPerSide; // 0..1 along side
      const s = uSide * 2 - 1; // -1..+1
      let x = 0;
      let z = 0;
      if (side === 0) {
        x = s * hw;
        z = hd;
      } else if (side === 1) {
        x = hw;
        z = -s * hd;
      } else if (side === 2) {
        x = -s * hw;
        z = -hd;
      } else {
        x = -hw;
        z = s * hd;
      }
      // Corner flare & graceful upward curl at all 4 hips
      const cornerFactor = Math.pow(Math.abs(s), 2.4);
      const flare = 1 + cornerFactor * 0.085 * eaveWeight;
      const yLift = cornerFactor * cornerUpturn * eaveWeight;
      positions.push(x * flare, yBase + yLift, z * flare);
      uvs.push(uSide * 2.2, v * 1.4);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < ringVerts; i++) {
      const next = (i + 1) % ringVerts;
      const a = r * ringVerts + i;
      const b = r * ringVerts + next;
      const c = (r + 1) * ringVerts + i;
      const d = (r + 1) * ringVerts + next;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // Cap top ridge deck cleanly
  const topStart = rings * ringVerts;
  const centerIdx = positions.length / 3;
  positions.push(0, height + 0.03, 0);
  uvs.push(0.5, 1);
  for (let i = 0; i < ringVerts; i++) {
    const next = (i + 1) % ringVerts;
    indices.push(topStart + i, topStart + next, centerIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Curved upward-sweeping Japanese Torii `kasagi` top lintel geometry. */
function createCurvedKasagiGeometry(width: number, height: number, depth: number, curveRise: number): THREE.ExtrudeGeometry {
  const hw = width * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw, curveRise * 0.72);
  s.quadraticCurveTo(0, -0.02, hw, curveRise * 0.72);
  s.lineTo(hw + 0.08, curveRise + height);
  s.quadraticCurveTo(0, height - 0.02, -hw - 0.08, curveRise + height);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/** Crisp diagonal yellow-and-black (#f59e0b / #18181b) hazard caution stripe texture. */
function createHazardStripeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#18181b';
  const stripeW = 22;
  for (let x = -size; x < size * 2; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeW, 0);
    ctx.lineTo(x + stripeW - size, size);
    ctx.lineTo(x - size, size);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function buildAllCityLandmarks(scene: THREE.Scene): BuiltCityLandmarks {
  // Paired procedural PBR texture sets
  const travertineMaps = createTravertineMaps(2, 2);
  const brickRedMaps = createBrickMaps('kiln-red', 2, 2);
  const brickCharcoalMaps = createBrickMaps('charcoal-loft', 2, 2);
  const woodDeckMaps = createWoodPlankMaps(2, 2);
  const kawaraMaps = createRoofTileMaps('kawara-slate', 3, 2);
  const standingSeamMaps = createRoofTileMaps('standing-seam', 2, 2);
  const darkPlasterMaps = createStuccoMaps('#3d342c', 2, 2);

  const archedWinMaps = createArchedWindowMaps();
  const loftWinMaps = createLoftWindowMaps();
  const smokeWinMaps = createSmokehouseWindowMaps();
  const shojiMaps = createShojiMaps();
  const zenGravelTex = createZenGravelTexture();

  const softGlowTexture = createSoftGlowSpriteTexture();
  const softSmokeTexture = createSoftSmokeTexture();

  // Shared high-craft architectural materials
  const travertineMat = new THREE.MeshStandardMaterial({
    map: travertineMaps.map,
    bumpMap: travertineMaps.bumpMap,
    bumpScale: 0.032,
    roughnessMap: travertineMaps.roughnessMap,
    roughness: 0.84,
    metalness: 0.04,
  });
  const warmTravertineTrim = new THREE.MeshStandardMaterial({
    map: travertineMaps.map,
    bumpMap: travertineMaps.bumpMap,
    bumpScale: 0.024,
    color: 0xe8dcc7,
    roughness: 0.8,
    metalness: 0.05,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdfb15d,
    roughness: 0.24,
    metalness: 0.86,
  });
  const copperCupolaMat = new THREE.MeshStandardMaterial({
    color: 0xb97942,
    roughness: 0.3,
    metalness: 0.78,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x22201f,
    roughness: 0.38,
    metalness: 0.76,
  });
  const basaltMat = new THREE.MeshStandardMaterial({
    color: 0x3a3634,
    roughness: 0.86,
    metalness: 0.08,
  });

  const groups = {} as Record<BuildingId, THREE.Group>;
  const windowMats: Record<BuildingId, THREE.MeshStandardMaterial[]> = {
    townhall: [],
    masjid: [],
    gym: [],
    restaurant: [],
    dojo: [],
    university: [],
    cinema: [],
    vault: [],
  };
  const selectionRings = {} as Record<BuildingId, THREE.MeshBasicMaterial>;
  const smokeSprites: SmokeSpriteItem[] = [];

  const getPlacement = (id: BuildingId) => BUILDING_LAYOUT.find((b) => b.id === id)!;

  /** Ultra-thin flush golden architectural compass selection ring (invisible at rest, ZERO coasters!). */
  const addSelectionRing = (parent: THREE.Group, id: BuildingId, radius: number) => {
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf4c772,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    selectionRings[id] = ringMat;
    const outer = new THREE.Mesh(new THREE.RingGeometry(radius - 0.085, radius, 64), ringMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = 0.032;
    outer.renderOrder = 2;
    parent.add(outer);

    // Subtle inner hairline accent ring sharing same material
    const inner = new THREE.Mesh(new THREE.RingGeometry(radius - 0.22, radius - 0.195, 64), ringMat);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.032;
    inner.renderOrder = 2;
    parent.add(inner);
  };

  /** Soft wispy camera-facing sprite smoke plume (eliminates grey dodecahedron snowballs!). */
  const addSoftSmoke = (
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    count: number,
    drift = 0.24,
    baseScale = 0.44,
    maxOpacity = 0.42
  ) => {
    for (let i = 0; i < count; i++) {
      const spMat = new THREE.SpriteMaterial({
        map: softSmokeTexture,
        color: 0xf0e7dc,
        transparent: true,
        opacity: maxOpacity,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spMat);
      sprite.position.set(x, y, z);
      sprite.scale.setScalar(baseScale);
      parent.add(sprite);
      smokeSprites.push({
        sprite,
        origin: new THREE.Vector3(x, y, z),
        speed: 0.36 + (i % 3) * 0.09,
        phase: (i / count) * 2.8,
        drift,
        baseScale,
        maxOpacity,
      });
    }
  };

  // Shared construction-site materials (disposed cleanly with building groups)
  const hazardStripeTex = createHazardStripeTexture();
  const scaffSteelMat = new THREE.MeshStandardMaterial({
    color: 0x8e99a4,
    roughness: 0.42,
    metalness: 0.74,
  });
  const scaffPlankMat = new THREE.MeshStandardMaterial({
    map: woodDeckMaps.map,
    bumpMap: woodDeckMaps.bumpMap,
    bumpScale: 0.02,
    color: 0xd4a46a,
    roughness: 0.84,
    metalness: 0.04,
  });
  const craneYellowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.36,
    metalness: 0.34,
  });
  const hazardStripeMat = new THREE.MeshStandardMaterial({
    map: hazardStripeTex,
    roughness: 0.48,
    metalness: 0.14,
  });
  const coneOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.44,
    metalness: 0.06,
  });
  const coneReflectiveMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.32,
    metalness: 0.14,
  });
  const steelBeamMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.46,
    metalness: 0.78,
  });
  const workLampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffe49e,
    emissive: 0xffc857,
    emissiveIntensity: 1.9,
    roughness: 0.18,
    metalness: 0.05,
  });

  const UP_AXIS = new THREE.Vector3(0, 1, 0);

  /**
   * Adds authentic under-construction scaffolding, hazard barricades & cones,
   * a miniature lattice tower crane with suspended supply crate, grounded
   * material stacks, and warm emissive work lamps to a Citadel landmark group.
   */
  const addCitadelConstructionSite = (
    group: THREE.Group,
    opts: { radius: number; height: number; craneSide: 1 | -1 }
  ) => {
    const innerR = opts.radius - 0.16;
    const outerR = opts.radius + 0.18;
    const midR = (innerR + outerR) * 0.5;
    const catwalkW = outerR - innerR - 0.04;

    const tierCount = opts.height > 3.0 ? 3 : 2;
    const tierStep = opts.height > 3.0 ? 0.96 : 0.88;
    const topDeckY = tierCount * tierStep;
    const poleHeight = topDeckY + 0.42;

    const addStrut = (
      parent: THREE.Group,
      p1: THREE.Vector3,
      p2: THREE.Vector3,
      rad: number,
      material: THREE.Material,
      castShadow = false
    ) => {
      const dir = p2.clone().sub(p1);
      const len = dir.length();
      if (len < 0.001) return;
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, len, 6), material);
      mesh.position.copy(p1).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(UP_AXIS, dir.normalize());
      mesh.castShadow = castShadow;
      parent.add(mesh);
    };

    const addPole = (x: number, z: number, h: number) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.11), darkIronMat);
      base.position.set(x, 0.015, z);
      group.add(base);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, h, 6), scaffSteelMat);
      pole.position.set(x, h * 0.5, z);
      pole.castShadow = true;
      group.add(pole);
    };

    // ---------------------------------------------------------------------
    // 1. MULTI-TIER STEEL/TIMBER SCAFFOLDING & CATWALKS (-X & -Z sides)
    //    Front entrance (+Z) remains 100% unobstructed!
    // ---------------------------------------------------------------------
    const sideZStops = [-innerR, -innerR * 0.38, innerR * 0.1, 0.55];
    for (const sz of sideZStops) {
      addPole(-innerR, sz, poleHeight);
      addPole(-outerR, sz, poleHeight);
    }

    const backXStops = [-innerR, -innerR * 0.38, innerR * 0.24, innerR * 0.84];
    for (let i = 1; i < backXStops.length; i++) {
      const bx = backXStops[i];
      addPole(bx, -innerR, poleHeight);
      addPole(bx, -outerR, poleHeight);
    }

    // Outer L-corner junction pole
    addPole(-outerR, -outerR, poleHeight);

    for (let t = 1; t <= tierCount; t++) {
      const yDeck = t * tierStep;
      const yPrev = (t - 1) * tierStep + 0.06;

      // Side Wing (-X) ledgers, transoms, planks & X cross-braces
      for (let b = 0; b < sideZStops.length - 1; b++) {
        const z0 = sideZStops[b];
        const z1 = sideZStops[b + 1];
        const bayLen = z1 - z0;
        const zMid = (z0 + z1) * 0.5;

        addStrut(group, new THREE.Vector3(-innerR, yDeck, z0), new THREE.Vector3(-innerR, yDeck, z1), 0.02, scaffSteelMat);
        addStrut(group, new THREE.Vector3(-outerR, yDeck, z0), new THREE.Vector3(-outerR, yDeck, z1), 0.02, scaffSteelMat);
        addStrut(group, new THREE.Vector3(-innerR, yDeck, z1), new THREE.Vector3(-outerR, yDeck, z1), 0.02, scaffSteelMat);

        for (const pxOff of [-catwalkW * 0.24, catwalkW * 0.24]) {
          const plank = new THREE.Mesh(new THREE.BoxGeometry(catwalkW * 0.44, 0.045, bayLen - 0.04), scaffPlankMat);
          plank.position.set(-midR + pxOff, yDeck + 0.025, zMid);
          plank.castShadow = true;
          plank.receiveShadow = true;
          group.add(plank);
        }

        addStrut(group, new THREE.Vector3(-outerR, yPrev, z0), new THREE.Vector3(-outerR, yDeck, z1), 0.015, scaffSteelMat);
        addStrut(group, new THREE.Vector3(-outerR, yDeck, z0), new THREE.Vector3(-outerR, yPrev, z1), 0.015, scaffSteelMat);

        if (t === tierCount) {
          addStrut(
            group,
            new THREE.Vector3(-outerR, yDeck + 0.36, z0),
            new THREE.Vector3(-outerR, yDeck + 0.36, z1),
            0.018,
            craneYellowMat
          );
          addStrut(
            group,
            new THREE.Vector3(-outerR, yDeck + 0.19, z0),
            new THREE.Vector3(-outerR, yDeck + 0.19, z1),
            0.014,
            scaffSteelMat
          );
        }
      }
      addStrut(
        group,
        new THREE.Vector3(-innerR, yDeck, -innerR),
        new THREE.Vector3(-outerR, yDeck, -innerR),
        0.02,
        scaffSteelMat
      );

      // Back Wing (-Z) ledgers, transoms, planks & X cross-braces
      for (let b = 0; b < backXStops.length - 1; b++) {
        const x0 = backXStops[b];
        const x1 = backXStops[b + 1];
        const bayLen = x1 - x0;
        const xMid = (x0 + x1) * 0.5;

        addStrut(group, new THREE.Vector3(x0, yDeck, -innerR), new THREE.Vector3(x1, yDeck, -innerR), 0.02, scaffSteelMat);
        addStrut(group, new THREE.Vector3(x0, yDeck, -outerR), new THREE.Vector3(x1, yDeck, -outerR), 0.02, scaffSteelMat);
        addStrut(group, new THREE.Vector3(x1, yDeck, -innerR), new THREE.Vector3(x1, yDeck, -outerR), 0.02, scaffSteelMat);

        for (const pzOff of [-catwalkW * 0.24, catwalkW * 0.24]) {
          const plank = new THREE.Mesh(new THREE.BoxGeometry(bayLen - 0.04, 0.045, catwalkW * 0.44), scaffPlankMat);
          plank.position.set(xMid, yDeck + 0.025, -midR + pzOff);
          plank.castShadow = true;
          plank.receiveShadow = true;
          group.add(plank);
        }

        addStrut(group, new THREE.Vector3(x0, yPrev, -outerR), new THREE.Vector3(x1, yDeck, -outerR), 0.015, scaffSteelMat);
        addStrut(group, new THREE.Vector3(x0, yDeck, -outerR), new THREE.Vector3(x1, yPrev, -outerR), 0.015, scaffSteelMat);

        if (t === tierCount) {
          addStrut(
            group,
            new THREE.Vector3(x0, yDeck + 0.36, -outerR),
            new THREE.Vector3(x1, yDeck + 0.36, -outerR),
            0.018,
            craneYellowMat
          );
          addStrut(
            group,
            new THREE.Vector3(x0, yDeck + 0.19, -outerR),
            new THREE.Vector3(x1, yDeck + 0.19, -outerR),
            0.014,
            scaffSteelMat
          );
        }
      }

      // L-Corner junction deck & rails
      const cornerPlank = new THREE.Mesh(new THREE.BoxGeometry(catwalkW, 0.045, catwalkW), scaffPlankMat);
      cornerPlank.position.set(-midR, yDeck + 0.025, -midR);
      cornerPlank.castShadow = true;
      cornerPlank.receiveShadow = true;
      group.add(cornerPlank);

      addStrut(group, new THREE.Vector3(-outerR, yDeck, -innerR), new THREE.Vector3(-outerR, yDeck, -outerR), 0.02, scaffSteelMat);
      addStrut(group, new THREE.Vector3(-innerR, yDeck, -outerR), new THREE.Vector3(-outerR, yDeck, -outerR), 0.02, scaffSteelMat);
      if (t === tierCount) {
        addStrut(
          group,
          new THREE.Vector3(-outerR, yDeck + 0.36, -innerR),
          new THREE.Vector3(-outerR, yDeck + 0.36, -outerR),
          0.018,
          craneYellowMat
        );
        addStrut(
          group,
          new THREE.Vector3(-innerR, yDeck + 0.36, -outerR),
          new THREE.Vector3(-outerR, yDeck + 0.36, -outerR),
          0.018,
          craneYellowMat
        );
      }
    }

    // Access ladder leaning cleanly onto the Side Wing
    const ladderZ = 0.28;
    const ladderTopY = topDeckY + 0.25;
    for (const dz of [-0.14, 0.14]) {
      addStrut(
        group,
        new THREE.Vector3(-outerR - 0.14, 0.02, ladderZ + dz),
        new THREE.Vector3(-outerR - 0.02, ladderTopY, ladderZ + dz),
        0.016,
        scaffSteelMat
      );
    }
    const rungCount = Math.floor(ladderTopY / 0.26);
    for (let r = 1; r <= rungCount; r++) {
      const f = r / (rungCount + 0.4);
      const ry = 0.02 + f * (ladderTopY - 0.02);
      const rx = THREE.MathUtils.lerp(-outerR - 0.14, -outerR - 0.02, f);
      addStrut(
        group,
        new THREE.Vector3(rx, ry, ladderZ - 0.14),
        new THREE.Vector3(rx, ry, ladderZ + 0.14),
        0.011,
        scaffSteelMat
      );
    }

    // ---------------------------------------------------------------------
    // 2. YELLOW-AND-BLACK HAZARD BARRICADES & ORANGE TRAFFIC CONES
    // ---------------------------------------------------------------------
    const addHazardBarricade = (bx: number, bz: number, rotY: number) => {
      const barGroup = new THREE.Group();
      barGroup.position.set(bx, 0, bz);
      barGroup.rotation.y = rotY;

      for (const lx of [-0.36, 0.36]) {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.32), darkIronMat);
        foot.position.set(lx, 0.02, 0);
        barGroup.add(foot);

        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.52, 0.055), craneYellowMat);
        leg.position.set(lx, 0.28, 0);
        leg.castShadow = true;
        barGroup.add(leg);
      }

      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.05), hazardStripeMat);
      topRail.position.set(0, 0.43, 0);
      topRail.castShadow = true;
      barGroup.add(topRail);

      const lowerRail = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.09, 0.04), hazardStripeMat);
      lowerRail.position.set(0, 0.21, 0);
      lowerRail.castShadow = true;
      barGroup.add(lowerRail);

      group.add(barGroup);
    };

    const addTrafficCone = (cx: number, cz: number) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.22), darkIronMat);
      base.position.set(cx, 0.015, cz);
      group.add(base);

      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.3, 12), coneOrangeMat);
      cone.position.set(cx, 0.17, cz);
      cone.castShadow = true;
      group.add(cone);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.066, 0.06, 12), coneReflectiveMat);
      band.position.set(cx, 0.16, cz);
      group.add(band);
    };

    const cornerFrontZ = opts.radius * 0.96;
    addHazardBarricade(-outerR - 0.06, cornerFrontZ * 0.72, -0.58);
    addHazardBarricade(outerR + 0.16, cornerFrontZ, 0.62);
    addHazardBarricade(-opts.craneSide * innerR * 0.78, -outerR - 0.22, opts.craneSide * 0.45);

    const conePositions: Array<[number, number]> = [
      [-outerR - 0.18, cornerFrontZ * 0.98],
      [-outerR + 0.24, cornerFrontZ * 0.56],
      [outerR + 0.28, cornerFrontZ + 0.24],
      [outerR + 0.02, cornerFrontZ - 0.24],
      [-outerR - 0.24, -outerR + 0.32],
      [-opts.craneSide * innerR * 1.02, -outerR - 0.06],
    ];
    for (const [cx, cz] of conePositions) {
      addTrafficCone(cx, cz);
    }

    // ---------------------------------------------------------------------
    // 3. MINIATURE LATTICE TOWER CRANE (Mast + Jib + Counterweight + Crate)
    // ---------------------------------------------------------------------
    const craneX = opts.craneSide * (outerR + 0.26);
    const craneZ = -(outerR + 0.24);
    const craneGroup = new THREE.Group();
    craneGroup.position.set(craneX, 0, craneZ);
    craneGroup.rotation.y = Math.atan2(-craneX, -craneZ);

    const mastPad = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.54), basaltMat);
    mastPad.position.y = 0.07;
    mastPad.castShadow = true;
    mastPad.receiveShadow = true;
    craneGroup.add(mastPad);

    const mastBaseCollar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.36), darkIronMat);
    mastBaseCollar.position.y = 0.19;
    craneGroup.add(mastBaseCollar);

    const mastTopY = opts.height + 0.74;
    const mastHalf = 0.12;
    const mastH = mastTopY - 0.22;

    for (const cx of [-mastHalf, mastHalf]) {
      for (const cz of [-mastHalf, mastHalf]) {
        const chord = new THREE.Mesh(new THREE.BoxGeometry(0.036, mastH, 0.036), craneYellowMat);
        chord.position.set(cx, 0.22 + mastH * 0.5, cz);
        chord.castShadow = true;
        craneGroup.add(chord);
      }
    }

    const mastBays = Math.max(5, Math.round(mastH / 0.44));
    for (let m = 0; m < mastBays; m++) {
      const y0 = 0.24 + (m / mastBays) * (mastTopY - 0.28);
      const y1 = 0.24 + ((m + 1) / mastBays) * (mastTopY - 0.28);
      const corners: Array<[number, number]> = [
        [-mastHalf, -mastHalf],
        [mastHalf, -mastHalf],
        [mastHalf, mastHalf],
        [-mastHalf, mastHalf],
      ];
      for (let c = 0; c < 4; c++) {
        const [ax, az] = corners[c];
        const [bx, bz] = corners[(c + 1) % 4];
        addStrut(craneGroup, new THREE.Vector3(ax, y1, az), new THREE.Vector3(bx, y1, bz), 0.012, scaffSteelMat);
        addStrut(
          craneGroup,
          new THREE.Vector3(ax, m % 2 === 0 ? y0 : y1, az),
          new THREE.Vector3(bx, m % 2 === 0 ? y1 : y0, bz),
          0.011,
          scaffSteelMat
        );
      }
    }

    const slewRing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 12), darkIronMat);
    slewRing.position.y = mastTopY + 0.05;
    craneGroup.add(slewRing);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.28), craneYellowMat);
    cab.position.set(0.18, mastTopY + 0.18, 0.06);
    cab.castShadow = true;
    craneGroup.add(cab);

    const cabWindow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.04), steelBeamMat);
    cabWindow.position.set(0.18, mastTopY + 0.2, 0.2);
    craneGroup.add(cabWindow);

    const peakY = mastTopY + 0.68;
    for (const [cx, cz] of [
      [-mastHalf, -mastHalf],
      [mastHalf, -mastHalf],
      [mastHalf, mastHalf],
      [-mastHalf, mastHalf],
    ] as const) {
      addStrut(
        craneGroup,
        new THREE.Vector3(cx, mastTopY + 0.1, cz),
        new THREE.Vector3(0, peakY, 0),
        0.016,
        craneYellowMat,
        true
      );
    }

    const jibY = mastTopY + 0.16;
    const jibLen = opts.radius * 1.18;
    const counterLen = 0.98;
    const jibHalfW = 0.11;
    const jibTopH = 0.2;

    for (const jx of [-jibHalfW, jibHalfW]) {
      addStrut(
        craneGroup,
        new THREE.Vector3(jx, jibY, -counterLen),
        new THREE.Vector3(jx, jibY, jibLen),
        0.018,
        craneYellowMat,
        true
      );
    }
    addStrut(
      craneGroup,
      new THREE.Vector3(0, jibY + jibTopH, -counterLen * 0.92),
      new THREE.Vector3(0, jibY + jibTopH, jibLen * 0.95),
      0.018,
      craneYellowMat,
      true
    );

    const jibSegs = 8;
    for (let s = 0; s <= jibSegs; s++) {
      const f = s / jibSegs;
      const z = THREE.MathUtils.lerp(-counterLen * 0.9, jibLen * 0.94, f);
      addStrut(craneGroup, new THREE.Vector3(-jibHalfW, jibY, z), new THREE.Vector3(jibHalfW, jibY, z), 0.01, scaffSteelMat);
      addStrut(
        craneGroup,
        new THREE.Vector3(-jibHalfW, jibY, z),
        new THREE.Vector3(0, jibY + jibTopH, z),
        0.01,
        scaffSteelMat
      );
      addStrut(
        craneGroup,
        new THREE.Vector3(jibHalfW, jibY, z),
        new THREE.Vector3(0, jibY + jibTopH, z),
        0.01,
        scaffSteelMat
      );
    }

    addStrut(craneGroup, new THREE.Vector3(0, peakY, 0), new THREE.Vector3(0, jibY + jibTopH, jibLen * 0.84), 0.009, darkIronMat);
    addStrut(craneGroup, new THREE.Vector3(0, peakY, 0), new THREE.Vector3(0, jibY + jibTopH, -counterLen * 0.85), 0.009, darkIronMat);

    const counterweight = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.3, 0.34), basaltMat);
    counterweight.position.set(0, jibY - 0.08, -counterLen + 0.16);
    counterweight.castShadow = true;
    craneGroup.add(counterweight);

    const cwTrim = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.36), hazardStripeMat);
    cwTrim.position.set(0, jibY + 0.02, -counterLen + 0.16);
    craneGroup.add(cwTrim);

    const trolleyZ = 0.72;
    const trolley = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.2), darkIronMat);
    trolley.position.set(0, jibY - 0.04, trolleyZ);
    craneGroup.add(trolley);

    const crateY = Math.max(1.35, mastTopY - 1.25);
    const hookY = crateY + 0.34;
    addStrut(craneGroup, new THREE.Vector3(0, jibY - 0.06, trolleyZ), new THREE.Vector3(0, hookY, trolleyZ), 0.01, darkIronMat);

    const hookBlock = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), craneYellowMat);
    hookBlock.position.set(0, hookY, trolleyZ);
    craneGroup.add(hookBlock);

    const crateHalf = 0.17;
    for (const sx of [-crateHalf, crateHalf]) {
      for (const sz of [-crateHalf, crateHalf]) {
        addStrut(
          craneGroup,
          new THREE.Vector3(0, hookY - 0.03, trolleyZ),
          new THREE.Vector3(sx, crateY + 0.13, trolleyZ + sz),
          0.007,
          darkIronMat
        );
      }
    }

    const suspendedCrate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.36), scaffPlankMat);
    suspendedCrate.position.set(0, crateY, trolleyZ);
    suspendedCrate.castShadow = true;
    craneGroup.add(suspendedCrate);

    const crateBand = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.045, 0.38), darkIronMat);
    crateBand.position.set(0, crateY, trolleyZ);
    craneGroup.add(crateBand);

    group.add(craneGroup);

    // ---------------------------------------------------------------------
    // 4. STACKED MATERIAL CRATES / TIMBER / STEEL BEAMS & 2 WARM WORK LAMPS
    // ---------------------------------------------------------------------
    // Timber plank stack beside Side Wing (-X)
    const timberX = -outerR - 0.34;
    const timberZ = -0.18;
    for (const sz of [-0.26, 0.26]) {
      const skid = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.06), darkIronMat);
      skid.position.set(timberX, 0.02, timberZ + sz);
      group.add(skid);
    }
    for (let layer = 0; layer < 2; layer++) {
      for (let p = -1; p <= 1; p += 2) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.78), scaffPlankMat);
        plank.position.set(timberX + p * 0.085, 0.068 + layer * 0.058, timberZ);
        plank.castShadow = true;
        plank.receiveShadow = true;
        group.add(plank);
      }
    }

    // Steel I-beam stack + grounded supply crate beside Back Wing (-Z)
    const beamX = -0.42;
    const beamZ = -outerR - 0.36;
    for (const dx of [-0.22, 0.22]) {
      const dunnage = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.26), scaffPlankMat);
      dunnage.position.set(beamX + dx, 0.02, beamZ);
      group.add(dunnage);
    }
    for (const [bzOff, by] of [
      [-0.07, 0.075],
      [0.07, 0.075],
      [0, 0.145],
    ] as const) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.065, 0.085), steelBeamMat);
      beam.position.set(beamX, by, beamZ + bzOff);
      beam.castShadow = true;
      group.add(beam);
    }

    const groundCrate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.38), scaffPlankMat);
    groundCrate.position.set(0.24, 0.14, beamZ);
    groundCrate.castShadow = true;
    groundCrate.receiveShadow = true;
    group.add(groundCrate);

    const groundCrateBand = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.045, 0.4), darkIronMat);
    groundCrateBand.position.set(0.24, 0.14, beamZ);
    group.add(groundCrateBand);

    // 2 Warm Glowing Work Lamps (emissive: 0xffc857) perched on top scaffolding guardrails
    const addWorkLamp = (lx: number, ly: number, lz: number, rotY: number) => {
      const lamp = new THREE.Group();
      lamp.position.set(lx, ly, lz);
      lamp.rotation.y = rotY;

      const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 6), darkIronMat);
      mount.position.y = 0.06;
      lamp.add(mount);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.07), darkIronMat);
      hood.position.y = 0.14;
      lamp.add(hood);

      const glowFace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.088), workLampGlowMat);
      glowFace.position.y = 0.14;
      lamp.add(glowFace);

      group.add(lamp);
    };

    addWorkLamp(-outerR, topDeckY + 0.36, 0.14, Math.PI / 2 - 0.35);
    addWorkLamp(-0.22, topDeckY + 0.36, -outerR, 0.25);
  };

  const dummy = new THREE.Object3D();

  // =========================================================================
  // 1. TOWN HALL HQ — PHOENIX CITADEL OBSERVATORY (Center, Elevated +0.52)
  // =========================================================================
  let phoenixCrystal!: THREE.Mesh;
  let astrolabe1!: THREE.Mesh;
  let astrolabe2!: THREE.Mesh;
  let phoenixWings!: THREE.Group;
  {
    const place = getPlacement('townhall');
    const g = new THREE.Group();
    addSelectionRing(g, 'townhall', place.ringRadius);

    // Stepped octagonal travertine plinth
    const plinth1 = new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.26, 0.26, 8), travertineMat);
    plinth1.position.y = 0.13;
    plinth1.castShadow = true;
    plinth1.receiveShadow = true;
    g.add(plinth1);

    const plinth2 = new THREE.Mesh(new THREE.CylinderGeometry(1.94, 2.04, 0.22, 8), warmTravertineTrim);
    plinth2.position.y = 0.37;
    plinth2.castShadow = true;
    plinth2.receiveShadow = true;
    g.add(plinth2);

    // Grand Front Travertine Staircase (4 steps facing +Z)
    for (let st = 0; st < 4; st++) {
      const stepW = 1.18 - st * 0.06;
      const step = new THREE.Mesh(new THREE.BoxGeometry(stepW, 0.12, 0.22), warmTravertineTrim);
      step.position.set(0, 0.06 + st * 0.115, 2.24 - st * 0.14);
      step.receiveShadow = true;
      g.add(step);
    }

    // Colonnade Rotunda Core + Warm Interior Gallery Windows
    const rotundaCore = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.44, 1.42, 16), travertineMat);
    rotundaCore.position.y = 1.19;
    rotundaCore.castShadow = true;
    rotundaCore.receiveShadow = true;
    g.add(rotundaCore);

    const thWinMat = new THREE.MeshStandardMaterial({
      map: archedWinMaps.map,
      roughnessMap: archedWinMaps.roughnessMap,
      emissiveMap: archedWinMaps.map,
      emissive: new THREE.Color(0xffb454),
      emissiveIntensity: 1.15,
      roughness: 0.35,
      metalness: 0.1,
    });
    windowMats.townhall.push(thWinMat);

    // 12 Fluted Columns with Plinth Bases & Burnished-Brass Capitals (InstancedMesh!)
    const colCount = 12;
    const colBaseInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.12, 0.22), warmTravertineTrim, colCount);
    const colShaftInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.075, 0.092, 1.28, 10),
      warmTravertineTrim,
      colCount
    );
    const colCapInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.135, 0.08, 0.14, 8), brassMat, colCount);
    colShaftInst.castShadow = true;
    for (let i = 0; i < colCount; i++) {
      const a = (i / colCount) * Math.PI * 2 + Math.PI / 12;
      const r = 1.76;
      const cx = Math.sin(a) * r;
      const cz = Math.cos(a) * r;
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(1, 1, 1);

      dummy.position.set(cx, 0.54, cz);
      dummy.updateMatrix();
      colBaseInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(cx, 1.24, cz);
      dummy.updateMatrix();
      colShaftInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(cx, 1.92, cz);
      dummy.updateMatrix();
      colCapInst.setMatrixAt(i, dummy.matrix);
    }
    colBaseInst.instanceMatrix.needsUpdate = true;
    colShaftInst.instanceMatrix.needsUpdate = true;
    colCapInst.instanceMatrix.needsUpdate = true;
    g.add(colBaseInst, colShaftInst, colCapInst);

    // Stepped Entablature Cornice + Brass Frieze Band
    const corniceStone = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 1.92, 0.22, 16), warmTravertineTrim);
    corniceStone.position.y = 2.08;
    corniceStone.castShadow = true;
    g.add(corniceStone);

    const corniceBrass = new THREE.Mesh(new THREE.CylinderGeometry(2.02, 2.0, 0.08, 16), brassMat);
    corniceBrass.position.y = 2.22;
    g.add(corniceBrass);

    // VERTICAL (NON-TAPERED!) Faceted Octagonal Upper Lantern — ZERO window V-notch clipping!
    const lanternRadius = 1.18;
    const lanternHeight = 1.72;
    const lanternBottomY = 2.26;
    const lantern = new THREE.Mesh(
      new THREE.CylinderGeometry(lanternRadius, lanternRadius, lanternHeight, 8),
      travertineMat
    );
    lantern.position.y = lanternBottomY + lanternHeight * 0.5;
    lantern.castShadow = true;
    lantern.receiveShadow = true;
    g.add(lantern);

    // 8 Vertical Brass Corner Ribs positioned cleanly on octagonal vertices (InstancedMesh)
    const finInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.085, lanternHeight + 0.06, 0.11), brassMat, 8);
    for (let i = 0; i < 8; i++) {
      // Three.js CylinderGeometry(8) vertices are at angle = i * PI/4
      const a = (i / 8) * Math.PI * 2;
      dummy.position.set(Math.sin(a) * lanternRadius, lanternBottomY + lanternHeight * 0.5, Math.cos(a) * lanternRadius);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      finInst.setMatrixAt(i, dummy.matrix);
    }
    finInst.instanceMatrix.needsUpdate = true;
    g.add(finInst);

    // 8 Properly Recessed Tall Arched Windows flush on the 8 vertical octagon faces!
    // Flat face normals of CylinderGeometry(8) sit at a = (i + 0.5) * PI/4, apothem = r * cos(PI/8)
    const apothem = lanternRadius * Math.cos(Math.PI / 8); // ~1.090
    const archFrameGeo = createRoundedArchFrameGeometry(0.66, 1.32, 0.44, 1.14, 0.09);
    const archPaneGeo = createRoundedArchPaneGeometry(0.45, 1.15);
    const archFrameInst = new THREE.InstancedMesh(archFrameGeo, warmTravertineTrim, 8);
    const archPaneInst = new THREE.InstancedMesh(archPaneGeo, thWinMat, 8);

    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(1, 1, 1);

      // Stone arch frame projects cleanly outward from vertical face (apothem -> apothem + 0.09)
      dummy.position.set(Math.sin(a) * (apothem - 0.01), lanternBottomY + 0.2, Math.cos(a) * (apothem - 0.01));
      dummy.updateMatrix();
      archFrameInst.setMatrixAt(i, dummy.matrix);

      // Recessed arched glowing glass sits cleanly INSIDE the arch frame at apothem + 0.025 (ZERO clipping!)
      dummy.position.set(Math.sin(a) * (apothem + 0.028), lanternBottomY + 0.22, Math.cos(a) * (apothem + 0.028));
      dummy.updateMatrix();
      archPaneInst.setMatrixAt(i, dummy.matrix);
    }
    archFrameInst.instanceMatrix.needsUpdate = true;
    archPaneInst.instanceMatrix.needsUpdate = true;
    g.add(archFrameInst, archPaneInst);

    // Upper Lantern Cornice Ring
    const topCornice = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.22, 0.14, 8), brassMat);
    topCornice.position.y = lanternBottomY + lanternHeight + 0.07;
    g.add(topCornice);

    // Sculpted Ribbed Burnished-Copper/Brass Ogee Pavilion Cupola (NOT a traffic cone!)
    const cupolaBaseY = lanternBottomY + lanternHeight + 0.12;
    const cupola = new THREE.Mesh(createOgeeDomeGeometry(1.18, 1.12, 24), copperCupolaMat);
    cupola.position.y = cupolaBaseY;
    cupola.castShadow = true;
    g.add(cupola);

    // 8 Delicate Meridian Ribs curving along the cupola
    const ribPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 12; s++) {
      const t = s / 12;
      const r = 1.2 * Math.sin(Math.pow(1 - t, 0.76) * Math.PI * 0.56);
      ribPts.push(new THREE.Vector3(r, Math.pow(t, 0.92) * 1.12, 0));
    }
    const cupolaRibGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 14, 0.024, 5, false);
    const cupolaRibInst = new THREE.InstancedMesh(cupolaRibGeo, brassMat, 8);
    for (let i = 0; i < 8; i++) {
      dummy.position.set(0, cupolaBaseY, 0);
      dummy.rotation.set(0, (i / 8) * Math.PI * 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cupolaRibInst.setMatrixAt(i, dummy.matrix);
    }
    cupolaRibInst.instanceMatrix.needsUpdate = true;
    g.add(cupolaRibInst);

    // Properly Mirrored Layered Golden Phoenix Wings Monument (ZERO negative scale!)
    phoenixWings = new THREE.Group();
    const rightWingGeo = createPhoenixWingGeometry(false);
    const leftWingGeo = createPhoenixWingGeometry(true);
    const wingMat = mat(0xebb95e, 0.24, 0.86, 0xc9822d, 0.22);

    const rOuter = new THREE.Mesh(rightWingGeo, wingMat);
    rOuter.position.set(0.32, 0.15, 0);
    rOuter.scale.set(0.76, 0.76, 0.76);
    rOuter.rotation.y = -0.22;

    const lOuter = new THREE.Mesh(leftWingGeo, wingMat);
    lOuter.position.set(-0.32, 0.15, 0);
    lOuter.scale.set(0.76, 0.76, 0.76);
    lOuter.rotation.y = 0.22;

    // Inner secondary feather layer for sculptural richness
    const rInner = new THREE.Mesh(rightWingGeo, brassMat);
    rInner.position.set(0.24, 0.04, 0.09);
    rInner.scale.set(0.54, 0.54, 0.65);
    rInner.rotation.y = -0.34;

    const lInner = new THREE.Mesh(leftWingGeo, brassMat);
    lInner.position.set(-0.24, 0.04, 0.09);
    lInner.scale.set(0.54, 0.54, 0.65);
    lInner.rotation.y = 0.34;

    phoenixWings.add(lOuter, rOuter, lInner, rInner);
    phoenixWings.position.y = cupolaBaseY + 1.38;
    phoenixWings.userData.noMerge = true;
    g.add(phoenixWings);

    // Rotating Brushed-Brass Astrolabe Rings + Faceted Glowing Ember Crystal
    astrolabe1 = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.03, 8, 40), brassMat);
    astrolabe1.position.y = cupolaBaseY + 1.56;
    astrolabe1.userData.noMerge = true;
    g.add(astrolabe1);

    astrolabe2 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.026, 8, 32), brassMat);
    astrolabe2.position.y = cupolaBaseY + 1.56;
    astrolabe2.userData.noMerge = true;
    g.add(astrolabe2);

    const flameMat = mat(0xffb462, 0.14, 0.12, 0xff7830, 1.9);
    windowMats.townhall.push(flameMat);
    phoenixCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), flameMat);
    phoenixCrystal.position.y = cupolaBaseY + 1.56;
    phoenixCrystal.userData.noMerge = true;
    g.add(phoenixCrystal);

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'townhall');
    scene.add(g);
    groups.townhall = g;
  }

  // =========================================================================
  // 2. THE MASJID (East — Authentic Erbil Travertine Sanctuary & Gold Dome)
  // =========================================================================
  {
    const place = getPlacement('masjid');
    const g = new THREE.Group();
    addSelectionRing(g, 'masjid', place.ringRadius);

    // REALISTIC burnished gold dome material — STRICTLY EXCLUDED from windowMats.masjid!
    const goldDomeMat = new THREE.MeshStandardMaterial({
      color: 0xe2b354,
      roughness: 0.22,
      metalness: 0.88,
      emissive: 0x3b2608,
      emissiveIntensity: 0.08,
    });
    const archGlowMat = new THREE.MeshStandardMaterial({
      map: archedWinMaps.map,
      roughnessMap: archedWinMaps.roughnessMap,
      emissiveMap: archedWinMaps.map,
      emissive: new THREE.Color(0xffbe5c),
      emissiveIntensity: 1.25,
      roughness: 0.3,
    });
    windowMats.masjid.push(archGlowMat);

    // Grounded Travertine Courtyard Terrace Platform + Front Entry Steps
    const terrace = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.22, 3.85), warmTravertineTrim);
    terrace.position.set(0, 0.11, 0.25);
    terrace.receiveShadow = true;
    terrace.castShadow = true;
    g.add(terrace);

    const entrySteps = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.12, 0.34), warmTravertineTrim);
    entrySteps.position.set(0, 0.06, 2.28);
    entrySteps.receiveShadow = true;
    g.add(entrySteps);

    // Low Carved Courtyard Enclosure Walls framing the front ablution courtyard
    for (const sx of [-1.68, 1.68]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 1.5), travertineMat);
      sideWall.position.set(sx, 0.43, 1.38);
      sideWall.castShadow = true;
      g.add(sideWall);
    }
    for (const fx of [-1.18, 1.18]) {
      const frontWall = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.42, 0.16), travertineMat);
      frontWall.position.set(fx, 0.43, 2.08);
      g.add(frontWall);
    }

    // Miniature Central Octagonal Ablution Fountain (Shadirvan) in Front Courtyard
    const shadirvanBasin = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.24, 8), warmTravertineTrim);
    shadirvanBasin.position.set(0, 0.34, 1.48);
    g.add(shadirvanBasin);

    const shadirvanWater = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 0.04, 8),
      mat(0x2d7b8c, 0.12, 0.45, 0x163d4a, 0.18)
    );
    shadirvanWater.position.set(0, 0.45, 1.48);
    g.add(shadirvanWater);

    const shadirvanCanopy = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.26, 8), goldDomeMat);
    shadirvanCanopy.position.set(0, 0.88, 1.48);
    g.add(shadirvanCanopy);

    const shadirvanCol = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.42, 6), warmTravertineTrim);
    shadirvanCol.position.set(0, 0.62, 1.48);
    g.add(shadirvanCol);

    // Main Textured Travertine Prayer Hall
    const hall = new THREE.Mesh(new THREE.BoxGeometry(2.78, 1.62, 2.3), travertineMat);
    hall.position.set(0, 1.03, -0.45);
    hall.castShadow = true;
    hall.receiveShadow = true;
    g.add(hall);

    // Stepped Merlon Parapet Roofline (InstancedMesh crenellations!)
    const merlonPositions: Array<[number, number]> = [];
    for (let i = -4; i <= 4; i++) {
      merlonPositions.push([i * 0.32, 0.68]);
      merlonPositions.push([i * 0.32, -1.58]);
    }
    for (let j = -3; j <= 2; j++) {
      merlonPositions.push([-1.36, -0.45 + j * 0.34]);
      merlonPositions.push([1.36, -0.45 + j * 0.34]);
    }
    const merlonInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.18, 0.18, 0.14),
      warmTravertineTrim,
      merlonPositions.length
    );
    merlonPositions.forEach(([mx, mz], i) => {
      dummy.position.set(mx, 1.92, mz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      merlonInst.setMatrixAt(i, dummy.matrix);
    });
    merlonInst.instanceMatrix.needsUpdate = true;
    g.add(merlonInst);

    // Projecting Central PishtaQ Iwan Portal with TRUE Pointed Islamic Ogee Archway!
    const iwanFrameGeo = createPointedArchFrameGeometry(1.24, 1.72, 0.84, 1.38, 0.28);
    const iwanPortal = new THREE.Mesh(iwanFrameGeo, warmTravertineTrim);
    iwanPortal.position.set(0, 0.22, 0.66);
    iwanPortal.castShadow = true;
    g.add(iwanPortal);

    const iwanPane = new THREE.Mesh(createPointedArchPaneGeometry(0.84, 1.38), archGlowMat);
    iwanPane.position.set(0, 0.22, 0.72);
    g.add(iwanPane);

    // Flanking Pointed-Arch Arcade Bays (Front left/right + Side facades for 360° craft!)
    const sideArchFrameGeo = createPointedArchFrameGeometry(0.62, 1.12, 0.4, 0.86, 0.12);
    const sideArchPaneGeo = createPointedArchPaneGeometry(0.4, 0.86);
    const arcadeSpecs: Array<[number, number, number, number]> = [
      [-0.98, 0.34, 0.68, 0],
      [0.98, 0.34, 0.68, 0],
      [-1.38, 0.34, -0.1, -Math.PI / 2],
      [-1.38, 0.34, -0.82, -Math.PI / 2],
      [1.38, 0.34, -0.1, Math.PI / 2],
      [1.38, 0.34, -0.82, Math.PI / 2],
    ];
    for (const [ax, ay, az, ry] of arcadeSpecs) {
      const f = new THREE.Mesh(sideArchFrameGeo, warmTravertineTrim);
      f.position.set(ax, ay, az);
      f.rotation.y = ry;
      g.add(f);

      const p = new THREE.Mesh(sideArchPaneGeo, archGlowMat);
      const nx = Math.sin(ry) * 0.04;
      const nz = Math.cos(ry) * 0.04;
      p.position.set(ax + nx, ay, az + nz);
      p.rotation.y = ry;
      g.add(p);
    }

    // 16-Sided Clerestory Drum with 8 Glowing Arched Clerestory Windows
    const drumY = 1.84;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.12, 0.48, 16), warmTravertineTrim);
    drum.position.set(0, drumY + 0.24, -0.45);
    drum.castShadow = true;
    g.add(drum);

    const clWinGeo = createPointedArchPaneGeometry(0.22, 0.3);
    const clWinInst = new THREE.InstancedMesh(clWinGeo, archGlowMat, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      dummy.position.set(Math.sin(a) * 1.1, drumY + 0.08, -0.45 + Math.cos(a) * 1.1);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      clWinInst.setMatrixAt(i, dummy.matrix);
    }
    clWinInst.instanceMatrix.needsUpdate = true;
    g.add(clWinInst);

    // Ribbed Burnished-Gold Pointed Islamic Lathe Dome (NEVER in windowMats!)
    const domeBaseY = drumY + 0.45;
    const dome = new THREE.Mesh(createOgeeDomeGeometry(1.1, 1.48, 32), goldDomeMat);
    dome.position.set(0, domeBaseY, -0.45);
    dome.castShadow = true;
    g.add(dome);

    // 12 Delicate Raised Gold Dome Ribs (InstancedMesh)
    const dRibPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 12; s++) {
      const t = s / 12;
      const r = 1.115 * Math.sin(Math.pow(1 - t, 0.76) * Math.PI * 0.56);
      dRibPts.push(new THREE.Vector3(r, Math.pow(t, 0.92) * 1.48, 0));
    }
    const dRibGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(dRibPts), 14, 0.018, 5, false);
    const dRibInst = new THREE.InstancedMesh(dRibGeo, brassMat, 12);
    for (let i = 0; i < 12; i++) {
      dummy.position.set(0, domeBaseY, -0.45);
      dummy.rotation.set(0, (i / 12) * Math.PI * 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dRibInst.setMatrixAt(i, dummy.matrix);
    }
    dRibInst.instanceMatrix.needsUpdate = true;
    g.add(dRibInst);

    // Tiered Brass Finial & Crescent atop Main Dome
    const finialShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 0.48, 8), goldDomeMat);
    finialShaft.position.set(0, domeBaseY + 1.66, -0.45);
    g.add(finialShaft);

    const crescent = new THREE.Mesh(
      new THREE.TorusGeometry(0.15, 0.032, 8, 20, Math.PI * 1.45),
      brassMat
    );
    crescent.position.set(0, domeBaseY + 1.98, -0.45);
    crescent.rotation.z = 0.55;
    g.add(crescent);

    // Twin Slender Front-Flank Minarets with Corbelled Sherefe Balconies & Lantern Galleries
    for (const mx of [-1.52, 1.52]) {
      const mz = 0.48;
      const mBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.95, 0.56), warmTravertineTrim);
      mBase.position.set(mx, 0.68, mz);
      mBase.castShadow = true;
      g.add(mBase);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 2.75, 12), travertineMat);
      shaft.position.set(mx, 2.5, mz);
      shaft.castShadow = true;
      g.add(shaft);

      // Corbelled muqarnas-style stepped sherefe balcony
      const corbel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.21, 0.2, 12), warmTravertineTrim);
      corbel.position.set(mx, 3.66, mz);
      g.add(corbel);

      const balcRail = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.36, 0.14, 12), brassMat);
      balcRail.position.set(mx, 3.82, mz);
      g.add(balcRail);

      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.46, 8), archGlowMat);
      lantern.position.set(mx, 4.1, mz);
      g.add(lantern);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.78, 12), goldDomeMat);
      cap.position.set(mx, 4.7, mz);
      cap.castShadow = true;
      g.add(cap);
    }

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'masjid');
    scene.add(g);
    groups.masjid = g;
  }

  // =========================================================================
  // 3. IRON LOFT GYM (North-West — Brick Warehouse + Sawtooth Skylights + Grounded Rack)
  // =========================================================================
  {
    const place = getPlacement('gym');
    const g = new THREE.Group();
    addSelectionRing(g, 'gym', place.ringRadius);

    const brickMat = new THREE.MeshStandardMaterial({
      map: brickCharcoalMaps.map,
      bumpMap: brickCharcoalMaps.bumpMap,
      bumpScale: 0.036,
      roughnessMap: brickCharcoalMaps.roughnessMap,
      roughness: 0.84,
      metalness: 0.1,
    });
    const standingSeamMat = new THREE.MeshStandardMaterial({
      map: standingSeamMaps.map,
      bumpMap: standingSeamMaps.bumpMap,
      bumpScale: 0.025,
      roughness: 0.46,
      metalness: 0.62,
    });
    const gymWinMat = new THREE.MeshStandardMaterial({
      map: loftWinMaps.map,
      roughnessMap: loftWinMaps.roughnessMap,
      emissiveMap: loftWinMaps.map,
      emissive: new THREE.Color(0xff9c48),
      emissiveIntensity: 1.15,
      roughness: 0.24,
      metalness: 0.18,
    });
    const skylightMat = new THREE.MeshStandardMaterial({
      color: 0xffdfb0,
      emissive: new THREE.Color(0xffb45a),
      emissiveIntensity: 1.1,
      roughness: 0.15,
      metalness: 0.2,
    });
    windowMats.gym.push(gymWinMat, skylightMat);

    // Concrete Water-Table Plinth + Entry Steps
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.26, 2.5), basaltMat);
    plinth.position.y = 0.13;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    g.add(plinth);

    // Main Weathered Charcoal-Brick Warehouse Hall
    const hall = new THREE.Mesh(new THREE.BoxGeometry(2.96, 1.78, 2.28), brickMat);
    hall.position.y = 1.15;
    hall.castShadow = true;
    hall.receiveShadow = true;
    g.add(hall);

    // Stone Corner Quoins & Steel I-Beam Pilasters (InstancedMesh)
    const quoinGeo = new THREE.BoxGeometry(0.18, 1.82, 0.18);
    const quoinInst = new THREE.InstancedMesh(quoinGeo, warmTravertineTrim, 4);
    const corners: Array<[number, number]> = [
      [-1.46, 1.12],
      [1.46, 1.12],
      [-1.46, -1.12],
      [1.46, -1.12],
    ];
    corners.forEach(([cx, cz], i) => {
      dummy.position.set(cx, 1.15, cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      quoinInst.setMatrixAt(i, dummy.matrix);
    });
    quoinInst.instanceMatrix.needsUpdate = true;
    g.add(quoinInst);

    for (const px of [-0.62, 0.62]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.84, 2.34), darkIronMat);
      pilaster.position.set(px, 1.15, 0);
      g.add(pilaster);
    }

    // Recessed Multi-Pane Industrial Loft Glass Facades (Front, Back & Sides)
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.52, 1.32, 0.08), gymWinMat);
    frontGlass.position.set(0, 1.14, 1.13);
    g.add(frontGlass);

    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.12, 0.08), gymWinMat);
    backGlass.position.set(0, 1.18, -1.13);
    g.add(backGlass);

    // Cantilevered Black-Steel Entrance Canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.08, 0.48), darkIronMat);
    canopy.position.set(0, 1.56, 1.34);
    canopy.castShadow = true;
    g.add(canopy);

    // TRUE SAWTOOTH FACTORY ROOF on Rear Half (z = -1.10 .. -0.04) WITH Bright Skylight Glass!
    // Completely separated from front rooftop turf deck (ZERO clipping!)
    const sawShape = new THREE.Shape();
    sawShape.moveTo(0, 0);
    sawShape.lineTo(0.92, 0);
    sawShape.lineTo(0.92, 0.62);
    sawShape.closePath();
    const sawBayGeo = new THREE.ExtrudeGeometry(sawShape, { depth: 1.06, bevelEnabled: false });

    for (let i = 0; i < 3; i++) {
      const bx = -1.38 + i * 0.92;
      const bay = new THREE.Mesh(sawBayGeo, standingSeamMat);
      bay.position.set(bx, 2.04, -1.1);
      bay.castShadow = true;
      g.add(bay);

      // Glowing vertical skylight glass closing the steep face of each sawtooth bay!
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.54, 0.98), skylightMat);
      glass.position.set(bx + 0.915, 2.33, -0.57);
      g.add(glass);
    }

    // Front Rooftop Functional Training Deck (z = +0.02 .. +1.08, y = 2.04 — ZERO clipping with sawtooth!)
    const turf = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.05, 1.02), mat(0x3f6541, 0.92, 0.02));
    turf.position.set(0, 2.065, 0.56);
    turf.receiveShadow = true;
    g.add(turf);

    // Perimeter Black-Steel Rooftop Safety Railing
    const frontRailTop = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.045, 0.045), darkIronMat);
    frontRailTop.position.set(0, 2.38, 1.1);
    g.add(frontRailTop);
    for (const rx of [-1.42, 1.42]) {
      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 1.12), darkIronMat);
      sideRail.position.set(rx, 2.38, 0.56);
      g.add(sideRail);
    }
    const postInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.36, 0.045), darkIronMat, 6);
    const rPosts: Array<[number, number]> = [
      [-1.42, 1.1],
      [-0.48, 1.1],
      [0.48, 1.1],
      [1.42, 1.1],
      [-1.42, 0.04],
      [1.42, 0.04],
    ];
    rPosts.forEach(([px, pz], i) => {
      dummy.position.set(px, 2.21, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
    });
    postInst.instanceMatrix.needsUpdate = true;
    g.add(postInst);

    // GROUNDED Heavy Steel Squat-Rack / Barbell Pedestal holding the Sculpted Olympic Barbell!
    const rackGroup = new THREE.Group();
    // Base runner rails firmly seated on the turf (y = 2.09)
    for (const sx of [-0.56, 0.56]) {
      const runner = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.72), darkIronMat);
      runner.position.set(sx, 2.12, 0.56);
      rackGroup.add(runner);

      // Front & rear heavy steel uprights
      const uprightFront = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.88, 0.08), darkIronMat);
      uprightFront.position.set(sx, 2.56, 0.76);
      uprightFront.castShadow = true;
      rackGroup.add(uprightFront);

      const uprightRear = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.88, 0.08), darkIronMat);
      uprightRear.position.set(sx, 2.56, 0.36);
      uprightRear.castShadow = true;
      rackGroup.add(uprightRear);

      // Top tie-bar & J-hook cradle supporting the barbell directly!
      const sideTie = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.44), darkIronMat);
      sideTie.position.set(sx, 2.98, 0.56);
      rackGroup.add(sideTie);

      const jHook = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.14), brassMat);
      jHook.position.set(sx, 2.66, 0.78);
      rackGroup.add(jHook);
    }
    const pullupBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.18, 8), darkIronMat);
    pullupBar.rotation.z = Math.PI / 2;
    pullupBar.position.set(0, 2.98, 0.36);
    rackGroup.add(pullupBar);

    // Sculpted Olympic Barbell resting solidly inside the J-hooks (y = 2.71, z = 0.78 — ZERO levitation!)
    const chrome = mat(0xdfdbd4, 0.16, 0.92);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 2.25, 12), chrome);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 2.71, 0.78);
    rackGroup.add(bar);

    const emberPlate = mat(0xe36c36, 0.32, 0.36, 0xdf6a35, 0.16);
    const ironPlate = mat(0x282625, 0.44, 0.58);
    for (const [px, rad, pMat] of [
      [-0.94, 0.36, emberPlate],
      [-0.78, 0.3, ironPlate],
      [0.78, 0.3, ironPlate],
      [0.94, 0.36, emberPlate],
    ] as const) {
      const pl = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.09, 18), pMat);
      pl.rotation.z = Math.PI / 2;
      pl.position.set(px, 2.71, 0.78);
      pl.castShadow = true;
      rackGroup.add(pl);
    }
    g.add(rackGroup);

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'gym');
    scene.add(g);
    groups.gym = g;
  }

  // =========================================================================
  // 4. EMBER SMOKE & FLAVOR HQ — KILN-RED SMOKEHOUSE & GROUNDED OFFSET SMOKER
  // =========================================================================
  {
    const place = getPlacement('restaurant');
    const g = new THREE.Group();
    addSelectionRing(g, 'restaurant', place.ringRadius);

    const brickRedMat = new THREE.MeshStandardMaterial({
      map: brickRedMaps.map,
      bumpMap: brickRedMaps.bumpMap,
      bumpScale: 0.038,
      roughnessMap: brickRedMaps.roughnessMap,
      roughness: 0.84,
      metalness: 0.06,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      map: woodDeckMaps.map,
      bumpMap: woodDeckMaps.bumpMap,
      bumpScale: 0.025,
      roughnessMap: woodDeckMaps.roughnessMap,
      roughness: 0.72,
    });
    const zincRoofMat = new THREE.MeshStandardMaterial({
      map: standingSeamMaps.map,
      bumpMap: standingSeamMaps.bumpMap,
      bumpScale: 0.024,
      roughness: 0.44,
      metalness: 0.6,
    });
    const warmFrontMat = new THREE.MeshStandardMaterial({
      map: smokeWinMaps.map,
      roughnessMap: smokeWinMaps.roughnessMap,
      emissiveMap: smokeWinMaps.map,
      emissive: new THREE.Color(0xff9c42),
      emissiveIntensity: 1.45,
      roughness: 0.25,
    });
    const bulbMat = mat(0xffeab2, 0.14, 0, 0xffaa44, 2.2);
    const coalGlowMat = mat(0xff6b26, 0.2, 0, 0xff4c12, 2.5);
    windowMats.restaurant.push(warmFrontMat, bulbMat, coalGlowMat);

    // Stone-Curbed Oiled-Cedar Patio Terrace (oriented cleanly toward viewer!)
    const deckCurb = new THREE.Mesh(new THREE.BoxGeometry(3.84, 0.14, 3.36), basaltMat);
    deckCurb.position.set(0.16, 0.07, 0.16);
    deckCurb.receiveShadow = true;
    g.add(deckCurb);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.68, 0.1, 3.2), deckMat);
    deck.position.set(0.16, 0.19, 0.16);
    deck.receiveShadow = true;
    g.add(deck);
    const deckTopY = 0.24;

    // Low Perimeter Patio Timber-and-Iron Railing (with wide welcoming front entry gap)
    const timberPostMat = mat(0x4a3120, 0.82);
    for (const [rx, rz, rw, rd] of [
      [-1.62, 0.62, 0.07, 2.15],
      [-1.12, 1.68, 1.04, 0.07],
      [1.22, 1.68, 1.44, 0.07],
      [1.92, 0.62, 0.07, 2.15],
    ] as const) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.06, rd), timberPostMat);
      rail.position.set(rx, deckTopY + 0.36, rz);
      g.add(rail);
    }

    // SOLID CLOSED-GABLE Kiln-Red Brick Smokehouse (ZERO hollow roof gaps!)
    const houseGeo = createGabledHouseBodyGeometry(2.38, 1.54, 1.92, 0.68);
    const mainHouse = new THREE.Mesh(houseGeo, brickRedMat);
    mainHouse.position.set(-0.34, deckTopY, -0.34);
    mainHouse.castShadow = true;
    mainHouse.receiveShadow = true;
    g.add(mainHouse);

    // Standing-Seam Dark Zinc Pitched Roof + Sculpted Rooftop Smoke-Vent Cupola
    const roofSlopeLen = Math.hypot(0.96, 0.68) + 0.32;
    const roofAngle = Math.atan2(0.68, 0.96);
    for (const side of [-1, 1]) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.1, roofSlopeLen), zincRoofMat);
      roof.position.set(-0.34, deckTopY + 1.54 + 0.68 * 0.44, -0.34 + side * 0.54);
      roof.rotation.x = side * roofAngle;
      roof.castShadow = true;
      g.add(roof);
    }
    const ventCupola = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 0.56), darkIronMat);
    ventCupola.position.set(-0.34, deckTopY + 2.32, -0.34);
    g.add(ventCupola);
    const ventCap = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.24, 4), zincRoofMat);
    ventCap.rotation.y = Math.PI / 4;
    ventCap.position.set(-0.34, deckTopY + 2.58, -0.34);
    g.add(ventCap);

    // Overhanging Timber-and-Brass Storefront Awning & Tavern Windows
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.08, 0.54), timberPostMat);
    awning.position.set(-0.34, deckTopY + 1.32, 0.84);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    g.add(awning);

    const fasciaBrass = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.09, 0.06), brassMat);
    fasciaBrass.position.set(-0.34, deckTopY + 1.28, 1.1);
    g.add(fasciaBrass);

    const storefront = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.96, 0.08), warmFrontMat);
    storefront.position.set(-0.34, deckTopY + 0.68, 0.63);
    g.add(storefront);

    const backWin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.66, 0.08), warmFrontMat);
    backWin.position.set(-0.34, deckTopY + 0.88, -1.31);
    g.add(backWin);

    // Patio Posts + PHYSICALLY MODELED SAGGING CATENARY CABLE + Edison Bulbs (ZERO floating bulbs!)
    const patioPostCoords: Array<[number, number]> = [
      [-1.56, 1.64],
      [0.64, 1.64],
      [1.86, 1.64],
      [1.86, -0.45],
    ];
    for (const [px, pz] of patioPostCoords) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 1.56, 6), timberPostMat);
      post.position.set(px, deckTopY + 0.78, pz);
      post.castShadow = true;
      g.add(post);
    }

    // Two catenary cable spans: front span (-1.56 -> +0.64) and right span (+0.64 -> +1.86)
    const spanDefs: Array<[THREE.Vector3, THREE.Vector3, number]> = [
      [new THREE.Vector3(-1.56, deckTopY + 1.52, 1.64), new THREE.Vector3(0.64, deckTopY + 1.52, 1.64), 5],
      [new THREE.Vector3(0.64, deckTopY + 1.52, 1.64), new THREE.Vector3(1.86, deckTopY + 1.52, 1.64), 4],
    ];
    const bulbPositions: THREE.Vector3[] = [];
    for (const [pA, pB, count] of spanDefs) {
      const mid = pA.clone().lerp(pB, 0.5);
      mid.y -= 0.24;
      const curve = new THREE.CatmullRomCurve3([pA, mid, pB]);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.014, 5, false), darkIronMat);
      g.add(cable);

      for (let i = 1; i <= count; i++) {
        const u = i / (count + 1);
        const pt = curve.getPoint(u);
        bulbPositions.push(pt);
      }
    }
    const bulbInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.068, 8, 8), bulbMat, bulbPositions.length);
    const socketInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.07, 6),
      darkIronMat,
      bulbPositions.length
    );
    bulbPositions.forEach((pt, i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(pt.x, pt.y - 0.035, pt.z);
      dummy.updateMatrix();
      socketInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(pt.x, pt.y - 0.1, pt.z);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);
    });
    socketInst.instanceMatrix.needsUpdate = true;
    bulbInst.instanceMatrix.needsUpdate = true;
    g.add(socketInst, bulbInst);

    // 3 Candlelit Cedar Dining Tables WITH Stools (InstancedMesh stools!)
    const tableCoords: Array<[number, number]> = [
      [-1.08, 1.24],
      [-0.14, 1.24],
      [0.82, 1.24],
    ];
    const stoolSeatInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.05, 8),
      timberPostMat,
      tableCoords.length * 2
    );
    const stoolLegInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.025, 0.04, 0.26, 6),
      darkIronMat,
      tableCoords.length * 2
    );
    let si = 0;
    for (const [tx, tz] of tableCoords) {
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.4), timberPostMat);
      top.position.set(tx, deckTopY + 0.4, tz);
      g.add(top);

      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.38, 6), darkIronMat);
      leg.position.set(tx, deckTopY + 0.19, tz);
      g.add(leg);

      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 6), bulbMat);
      candle.position.set(tx, deckTopY + 0.48, tz);
      g.add(candle);

      // Two stools flanking each dining table
      for (const dz of [-0.28, 0.28]) {
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.position.set(tx, deckTopY + 0.27, tz + dz);
        dummy.updateMatrix();
        stoolSeatInst.setMatrixAt(si, dummy.matrix);

        dummy.position.set(tx, deckTopY + 0.13, tz + dz);
        dummy.updateMatrix();
        stoolLegInst.setMatrixAt(si, dummy.matrix);
        si++;
      }
    }
    stoolSeatInst.instanceMatrix.needsUpdate = true;
    stoolLegInst.instanceMatrix.needsUpdate = true;
    g.add(stoolSeatInst, stoolLegInst);

    // HERO SCULPTED TEXAS-STYLE OFFSET BARREL SMOKER (100% GROUNDED ON IRON LEGS & SPOKED WHEELS!)
    const smX = 1.32;
    const smZ = 0.06;
    const barrelY = deckTopY + 0.68;

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.08, 18), darkIronMat);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(smX, barrelY, smZ);
    barrel.castShadow = true;
    g.add(barrel);

    // Brass smoker lid handle & thermometer dial on viewer-facing front!
    const lidHandle = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.045, 0.05), brassMat);
    lidHandle.position.set(smX, barrelY + 0.16, smZ + 0.38);
    g.add(lidHandle);

    // 4 Sturdy Iron Cradle Legs planting smoker firmly onto cedar deck
    for (const [lx, lz] of [
      [smX - 0.36, smZ - 0.24],
      [smX - 0.36, smZ + 0.24],
      [smX + 0.36, smZ - 0.24],
      [smX + 0.36, smZ + 0.24],
    ] as const) {
      const sLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.56, 6), darkIronMat);
      sLeg.position.set(lx, deckTopY + 0.28, lz);
      g.add(sLeg);
    }
    // Lower iron firewood shelf & 2 spoked steel wheels touching the cedar deck!
    const smokerShelf = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 0.44), darkIronMat);
    smokerShelf.position.set(smX, deckTopY + 0.18, smZ);
    g.add(smokerShelf);

    for (const wz of [smZ - 0.27, smZ + 0.27]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.028, 6, 16), darkIronMat);
      wheel.position.set(smX - 0.36, deckTopY + 0.19, wz);
      g.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 8), brassMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(smX - 0.36, deckTopY + 0.19, wz);
      g.add(hub);
    }

    // Grounded Offset Firebox + Glowing Ember Grille
    const firebox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.48), darkIronMat);
    firebox.position.set(smX + 0.72, deckTopY + 0.44, smZ);
    firebox.castShadow = true;
    g.add(firebox);
    for (const fz of [smZ - 0.18, smZ + 0.18]) {
      const fbLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.24, 6), darkIronMat);
      fbLeg.position.set(smX + 0.86, deckTopY + 0.12, fz);
      g.add(fbLeg);
    }
    const emberGrille = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.3), coalGlowMat);
    emberGrille.position.set(smX + 0.96, deckTopY + 0.42, smZ);
    g.add(emberGrille);

    // Tall Riveted Smokestack + Soft Curling Translucent Woodsmoke Wisps!
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 1.88, 10), darkIronMat);
    stack.position.set(smX - 0.38, barrelY + 0.98, smZ);
    stack.castShadow = true;
    g.add(stack);
    addSoftSmoke(g, smX - 0.38, barrelY + 2.04, smZ, 7, 0.28, 0.46, 0.42);

    // Covered Oak Firewood Rack neatly stacked right beside the firebox!
    const rackX = 1.46;
    const rackZ = -0.86;
    const logMat = mat(0x7c5132, 0.9);
    const logInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.055, 0.44, 6), logMat, 6);
    for (let i = 0; i < 6; i++) {
      dummy.position.set(rackX - 0.12 + (i % 3) * 0.12, deckTopY + 0.09 + Math.floor(i / 3) * 0.1, rackZ);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      logInst.setMatrixAt(i, dummy.matrix);
    }
    logInst.instanceMatrix.needsUpdate = true;
    g.add(logInst);

    const woodRackRoof = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.04, 0.52), zincRoofMat);
    woodRackRoof.position.set(rackX, deckTopY + 0.44, rackZ);
    woodRackRoof.rotation.x = -0.14;
    g.add(woodRackRoof);

    addCitadelConstructionSite(g, { radius: 1.98, height: 2.55, craneSide: -1 });

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'restaurant');
    scene.add(g);
    groups.restaurant = g;
  }

  // =========================================================================
  // 5. THE DOJO (South-West — Sweeping Concave Pagoda Eaves + Torii + Zen Garden + Sakura)
  // =========================================================================
  let sakuraPetals!: THREE.Points;
  const sakuraSeeds: BuiltCityLandmarks['animated']['sakuraSeeds'] = [];
  {
    const place = getPlacement('dojo');
    const g = new THREE.Group();
    addSelectionRing(g, 'dojo', place.ringRadius);

    const vermilionMat = mat(0xb83d30, 0.48, 0.14);
    const cedarMat = new THREE.MeshStandardMaterial({
      map: woodDeckMaps.map,
      bumpMap: woodDeckMaps.bumpMap,
      bumpScale: 0.02,
      roughness: 0.7,
    });
    const darkPlasterMat = new THREE.MeshStandardMaterial({
      map: darkPlasterMaps.map,
      bumpMap: darkPlasterMaps.bumpMap,
      bumpScale: 0.02,
      roughness: 0.86,
    });
    const kawaraRoofMat = new THREE.MeshStandardMaterial({
      map: kawaraMaps.map,
      bumpMap: kawaraMaps.bumpMap,
      bumpScale: 0.032,
      roughnessMap: kawaraMaps.roughnessMap,
      roughness: 0.62,
      metalness: 0.16,
    });
    const shojiMat = new THREE.MeshStandardMaterial({
      map: shojiMaps.map,
      roughnessMap: shojiMaps.roughnessMap,
      emissiveMap: shojiMaps.map,
      emissive: new THREE.Color(0xffb85e),
      emissiveIntensity: 1.25,
      roughness: 0.42,
    });
    windowMats.dojo.push(shojiMat);

    // Raked White Zen Gravel Garden Pad fronting the Dojo
    const zenBorder = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.12, 1.56), basaltMat);
    zenBorder.position.set(0.18, 0.06, 1.62);
    zenBorder.receiveShadow = true;
    g.add(zenBorder);

    const zenGravel = new THREE.Mesh(
      new THREE.BoxGeometry(3.26, 0.04, 1.36),
      new THREE.MeshStandardMaterial({ map: zenGravelTex, roughness: 0.94, metalness: 0.02 })
    );
    zenGravel.position.set(0.18, 0.13, 1.62);
    zenGravel.receiveShadow = true;
    g.add(zenGravel);

    // Stepping Stones leading from Torii Gate to Dojo Front Steps
    for (const sz of [1.92, 1.58, 1.24]) {
      const stonePad = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.05, 8), basaltMat);
      stonePad.position.set(0, 0.155, sz);
      g.add(stonePad);
    }

    // Carved Stone Toro Garden Lantern in Zen Garden
    const toroX = -1.08;
    const toroZ = 1.66;
    const toroPed = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.44, 6), warmTravertineTrim);
    toroPed.position.set(toroX, 0.36, toroZ);
    const toroGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.14), shojiMat);
    toroGlow.position.set(toroX, 0.66, toroZ);
    const toroCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 6), basaltMat);
    toroCap.position.set(toroX, 0.82, toroZ);
    g.add(toroPed, toroGlow, toroCap);

    // Raised Dry-Stacked Dark Basalt Plinth + Wide Front Stone Steps
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.36, 2.48), basaltMat);
    plinth.position.set(0, 0.18, -0.22);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const steps = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.2, 0.36), basaltMat);
    steps.position.set(0, 0.1, 1.12);
    g.add(steps);

    // Warm Oiled-Cedar Wraparound Engawa Veranda Deck
    const engawa = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.09, 2.38), cedarMat);
    engawa.position.set(0, 0.405, -0.22);
    engawa.receiveShadow = true;
    g.add(engawa);

    // Ground Floor Pavilion + Vermilion Corner Pillars + Glowing Kumiko Shoji Screens (Front & Sides!)
    const floor1 = new THREE.Mesh(new THREE.BoxGeometry(2.16, 1.18, 1.84), darkPlasterMat);
    floor1.position.set(0, 1.04, -0.22);
    floor1.castShadow = true;
    g.add(floor1);

    const frontShoji = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.94, 0.06), shojiMat);
    frontShoji.position.set(0, 1.02, 0.71);
    g.add(frontShoji);

    const backShoji = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.82, 0.06), shojiMat);
    backShoji.position.set(0, 1.04, -1.15);
    g.add(backShoji);

    for (const sx of [-1.09, 1.09]) {
      const sideShoji = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.86, 1.32), shojiMat);
      sideShoji.position.set(sx, 1.02, -0.22);
      g.add(sideShoji);
    }

    // 8 Vermilion Engawa Pillars (InstancedMesh)
    const pCoords: Array<[number, number]> = [
      [-1.32, 0.86],
      [-0.55, 0.86],
      [0.55, 0.86],
      [1.32, 0.86],
      [-1.32, -1.3],
      [1.32, -1.3],
      [-1.32, -0.22],
      [1.32, -0.22],
    ];
    const pillarInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.062, 0.072, 1.24, 8),
      vermilionMat,
      pCoords.length
    );
    pCoords.forEach(([px, pz], i) => {
      dummy.position.set(px, 1.06, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pillarInst.setMatrixAt(i, dummy.matrix);
    });
    pillarInst.instanceMatrix.needsUpdate = true;
    g.add(pillarInst);

    // Tier 1 TRUE SWEEPING CONCAVE TILED PAGODA ROOF (ZERO stacked LEGO shoeboxes!)
    const roof1 = new THREE.Mesh(createSweptPagodaRoofGeometry(3.45, 2.95, 1.56, 1.36, 0.74, 0.24), kawaraRoofMat);
    roof1.position.set(0, 1.62, -0.22);
    roof1.castShadow = true;
    roof1.receiveShadow = true;
    g.add(roof1);

    // Upper Martial Chamber + Vermilion Trim + Backlit Shoji
    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.72, 1.22), darkPlasterMat);
    upper.position.set(0, 2.66, -0.22);
    upper.castShadow = true;
    g.add(upper);

    const upperShoji = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.48, 0.06), shojiMat);
    upperShoji.position.set(0, 2.66, 0.4);
    g.add(upperShoji);

    // Tier 2 TRUE SWEEPING CONCAVE TILED PAGODA ROOF + Gilded Ridge & End Finials
    const roof2 = new THREE.Mesh(createSweptPagodaRoofGeometry(2.38, 2.08, 0.68, 0.24, 0.72, 0.22), kawaraRoofMat);
    roof2.position.set(0, 2.98, -0.22);
    roof2.castShadow = true;
    g.add(roof2);

    const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.12, 0.16), brassMat);
    ridgeBeam.position.set(0, 3.74, -0.22);
    g.add(ridgeBeam);

    for (const fx of [-0.48, 0.48]) {
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 6), brassMat);
      finial.position.set(fx, 3.88, -0.22);
      finial.rotation.z = fx < 0 ? 0.22 : -0.22;
      g.add(finial);
    }

    // CURVED-LINTEL VERMILION TORII GATE fronting the Zen Garden
    const torii = new THREE.Group();
    for (const tx of [-0.58, 0.58]) {
      const shoe = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.22, 8), basaltMat);
      shoe.position.set(tx, 0.11, 0);
      torii.add(shoe);

      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.076, 1.24, 8), vermilionMat);
      col.position.set(tx, 0.74, 0);
      col.rotation.z = tx < 0 ? -0.04 : 0.04;
      col.castShadow = true;
      torii.add(col);
    }
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.085, 0.1), vermilionMat);
    nuki.position.y = 1.08;
    const gakuzuka = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.11), darkIronMat);
    gakuzuka.position.y = 1.22;
    const kasagi = new THREE.Mesh(createCurvedKasagiGeometry(1.68, 0.12, 0.16, 0.16), darkIronMat);
    kasagi.position.y = 1.32;
    const shimaki = new THREE.Mesh(createCurvedKasagiGeometry(1.56, 0.06, 0.13, 0.12), vermilionMat);
    shimaki.position.y = 1.26;
    torii.add(nuki, gakuzuka, shimaki, kasagi);
    torii.position.set(0, 0.12, 2.28);
    g.add(torii);

    // SCULPTED BRANCHING GNARLED SAKURA CHERRY TREE (Positioned cleanly clear of roof eaves — ZERO clipping!)
    const sakura = new THREE.Group();
    const sBarkMat = mat(0x4a3329, 0.92);
    const trunk1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.15, 1.15, 7), sBarkMat);
    trunk1.position.set(0, 0.56, 0);
    trunk1.rotation.z = -0.18;
    trunk1.castShadow = true;
    sakura.add(trunk1);

    // 3 Diverging Gnarled Branches
    const branchDefs: Array<[number, number, number, number, number, number]> = [
      [0.26, 1.22, 0.08, 0.65, -0.52, 0.18],
      [-0.16, 1.32, -0.1, 0.62, 0.42, -0.2],
      [0.08, 1.38, 0.24, 0.54, -0.18, 0.46],
    ];
    for (const [bx, by, bz, len, rz, rx] of branchDefs) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.068, len, 6), sBarkMat);
      br.position.set(bx, by, bz);
      br.rotation.set(rx, 0, rz);
      sakura.add(br);
    }

    // Layered Pale-Blush Sakura Blossom Clusters (3 delicate tones, sculptural flattened clusters!)
    const blushLight = mat(0xf6cdd8, 0.84, 0.02, 0xd47c94, 0.1);
    const blushMid = mat(0xebafc0, 0.86, 0.02, 0xc76c86, 0.1);
    const blushSoft = mat(0xfbe2e9, 0.82, 0.02, 0xd88ca0, 0.08);
    const clusterDefs: Array<[number, number, number, number, number, THREE.MeshStandardMaterial]> = [
      [0.42, 1.56, 0.14, 0.48, 0.62, blushLight],
      [-0.28, 1.62, -0.16, 0.44, 0.58, blushMid],
      [0.14, 1.82, 0.16, 0.42, 0.6, blushSoft],
      [0.52, 1.38, -0.18, 0.34, 0.56, blushMid],
      [-0.02, 1.54, 0.42, 0.36, 0.58, blushLight],
    ];
    for (const [cx, cy, cz, rad, flatY, cMat] of clusterDefs) {
      const cl = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), cMat);
      cl.position.set(cx, cy, cz);
      cl.scale.set(1.18, flatY, 1.12);
      cl.castShadow = true;
      sakura.add(cl);
    }
    // Placed cleanly outside eaves on right-front corner of Zen garden (zero intersection with pagoda!)
    sakura.position.set(1.94, 0.08, 1.48);
    g.add(sakura);

    // Soft Circular Drifting Sakura Petal Sprites (using softGlowTexture — ZERO square pixels!)
    const rand = mulberry32(42819);
    const pCount = 26;
    const pGeo = new THREE.BufferGeometry();
    const pArr = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      sakuraSeeds.push({
        x: 1.94 + (rand() - 0.5) * 1.45,
        y: 0.45 + rand() * 1.65,
        z: 1.48 + (rand() - 0.5) * 1.45,
        speed: 0.16 + rand() * 0.2,
        phase: rand() * Math.PI * 2,
      });
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    sakuraPetals = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: 0xfad0dc,
        map: softGlowTexture,
        size: 0.2,
        transparent: true,
        opacity: 0.9,
        alphaTest: 0.04,
        depthWrite: false,
      })
    );
    g.add(sakuraPetals);

    addCitadelConstructionSite(g, { radius: 2.1, height: 3.55, craneSide: -1 });

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'dojo');
    scene.add(g);
    groups.dojo = g;
  }

  // =========================================================================
  // 6. UKH UNIVERSITY — COLLEGIATE CLOCKTOWER HALL (North Axial Crown)
  // =========================================================================
  {
    const place = getPlacement('university');
    const g = new THREE.Group();
    addSelectionRing(g, 'university', place.ringRadius);

    const slateRoofMat = new THREE.MeshStandardMaterial({
      map: kawaraMaps.map,
      bumpMap: kawaraMaps.bumpMap,
      bumpScale: 0.03,
      roughnessMap: kawaraMaps.roughnessMap,
      color: 0x3b4454,
      roughness: 0.58,
      metalness: 0.2,
    });

    const uniWinMat = new THREE.MeshStandardMaterial({
      map: archedWinMaps.map,
      roughnessMap: archedWinMaps.roughnessMap,
      emissiveMap: archedWinMaps.map,
      emissive: new THREE.Color(0xffc466),
      emissiveIntensity: 1.25,
      roughness: 0.28,
      metalness: 0.12,
    });

    const clockDialMat = new THREE.MeshStandardMaterial({
      color: 0xffeba8,
      emissive: new THREE.Color(0xffbd4a),
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.1,
    });

    const oakDoorMat = mat(0x5a3b26, 0.72, 0.08);
    windowMats.university.push(uniWinMat, clockDialMat);

    // Stepped Warm Sandstone Plinth + Grand South (+Z) Approach Steps
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.24, 2.74), warmTravertineTrim);
    plinth.position.set(0, 0.12, -0.05);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const porticoDeck = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.24, 0.62), warmTravertineTrim);
    porticoDeck.position.set(0, 0.12, 1.48);
    porticoDeck.castShadow = true;
    porticoDeck.receiveShadow = true;
    g.add(porticoDeck);

    for (let st = 0; st < 3; st++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.64 - st * 0.08, 0.08, 0.22), warmTravertineTrim);
      step.position.set(0, 0.04 + st * 0.08, 1.98 - st * 0.16);
      step.receiveShadow = true;
      g.add(step);
    }

    // Watertight Gabled Sandstone Collegiate Hall Body
    const hallBody = new THREE.Mesh(
      createGabledHouseBodyGeometry(3.26, 1.62, 2.12, 0.72),
      travertineMat
    );
    hallBody.position.set(0, 0.24, -0.14);
    hallBody.castShadow = true;
    hallBody.receiveShadow = true;
    g.add(hallBody);

    // Stone Water-Table Trim & Upper Entablature Cornice
    const waterTable = new THREE.Mesh(new THREE.BoxGeometry(3.38, 0.12, 2.24), warmTravertineTrim);
    waterTable.position.set(0, 0.3, -0.14);
    g.add(waterTable);

    const upperCornice = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.14, 2.28), warmTravertineTrim);
    upperCornice.position.set(0, 1.85, -0.14);
    upperCornice.castShadow = true;
    g.add(upperCornice);

    // Classical Corner Quoins (InstancedMesh)
    const quoinInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 1.62, 0.18), warmTravertineTrim, 4);
    const cornerPts: Array<[number, number]> = [
      [-1.58, 0.88],
      [1.58, 0.88],
      [-1.58, -1.16],
      [1.58, -1.16],
    ];
    cornerPts.forEach(([cx, cz], i) => {
      dummy.position.set(cx, 1.06, cz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      quoinInst.setMatrixAt(i, dummy.matrix);
    });
    quoinInst.instanceMatrix.needsUpdate = true;
    g.add(quoinInst);

    // Dark-Slate Pitched Roof + Brass Ridge Cap + Flanking Academic Dormers
    const roofSlopeLen = Math.hypot(1.06, 0.72) + 0.34;
    const roofAngle = Math.atan2(0.72, 1.06);
    for (const side of [-1, 1]) {
      const slope = new THREE.Mesh(new THREE.BoxGeometry(3.54, 0.1, roofSlopeLen), slateRoofMat);
      slope.position.set(0, 1.86 + 0.36, -0.14 + side * 0.6);
      slope.rotation.x = side * roofAngle;
      slope.castShadow = true;
      slope.receiveShadow = true;
      g.add(slope);
    }

    const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(3.56, 0.1, 0.14), brassMat);
    ridgeCap.position.set(0, 2.6, -0.14);
    g.add(ridgeCap);

    for (const dx of [-1.06, 1.06]) {
      const dormerBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.42), warmTravertineTrim);
      dormerBox.position.set(dx, 2.18, 0.46);
      dormerBox.castShadow = true;
      g.add(dormerBox);

      const dormerRoof = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.24, 4), slateRoofMat);
      dormerRoof.rotation.y = Math.PI / 4;
      dormerRoof.position.set(dx, 2.48, 0.46);
      g.add(dormerRoof);

      const dormerPane = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.05), uniWinMat);
      dormerPane.position.set(dx, 2.18, 0.67);
      g.add(dormerPane);
    }

    // Recessed Collegiate Arched Windows (Front Wings, Side Study Wings & Rear Facade)
    const wingFrameGeo = createRoundedArchFrameGeometry(0.56, 1.12, 0.38, 0.96, 0.07);
    const wingPaneGeo = createRoundedArchPaneGeometry(0.38, 0.96);
    const winPlacements: Array<[number, number, number, number]> = [
      [-1.06, 0.56, 0.91, 0],
      [1.06, 0.56, 0.91, 0],
      [-1.62, 0.56, 0.24, -Math.PI / 2],
      [-1.62, 0.56, -0.54, -Math.PI / 2],
      [1.62, 0.56, 0.24, Math.PI / 2],
      [1.62, 0.56, -0.54, Math.PI / 2],
      [-0.86, 0.56, -1.19, Math.PI],
      [0, 0.56, -1.19, Math.PI],
      [0.86, 0.56, -1.19, Math.PI],
    ];
    for (const [wx, wy, wz, ry] of winPlacements) {
      const frame = new THREE.Mesh(wingFrameGeo, warmTravertineTrim);
      frame.position.set(wx, wy, wz);
      frame.rotation.y = ry;
      g.add(frame);

      const pane = new THREE.Mesh(wingPaneGeo, uniWinMat);
      pane.position.set(wx + Math.sin(ry) * 0.025, wy + 0.02, wz + Math.cos(ry) * 0.025);
      pane.rotation.y = ry;
      g.add(pane);
    }

    // Grand South (+Z) Portico: 4 Classical Columns, Architrave, Triangular Pediment & Brass Crest
    const porticoColX = [-0.68, -0.26, 0.26, 0.68];
    const pColBaseInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.1, 0.2), warmTravertineTrim, 4);
    const pColShaftInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.068, 0.084, 1.38, 12),
      warmTravertineTrim,
      4
    );
    const pColCapInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.125, 0.075, 0.12, 8), brassMat, 4);
    pColShaftInst.castShadow = true;

    porticoColX.forEach((px, i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);

      dummy.position.set(px, 0.29, 1.62);
      dummy.updateMatrix();
      pColBaseInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, 1.02, 1.62);
      dummy.updateMatrix();
      pColShaftInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, 1.75, 1.62);
      dummy.updateMatrix();
      pColCapInst.setMatrixAt(i, dummy.matrix);
    });
    pColBaseInst.instanceMatrix.needsUpdate = true;
    pColShaftInst.instanceMatrix.needsUpdate = true;
    pColCapInst.instanceMatrix.needsUpdate = true;
    g.add(pColBaseInst, pColShaftInst, pColCapInst);

    const porticoEntablature = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.16, 0.86), warmTravertineTrim);
    porticoEntablature.position.set(0, 1.89, 1.28);
    porticoEntablature.castShadow = true;
    g.add(porticoEntablature);

    const pedShape = new THREE.Shape();
    pedShape.moveTo(-0.88, 0);
    pedShape.lineTo(0.88, 0);
    pedShape.lineTo(0, 0.52);
    pedShape.closePath();
    const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 0.86, bevelEnabled: false });
    pedGeo.translate(0, 0, -0.43);
    const pediment = new THREE.Mesh(pedGeo, warmTravertineTrim);
    pediment.position.set(0, 1.97, 1.28);
    pediment.castShadow = true;
    g.add(pediment);

    const pedRoofLen = Math.hypot(0.88, 0.52) + 0.14;
    const pedRoofAng = Math.atan2(0.52, 0.88);
    for (const side of [-1, 1]) {
      const rSlope = new THREE.Mesh(new THREE.BoxGeometry(pedRoofLen, 0.07, 0.94), slateRoofMat);
      rSlope.position.set(side * 0.46, 2.24, 1.28);
      rSlope.rotation.z = -side * pedRoofAng;
      rSlope.castShadow = true;
      g.add(rSlope);
    }

    const tympanumCrest = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 16), brassMat);
    tympanumCrest.rotation.x = Math.PI / 2;
    tympanumCrest.position.set(0, 2.18, 1.72);
    g.add(tympanumCrest);

    // Grand Double Entry Doors + Transom Light
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.42, 0.1), warmTravertineTrim);
    doorFrame.position.set(0, 0.95, 0.93);
    g.add(doorFrame);

    const oakDoors = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.06, 0.12), oakDoorMat);
    oakDoors.position.set(0, 0.78, 0.94);
    g.add(oakDoors);

    const doorTransom = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.24, 0.12), uniWinMat);
    doorTransom.position.set(0, 1.46, 0.94);
    g.add(doorTransom);

    // Central Collegiate Clocktower (Base + Belfry + 4 Glowing Golden Clock Dials + Slate Spire)
    const towerZ = -0.14;
    const towerCollar = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.66, 1.16), warmTravertineTrim);
    towerCollar.position.set(0, 2.66, towerZ);
    towerCollar.castShadow = true;
    g.add(towerCollar);

    const towerCollarRim = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.1, 1.28), warmTravertineTrim);
    towerCollarRim.position.set(0, 3.02, towerZ);
    g.add(towerCollarRim);

    const belfryShaft = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.24, 0.98), travertineMat);
    belfryShaft.position.set(0, 3.68, towerZ);
    belfryShaft.castShadow = true;
    g.add(belfryShaft);

    // Belfry Lancet Windows on all 4 cardinal faces
    const belfryWinGeo = createRoundedArchPaneGeometry(0.32, 0.74);
    const belfryDirs: Array<[number, number, number]> = [
      [0, 0.5, 0],
      [0.5, 0, Math.PI / 2],
      [0, -0.5, Math.PI],
      [-0.5, 0, -Math.PI / 2],
    ];
    for (const [ox, oz, ry] of belfryDirs) {
      const bw = new THREE.Mesh(belfryWinGeo, uniWinMat);
      bw.position.set(ox, 3.3, towerZ + oz);
      bw.rotation.y = ry;
      g.add(bw);
    }

    const clockStage = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.88, 1.06), warmTravertineTrim);
    clockStage.position.set(0, 4.74, towerZ);
    clockStage.castShadow = true;
    g.add(clockStage);

    const clockCornice = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.12, 1.18), brassMat);
    clockCornice.position.set(0, 5.22, towerZ);
    g.add(clockCornice);

    // 4-Sided Glowing Golden Clock Dials with Brass Bezels & Dark Iron Hands
    const dialBezelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.05, 24);
    const dialFaceGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.06, 24);
    const dialFaces: Array<[number, number, number]> = [
      [0, 0.54, 0],
      [0.54, 0, Math.PI / 2],
      [0, -0.54, Math.PI],
      [-0.54, 0, -Math.PI / 2],
    ];
    for (const [dx, dz, ry] of dialFaces) {
      const dialGroup = new THREE.Group();
      dialGroup.position.set(dx, 4.74, towerZ + dz);
      dialGroup.rotation.y = ry;

      const bezel = new THREE.Mesh(dialBezelGeo, brassMat);
      bezel.rotation.x = Math.PI / 2;
      dialGroup.add(bezel);

      const face = new THREE.Mesh(dialFaceGeo, clockDialMat);
      face.rotation.x = Math.PI / 2;
      face.position.z = 0.008;
      dialGroup.add(face);

      // Clock hands (minute hand at 12, hour hand at 2)
      const minuteHand = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.18, 0.02), darkIronMat);
      minuteHand.position.set(0, 0.08, 0.042);
      dialGroup.add(minuteHand);

      const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.032, 0.02), darkIronMat);
      hourHand.position.set(0.055, 0.02, 0.042);
      hourHand.rotation.z = 0.42;
      dialGroup.add(hourHand);

      g.add(dialGroup);
    }

    // Steep Dark-Slate Spire & Golden Finial Rod
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.76, 1.06, 4), slateRoofMat);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(0, 5.8, towerZ);
    spire.castShadow = true;
    g.add(spire);

    const spireOrb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), brassMat);
    spireOrb.position.set(0, 6.32, towerZ);
    g.add(spireOrb);

    const spireRod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.032, 0.34, 8), brassMat);
    spireRod.position.set(0, 6.48, towerZ);
    g.add(spireRod);

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'university');
    scene.add(g);
    groups.university = g;
  }

  // =========================================================================
  // 7. THE CINEMA — ART DECO GRAND THEATER (West Axial Landmark)
  // =========================================================================
  {
    const place = getPlacement('cinema');
    const g = new THREE.Group();
    addSelectionRing(g, 'cinema', place.ringRadius);

    const decoObsidianMat = mat(0x16141c, 0.38, 0.34);
    const decoCharcoalMat = mat(0x25212d, 0.48, 0.24);
    const velvetCrimsonMat = mat(0x881337, 0.72, 0.08);
    const marqueeGoldMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 1.45,
      roughness: 0.2,
      metalness: 0.14,
    });
    const crimsonNeonMat = new THREE.MeshStandardMaterial({
      color: 0xfda4af,
      emissive: new THREE.Color(0xe11d48),
      emissiveIntensity: 1.5,
      roughness: 0.22,
      metalness: 0.12,
    });
    const lobbyAmberMat = new THREE.MeshStandardMaterial({
      color: 0xffe4b5,
      emissive: new THREE.Color(0xd97706),
      emissiveIntensity: 1.05,
      roughness: 0.16,
      metalness: 0.18,
    });
    windowMats.cinema.push(marqueeGoldMat, crimsonNeonMat, lobbyAmberMat);

    // Stepped obsidian & brass plinth (y = 0 .. 0.38)
    const plinthLower = new THREE.Mesh(new THREE.BoxGeometry(3.56, 0.2, 3.36), decoObsidianMat);
    plinthLower.position.y = 0.1;
    plinthLower.castShadow = true;
    plinthLower.receiveShadow = true;
    g.add(plinthLower);

    const plinthTrim = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.045, 3.28), brassMat);
    plinthTrim.position.y = 0.22;
    g.add(plinthTrim);

    const plinthUpper = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.14, 3.06), decoCharcoalMat);
    plinthUpper.position.y = 0.31;
    plinthUpper.castShadow = true;
    plinthUpper.receiveShadow = true;
    g.add(plinthUpper);

    // Red-carpeted approach steps (+Z local facing Town Hall)
    for (let st = 0; st < 3; st++) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(1.56 - st * 0.08, 0.08, 0.24),
        travertineMat
      );
      step.position.set(0, 0.04 + st * 0.08, 1.88 - st * 0.18);
      step.receiveShadow = true;
      g.add(step);
    }
    const redCarpet = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.025, 0.78), velvetCrimsonMat);
    redCarpet.position.set(0, 0.39, 1.38);
    g.add(redCarpet);
    const carpetRunner = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.025, 0.62), velvetCrimsonMat);
    carpetRunner.position.set(0, 0.14, 1.72);
    carpetRunner.rotation.x = 0.4;
    g.add(carpetRunner);

    // Side auditorium wings (lower stepped Art Deco silhouette)
    const wingGeo = new THREE.BoxGeometry(0.74, 2.08, 2.52);
    const wingCapGeo = new THREE.BoxGeometry(0.8, 0.1, 2.6);
    for (const sx of [-1.18, 1.18]) {
      const wing = new THREE.Mesh(wingGeo, decoCharcoalMat);
      wing.position.set(sx, 1.42, -0.14);
      wing.castShadow = true;
      wing.receiveShadow = true;
      g.add(wing);

      const wingCap = new THREE.Mesh(wingCapGeo, brassMat);
      wingCap.position.set(sx, 2.5, -0.14);
      g.add(wingCap);

      // Glowing crimson vertical Art Deco stripe on wing front & side
      const wingStripe = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.56, 0.06), crimsonNeonMat);
      wingStripe.position.set(sx, 1.52, 1.13);
      g.add(wingStripe);
    }

    // Main central auditorium mass + stepped ziggurat facade tower
    const hallBody = new THREE.Mesh(new THREE.BoxGeometry(1.94, 2.52, 2.74), decoObsidianMat);
    hallBody.position.set(0, 1.64, -0.02);
    hallBody.castShadow = true;
    hallBody.receiveShadow = true;
    g.add(hallBody);

    const towerTier1 = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.62, 1.92), decoCharcoalMat);
    towerTier1.position.set(0, 3.21, 0.22);
    towerTier1.castShadow = true;
    g.add(towerTier1);

    const tier1Trim = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 2.0), brassMat);
    tier1Trim.position.set(0, 2.91, 0.22);
    g.add(tier1Trim);

    const towerTier2 = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.48, 1.38), decoObsidianMat);
    towerTier2.position.set(0, 3.76, 0.34);
    towerTier2.castShadow = true;
    g.add(towerTier2);

    const tier2Trim = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.055, 1.46), brassMat);
    tier2Trim.position.set(0, 3.53, 0.34);
    g.add(tier2Trim);

    // Fluted brass Art Deco vertical pilasters (InstancedMesh)
    const pilasterGeo = new THREE.BoxGeometry(0.09, 2.46, 0.11);
    const pilasterCoords: Array<[number, number]> = [
      [-0.86, 1.36],
      [-0.58, 1.36],
      [0.58, 1.36],
      [0.86, 1.36],
      [-0.96, -1.36],
      [0.96, -1.36],
    ];
    const pilasterInst = new THREE.InstancedMesh(pilasterGeo, brassMat, pilasterCoords.length);
    for (let i = 0; i < pilasterCoords.length; i++) {
      const [px, pz] = pilasterCoords[i];
      dummy.position.set(px, 1.64, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pilasterInst.setMatrixAt(i, dummy.matrix);
    }
    pilasterInst.instanceMatrix.needsUpdate = true;
    g.add(pilasterInst);

    // Projecting Art Deco marquee canopy & crimson awning
    const marqueeBox = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.36, 0.68), decoObsidianMat);
    marqueeBox.position.set(0, 1.88, 1.64);
    marqueeBox.castShadow = true;
    g.add(marqueeBox);

    const marqueeFascia = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.18, 0.72), marqueeGoldMat);
    marqueeFascia.position.set(0, 1.88, 1.64);
    g.add(marqueeFascia);

    const marqueeCrown = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.06, 0.76), crimsonNeonMat);
    marqueeCrown.position.set(0, 2.09, 1.64);
    g.add(marqueeCrown);

    const awning = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.44), velvetCrimsonMat);
    awning.position.set(0, 1.66, 1.56);
    g.add(awning);

    // Row of glowing marquee bulbs along the front edge (InstancedMesh)
    const bulbGeo = new THREE.SphereGeometry(0.036, 6, 6);
    const bulbCount = 9;
    const bulbInst = new THREE.InstancedMesh(bulbGeo, marqueeGoldMat, bulbCount);
    for (let i = 0; i < bulbCount; i++) {
      const bx = -0.84 + (i / (bulbCount - 1)) * 1.68;
      dummy.position.set(bx, 1.72, 2.01);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);
    }
    bulbInst.instanceMatrix.needsUpdate = true;
    g.add(bulbInst);

    // Iconic vertical blade marquee spire fin
    const finCore = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.15, 0.42), decoObsidianMat);
    finCore.position.set(0, 3.22, 1.46);
    finCore.castShadow = true;
    g.add(finCore);

    const finGlowFront = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.04, 0.08), crimsonNeonMat);
    finGlowFront.position.set(0, 3.22, 1.68);
    g.add(finGlowFront);

    for (const sx of [-0.13, 0.13]) {
      const finGoldBar = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.98, 0.3), marqueeGoldMat);
      finGoldBar.position.set(sx, 3.22, 1.46);
      g.add(finGoldBar);
    }

    // Film-reel / crown crest atop tower
    const crestBase = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.76), brassMat);
    crestBase.position.set(0, 4.07, 0.34);
    g.add(crestBase);

    const reelGeo = new THREE.TorusGeometry(0.22, 0.048, 8, 20);
    for (const rx of [-0.22, 0.22]) {
      const reel = new THREE.Mesh(reelGeo, brassMat);
      reel.position.set(rx, 4.38, 0.34);
      reel.castShadow = true;
      g.add(reel);
    }
    const apexJewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), crimsonNeonMat);
    apexJewel.position.set(0, 4.72, 0.34);
    g.add(apexJewel);

    // Arched gilded entrance portal & illuminated flanking poster bays
    const portalFrame = new THREE.Mesh(
      createRoundedArchFrameGeometry(1.16, 1.32, 0.76, 1.08, 0.18),
      brassMat
    );
    portalFrame.position.set(0, 0.38, 1.3);
    g.add(portalFrame);

    const portalGlass = new THREE.Mesh(createRoundedArchPaneGeometry(0.74, 1.05), lobbyAmberMat);
    portalGlass.position.set(0, 0.38, 1.4);
    g.add(portalGlass);

    for (const px of [-0.72, 0.72]) {
      const posterFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.62, 0.06), brassMat);
      posterFrame.position.set(px, 0.98, 1.38);
      g.add(posterFrame);

      const posterPane = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.5, 0.075), crimsonNeonMat);
      posterPane.position.set(px, 0.98, 1.39);
      g.add(posterPane);
    }

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'cinema');
    scene.add(g);
    groups.cinema = g;
  }

  // =========================================================================
  // 8. THE VAULT — NEOCLASSICAL OBSIDIAN & GOLD BANK VAULT (East Axial Landmark)
  // =========================================================================
  {
    const place = getPlacement('vault');
    const g = new THREE.Group();
    addSelectionRing(g, 'vault', place.ringRadius);

    const vaultObsidianMat = mat(0x141920, 0.36, 0.42);
    const vaultSlateMat = mat(0x232b35, 0.46, 0.3);
    const vaultMarbleMat = mat(0xeae6dc, 0.38, 0.1);
    const emeraldGlowMat = new THREE.MeshStandardMaterial({
      color: 0x6ee7b7,
      emissive: new THREE.Color(0x059669),
      emissiveIntensity: 1.4,
      roughness: 0.18,
      metalness: 0.16,
    });
    const vaultGoldGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: new THREE.Color(0xd97706),
      emissiveIntensity: 0.85,
      roughness: 0.22,
      metalness: 0.72,
    });
    windowMats.vault.push(emeraldGlowMat, vaultGoldGlowMat);

    // Monumental stepped podium (y = 0 .. 0.46)
    const podiumLower = new THREE.Mesh(new THREE.BoxGeometry(3.68, 0.2, 3.48), vaultObsidianMat);
    podiumLower.position.y = 0.1;
    podiumLower.castShadow = true;
    podiumLower.receiveShadow = true;
    g.add(podiumLower);

    const emeraldRim = new THREE.Mesh(new THREE.BoxGeometry(3.58, 0.04, 3.38), emeraldGlowMat);
    emeraldRim.position.y = 0.22;
    g.add(emeraldRim);

    const podiumUpper = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 3.18), vaultMarbleMat);
    podiumUpper.position.y = 0.35;
    podiumUpper.castShadow = true;
    podiumUpper.receiveShadow = true;
    g.add(podiumUpper);

    // Wide neoclassical approach steps (+Z local facing Town Hall)
    for (let st = 0; st < 4; st++) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(2.1 - st * 0.08, 0.09, 0.22),
        vaultMarbleMat
      );
      step.position.set(0, 0.045 + st * 0.09, 1.98 - st * 0.15);
      step.receiveShadow = true;
      g.add(step);
    }
    // Flanking obsidian cheek walls with gold & emerald finial orbs
    for (const sx of [-1.14, 1.14]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.48, 0.68), vaultObsidianMat);
      cheek.position.set(sx, 0.24, 1.72);
      cheek.castShadow = true;
      g.add(cheek);

      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), emeraldGlowMat);
      orb.position.set(sx, 0.58, 1.88);
      g.add(orb);
    }

    // Fortified obsidian & slate sanctuary core (recessed behind front colonnade)
    const vaultCore = new THREE.Mesh(new THREE.BoxGeometry(2.96, 2.26, 2.26), vaultObsidianMat);
    vaultCore.position.set(0, 1.59, -0.22);
    vaultCore.castShadow = true;
    vaultCore.receiveShadow = true;
    g.add(vaultCore);

    // Corner fortified piers with gold trim
    for (const sx of [-1.42, 1.42]) {
      for (const sz of [-1.28, 0.84]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.3, 0.32), vaultSlateMat);
        pier.position.set(sx, 1.61, sz);
        pier.castShadow = true;
        g.add(pier);
      }
      // Side engaged emerald slit lanterns
      for (const sz of [-0.62, 0.18]) {
        const slit = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.18, 0.09), emeraldGlowMat);
        slit.position.set(sx + Math.sign(sx) * 0.09, 1.62, sz);
        g.add(slit);
      }
    }

    // Grand 6-column neoclassical portico (wider center bay to reveal the vault door)
    const colXs = [-1.36, -0.96, -0.58, 0.58, 0.96, 1.36];
    const colShaftGeo = new THREE.CylinderGeometry(0.105, 0.125, 2.02, 12);
    const colBaseGeo = new THREE.BoxGeometry(0.28, 0.12, 0.28);
    const colCapGeo = new THREE.BoxGeometry(0.3, 0.12, 0.3);
    const shaftInst = new THREE.InstancedMesh(colShaftGeo, vaultMarbleMat, colXs.length);
    const baseInst = new THREE.InstancedMesh(colBaseGeo, vaultSlateMat, colXs.length);
    const capInst = new THREE.InstancedMesh(colCapGeo, brassMat, colXs.length);
    shaftInst.castShadow = true;
    for (let i = 0; i < colXs.length; i++) {
      const cx = colXs[i];
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);

      dummy.position.set(cx, 0.52, 1.34);
      dummy.updateMatrix();
      baseInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(cx, 1.59, 1.34);
      dummy.updateMatrix();
      shaftInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(cx, 2.66, 1.34);
      dummy.updateMatrix();
      capInst.setMatrixAt(i, dummy.matrix);
    }
    shaftInst.instanceMatrix.needsUpdate = true;
    baseInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    g.add(baseInst, shaftInst, capInst);

    // Warm gold-trimmed entablature & cornice
    const architrave = new THREE.Mesh(new THREE.BoxGeometry(3.38, 0.22, 3.06), vaultMarbleMat);
    architrave.position.set(0, 2.83, 0.06);
    architrave.castShadow = true;
    g.add(architrave);

    const goldFrieze = new THREE.Mesh(new THREE.BoxGeometry(3.44, 0.075, 3.12), brassMat);
    goldFrieze.position.set(0, 2.98, 0.06);
    g.add(goldFrieze);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(3.56, 0.12, 3.22), vaultMarbleMat);
    cornice.position.set(0, 3.07, 0.06);
    cornice.castShadow = true;
    g.add(cornice);

    // Triangular neoclassical pediment above the front portico
    const pedShape = new THREE.Shape();
    pedShape.moveTo(-1.72, 0);
    pedShape.lineTo(1.72, 0);
    pedShape.lineTo(0, 0.88);
    pedShape.closePath();
    const pedGeo = new THREE.ExtrudeGeometry(pedShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 1,
    });
    const pediment = new THREE.Mesh(pedGeo, vaultObsidianMat);
    pediment.position.set(0, 3.13, 1.18);
    pediment.castShadow = true;
    g.add(pediment);

    // Raking gold pediment trim bars + central emerald medallion
    for (const side of [-1, 1]) {
      const rake = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.085, 0.56), brassMat);
      rake.position.set(side * 0.88, 3.59, 1.39);
      rake.rotation.z = side * -0.472;
      g.add(rake);
    }
    const tympanumGem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 6), emeraldGlowMat);
    tympanumGem.rotation.x = Math.PI / 2;
    tympanumGem.position.set(0, 3.44, 1.62);
    g.add(tympanumGem);

    // Stepped attic vault crown & low gilded dome behind pediment
    const attic = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.46, 2.02), vaultSlateMat);
    attic.position.set(0, 3.36, -0.22);
    attic.castShadow = true;
    g.add(attic);

    const atticTrim = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.06, 2.1), brassMat);
    atticTrim.position.set(0, 3.61, -0.22);
    g.add(atticTrim);

    const vaultDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.86, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
      vaultGoldGlowMat
    );
    vaultDome.position.set(0, 3.58, -0.22);
    vaultDome.castShadow = true;
    g.add(vaultDome);

    const domeRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.035, 8, 24), emeraldGlowMat);
    domeRing.rotation.x = Math.PI / 2;
    domeRing.position.set(0, 3.65, -0.22);
    g.add(domeRing);

    // Massive circular brushed-gold vault door with spokes (front center facade)
    const doorY = 1.54;
    const doorZ = 0.94;
    const doorBezel = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.095, 10, 28), darkIronMat);
    doorBezel.position.set(0, doorY, doorZ);
    g.add(doorBezel);

    const doorPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.64, 0.14, 24), brassMat);
    doorPlate.rotation.x = Math.PI / 2;
    doorPlate.position.set(0, doorY, doorZ);
    doorPlate.castShadow = true;
    g.add(doorPlate);

    const lockRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.032, 8, 24), emeraldGlowMat);
    lockRing.position.set(0, doorY, doorZ + 0.08);
    g.add(lockRing);

    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.032, 8, 20), vaultGoldGlowMat);
    wheelRim.position.set(0, doorY, doorZ + 0.14);
    g.add(wheelRim);

    const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.12, 12), vaultObsidianMat);
    wheelHub.rotation.x = Math.PI / 2;
    wheelHub.position.set(0, doorY, doorZ + 0.13);
    g.add(wheelHub);

    const spokeGeo = new THREE.BoxGeometry(0.6, 0.038, 0.038);
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(spokeGeo, brassMat);
      spoke.position.set(0, doorY, doorZ + 0.14);
      spoke.rotation.z = (i * Math.PI) / 3;
      g.add(spoke);
    }

    // Flanking security sconce strips beside the vault door
    for (const sx of [-0.96, 0.96]) {
      const sconce = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.06), emeraldGlowMat);
      sconce.position.set(sx, 1.54, 0.94);
      g.add(sconce);
    }

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'vault');
    scene.add(g);
    groups.vault = g;
  }

  return {
    groups,
    windowMats,
    selectionRings,
    softGlowTexture,
    animated: {
      phoenixCrystal,
      astrolabe1,
      astrolabe2,
      phoenixWings,
      smokeSprites,
      sakuraPetals,
      sakuraSeeds,
    },
  };
}
