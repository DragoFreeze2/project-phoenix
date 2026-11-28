import * as THREE from 'three';
import type { BuildingId } from '../types/phoenix';
import {
  createBrickTexture,
  createKitchenWindowTexture,
  createLoftWindowTexture,
  createServerRackTexture,
  createShojiTexture,
  createSmokehouseWindowTexture,
  createWoodDeckTexture,
} from './textures';

export interface BuiltCityLandmarks {
  groups: Record<BuildingId, THREE.Group>;
  windowMats: Record<BuildingId, THREE.MeshStandardMaterial[]>;
  ringMats: Record<BuildingId, THREE.MeshStandardMaterial>;
  disposables: THREE.Texture[];
  animated: {
    phoenixCrystal: THREE.Mesh;
    astrolabe1: THREE.Mesh;
    astrolabe2: THREE.Mesh;
    phoenixWings: THREE.Group;
    gymBarbell: THREE.Group;
    dcFans: THREE.Object3D[];
    dcLedMats: THREE.MeshStandardMaterial[];
    dcDish: THREE.Object3D;
    dcBeacon: THREE.MeshStandardMaterial;
    smokeParticles: Array<{ mesh: THREE.Mesh; origin: THREE.Vector3; speed: number; phase: number; drift: number }>;
    sakuraPetals: THREE.Points;
    sakuraSeeds: Array<{ x: number; y: number; z: number; speed: number; phase: number }>;
  };
}

function tagGroup(group: THREE.Object3D, id: BuildingId) {
  group.userData.buildingId = id;
  group.traverse((c) => {
    c.userData.buildingId = id;
  });
}

function mat(color: number, roughness = 0.72, metalness = 0.1, emissive = 0x000000, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity });
}

function createPhoenixWingGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.45, 0.12, 0.95, 0.65);
  s.quadraticCurveTo(1.22, 1.05, 1.05, 1.55);
  s.quadraticCurveTo(0.75, 1.15, 0.52, 0.96);
  s.lineTo(0.68, 0.72);
  s.lineTo(0.32, 0.62);
  s.lineTo(0.44, 0.36);
  s.lineTo(0, 0.24);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

/** Authentic pointed Islamic dome profile via LatheGeometry (NOT a plain half-sphere). */
function createIslamicDomeGeometry(radius: number, height: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Slight inward pinch at base + graceful pointed ogee summit
    const r = radius * Math.sin(Math.pow(1 - t, 0.78) * Math.PI * 0.56);
    const y = Math.pow(t, 0.92) * height;
    pts.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  return new THREE.LatheGeometry(pts, 28);
}

/** Creates an authentic multi-tiered curved pagoda roof slab. */
function createPagodaRoof(width: number, depth: number, color: number): THREE.Group {
  const roof = new THREE.Group();
  const roofMat = mat(color, 0.55, 0.18);
  const goldTrim = mat(0xd2a258, 0.35, 0.65);

  const layers = 4;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const w = width * (1 - t * 0.52);
    const d = depth * (1 - t * 0.52);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), roofMat);
    slab.position.y = i * 0.13;
    slab.castShadow = true;
    roof.add(slab);
  }

  // Swept upturned corner eaves (4 corners)
  const eaveGeo = new THREE.BoxGeometry(0.42, 0.08, 0.42);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(eaveGeo, roofMat);
      corner.position.set(sx * (width * 0.48), 0.08, sz * (depth * 0.48));
      corner.rotation.z = -sx * 0.34;
      corner.rotation.x = sz * 0.34;
      roof.add(corner);
    }
  }

  // Ornate top ridge beam with brass end-caps
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(width * 0.58, 0.11, 0.16), goldTrim);
  ridge.position.y = layers * 0.13 + 0.02;
  roof.add(ridge);

  return roof;
}

export function buildAllCityLandmarks(scene: THREE.Scene): BuiltCityLandmarks {
  const disposables: THREE.Texture[] = [];
  const brickRed = createBrickTexture('#6c3e2e', '#573022', '#2b1e18');
  const brickCharcoal = createBrickTexture('#3a3736', '#2f2c2b', '#1b1918');
  const woodDeck = createWoodDeckTexture();
  const shojiTex = createShojiTexture();
  const loftWinTex = createLoftWindowTexture();
  const serverTex = createServerRackTexture();
  const kitchenWinTex = createKitchenWindowTexture();
  const smokeWinTex = createSmokehouseWindowTexture();
  disposables.push(
    brickRed,
    brickCharcoal,
    woodDeck,
    shojiTex,
    loftWinTex,
    serverTex,
    kitchenWinTex,
    smokeWinTex
  );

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
  const ringMats = {} as Record<BuildingId, THREE.MeshStandardMaterial>;
  const smokeParticles: BuiltCityLandmarks['animated']['smokeParticles'] = [];

  const addPad = (parent: THREE.Group, id: BuildingId, radius: number, accentHex: number) => {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius + 0.24, 0.24, 24),
      mat(0x2d2722, 0.82, 0.08)
    );
    pad.position.y = 0.12;
    pad.receiveShadow = true;
    parent.add(pad);

    const ringMat = mat(accentHex, 0.28, 0.3, accentHex, 0.55);
    ringMats[id] = ringMat;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.04, 0.06, 8, 40), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.24;
    parent.add(ring);
  };

  const addSmoke = (parent: THREE.Group, x: number, y: number, z: number, count: number, drift = 0.22) => {
    for (let i = 0; i < count; i++) {
      const p = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.16 + i * 0.035, 1),
        new THREE.MeshStandardMaterial({
          color: 0xe6dbd0,
          transparent: true,
          opacity: 0.34,
          roughness: 1,
          depthWrite: false,
        })
      );
      p.position.set(x, y, z);
      parent.add(p);
      smokeParticles.push({
        mesh: p,
        origin: new THREE.Vector3(x, y, z),
        speed: 0.42 + (i % 3) * 0.12,
        phase: (i / count) * 2.5,
        drift,
      });
    }
  };

  // =========================================================================
  // 1. TOWN HALL HQ — PHOENIX CITADEL (Center)
  // =========================================================================
  let phoenixCrystal!: THREE.Mesh;
  let astrolabe1!: THREE.Mesh;
  let astrolabe2!: THREE.Mesh;
  let phoenixWings!: THREE.Group;
  {
    const g = new THREE.Group();
    addPad(g, 'townhall', 2.45, 0xdf6a35);

    const limestone = mat(0xb8a892, 0.8, 0.05);
    const warmStone = mat(0x8e7d6a, 0.82, 0.06);
    const brass = mat(0xd8a85a, 0.28, 0.82);

    // Grand stepped plinth + classical colonnade rotunda
    const steps = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.28, 0.42, 16), warmStone);
    steps.position.y = 0.42;
    steps.receiveShadow = true;
    steps.castShadow = true;
    g.add(steps);

    const coreRotunda = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.56, 1.4, 16), limestone);
    coreRotunda.position.y = 1.32;
    coreRotunda.castShadow = true;
    g.add(coreRotunda);

    // 8 Classical Columns ringing the rotunda
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 1.38, 10), limestone);
      col.position.set(Math.cos(a) * 1.82, 1.32, Math.sin(a) * 1.82);
      col.castShadow = true;
      g.add(col);
    }

    const cornice1 = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 1.92, 0.22, 16), brass);
    cornice1.position.y = 2.08;
    cornice1.castShadow = true;
    g.add(cornice1);

    // Upper Art-Deco Octagonal Spire Tower
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.36, 1.85, 8), warmStone);
    tower.position.y = 3.1;
    tower.castShadow = true;
    g.add(tower);

    // Gilded vertical corner fins + glowing amber arched windows
    const winMat = mat(0xffe0a4, 0.2, 0.05, 0xffa042, 1.5);
    windowMats.townhall.push(winMat);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.9, 0.18), brass);
      fin.position.set(Math.sin(a) * 1.24, 3.1, Math.cos(a) * 1.24);
      fin.rotation.y = a;
      g.add(fin);

      if (i % 2 === 0) {
        const wa = (i / 8) * Math.PI * 2;
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.05, 0.1), winMat);
        win.position.set(Math.sin(wa) * 1.2, 3.05, Math.cos(wa) * 1.2);
        win.rotation.y = wa;
        g.add(win);
      }
    }

    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.16, 0.95, 8), mat(0xc75628, 0.44, 0.34));
    crown.position.y = 4.48;
    crown.castShadow = true;
    g.add(crown);

    // Sculpted Golden Phoenix Wings Monument flanking the Flame Beacon!
    phoenixWings = new THREE.Group();
    const wingGeo = createPhoenixWingGeometry();
    const wingMat = mat(0xe3b260, 0.24, 0.85, 0xd48b35, 0.25);
    const leftWing = new THREE.Mesh(wingGeo, wingMat);
    leftWing.position.set(-0.62, 0.12, 0);
    leftWing.scale.set(-0.72, 0.72, 0.72);
    leftWing.rotation.y = 0.2;
    const rightWing = new THREE.Mesh(wingGeo, wingMat);
    rightWing.position.set(0.62, 0.12, 0);
    rightWing.scale.set(0.72, 0.72, 0.72);
    rightWing.rotation.y = -0.2;
    phoenixWings.add(leftWing, rightWing);
    phoenixWings.position.y = 5.45;
    g.add(phoenixWings);

    // Orbiting Brass Astrolabe Rings + Blooming Flame Crystal
    astrolabe1 = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.032, 8, 36), brass);
    astrolabe1.position.y = 5.6;
    g.add(astrolabe1);

    astrolabe2 = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.028, 8, 32), brass);
    astrolabe2.position.y = 5.6;
    g.add(astrolabe2);

    const flameMat = mat(0xffaa5c, 0.12, 0.1, 0xff7832, 2.2);
    windowMats.townhall.push(flameMat);
    phoenixCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), flameMat);
    phoenixCrystal.position.y = 5.6;
    g.add(phoenixCrystal);

    g.position.set(0, 0, 0);
    tagGroup(g, 'townhall');
    scene.add(g);
    groups.townhall = g;
  }

  // =========================================================================
  // 2. THE MASJID (East — Sculpted Pointed Gold Dome + Twin Minarets)
  // =========================================================================
  {
    const g = new THREE.Group();
    addPad(g, 'masjid', 2.45, 0xd2a258);

    const travertine = mat(0xc8baa2, 0.8, 0.05);
    const sandTrim = mat(0xae9c82, 0.82, 0.08);
    const goldDomeMat = mat(0xdba84e, 0.24, 0.86, 0xc79238, 0.14);
    windowMats.masjid.push(goldDomeMat);

    // Courtyard platform + low decorative parapet
    const court = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.26, 2.95), sandTrim);
    court.position.y = 0.34;
    court.receiveShadow = true;
    g.add(court);

    // Main Prayer Hall
    const hall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.56, 2.35), travertine);
    hall.position.set(0, 1.24, -0.1);
    hall.castShadow = true;
    hall.receiveShadow = true;
    g.add(hall);

    // Recessed Front Iwan Portal Frame
    const iwanFrame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.42, 0.28), sandTrim);
    iwanFrame.position.set(0, 1.18, 1.12);
    iwanFrame.castShadow = true;
    g.add(iwanFrame);

    // Octagonal Clerestory Drum + Sculpted Lathe Islamic Dome
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.12, 0.44, 16), sandTrim);
    drum.position.set(0, 2.22, -0.1);
    drum.castShadow = true;
    g.add(drum);

    const dome = new THREE.Mesh(createIslamicDomeGeometry(1.12, 1.48), goldDomeMat);
    dome.position.set(0, 2.38, -0.1);
    dome.castShadow = true;
    g.add(dome);

    // Golden Crescent Finial atop Main Dome
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.045, 0.42, 8), goldDomeMat);
    finial.position.set(0, 4.02, -0.1);
    g.add(finial);
    const crescent = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.036, 8, 20, Math.PI * 1.45),
      mat(0xffe092, 0.2, 0.88, 0xd8a852, 0.55)
    );
    crescent.position.set(0, 4.3, -0.1);
    crescent.rotation.z = 0.55;
    g.add(crescent);

    // Warm Glowing Arched Sanctuary Door & Windows
    const archGlow = mat(0xffe4ad, 0.2, 0, 0xf2ba5c, 1.45);
    windowMats.masjid.push(archGlow);
    const mainDoor = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.05, 0.1), archGlow);
    mainDoor.position.set(0, 1.0, 1.24);
    g.add(mainDoor);

    for (const sx of [-0.88, 0.88]) {
      const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.65, 0.08), archGlow);
      sideW.position.set(sx, 1.22, 1.08);
      g.add(sideW);
    }

    // Twin Slender Minarets
    for (const mx of [-1.42, 1.42]) {
      const mBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.9, 0.56), sandTrim);
      mBase.position.set(mx, 0.9, -1.08);
      mBase.castShadow = true;
      g.add(mBase);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.27, 2.75, 10), travertine);
      shaft.position.set(mx, 2.68, -1.08);
      shaft.castShadow = true;
      g.add(shaft);

      const balc = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.28, 0.22, 10), goldDomeMat);
      balc.position.set(mx, 3.65, -1.08);
      g.add(balc);

      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.42, 8), archGlow);
      lantern.position.set(mx, 4.08, -1.08);
      g.add(lantern);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 10), goldDomeMat);
      cap.position.set(mx, 4.62, -1.08);
      g.add(cap);
    }

    g.position.set(6.8, 0, -1.0);
    g.rotation.y = -0.58;
    tagGroup(g, 'masjid');
    scene.add(g);
    groups.masjid = g;
  }

  // =========================================================================
  // 3. IRON LOFT GYM (North-West — Brick Loft + Sawtooth Skylight + Barbell)
  // =========================================================================
  let gymBarbell!: THREE.Group;
  {
    const g = new THREE.Group();
    addPad(g, 'gym', 2.28, 0xc76d42);

    const brickMat = new THREE.MeshStandardMaterial({ map: brickCharcoal, roughness: 0.82, metalness: 0.12 });
    const steelMat = mat(0x201e1d, 0.42, 0.68);
    const gymWinMat = new THREE.MeshStandardMaterial({
      map: loftWinTex,
      emissiveMap: loftWinTex,
      emissive: new THREE.Color(0xff9b48),
      emissiveIntensity: 1.15,
      roughness: 0.22,
      metalness: 0.15,
    });
    windowMats.gym.push(gymWinMat);

    // Main Industrial Brick Hall
    const hall = new THREE.Mesh(new THREE.BoxGeometry(2.85, 1.75, 2.2), brickMat);
    hall.position.y = 1.1;
    hall.castShadow = true;
    hall.receiveShadow = true;
    g.add(hall);

    // Exterior Steel I-Beam Pilasters
    for (const px of [-1.42, -0.48, 0.48, 1.42]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.85, 0.14), steelMat);
      beam.position.set(px, 1.12, 1.12);
      g.add(beam);
    }

    // Multi-pane Loft Glass Facade
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.28, 0.08), gymWinMat);
    frontGlass.position.set(0, 1.1, 1.11);
    g.add(frontGlass);

    // Sawtooth Factory Skylight Roof (3 angled roof bays with glowing glass strips)
    for (let i = -1; i <= 1; i++) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.42, 2.18), steelMat);
      bay.position.set(i * 0.92, 2.15, 0);
      bay.rotation.z = 0.24;
      bay.castShadow = true;
      g.add(bay);
    }

    // Rooftop Turf Pad + Sculpted Olympic Barbell Monument
    const turf = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.06, 1.75), mat(0x3b593d, 0.92));
    turf.position.y = 2.38;
    g.add(turf);

    gymBarbell = new THREE.Group();
    const chrome = mat(0xd8d3cc, 0.18, 0.92);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.4, 12), chrome);
    bar.rotation.z = Math.PI / 2;
    gymBarbell.add(bar);

    const emberPlate = mat(0xdf6a35, 0.34, 0.42, 0xdf6a35, 0.18);
    const ironPlate = mat(0x252322, 0.45, 0.55);
    for (const [px, rad, pMat] of [
      [-0.98, 0.4, emberPlate],
      [-0.8, 0.34, ironPlate],
      [0.8, 0.34, ironPlate],
      [0.98, 0.4, emberPlate],
    ] as const) {
      const pl = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.1, 18), pMat);
      pl.rotation.z = Math.PI / 2;
      pl.position.set(px, 0, 0);
      pl.castShadow = true;
      gymBarbell.add(pl);
    }
    gymBarbell.position.y = 2.95;
    g.add(gymBarbell);

    g.position.set(-6.0, 0, -3.8);
    g.rotation.y = 0.68;
    tagGroup(g, 'gym');
    scene.add(g);
    groups.gym = g;
  }

  // =========================================================================
  // 4. THE KITCHEN — HEARTH STUDIO & HERB CONSERVATORY (South-West)
  // =========================================================================
  {
    const g = new THREE.Group();
    addPad(g, 'kitchen', 2.2, 0x7da87e);

    const stucco = mat(0xc6b69d, 0.84, 0.04);
    const terracotta = mat(0xc25c3a, 0.72, 0.06);
    const timber = mat(0x5b3f2b, 0.82);

    // Main Culinary Cottage
    const house = new THREE.Mesh(new THREE.BoxGeometry(2.25, 1.48, 1.95), stucco);
    house.position.set(-0.25, 0.96, 0);
    house.castShadow = true;
    house.receiveShadow = true;
    g.add(house);

    // Pitched Terracotta Gable Roof (2 angled slabs)
    for (const side of [-1, 1]) {
      const slope = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.14, 1.38), terracotta);
      slope.position.set(-0.25, 2.02, side * 0.56);
      slope.rotation.x = side * 0.58;
      slope.castShadow = true;
      g.add(slope);
    }

    // Stone Hearth Chimney + Rising Cozy Steam
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.42, 0.46), mat(0x695c51, 0.88));
    chimney.position.set(-0.95, 2.38, -0.35);
    chimney.castShadow = true;
    g.add(chimney);
    addSmoke(g, -0.95, 3.16, -0.35, 4, 0.16);

    // Attached Glass Herb Greenhouse Conservatory
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xdff5e2,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.42,
    });
    const greenhouse = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.05, 1.45), glassMat);
    greenhouse.position.set(1.22, 0.76, 0.1);
    g.add(greenhouse);

    // Lush Potted Herbs glowing inside Conservatory
    const herbGreen = mat(0x5c9c62, 0.78, 0.04, 0x3b6e40, 0.25);
    for (const hz of [-0.36, 0.1, 0.54]) {
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), herbGreen);
      bush.position.set(1.22, 0.56, hz);
      g.add(bush);
    }

    // Warm Glowing Paned Kitchen Windows (Front + Back for 360° detail)
    const warmWin = new THREE.MeshStandardMaterial({
      map: kitchenWinTex,
      emissiveMap: kitchenWinTex,
      emissive: new THREE.Color(0xffbe5e),
      emissiveIntensity: 1.45,
      roughness: 0.28,
    });
    windowMats.kitchen.push(warmWin);
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.78, 0.1), warmWin);
    win.position.set(-0.25, 1.06, 0.96);
    g.add(win);
    const backWin = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62, 0.08), warmWin);
    backWin.position.set(-0.25, 1.06, -0.96);
    g.add(backWin);

    // Timber Pergola Frame over front patio
    for (const px of [-1.15, 0.65]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.35, 6), timber);
      post.position.set(px, 0.9, 1.45);
      g.add(post);
    }
    const header = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 0.12), timber);
    header.position.set(-0.25, 1.56, 1.45);
    g.add(header);

    g.position.set(-5.2, 0, 4.6);
    g.rotation.y = 0.72;
    tagGroup(g, 'kitchen');
    scene.add(g);
    groups.kitchen = g;
  }

  // =========================================================================
  // 5. EMBER SMOKE & FLAVOR HQ — BBQ SMOKEHOUSE (South-East)
  // =========================================================================
  {
    const g = new THREE.Group();
    addPad(g, 'restaurant', 2.48, 0xe06b36);

    const brickMat = new THREE.MeshStandardMaterial({ map: brickRed, roughness: 0.84, metalness: 0.06 });
    const deckMat = new THREE.MeshStandardMaterial({ map: woodDeck, roughness: 0.78 });
    const metalRoof = mat(0x282321, 0.45, 0.55);

    // Cedar Outdoor Patio Deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 2.95), deckMat);
    deck.position.set(0.18, 0.28, 0.24);
    deck.receiveShadow = true;
    g.add(deck);

    // Main Brick Smokehouse
    const main = new THREE.Mesh(new THREE.BoxGeometry(2.45, 1.56, 2.0), brickMat);
    main.position.set(-0.22, 1.12, -0.2);
    main.castShadow = true;
    main.receiveShadow = true;
    g.add(main);

    // Pitched Corrugated Metal Roof
    for (const side of [-1, 1]) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.12, 1.35), metalRoof);
      roof.position.set(-0.22, 2.15, -0.2 + side * 0.55);
      roof.rotation.x = side * 0.46;
      roof.castShadow = true;
      g.add(roof);
    }

    // Tavern Mullioned Storefront with Hanging Pendant Lamps + Back Window
    const warmFront = new THREE.MeshStandardMaterial({
      map: smokeWinTex,
      emissiveMap: smokeWinTex,
      emissive: new THREE.Color(0xff9b42),
      emissiveIntensity: 1.55,
      roughness: 0.25,
    });
    windowMats.restaurant.push(warmFront);
    const storefront = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.94, 0.1), warmFront);
    storefront.position.set(-0.22, 0.98, 0.8);
    g.add(storefront);
    const backWindow = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.62, 0.08), warmFront);
    backWindow.position.set(-0.22, 1.15, -1.2);
    g.add(backWindow);

    // Timber Patio Posts + Drooping Edison String Lights + Candlelit Patio Tables!
    const postMat = mat(0x473021, 0.85);
    const bulbMat = mat(0xffe7a8, 0.15, 0, 0xffaa44, 2.4);
    windowMats.restaurant.push(bulbMat);
    for (const px of [-1.32, 0.88]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.55, 6), postMat);
      post.position.set(px, 1.1, 1.52);
      g.add(post);
    }
    for (let i = 0; i <= 6; i++) {
      const u = i / 6;
      const x = -1.32 + u * 2.2;
      const sag = Math.sin(u * Math.PI) * 0.22;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.078, 8, 8), bulbMat);
      bulb.position.set(x, 1.82 - sag, 1.52);
      g.add(bulb);
    }

    // Two rustic wooden outdoor dining tables with glowing amber candles
    for (const tx of [-0.75, 0.28]) {
      const tableTop = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.07, 0.42), postMat);
      tableTop.position.set(tx, 0.62, 1.24);
      g.add(tableTop);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.26, 6), postMat);
      leg.position.set(tx, 0.48, 1.24);
      g.add(leg);
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.1, 6), bulbMat);
      candle.position.set(tx, 0.7, 1.24);
      g.add(candle);
    }

    // Heavy Iron Offset BBQ Barrel Smoker + Glowing Firebox + Firewood Stack
    const iron = mat(0x1d1b1a, 0.36, 0.78);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.24, 16), iron);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(1.42, 0.86, 0.12);
    barrel.castShadow = true;
    g.add(barrel);

    const firebox = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 0.52), iron);
    firebox.position.set(2.04, 0.66, 0.12);
    g.add(firebox);

    // Glowing Firebox Ember Vent
    const coalGlow = mat(0xff6b28, 0.2, 0, 0xff4c12, 2.8);
    windowMats.restaurant.push(coalGlow);
    const slit = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.32), coalGlow);
    slit.position.set(2.3, 0.64, 0.12);
    g.add(slit);

    // Tall Offset Smokestack + Volumetric BBQ Smoke Plume
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.0, 10), iron);
    stack.position.set(0.95, 1.82, 0.12);
    stack.castShadow = true;
    g.add(stack);
    addSmoke(g, 0.95, 2.9, 0.12, 7, 0.26);

    // Stacked Oak Logs beside Smoker
    const logMat = mat(0x734b30, 0.9);
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.48, 6), logMat);
      log.rotation.x = Math.PI / 2;
      log.position.set(1.45 + (i % 2) * 0.15, 0.43 + Math.floor(i / 2) * 0.12, 1.0);
      g.add(log);
    }

    g.position.set(5.2, 0, 4.8);
    g.rotation.y = 0.52;
    tagGroup(g, 'restaurant');
    scene.add(g);
    groups.restaurant = g;
  }

  // =========================================================================
  // 6. THE DATA CENTER (North-East — Brutalist Obsidian Server Monolith)
  // =========================================================================
  const dcFans: THREE.Object3D[] = [];
  const dcLedMats: THREE.MeshStandardMaterial[] = [];
  let dcDish!: THREE.Object3D;
  let dcBeacon!: THREE.MeshStandardMaterial;
  {
    const g = new THREE.Group();
    addPad(g, 'datacenter', 2.25, 0x6f9e76);

    const obsidian = mat(0x1b1e23, 0.34, 0.58);
    const titanium = mat(0x3a404a, 0.28, 0.72);
    const rackMat = new THREE.MeshStandardMaterial({
      map: serverTex,
      emissiveMap: serverTex,
      emissive: new THREE.Color(0x88eb9d),
      emissiveIntensity: 1.25,
      roughness: 0.22,
      metalness: 0.35,
    });
    dcLedMats.push(rackMat);
    windowMats.datacenter.push(rackMat);

    // Stepped Brutalist Base + Cantilevered Upper Server Vault
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.15, 1.85), obsidian);
    base.position.y = 0.78;
    base.castShadow = true;
    g.add(base);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.62, 2.15), obsidian);
    upper.position.y = 2.15;
    upper.castShadow = true;
    g.add(upper);

    // Glowing Server-Rack Matrix Glass Panels on Front & Back
    for (const fz of [1.085, -1.085]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.26, 0.04), rackMat);
      panel.position.set(0, 2.15, fz);
      g.add(panel);
    }

    // Architectural Vertical Cooling Louvers on Sides
    for (const sx of [-1.27, 1.27]) {
      for (let i = -2; i <= 2; i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.5, 0.14), titanium);
        fin.position.set(sx, 2.15, i * 0.4);
        g.add(fin);
      }
    }

    // Twin Rooftop Chiller Turbines with Spinning Brass Blades
    for (const fx of [-0.62, 0.62]) {
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.28, 14), titanium);
      housing.position.set(fx, 3.1, 0.1);
      g.add(housing);

      const rotor = new THREE.Group();
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.14), mat(0xd8a85a, 0.3, 0.75));
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.76), mat(0xd8a85a, 0.3, 0.75));
      rotor.add(b1, b2);
      rotor.position.set(fx, 3.25, 0.1);
      g.add(rotor);
      dcFans.push(rotor);
    }

    // Sweeping Parabolic Dish + Blinking Aviation Beacon Mast
    dcDish = new THREE.Group();
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.46),
      mat(0xd4cfc7, 0.28, 0.55)
    );
    dish.rotation.x = Math.PI * 0.68;
    dcDish.add(dish);
    dcDish.position.set(-0.3, 3.45, -0.58);
    g.add(dcDish);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 1.05, 6), titanium);
    mast.position.set(0.88, 3.48, -0.68);
    g.add(mast);

    dcBeacon = mat(0xff6040, 0.2, 0, 0xff4520, 2.4);
    const beaconBulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), dcBeacon);
    beaconBulb.position.set(0.88, 4.02, -0.68);
    g.add(beaconBulb);

    g.position.set(3.6, 0, -6.4);
    g.rotation.y = -0.45;
    tagGroup(g, 'datacenter');
    scene.add(g);
    groups.datacenter = g;
  }

  // =========================================================================
  // 7. THE DOJO (West — Curved Pagoda Eaves + Shoji + Torii Gate + Sakura)
  // =========================================================================
  let sakuraPetals!: THREE.Points;
  const sakuraSeeds: BuiltCityLandmarks['animated']['sakuraSeeds'] = [];
  {
    const g = new THREE.Group();
    addPad(g, 'dojo', 2.4, 0xc6534b);

    const stone = mat(0x4a433d, 0.86);
    const vermilion = mat(0xb23e32, 0.56, 0.14);
    const shojiMat = new THREE.MeshStandardMaterial({
      map: shojiTex,
      emissiveMap: shojiTex,
      emissive: new THREE.Color(0xffb55c),
      emissiveIntensity: 1.2,
      roughness: 0.4,
    });
    windowMats.dojo.push(shojiMat);

    // Raised Stone Foundation + Steps
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.42, 2.45), stone);
    plinth.position.y = 0.42;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    g.add(plinth);

    // Ground Floor Pavilion + Vermilion Corner Pillars + Shoji Lattice Screens
    const floor1 = new THREE.Mesh(new THREE.BoxGeometry(2.25, 1.18, 2.0), mat(0x3a2e26, 0.8));
    floor1.position.y = 1.2;
    floor1.castShadow = true;
    g.add(floor1);

    const frontShoji = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.92, 0.08), shojiMat);
    frontShoji.position.set(0, 1.18, 1.0);
    g.add(frontShoji);

    for (const px of [-1.14, 1.14]) {
      for (const pz of [-1.0, 1.0]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.24, 8), vermilion);
        p.position.set(px, 1.22, pz);
        g.add(p);
      }
    }

    // Tier 1 Curved Pagoda Roof
    const roof1 = createPagodaRoof(3.05, 2.75, 0x262324);
    roof1.position.y = 1.82;
    g.add(roof1);

    // Upper Chamber + Tier 2 Curved Pagoda Roof
    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.72, 1.32), vermilion);
    upper.position.y = 2.58;
    upper.castShadow = true;
    g.add(upper);

    const upperShoji = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.44, 0.08), shojiMat);
    upperShoji.position.set(0, 2.58, 0.66);
    g.add(upperShoji);

    const roof2 = createPagodaRoof(2.05, 1.88, 0x262324);
    roof2.position.y = 2.95;
    g.add(roof2);

    // Classic Vermilion Torii Entrance Gate in front of Dojo
    const torii = new THREE.Group();
    for (const tx of [-0.56, 0.56]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 1.32, 8), vermilion);
      col.position.set(tx, 0.66, 0);
      torii.add(col);
    }
    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.12, 0.18), mat(0x232020, 0.5));
    kasagi.position.y = 1.36;
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.09, 0.12), vermilion);
    nuki.position.y = 1.06;
    torii.add(kasagi, nuki);
    torii.position.set(0, 0.22, 1.78);
    g.add(torii);

    // Blooming Pink Sakura Cherry Blossom Tree beside Dojo + Drifting Petals!
    const sakura = new THREE.Group();
    const sTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.15, 1.35, 7), mat(0x4a342a, 0.9));
    sTrunk.position.y = 0.68;
    sTrunk.rotation.z = -0.18;
    sakura.add(sTrunk);

    const blossomMat = mat(0xe8a4b2, 0.82, 0.02, 0xc97086, 0.16);
    for (const [bx, by, bz, br] of [
      [-0.2, 1.55, 0.05, 0.56],
      [0.24, 1.72, -0.1, 0.48],
      [-0.38, 1.36, -0.18, 0.38],
      [0.05, 1.88, 0.22, 0.36],
    ]) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(br, 1), blossomMat);
      puff.position.set(bx, by, bz);
      puff.castShadow = true;
      sakura.add(puff);
    }
    sakura.position.set(1.62, 0.2, 0.95);
    g.add(sakura);

    // Drifting Sakura Petals
    const pCount = 24;
    const pGeo = new THREE.BufferGeometry();
    const pArr = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      sakuraSeeds.push({
        x: 1.62 + (Math.random() - 0.5) * 1.4,
        y: 0.4 + Math.random() * 1.8,
        z: 0.95 + (Math.random() - 0.5) * 1.4,
        speed: 0.18 + Math.random() * 0.22,
        phase: Math.random() * Math.PI * 2,
      });
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    sakuraPetals = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({ color: 0xf6c2cf, size: 0.13, transparent: true, opacity: 0.85 })
    );
    g.add(sakuraPetals);

    g.position.set(-7.0, 0, 0.8);
    g.rotation.y = 1.45;
    tagGroup(g, 'dojo');
    scene.add(g);
    groups.dojo = g;
  }

  return {
    groups,
    windowMats,
    ringMats,
    disposables,
    animated: {
      phoenixCrystal,
      astrolabe1,
      astrolabe2,
      phoenixWings,
      gymBarbell,
      dcFans,
      dcLedMats,
      dcDish,
      dcBeacon,
      smokeParticles,
      sakuraPetals,
      sakuraSeeds,
    },
  };
}
