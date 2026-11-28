import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Rich warm travertine stone deck with inlaid geometric plaza rings and radial stone joints. */
export function createPlazaTexture(): THREE.CanvasTexture {
  const size = 1024;
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  // Base warm sandstone / limestone gradient
  const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.52);
  grad.addColorStop(0, '#5a4e41');
  grad.addColorStop(0.55, '#463c32');
  grad.addColorStop(0.86, '#39322a');
  grad.addColorStop(1, '#2b392b'); // subtle mossy grass outer edge
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle natural stone grain speckles
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const s = 1 + Math.random() * 2.4;
    ctx.fillStyle = Math.random() > 0.48 ? 'rgba(250,235,210,0.045)' : 'rgba(15,12,9,0.075)';
    ctx.fillRect(x, y, s, s);
  }

  // Concentric travertine tile joints
  ctx.strokeStyle = 'rgba(22, 18, 14, 0.34)';
  ctx.lineWidth = 2;
  for (let r = 80; r <= 470; r += 36) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Radial paving stone seams
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 116, cy + Math.sin(a) * 116);
    ctx.lineTo(cx + Math.cos(a) * 468, cy + Math.sin(a) * 468);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(218, 184, 130, 0.14)' : 'rgba(20, 16, 13, 0.22)';
    ctx.lineWidth = i % 3 === 0 ? 2 : 1.2;
    ctx.stroke();
  }

  // Brass inlaid compass ring around central moat
  ctx.strokeStyle = 'rgba(216, 172, 98, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 148, 0, Math.PI * 2);
  ctx.stroke();

  return toTexture(c, 1, 1, true);
}

/** Running-bond masonry brick texture for BBQ Smokehouse & Iron Loft Gym. */
export function createBrickTexture(baseHex: string, darkHex: string, mortarHex: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, 256, 256);

  const rows = 12;
  const cols = 6;
  const rh = 256 / rows;
  const cw = 256 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : cw / 2;
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + offset;
      const y = r * rh;
      ctx.fillStyle = (r * 7 + col * 13) % 3 === 0 ? darkHex : baseHex;
      ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
      ctx.fillStyle = 'rgba(255,240,220,0.05)';
      ctx.fillRect(x + 2, y + 2, cw - 4, 3);
    }
  }
  return toTexture(c, 2, 2, true);
}

/** Warm oiled cedar plank texture for BBQ deck & Kitchen pergola. */
export function createWoodDeckTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#4e3524';
  ctx.fillRect(0, 0, 256, 256);
  const planks = 10;
  const ph = 256 / planks;
  for (let i = 0; i < planks; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#5c3f2b' : '#523726';
    ctx.fillRect(0, i * ph + 1, 256, ph - 2);
    ctx.fillStyle = 'rgba(20, 12, 8, 0.45)';
    ctx.fillRect(0, (i + 1) * ph - 1.5, 256, 1.5);
  }
  return toTexture(c, 2, 2, true);
}

/** Authentic Japanese Shoji screen grid texture for The Dojo. */
export function createShojiTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#ffe8ba');
  grad.addColorStop(1, '#f4bc68');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#332219';
  // Outer wooden frame
  ctx.fillRect(0, 0, 256, 12);
  ctx.fillRect(0, 244, 256, 12);
  ctx.fillRect(0, 0, 12, 256);
  ctx.fillRect(244, 0, 12, 256);
  // Crisp muntin lattice bars
  for (let x = 48; x < 240; x += 48) ctx.fillRect(x, 0, 6, 256);
  for (let y = 42; y < 240; y += 42) ctx.fillRect(0, y, 256, 5);
  return toTexture(c, 1, 1, true);
}

/** Multi-pane industrial black-steel warehouse loft window texture for Iron Loft Gym. */
export function createLoftWindowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#ffd69a');
  grad.addColorStop(0.65, '#f09a4e');
  grad.addColorStop(1, '#8a4c28');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle silhouette of interior squat rack & gym plates inside window
  ctx.fillStyle = 'rgba(28, 22, 18, 0.32)';
  ctx.fillRect(36, 148, 10, 108);
  ctx.fillRect(102, 148, 10, 108);
  ctx.fillRect(28, 178, 92, 6);
  ctx.beginPath();
  ctx.arc(188, 212, 26, 0, Math.PI * 2);
  ctx.fill();

  // Industrial steel mullions
  ctx.fillStyle = '#1e1c1b';
  for (let x = 0; x <= 256; x += 64) ctx.fillRect(x - 4, 0, 8, 256);
  for (let y = 0; y <= 256; y += 64) ctx.fillRect(0, y - 4, 256, 8);
  return toTexture(c, 1, 1, true);
}

/** Sleek glowing server-rack LED matrix texture for The Data Center. */
export function createServerRackTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, 256, 256);

  // Vertical rack columns
  for (let col = 0; col < 4; col++) {
    const cx = col * 64 + 6;
    ctx.fillStyle = '#1c2026';
    ctx.fillRect(cx, 8, 52, 240);
    // Blade slots & micro-LED strips
    for (let row = 0; row < 14; row++) {
      const ry = 14 + row * 16.5;
      ctx.fillStyle = '#0e1115';
      ctx.fillRect(cx + 4, ry, 44, 11);

      // Glowing emerald & warm amber status LEDs
      const isAmber = (col + row * 3) % 5 === 0;
      ctx.fillStyle = isAmber ? '#f0a650' : '#6ee08d';
      ctx.fillRect(cx + 8, ry + 3, 10 + ((row * 7 + col * 11) % 18), 4);
      ctx.fillStyle = isAmber ? '#ffca7a' : '#a8f2bc';
      ctx.fillRect(cx + 40, ry + 3, 4, 4);
    }
  }
  return toTexture(c, 1, 1, true);
}

/** Cozy paned culinary window texture with warm interior glow and hanging pot silhouettes. */
export function createKitchenWindowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#ffe9b8');
  grad.addColorStop(0.65, '#f2b85c');
  grad.addColorStop(1, '#b66e32');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle warm shelf & cookware silhouette
  ctx.fillStyle = 'rgba(60, 34, 18, 0.28)';
  ctx.fillRect(16, 104, 224, 8);
  ctx.fillRect(40, 74, 34, 30);
  ctx.fillRect(172, 68, 28, 36);
  ctx.beginPath();
  ctx.arc(128, 86, 18, 0, Math.PI * 2);
  ctx.fill();

  // Warm timber window panes
  ctx.fillStyle = '#472f1e';
  ctx.fillRect(0, 0, 256, 14);
  ctx.fillRect(0, 242, 256, 14);
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);
  ctx.fillRect(122, 0, 12, 256);
  ctx.fillRect(0, 122, 256, 12);
  return toTexture(c, 1, 1, true);
}

/** Warm tavern-style BBQ smokehouse storefront with dark iron mullions and hanging pendant glow. */
export function createSmokehouseWindowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#ffcf86');
  grad.addColorStop(0.55, '#eb8e3f');
  grad.addColorStop(1, '#7a3418');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // 3 warm hanging industrial pendant lamps inside storefront
  for (const px of [52, 128, 204]) {
    ctx.fillStyle = 'rgba(32, 18, 12, 0.55)';
    ctx.fillRect(px - 2, 0, 4, 62);
    ctx.beginPath();
    ctx.moveTo(px - 18, 82);
    ctx.lineTo(px + 18, 82);
    ctx.lineTo(px + 9, 60);
    ctx.lineTo(px - 9, 60);
    ctx.closePath();
    ctx.fill();

    const lampGlow = ctx.createRadialGradient(px, 88, 2, px, 88, 36);
    lampGlow.addColorStop(0, 'rgba(255, 245, 200, 0.92)');
    lampGlow.addColorStop(1, 'rgba(255, 165, 70, 0)');
    ctx.fillStyle = lampGlow;
    ctx.beginPath();
    ctx.arc(px, 88, 36, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark iron storefront mullions
  ctx.fillStyle = '#231b17';
  ctx.fillRect(0, 0, 256, 12);
  ctx.fillRect(0, 244, 256, 12);
  ctx.fillRect(0, 0, 12, 256);
  ctx.fillRect(244, 0, 12, 256);
  ctx.fillRect(84, 0, 8, 256);
  ctx.fillRect(164, 0, 8, 256);
  ctx.fillRect(0, 168, 256, 8);
  return toTexture(c, 1, 1, true);
}

