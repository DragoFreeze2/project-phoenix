export interface NormPoint {
  x: number; // 0..1
  y: number; // 0..1
  v: number; // keypoint visibility/confidence 0..1
}

export interface ClockPoseDetection {
  /** Normalized 0..1 bounding box */
  x: number;
  y: number;
  w: number;
  h: number;
  confidence: number;
  /** 4 corners geometrically sorted [TL, TR, BR, BL] in normalized 0..1 coordinates */
  corners: [NormPoint, NormPoint, NormPoint, NormPoint];
}

const MODEL_URL = './models/clock-pose.onnx';
const DIGIT_MODEL_URL = './models/digits.onnx';
const MODEL_CACHE_NAME = 'phoenix-models-v1';
const ORT_WASM_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const DEFAULT_POSE_INPUT_SIZE = 640;
const DIGIT_W = 32;
const DIGIT_H = 48;

type OrtModule = typeof import('onnxruntime-web');
type OrtSession = import('onnxruntime-web').InferenceSession;

let ortPromise: Promise<OrtModule> | null = null;
let sessionPromise: Promise<OrtSession | null> | null = null;
let digitSessionPromise: Promise<OrtSession | null> | null = null;
let poseInputSize = DEFAULT_POSE_INPUT_SIZE;
let inputCanvas: HTMLCanvasElement | null = null;
let inputCtx: CanvasRenderingContext2D | null = null;
let inputBuffer: Float32Array | null = null;
let digitCanvas: HTMLCanvasElement | null = null;
let digitCtx: CanvasRenderingContext2D | null = null;
let digitBuffer: Float32Array | null = null;

async function fetchModelBytes(url: string): Promise<ArrayBuffer> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        return await cached.arrayBuffer();
      }
      const fresh = await fetch(url, { cache: 'force-cache' });
      if (!fresh.ok) throw new Error(`HTTP ${fresh.status}`);
      await cache.put(url, fresh.clone()).catch(() => {});
      return await fresh.arrayBuffer();
    } catch {
      // Fall through to plain fetch
    }
  }
  const res = await fetch(url, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`Failed to fetch model ${url} (HTTP ${res.status})`);
  return res.arrayBuffer();
}

async function getOrt(): Promise<OrtModule> {
  if (!ortPromise) {
    ortPromise = import('onnxruntime-web');
  }
  const ort = await ortPromise;
  ort.env.wasm.wasmPaths = ORT_WASM_CDN;
  // Single-threaded WASM avoids SharedArrayBuffer / COOP-COEP requirement on iOS Safari PWA
  ort.env.wasm.numThreads = 1;
  return ort;
}

function resolveSessionInputSize(session: OrtSession): number {
  try {
    const meta = (
      session as unknown as {
        inputMetadata?: Array<{ shape?: Array<number | string> }>;
      }
    ).inputMetadata?.[0];
    const h = meta?.shape?.[2];
    const w = meta?.shape?.[3];
    if (typeof h === 'number' && typeof w === 'number' && h === w && h >= 160 && h <= 1280) {
      return h;
    }
  } catch {
    // Fall back to default
  }
  return DEFAULT_POSE_INPUT_SIZE;
}

export function loadClockPoseSession(): Promise<OrtSession | null> {
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    try {
      const ort = await getOrt();
      const modelBytes = await fetchModelBytes(MODEL_URL);
      const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
      let session: OrtSession;
      if (hasWebGpu) {
        try {
          // Offload heavy YOLOv11n-pose inference to iPhone GPU via WebGPU when supported
          session = await ort.InferenceSession.create(modelBytes, {
            executionProviders: ['webgpu', 'wasm'],
            graphOptimizationLevel: 'all',
          });
        } catch {
          session = await ort.InferenceSession.create(modelBytes, {
            executionProviders: ['wasm'],
            graphOptimizationLevel: 'all',
          });
        }
      } else {
        session = await ort.InferenceSession.create(modelBytes, {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'all',
        });
      }
      poseInputSize = resolveSessionInputSize(session);
      return session;
    } catch {
      return null;
    }
  })();

  return sessionPromise;
}

export function loadDigitModelSession(): Promise<OrtSession | null> {
  if (digitSessionPromise) return digitSessionPromise;

  digitSessionPromise = (async () => {
    try {
      const ort = await getOrt();
      const modelBytes = await fetchModelBytes(DIGIT_MODEL_URL);
      // Tiny 32x48 CNN runs in <2ms on WASM without GPU upload/readback overhead
      return await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
    } catch {
      return null;
    }
  })();

  return digitSessionPromise;
}

export function preloadClockPoseModel(): void {
  void loadClockPoseSession();
  void loadDigitModelSession();
}

/**
 * Classifies a single cropped 7-segment digit (x0..x1, y0..y1) using Model 2 (`digits.onnx`).
 * Returns { digit, confidence } or null if unavailable / low confidence.
 */
export async function predictDigitOnnx(
  srcCanvas: HTMLCanvasElement,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  minConfidence = 0.45
): Promise<{ digit: number; confidence: number } | null> {
  const session = await loadDigitModelSession();
  if (!session) return null;
  const ort = await getOrt();

  if (!digitCanvas) {
    digitCanvas = document.createElement('canvas');
    digitCanvas.width = DIGIT_W;
    digitCanvas.height = DIGIT_H;
    digitCtx = digitCanvas.getContext('2d', { willReadFrequently: true });
    digitBuffer = new Float32Array(DIGIT_W * DIGIT_H);
  }
  if (!digitCtx || !digitBuffer) return null;

  const w = Math.max(1, x1 - x0 + 1);
  const h = Math.max(1, y1 - y0 + 1);
  // Add ~22% padding around the tight digit blob to match synthetic training framing
  const padX = w * 0.28;
  const padY = h * 0.22;
  const sx = Math.max(0, x0 - padX);
  const sy = Math.max(0, y0 - padY);
  const sw = Math.min(srcCanvas.width - sx, w + padX * 2);
  const sh = Math.min(srcCanvas.height - sy, h + padY * 2);
  if (sw < 2 || sh < 2) return null;

  digitCtx.fillStyle = '#000000';
  digitCtx.fillRect(0, 0, DIGIT_W, DIGIT_H);
  digitCtx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, DIGIT_W, DIGIT_H);
  const rgba = digitCtx.getImageData(0, 0, DIGIT_W, DIGIT_H).data;

  // Use max(R, G) for strong contrast on red, pink, amber, and green LEDs alike
  let minV = 255;
  let maxV = 0;
  for (let i = 0; i < DIGIT_W * DIGIT_H; i += 1) {
    const p = i * 4;
    const v = rgba[p] > rgba[p + 1] ? rgba[p] : rgba[p + 1];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    digitBuffer[i] = v;
  }
  const span = Math.max(1, maxV - minV);
  for (let i = 0; i < DIGIT_W * DIGIT_H; i += 1) {
    digitBuffer[i] = (digitBuffer[i] - minV) / span;
  }

  const tensor = new ort.Tensor('float32', digitBuffer, [1, 1, DIGIT_H, DIGIT_W]);
  const outputs = await session.run({ [session.inputNames[0]]: tensor });
  const logits = outputs[session.outputNames[0]].data as Float32Array;
  if (logits.length < 10) return null;

  let maxLogit = -Infinity;
  let bestDigit = 0;
  for (let d = 0; d < 10; d += 1) {
    if (logits[d] > maxLogit) {
      maxLogit = logits[d];
      bestDigit = d;
    }
  }
  let expSum = 0;
  for (let d = 0; d < 10; d += 1) {
    expSum += Math.exp(logits[d] - maxLogit);
  }
  const confidence = expSum > 0 ? 1 / expSum : 0;
  if (confidence < minConfidence) return null;
  return { digit: bestDigit, confidence };
}

function sortCornersClockwise(pts: NormPoint[]): [NormPoint, NormPoint, NormPoint, NormPoint] {
  const byY = [...pts].sort((a, b) => a.y - b.y);
  const top = byY.slice(0, 2).sort((a, b) => a.x - b.x);
  const bottom = byY.slice(2, 4).sort((a, b) => a.x - b.x);
  return [top[0], top[1], bottom[1], bottom[0]];
}

/**
 * Runs the custom YOLOv11n-pose ONNX model (`clock-pose.onnx`) on a video/canvas frame.
 * Output shape verified: [1, 17, 8400] = (cx, cy, w, h, conf, 4 * (x, y, vis)).
 */
export async function detectClockPose(
  source: HTMLVideoElement | HTMLCanvasElement,
  sx = 0,
  sy = 0,
  sw?: number,
  sh?: number,
  minConfidence = 0.42
): Promise<ClockPoseDetection | null> {
  const session = await loadClockPoseSession();
  if (!session || !ortPromise) return null;
  const ort = await ortPromise;

  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (!srcW || !srcH) return null;

  const cropW = sw && sw > 0 ? sw : srcW;
  const cropH = sh && sh > 0 ? sh : srcH;

  const inputSize = poseInputSize;
  if (!inputCanvas || inputCanvas.width !== inputSize || inputCanvas.height !== inputSize) {
    inputCanvas = document.createElement('canvas');
    inputCanvas.width = inputSize;
    inputCanvas.height = inputSize;
    inputCtx = inputCanvas.getContext('2d', { willReadFrequently: true });
    inputBuffer = new Float32Array(3 * inputSize * inputSize);
  }
  if (!inputCtx || !inputBuffer) return null;

  // Match Roboflow's `Stretch to NxN` preprocessing exactly
  inputCtx.drawImage(source, sx, sy, cropW, cropH, 0, 0, inputSize, inputSize);
  const rgba = inputCtx.getImageData(0, 0, inputSize, inputSize).data;

  const plane = inputSize * inputSize;
  for (let i = 0; i < plane; i += 1) {
    const p = i * 4;
    inputBuffer[i] = rgba[p] / 255;
    inputBuffer[plane + i] = rgba[p + 1] / 255;
    inputBuffer[plane * 2 + i] = rgba[p + 2] / 255;
  }

  const tensor = new ort.Tensor('float32', inputBuffer, [1, 3, inputSize, inputSize]);
  const outputs = await session.run({ [session.inputNames[0]]: tensor });
  const out = outputs[session.outputNames[0]];
  const data = out.data as Float32Array;
  const dims = out.dims;
  if (dims.length !== 3 || dims[1] < 17) return null;

  const anchors = dims[2];
  let bestIdx = -1;
  let bestConf = minConfidence;
  const confOffset = 4 * anchors;

  for (let i = 0; i < anchors; i += 1) {
    const conf = data[confOffset + i];
    if (conf > bestConf) {
      bestConf = conf;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return null;

  const cx = data[bestIdx] / inputSize;
  const cy = data[anchors + bestIdx] / inputSize;
  const bw = data[2 * anchors + bestIdx] / inputSize;
  const bh = data[3 * anchors + bestIdx] / inputSize;

  const rawCorners: NormPoint[] = [];
  for (let k = 0; k < 4; k += 1) {
    const base = (5 + k * 3) * anchors + bestIdx;
    const kx = Math.max(0, Math.min(1, data[base] / inputSize));
    const ky = Math.max(0, Math.min(1, data[base + anchors] / inputSize));
    const kv = data[base + 2 * anchors];
    rawCorners.push({ x: kx, y: ky, v: kv });
  }

  const x = Math.max(0, Math.min(1, cx - bw / 2));
  const y = Math.max(0, Math.min(1, cy - bh / 2));
  const w = Math.max(0.05, Math.min(1 - x, bw));
  const h = Math.max(0.05, Math.min(1 - y, bh));

  return {
    x,
    y,
    w,
    h,
    confidence: bestConf,
    corners: sortCornersClockwise(rawCorners),
  };
}

/**
 * Solves an 8x8 linear system (Gaussian elimination with partial pivoting) for a
 * 3x3 homography mapping destination rectangle -> source quad coordinates.
 */
function solveHomography(
  src: Array<[number, number]>,
  dst: Array<[number, number]>
): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i += 1) {
    const [u, v] = dst[i];
    const [x, y] = src[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  const n = 8;
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxVal = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r += 1) {
      const val = Math.abs(A[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-10) return null;
    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [b[col], b[pivotRow]] = [b[pivotRow], b[col]];
    }
    const diag = A[col][col];
    for (let j = col; j < n; j += 1) A[col][j] /= diag;
    b[col] /= diag;

    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = A[r][col];
      for (let j = col; j < n; j += 1) A[r][j] -= factor * A[col][j];
      b[r] -= factor * b[col];
    }
  }
  return [...b, 1];
}

/**
 * Unwarps a tilted prayer clock into a crisp, straight-on rectangle using the 4 detected corners.
 * Uses inverse bilinear-sampled homography in pure TypeScript (zero OpenCV dependency).
 */
export function warpClockPerspective(
  srcCanvas: HTMLCanvasElement,
  corners: [NormPoint, NormPoint, NormPoint, NormPoint],
  outW = 540,
  outH = 900
): HTMLCanvasElement | null {
  const sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!sctx) return null;

  const sw = srcCanvas.width;
  const sh = srcCanvas.height;
  const srcQuad: Array<[number, number]> = corners.map((c) => [c.x * sw, c.y * sh]);
  const dstRect: Array<[number, number]> = [
    [0, 0],
    [outW - 1, 0],
    [outW - 1, outH - 1],
    [0, outH - 1],
  ];

  const H = solveHomography(srcQuad, dstRect);
  if (!H) return null;

  const srcData = sctx.getImageData(0, 0, sw, sh).data;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext('2d');
  if (!octx) return null;
  const outImg = octx.createImageData(outW, outH);
  const dst = outImg.data;

  const maxX = sw - 1;
  const maxY = sh - 1;
  for (let y = 0; y < outH; y += 1) {
    for (let x = 0; x < outW; x += 1) {
      const denom = H[6] * x + H[7] * y + H[8];
      if (denom === 0) continue;
      const sx = (H[0] * x + H[1] * y + H[2]) / denom;
      const sy = (H[3] * x + H[4] * y + H[5]) / denom;
      const outIdx = (y * outW + x) * 4;
      if (sx >= 0 && sx < maxX && sy >= 0 && sy < maxY) {
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const fx = sx - x0;
        const fy = sy - y0;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        const i00 = (y0 * sw + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + sw * 4;
        const i11 = i01 + 4;
        dst[outIdx] =
          srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
        dst[outIdx + 1] =
          srcData[i00 + 1] * w00 +
          srcData[i10 + 1] * w10 +
          srcData[i01 + 1] * w01 +
          srcData[i11 + 1] * w11;
        dst[outIdx + 2] =
          srcData[i00 + 2] * w00 +
          srcData[i10 + 2] * w10 +
          srcData[i01 + 2] * w01 +
          srcData[i11 + 2] * w11;
        dst[outIdx + 3] = 255;
      } else {
        dst[outIdx + 3] = 255;
      }
    }
  }

  octx.putImageData(outImg, 0, 0);
  return outCanvas;
}
