export interface XorNetwork {
  w1: number[][]; // 2 x 4: w1[inIdx][hidIdx]
  b1: number[]; // length 4
  w2: number[]; // length 4
  b2: number; // scalar
  epoch: number;
  loss: number;
  lossHistory: number[];
}

export interface XorForwardPass {
  x: [number, number];
  z1: number[];
  a1: number[];
  z2: number;
  yHat: number;
  target: number;
  error: number;
}

export type XorVisualStage =
  | 'import'
  | 'data'
  | 'w1'
  | 'w2'
  | 'sigmoid'
  | 'forward'
  | 'loss'
  | 'backprop';

export interface NeuralRamBlock {
  addr: string;
  name: string;
  shape: string;
  dtype: string;
  bytes: string;
  accent: 'blue' | 'gold' | 'emerald' | 'rose';
  revealAt: number;
}

export interface NeuralStepSpec {
  id: string;
  stepNumber: number;
  shortLabel: string;
  title: string;
  objective: string;
  targetCode: string;
  whatItDoes: string;
  whyThisNotThat: {
    choice: string;
    insteadOf: string;
    reason: string;
  };
  mathSymbol: string;
  mathExplainer: string;
  visualStage: XorVisualStage;
  ramBlocks: NeuralRamBlock[];
}

const XOR_SAMPLES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0],
  [0, 1, 1],
  [1, 0, 1],
  [1, 1, 0],
];

const MAX_LOSS_HISTORY_POINTS = 80;

function sigmoid(z: number): number {
  if (z >= 0) {
    const ez = Math.exp(-z);
    return 1 / (1 + ez);
  }
  const ez = Math.exp(z);
  return ez / (1 + ez);
}

/**
 * Deterministic Mulberry32 PRNG so weight initialization is 100% reproducible.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function computeXorMse(
  w1: number[][],
  b1: number[],
  w2: number[],
  b2: number
): number {
  let sumSq = 0;
  for (let s = 0; s < XOR_SAMPLES.length; s += 1) {
    const [x1, x2, target] = XOR_SAMPLES[s];
    let z2 = b2;
    for (let j = 0; j < 4; j += 1) {
      const z1 = x1 * w1[0][j] + x2 * w1[1][j] + b1[j];
      const a1 = sigmoid(z1);
      z2 += a1 * w2[j];
    }
    const yHat = sigmoid(z2);
    const diff = target - yHat;
    sumSq += diff * diff;
  }
  return sumSq / XOR_SAMPLES.length;
}

function downsampleLossHistory(history: number[], maxPoints: number): number[] {
  if (history.length <= maxPoints) return history.slice();
  const result: number[] = [];
  const lastIdx = history.length - 1;
  for (let i = 0; i < maxPoints; i += 1) {
    const idx = Math.round((i * lastIdx) / (maxPoints - 1));
    result.push(history[idx]);
  }
  return result;
}

/**
 * Creates a 2 -> 4 -> 1 XOR neural network with deterministic seeded weights.
 * Default seed (42) reliably converges to loss < 0.005 in ~800-1200 epochs at lr = 1.2.
 */
export function createXorNetwork(seed = 42): XorNetwork {
  const rng = createSeededRng(seed);
  const w1: number[][] = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let i = 0; i < 2; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      w1[i][j] = sampleStandardNormal(rng) * 1.4;
    }
  }
  const b1 = [0, 0, 0, 0];
  const w2 = [0, 0, 0, 0];
  for (let j = 0; j < 4; j += 1) {
    w2[j] = sampleStandardNormal(rng) * 1.4;
  }
  const b2 = 0;
  const initialLoss = computeXorMse(w1, b1, w2, b2);

  return {
    w1,
    b1,
    w2,
    b2,
    epoch: 0,
    loss: initialLoss,
    lossHistory: [initialLoss],
  };
}

/**
 * Runs a single forward pass for input pair (x1, x2) through the 2 -> 4 -> 1 network.
 */
export function forwardXor(net: XorNetwork, x1: number, x2: number): XorForwardPass {
  const z1: number[] = [];
  const a1: number[] = [];
  let z2 = net.b2;

  for (let j = 0; j < 4; j += 1) {
    const zj = x1 * net.w1[0][j] + x2 * net.w1[1][j] + net.b1[j];
    const aj = sigmoid(zj);
    z1.push(zj);
    a1.push(aj);
    z2 += aj * net.w2[j];
  }

  const yHat = sigmoid(z2);
  const target = (x1 >= 0.5 ? 1 : 0) ^ (x2 >= 0.5 ? 1 : 0);
  const error = target - yHat;

  return {
    x: [x1, x2],
    z1,
    a1,
    z2,
    yHat,
    target,
    error,
  };
}

/**
 * Trains an immutable copy of the XOR network for `epochs` full-batch MSE backprop steps.
 */
export function trainXorEpochs(net: XorNetwork, epochs: number, lr = 1.2): XorNetwork {
  const steps = Math.max(0, Math.floor(epochs));
  const w1 = net.w1.map((row) => row.slice());
  const b1 = net.b1.slice();
  const w2 = net.w2.slice();
  let b2 = net.b2;

  if (steps === 0) {
    return {
      w1,
      b1,
      w2,
      b2,
      epoch: net.epoch,
      loss: net.loss,
      lossHistory: net.lossHistory.slice(),
    };
  }

  const sampledHistory = net.lossHistory.slice();
  const sampleEvery = Math.max(1, Math.floor(steps / MAX_LOSS_HISTORY_POINTS));
  const nSamples = XOR_SAMPLES.length;
  let latestLoss = net.loss;

  for (let step = 1; step <= steps; step += 1) {
    const gw1 = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    const gb1 = [0, 0, 0, 0];
    const gw2 = [0, 0, 0, 0];
    let gb2 = 0;
    let sumSqErr = 0;

    for (let s = 0; s < nSamples; s += 1) {
      const [x1, x2, target] = XOR_SAMPLES[s];

      // Forward pass
      const a1 = [0, 0, 0, 0];
      let z2 = b2;
      for (let j = 0; j < 4; j += 1) {
        const z1j = x1 * w1[0][j] + x2 * w1[1][j] + b1[j];
        const a1j = sigmoid(z1j);
        a1[j] = a1j;
        z2 += a1j * w2[j];
      }
      const yHat = sigmoid(z2);
      const diff = yHat - target;
      sumSqErr += diff * diff;

      // Exact MSE + sigmoid backprop: d/dyHat[(1/N)*(yHat - y)^2] = (2/N)*(yHat - y)
      const dZ2 = (2 / nSamples) * diff * yHat * (1 - yHat);
      gb2 += dZ2;
      for (let j = 0; j < 4; j += 1) {
        gw2[j] += dZ2 * a1[j];
        const dA1j = dZ2 * w2[j];
        const dZ1j = dA1j * a1[j] * (1 - a1[j]);
        gw1[0][j] += dZ1j * x1;
        gw1[1][j] += dZ1j * x2;
        gb1[j] += dZ1j;
      }
    }

    // Gradient descent update
    for (let j = 0; j < 4; j += 1) {
      w1[0][j] -= lr * gw1[0][j];
      w1[1][j] -= lr * gw1[1][j];
      b1[j] -= lr * gb1[j];
      w2[j] -= lr * gw2[j];
    }
    b2 -= lr * gb2;

    if (step % sampleEvery === 0 || step === steps) {
      latestLoss = step === steps ? computeXorMse(w1, b1, w2, b2) : sumSqErr / nSamples;
      sampledHistory.push(latestLoss);
    }
  }

  return {
    w1,
    b1,
    w2,
    b2,
    epoch: net.epoch + steps,
    loss: latestLoss,
    lossHistory: downsampleLossHistory(sampledHistory, MAX_LOSS_HISTORY_POINTS),
  };
}

/**
 * Computes a size x size 2D grid of predicted probabilities in [0, 1] across [0, 1] x [0, 1].
 * grid[row][col] corresponds to x1 = col / (size - 1) and x2 = row / (size - 1).
 */
export function computeXorDecisionGrid(net: XorNetwork, size = 14): number[][] {
  const n = Math.max(2, Math.floor(size));
  const grid: number[][] = [];
  for (let row = 0; row < n; row += 1) {
    const x2 = row / (n - 1);
    const line: number[] = [];
    for (let col = 0; col < n; col += 1) {
      const x1 = col / (n - 1);
      line.push(forwardXor(net, x1, x2).yHat);
    }
    grid.push(line);
  }
  return grid;
}

export const XOR_CURRICULUM_STEPS: NeuralStepSpec[] = [
  {
    id: 'xor-1-import',
    stepNumber: 1,
    shortLabel: 'NumPy',
    title: 'Load the Fast Math Engine',
    objective: 'Bring in Python’s fast number-crunching toolkit under the short name np.',
    targetCode: 'import numpy as np',
    whatItDoes:
      'Loads NumPy into memory and gives it the nickname np, so we can run fast math across whole grids of numbers at once instead of one number at a time.',
    whyThisNotThat: {
      choice: 'NumPy grids via np',
      insteadOf: 'Plain Python lists and loops',
      reason:
        'Normal Python lists store numbers scattered across memory and crawl through loops; NumPy packs numbers side-by-side so your CPU can crunch whole tables in one shot.',
    },
    mathSymbol: 'np = fast grid calculator',
    mathExplainer:
      'Every group of weights, guesses, and errors in our network is just a neat grid of numbers.',
    visualStage: 'import',
    ramBlocks: [
      {
        addr: '0x1000',
        name: 'np (NumPy)',
        shape: 'toolkit',
        dtype: 'C-Speed',
        bytes: 'Loaded',
        accent: 'blue',
        revealAt: 0.35,
      },
      {
        addr: '0x1040',
        name: 'np.exp / @',
        shape: 'math ops',
        dtype: 'Fast',
        bytes: 'Ready',
        accent: 'emerald',
        revealAt: 0.85,
      },
    ],
  },
  {
    id: 'xor-2-data',
    stepNumber: 2,
    shortLabel: 'Inputs',
    title: 'Load the 4 XOR Questions',
    objective: 'Pack all 4 yes/no input pairs into one neat 4-row table named inputs.',
    targetCode: 'inputs = np.array([[0,0],[0,1],[1,0],[1,1]])',
    whatItDoes:
      'Creates a 4×2 grid called inputs holding all four possible pairs of 0s and 1s. Each row is one question for the network to answer.',
    whyThisNotThat: {
      choice: 'All 4 questions in one inputs table',
      insteadOf: 'Feeding 1 pair at a time in a loop',
      reason:
        'Putting all 4 questions into one table lets the network make all 4 guesses and measure its total mistake in a single pass.',
    },
    mathSymbol: '[0,0]→0,  [0,1]→1,  [1,0]→1,  [1,1]→0',
    mathExplainer:
      'XOR means "one OR the other, NOT both." You cannot draw a single straight line to separate the 1s from the 0s — that is why we need hidden detectors.',
    visualStage: 'data',
    ramBlocks: [
      {
        addr: '0x2000',
        name: 'inputs',
        shape: '(4, 2)',
        dtype: 'int64',
        bytes: '64 B',
        accent: 'blue',
        revealAt: 0.25,
      },
      {
        addr: '0x2040',
        name: 'expected',
        shape: '(4, 1)',
        dtype: 'int64',
        bytes: '32 B',
        accent: 'gold',
        revealAt: 0.85,
      },
    ],
  },
  {
    id: 'xor-3-w1',
    stepNumber: 3,
    shortLabel: 'Layer 1',
    title: 'Create 4 Hidden Detectors',
    objective: 'Give 4 hidden detectors random starting knobs so each one notices something different.',
    targetCode: 'layer1_weights = np.random.randn(2, 4)',
    whatItDoes:
      'Creates a 2×4 grid of random numbers called layer1_weights. Each of the 4 columns acts like sensitivity knobs connecting the 2 inputs to 1 hidden detector.',
    whyThisNotThat: {
      choice: 'Random starting weights (randn)',
      insteadOf: 'Starting all weights at 0',
      reason:
        'If every detector starts at 0, all 4 detectors calculate the exact same number and learn the exact same thing forever — random starts let them specialize.',
    },
    mathSymbol: 'layer1_weights: 2 inputs × 4 detectors',
    mathExplainer:
      'Each detector draws one straight dividing line across the input map. With 4 detectors working together, the network can combine lines to corner the XOR pattern.',
    visualStage: 'w1',
    ramBlocks: [
      {
        addr: '0x3000',
        name: 'layer1_weights',
        shape: '(2, 4)',
        dtype: 'float64',
        bytes: '64 B',
        accent: 'gold',
        revealAt: 0.35,
      },
      {
        addr: '0x3040',
        name: 'layer1_bias',
        shape: '(1, 4)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'blue',
        revealAt: 0.85,
      },
    ],
  },
  {
    id: 'xor-4-w2',
    stepNumber: 4,
    shortLabel: 'Output',
    title: 'Connect Detectors to Final Guess',
    objective: 'Wire the 4 hidden detectors into 1 final decision weight list.',
    targetCode: 'output_weights = np.random.randn(4, 1)',
    whatItDoes:
      'Creates 4 random numbers in output_weights that decide how much to trust each hidden detector when forming the single final guess.',
    whyThisNotThat: {
      choice: '4 hidden detectors → 1 final guess',
      insteadOf: 'Going straight from 2 inputs to 1 guess',
      reason:
        'Going straight from 2 inputs to 1 guess can only draw one straight line and gets stuck at 75% on XOR; blending 4 detectors lets the network bend around the corners.',
    },
    mathSymbol: 'output_weights: 4 detectors → 1 guess',
    mathExplainer:
      'Grid sizes must line up to multiply cleanly: 4×4 detector scores multiplied by 4×1 output_weights gives 4×1 final guesses (one per question).',
    visualStage: 'w2',
    ramBlocks: [
      {
        addr: '0x3080',
        name: 'output_weights',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'gold',
        revealAt: 0.35,
      },
      {
        addr: '0x30A0',
        name: 'output_bias',
        shape: '(1, 1)',
        dtype: 'float64',
        bytes: '8 B',
        accent: 'emerald',
        revealAt: 0.85,
      },
    ],
  },
  {
    id: 'xor-5-sigmoid',
    stepNumber: 5,
    shortLabel: 'Squash',
    title: 'Squash Any Score into 0%–100%',
    objective: 'Turn any raw score (even −50 or +50) into a smooth 0% to 100% confidence.',
    targetCode: 'def squash(score): return 1 / (1 + np.exp(-score))',
    whatItDoes:
      'Defines a smooth S-curve helper named squash(score). Big negative scores squeeze near 0, 0 lands right at 0.5 (50%), and big positive scores squeeze near 1.',
    whyThisNotThat: {
      choice: 'Smooth S-curve squash(score)',
      insteadOf: 'A flat multiplier or hard 0/1 cutoff',
      reason:
        'Plain multiplication can only draw straight lines, and a hard jump gives zero clues on how to improve; a smooth S-curve bends space and shows which way to nudge.',
    },
    mathSymbol: 'squash(score) = 1 / (1 + e^(−score))',
    mathExplainer:
      'Handy bonus: to find how steep the S-curve is at any guess, you only need guess * (1 − guess) — a huge shortcut during learning.',
    visualStage: 'sigmoid',
    ramBlocks: [
      {
        addr: '0x4000',
        name: 'squash(score)',
        shape: '0.0 .. 1.0',
        dtype: 'float64',
        bytes: 'S-curve',
        accent: 'emerald',
        revealAt: 0.4,
      },
      {
        addr: '0x4020',
        name: 'curve_slope',
        shape: 'g * (1 - g)',
        dtype: 'float64',
        bytes: 'learn clue',
        accent: 'blue',
        revealAt: 0.9,
      },
    ],
  },
  {
    id: 'xor-6-forward',
    stepNumber: 6,
    shortLabel: 'Forward',
    title: 'Multiply Inputs × Weights & Squash',
    objective: 'Run all 4 questions through our 4 hidden detectors in one line of code.',
    targetCode: 'hidden = squash(inputs @ layer1_weights)',
    whatItDoes:
      'Uses @ to multiply every input pair by layer1_weights, then passes those raw scores through squash(...) so each detector outputs a 0%–100% signal in hidden.',
    whyThisNotThat: {
      choice: 'One-line @ grid multiply + squash',
      insteadOf: 'Nested loops over every row and detector',
      reason:
        'The @ operator computes all 16 input-to-detector combinations at once at C speed and reads just like the math itself.',
    },
    mathSymbol: 'inputs (4×2) @ layer1_weights (2×4) → hidden (4×4)',
    mathExplainer:
      'Doing the exact same move one more time — guess = squash(hidden @ output_weights) — blends those 4 detector signals into our final 4 answers.',
    visualStage: 'forward',
    ramBlocks: [
      {
        addr: '0x5000',
        name: 'raw_scores',
        shape: '(4, 4)',
        dtype: 'float64',
        bytes: '128 B',
        accent: 'blue',
        revealAt: 0.3,
      },
      {
        addr: '0x5080',
        name: 'hidden',
        shape: '(4, 4)',
        dtype: 'float64',
        bytes: '128 B',
        accent: 'emerald',
        revealAt: 0.65,
      },
      {
        addr: '0x5100',
        name: 'guess',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'gold',
        revealAt: 0.9,
      },
    ],
  },
  {
    id: 'xor-7-loss',
    stepNumber: 7,
    shortLabel: 'Error',
    title: 'Measure How Wrong Our Guess Is',
    objective: 'Turn all 4 mistakes into one single error score we want to shrink to zero.',
    targetCode: 'error = np.mean((expected - guess) ** 2)',
    whatItDoes:
      'Subtracts our guess from the expected answer, squares each miss so negatives cannot cancel positives, and averages all 4 into one number called error.',
    whyThisNotThat: {
      choice: 'Average of squared misses',
      insteadOf: 'Plain average of (expected - guess)',
      reason:
        'If one guess is +0.5 too high and another is −0.5 too low, a plain average equals 0 and fools the network into thinking it is perfect. Squaring keeps every miss positive and penalizes big misses harder.',
    },
    mathSymbol: 'error = average((expected − guess)²)',
    mathExplainer:
      'Perfect guesses give error = 0.000. Random starting weights usually sit around 0.250 — training pushes this number down toward 0.',
    visualStage: 'loss',
    ramBlocks: [
      {
        addr: '0x6000',
        name: 'expected - guess',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'rose',
        revealAt: 0.4,
      },
      {
        addr: '0x6020',
        name: 'error',
        shape: '1 number',
        dtype: 'float64',
        bytes: '8 B',
        accent: 'rose',
        revealAt: 0.85,
      },
    ],
  },
  {
    id: 'xor-8-backprop',
    stepNumber: 8,
    shortLabel: 'Learn',
    title: 'Nudge Weights to Shrink the Error',
    objective: 'Adjust output_weights slightly in the direction that makes error smaller.',
    targetCode: 'output_weights -= step_size * (hidden.T @ error_signal)',
    whatItDoes:
      'Flips hidden sideways (.T) to line up how active each detector was with error_signal, scales that blame by step_size, and nudges output_weights (−=) to do better next round.',
    whyThisNotThat: {
      choice: 'Subtracting the blame (−= step_size * ...)',
      insteadOf: 'Adding it (+= step_size * ...)',
      reason:
        'The error slope points uphill toward bigger mistakes; subtracting walks downhill toward 0 error. Adding would push the network straight toward 100% wrong.',
    },
    mathSymbol: 'new weight = old weight − step_size × blame',
    mathExplainer:
      'If a hidden detector fired strongly when the guess was too high, its weight gets nudged down; if it helped get closer to expected, it gets boosted. Repeat for 1,000 rounds (epochs) and XOR is solved.',
    visualStage: 'backprop',
    ramBlocks: [
      {
        addr: '0x7000',
        name: 'error_signal',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'rose',
        revealAt: 0.3,
      },
      {
        addr: '0x7020',
        name: 'weight_nudge',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'gold',
        revealAt: 0.65,
      },
      {
        addr: '0x7040',
        name: 'output_weights',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'emerald',
        revealAt: 0.9,
      },
    ],
  },
];

