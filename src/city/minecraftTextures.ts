import * as THREE from 'three';

export interface MinecraftTextures {
  grassTop: THREE.CanvasTexture;
  grassSide: THREE.CanvasTexture;
  dirt: THREE.CanvasTexture;
  stoneBrick: THREE.CanvasTexture;
  cobblestone: THREE.CanvasTexture;
  sandstone: THREE.CanvasTexture;
  quartz: THREE.CanvasTexture;
  oakPlanks: THREE.CanvasTexture;
  darkOakPlanks: THREE.CanvasTexture;
  oakLog: THREE.CanvasTexture;
  oakLeaves: THREE.CanvasTexture;
  cherryLeaves: THREE.CanvasTexture;
  goldBlock: THREE.CanvasTexture;
  ironBlock: THREE.CanvasTexture;
  netherBrick: THREE.CanvasTexture;
  obsidian: THREE.CanvasTexture;
  glass: THREE.CanvasTexture;
  glowstone: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
}

const SIZE = 16;

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function createPixelTexture(
  seed: number,
  draw: (ctx: CanvasRenderingContext2D, rng: () => number) => void,
  repeat = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    draw(ctx, mulberry32(seed));
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function drawDirtPixels(ctx: CanvasRenderingContext2D, rng: () => number, startY = 0): void {
  const dirtPalette = ['#866043', '#7a563b', '#936a4a', '#6c4b32', '#8e6748'] as const;
  for (let y = startY; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const r = rng();
      if (r < 0.08) {
        px(ctx, x, y, '#5b3e28'); // dark pebble
      } else if (r > 0.93) {
        px(ctx, x, y, '#a47d5a'); // warm sand fleck
      } else {
        px(ctx, x, y, pick(rng, dirtPalette));
      }
    }
  }
}

export function createMinecraftTextures(): MinecraftTextures {
  const grassTop = createPixelTexture(10101, (ctx, rng) => {
    const greens = ['#6ab042', '#75bc4b', '#5ea138', '#7ec752', '#529330'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        px(ctx, x, y, pick(rng, greens));
      }
    }
  });

  const dirt = createPixelTexture(10202, (ctx, rng) => {
    drawDirtPixels(ctx, rng, 0);
  });

  const grassSide = createPixelTexture(10303, (ctx, rng) => {
    drawDirtPixels(ctx, rng, 0);
    const grassColors = ['#6ab042', '#79c04e', '#5ca037'] as const;
    const overhangHeights = [3, 4, 3, 2, 3, 4, 4, 3, 2, 3, 4, 3, 3, 4, 2, 3];
    for (let x = 0; x < SIZE; x++) {
      const h = overhangHeights[x];
      for (let y = 0; y < h; y++) {
        if (y === h - 1) {
          px(ctx, x, y, '#4a852b');
        } else {
          px(ctx, x, y, pick(rng, grassColors));
        }
      }
    }
  });

  const stoneBrick = createPixelTexture(10404, (ctx, rng) => {
    const stoneTones = ['#7c7c7c', '#858585', '#747474', '#8d8d8d'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const isMortar =
          y === 0 ||
          y === 8 ||
          (y < 8 && x === 0) ||
          (y >= 8 && x === 8);
        if (isMortar) {
          px(ctx, x, y, '#525252');
        } else if (
          y === 1 ||
          y === 9 ||
          (y < 8 && x === 1) ||
          (y >= 8 && x === 9)
        ) {
          px(ctx, x, y, '#9b9b9b'); // crisp top/left highlight
        } else {
          px(ctx, x, y, pick(rng, stoneTones));
        }
      }
    }
  });

  const cobblestone = createPixelTexture(10505, (ctx, rng) => {
    // Base stone fill
    const tones = ['#848484', '#767676', '#929292', '#6b6b6b'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        px(ctx, x, y, pick(rng, tones));
      }
    }
    // Chunky pixel mortar borders between cobbles
    const mortar: [number, number][] = [
      [0, 0], [1, 0], [2, 0], [5, 0], [6, 0], [11, 0], [12, 0],
      [3, 1], [7, 1], [13, 1],
      [3, 2], [4, 2], [8, 2], [9, 2], [10, 2], [14, 2], [15, 2],
      [0, 4], [1, 4], [2, 4], [5, 4], [10, 4], [11, 4],
      [2, 5], [6, 5], [7, 5], [12, 5], [13, 5],
      [0, 7], [3, 7], [4, 7], [8, 7], [9, 7], [14, 7], [15, 7],
      [1, 9], [2, 9], [5, 9], [6, 9], [10, 9], [11, 9], [12, 9],
      [0, 11], [4, 11], [7, 11], [8, 11], [13, 11], [14, 11],
      [2, 13], [3, 13], [9, 13], [10, 13], [15, 13],
      [0, 15], [1, 15], [6, 15], [7, 15], [11, 15], [12, 15],
    ];
    for (const [mx, my] of mortar) {
      px(ctx, mx, my, '#4f4f4f');
      if (my + 1 < SIZE && rng() > 0.35) {
        px(ctx, mx, my + 1, '#a0a0a0');
      }
    }
  });

  const sandstone = createPixelTexture(10606, (ctx, rng) => {
    const warmSand = ['#dfd1a3', '#d6c593', '#e7daae', '#cbb884'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (y === 0 || y === 8) {
          px(ctx, x, y, '#bca774');
        } else if (y === 1 || y === 9) {
          px(ctx, x, y, '#ede2ba');
        } else if ((y < 8 && x === 0) || (y >= 8 && x === 8)) {
          px(ctx, x, y, '#c2ae7a');
        } else {
          px(ctx, x, y, pick(rng, warmSand));
        }
      }
    }
  });

  const quartz = createPixelTexture(10707, (ctx, rng) => {
    const whites = ['#edeae2', '#f1eee7', '#e7e2d8'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (x === 0 || y === 0) {
          px(ctx, x, y, '#f8f6f0');
        } else if (x === SIZE - 1 || y === SIZE - 1) {
          px(ctx, x, y, '#d5cec0');
        } else if (y === 8 && x > 1 && x < 14) {
          px(ctx, x, y, '#dfd9cc');
        } else {
          px(ctx, x, y, pick(rng, whites));
        }
      }
    }
  });

  const oakPlanks = createPixelTexture(10808, (ctx, rng) => {
    const wood = ['#b88f54', '#ac8349', '#c3995d', '#a0783f'] as const;
    for (let y = 0; y < SIZE; y++) {
      const rowInPlank = y % 4;
      const plankIdx = Math.floor(y / 4);
      const jointX = (plankIdx * 5 + 3) % SIZE;
      for (let x = 0; x < SIZE; x++) {
        if (rowInPlank === 3 || x === jointX) {
          px(ctx, x, y, '#73532b');
        } else if (rowInPlank === 0) {
          px(ctx, x, y, '#caa165');
        } else {
          px(ctx, x, y, pick(rng, wood));
        }
      }
    }
  });

  const darkOakPlanks = createPixelTexture(10909, (ctx, rng) => {
    const darkWood = ['#4b321c', '#432c17', '#553a22', '#3c2613'] as const;
    for (let y = 0; y < SIZE; y++) {
      const rowInPlank = y % 4;
      const plankIdx = Math.floor(y / 4);
      const jointX = (plankIdx * 6 + 2) % SIZE;
      for (let x = 0; x < SIZE; x++) {
        if (rowInPlank === 3 || x === jointX) {
          px(ctx, x, y, '#291a0d');
        } else if (rowInPlank === 0) {
          px(ctx, x, y, '#5e4126');
        } else {
          px(ctx, x, y, pick(rng, darkWood));
        }
      }
    }
  });

  const oakLog = createPixelTexture(11010, (ctx, rng) => {
    const barkCols = ['#6a4e2e', '#563e23', '#775835', '#46321b', '#624729'];
    for (let x = 0; x < SIZE; x++) {
      const colBase = barkCols[x % barkCols.length];
      for (let y = 0; y < SIZE; y++) {
        const r = rng();
        if (r < 0.2) {
          px(ctx, x, y, '#3f2c17');
        } else if (r > 0.85) {
          px(ctx, x, y, '#7e5f3a');
        } else {
          px(ctx, x, y, colBase);
        }
      }
    }
  });

  const oakLeaves = createPixelTexture(11111, (ctx, rng) => {
    const leafTones = ['#4b8f29', '#5ca636', '#3d7920', '#6bb742', '#2c5a16'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const cluster = ((x >> 1) + (y >> 1)) % 2 === 0;
        const r = rng();
        if (r < 0.16) {
          px(ctx, x, y, '#244b11');
        } else if (cluster && r > 0.55) {
          px(ctx, x, y, '#72c247');
        } else {
          px(ctx, x, y, pick(rng, leafTones));
        }
      }
    }
  });

  const cherryLeaves = createPixelTexture(11212, (ctx, rng) => {
    const petals = ['#f3b0cb', '#f7c7dc', '#e58eb3', '#d4719c', '#fde3ef'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const r = rng();
        if (r < 0.11) {
          px(ctx, x, y, '#9d4c71'); // deep blossom shadow
        } else if (r > 0.84) {
          px(ctx, x, y, '#fff0f7'); // crisp bright petal glint
        } else {
          px(ctx, x, y, pick(rng, petals));
        }
      }
    }
  });

  const goldBlock = createPixelTexture(11313, (ctx, rng) => {
    const golds = ['#ffd83d', '#f6c229', '#ffe566', '#ebb01e'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (x === 0 || y === 0) {
          px(ctx, x, y, '#fff58f');
        } else if (x === SIZE - 1 || y === SIZE - 1) {
          px(ctx, x, y, '#c98712');
        } else if (x === 1 || y === 1) {
          px(ctx, x, y, '#ffe970');
        } else if (x === SIZE - 2 || y === SIZE - 2) {
          px(ctx, x, y, '#e09d18');
        } else if ((x + y >= 11 && x + y <= 14) && x > 2 && x < 13) {
          px(ctx, x, y, '#fff6a8'); // diagonal metallic shimmer
        } else {
          px(ctx, x, y, pick(rng, golds));
        }
      }
    }
  });

  const ironBlock = createPixelTexture(11414, (ctx, rng) => {
    const irons = ['#d9d9d9', '#e3e3e3', '#cfcfcf'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (x === 0 || y === 0) {
          px(ctx, x, y, '#f4f4f4');
        } else if (x === SIZE - 1 || y === SIZE - 1) {
          px(ctx, x, y, '#a8a8a8');
        } else if (
          ((x === 2 || x === 13) && y >= 2 && y <= 13) ||
          ((y === 2 || y === 13) && x >= 2 && x <= 13)
        ) {
          px(ctx, x, y, '#c2c2c2'); // classic Minecraft iron inner panel seam
        } else {
          px(ctx, x, y, pick(rng, irons));
        }
      }
    }
  });

  const netherBrick = createPixelTexture(11515, (ctx, rng) => {
    const bricks = ['#471d23', '#52232a', '#3d181e', '#5c2830'] as const;
    for (let y = 0; y < SIZE; y++) {
      const row = y % 4;
      const offset = (Math.floor(y / 4) % 2) * 4;
      for (let x = 0; x < SIZE; x++) {
        if (row === 0 || (x + offset) % 8 === 0) {
          px(ctx, x, y, '#270f13');
        } else {
          px(ctx, x, y, pick(rng, bricks));
        }
      }
    }
  });

  const obsidian = createPixelTexture(11616, (ctx, rng) => {
    const darks = ['#140f1e', '#1c142b', '#0d0914', '#261a3b'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const r = rng();
        if (r > 0.88) {
          px(ctx, x, y, '#3f2963'); // purple crystalline fleck
        } else if (r < 0.14) {
          px(ctx, x, y, '#09060e');
        } else {
          px(ctx, x, y, pick(rng, darks));
        }
      }
    }
  });

  const glass = createPixelTexture(11717, (ctx) => {
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = 'rgba(154, 218, 246, 0.34)';
    ctx.fillRect(1, 1, SIZE - 2, SIZE - 2);
    // Crisp glass border frame
    for (let i = 0; i < SIZE; i++) {
      px(ctx, i, 0, '#c6ecfb');
      px(ctx, i, SIZE - 1, '#98d6f0');
      px(ctx, 0, i, '#c6ecfb');
      px(ctx, SIZE - 1, i, '#98d6f0');
    }
    // Classic diagonal white glints
    const glints: [number, number][] = [
      [3, 5], [4, 4], [5, 3],
      [4, 5], [5, 4],
      [10, 12], [11, 11], [12, 10],
    ];
    for (const [gx, gy] of glints) {
      px(ctx, gx, gy, '#ffffff');
    }
  });

  const glowstone = createPixelTexture(11818, (ctx, rng) => {
    const amber = ['#f7b83c', '#ffcf56', '#e08922', '#fff099', '#c26918'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (x === 0 || y === 0 || x === SIZE - 1 || y === SIZE - 1) {
          px(ctx, x, y, '#b55e14');
        } else if ((x % 5 === 0 || y % 5 === 0) && rng() > 0.35) {
          px(ctx, x, y, '#c96f1a');
        } else if (rng() > 0.72) {
          px(ctx, x, y, '#fff3ab');
        } else {
          px(ctx, x, y, pick(rng, amber));
        }
      }
    }
  });

  const water = createPixelTexture(
    11919,
    (ctx, rng) => {
      const blues = ['#2b6ee0', '#3379ec', '#2561ca', '#3d86f7'] as const;
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const ripple = (x + y * 2) % 8 === 0 && rng() > 0.35;
          px(ctx, x, y, ripple ? '#63abff' : pick(rng, blues));
        }
      }
    },
    true
  );

  return {
    grassTop,
    grassSide,
    dirt,
    stoneBrick,
    cobblestone,
    sandstone,
    quartz,
    oakPlanks,
    darkOakPlanks,
    oakLog,
    oakLeaves,
    cherryLeaves,
    goldBlock,
    ironBlock,
    netherBrick,
    obsidian,
    glass,
    glowstone,
    water,
  };
}
