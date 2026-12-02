export interface McPackMeta {
  name: string;
  count: number;
}

export type McTextureKey =
  | 'grassTop'
  | 'grassSide'
  | 'dirt'
  | 'stoneBrick'
  | 'cobblestone'
  | 'sandstone'
  | 'quartz'
  | 'oakPlanks'
  | 'darkOakPlanks'
  | 'oakLog'
  | 'oakLeaves'
  | 'cherryLeaves'
  | 'goldBlock'
  | 'ironBlock'
  | 'netherBrick'
  | 'obsidian'
  | 'glass'
  | 'glowstone'
  | 'water';

const MC_PACK_DB_NAME = 'phoenix_mc_packs';
const MC_PACK_STORE_NAME = 'textures';
const MC_PACK_META_KEY = '__meta__';
const MC_PACK_DB_VERSION = 1;

interface ZipEntry {
  fileName: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

type RawMatchSlot =
  | McTextureKey
  | 'grassSideOverlay'
  | 'netherBrickFallback';

const FILENAME_TO_SLOT: Record<string, RawMatchSlot> = {
  // Official Java 1.13+ & Bedrock names
  'grass_block_top.png': 'grassTop',
  'grass_top.png': 'grassTop',
  'dirt.png': 'dirt',
  'grass_block_side.png': 'grassSide',
  'grass_side.png': 'grassSide',
  'grass_side_carried.png': 'grassSide',
  'grass_block_side_overlay.png': 'grassSideOverlay',
  'grass_side_overlay.png': 'grassSideOverlay',
  'stone_bricks.png': 'stoneBrick',
  'stonebrick.png': 'stoneBrick',
  'cobblestone.png': 'cobblestone',
  'sandstone.png': 'sandstone',
  'sandstone_normal.png': 'sandstone',
  'quartz_block_side.png': 'quartz',
  'oak_planks.png': 'oakPlanks',
  'planks_oak.png': 'oakPlanks',
  'dark_oak_planks.png': 'darkOakPlanks',
  'planks_big_oak.png': 'darkOakPlanks',
  'oak_log.png': 'oakLog',
  'log_oak.png': 'oakLog',
  'oak_leaves.png': 'oakLeaves',
  'leaves_oak.png': 'oakLeaves',
  'leaves_oak_opaque.png': 'oakLeaves',
  'cherry_leaves.png': 'cherryLeaves',
  'cherry_leaves_opaque.png': 'cherryLeaves',
  'gold_block.png': 'goldBlock',
  'iron_block.png': 'ironBlock',
  'red_nether_bricks.png': 'netherBrick',
  'red_nether_brick.png': 'netherBrick',
  'nether_bricks.png': 'netherBrickFallback',
  'nether_brick.png': 'netherBrickFallback',
  'obsidian.png': 'obsidian',
  'glass.png': 'glass',
  'glowstone.png': 'glowstone',
  'water_still.png': 'water',
  'water_still_grey.png': 'water',
};

function openPackDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(MC_PACK_DB_NAME, MC_PACK_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(MC_PACK_STORE_NAME)) {
          db.createObjectStore(MC_PACK_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCustomMcPackMeta(): Promise<McPackMeta | null> {
  const db = await openPackDb();
  if (!db) return null;
  try {
    return await new Promise<McPackMeta | null>((resolve) => {
      const tx = db.transaction(MC_PACK_STORE_NAME, 'readonly');
      const store = tx.objectStore(MC_PACK_STORE_NAME);
      const req = store.get(MC_PACK_META_KEY);
      req.onsuccess = () => {
        const val = req.result as Partial<McPackMeta> | undefined;
        if (val && typeof val.name === 'string' && typeof val.count === 'number') {
          resolve({ name: val.name, count: val.count });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } finally {
    db.close();
  }
}

export async function getCustomMcTextureDataUrls(): Promise<Record<string, string>> {
  const db = await openPackDb();
  if (!db) return {};
  try {
    return await new Promise<Record<string, string>>((resolve) => {
      const result: Record<string, string> = {};
      const tx = db.transaction(MC_PACK_STORE_NAME, 'readonly');
      const store = tx.objectStore(MC_PACK_STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve(result);
          return;
        }
        const key = String(cursor.key);
        if (key !== MC_PACK_META_KEY && typeof cursor.value === 'string') {
          result[key] = cursor.value;
        }
        cursor.continue();
      };
      req.onerror = () => resolve({});
    });
  } finally {
    db.close();
  }
}

export async function clearCustomMcPack(): Promise<void> {
  const db = await openPackDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MC_PACK_STORE_NAME, 'readwrite');
      tx.objectStore(MC_PACK_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear custom pack'));
    });
  } finally {
    db.close();
  }
}

async function saveCustomMcPack(meta: McPackMeta, textures: Record<string, string>): Promise<void> {
  const db = await openPackDb();
  if (!db) {
    throw new Error('IndexedDB is unavailable in this browser context.');
  }
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MC_PACK_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MC_PACK_STORE_NAME);
      store.clear();
      store.put(meta, MC_PACK_META_KEY);
      for (const [key, dataUrl] of Object.entries(textures)) {
        store.put(dataUrl, key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store resource pack'));
    });
  } finally {
    db.close();
  }
}

function parseZipDirectory(bytes: Uint8Array, view: DataView): ZipEntry[] {
  const decoder = new TextDecoder('utf-8');
  const entries: ZipEntry[] = [];

  // Search backwards for End of Central Directory record (0x06054b50)
  const minPos = Math.max(0, bytes.length - 65557);
  let eocdPos = -1;
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const commentLen = view.getUint16(i + 20, true);
      if (i + 22 + commentLen <= bytes.length) {
        eocdPos = i;
        break;
      }
    }
  }

  if (eocdPos !== -1) {
    const cdSize = view.getUint32(eocdPos + 12, true);
    const cdOffset = view.getUint32(eocdPos + 16, true);
    const cdEnd = Math.min(bytes.length, cdOffset + cdSize);
    let offset = cdOffset;

    while (offset + 46 <= cdEnd && view.getUint32(offset, true) === 0x02014b50) {
      const compressionMethod = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const uncompressedSize = view.getUint32(offset + 24, true);
      const fileNameLen = view.getUint16(offset + 28, true);
      const extraLen = view.getUint16(offset + 30, true);
      const commentLen = view.getUint16(offset + 32, true);
      const localHeaderOffset = view.getUint32(offset + 42, true);

      const nameStart = offset + 46;
      const nameEnd = nameStart + fileNameLen;
      if (nameEnd > cdEnd) break;

      const fileName = decoder.decode(bytes.subarray(nameStart, nameEnd));
      entries.push({
        fileName,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      });

      offset = nameEnd + extraLen + commentLen;
    }

    if (entries.length > 0) {
      return entries;
    }
  }

  // Fallback linear scan of Local File Headers (0x04034b50) if EOCD is missing
  let pos = 0;
  while (pos + 30 <= bytes.length && view.getUint32(pos, true) === 0x04034b50) {
    const flags = view.getUint16(pos + 6, true);
    const compressionMethod = view.getUint16(pos + 8, true);
    const compressedSize = view.getUint32(pos + 18, true);
    const uncompressedSize = view.getUint32(pos + 22, true);
    const fileNameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);

    const nameStart = pos + 30;
    const dataStart = nameStart + fileNameLen + extraLen;
    if (dataStart > bytes.length) break;

    const fileName = decoder.decode(bytes.subarray(nameStart, nameStart + fileNameLen));
    if ((flags & 0x08) === 0 || compressedSize > 0) {
      entries.push({
        fileName,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset: pos,
      });
    }
    pos = dataStart + compressedSize;
  }

  return entries;
}

async function extractZipEntryBytes(
  bytes: Uint8Array,
  view: DataView,
  entry: ZipEntry
): Promise<Uint8Array> {
  const lh = entry.localHeaderOffset;
  if (lh + 30 > bytes.length || view.getUint32(lh, true) !== 0x04034b50) {
    throw new Error(`Invalid ZIP local header for ${entry.fileName}`);
  }

  const lfNameLen = view.getUint16(lh + 26, true);
  const lfExtraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + lfNameLen + lfExtraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) {
    throw new Error(`Truncated ZIP entry data for ${entry.fileName}`);
  }

  const slice = bytes.slice(dataStart, dataEnd);
  if (entry.compressionMethod === 0) {
    return slice;
  }

  if (entry.compressionMethod === 8) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Browser does not support DecompressionStream deflate-raw.');
    }
    const stream = new Blob([slice]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const decompressedBuf = await new Response(stream).arrayBuffer();
    return new Uint8Array(decompressedBuf);
  }

  throw new Error(`Unsupported ZIP compression method ${entry.compressionMethod} for ${entry.fileName}`);
}

function classifyZipTexturePath(rawPath: string): { slot: RawMatchSlot; priority: number } | null {
  const normalized = rawPath.replace(/\\/g, '/').toLowerCase();
  if (!normalized || normalized.endsWith('/')) return null;
  if (normalized.startsWith('__macosx/') || normalized.includes('/__macosx/')) return null;

  const baseName = normalized.slice(normalized.lastIndexOf('/') + 1);
  if (!baseName || baseName.startsWith('._')) return null;

  const slot = FILENAME_TO_SLOT[baseName];
  if (!slot) return null;

  // Prefer Java 1.13+ block/ > Java legacy blocks/ > Bedrock textures/blocks/
  if (normalized.includes('assets/minecraft/textures/block/')) {
    return { slot, priority: 3 };
  }
  if (normalized.includes('assets/minecraft/textures/blocks/')) {
    return { slot, priority: 2 };
  }
  if (normalized.includes('textures/blocks/') || normalized.includes('textures/block/')) {
    return { slot, priority: 1 };
  }
  return null;
}

function uint8ToPngDataUrl(pngBytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x2000;
  for (let i = 0; i < pngBytes.length; i += chunkSize) {
    const chunk = pngBytes.subarray(i, Math.min(i + chunkSize, pngBytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

function readPngDimensions(png: Uint8Array): { width: number; height: number } | null {
  if (
    png.length < 24 ||
    png[0] !== 0x89 ||
    png[1] !== 0x50 ||
    png[2] !== 0x4e ||
    png[3] !== 0x47
  ) {
    return null;
  }
  const width = ((png[16] << 24) | (png[17] << 16) | (png[18] << 8) | png[19]) >>> 0;
  const height = ((png[20] << 24) | (png[21] << 16) | (png[22] << 8) | png[23]) >>> 0;
  if (width === 0 || height === 0) return null;
  return { width, height };
}

function loadImageFromPngBytes(pngBytes: Uint8Array): Promise<HTMLImageElement> {
  const copy = new Uint8Array(pngBytes);
  const blob = new Blob([copy], { type: 'image/png' });
  const objectUrl = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode PNG image'));
    };
    img.src = objectUrl;
  });
}

function createCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function isMostlyGrayscale(pixels: Uint8ClampedArray): boolean {
  let chromaSum = 0;
  let sampleCount = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3];
    if (a <= 16) continue;
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    chromaSum += Math.abs(r - g) + Math.abs(g - b) + Math.abs(r - b);
    sampleCount++;
  }
  if (sampleCount === 0) return false;
  return chromaSum / sampleCount < 22;
}

function multiplyTintImageData(imgData: ImageData, rgb: readonly [number, number, number]): void {
  const d = imgData.data;
  const tr = rgb[0] / 255;
  const tg = rgb[1] / 255;
  const tb = rgb[2] / 255;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = Math.round(d[i] * tr);
    d[i + 1] = Math.round(d[i + 1] * tg);
    d[i + 2] = Math.round(d[i + 2] * tb);
  }
}

async function processSquareTintedTexture(
  pngBytes: Uint8Array,
  tintRgb: readonly [number, number, number],
  backingColor?: string
): Promise<string> {
  const img = await loadImageFromPngBytes(pngBytes);
  const w = Math.max(1, img.naturalWidth || 16);
  const h = Math.max(1, img.naturalHeight || 16);
  const size = h > w ? w : Math.max(w, h);

  const scratch = createCanvas(size, size);
  scratch.ctx.drawImage(img, 0, 0, w, Math.min(h, size), 0, 0, size, size);
  const imgData = scratch.ctx.getImageData(0, 0, size, size);
  if (isMostlyGrayscale(imgData.data)) {
    multiplyTintImageData(imgData, tintRgb);
    scratch.ctx.putImageData(imgData, 0, 0);
  }

  if (!backingColor) {
    return scratch.canvas.toDataURL('image/png');
  }

  const out = createCanvas(size, size);
  out.ctx.fillStyle = backingColor;
  out.ctx.fillRect(0, 0, size, size);
  out.ctx.drawImage(scratch.canvas, 0, 0);
  return out.canvas.toDataURL('image/png');
}

async function processGrassSide(
  sideBytes: Uint8Array,
  overlayBytes?: Uint8Array
): Promise<string> {
  if (!overlayBytes) {
    const dims = readPngDimensions(sideBytes);
    if (dims && dims.height <= dims.width) {
      return uint8ToPngDataUrl(sideBytes);
    }
  }

  const sideImg = await loadImageFromPngBytes(sideBytes);
  const w = Math.max(1, sideImg.naturalWidth || 16);
  const h = Math.max(1, sideImg.naturalHeight || 16);
  const size = h > w ? w : Math.max(w, h);

  const out = createCanvas(size, size);
  out.ctx.drawImage(sideImg, 0, 0, w, Math.min(h, size), 0, 0, size, size);

  if (overlayBytes) {
    const overlayImg = await loadImageFromPngBytes(overlayBytes);
    const ow = Math.max(1, overlayImg.naturalWidth || size);
    const oh = Math.max(1, overlayImg.naturalHeight || size);
    const overlayCanvas = createCanvas(size, size);
    overlayCanvas.ctx.drawImage(overlayImg, 0, 0, ow, Math.min(oh, ow), 0, 0, size, size);
    const overlayData = overlayCanvas.ctx.getImageData(0, 0, size, size);
    if (isMostlyGrayscale(overlayData.data)) {
      multiplyTintImageData(overlayData, [121, 192, 90]);
      overlayCanvas.ctx.putImageData(overlayData, 0, 0);
    }
    out.ctx.drawImage(overlayCanvas.canvas, 0, 0);
  }

  return out.canvas.toDataURL('image/png');
}

async function processPlainTexture(pngBytes: Uint8Array): Promise<string> {
  const dims = readPngDimensions(pngBytes);
  if (dims && dims.height <= dims.width) {
    return uint8ToPngDataUrl(pngBytes);
  }

  const img = await loadImageFromPngBytes(pngBytes);
  const w = Math.max(1, img.naturalWidth || 16);
  const h = Math.max(1, img.naturalHeight || 16);
  const size = h > w ? w : Math.max(w, h);
  const out = createCanvas(size, size);
  out.ctx.drawImage(img, 0, 0, w, Math.min(h, size), 0, 0, size, size);
  return out.canvas.toDataURL('image/png');
}

export async function importMinecraftResourcePackZip(
  file: File
): Promise<{ name: string; matchedCount: number }> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  const entries = parseZipDirectory(bytes, view);

  const bestEntries = new Map<RawMatchSlot, { entry: ZipEntry; priority: number }>();
  for (const entry of entries) {
    const match = classifyZipTexturePath(entry.fileName);
    if (!match) continue;
    const prev = bestEntries.get(match.slot);
    if (!prev || match.priority > prev.priority) {
      bestEntries.set(match.slot, { entry, priority: match.priority });
    }
  }

  // Promote nether_bricks fallback only when red_nether_bricks wasn't found
  if (!bestEntries.has('netherBrick') && bestEntries.has('netherBrickFallback')) {
    bestEntries.set('netherBrick', bestEntries.get('netherBrickFallback')!);
  }
  bestEntries.delete('netherBrickFallback');

  const rawBySlot = new Map<RawMatchSlot, Uint8Array>();
  for (const [slot, { entry }] of bestEntries.entries()) {
    try {
      const data = await extractZipEntryBytes(bytes, view, entry);
      if (data.length > 0) {
        rawBySlot.set(slot, data);
      }
    } catch {
      // Skip malformed entry gracefully
    }
  }

  const processed: Record<string, string> = {};

  const grassTopRaw = rawBySlot.get('grassTop');
  if (grassTopRaw) {
    processed.grassTop = await processSquareTintedTexture(grassTopRaw, [121, 192, 90]);
  }

  const grassSideRaw = rawBySlot.get('grassSide');
  if (grassSideRaw) {
    processed.grassSide = await processGrassSide(grassSideRaw, rawBySlot.get('grassSideOverlay'));
  }

  const oakLeavesRaw = rawBySlot.get('oakLeaves');
  if (oakLeavesRaw) {
    processed.oakLeaves = await processSquareTintedTexture(
      oakLeavesRaw,
      [110, 195, 65],
      '#224c16'
    );
  }

  const waterRaw = rawBySlot.get('water');
  if (waterRaw) {
    processed.water = await processSquareTintedTexture(
      waterRaw,
      [63, 118, 228],
      '#2459b8'
    );
  }

  const plainKeys: McTextureKey[] = [
    'dirt',
    'stoneBrick',
    'cobblestone',
    'sandstone',
    'quartz',
    'oakPlanks',
    'darkOakPlanks',
    'oakLog',
    'cherryLeaves',
    'goldBlock',
    'ironBlock',
    'netherBrick',
    'obsidian',
    'glass',
    'glowstone',
  ];

  for (const key of plainKeys) {
    const raw = rawBySlot.get(key);
    if (raw) {
      processed[key] = await processPlainTexture(raw);
    }
  }

  const matchedCount = Object.keys(processed).length;
  if (matchedCount > 0) {
    await saveCustomMcPack({ name: file.name, count: matchedCount }, processed);
  }

  return { name: file.name, matchedCount };
}
