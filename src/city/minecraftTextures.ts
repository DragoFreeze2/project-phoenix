import * as THREE from 'three';
import { getCustomMcTextureDataUrls, type McTextureKey } from '../services/mcResourcePack';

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

export type MinecraftTextureSet = MinecraftTextures;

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
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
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
  const dirtPalette = ['#866043', '#6f4e35', '#966d4d', '#7c583c'] as const;
  for (let y = startY; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const r = rng();
      if (r < 0.09) {
        px(ctx, x, y, '#543925'); // dark pebble
      } else if (r > 0.92) {
        px(ctx, x, y, '#a67d5a'); // warm highlight fleck
      } else {
        px(ctx, x, y, pick(rng, dirtPalette));
      }
    }
  }
}

export function createMinecraftTextures(): MinecraftTextures {
  const grassTop = createPixelTexture(10101, (ctx, rng) => {
    const greens = ['#5db836', '#6dc742', '#4ea32c', '#76cf4b'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const r = rng();
        if (r < 0.07) {
          px(ctx, x, y, '#459425');
        } else {
          px(ctx, x, y, pick(rng, greens));
        }
      }
    }
  });

  const dirt = createPixelTexture(10202, (ctx, rng) => {
    drawDirtPixels(ctx, rng, 0);
  });

  const grassSide = createPixelTexture(10303, (ctx, rng) => {
    drawDirtPixels(ctx, rng, 0);
    const grassColors = ['#5db836', '#6dc742', '#52ab2e'] as const;
    const overhangHeights = [3, 4, 5, 4, 3, 4, 5, 4, 3, 3, 4, 5, 4, 3, 4, 3];
    for (let x = 0; x < SIZE; x++) {
      const h = overhangHeights[x];
      for (let y = 0; y < h; y++) {
        if (y === h - 1) {
          px(ctx, x, y, '#4a9c28');
        } else if (y === 0) {
          px(ctx, x, y, rng() > 0.45 ? '#6dc742' : '#5db836');
        } else {
          px(ctx, x, y, pick(rng, grassColors));
        }
      }
    }
  });

  const stoneBrick = createPixelTexture(10404, (ctx, rng) => {
    const stoneTones = ['#8a8f96', '#737880', '#9fa4ab', '#80858c'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const isMortar =
          y === 0 ||
          y === 8 ||
          (y < 8 && x === 0) ||
          (y >= 8 && x === 8);
        if (isMortar) {
          px(ctx, x, y, '#52575e');
        } else if (
          y === 1 ||
          y === 9 ||
          (y < 8 && x === 1) ||
          (y >= 8 && x === 9)
        ) {
          px(ctx, x, y, '#aeb3ba'); // crisp top/left highlight
        } else {
          px(ctx, x, y, pick(rng, stoneTones));
        }
      }
    }
  });

  const cobblestone = createPixelTexture(10505, (ctx, rng) => {
    const tones = ['#8a8f96', '#737880', '#9fa4ab', '#7c8189'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        px(ctx, x, y, pick(rng, tones));
      }
    }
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
      px(ctx, mx, my, '#52575e');
      if (my + 1 < SIZE && rng() > 0.3) {
        px(ctx, mx, my + 1, '#aeb3ba');
      }
    }
  });

  const sandstone = createPixelTexture(10606, (ctx, rng) => {
    const warmSand = ['#e8daab', '#dfd09b', '#d4c28b', '#efe3b8'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (y === 0 || y === 4 || y === 15) {
          px(ctx, x, y, '#c4b078'); // horizontal carved top-band & base seam
        } else if (y === 1) {
          px(ctx, x, y, '#f4ebd0');
        } else if (y === 2 || y === 3) {
          // Carved horizontal frieze block motif
          if (x % 4 === 0) {
            px(ctx, x, y, '#c4b078');
          } else if (y === 2 && x % 4 === 1) {
            px(ctx, x, y, '#f4ebd0');
          } else {
            px(ctx, x, y, '#dfd09b');
          }
        } else if (y === 5) {
          px(ctx, x, y, '#f2e8c9');
        } else {
          px(ctx, x, y, pick(rng, warmSand));
        }
      }
    }
  });

  const quartz = createPixelTexture(10707, (ctx, rng) => {
    const whites = ['#f2efe8', '#e6e1d8', '#f6f3ed'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (x === 0 || y === 0) {
          px(ctx, x, y, '#fbf9f5');
        } else if (x === SIZE - 1 || y === SIZE - 1) {
          px(ctx, x, y, '#d4cdc0');
        } else if (y === 8 && x > 1 && x < 14) {
          px(ctx, x, y, '#dcd6ca');
        } else {
          px(ctx, x, y, pick(rng, whites));
        }
      }
    }
  });

  const oakPlanks = createPixelTexture(10808, (ctx, rng) => {
    const wood = ['#b88850', '#a57641', '#c6965c'] as const;
    for (let y = 0; y < SIZE; y++) {
      const rowInPlank = y % 4;
      const plankIdx = Math.floor(y / 4);
      const jointX = (plankIdx * 5 + 3) % SIZE;
      for (let x = 0; x < SIZE; x++) {
        if (rowInPlank === 3 || x === jointX) {
          px(ctx, x, y, '#734f27');
        } else if (rowInPlank === 0) {
          px(ctx, x, y, '#d4a66c');
        } else {
          px(ctx, x, y, pick(rng, wood));
        }
      }
    }
  });

  const darkOakPlanks = createPixelTexture(10909, (ctx, rng) => {
    const darkWood = ['#4b311b', '#3d2614', '#5a3c22'] as const;
    for (let y = 0; y < SIZE; y++) {
      const rowInPlank = y % 4;
      const plankIdx = Math.floor(y / 4);
      const jointX = (plankIdx * 6 + 2) % SIZE;
      for (let x = 0; x < SIZE; x++) {
        if (rowInPlank === 3 || x === jointX) {
          px(ctx, x, y, '#241509');
        } else if (rowInPlank === 0) {
          px(ctx, x, y, '#664528');
        } else {
          px(ctx, x, y, pick(rng, darkWood));
        }
      }
    }
  });

  const oakLog = createPixelTexture(11010, (ctx, rng) => {
    const barkCols = ['#6e4d29', '#593d1f', '#7c5933', '#493118', '#654625'];
    for (let x = 0; x < SIZE; x++) {
      const colBase = barkCols[x % barkCols.length];
      for (let y = 0; y < SIZE; y++) {
        const r = rng();
        if (r < 0.2) {
          px(ctx, x, y, '#3b2713');
        } else if (r > 0.85) {
          px(ctx, x, y, '#8a663d');
        } else {
          px(ctx, x, y, colBase);
        }
      }
    }
  });

  const oakLeaves = createPixelTexture(11111, (ctx, rng) => {
    const leafTones = ['#3f9428', '#2f7a1e', '#52ad36', '#469e2d'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const cluster = ((x >> 1) + (y >> 1)) % 2 === 0;
        const r = rng();
        if (r < 0.14) {
          px(ctx, x, y, '#225914');
        } else if (cluster && r > 0.56) {
          px(ctx, x, y, '#61bf42');
        } else {
          px(ctx, x, y, pick(rng, leafTones));
        }
      }
    }
  });

  const cherryLeaves = createPixelTexture(11212, (ctx, rng) => {
    const petals = ['#f7a8c8', '#f28ab5', '#ffc2db', '#e572a1'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const r = rng();
        if (r < 0.1) {
          px(ctx, x, y, '#c25282'); // blossom shadow
        } else if (r > 0.84) {
          px(ctx, x, y, '#ffdeec'); // crisp bright petal glint
        } else {
          px(ctx, x, y, pick(rng, petals));
        }
      }
    }
  });

  const goldBlock = createPixelTexture(11313, (ctx, rng) => {
    const golds = ['#ffd83d', '#f5bc1d', '#ffe55c'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (x === 0 || y === 0) {
          px(ctx, x, y, '#fff08a'); // top-left pixel shine
        } else if (x === SIZE - 1 || y === SIZE - 1) {
          px(ctx, x, y, '#d99612'); // bottom-right bevel
        } else if ((x === 1 && y < SIZE - 1) || (y === 1 && x < SIZE - 1)) {
          px(ctx, x, y, '#fff08a');
        } else if (x === SIZE - 2 || y === SIZE - 2) {
          px(ctx, x, y, '#e3a114');
        } else if (x + y >= 11 && x + y <= 14 && x > 2 && x < 13) {
          px(ctx, x, y, '#fff39e'); // diagonal metallic shine
        } else {
          px(ctx, x, y, pick(rng, golds));
        }
      }
    }
  });

  const ironBlock = createPixelTexture(11414, (ctx, rng) => {
    const irons = ['#dde1e6', '#e6eaee', '#d2d7dd'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (x === 0 || y === 0) {
          px(ctx, x, y, '#f8fafc');
        } else if (x === SIZE - 1 || y === SIZE - 1) {
          px(ctx, x, y, '#a5acb5');
        } else if (
          ((x === 2 || x === 13) && y >= 2 && y <= 13) ||
          ((y === 2 || y === 13) && x >= 2 && x <= 13)
        ) {
          px(ctx, x, y, '#c0c6cf'); // classic Minecraft iron inner panel seam
        } else {
          px(ctx, x, y, pick(rng, irons));
        }
      }
    }
  });

  const netherBrick = createPixelTexture(11515, (ctx, rng) => {
    const bricks = ['#6e1d23', '#571419', '#85262d', '#782027'] as const;
    for (let y = 0; y < SIZE; y++) {
      const row = y % 4;
      const offset = (Math.floor(y / 4) % 2) * 4;
      for (let x = 0; x < SIZE; x++) {
        if (row === 0 || (x + offset) % 8 === 0) {
          px(ctx, x, y, '#380b0f');
        } else if (row === 1) {
          px(ctx, x, y, '#8f2b33');
        } else {
          px(ctx, x, y, pick(rng, bricks));
        }
      }
    }
  });

  const obsidian = createPixelTexture(11616, (ctx, rng) => {
    const darks = ['#171124', '#211833', '#0f0a17', '#2b1e42'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const r = rng();
        if (r > 0.87) {
          px(ctx, x, y, '#4a3175'); // purple crystalline fleck
        } else if (r < 0.14) {
          px(ctx, x, y, '#0a0710');
        } else {
          px(ctx, x, y, pick(rng, darks));
        }
      }
    }
  });

  const glass = createPixelTexture(11717, (ctx) => {
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = 'rgba(182, 236, 255, 0.30)';
    ctx.fillRect(1, 1, SIZE - 2, SIZE - 2);
    // Crisp pale cyan glass border frame
    for (let i = 0; i < SIZE; i++) {
      px(ctx, i, 0, '#c9f0ff');
      px(ctx, i, SIZE - 1, '#a3dcf2');
      px(ctx, 0, i, '#c9f0ff');
      px(ctx, SIZE - 1, i, '#a3dcf2');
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
    const amber = ['#ffd559', '#ffae2b', '#fff2a6', '#f29b1d'] as const;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (x === 0 || y === 0 || x === SIZE - 1 || y === SIZE - 1) {
          px(ctx, x, y, '#cc7718');
        } else if ((x % 5 === 0 || y % 5 === 0) && rng() > 0.4) {
          px(ctx, x, y, '#e0891e');
        } else if (rng() > 0.68) {
          px(ctx, x, y, '#fff2a6');
        } else {
          px(ctx, x, y, pick(rng, amber));
        }
      }
    }
  });

  const water = createPixelTexture(
    11919,
    (ctx, rng) => {
      const blues = ['#2b74e4', '#3683f2', '#2465cc'] as const;
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          // Clean subtle horizontal wave highlights instead of noisy checkerboard
          const waveBand =
            (y === 3 && x >= 2 && x <= 5) ||
            (y === 8 && x >= 9 && x <= 13) ||
            (y === 13 && x >= 4 && x <= 7);
          px(ctx, x, y, waveBand ? '#5da3ff' : pick(rng, blues));
        }
      }
    },
    true
  );

  const result: MinecraftTextures = {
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

  const keys = Object.keys(result) as McTextureKey[];
  const disposedByKey: Record<McTextureKey, boolean> = {
    grassTop: false,
    grassSide: false,
    dirt: false,
    stoneBrick: false,
    cobblestone: false,
    sandstone: false,
    quartz: false,
    oakPlanks: false,
    darkOakPlanks: false,
    oakLog: false,
    oakLeaves: false,
    cherryLeaves: false,
    goldBlock: false,
    ironBlock: false,
    netherBrick: false,
    obsidian: false,
    glass: false,
    glowstone: false,
    water: false,
  };
  let internalRealloc = false;

  for (const key of keys) {
    result[key].addEventListener('dispose', () => {
      if (!internalRealloc) {
        disposedByKey[key] = true;
      }
    });
  }

  const applyTextureSettings = (tex: THREE.CanvasTexture, isWater: boolean) => {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = isWater ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = isWater ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  };

  const loadTextureImage = (key: McTextureKey, srcUrl: string, fallbackUrl?: string) => {
    if (disposedByKey[key]) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (disposedByKey[key]) return;
      const tex = result[key];
      const isWater = key === 'water';
      const w = img.naturalWidth || SIZE;
      const h = img.naturalHeight || SIZE;
      if (w !== SIZE || h !== SIZE) {
        // Higher-res packs (e.g. 32x32 / 64x64 Faithful) require reallocating WebGL2 texStorage2D
        const hiCanvas = document.createElement('canvas');
        hiCanvas.width = w;
        hiCanvas.height = h;
        const hiCtx = hiCanvas.getContext('2d');
        if (hiCtx) {
          hiCtx.imageSmoothingEnabled = false;
          hiCtx.drawImage(img, 0, 0);
        }
        internalRealloc = true;
        tex.dispose();
        internalRealloc = false;
        tex.source = new THREE.Source(hiCanvas);
      } else {
        (tex as unknown as THREE.Texture).image = img;
      }
      applyTextureSettings(tex, isWater);
      tex.needsUpdate = true;
    };
    img.onerror = () => {
      if (fallbackUrl && !disposedByKey[key]) {
        loadTextureImage(key, fallbackUrl);
      }
    };
    img.src = srcUrl;
  };

  const baseUrl = `${import.meta.env.BASE_URL}textures/mc/`;
  void getCustomMcTextureDataUrls()
    .catch(() => ({} as Record<string, string>))
    .then((customUrls) => {
      for (const key of keys) {
        if (disposedByKey[key]) continue;
        const builtInUrl = `${baseUrl}${key}.png`;
        const customUrl = customUrls[key];
        if (customUrl) {
          loadTextureImage(key, customUrl, builtInUrl);
        } else {
          loadTextureImage(key, builtInUrl);
        }
      }
    });

  return result;
}
