import * as THREE from 'three';
import type { BuildingId } from '../types/phoenix';
import { BUILDING_LAYOUT, optimizeStaticGroup } from './environment';
import {
  createArchedWindowMaps,
  createBrickMaps,
  createKitchenWindowMaps,
  createLoftWindowMaps,
  createRoofTileMaps,
  createServerRackMaps,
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
    dcFans: THREE.Object3D[];
    dcLedMats: THREE.MeshStandardMaterial[];
    dcDish: THREE.Object3D;
    dcBeacon: THREE.MeshStandardMaterial;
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

export function buildAllCityLandmarks(scene: THREE.Scene): BuiltCityLandmarks {
  // Paired procedural PBR texture sets
  const travertineMaps = createTravertineMaps(2, 2);
  const brickRedMaps = createBrickMaps('kiln-red', 2, 2);
  const brickCharcoalMaps = createBrickMaps('charcoal-loft', 2, 2);
  const woodDeckMaps = createWoodPlankMaps(2, 2);
  const terracottaMaps = createRoofTileMaps('terracotta', 3, 2);
  const kawaraMaps = createRoofTileMaps('kawara-slate', 3, 2);
  const standingSeamMaps = createRoofTileMaps('standing-seam', 2, 2);
  const stuccoMaps = createStuccoMaps('#dfd1ba', 2, 2);
  const darkPlasterMaps = createStuccoMaps('#3d342c', 2, 2);

  const archedWinMaps = createArchedWindowMaps();
  const loftWinMaps = createLoftWindowMaps();
  const kitchenWinMaps = createKitchenWindowMaps();
  const smokeWinMaps = createSmokehouseWindowMaps();
  const serverMaps = createServerRackMaps();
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
    kitchen: [],
    restaurant: [],
    datacenter: [],
    dojo: [],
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
  // 4. THE KITCHEN — CULINARY COTTAGE & IRON-MULLIONED HERB CONSERVATORY
  // =========================================================================
  {
    const place = getPlacement('kitchen');
    const g = new THREE.Group();
    addSelectionRing(g, 'kitchen', place.ringRadius);

    const stuccoMat = new THREE.MeshStandardMaterial({
      map: stuccoMaps.map,
      bumpMap: stuccoMaps.bumpMap,
      bumpScale: 0.025,
      roughnessMap: stuccoMaps.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
    });
    const terracottaMat = new THREE.MeshStandardMaterial({
      map: terracottaMaps.map,
      bumpMap: terracottaMaps.bumpMap,
      bumpScale: 0.036,
      roughnessMap: terracottaMaps.roughnessMap,
      roughness: 0.74,
      metalness: 0.04,
    });
    const cedarMat = new THREE.MeshStandardMaterial({
      map: woodDeckMaps.map,
      bumpMap: woodDeckMaps.bumpMap,
      bumpScale: 0.02,
      roughness: 0.72,
    });
    const warmWinMat = new THREE.MeshStandardMaterial({
      map: kitchenWinMaps.map,
      roughnessMap: kitchenWinMaps.roughnessMap,
      emissiveMap: kitchenWinMaps.map,
      emissive: new THREE.Color(0xffbe5c),
      emissiveIntensity: 1.35,
      roughness: 0.26,
    });
    windowMats.kitchen.push(warmWinMat);

    // Flagstone Courtyard Plinth + Front Entry Steps
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.2, 2.65), warmTravertineTrim);
    plinth.position.set(0.1, 0.1, 0.12);
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    g.add(plinth);

    const step = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.34), warmTravertineTrim);
    step.position.set(-0.32, 0.05, 1.56);
    g.add(step);

    // Stone Foundation Wainscot
    const wainscot = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.34, 2.02), travertineMat);
    wainscot.position.set(-0.32, 0.37, -0.05);
    g.add(wainscot);

    // SOLID CLOSED-GABLE Culinary Cottage (watertight ExtrudeGeometry — ZERO hollow roof gaps!)
    const houseGeo = createGabledHouseBodyGeometry(2.26, 1.48, 1.96, 0.78);
    const house = new THREE.Mesh(houseGeo, stuccoMat);
    house.position.set(-0.32, 0.2, -0.05);
    house.castShadow = true;
    house.receiveShadow = true;
    g.add(house);

    // Overhanging Terracotta Tiled Pitched Roof + Ridge Cap
    const slopeLen = Math.hypot(0.98, 0.78) + 0.34;
    const slopeAngle = Math.atan2(0.78, 0.98);
    for (const side of [-1, 1]) {
      const slope = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.11, slopeLen), terracottaMat);
      slope.position.set(
        -0.32,
        0.2 + 1.48 + 0.78 * 0.45,
        -0.05 + side * (0.56)
      );
      slope.rotation.x = side * slopeAngle;
      slope.castShadow = true;
      g.add(slope);
    }
    const ridgeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.66, 8), terracottaMat);
    ridgeCap.rotation.z = Math.PI / 2;
    ridgeCap.position.set(-0.32, 2.48, -0.05);
    g.add(ridgeCap);

    // Visible Cedar Rafter Tails under Front & Back Eaves (InstancedMesh)
    const rafterInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.08, 0.24), cedarMat, 10);
    let ri = 0;
    for (const ez of [0.96, -1.06]) {
      for (let k = 0; k < 5; k++) {
        dummy.position.set(-1.35 + k * 0.51, 1.62, ez);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rafterInst.setMatrixAt(ri++, dummy.matrix);
      }
    }
    rafterInst.instanceMatrix.needsUpdate = true;
    g.add(rafterInst);

    // Tapered Stacked-Stone Hearth Chimney + Soft Wispy Steam Sprites!
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 1.55, 4), travertineMat);
    chimney.rotation.y = Math.PI / 4;
    chimney.position.set(-1.05, 2.38, -0.35);
    chimney.castShadow = true;
    g.add(chimney);

    const chimPot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.26, 8), terracottaMat);
    chimPot.position.set(-1.05, 3.22, -0.35);
    g.add(chimPot);
    addSoftSmoke(g, -1.05, 3.44, -0.35, 5, 0.18, 0.38, 0.34);

    // Cozy Mullioned Front & Back Windows
    const frontWin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.84, 0.08), warmWinMat);
    frontWin.position.set(-0.32, 1.06, 0.94);
    g.add(frontWin);

    const backWin = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.68, 0.08), warmWinMat);
    backWin.position.set(-0.32, 1.08, -1.04);
    g.add(backWin);

    // TRUE DARK-IRON MULLIONED GLASS HERB CONSERVATORY (Clear Glass + Potted Herbs Inside!)
    const consX = 1.24;
    const consZ = 0.02;
    const consBase = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.28, 1.48), travertineMat);
    consBase.position.set(consX, 0.34, consZ);
    g.add(consBase);

    const clearGlassMat = new THREE.MeshStandardMaterial({
      color: 0xe6f8eb,
      roughness: 0.08,
      metalness: 0.22,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const glassBody = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.82, 1.4), clearGlassMat);
    glassBody.position.set(consX, 0.89, consZ);
    g.add(glassBody);

    // Pitched Glass Conservatory Roof
    const glassRoof = new THREE.Mesh(new THREE.ConeGeometry(0.84, 0.38, 4), clearGlassMat);
    glassRoof.rotation.y = Math.PI / 4;
    glassRoof.scale.set(0.8, 1, 1.25);
    glassRoof.position.set(consX, 1.49, consZ);
    g.add(glassRoof);

    // Crisp Dark-Iron Conservatory Framing Ribs (InstancedMesh)
    const ironPostInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.045, 0.86, 0.045), darkIronMat, 6);
    const cPosts: Array<[number, number]> = [
      [consX - 0.44, consZ - 0.7],
      [consX + 0.44, consZ - 0.7],
      [consX + 0.44, consZ],
      [consX + 0.44, consZ + 0.7],
      [consX - 0.44, consZ + 0.7],
      [consX - 0.44, consZ],
    ];
    cPosts.forEach(([px, pz], i) => {
      dummy.position.set(px, 0.9, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      ironPostInst.setMatrixAt(i, dummy.matrix);
    });
    ironPostInst.instanceMatrix.needsUpdate = true;
    g.add(ironPostInst);

    const consTopFrame = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.05, 1.46), darkIronMat);
    consTopFrame.position.set(consX, 1.32, consZ);
    g.add(consTopFrame);

    // Wooden Potting Bench & 4 Terracotta Potted Culinary Herbs Visible Inside!
    const potBench = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 1.24), cedarMat);
    potBench.position.set(consX, 0.62, consZ);
    g.add(potBench);

    const potMat = mat(0xb85a38, 0.8);
    const herbMat1 = mat(0x4c8d52, 0.82, 0.02, 0x2f5f35, 0.14);
    const herbMat2 = mat(0x69a864, 0.8, 0.02, 0x3b7040, 0.14);
    for (let h = 0; h < 4; h++) {
      const hz = consZ - 0.44 + h * 0.29;
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.065, 0.14, 8), potMat);
      pot.position.set(consX + (h % 2 === 0 ? 0.06 : -0.06), 0.72, hz);
      g.add(pot);

      const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 1), h % 2 === 0 ? herbMat1 : herbMat2);
      foliage.position.set(consX + (h % 2 === 0 ? 0.06 : -0.06), 0.86, hz);
      g.add(foliage);
    }

    // Front Cedar Trellis Pergola with Horizontal Slats & Climbing Greenery
    for (const px of [-1.22, 0.58]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 1.38, 7), cedarMat);
      post.position.set(px, 0.89, 1.36);
      post.castShadow = true;
      g.add(post);
    }
    const pergHeader = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.09, 0.1), cedarMat);
    pergHeader.position.set(-0.32, 1.56, 1.36);
    g.add(pergHeader);

    const slatInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.06, 0.56), cedarMat, 5);
    for (let k = 0; k < 5; k++) {
      dummy.position.set(-1.12 + k * 0.4, 1.61, 1.15);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      slatInst.setMatrixAt(k, dummy.matrix);
    }
    slatInst.instanceMatrix.needsUpdate = true;
    g.add(slatInst);

    const vineClusters: Array<[number, number, number, number, boolean]> = [
      [-1.18, 1.58, 1.35, 0.14, true],
      [-0.98, 1.63, 1.34, 0.12, false],
      [-0.78, 1.61, 1.35, 0.1, true],
      [-1.22, 1.34, 1.36, 0.11, false],
      [-1.2, 1.12, 1.36, 0.09, true],
    ];
    for (const [vx, vy, vz, vr, alt] of vineClusters) {
      const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(vr, 1), alt ? herbMat1 : herbMat2);
      tuft.position.set(vx, vy, vz);
      g.add(tuft);
    }

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'kitchen');
    scene.add(g);
    groups.kitchen = g;
  }

  // =========================================================================
  // 5. EMBER SMOKE & FLAVOR HQ — KILN-RED SMOKEHOUSE & GROUNDED OFFSET SMOKER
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

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'restaurant');
    scene.add(g);
    groups.restaurant = g;
  }

  // =========================================================================
  // 6. THE DATA CENTER (North-East — Brutalist Obsidian & Titanium Monolith)
  // =========================================================================
  const dcFans: THREE.Object3D[] = [];
  const dcLedMats: THREE.MeshStandardMaterial[] = [];
  let dcDish!: THREE.Object3D;
  let dcBeacon!: THREE.MeshStandardMaterial;
  {
    const place = getPlacement('datacenter');
    const g = new THREE.Group();
    addSelectionRing(g, 'datacenter', place.ringRadius);

    const obsidian = mat(0x1b1f26, 0.34, 0.56);
    const titanium = mat(0x636c7a, 0.26, 0.78);
    const rackMat = new THREE.MeshStandardMaterial({
      map: serverMaps.map,
      roughnessMap: serverMaps.roughnessMap,
      emissiveMap: serverMaps.map,
      emissive: new THREE.Color(0x7af09e),
      emissiveIntensity: 1.15,
      roughness: 0.22,
      metalness: 0.35,
    });
    dcLedMats.push(rackMat);
    windowMats.datacenter.push(rackMat);

    // Stepped Dark Basalt Architectural Podium + Shallow Cooling Reflection Basin
    const podium = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.26, 2.85), basaltMat);
    podium.position.y = 0.13;
    podium.receiveShadow = true;
    podium.castShadow = true;
    g.add(podium);

    const coolingBasin = new THREE.Mesh(
      new THREE.BoxGeometry(2.88, 0.04, 2.58),
      mat(0x142c36, 0.1, 0.7, 0x0e2a30, 0.22)
    );
    coolingBasin.position.y = 0.27;
    g.add(coolingBasin);

    // Recessed Lower Obsidian Core + Bold Cantilevered Upper Server Vault
    const lowerCore = new THREE.Mesh(new THREE.BoxGeometry(2.02, 1.12, 1.78), obsidian);
    lowerCore.position.y = 0.84;
    lowerCore.castShadow = true;
    g.add(lowerCore);

    const upperVault = new THREE.Mesh(new THREE.BoxGeometry(2.58, 1.76, 2.18), obsidian);
    upperVault.position.y = 2.26;
    upperVault.castShadow = true;
    upperVault.receiveShadow = true;
    g.add(upperVault);

    // Tinted Glass Server-Rack Curtain Walls (Front & Back — proudly flush outside upperVault's ±1.09 face, recessed behind titanium fins)
    for (const fz of [1.1, -1.1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.18, 1.36, 0.04), rackMat);
      panel.position.set(0, 2.26, fz);
      g.add(panel);
    }

    // Vertical Anodized Brushed-Titanium Architectural Fins / Louvers (InstancedMesh!)
    const finSpecs: Array<[number, number, number, number]> = [];
    // Front & Back curtain-wall mullions
    for (const fz of [1.14, -1.14]) {
      for (let i = -3; i <= 3; i++) {
        finSpecs.push([i * 0.35, 2.26, fz, 0]);
      }
    }
    // Deep Side Cooling Louver Arrays
    for (const sx of [-1.31, 1.31]) {
      for (let i = -3; i <= 3; i++) {
        finSpecs.push([sx, 2.26, i * 0.29, Math.PI / 2]);
      }
    }
    const dcFinInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.055, 1.68, 0.12), titanium, finSpecs.length);
    finSpecs.forEach(([fx, fy, fz, ry], i) => {
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dcFinInst.setMatrixAt(i, dummy.matrix);
    });
    dcFinInst.instanceMatrix.needsUpdate = true;
    g.add(dcFinInst);

    // Titanium Crown Fascia Trim
    const crownTrim = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.1, 2.34), titanium);
    crownTrim.position.y = 3.16;
    g.add(crownTrim);

    // Rooftop Twin Recessed Ducted Cooling Shrouds + Spinning Brushed-Brass Rotors
    for (const fx of [-0.64, 0.64]) {
      const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.3, 16), titanium);
      shroud.position.set(fx, 3.34, 0.12);
      shroud.castShadow = true;
      g.add(shroud);

      const coreWell = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.32, 14), obsidian);
      coreWell.position.set(fx, 3.34, 0.12);
      g.add(coreWell);

      const rotor = new THREE.Group();
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.04, 0.13), brassMat);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 0.72), brassMat);
      rotor.add(b1, b2);
      rotor.position.set(fx, 3.48, 0.12);
      rotor.userData.noMerge = true;
      g.add(rotor);
      dcFans.push(rotor);
    }

    // Articulated Parabolic Uplink Dish on Tripod Mast + Blinking Amber-Red Beacon
    const tripod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.14, 0.42, 6), titanium);
    tripod.position.set(-0.34, 3.38, -0.64);
    g.add(tripod);

    dcDish = new THREE.Group();
    const dishMat = new THREE.MeshStandardMaterial({
      color: 0xc8ccd4,
      roughness: 0.32,
      metalness: 0.65,
      side: THREE.DoubleSide,
    });
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.44, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
      dishMat
    );
    dish.rotation.x = Math.PI * 1.24;
    const feedHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), brassMat);
    feedHorn.position.set(0, 0.22, 0.16);
    feedHorn.rotation.x = 0.68;
    dcDish.add(dish, feedHorn);
    dcDish.position.set(-0.34, 3.58, -0.64);
    dcDish.userData.noMerge = true;
    g.add(dcDish);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.048, 1.08, 6), titanium);
    mast.position.set(0.92, 3.68, -0.68);
    g.add(mast);

    dcBeacon = mat(0xff6040, 0.2, 0, 0xff4420, 2.2);
    const beaconBulb = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 10), dcBeacon);
    beaconBulb.position.set(0.92, 4.24, -0.68);
    g.add(beaconBulb);

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'datacenter');
    scene.add(g);
    groups.datacenter = g;
  }

  // =========================================================================
  // 7. THE DOJO (West — Sweeping Concave Pagoda Eaves + Torii + Zen Garden + Sakura)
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

    g.position.set(...place.pos);
    g.rotation.y = place.rotY;
    tagGroup(g, 'dojo');
    scene.add(g);
    groups.dojo = g;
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
      dcFans,
      dcLedMats,
      dcDish,
      dcBeacon,
      smokeSprites,
      sakuraPetals,
      sakuraSeeds,
    },
  };
}
