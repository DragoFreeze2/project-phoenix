import * as THREE from 'three';

export interface PbrMapSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface WindowMapSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/** Deterministic fast PRNG (Mulberry32) so procedural textures never flicker across boots. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  srgb = true,
  clamp = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warm sun-baked Erbil ashlar travertine limestone with recessed mortar joints,
 * sedimentary pores, bump depth, and matte/satin roughness variation.
 */
export function createTravertineMaps(repeatX = 2, repeatY = 2): PbrMapSet {
  const size = 512;
  const rand = mulberry32(104729);
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBmp, bCtx] = makeCanvas(size, size);
  const [cRgh, rCtx] = makeCanvas(size, size);

  // Mortar background
  ctx.fillStyle = '#9a8b74';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#282828';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#f2f2f2'; // high roughness mortar (~0.95)
  rCtx.fillRect(0, 0, size, size);

  const palette = ['#ddd0b8', '#d5c5aa', '#cbb99b', '#e2d7c2', '#c5b293'];
  const rows = 8;
  const rh = size / rows;

  for (let r = 0; r < rows; r++) {
    const cols = r % 2 === 0 ? 4 : 5;
    const cw = size / cols;
    const offset = r % 2 === 0 ? 0 : cw * 0.45;
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + offset;
      const y = r * rh;
      const pad = 3;
      const bw = cw - pad * 2;
      const bh = rh - pad * 2;

      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      ctx.fillRect(x + pad, y + pad, bw, bh);

      // Subtle sedimentary horizontal strata bands
      for (let s = 0; s < 5; s++) {
        const sy = y + pad + rand() * bh;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,248,236,0.09)' : 'rgba(110,92,70,0.08)';
        ctx.fillRect(x + pad, sy, bw, 2 + rand() * 4);
      }

      // Subtle bevel top highlight and bottom shadow
      ctx.fillStyle = 'rgba(255, 250, 240, 0.14)';
      ctx.fillRect(x + pad, y + pad, bw, 3);
      ctx.fillStyle = 'rgba(72, 58, 42, 0.14)';
      ctx.fillRect(x + pad, y + pad + bh - 3, bw, 3);

      // Bump block elevation
      const bVal = Math.floor(175 + rand() * 55);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(x + pad, y + pad, bw, bh);

      // Honed travertine roughness (~0.68 - 0.80)
      const rVal = Math.floor(172 + rand() * 34);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(x + pad, y + pad, bw, bh);
    }
  }

  // Fine mineral pitting across stone surface
  for (let i = 0; i < 4200; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const ps = 1 + rand() * 2.2;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,242,0.06)' : 'rgba(76,62,46,0.08)';
    ctx.fillRect(px, py, ps, ps);
    const bv = rand() > 0.5 ? 225 : 135;
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bCtx.fillRect(px, py, ps, ps);
  }

  return {
    map: toTexture(cCol, repeatX, repeatY, true),
    bumpMap: toTexture(cBmp, repeatX, repeatY, false),
    roughnessMap: toTexture(cRgh, repeatX, repeatY, false),
  };
}

/**
 * Sunlit Erbil travertine citadel plaza with concentric ashlar limestone courses,
 * subtle geometric sandstone star-rings, and warm brushed-brass inlaid compass bands.
 */
export function createPlazaMaps(): PbrMapSet {
  const size = 1024;
  const rand = mulberry32(314159);
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBmp, bCtx] = makeCanvas(size, size);
  const [cRgh, rCtx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  // Warm sunlit travertine limestone base (bright & architectural, NEVER dark mud)
  const grad = ctx.createRadialGradient(cx, cy, 48, cx, cy, size * 0.52);
  grad.addColorStop(0.0, '#d8c7ab');
  grad.addColorStop(0.42, '#cbb798');
  grad.addColorStop(0.78, '#bca686');
  grad.addColorStop(1.0, '#a69072');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c4c4c4'; // ~0.77 satin-matte limestone
  rCtx.fillRect(0, 0, size, size);

  // Subtle alternating limestone paving bands
  const ringRadii = [110, 146, 184, 224, 266, 308, 352, 396, 440, 482];
  for (let i = 0; i < ringRadii.length - 1; i++) {
    const r0 = ringRadii[i];
    const r1 = ringRadii[i + 1];
    const segs = 24 + i * 6;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      const delta = (rand() - 0.5) * 16;
      const tone = Math.min(255, Math.max(0, Math.round(205 + delta - i * 3)));
      ctx.fillStyle = `rgba(${tone}, ${Math.round(tone * 0.91)}, ${Math.round(tone * 0.77)}, 0.42)`;
      ctx.beginPath();
      ctx.arc(cx, cy, r1 - 1.5, a0, a1);
      ctx.arc(cx, cy, r0 + 1.5, a1, a0, true);
      ctx.closePath();
      ctx.fill();

      const rv = Math.round(175 + rand() * 38);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.beginPath();
      rCtx.arc(cx, cy, r1 - 2, a0, a1);
      rCtx.arc(cx, cy, r0 + 2, a1, a0, true);
      rCtx.closePath();
      rCtx.fill();
    }
  }

  // Fine mineral grain speckles
  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 2.4;
    ctx.fillStyle = rand() > 0.48 ? 'rgba(255,248,236,0.065)' : 'rgba(85,68,48,0.07)';
    ctx.fillRect(x, y, s, s);
  }

  // Concentric carved limestone joint lines
  for (const r of ringRadii) {
    ctx.strokeStyle = 'rgba(92, 74, 54, 0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    bCtx.strokeStyle = '#404040';
    bCtx.lineWidth = 2.5;
    bCtx.beginPath();
    bCtx.arc(cx, cy, r, 0, Math.PI * 2);
    bCtx.stroke();
  }

  // Radial paving stone joints
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const isMajor = i % 4 === 0;
    ctx.strokeStyle = isMajor ? 'rgba(218, 178, 108, 0.28)' : 'rgba(90, 74, 56, 0.2)';
    ctx.lineWidth = isMajor ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 146, cy + Math.sin(a) * 146);
    ctx.lineTo(cx + Math.cos(a) * 484, cy + Math.sin(a) * 484);
    ctx.stroke();

    bCtx.strokeStyle = '#505050';
    bCtx.lineWidth = isMajor ? 2 : 1.2;
    bCtx.beginPath();
    bCtx.moveTo(cx + Math.cos(a) * 146, cy + Math.sin(a) * 146);
    bCtx.lineTo(cx + Math.cos(a) * 484, cy + Math.sin(a) * 484);
    bCtx.stroke();
  }

  // Inlaid brushed-brass architectural compass rings around central canal & perimeter promenade
  for (const [rad, lw] of [
    [152, 4],
    [164, 1.5],
    [474, 4],
  ] as const) {
    ctx.strokeStyle = 'rgba(214, 168, 86, 0.62)';
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();

    // Smooth metallic sheen on brass inlays
    rCtx.strokeStyle = '#484848';
    rCtx.lineWidth = lw + 1;
    rCtx.beginPath();
    rCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    rCtx.stroke();
  }

  return {
    map: toTexture(cCol, 1, 1, true),
    bumpMap: toTexture(cBmp, 1, 1, false),
    roughnessMap: toTexture(cRgh, 1, 1, false),
  };
}

/**
 * Multi-tone weathered running-bond masonry brick with recessed mortar bump
 * and matte mortar vs satin-clay brick roughness contrast.
 */
export function createBrickMaps(
  palette: 'kiln-red' | 'charcoal-loft',
  repeatX = 2,
  repeatY = 2
): PbrMapSet {
  const size = 512;
  const rand = mulberry32(palette === 'kiln-red' ? 77112 : 88223);
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBmp, bCtx] = makeCanvas(size, size);
  const [cRgh, rCtx] = makeCanvas(size, size);

  const mortarHex = palette === 'kiln-red' ? '#4a3d33' : '#2b2928';
  const tones =
    palette === 'kiln-red'
      ? ['#8c4530', '#7a3b28', '#984f37', '#6c3322', '#82412c']
      : ['#484543', '#3d3a39', '#524e4b', '#353332', '#44413f'];

  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#242424';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#f0f0f0';
  rCtx.fillRect(0, 0, size, size);

  const rows = 16;
  const cols = 8;
  const rh = size / rows;
  const cw = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : cw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + offset;
      const y = r * rh;
      const pad = 2.5;
      const bw = cw - pad * 2;
      const bh = rh - pad * 2;

      ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
      ctx.fillRect(x + pad, y + pad, bw, bh);

      // Subtle top edge highlight & kiln soot shading
      ctx.fillStyle = 'rgba(255, 240, 224, 0.08)';
      ctx.fillRect(x + pad, y + pad, bw, 3);
      if (rand() > 0.65) {
        ctx.fillStyle = 'rgba(18, 12, 10, 0.14)';
        ctx.fillRect(x + pad + rand() * bw * 0.4, y + pad, bw * 0.45, bh);
      }

      const bv = Math.floor(170 + rand() * 62);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x + pad, y + pad, bw, bh);

      const rv = Math.floor(168 + rand() * 38);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x + pad, y + pad, bw, bh);
    }
  }

  // Grit weathering
  for (let i = 0; i < 4500; i++) {
    const px = rand() * size;
    const py = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,236,216,0.045)' : 'rgba(12,10,8,0.09)';
    ctx.fillRect(px, py, 2, 2);
  }

  return {
    map: toTexture(cCol, repeatX, repeatY, true),
    bumpMap: toTexture(cBmp, repeatX, repeatY, false),
    roughnessMap: toTexture(cRgh, repeatX, repeatY, false),
  };
}

/** Oiled cedar timber planks with fine longitudinal wood grain, bevel seams & satin sheen. */
export function createWoodPlankMaps(repeatX = 2, repeatY = 2): PbrMapSet {
  const size = 512;
  const rand = mulberry32(44921);
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBmp, bCtx] = makeCanvas(size, size);
  const [cRgh, rCtx] = makeCanvas(size, size);

  ctx.fillStyle = '#332014';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  const planks = 10;
  const ph = size / planks;
  const plankTones = ['#754f34', '#6b472e', '#7e5538', '#63412a', '#724c32'];

  for (let i = 0; i < planks; i++) {
    const y = i * ph;
    ctx.fillStyle = plankTones[i % plankTones.length];
    ctx.fillRect(0, y + 2, size, ph - 4);

    // Fine wood grain fibers
    for (let g = 0; g < 22; g++) {
      const gy = y + 3 + rand() * (ph - 6);
      ctx.fillStyle = rand() > 0.45 ? 'rgba(38, 22, 12, 0.14)' : 'rgba(220, 175, 130, 0.08)';
      ctx.fillRect(0, gy, size, 1 + rand() * 2);
    }

    // Occasional plank end butt-joint
    const jointX = Math.floor(rand() * (size - 80) + 40);
    ctx.fillStyle = 'rgba(24, 14, 8, 0.55)';
    ctx.fillRect(jointX, y + 2, 2.5, ph - 4);

    // Bump height & satin oiled roughness
    const bv = Math.floor(185 + rand() * 40);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y + 2.5, size, ph - 5);
    bCtx.fillStyle = '#282828';
    bCtx.fillRect(jointX, y + 2, 3, ph - 4);

    const rv = Math.floor(136 + rand() * 34); // ~0.55 - 0.67 oiled wood
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y + 2, size, ph - 4);
  }

  return {
    map: toTexture(cCol, repeatX, repeatY, true),
    bumpMap: toTexture(cBmp, repeatX, repeatY, false),
    roughnessMap: toTexture(cRgh, repeatX, repeatY, false),
  };
}

/** Curved roof tiles (Mediterranean terracotta, Japanese kawara clay, or dark standing-seam zinc). */
export function createRoofTileMaps(
  palette: 'terracotta' | 'kawara-slate' | 'standing-seam',
  repeatX = 3,
  repeatY = 2
): PbrMapSet {
  const size = 512;
  const rand = mulberry32(palette === 'terracotta' ? 9121 : palette === 'kawara-slate' ? 9122 : 9123);
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBmp, bCtx] = makeCanvas(size, size);
  const [cRgh, rCtx] = makeCanvas(size, size);

  if (palette === 'standing-seam') {
    ctx.fillStyle = '#323539';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#888888';
    rCtx.fillRect(0, 0, size, size);

    const panels = 12;
    const pw = size / panels;
    for (let i = 0; i < panels; i++) {
      const x = i * pw;
      const grad = ctx.createLinearGradient(x, 0, x + pw, 0);
      grad.addColorStop(0, '#3e4248');
      grad.addColorStop(0.15, '#2f3237');
      grad.addColorStop(0.85, '#2b2e33');
      grad.addColorStop(1, '#1d1f23');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, pw, size);

      // Standing seam rib
      ctx.fillStyle = '#4c5159';
      ctx.fillRect(x, 0, 5, size);
      bCtx.fillStyle = '#f0f0f0';
      bCtx.fillRect(x, 0, 6, size);
      rCtx.fillStyle = '#606060';
      rCtx.fillRect(x, 0, 6, size);
    }
  } else {
    const isTerra = palette === 'terracotta';
    const tones = isTerra
      ? ['#c4623d', '#b85633', '#cc6b45', '#a94c2c', '#bd5c38']
      : ['#31353e', '#2a2d36', '#373b46', '#24272f', '#2e323b'];

    ctx.fillStyle = isTerra ? '#6e321e' : '#16181e';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#252525';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = isTerra ? '#c4c4c4' : '#969696';
    rCtx.fillRect(0, 0, size, size);

    const rows = 10;
    const cols = 12;
    const rh = size / rows;
    const cw = size / cols;

    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      for (let col = 0; col < cols; col++) {
        const x = col * cw;
        const base = tones[Math.floor(rand() * tones.length)];

        // Cylindrical barrel tile shading across width
        const grad = ctx.createLinearGradient(x, y, x + cw, y);
        grad.addColorStop(0.0, 'rgba(15,12,10,0.34)');
        grad.addColorStop(0.35, 'rgba(255,245,235,0.14)');
        grad.addColorStop(0.7, 'rgba(255,245,235,0.02)');
        grad.addColorStop(1.0, 'rgba(15,12,10,0.38)');

        ctx.fillStyle = base;
        ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
        ctx.fillStyle = grad;
        ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);

        // Bottom overlap shadow lip
        ctx.fillStyle = 'rgba(12, 9, 8, 0.36)';
        ctx.fillRect(x, y + rh - 5, cw, 5);

        // Rounded bump ridge per barrel tile
        const bGrad = bCtx.createLinearGradient(x, y, x + cw, y);
        bGrad.addColorStop(0, '#444444');
        bGrad.addColorStop(0.45, '#e8e8e8');
        bGrad.addColorStop(1, '#383838');
        bCtx.fillStyle = bGrad;
        bCtx.fillRect(x + 1, y + 1, cw - 2, rh - 4);

        const rv = isTerra ? Math.floor(170 + rand() * 30) : Math.floor(115 + rand() * 28);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
      }
    }
  }

  return {
    map: toTexture(cCol, repeatX, repeatY, true),
    bumpMap: toTexture(cBmp, repeatX, repeatY, false),
    roughnessMap: toTexture(cRgh, repeatX, repeatY, false),
  };
}

/** Warm Mediterranean hand-troweled lime stucco for Kitchen & Dojo plaster panels. */
export function createStuccoMaps(baseHex = '#ddd0b9', repeatX = 2, repeatY = 2): PbrMapSet {
  const size = 256;
  const rand = mulberry32(55109);
  const [cCol, ctx] = makeCanvas(size, size);
  const [cBmp, bCtx] = makeCanvas(size, size);
  const [cRgh, rCtx] = makeCanvas(size, size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#a0a0a0';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dadada';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 2 + rand() * 9;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,240,0.05)' : 'rgba(105,86,66,0.055)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();

    const bv = rand() > 0.5 ? 195 : 135;
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    bCtx.beginPath();
    bCtx.arc(x, y, rad * 0.7, 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    map: toTexture(cCol, repeatX, repeatY, true),
    bumpMap: toTexture(cBmp, repeatX, repeatY, false),
    roughnessMap: toTexture(cRgh, repeatX, repeatY, false),
  };
}

/** 512px Crisp mullioned architectural arched/citadel glass with glossy panes & matte mullions. */
export function createArchedWindowMaps(): WindowMapSet {
  const s = 512;
  const [cCol, ctx] = makeCanvas(s, s);
  const [cRgh, rCtx] = makeCanvas(s, s);

  const grad = ctx.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0.0, '#fff0c8');
  grad.addColorStop(0.45, '#f6be68');
  grad.addColorStop(0.85, '#c47b34');
  grad.addColorStop(1.0, '#78441e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  // Glossy glass roughness (~0.12)
  rCtx.fillStyle = '#202020';
  rCtx.fillRect(0, 0, s, s);

  // Warm interior chandelier / lantern glow depth
  const glow = ctx.createRadialGradient(s * 0.5, s * 0.38, 12, s * 0.5, s * 0.42, s * 0.42);
  glow.addColorStop(0, 'rgba(255, 250, 224, 0.85)');
  glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, s, s);

  // Geometric brass-bronze lattice mullions (matte roughness ~0.82)
  const drawMullions = (target: CanvasRenderingContext2D, color: string) => {
    target.fillStyle = color;
    target.strokeStyle = color;
    target.lineWidth = 10;
    // Vertical ribs
    target.fillRect(s * 0.5 - 5, 0, 10, s);
    target.fillRect(s * 0.25 - 3, 0, 6, s);
    target.fillRect(s * 0.75 - 3, 0, 6, s);
    // Horizontal transoms
    for (const y of [s * 0.24, s * 0.5, s * 0.76]) {
      target.fillRect(0, y - 5, s, 10);
    }
    // Delicate diamond transom lattice in upper quarter
    target.beginPath();
    target.moveTo(0, s * 0.12);
    target.lineTo(s * 0.25, 0);
    target.lineTo(s * 0.5, s * 0.24);
    target.lineTo(s * 0.75, 0);
    target.lineTo(s, s * 0.12);
    target.stroke();
  };
  drawMullions(ctx, '#382a1e');
  drawMullions(rCtx, '#d6d6d6');

  return {
    map: toTexture(cCol, 1, 1, true),
    roughnessMap: toTexture(cRgh, 1, 1, false),
  };
}

/** 512px Multi-pane black-steel industrial loft window with interior athletic silhouettes. */
export function createLoftWindowMaps(): WindowMapSet {
  const s = 512;
  const [cCol, ctx] = makeCanvas(s, s);
  const [cRgh, rCtx] = makeCanvas(s, s);

  const grad = ctx.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0.0, '#ffe4b0');
  grad.addColorStop(0.55, '#f09e4e');
  grad.addColorStop(1.0, '#7c3f20');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  rCtx.fillStyle = '#222222';
  rCtx.fillRect(0, 0, s, s);

  // Overhead gym ceiling lights
  for (const lx of [s * 0.25, s * 0.75]) {
    const g = ctx.createRadialGradient(lx, s * 0.16, 6, lx, s * 0.16, 90);
    g.addColorStop(0, 'rgba(255,252,235,0.92)');
    g.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }

  // Interior power rack & barbell plate silhouettes
  ctx.fillStyle = 'rgba(28, 22, 18, 0.34)';
  ctx.fillRect(72, 270, 18, 242);
  ctx.fillRect(204, 270, 18, 242);
  ctx.fillRect(58, 336, 178, 12);
  ctx.beginPath();
  ctx.arc(380, 412, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 220, 160, 0.18)';
  ctx.beginPath();
  ctx.arc(380, 412, 14, 0, Math.PI * 2);
  ctx.fill();

  // Industrial steel mullions
  const drawGrid = (target: CanvasRenderingContext2D, color: string) => {
    target.fillStyle = color;
    for (let i = 0; i <= 4; i++) {
      const x = (i / 4) * s;
      const w = i === 0 || i === 4 ? 18 : 12;
      target.fillRect(x - w / 2, 0, w, s);
    }
    for (let i = 0; i <= 4; i++) {
      const y = (i / 4) * s;
      const h = i === 0 || i === 4 ? 18 : 12;
      target.fillRect(0, y - h / 2, s, h);
    }
  };
  drawGrid(ctx, '#1c1a19');
  drawGrid(rCtx, '#dadada');

  return {
    map: toTexture(cCol, 1, 1, true),
    roughnessMap: toTexture(cRgh, 1, 1, false),
  };
}

/** 512px Cozy Mediterranean kitchen window with warm shelving, copper cookware & timber mullions. */
export function createKitchenWindowMaps(): WindowMapSet {
  const s = 512;
  const [cCol, ctx] = makeCanvas(s, s);
  const [cRgh, rCtx] = makeCanvas(s, s);

  const grad = ctx.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0.0, '#fff2ca');
  grad.addColorStop(0.58, '#f4ba60');
  grad.addColorStop(1.0, '#a6602a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  rCtx.fillStyle = '#202020';
  rCtx.fillRect(0, 0, s, s);

  // Subtle warm kitchen shelving & cookware silhouette
  ctx.fillStyle = 'rgba(62, 36, 18, 0.28)';
  ctx.fillRect(28, 206, s - 56, 14);
  ctx.fillRect(76, 144, 64, 62);
  ctx.fillRect(344, 134, 54, 72);
  ctx.beginPath();
  ctx.arc(256, 170, 34, 0, Math.PI * 2);
  ctx.fill();
  // Hanging herbs/pan
  ctx.fillRect(180, 220, 6, 42);
  ctx.beginPath();
  ctx.arc(183, 276, 22, 0, Math.PI * 2);
  ctx.fill();

  const drawFrame = (target: CanvasRenderingContext2D, color: string) => {
    target.fillStyle = color;
    target.fillRect(0, 0, s, 24);
    target.fillRect(0, s - 24, s, 24);
    target.fillRect(0, 0, 24, s);
    target.fillRect(s - 24, 0, 24, s);
    target.fillRect(s / 2 - 9, 0, 18, s);
    target.fillRect(0, s / 2 - 9, s, 18);
  };
  drawFrame(ctx, '#4d321f');
  drawFrame(rCtx, '#d8d8d8');

  return {
    map: toTexture(cCol, 1, 1, true),
    roughnessMap: toTexture(cRgh, 1, 1, false),
  };
}

/** 512px Warm tavern-style BBQ smokehouse storefront with hanging industrial pendant glow. */
export function createSmokehouseWindowMaps(): WindowMapSet {
  const s = 512;
  const [cCol, ctx] = makeCanvas(s, s);
  const [cRgh, rCtx] = makeCanvas(s, s);

  const grad = ctx.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0.0, '#ffd894');
  grad.addColorStop(0.55, '#eb8c3b');
  grad.addColorStop(1.0, '#6e2c14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  rCtx.fillStyle = '#202020';
  rCtx.fillRect(0, 0, s, s);

  for (const px of [104, 256, 408]) {
    ctx.fillStyle = 'rgba(30, 16, 10, 0.58)';
    ctx.fillRect(px - 3, 0, 6, 120);
    ctx.beginPath();
    ctx.moveTo(px - 34, 158);
    ctx.lineTo(px + 34, 158);
    ctx.lineTo(px + 16, 118);
    ctx.lineTo(px - 16, 118);
    ctx.closePath();
    ctx.fill();

    const lampGlow = ctx.createRadialGradient(px, 174, 4, px, 174, 78);
    lampGlow.addColorStop(0, 'rgba(255, 248, 212, 0.96)');
    lampGlow.addColorStop(0.5, 'rgba(255, 194, 96, 0.45)');
    lampGlow.addColorStop(1, 'rgba(255, 150, 55, 0)');
    ctx.fillStyle = lampGlow;
    ctx.beginPath();
    ctx.arc(px, 174, 78, 0, Math.PI * 2);
    ctx.fill();
  }

  const drawMullions = (target: CanvasRenderingContext2D, color: string) => {
    target.fillStyle = color;
    target.fillRect(0, 0, s, 22);
    target.fillRect(0, s - 22, s, 22);
    target.fillRect(0, 0, 22, s);
    target.fillRect(s - 22, 0, 22, s);
    target.fillRect(166, 0, 14, s);
    target.fillRect(332, 0, 14, s);
    target.fillRect(0, 336, s, 14);
  };
  drawMullions(ctx, '#221a16');
  drawMullions(rCtx, '#d8d8d8');

  return {
    map: toTexture(cCol, 1, 1, true),
    roughnessMap: toTexture(cRgh, 1, 1, false),
  };
}

/** 512px Crisp high-tech server-rack curtain wall with emerald/amber micro-LED telemetry rows. */
export function createServerRackMaps(): WindowMapSet {
  const s = 512;
  const rand = mulberry32(20489);
  const [cCol, ctx] = makeCanvas(s, s);
  const [cRgh, rCtx] = makeCanvas(s, s);

  ctx.fillStyle = '#0e1217';
  ctx.fillRect(0, 0, s, s);
  // Tinted architectural glass outer sheen
  rCtx.fillStyle = '#282828';
  rCtx.fillRect(0, 0, s, s);

  for (let col = 0; col < 4; col++) {
    const cx = col * 128 + 12;
    ctx.fillStyle = '#171c24';
    ctx.fillRect(cx, 16, 104, 480);

    for (let row = 0; row < 16; row++) {
      const ry = 24 + row * 29;
      ctx.fillStyle = '#0b0e13';
      ctx.fillRect(cx + 8, ry, 88, 20);

      // Subtle ventilation louvers
      ctx.fillStyle = '#1f2630';
      ctx.fillRect(cx + 12, ry + 4, 42, 4);
      ctx.fillRect(cx + 12, ry + 11, 34, 4);

      // Crisp emerald & warm amber telemetry LEDs
      const isAmber = (col * 5 + row * 3) % 7 === 0;
      const barW = 14 + Math.floor(rand() * 34);
      ctx.fillStyle = isAmber ? '#f5b04c' : '#5ce88c';
      ctx.fillRect(cx + 14, ry + 7, barW, 6);

      // Status micro-dots
      ctx.fillStyle = isAmber ? '#ffd788' : '#b2f7c8';
      ctx.fillRect(cx + 76, ry + 7, 6, 6);
      if (rand() > 0.35) {
        ctx.fillStyle = '#3dc974';
        ctx.fillRect(cx + 66, ry + 7, 6, 6);
      }
    }
  }

  // Dark anodized curtain-wall framing mullions
  const drawMullions = (target: CanvasRenderingContext2D, color: string) => {
    target.fillStyle = color;
    for (let i = 0; i <= 4; i++) {
      target.fillRect(i * 128 - 4, 0, 8, s);
    }
    target.fillRect(0, 0, s, 14);
    target.fillRect(0, s - 14, s, 14);
    target.fillRect(0, s * 0.5 - 5, s, 10);
  };
  drawMullions(ctx, '#1b2028');
  drawMullions(rCtx, '#b0b0b0');

  return {
    map: toTexture(cCol, 1, 1, true),
    roughnessMap: toTexture(cRgh, 1, 1, false),
  };
}

/** 512px Authentic backlit Japanese kumiko shoji sliding screen with warm washi paper texture. */
export function createShojiMaps(): WindowMapSet {
  const s = 512;
  const rand = mulberry32(60127);
  const [cCol, ctx] = makeCanvas(s, s);
  const [cRgh, rCtx] = makeCanvas(s, s);

  const grad = ctx.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0.0, '#fff2cf');
  grad.addColorStop(0.65, '#f6c87a');
  grad.addColorStop(1.0, '#e5a44d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  // Subtle washi mulberry paper fibers
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,240,0.16)' : 'rgba(180,130,65,0.08)';
    ctx.fillRect(rand() * s, rand() * s, 8 + rand() * 18, 1.5);
  }

  // Translucent matte paper roughness
  rCtx.fillStyle = '#909090';
  rCtx.fillRect(0, 0, s, s);

  const drawLattice = (target: CanvasRenderingContext2D, color: string) => {
    target.fillStyle = color;
    target.fillRect(0, 0, s, 22);
    target.fillRect(0, s - 22, s, 22);
    target.fillRect(0, 0, 22, s);
    target.fillRect(s - 22, 0, 22, s);
    // Sliding center stile
    target.fillRect(s / 2 - 8, 0, 16, s);
    // Crisp kumiko muntin bars
    for (let x = 84; x < s - 30; x += 84) target.fillRect(x, 0, 7, s);
    for (let y = 74; y < s - 30; y += 74) target.fillRect(0, y, s, 6);
  };
  drawLattice(ctx, '#3a261a');
  drawLattice(rCtx, '#dcdcdc');

  return {
    map: toTexture(cCol, 1, 1, true),
    roughnessMap: toTexture(cRgh, 1, 1, false),
  };
}

/** Raked pale Zen karesansui gravel waves for The Dojo courtyard garden. */
export function createZenGravelTexture(): THREE.CanvasTexture {
  const s = 256;
  const [c, ctx] = makeCanvas(s, s);
  ctx.fillStyle = '#d4cbb8';
  ctx.fillRect(0, 0, s, s);

  for (let y = 6; y < s; y += 12) {
    ctx.strokeStyle = 'rgba(128, 118, 102, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= s; x += 8) {
      const wy = y + Math.sin((x / s) * Math.PI * 4) * 3.2;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 250, 240, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = 0; x <= s; x += 8) {
      const wy = y - 2 + Math.sin((x / s) * Math.PI * 4) * 3.2;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
  return toTexture(c, 2, 2, true);
}

/** Soft radial-feathered luminous circular sprite texture (stars, embers, sakura petals). */
export function createSoftGlowSpriteTexture(): THREE.CanvasTexture {
  const s = 128;
  const [c, ctx] = makeCanvas(s, s);
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.28, 'rgba(255, 252, 242, 0.85)');
  g.addColorStop(0.62, 'rgba(255, 240, 210, 0.28)');
  g.addColorStop(1.0, 'rgba(255, 240, 210, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return toTexture(c, 1, 1, true, true);
}

/** Organic multi-lobe feathered cloud wisp sprite texture (BBQ woodsmoke & Kitchen steam). */
export function createSoftSmokeTexture(): THREE.CanvasTexture {
  const s = 128;
  const [c, ctx] = makeCanvas(s, s);
  const lobes: Array<[number, number, number, number]> = [
    [64, 64, 52, 0.42],
    [48, 56, 36, 0.34],
    [78, 58, 34, 0.32],
    [62, 46, 32, 0.3],
    [58, 76, 30, 0.26],
  ];
  for (const [lx, ly, lr, alpha] of lobes) {
    const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, lr);
    g.addColorStop(0.0, `rgba(255, 250, 244, ${alpha})`);
    g.addColorStop(0.55, `rgba(240, 232, 224, ${alpha * 0.45})`);
    g.addColorStop(1.0, 'rgba(240, 232, 224, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(c, 1, 1, true, true);
}
