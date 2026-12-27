import type { ScannedPrayerClock } from './prayerClockScanner';
import {
  detectClockPose,
  predictDigitOnnx,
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

async function decodeRowTime(
  canvas: HTMLCanvasElement,
  data: Uint8ClampedArray,
  imgW: number,
  band: Band
): Promise<{ h: number; m: number; usedCnn: boolean } | null> {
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

  let usedCnn = false;
  const digits: Array<number | null> = [];
  for (const bl of digitBlobs) {
    // Try Model 2 (custom digits.onnx CNN) first; fall back to 7-segment bitmask decoder
    const cnnHit = await predictDigitOnnx(canvas, bl.x0, bl.y0, bl.x1, bl.y1, 0.45);
    if (cnnHit !== null) {
      usedCnn = true;
      digits.push(cnnHit.digit);
    } else {
      digits.push(decodeSevenSegmentDigit(data, imgW, bl.x0, bl.y0, bl.x1, bl.y1));
    }
  }
  if (digits.some((d) => d === null)) return null;

  const vals = digits as number[];
  const h = vals.length === 4 ? vals[0] * 10 + vals[1] : vals[0];
  const m = vals.length === 4 ? vals[2] * 10 + vals[3] : vals[1] * 10 + vals[2];
  if (h < 1 || h > 23 || m < 0 || m > 59) return null;
  return { h, m, usedCnn };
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

async function decodeClockCanvas(
  canvas: HTMLCanvasElement,
  flattenedByPose: boolean
): Promise<ScannedPrayerClock | null> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const w = canvas.width;
  const h = canvas.height;

  // Restrict X to the left 72% where LED digits sit (excludes Arabic labels on the right)
  const imgData = ctx.getImageData(0, 0, Math.round(w * 0.72), h);
  const bands = findHorizontalRedBands(imgData.data, imgData.width, imgData.height);
  if (bands.length < 6) return null;

  // Decode every candidate band (Model 2 CNN first, 7-segment fallback) and pick 6 valid ascending rows
  const decoded: Array<{ band: Band; time: { h: number; m: number; usedCnn: boolean } }> = [];
  for (const b of bands) {
    const time = await decodeRowTime(canvas, imgData.data, imgData.width, b);
    if (time !== null) {
      decoded.push({ band: b, time });
    }
  }

  if (decoded.length < 6) return null;

  for (let i = 0; i <= decoded.length - 6; i += 1) {
    const slice = decoded.slice(i, i + 6);
    const six = slice.map((e) => e.time);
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
      mins[0] >= 180 && mins[0] <= 420 && // 03:00–07:00
      mins[1] >= 270 && mins[1] <= 510 && // 04:30–08:30
      mins[2] >= 660 && mins[2] <= 840 && // 11:00–14:00
      mins[3] >= 810 && mins[3] <= 1080 && // 13:30–18:00
      mins[4] >= 990 && mins[4] <= 1230 && // 16:30–20:30
      mins[5] >= 1080 && mins[5] <= 1380; // 18:00–23:00

    if (strictlyAscending && inRange) {
      const usedCnn = slice.some((e) => e.time.usedCnn);
      const label = usedCnn
        ? flattenedByPose
          ? 'Read offline by AI Pose + CNN (0 Gemini tokens)'
          : 'Read offline by AI CNN (0 Gemini tokens)'
        : 'Read offline (0 Gemini tokens)';
      return {
        date: null,
        times,
        note: label,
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
