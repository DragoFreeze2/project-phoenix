import type { ScannedPrayerClock } from './prayerClockScanner';
import {
  ROW_STRIP_H,
  ROW_STRIP_W,
  detectClockPose,
  predictTimeRowOnnx,
  warpClockPerspective,
} from './clockPoseModel';

export interface DetectedClockBox {
  /** Normalized 0..1 coordinates in the sampled image */
  x: number;
  y: number;
  w: number;
  h: number;
  confidence: number;
  rowsFound: number;
}

interface Band {
  start: number;
  end: number;
  minX: number;
  maxX: number;
  pixels: number;
}

function isGlowingLed(r: number, g: number, b: number): boolean {
  const maxGB = g > b ? g : b;
  const minGB = g < b ? g : b;
  // Standard red/amber LEDs in normal lighting
  if (r >= 120 && r - maxGB >= 36 && r >= maxGB * 1.22) return true;
  // Bright red/pink LEDs in dim masjids where camera sensors saturate R~255 and bleed into G/B
  if (r >= 205 && r - g >= 24 && r >= b + 8 && r - minGB >= 30) return true;

  // Standard bright green LEDs (thresholds high enough to ignore dark green carpets/walls)
  const maxRB = r > b ? r : b;
  const minRB = r < b ? r : b;
  if (g >= 135 && g - maxRB >= 38 && g >= maxRB * 1.25) return true;
  // Blown-out bright green/mint LEDs in dim masjids
  if (g >= 210 && g - r >= 26 && g >= b + 8 && g - minRB >= 32) return true;

  return false;
}

function findHorizontalRedBands(
  data: Uint8ClampedArray,
  width: number,
  height: number
): Band[] {
  const rowCounts = new Int32Array(height);
  const rowMinX = new Int32Array(height).fill(width);
  const rowMaxX = new Int32Array(height).fill(-1);

  for (let y = 0; y < height; y += 1) {
    let count = 0;
    let mn = width;
    let mx = -1;
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const i = rowOff + x * 4;
      if (isGlowingLed(data[i], data[i + 1], data[i + 2])) {
        count += 1;
        if (x < mn) mn = x;
        if (x > mx) mx = x;
      }
    }
    rowCounts[y] = count;
    rowMinX[y] = mn;
    rowMaxX[y] = mx;
  }

  const minPixelsPerRow = Math.max(2, Math.floor(width * 0.015));
  const rawBands: Band[] = [];
  let inBand = false;
  let start = 0;
  let mnX = width;
  let mxX = -1;
  let total = 0;

  for (let y = 0; y < height; y += 1) {
    if (rowCounts[y] >= minPixelsPerRow) {
      if (!inBand) {
        inBand = true;
        start = y;
        mnX = rowMinX[y];
        mxX = rowMaxX[y];
        total = rowCounts[y];
      } else {
        if (rowMinX[y] < mnX) mnX = rowMinX[y];
        if (rowMaxX[y] > mxX) mxX = rowMaxX[y];
        total += rowCounts[y];
      }
    } else if (inBand) {
      rawBands.push({ start, end: y - 1, minX: mnX, maxX: mxX, pixels: total });
      inBand = false;
    }
  }
  if (inBand) {
    rawBands.push({ start, end: height - 1, minX: mnX, maxX: mxX, pixels: total });
  }

  // Merge tiny vertical gaps inside the same 7-segment row (<= 1.2% of height)
  const maxGap = Math.max(1, Math.round(height * 0.012));
  const merged: Band[] = [];
  for (const b of rawBands) {
    const prev = merged[merged.length - 1];
    if (prev && b.start - prev.end <= maxGap) {
      prev.end = b.end;
      if (b.minX < prev.minX) prev.minX = b.minX;
      if (b.maxX > prev.maxX) prev.maxX = b.maxX;
      prev.pixels += b.pixels;
    } else {
      merged.push({ ...b });
    }
  }

  const minBandH = Math.max(3, Math.floor(height * 0.018));
  return merged.filter((b) => b.end - b.start + 1 >= minBandH && b.maxX - b.minX >= width * 0.08);
}

/**
 * Fast offline detector for a vertical LED masjid prayer clock in a downscaled camera frame.
 * Returns normalized 0..1 bounding box or null if no clock-like cluster is visible.
 */
export function detectLedClockBox(imageData: ImageData): DetectedClockBox | null {
  const { data, width, height } = imageData;
  const bands = findHorizontalRedBands(data, width, height);
  if (bands.length < 3) return null;

  // Prefer bands that look like horizontally aligned prayer-time rows (similar width/x-range)
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  // Pick the densest contiguous vertical run of 3..8 rows
  const slice = bands.length > 8 ? bands.slice(0, 8) : bands;
  for (const b of slice) {
    if (b.minX < minX) minX = b.minX;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.start < minY) minY = b.start;
    if (b.end > maxY) maxY = b.end;
  }

  const ledW = maxX - minX;
  const ledH = maxY - minY;
  if (ledW < width * 0.06 || ledH < height * 0.1) return null;

  // Expand slightly around the red digits to include the Arabic labels on the right & frame borders
  const padLeft = ledW * 0.22;
  const padRight = ledW * 0.72;
  const padTop = ledH * 0.18;
  const padBottom = ledH * 0.14;

  const bx = Math.max(0.03, (minX - padLeft) / width);
  const by = Math.max(0.04, (minY - padTop) / height);
  const bx2 = Math.min(0.97, (maxX + padRight) / width);
  const by2 = Math.min(0.96, (maxY + padBottom) / height);
  const bw = bx2 - bx;
  const bh = by2 - by;

  if (bw < 0.12 || bh < 0.15) return null;

  const confidence = Math.min(1, 0.35 + Math.min(bands.length, 7) * 0.09);
  return {
    x: bx,
    y: by,
    w: bw,
    h: bh,
    confidence,
    rowsFound: bands.length,
  };
}

// 7-segment bit order: [a=top, b=topRight, c=botRight, d=bottom, e=botLeft, f=topLeft, g=middle]
const DIGIT_MASKS: Array<[number, number]> = [
  [0, 0b1111110],
  [1, 0b0110000],
  [2, 0b1101101],
  [3, 0b1111001],
  [4, 0b0110011],
  [5, 0b1011011],
  [6, 0b1011111],
  [7, 0b1110000],
  [8, 0b1111111],
  [9, 0b1111011],
];

function popcount(n: number): number {
  let c = 0;
  let v = n;
  while (v) {
    v &= v - 1;
    c += 1;
  }
  return c;
}

function decodeSevenSegmentDigit(
  data: Uint8ClampedArray,
  imgW: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): number | null {
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  if (h < 10 || w < 3) return null;

  // Narrow tall vertical bar is almost certainly "1"
  if (w / h < 0.32) return 1;

  const sampleRatio = (rx0: number, ry0: number, rx1: number, ry1: number): number => {
    const sx0 = Math.max(x0, Math.floor(x0 + w * rx0));
    const sx1 = Math.min(x1, Math.ceil(x0 + w * rx1));
    const sy0 = Math.max(y0, Math.floor(y0 + h * ry0));
    const sy1 = Math.min(y1, Math.ceil(y0 + h * ry1));
    let lit = 0;
    let total = 0;
    for (let y = sy0; y <= sy1; y += 1) {
      const off = y * imgW * 4;
      for (let x = sx0; x <= sx1; x += 1) {
        total += 1;
        const i = off + x * 4;
        if (isGlowingLed(data[i], data[i + 1], data[i + 2])) lit += 1;
      }
    }
    return total > 0 ? lit / total : 0;
  };

  // Slight slant compensation (+0.04 at top, -0.04 at bottom) for italicized 7-segment LEDs
  const segs = [
    sampleRatio(0.28, 0.0, 0.8, 0.16), // a: top
    sampleRatio(0.7, 0.12, 1.0, 0.48), // b: top-right
    sampleRatio(0.62, 0.52, 0.96, 0.88), // c: bottom-right
    sampleRatio(0.18, 0.84, 0.72, 1.0), // d: bottom
    sampleRatio(0.0, 0.52, 0.36, 0.88), // e: bottom-left
    sampleRatio(0.06, 0.12, 0.42, 0.48), // f: top-left
    sampleRatio(0.22, 0.42, 0.78, 0.58), // g: middle
  ];

  const threshold = 0.24;
  let mask = 0;
  for (let i = 0; i < 7; i += 1) {
    if (segs[i] >= threshold) {
      mask |= 1 << (6 - i);
    }
  }

  let bestDigit: number | null = null;
  let bestDist = 99;
  for (const [digit, target] of DIGIT_MASKS) {
    const dist = popcount(mask ^ target);
    if (dist < bestDist) {
      bestDist = dist;
      bestDigit = digit;
    }
  }
  return bestDist <= 1 ? bestDigit : null;
}

function decodeRowTimeFallback(
  data: Uint8ClampedArray,
  imgW: number,
  band: Band
): { h: number; m: number } | null {
  const rowH = band.end - band.start + 1;
  const colCounts = new Int32Array(band.maxX - band.minX + 1);
  for (let x = band.minX; x <= band.maxX; x += 1) {
    let c = 0;
    for (let y = band.start; y <= band.end; y += 1) {
      const i = (y * imgW + x) * 4;
      if (isGlowingLed(data[i], data[i + 1], data[i + 2])) c += 1;
    }
    colCounts[x - band.minX] = c;
  }

  // Extract contiguous vertical blobs
  const blobs: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  const minColPx = Math.max(1, Math.floor(rowH * 0.08));
  let active = false;
  let bx0 = 0;
  for (let i = 0; i < colCounts.length; i += 1) {
    if (colCounts[i] >= minColPx) {
      if (!active) {
        active = true;
        bx0 = band.minX + i;
      }
    } else if (active) {
      const bx1 = band.minX + i - 1;
      blobs.push({ x0: bx0, x1: bx1, y0: band.start, y1: band.end });
      active = false;
    }
  }
  if (active) {
    blobs.push({ x0: bx0, x1: band.maxX, y0: band.start, y1: band.end });
  }

  // Filter out tiny colon dots (very narrow & short vertical span)
  const digitBlobs = blobs.filter((bl) => {
    const bw = bl.x1 - bl.x0 + 1;
    let firstY = band.end;
    let lastY = band.start;
    for (let y = band.start; y <= band.end; y += 1) {
      for (let x = bl.x0; x <= bl.x1; x += 1) {
        const i = (y * imgW + x) * 4;
        if (isGlowingLed(data[i], data[i + 1], data[i + 2])) {
          if (y < firstY) firstY = y;
          if (y > lastY) lastY = y;
        }
      }
    }
    bl.y0 = firstY;
    bl.y1 = lastY;
    const bh = lastY - firstY + 1;
    return bh >= rowH * 0.52 && bw >= rowH * 0.1;
  });

  if (digitBlobs.length < 3 || digitBlobs.length > 4) return null;

  const digits = digitBlobs.map((bl) =>
    decodeSevenSegmentDigit(data, imgW, bl.x0, bl.y0, bl.x1, bl.y1)
  );
  if (digits.some((d) => d === null)) return null;

  const vals = digits as number[];
  const h = vals.length === 4 ? vals[0] * 10 + vals[1] : vals[0];
  const m = vals.length === 4 ? vals[2] * 10 + vals[3] : vals[1] * 10 + vals[2];
  if (h < 1 || h > 23 || m < 0 || m > 59) return null;
  return { h, m };
}

function to24h(h: number, m: number, kind: 'am' | 'dhuhr' | 'pm'): string {
  let hh = h;
  if (kind === 'am') {
    if (hh === 12) hh = 0;
  } else if (kind === 'dhuhr') {
    if (hh >= 1 && hh <= 4) hh += 12;
  } else if (kind === 'pm') {
    if (hh >= 1 && hh <= 11) hh += 12;
  }
  return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

const BLANK_SLOT = 10;

const PRAYER_SPECS: ReadonlyArray<{ kind: 'am' | 'dhuhr' | 'pm'; loMin: number; hiMin: number }> = [
  { kind: 'am', loMin: 180, hiMin: 420 }, // Fajr 03:00–07:00
  { kind: 'am', loMin: 270, hiMin: 510 }, // Sunrise 04:30–08:30
  { kind: 'dhuhr', loMin: 660, hiMin: 840 }, // Dhuhr 11:00–14:00
  { kind: 'pm', loMin: 810, hiMin: 1080 }, // Asr 13:30–18:00
  { kind: 'pm', loMin: 990, hiMin: 1230 }, // Maghrib 16:30–20:30
  { kind: 'pm', loMin: 1080, hiMin: 1380 }, // Isha 18:00–23:00
];

function computePercentile(arr: Float32Array, p: number): number {
  const n = arr.length;
  if (n === 0) return 0;
  // Fast sampled sort (<= 4096 samples) keeps percentile calculation <1ms on mobile
  const step = Math.max(1, Math.floor(n / 4096));
  const sample: number[] = [];
  for (let i = 0; i < n; i += step) sample.push(arr[i]);
  sample.sort((a, b) => a - b);
  const idx = Math.min(sample.length - 1, Math.max(0, Math.floor((p / 100) * sample.length)));
  return sample[idx];
}

/**
 * High-pass LED chroma energy using an O(1)-per-pixel integral image box blur (radius ~22px).
 * Illuminates glowing red/pink/green LEDs while erasing brown/pink wood frames and broad window glare.
 */
function computeLedHighPass(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  const n = w * h;
  const raw = new Float32Array(n);
  const luma = new Uint8Array(n);

  for (let i = 0; i < n; i += 1) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    luma[i] = r > g ? r : g;

    const b85 = b * 0.85;
    const redE = Math.max(0, r - (g > b85 ? g : b85));
    const grnE = Math.max(0, g - (r > b85 ? r : b85));
    const pinkBoost = r > 200 && r > g + 18 ? (r - g) * 0.9 : 0;
    const mintBoost = g > 200 && g > r + 18 ? (g - r) * 0.9 : 0;
    let e = redE > grnE ? redE : grnE;
    if (pinkBoost > e) e = pinkBoost;
    if (mintBoost > e) e = mintBoost;
    raw[i] = e;
  }

  // 2D prefix-sum integral image for fast 45x45 local background subtraction
  const stride = w + 1;
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let rowSum = 0;
    const srcOff = y * w;
    const prevOff = y * stride;
    const curOff = (y + 1) * stride;
    for (let x = 0; x < w; x += 1) {
      rowSum += raw[srcOff + x];
      sat[curOff + x + 1] = sat[prevOff + x + 1] + rowSum;
    }
  }

  const radius = Math.max(10, Math.round(Math.min(w, h) * 0.04));
  const hp = new Float32Array(n);
  for (let y = 0; y < h; y += 1) {
    const y0 = y - radius < 0 ? 0 : y - radius;
    const y1 = y + radius >= h ? h - 1 : y + radius;
    const off0 = y0 * stride;
    const off1 = (y1 + 1) * stride;
    const rowOff = y * w;
    for (let x = 0; x < w; x += 1) {
      const idx = rowOff + x;
      if (luma[idx] < 90) continue;
      const x0 = x - radius < 0 ? 0 : x - radius;
      const x1 = x + radius >= w ? w - 1 : x + radius;
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum = sat[off1 + x1 + 1] - sat[off0 + x1 + 1] - sat[off1 + x0] + sat[off0 + x0];
      const v = raw[idx] - (sum / area) * 0.95;
      if (v > 0) hp[idx] = v;
    }
  }
  return hp;
}

function rotateHighPass(hp: Float32Array, w: number, h: number, deg: number): Float32Array {
  const rad = (-deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = w / 2;
  const cy = h / 2;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const dy = y - cy;
    const rowOff = y * w;
    for (let x = 0; x < w; x += 1) {
      const dx = x - cx;
      const sx = dx * cos - dy * sin + cx;
      const sy = dx * sin + dy * cos + cy;
      if (sx >= 0 && sx < w - 1 && sy >= 0 && sy < h - 1) {
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const fx = sx - x0;
        const fy = sy - y0;
        const i00 = y0 * w + x0;
        out[rowOff + x] =
          hp[i00] * (1 - fx) * (1 - fy) +
          hp[i00 + 1] * fx * (1 - fy) +
          hp[i00 + w] * (1 - fx) * fy +
          hp[i00 + w + 1] * fx * fy;
      }
    }
  }
  return out;
}

function deskewHighPass(hp: Float32Array, w: number, h: number): Float32Array {
  const yStart = Math.floor(h * 0.25);
  const yEnd = Math.floor(h * 0.88);
  const xStart = Math.floor(w * 0.08);
  const xEnd = Math.floor(w * 0.72);
  const sw = Math.max(16, Math.floor((xEnd - xStart) / 3));
  const sh = Math.max(24, Math.floor((yEnd - yStart) / 3));
  const small = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y += 1) {
    const sy = yStart + y * 3;
    for (let x = 0; x < sw; x += 1) {
      small[y * sw + x] = hp[sy * w + xStart + x * 3];
    }
  }

  let bestDeg = 0;
  let bestVar = -1;
  const proj = new Float32Array(sh);
  const scx = sw / 2;
  const scy = sh / 2;

  for (let deg = -16; deg <= 16; deg += 2) {
    const rad = (-deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    let mean = 0;
    for (let y = 0; y < sh; y += 1) {
      let s = 0;
      const dy = y - scy;
      for (let x = 0; x < sw; x += 1) {
        const dx = x - scx;
        const rx = Math.round(dx * cos - dy * sin + scx);
        const ry = Math.round(dx * sin + dy * cos + scy);
        if (rx >= 0 && rx < sw && ry >= 0 && ry < sh) {
          s += small[ry * sw + rx];
        }
      }
      const avg = s / sw;
      proj[y] = avg;
      mean += avg;
    }
    mean /= sh;
    let variance = 0;
    for (let y = 0; y < sh; y += 1) {
      const d = proj[y] - mean;
      variance += d * d;
    }
    if (variance > bestVar) {
      bestVar = variance;
      bestDeg = deg;
    }
  }

  return Math.abs(bestDeg) <= 2 ? hp : rotateHighPass(hp, w, h, bestDeg);
}

interface RowBox {
  y0: number;
  y1: number;
  x0: number;
  x1: number;
}

function extractCandidatePrayerRows(hp: Float32Array, w: number, h: number): RowBox[] {
  const xLo = Math.floor(w * 0.08);
  const xHi = Math.floor(w * 0.72);
  const roiW = xHi - xLo;
  if (roiW < 20) return [];

  // Lock onto the dominant vertical column of prayer digits (ignores far-left frame glare & right Arabic labels)
  const yMid0 = Math.floor(h * 0.25);
  const yMid1 = Math.floor(h * 0.86);
  const colSum = new Float32Array(roiW);
  for (let y = yMid0; y < yMid1; y += 1) {
    const off = y * w + xLo;
    for (let x = 0; x < roiW; x += 1) colSum[x] += hp[off + x];
  }

  const win = Math.max(8, Math.floor(w * 0.28));
  const halfWin = Math.floor(win / 2);
  let bestPeakX = Math.floor(roiW / 2);
  let bestWinSum = -1;
  for (let x = 0; x < roiW; x += 1) {
    const a = Math.max(0, x - halfWin);
    const b = Math.min(roiW - 1, x + halfWin);
    let s = 0;
    for (let k = a; k <= b; k += 1) s += colSum[k];
    if (s > bestWinSum) {
      bestWinSum = s;
      bestPeakX = x;
    }
  }

  const colX0 = Math.max(xLo, xLo + bestPeakX - Math.floor(w * 0.2));
  const colX1 = Math.min(xHi, xLo + bestPeakX + Math.floor(w * 0.2));
  const colW = colX1 - colX0;
  if (colW < 16) return [];

  const yP0 = Math.floor(h * 0.2);
  const yP1 = Math.floor(h * 0.9);
  const slice = new Float32Array((yP1 - yP0) * colW);
  let kIdx = 0;
  for (let y = yP0; y < yP1; y += 1) {
    const off = y * w + colX0;
    for (let x = 0; x < colW; x += 1) {
      slice[kIdx] = hp[off + x];
      kIdx += 1;
    }
  }

  const p99 = computePercentile(slice, 99.0);
  if (p99 < 15) return [];
  const thr = Math.max(14, p99 * 0.26);

  const minPx = Math.max(5, Math.floor(colW * 0.045));
  const raw: Array<[number, number]> = [];
  let inB = false;
  let start = 0;
  for (let y = 0; y < h; y += 1) {
    let count = 0;
    const off = y * w + colX0;
    for (let x = 0; x < colW; x += 1) {
      if (hp[off + x] >= thr) count += 1;
    }
    if (count >= minPx) {
      if (!inB) {
        inB = true;
        start = y;
      }
    } else if (inB) {
      raw.push([start, y - 1]);
      inB = false;
    }
  }
  if (inB) raw.push([start, h - 1]);

  const maxGap = Math.max(2, Math.floor(h * 0.011));
  const merged: Array<[number, number]> = [];
  for (const [y0, y1] of raw) {
    const prev = merged[merged.length - 1];
    if (prev && y0 - prev[1] <= maxGap) {
      prev[1] = y1;
    } else {
      merged.push([y0, y1]);
    }
  }

  const rows: RowBox[] = [];
  for (const [y0, y1] of merged) {
    const bh = y1 - y0 + 1;
    const yc = (y0 + y1) / 2;
    if (yc < h * 0.22 || yc > h * 0.9) continue;
    if (bh < Math.floor(h * 0.022) || bh > Math.floor(h * 0.095)) continue;

    const minColHit = Math.max(2, Math.floor(bh * 0.08));
    let bx0 = -1;
    let bx1 = -1;
    for (let x = 0; x < colW; x += 1) {
      let c = 0;
      for (let y = y0; y <= y1; y += 1) {
        if (hp[y * w + colX0 + x] >= thr) c += 1;
      }
      if (c >= minColHit) {
        if (bx0 < 0) bx0 = colX0 + x;
        bx1 = colX0 + x;
      }
    }
    if (bx0 < 0 || bx1 - bx0 < Math.floor(w * 0.11)) continue;
    rows.push({ y0, y1, x0: bx0, x1: bx1 });
  }
  return rows;
}

function cropNormalizedRowStrip(hp: Float32Array, w: number, h: number, box: RowBox): Float32Array {
  const bh = box.y1 - box.y0 + 1;
  const py = Math.max(3, Math.floor(bh * 0.18));
  const px = Math.max(6, Math.floor(bh * 0.25));
  const sy0 = Math.max(0, box.y0 - py);
  const sy1 = Math.min(h - 1, box.y1 + py);
  const sx0 = Math.max(0, box.x0 - px);
  const sx1 = Math.min(w - 1, box.x1 + px);
  const sh = sy1 - sy0 + 1;
  const sw = sx1 - sx0 + 1;

  const patch = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y += 1) {
    const srcOff = (sy0 + y) * w + sx0;
    const dstOff = y * sw;
    for (let x = 0; x < sw; x += 1) {
      patch[dstOff + x] = hp[srcOff + x];
    }
  }
  const p99 = Math.max(18, computePercentile(patch, 99.2));
  for (let i = 0; i < patch.length; i += 1) {
    const v = patch[i] / p99;
    patch[i] = v > 1 ? 1 : v < 0 ? 0 : v;
  }

  const out = new Float32Array(ROW_STRIP_W * ROW_STRIP_H);
  const scale = Math.min((ROW_STRIP_H - 4) / Math.max(1, sh), (ROW_STRIP_W - 8) / Math.max(1, sw));
  const nw = Math.max(1, Math.min(ROW_STRIP_W, Math.round(sw * scale)));
  const nh = Math.max(1, Math.min(ROW_STRIP_H, Math.round(sh * scale)));
  const oy = Math.floor((ROW_STRIP_H - nh) / 2);
  const ox = Math.floor((ROW_STRIP_W - nw) / 2);

  for (let y = 0; y < nh; y += 1) {
    const fy = (y + 0.5) * (sh / nh) - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)));
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = Math.max(0, Math.min(1, fy - y0));
    const outRow = (oy + y) * ROW_STRIP_W + ox;
    for (let x = 0; x < nw; x += 1) {
      const fx = (x + 0.5) * (sw / nw) - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = Math.max(0, Math.min(1, fx - x0));
      const v00 = patch[y0 * sw + x0];
      const v10 = patch[y0 * sw + x1];
      const v01 = patch[y1 * sw + x0];
      const v11 = patch[y1 * sw + x1];
      out[outRow + x] =
        v00 * (1 - wx) * (1 - wy) +
        v10 * wx * (1 - wy) +
        v01 * (1 - wx) * wy +
        v11 * wx * wy;
    }
  }
  return out;
}

function logSoftmax4x11(logits: Float32Array): Float32Array {
  const lp = new Float32Array(44);
  for (let s = 0; s < 4; s += 1) {
    const base = s * 11;
    let mx = -Infinity;
    for (let c = 0; c < 11; c += 1) {
      if (logits[base + c] > mx) mx = logits[base + c];
    }
    let sum = 0;
    for (let c = 0; c < 11; c += 1) {
      sum += Math.exp(logits[base + c] - mx);
    }
    const logZ = mx + Math.log(sum || 1);
    for (let c = 0; c < 11; c += 1) {
      lp[base + c] = logits[base + c] - logZ;
    }
  }
  return lp;
}

function bestTimeForPrayerSlot(
  lp: Float32Array,
  prayerIdx: number
): { h: number; m: number; hhmm: string; mins: number; score: number } | null {
  const spec = PRAYER_SPECS[prayerIdx];
  let bestScore = -Infinity;
  let best: { h: number; m: number; hhmm: string; mins: number; score: number } | null = null;

  for (const d0 of [BLANK_SLOT, 0, 1, 2]) {
    const s0 = lp[d0];
    for (let d1 = 0; d1 < 10; d1 += 1) {
      const h = d0 === BLANK_SLOT ? d1 : d0 * 10 + d1;
      if (h < 1 || h > 23) continue;
      const m0 = toMinutes(to24h(h, 0, spec.kind));
      const m59 = toMinutes(to24h(h, 59, spec.kind));
      if (m59 < spec.loMin || m0 > spec.hiMin) continue;
      const sh = s0 + lp[11 + d1];
      for (let d2 = 0; d2 < 6; d2 += 1) {
        const s2 = sh + lp[22 + d2];
        for (let d3 = 0; d3 < 10; d3 += 1) {
          const m = d2 * 10 + d3;
          const hhmm = to24h(h, m, spec.kind);
          const mins = toMinutes(hhmm);
          if (mins < spec.loMin || mins > spec.hiMin) continue;
          const score = s2 + lp[33 + d3];
          if (score > bestScore) {
            bestScore = score;
            best = { h, m, hhmm, mins, score };
          }
        }
      }
    }
  }
  return best;
}

async function decodeClockWithTimeRowCnn(
  canvas: HTMLCanvasElement,
  flattenedByPose: boolean
): Promise<ScannedPrayerClock | null> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const w = canvas.width;
  const h = canvas.height;
  const rgba = ctx.getImageData(0, 0, w, h).data;

  const hpRaw = computeLedHighPass(rgba, w, h);
  const hp = deskewHighPass(hpRaw, w, h);
  const rows = extractCandidatePrayerRows(hp, w, h);
  if (rows.length < 6) return null;

  const logProbs: Float32Array[] = [];
  for (const box of rows) {
    const strip = cropNormalizedRowStrip(hp, w, h, box);
    const logits = await predictTimeRowOnnx(strip);
    if (!logits) return null;
    logProbs.push(logSoftmax4x11(logits));
  }

  let bestTimes: ScannedPrayerClock['times'] | null = null;
  let bestTotalScore = -Infinity;

  for (let i = 0; i <= rows.length - 6; i += 1) {
    const ys = [0, 1, 2, 3, 4, 5].map((k) => (rows[i + k].y0 + rows[i + k].y1) / 2);
    const gaps = [0, 1, 2, 3, 4].map((k) => ys[k + 1] - ys[k]);
    const sortedGaps = [...gaps].sort((a, b) => a - b);
    const medGap = sortedGaps[2];
    if (medGap < h * 0.042 || medGap > h * 0.16) continue;
    if (gaps.some((g) => Math.abs(g - medGap) > medGap * 0.45)) continue;

    let totalScore = 0;
    let prevMins = -1;
    const picked: string[] = [];
    let valid = true;

    for (let k = 0; k < 6; k += 1) {
      const hit = bestTimeForPrayerSlot(logProbs[i + k], k);
      if (!hit || hit.mins <= prevMins || hit.score < -0.95) {
        valid = false;
        break;
      }
      prevMins = hit.mins;
      totalScore += hit.score;
      picked.push(hit.hhmm);
    }

    if (valid) {
      const m = picked.map(toMinutes);
      const fajrToSunrise = m[1] - m[0];
      const sunriseToDhuhr = m[2] - m[1];
      const maghribToIsha = m[5] - m[4];
      if (
        fajrToSunrise < 50 || fajrToSunrise > 115 ||
        sunriseToDhuhr < 200 || sunriseToDhuhr > 380 ||
        maghribToIsha < 50 || maghribToIsha > 120
      ) {
        valid = false;
      }
    }

    // Require high overall confidence (~>= 90% avg per digit across 24 digits) so uncertain
    // offline reads cleanly fall back to Gemini instead of guessing wrong times.
    if (valid && totalScore >= -2.4 && totalScore > bestTotalScore) {
      bestTotalScore = totalScore;
      bestTimes = {
        fajr: picked[0],
        sunrise: picked[1],
        dhuhr: picked[2],
        asr: picked[3],
        maghrib: picked[4],
        isha: picked[5],
      };
    }
  }

  if (!bestTimes) return null;
  return {
    date: null,
    times: bestTimes,
    note: flattenedByPose
      ? 'Read offline by AI Pose + Row CNN (0 Gemini tokens)'
      : 'Read offline by AI Row CNN (0 Gemini tokens)',
  };
}

async function decodeClockCanvas(
  canvas: HTMLCanvasElement,
  flattenedByPose: boolean
): Promise<ScannedPrayerClock | null> {
  // Primary: high-pass LED + deskew + column-consensus + TimeRowCNN with strict confidence gate.
  // If confidence isn't high enough, return null so MasjidPanel cleanly falls back to Gemini
  // instead of returning a bad guess from the legacy 7-segment bitmask heuristic.
  const cnnResult = await decodeClockWithTimeRowCnn(canvas, flattenedByPose);
  if (cnnResult) return cnnResult;
  return null;
}

// Unused legacy fallback retained only below if needed in future debugging; keep helper referenced.
void findHorizontalRedBands;
void decodeRowTimeFallback;

void _unusedLegacyFallback;

async function _unusedLegacyFallback(
  canvas: HTMLCanvasElement
): Promise<ScannedPrayerClock | null> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, Math.round(w * 0.72), h);
  const bands = findHorizontalRedBands(imgData.data, imgData.width, imgData.height);
  if (bands.length < 6) return null;

  const decoded = bands
    .map((b) => ({ band: b, time: decodeRowTimeFallback(imgData.data, imgData.width, b) }))
    .filter((entry): entry is { band: Band; time: { h: number; m: number } } => entry.time !== null);

  if (decoded.length < 6) return null;

  for (let i = 0; i <= decoded.length - 6; i += 1) {
    const six = decoded.slice(i, i + 6).map((e) => e.time);
    const times = {
      fajr: to24h(six[0].h, six[0].m, 'am'),
      sunrise: to24h(six[1].h, six[1].m, 'am'),
      dhuhr: to24h(six[2].h, six[2].m, 'dhuhr'),
      asr: to24h(six[3].h, six[3].m, 'pm'),
      maghrib: to24h(six[4].h, six[4].m, 'pm'),
      isha: to24h(six[5].h, six[5].m, 'pm'),
    };
    const mins = [
      toMinutes(times.fajr),
      toMinutes(times.sunrise),
      toMinutes(times.dhuhr),
      toMinutes(times.asr),
      toMinutes(times.maghrib),
      toMinutes(times.isha),
    ];
    const strictlyAscending = mins.every((v, idx) => idx === 0 || v > mins[idx - 1]);
    const inRange =
      mins[0] >= 180 && mins[0] <= 420 &&
      mins[1] >= 270 && mins[1] <= 510 &&
      mins[2] >= 660 && mins[2] <= 840 &&
      mins[3] >= 810 && mins[3] <= 1080 &&
      mins[4] >= 990 && mins[4] <= 1230 &&
      mins[5] >= 1080 && mins[5] <= 1380;

    if (strictlyAscending && inRange) {
      return {
        date: null,
        times,
        note: 'Read offline (0 Gemini tokens)',
      };
    }
  }
  return null;
}

/**
 * Offline prayer clock reader powered by custom YOLOv11n-pose (unwarp) + digits.onnx CNN
 * (with 7-segment bitmask fallback). Returns null if all 6 ascending times aren't validated
 * so the caller can fall back to Gemini.
 */
export async function readPrayerClockOffline(file: File): Promise<ScannedPrayerClock | null> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return null;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }

  try {
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);

    // If this photo isn't already a pre-flattened 540x900 crop from live camera pose lock,
    // run Model 1 (YOLOv11n-pose) to locate the 4 corners and flatten tilted gallery photos too.
    const alreadyFlattened = w === 540 && h === 900;
    if (!alreadyFlattened) {
      const pose = await detectClockPose(canvas, 0, 0, w, h, 0.45);
      if (pose && (pose.w < 0.92 || pose.h < 0.92)) {
        const warped = warpClockPerspective(canvas, pose.corners, 540, 900);
        if (warped) {
          const hit = await decodeClockCanvas(warped, true);
          if (hit) return hit;
        }
      }
    }

    return await decodeClockCanvas(canvas, alreadyFlattened);
  } finally {
    bitmap.close();
  }
}
