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
    title: 'Import NumPy C-Engine',
    objective: 'Load vectorized array operations under the standard alias np.',
    targetCode: 'import numpy as np',
    whatItDoes:
      'Loads NumPy into memory and binds it to the short alias np, unlocking contiguous C-backed ndarray buffers and fast BLAS matrix math.',
    whyThisNotThat: {
      choice: 'NumPy ndarrays via np',
      insteadOf: 'Plain Python nested lists',
      reason:
        'Python lists store scattered heap pointers that execute slowly in interpreter loops; NumPy packs numbers contiguously in RAM for 50–100x faster SIMD vector math.',
    },
    mathSymbol: 'ndarray ∈ ℝ^(m×n)',
    mathExplainer:
      'Every weight matrix, activation vector, and gradient tensor in our neural network lives as a dense contiguous real matrix.',
    visualStage: 'import',
    ramBlocks: [
      {
        addr: '0x1000',
        name: 'numpy.ndarray',
        shape: 'runtime',
        dtype: 'C-ABI',
        bytes: 'BLAS Ready',
        accent: 'blue',
        revealAt: 0.35,
      },
      {
        addr: '0x1040',
        name: 'np.linalg / exp',
        shape: 'ufunc',
        dtype: 'SIMD',
        bytes: 'Vectorized',
        accent: 'emerald',
        revealAt: 0.85,
      },
    ],
  },
  {
    id: 'xor-2-data',
    stepNumber: 2,
    shortLabel: 'XOR Data',
    title: 'Define the XOR Truth Table',
    objective: 'Pack all 4 binary input pairs into a single (4, 2) training matrix.',
    targetCode: 'X = np.array([[0,0],[0,1],[1,0],[1,1]])',
    whatItDoes:
      'Creates a 2D matrix X with 4 rows (samples) and 2 columns (features x₁, x₂) representing every possible pair of binary inputs.',
    whyThisNotThat: {
      choice: 'A single (4, 2) batch matrix X',
      insteadOf: 'Feeding 1 tuple at a time in a loop',
      reason:
        'Batching all 4 XOR examples into one matrix lets the network compute every prediction and average gradient simultaneously in one matrix multiply.',
    },
    mathSymbol: 'X ∈ {0, 1}^(4×2),  y = x₁ ⊕ x₂',
    mathExplainer:
      'XOR outputs 1 only when x₁ and x₂ differ. No single straight line can separate (0,1) and (1,0) from (0,0) and (1,1) — forcing us to use a hidden layer.',
    visualStage: 'data',
    ramBlocks: [
      {
        addr: '0x2000',
        name: 'X (inputs)',
        shape: '(4, 2)',
        dtype: 'int64',
        bytes: '64 B',
        accent: 'blue',
        revealAt: 0.25,
      },
      {
        addr: '0x2040',
        name: 'y (XOR labels)',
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
    shortLabel: 'Weights W1',
    title: 'Initialize Hidden Layer Weights',
    objective: 'Break symmetry by sampling 2→4 input-to-hidden weights randomly.',
    targetCode: 'W1 = np.random.randn(2, 4)',
    whatItDoes:
      'Allocates a 2×4 matrix of standard normal random weights connecting the 2 input features to 4 hidden neurons, giving each neuron a unique initial slope.',
    whyThisNotThat: {
      choice: 'Random Gaussian weights (randn)',
      insteadOf: 'np.zeros((2, 4))',
      reason:
        'If all weights start at zero, every hidden neuron computes the exact same output and receives the exact same gradient forever — symmetry never breaks.',
    },
    mathSymbol: 'W₁ ~ 𝒩(0, 1)^(2×4)',
    mathExplainer:
      'Each of the 4 columns in W₁ defines a linear boundary (line) in the 2D input plane; combining 4 lines lets the hidden layer carve out the XOR region.',
    visualStage: 'w1',
    ramBlocks: [
      {
        addr: '0x3000',
        name: 'W1',
        shape: '(2, 4)',
        dtype: 'float64',
        bytes: '64 B',
        accent: 'gold',
        revealAt: 0.35,
      },
      {
        addr: '0x3040',
        name: 'b1 (bias)',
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
    shortLabel: 'Weights W2',
    title: 'Initialize Output Layer Weights',
    objective: 'Wire the 4 hidden neurons into 1 final output score.',
    targetCode: 'W2 = np.random.randn(4, 1)',
    whatItDoes:
      'Creates a 4×1 column vector of random weights that blends the 4 hidden neuron activations into a single output logit.',
    whyThisNotThat: {
      choice: '4 hidden units → 1 output (4, 1)',
      insteadOf: 'Direct 2 → 1 perceptron (no hidden layer)',
      reason:
        'A 2→1 linear model can only draw one straight cut and caps at 75% accuracy on XOR; 4 hidden units fold space so the output layer can separate the two classes cleanly.',
    },
    mathSymbol: 'W₂ ~ 𝒩(0, 1)^(4×1)',
    mathExplainer:
      'Matching inner dimensions is mandatory for matrix multiplication: hidden activations (4×4) multiplied by W₂ (4×1) collapse cleanly to (4×1) predictions.',
    visualStage: 'w2',
    ramBlocks: [
      {
        addr: '0x3080',
        name: 'W2',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'gold',
        revealAt: 0.35,
      },
      {
        addr: '0x30A0',
        name: 'b2 (bias)',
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
    shortLabel: 'Sigmoid',
    title: 'Define Non-Linear Sigmoid Activation',
    objective: 'Squash any real logit z into a smooth probability between 0 and 1.',
    targetCode: 'def sigmoid(z): return 1 / (1 + np.exp(-z))',
    whatItDoes:
      'Defines a differentiable S-curve function applied element-wise to any NumPy array z, turning negative numbers toward 0 and positive numbers toward 1.',
    whyThisNotThat: {
      choice: 'Smooth non-linear sigmoid σ(z)',
      insteadOf: 'Linear identity or hard step function',
      reason:
        'Stacked linear layers collapse into one linear equation incapable of XOR, while a hard step has zero derivative; sigmoid bends space smoothly so gradients can flow.',
    },
    mathSymbol: 'σ(z) = 1 / (1 + e⁻ᶻ),   σ′(z) = σ(z)(1 − σ(z))',
    mathExplainer:
      'Sigmoid also has a gift for backprop: its derivative depends only on its own output a = σ(z), giving a(1 − a) with zero extra exponentiation.',
    visualStage: 'sigmoid',
    ramBlocks: [
      {
        addr: '0x4000',
        name: 'sigmoid(z)',
        shape: 'elementwise',
        dtype: 'float64',
        bytes: '0..1 map',
        accent: 'emerald',
        revealAt: 0.4,
      },
      {
        addr: '0x4020',
        name: 'd_sigmoid',
        shape: 'a * (1 - a)',
        dtype: 'float64',
        bytes: 'grad hook',
        accent: 'blue',
        revealAt: 0.9,
      },
    ],
  },
  {
    id: 'xor-6-forward',
    stepNumber: 6,
    shortLabel: 'Forward',
    title: 'Compute Hidden Layer Forward Pass',
    objective: 'Project X through W1, add bias b1, and bend with sigmoid.',
    targetCode: 'a1 = sigmoid(X @ W1 + b1)',
    whatItDoes:
      'Multiplies inputs X (4×2) by weights W1 (2×4) using the @ operator, broadcasts bias b1 (1×4) across all 4 rows, and applies sigmoid to produce hidden activations a1 (4×4).',
    whyThisNotThat: {
      choice: 'Matrix multiply operator @ with broadcasting',
      insteadOf: 'Nested Python for-loops over rows & neurons',
      reason:
        'Using @ delegates the entire dot-product grid to optimized C/BLAS routines and expresses the exact linear algebra equation in one readable line.',
    },
    mathSymbol: 'z₁ = X · W₁ + b₁  →  a₁ = σ(z₁)',
    mathExplainer:
      'Shape check: (4×2) @ (2×4) yields (4×4). Adding (1×4) broadcasts b₁ across every sample, giving 4 activated features per XOR input.',
    visualStage: 'forward',
    ramBlocks: [
      {
        addr: '0x5000',
        name: 'z1 = X@W1+b1',
        shape: '(4, 4)',
        dtype: 'float64',
        bytes: '128 B',
        accent: 'blue',
        revealAt: 0.3,
      },
      {
        addr: '0x5080',
        name: 'a1 (hidden)',
        shape: '(4, 4)',
        dtype: 'float64',
        bytes: '128 B',
        accent: 'emerald',
        revealAt: 0.65,
      },
      {
        addr: '0x5100',
        name: 'y_hat',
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
    shortLabel: 'Loss',
    title: 'Measure Error with Mean Squared Error',
    objective: 'Quantify how far the 4 predictions y_hat are from true labels y.',
    targetCode: 'loss = np.mean((y - y_hat) ** 2)',
    whatItDoes:
      'Computes the element-wise prediction error (y - y_hat), squares every residual so mistakes cannot cancel out, and averages them into a single scalar loss.',
    whyThisNotThat: {
      choice: 'Mean Squared Error (y − ŷ)²',
      insteadOf: 'Raw signed mean (y − ŷ)',
      reason:
        'Without squaring, a +0.5 error on one row and −0.5 on another would average to 0 and fool the optimizer; squaring keeps loss ≥ 0 and penalizes big misses quadratically.',
    },
    mathSymbol: 'ℒ = (1 / N) ∑ (yᵢ − ŷᵢ)²',
    mathExplainer:
      'MSE creates a smooth bowl-shaped loss surface whose derivative ∂ℒ/∂ŷ = (2/N)(ŷ − y) tells every weight both the direction and urgency to move.',
    visualStage: 'loss',
    ramBlocks: [
      {
        addr: '0x6000',
        name: 'residual (y-ŷ)',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'rose',
        revealAt: 0.4,
      },
      {
        addr: '0x6020',
        name: 'loss (MSE)',
        shape: 'scalar ()',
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
    shortLabel: 'Backprop',
    title: 'Update Weights via Gradient Descent',
    objective: 'Nudge W2 downhill along the negative chain-rule gradient.',
    targetCode: 'W2 -= lr * (a1.T @ d_out)',
    whatItDoes:
      'Transposes hidden activations a1 (4×4) and multiplies by output delta d_out (4×1) to get the exact gradient ∂ℒ/∂W2, then subtracts a learning-rate-scaled step.',
    whyThisNotThat: {
      choice: 'Subtracting gradient (−= lr * grad)',
      insteadOf: 'Adding gradient (+= lr * grad)',
      reason:
        'The gradient vector points uphill toward maximum loss; subtracting it walks downhill toward minimum error. Adding it would climb straight to 100% wrong predictions.',
    },
    mathSymbol: 'W₂ ← W₂ − η · (a₁ᵀ · δ_out)',
    mathExplainer:
      'Chain rule in action: a₁ᵀ (4×4) @ δ_out (4×1) aligns each hidden neuron’s activity with the output error, producing a (4×1) update matching W₂’s exact shape.',
    visualStage: 'backprop',
    ramBlocks: [
      {
        addr: '0x7000',
        name: 'd_out',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'rose',
        revealAt: 0.3,
      },
      {
        addr: '0x7020',
        name: 'grad_W2',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'gold',
        revealAt: 0.65,
      },
      {
        addr: '0x7040',
        name: 'W2 (updated)',
        shape: '(4, 1)',
        dtype: 'float64',
        bytes: '32 B',
        accent: 'emerald',
        revealAt: 0.9,
      },
    ],
  },
];
