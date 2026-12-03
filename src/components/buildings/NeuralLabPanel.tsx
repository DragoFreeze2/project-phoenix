import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  Code2,
  Cpu,
  Database,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  XOR_CURRICULUM_STEPS,
  computeXorDecisionGrid,
  createXorNetwork,
  forwardXor,
  trainXorEpochs,
  type NeuralRamBlock,
  type NeuralStepSpec,
  type XorForwardPass,
  type XorNetwork,
  type XorVisualStage,
} from '../../data/neuralLabData';
import {
  getPyodideStatus,
  runPythonNumpy,
  type PyodideStatus,
  type PyRunResult,
  type PyTensorInfo,
} from '../../services/pyodideRunner';
import type { NeuralLabState } from '../../types/phoenix';

export interface NeuralLabPanelProps {
  neural: NeuralLabState;
  onUpdateNeural: (updater: (prev: NeuralLabState) => NeuralLabState) => void;
}

const XOR_INPUT_PRESETS: ReadonlyArray<{ x: [number, number]; y: 0 | 1; label: string }> = [
  { x: [0, 0], y: 0, label: '[0, 0] → 0' },
  { x: [0, 1], y: 1, label: '[0, 1] → 1' },
  { x: [1, 0], y: 1, label: '[1, 0] → 1' },
  { x: [1, 1], y: 0, label: '[1, 1] → 0' },
];

const SANDBOX_PRESETS: ReadonlyArray<{ id: string; label: string; code: string }> = [
  {
    id: 'xor-1000',
    label: 'XOR 1000 Epochs',
    code: `import numpy as np

np.random.seed(42)

# XOR Truth Table: 4 binary input pairs -> 4 target labels
X = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], dtype=float)
y = np.array([[0], [1], [1], [0]], dtype=float)

# 2 -> 4 -> 1 neural network parameters
W1 = np.random.randn(2, 4) * 1.4
b1 = np.zeros((1, 4))
W2 = np.random.randn(4, 1) * 1.4
b2 = np.zeros((1, 1))

def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-np.clip(z, -40, 40)))

# Full-batch gradient descent training loop
lr = 1.5
for epoch in range(1000):
    a1 = sigmoid(X @ W1 + b1)
    y_hat = sigmoid(a1 @ W2 + b2)
    loss = float(np.mean((y - y_hat) ** 2))

    d_out = (2.0 / len(X)) * (y_hat - y) * y_hat * (1.0 - y_hat)
    d_hidden = (d_out @ W2.T) * a1 * (1.0 - a1)

    W2 -= lr * (a1.T @ d_out)
    b2 -= lr * np.sum(d_out, axis=0, keepdims=True)
    W1 -= lr * (X.T @ d_hidden)
    b1 -= lr * np.sum(d_hidden, axis=0, keepdims=True)

print(f"Loss: {loss:.4f}")
print("Predictions:", np.round(y_hat.ravel(), 3))
print("Targets:    ", y.ravel().astype(int))`,
  },
  {
    id: 'inspect-grads',
    label: 'Inspect W1 & Gradients',
    code: `import numpy as np

np.random.seed(42)
X = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], dtype=float)
y = np.array([[0], [1], [1], [0]], dtype=float)

W1 = np.random.randn(2, 4) * 1.4
b1 = np.zeros((1, 4))
W2 = np.random.randn(4, 1) * 1.4
b2 = np.zeros((1, 1))

def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-z))

# Forward + single-step backpropagation inspection
z1 = X @ W1 + b1
a1 = sigmoid(z1)
y_hat = sigmoid(a1 @ W2 + b2)
loss = float(np.mean((y - y_hat) ** 2))

d_out = (2.0 / len(X)) * (y_hat - y) * y_hat * (1.0 - y_hat)
grad_W2 = a1.T @ d_out
d_hidden = (d_out @ W2.T) * a1 * (1.0 - a1)
grad_W1 = X.T @ d_hidden

print("W1 shape:", W1.shape, "| nbytes:", W1.nbytes)
print("W1 weights:\\n", np.round(W1, 3))
print("grad_W1:\\n", np.round(grad_W1, 4))
print("grad_W2:", np.round(grad_W2.ravel(), 4))
print(f"Single-pass Loss: {loss:.4f}")`,
  },
  {
    id: 'relu-tanh',
    label: 'Try ReLU / Tanh',
    code: `import numpy as np

np.random.seed(7)
X = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], dtype=float)
y = np.array([[0], [1], [1], [0]], dtype=float)

W1 = np.random.randn(2, 4) * 1.2
b1 = np.zeros((1, 4))
W2 = np.random.randn(4, 1) * 1.2
b2 = np.zeros((1, 1))

def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-np.clip(z, -40, 40)))

# Swap np.tanh(z1) for np.maximum(0, z1) (ReLU) & compare!
lr = 0.6
for epoch in range(1000):
    z1 = X @ W1 + b1
    a1 = np.tanh(z1)
    y_hat = sigmoid(a1 @ W2 + b2)
    loss = float(np.mean((y - y_hat) ** 2))

    d_out = (2.0 / len(X)) * (y_hat - y) * y_hat * (1.0 - y_hat)
    d_hidden = (d_out @ W2.T) * (1.0 - a1 ** 2)

    W2 -= lr * (a1.T @ d_out)
    b2 -= lr * np.sum(d_out, axis=0, keepdims=True)
    W1 -= lr * (X.T @ d_hidden)
    b1 -= lr * np.sum(d_hidden, axis=0, keepdims=True)

print(f"Tanh Hidden Loss: {loss:.4f}")
print("Predictions:", np.round(y_hat.ravel(), 3))`,
  },
];

const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

const PALETTE = {
  canvas: '#090c12',
  elevated: '#101521',
  stage: '#0d121e',
  editor: '#090d16',
  hairline: 'rgba(255, 255, 255, 0.08)',
  hairlineStrong: 'rgba(255, 255, 255, 0.14)',
  ivory: '#f3f5f8',
  slate: '#94a3b8',
  dim: '#64748b',
  sapphire: '#3b82f6',
  sapphireSoft: 'rgba(59, 130, 246, 0.14)',
  sapphireBorder: 'rgba(59, 130, 246, 0.38)',
  amber: '#f59e0b',
  amberSoft: 'rgba(245, 158, 11, 0.14)',
  amberBorder: 'rgba(245, 158, 11, 0.38)',
  emerald: '#10b981',
  emeraldSoft: 'rgba(16, 185, 129, 0.14)',
  emeraldBorder: 'rgba(16, 185, 129, 0.38)',
  coral: '#f43f5e',
  coralSoft: 'rgba(244, 63, 94, 0.14)',
  coralBorder: 'rgba(244, 63, 94, 0.38)',
} as const;

const ACCENT_STYLES: Record<
  NeuralRamBlock['accent'],
  { color: string; bg: string; border: string }
> = {
  blue: { color: '#60a5fa', bg: PALETTE.sapphireSoft, border: PALETTE.sapphireBorder },
  gold: { color: '#fbbf24', bg: PALETTE.amberSoft, border: PALETTE.amberBorder },
  emerald: { color: '#34d399', bg: PALETTE.emeraldSoft, border: PALETTE.emeraldBorder },
  rose: { color: '#fb7185', bg: PALETTE.coralSoft, border: PALETTE.coralBorder },
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function formatSigned(value: number): string {
  const rounded = Math.abs(value) < 0.005 ? 0 : value;
  return rounded >= 0 ? `+${rounded.toFixed(2)}` : rounded.toFixed(2);
}

function getMatchedPrefixLength(typed: string, target: string): number {
  const maxLen = Math.min(typed.length, target.length);
  let i = 0;
  while (i < maxLen && typed[i] === target[i]) {
    i += 1;
  }
  return i;
}

function getNextCodeToken(target: string, fromIndex: number): string {
  if (fromIndex >= target.length) return '';
  const remaining = target.slice(fromIndex);
  const match = remaining.match(/^\s*\S+\s?/);
  if (match && match[0].length > 0) {
    return match[0];
  }
  return remaining.slice(0, Math.min(4, remaining.length));
}

function getCpuBadgeLabel(stage: XorVisualStage, progress: number): {
  label: string;
  active: boolean;
  tone: 'blue' | 'gold' | 'emerald' | 'rose';
} {
  if (progress <= 0) {
    return { label: 'CPU · IDLE', active: false, tone: 'blue' };
  }
  switch (stage) {
    case 'import':
      return {
        label: progress >= 0.85 ? 'CPU · NUMPY SIMD' : 'CPU · LOAD C-ABI',
        active: true,
        tone: 'blue',
      };
    case 'data':
      return { label: 'CPU · ALLOC TENSOR', active: true, tone: 'blue' };
    case 'w1':
    case 'w2':
      return { label: 'CPU · PRNG NORMAL', active: true, tone: 'gold' };
    case 'sigmoid':
      return { label: 'CPU · NUMPY SIMD', active: true, tone: 'emerald' };
    case 'forward':
      return { label: 'CPU · GEMM @', active: true, tone: 'blue' };
    case 'loss':
      return { label: 'CPU · MSE REDUCE', active: true, tone: 'rose' };
    case 'backprop':
      return { label: 'CPU · BACKPROP', active: true, tone: 'gold' };
  }
}

function interpolateProbColor(p: number): string {
  // Smooth blend from deep coral-obsidian (0) -> neutral slate (0.5) -> luminous sapphire (1)
  const clamped = clamp01(p);
  if (clamped < 0.5) {
    const t = clamped / 0.5; // 0 = coral, 1 = mid
    const r = Math.round(190 * (1 - t) + 28 * t);
    const g = Math.round(45 * (1 - t) + 36 * t);
    const b = Math.round(78 * (1 - t) + 54 * t);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const t = (clamped - 0.5) / 0.5; // 0 = mid, 1 = sapphire
  const r = Math.round(28 * (1 - t) + 37 * t);
  const g = Math.round(36 * (1 - t) + 122 * t);
  const b = Math.round(54 * (1 - t) + 245 * t);
  return `rgb(${r}, ${g}, ${b})`;
}

interface LiveMathParts {
  prefix: string;
  mid: string;
  result: string;
}

function buildLiveMathParts(
  step: NeuralStepSpec,
  net: XorNetwork,
  pass: XorForwardPass
): LiveMathParts {
  const [x1, x2] = pass.x;
  const w10 = net.w1[0][0];
  const w11 = net.w1[1][0];
  const b10 = net.b1[0];
  const z10 = pass.z1[0] ?? 0;
  const a10 = pass.a1[0] ?? 0;
  const w20 = net.w2[0];
  const w21 = net.w2[1];
  const z2 = pass.z2;
  const yHat = pass.yHat;
  const sampleMse = pass.error * pass.error;

  switch (step.visualStage) {
    case 'import':
      return {
        prefix: 'X(4×2) @ W₁(2×4)',
        mid: ' → H(4×4) @ W₂(4×1)',
        result: ` → ŷ(4×1) · ${net.epoch > 0 ? `trained ${net.epoch} ep` : 'SIMD ready'}`,
      };
    case 'data':
      return {
        prefix: `x = [${x1}, ${x2}]`,
        mid: ` → x₁ ⊕ x₂`,
        result: ` = ${pass.target}  (4 samples)`,
      };
    case 'w1':
      return {
        prefix: `z₁[0] = ${x1}·(${formatSigned(w10)}) + ${x2}·(${formatSigned(w11)})`,
        mid: ` + ${b10.toFixed(2)}`,
        result: ` = ${z10.toFixed(2)}`,
      };
    case 'w2':
      return {
        prefix: `z₂ = ${a10.toFixed(2)}·(${formatSigned(w20)}) + ${(pass.a1[1] ?? 0).toFixed(2)}·(${formatSigned(w21)}) + …`,
        mid: ` + ${net.b2.toFixed(2)}`,
        result: ` = ${z2.toFixed(2)}`,
      };
    case 'sigmoid': {
      const negZ = (-z10).toFixed(2);
      return {
        prefix: `σ(${z10.toFixed(2)}) = 1 / (1 + e^(${negZ}))`,
        mid: ` = ${a10.toFixed(3)}`,
        result: ` · σ′ = ${(a10 * (1 - a10)).toFixed(3)}`,
      };
    }
    case 'forward':
      return {
        prefix: `z₁[0]=${z10.toFixed(2)} → a₁[0]=${a10.toFixed(2)}`,
        mid: ` · z₂=${z2.toFixed(2)}`,
        result: ` → ŷ = ${yHat.toFixed(3)} (y=${pass.target})`,
      };
    case 'loss':
      return {
        prefix: `e² = (${pass.target} − ${yHat.toFixed(2)})²`,
        mid: ` = ${sampleMse.toFixed(4)}`,
        result: ` · Batch MSE = ${net.loss.toFixed(4)}`,
      };
    case 'backprop': {
      const dOut = 0.5 * (yHat - pass.target) * yHat * (1 - yHat);
      const deltaW20 = -1.2 * a10 * dOut;
      return {
        prefix: `δ_out = ${formatSigned(dOut)}`,
        mid: ` · ∇W₂[0] = ${formatSigned(a10 * dOut)}`,
        result: ` · ΔW₂[0] = ${formatSigned(deltaW20)}`,
      };
    }
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sigmoidScalar(z: number): number {
  if (z >= 0) {
    const ez = Math.exp(-z);
    return 1 / (1 + ez);
  }
  const ez = Math.exp(z);
  return ez / (1 + ez);
}

function computeXorMseFromWeights(
  w1: number[][],
  b1: number[],
  w2: number[],
  b2: number
): number {
  let sumSq = 0;
  for (const pt of XOR_INPUT_PRESETS) {
    const [x1, x2] = pt.x;
    let z2 = b2;
    for (let j = 0; j < 4; j += 1) {
      const z1 = x1 * w1[0][j] + x2 * w1[1][j] + b1[j];
      z2 += sigmoidScalar(z1) * w2[j];
    }
    const yHat = sigmoidScalar(z2);
    const diff = pt.y - yHat;
    sumSq += diff * diff;
  }
  return sumSq / XOR_INPUT_PRESETS.length;
}

function inferEpochsFromCode(code: string): number {
  const match = code.match(/range\(\s*(\d+)\s*\)/);
  if (match && match[1]) {
    const parsed = Number.parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 1;
}

function getPyStatusBadge(
  status: PyodideStatus,
  isRunning: boolean
): { label: string; color: string; bg: string; border: string; spinning: boolean } {
  if (status === 'loading-runtime') {
    return {
      label: 'Loading WebAssembly Python (~10MB, cached once)…',
      color: '#fcd34d',
      bg: PALETTE.amberSoft,
      border: PALETTE.amberBorder,
      spinning: true,
    };
  }
  if (status === 'loading-numpy') {
    return {
      label: 'Loading NumPy C-ABI (~10MB, cached once)…',
      color: '#fcd34d',
      bg: PALETTE.amberSoft,
      border: PALETTE.amberBorder,
      spinning: true,
    };
  }
  if (status === 'error') {
    return {
      label: 'WASM Load Error — Retry',
      color: '#fda4af',
      bg: PALETTE.coralSoft,
      border: PALETTE.coralBorder,
      spinning: false,
    };
  }
  if (isRunning) {
    return {
      label: 'Running CPython + NumPy…',
      color: '#93c5fd',
      bg: PALETTE.sapphireSoft,
      border: PALETTE.sapphireBorder,
      spinning: true,
    };
  }
  if (status === 'ready') {
    return {
      label: 'CPython + NumPy Ready',
      color: '#6ee7b7',
      bg: PALETTE.emeraldSoft,
      border: PALETTE.emeraldBorder,
      spinning: false,
    };
  }
  return {
    label: 'CPython + NumPy (lazy WASM ~10MB)',
    color: PALETTE.slate,
    bg: 'rgba(255, 255, 255, 0.03)',
    border: PALETTE.hairline,
    spinning: false,
  };
}

function buildGuidedAccumulatedPython(
  stepIdx: number,
  typedByStep: Record<string, string>
): string {
  const lines: string[] = [];
  const resolveStepLine = (idx: number): string => {
    const spec = XOR_CURRICULUM_STEPS[idx];
    const typedVal = (typedByStep[spec.id] ?? '').trim();
    return typedVal === spec.targetCode ? typedVal : spec.targetCode;
  };

  // Step 1: import numpy as np
  lines.push(resolveStepLine(0));
  lines.push('np.random.seed(42)');
  if (stepIdx === 0) {
    lines.push('print(f"CPython + NumPy {np.__version__} ready in WebAssembly")');
    return lines.join('\n');
  }

  // Step 2: XOR Data
  if (stepIdx >= 1) {
    lines.push(resolveStepLine(1));
    lines.push('y = np.array([[0],[1],[1],[0]])');
    if (stepIdx === 1) {
      lines.push('print("X shape:", X.shape, "| X.nbytes:", X.nbytes, "B")');
      lines.push('print("y shape:", y.shape, "| y.nbytes:", y.nbytes, "B")');
      return lines.join('\n');
    }
  }

  // Step 3: W1
  if (stepIdx >= 2) {
    lines.push(resolveStepLine(2));
    lines.push('b1 = np.zeros((1, 4))');
    if (stepIdx === 2) {
      lines.push('print("W1 shape:", W1.shape, "| W1.nbytes:", W1.nbytes, "B")');
      lines.push('print("W1[0]:", np.round(W1[0], 3))');
      return lines.join('\n');
    }
  }

  // Step 4: W2
  if (stepIdx >= 3) {
    lines.push(resolveStepLine(3));
    lines.push('b2 = np.zeros((1, 1))');
    if (stepIdx === 3) {
      lines.push('print("W2 shape:", W2.shape, "| W2.nbytes:", W2.nbytes, "B")');
      lines.push('print("W2:", np.round(W2.ravel(), 3))');
      return lines.join('\n');
    }
  }

  // Step 5: sigmoid
  if (stepIdx >= 4) {
    lines.push(resolveStepLine(4));
    if (stepIdx === 4) {
      lines.push('probe = np.array([-2.0, 0.0, 2.0])');
      lines.push('print("sigmoid([-2, 0, 2]):", np.round(sigmoid(probe), 4))');
      return lines.join('\n');
    }
  }

  // Step 6: forward pass
  if (stepIdx >= 5) {
    lines.push(resolveStepLine(5));
    lines.push('y_hat = sigmoid(a1 @ W2 + b2)');
    if (stepIdx === 5) {
      lines.push('print("a1 shape:", a1.shape, "| a1.nbytes:", a1.nbytes, "B")');
      lines.push('print("y_hat:", np.round(y_hat.ravel(), 4))');
      return lines.join('\n');
    }
  }

  // Step 7: loss
  if (stepIdx >= 6) {
    lines.push(resolveStepLine(6));
    if (stepIdx === 6) {
      lines.push('print("y_hat:", np.round(y_hat.ravel(), 4))');
      lines.push('print(f"MSE Loss: {loss:.4f}")');
      return lines.join('\n');
    }
  }

  // Step 8: backprop update
  if (stepIdx >= 7) {
    lines.push('lr = 1.2');
    lines.push('d_out = (2 / len(X)) * (y_hat - y) * y_hat * (1 - y_hat)');
    lines.push('W2_before = W2.copy()');
    lines.push(resolveStepLine(7));
    lines.push('print(f"Loss before update: {loss:.4f}")');
    lines.push('print("ΔW2:", np.round((W2 - W2_before).ravel(), 4))');
    lines.push('print("W2 updated:", np.round(W2.ravel(), 4))');
  }

  return lines.join('\n');
}

const INPUT_POS: ReadonlyArray<{ x: number; y: number; label: string }> = [
  { x: 54, y: 58, label: 'x₁' },
  { x: 54, y: 132, label: 'x₂' },
];

const HIDDEN_POS: ReadonlyArray<{ x: number; y: number; label: string }> = [
  { x: 180, y: 28, label: 'h₁' },
  { x: 180, y: 72, label: 'h₂' },
  { x: 180, y: 118, label: 'h₃' },
  { x: 180, y: 162, label: 'h₄' },
];

const OUTPUT_POS = { x: 306, y: 95, label: 'ŷ' };

interface SymbolKeyDef {
  id: string;
  label: string;
  insertText?: string;
  caretOffset?: number;
  action?: 'backspace';
  ariaLabel: string;
  tone?: 'default' | 'accent' | 'muted' | 'danger';
  sandboxOnly?: boolean;
}

const CODE_SYMBOL_KEYS: ReadonlyArray<SymbolKeyDef> = [
  { id: 'eq', label: '=', insertText: '=', ariaLabel: 'Insert equals sign' },
  { id: 'comma', label: ',', insertText: ',', ariaLabel: 'Insert comma' },
  { id: 'dot', label: '.', insertText: '.', ariaLabel: 'Insert period' },
  { id: 'lparen', label: '(', insertText: '(', ariaLabel: 'Insert left parenthesis' },
  { id: 'rparen', label: ')', insertText: ')', ariaLabel: 'Insert right parenthesis' },
  { id: 'lbracket', label: '[', insertText: '[', ariaLabel: 'Insert left bracket' },
  { id: 'rbracket', label: ']', insertText: ']', ariaLabel: 'Insert right bracket' },
  { id: 'colon', label: ':', insertText: ':', ariaLabel: 'Insert colon' },
  { id: 'underscore', label: '_', insertText: '_', ariaLabel: 'Insert underscore' },
  {
    id: 'at',
    label: '@',
    insertText: '@',
    ariaLabel: 'Insert matrix multiply operator @',
    tone: 'accent',
  },
  { id: 'minus', label: '-', insertText: '-', ariaLabel: 'Insert minus sign' },
  { id: 'plus', label: '+', insertText: '+', ariaLabel: 'Insert plus sign' },
  { id: 'mul', label: '*', insertText: '*', ariaLabel: 'Insert asterisk' },
  { id: 'div', label: '/', insertText: '/', ariaLabel: 'Insert slash' },
  { id: 'pow', label: '**', insertText: '**', ariaLabel: 'Insert power operator **' },
  {
    id: 'np',
    label: 'np.',
    insertText: 'np.',
    ariaLabel: 'Insert np. prefix',
    tone: 'accent',
  },
  {
    id: 'parens',
    label: '()',
    insertText: '()',
    caretOffset: 1,
    ariaLabel: 'Insert parentheses pair and place cursor inside',
    tone: 'accent',
  },
  {
    id: 'brackets',
    label: '[]',
    insertText: '[]',
    caretOffset: 1,
    ariaLabel: 'Insert square brackets pair and place cursor inside',
    tone: 'accent',
  },
  {
    id: 'spaces4',
    label: 'Spaces (4)',
    insertText: '    ',
    ariaLabel: 'Insert 4 spaces for indentation',
    tone: 'muted',
    sandboxOnly: true,
  },
  {
    id: 'backspace',
    label: '⌫',
    action: 'backspace',
    ariaLabel: 'Backspace one character',
    tone: 'danger',
  },
];

interface CodeSymbolBarProps {
  targetRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  value: string;
  onChange: (nextValue: string) => void;
  includeIndent?: boolean;
  ariaLabel?: string;
}

const CodeSymbolBar: React.FC<CodeSymbolBarProps> = ({
  targetRef,
  value,
  onChange,
  includeIndent = false,
  ariaLabel = 'Python and NumPy symbol bar',
}) => {
  const keys = useMemo(
    () => (includeIndent ? CODE_SYMBOL_KEYS : CODE_SYMBOL_KEYS.filter((k) => !k.sandboxOnly)),
    [includeIndent]
  );

  const handlePressKey = (keyDef: SymbolKeyDef) => {
    const target = targetRef.current;
    if (!target) return;

    const currentValue = target.value ?? value;
    const isFocused = document.activeElement === target;
    const rawStart = target.selectionStart;
    const rawEnd = target.selectionEnd;
    const start =
      rawStart !== null
        ? !isFocused && rawStart === 0 && rawEnd === 0 && !includeIndent && currentValue.length > 0
          ? currentValue.length
          : rawStart
        : currentValue.length;
    const end =
      rawEnd !== null
        ? !isFocused && rawStart === 0 && rawEnd === 0 && !includeIndent && currentValue.length > 0
          ? currentValue.length
          : rawEnd
        : start;

    let nextValue = currentValue;
    let nextCaret = start;

    if (keyDef.action === 'backspace') {
      if (start !== end) {
        nextValue = currentValue.slice(0, start) + currentValue.slice(end);
        nextCaret = start;
      } else if (start > 0) {
        nextValue = currentValue.slice(0, start - 1) + currentValue.slice(end);
        nextCaret = start - 1;
      }
    } else if (keyDef.insertText !== undefined) {
      const insert = keyDef.insertText;
      const offset = keyDef.caretOffset ?? insert.length;
      nextValue = currentValue.slice(0, start) + insert + currentValue.slice(end);
      nextCaret = start + offset;
    }

    target.focus({ preventScroll: true });
    if (nextValue !== currentValue) {
      onChange(nextValue);
    }

    window.requestAnimationFrame(() => {
      const el = targetRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      try {
        el.setSelectionRange(nextCaret, nextCaret);
      } catch {
        // Ignore if selection range is unavailable
      }
    });
  };

  return (
    <div
      role="toolbar"
      aria-label={ariaLabel}
      className="phoenix-symbol-bar"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        overflowX: 'auto',
        WebkitOverflowScrolling: 'touch',
        scrollbarWidth: 'thin',
        padding: '2px 0',
        minWidth: 0,
        maxWidth: '100%',
      }}
    >
      {keys.map((keyDef) => {
        const textColor =
          keyDef.tone === 'danger'
            ? '#fda4af'
            : keyDef.tone === 'accent'
              ? '#93c5fd'
              : keyDef.tone === 'muted'
                ? PALETTE.slate
                : PALETTE.ivory;

        return (
          <button
            key={keyDef.id}
            type="button"
            className="phoenix-symbol-key"
            aria-label={keyDef.ariaLabel}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handlePressKey(keyDef)}
            style={{
              minHeight: 44,
              minWidth: 40,
              flexShrink: 0,
              padding: keyDef.sandboxOnly ? '0 11px' : '0 10px',
              borderRadius: 9,
              background: '#141a29',
              border: '1px solid rgba(255, 255, 255, 0.10)',
              color: textColor,
              fontFamily: MONO_FONT,
              fontSize: keyDef.sandboxOnly ? 12 : 14,
              fontWeight: 600,
              lineHeight: 1,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              whiteSpace: 'nowrap',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            {keyDef.label}
          </button>
        );
      })}
    </div>
  );
};

export const NeuralLabPanel: React.FC<NeuralLabPanelProps> = ({ neural, onUpdateNeural }) => {
  const safeStepIdx = Math.max(
    0,
    Math.min(XOR_CURRICULUM_STEPS.length - 1, neural.currentStepIndex || 0)
  );
  const step = XOR_CURRICULUM_STEPS[safeStepIdx];

  const [labMode, setLabMode] = useState<'guided' | 'sandbox'>('guided');
  const [net, setNet] = useState<XorNetwork>(() => {
    const base = createXorNetwork(42);
    return neural.epochsTrained > 0 ? trainXorEpochs(base, neural.epochsTrained) : base;
  });
  const netRef = useRef<XorNetwork>(net);

  useEffect(() => {
    netRef.current = net;
  }, [net]);

  const [activeInputIdx, setActiveInputIdx] = useState<number>(1); // Default [0, 1] -> 1
  const [isAutoTyping, setIsAutoTyping] = useState<boolean>(false);
  const [isAutoTraining, setIsAutoTraining] = useState<boolean>(false);
  const [showPriorLines, setShowPriorLines] = useState<boolean>(false);

  // Pyodide CPython + NumPy runtime state
  const [pyStatus, setPyStatus] = useState<PyodideStatus>(() => getPyodideStatus());
  const [isRunningGuidedPy, setIsRunningGuidedPy] = useState<boolean>(false);
  const [guidedPyResult, setGuidedPyResult] = useState<PyRunResult | null>(null);

  const [activePresetId, setActivePresetId] = useState<string>(SANDBOX_PRESETS[0].id);
  const [sandboxCode, setSandboxCode] = useState<string>(SANDBOX_PRESETS[0].code);
  const [isRunningSandbox, setIsRunningSandbox] = useState<boolean>(false);
  const [sandboxResult, setSandboxResult] = useState<PyRunResult | null>(null);
  const [syncedFromPython, setSyncedFromPython] = useState<boolean>(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const sandboxTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isSandbox = labMode === 'sandbox';
  const typed = neural.typedByStep[step.id] ?? '';
  const matchedLen = getMatchedPrefixLength(typed, step.targetCode);
  const progress =
    step.targetCode.length > 0 ? clamp01(matchedLen / step.targetCode.length) : 0;
  const isStepExactMatch = typed.trim() === step.targetCode;
  const hasMismatch = typed.length > matchedLen;

  const activePreset = XOR_INPUT_PRESETS[activeInputIdx] ?? XOR_INPUT_PRESETS[1];
  const forwardPass = useMemo(
    () => forwardXor(net, activePreset.x[0], activePreset.x[1]),
    [net, activePreset]
  );

  const showDecisionBoundary =
    isSandbox || step.visualStage === 'loss' || step.visualStage === 'backprop' || net.epoch > 0;

  const decisionGrid = useMemo(
    () => (showDecisionBoundary ? computeXorDecisionGrid(net, 14) : []),
    [net, showDecisionBoundary]
  );

  const cpuBadge = isSandbox
    ? {
        label:
          pyStatus === 'ready'
            ? 'CPYTHON · NUMPY WASM'
            : pyStatus === 'loading-runtime' || pyStatus === 'loading-numpy'
              ? 'WASM · BOOTING'
              : 'CPYTHON · SANDBOX',
        active: pyStatus === 'ready' || syncedFromPython,
        tone: (pyStatus === 'error' ? 'rose' : syncedFromPython ? 'emerald' : 'blue') as
          | 'blue'
          | 'gold'
          | 'emerald'
          | 'rose',
      }
    : getCpuBadgeLabel(step.visualStage, progress);

  const liveMath = useMemo(
    () =>
      buildLiveMathParts(
        isSandbox ? XOR_CURRICULUM_STEPS[6] : step,
        net,
        forwardPass
      ),
    [isSandbox, step, net, forwardPass]
  );

  // Auto-Type character-by-character at 42ms/char with clean interval cleanup
  useEffect(() => {
    if (!isAutoTyping) return undefined;

    const timer = window.setInterval(() => {
      onUpdateNeural((prev) => {
        const idx = Math.max(
          0,
          Math.min(XOR_CURRICULUM_STEPS.length - 1, prev.currentStepIndex || 0)
        );
        const currentStep = XOR_CURRICULUM_STEPS[idx];
        const curTyped = prev.typedByStep[currentStep.id] ?? '';
        const curMatched = getMatchedPrefixLength(curTyped, currentStep.targetCode);

        // If user had a typo, snap back to clean prefix before continuing
        const cleanPrefix = currentStep.targetCode.slice(0, curMatched);
        if (cleanPrefix.length >= currentStep.targetCode.length) {
          setIsAutoTyping(false);
          const alreadyDone = prev.completedStepIds.includes(currentStep.id);
          return alreadyDone
            ? prev
            : {
                ...prev,
                completedStepIds: [...prev.completedStepIds, currentStep.id],
              };
        }

        const nextTyped = currentStep.targetCode.slice(0, cleanPrefix.length + 1);
        const finished = nextTyped.trim() === currentStep.targetCode;
        if (finished) {
          setIsAutoTyping(false);
        }

        const nextCompleted =
          finished && !prev.completedStepIds.includes(currentStep.id)
            ? [...prev.completedStepIds, currentStep.id]
            : prev.completedStepIds;

        return {
          ...prev,
          typedByStep: {
            ...prev.typedByStep,
            [currentStep.id]: nextTyped,
          },
          completedStepIds: nextCompleted,
        };
      });
    }, 42);

    return () => {
      window.clearInterval(timer);
    };
  }, [isAutoTyping, onUpdateNeural]);

  // Auto-Train 25 epochs/tick up to 1,000 epochs so decision boundary curves live
  useEffect(() => {
    if (!isAutoTraining) return undefined;

    const timer = window.setInterval(() => {
      const current = netRef.current;
      if (current.epoch >= 1000) {
        setIsAutoTraining(false);
        return;
      }
      const nextStepEpochs = Math.min(25, 1000 - current.epoch);
      const nextNet = trainXorEpochs(current, nextStepEpochs, 1.2);
      netRef.current = nextNet;
      setNet(nextNet);
      onUpdateNeural((prev) => ({
        ...prev,
        epochsTrained: nextNet.epoch,
      }));
      if (nextNet.epoch >= 1000) {
        setIsAutoTraining(false);
      }
    }, 65);

    return () => {
      window.clearInterval(timer);
    };
  }, [isAutoTraining, onUpdateNeural]);

  const handleSelectStep = (idx: number) => {
    setIsAutoTyping(false);
    onUpdateNeural((prev) => ({
      ...prev,
      currentStepIndex: idx,
    }));
  };

  const handleCodeChange = (nextValue: string) => {
    setIsAutoTyping(false);
    onUpdateNeural((prev) => {
      const isComplete = nextValue.trim() === step.targetCode;
      const nextCompleted =
        isComplete && !prev.completedStepIds.includes(step.id)
          ? [...prev.completedStepIds, step.id]
          : prev.completedStepIds;

      return {
        ...prev,
        typedByStep: {
          ...prev.typedByStep,
          [step.id]: nextValue,
        },
        completedStepIds: nextCompleted,
      };
    });
  };

  const handleInsertToken = () => {
    setIsAutoTyping(false);
    const cleanPrefix = step.targetCode.slice(0, matchedLen);
    const token = getNextCodeToken(step.targetCode, matchedLen);
    if (!token) return;
    const nextTyped = cleanPrefix + token;
    handleCodeChange(nextTyped);
    inputRef.current?.focus();
  };

  const handleClearStep = () => {
    setIsAutoTyping(false);
    onUpdateNeural((prev) => ({
      ...prev,
      typedByStep: {
        ...prev.typedByStep,
        [step.id]: '',
      },
    }));
    inputRef.current?.focus();
  };

  const handleToggleAutoType = () => {
    if (isStepExactMatch) {
      // Restart from 0 to watch the animation replay
      onUpdateNeural((prev) => ({
        ...prev,
        typedByStep: {
          ...prev.typedByStep,
          [step.id]: '',
        },
      }));
      setIsAutoTyping(true);
      return;
    }
    setIsAutoTyping((prev) => !prev);
  };

  const handleNextStep = () => {
    setIsAutoTyping(false);
    const nextIdx = Math.min(XOR_CURRICULUM_STEPS.length - 1, safeStepIdx + 1);
    onUpdateNeural((prev) => ({
      ...prev,
      currentStepIndex: nextIdx,
    }));
  };

  const handleTrainBatch = (epochs: number) => {
    setIsAutoTraining(false);
    setSyncedFromPython(false);
    const nextNet = trainXorEpochs(netRef.current, epochs, 1.2);
    netRef.current = nextNet;
    setNet(nextNet);
    onUpdateNeural((prev) => ({
      ...prev,
      epochsTrained: nextNet.epoch,
    }));
  };

  const handleResetNetwork = () => {
    setIsAutoTraining(false);
    setSyncedFromPython(false);
    const fresh = createXorNetwork(42);
    netRef.current = fresh;
    setNet(fresh);
    onUpdateNeural((prev) => ({
      ...prev,
      epochsTrained: 0,
    }));
  };

  const handleRunGuidedPython = async () => {
    if (isRunningGuidedPy || isRunningSandbox) return;
    setIsRunningGuidedPy(true);
    try {
      const code = buildGuidedAccumulatedPython(safeStepIdx, neural.typedByStep);
      const res = await runPythonNumpy(code, setPyStatus);
      setGuidedPyResult(res);
    } finally {
      setIsRunningGuidedPy(false);
    }
  };

  const handleRunSandboxPython = async () => {
    if (isRunningSandbox || isRunningGuidedPy) return;
    setIsRunningSandbox(true);
    try {
      const res = await runPythonNumpy(sandboxCode, setPyStatus);
      setSandboxResult(res);

      const ew = res.extractedWeights;
      if (ew?.w1 && ew.w1.length === 2 && ew.w2 && ew.w2.length === 4) {
        const nextW1 = ew.w1.map((row) => row.slice());
        const nextB1 = ew.b1 && ew.b1.length === 4 ? ew.b1.slice() : [0, 0, 0, 0];
        const nextW2 = ew.w2.slice();
        const nextB2 = typeof ew.b2 === 'number' ? ew.b2 : 0;
        const nextLoss =
          typeof ew.loss === 'number'
            ? ew.loss
            : computeXorMseFromWeights(nextW1, nextB1, nextW2, nextB2);
        const nextEpoch = inferEpochsFromCode(sandboxCode);
        setIsAutoTraining(false);
        setSyncedFromPython(true);
        setNet((prev) => {
          const nextHistory = [...prev.lossHistory, nextLoss].slice(-80);
          const updated: XorNetwork = {
            w1: nextW1,
            b1: nextB1,
            w2: nextW2,
            b2: nextB2,
            epoch: nextEpoch,
            loss: nextLoss,
            lossHistory: nextHistory,
          };
          netRef.current = updated;
          return updated;
        });
      }
    } finally {
      setIsRunningSandbox(false);
    }
  };

  const handleSelectSandboxPreset = (presetId: string) => {
    const found = SANDBOX_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(found.id);
    setSandboxCode(found.code);
  };

  const handleResetSandboxCode = () => {
    const found =
      SANDBOX_PRESETS.find((p) => p.id === activePresetId) ?? SANDBOX_PRESETS[0];
    setSandboxCode(found.code);
  };

  const priorSteps = XOR_CURRICULUM_STEPS.slice(0, safeStepIdx);
  const visiblePriorSteps = showPriorLines ? priorSteps : priorSteps.slice(-2);

  // Sparkline geometry for MSE loss history
  const sparkPath = useMemo(() => {
    const pts = net.lossHistory;
    if (pts.length === 0) return '';
    const w = 110;
    const h = 28;
    const maxLoss = Math.max(0.32, ...pts);
    return pts
      .map((val, idx) => {
        const px = pts.length === 1 ? w : (idx / (pts.length - 1)) * w;
        const py = h - 3 - clamp01(val / maxLoss) * (h - 6);
        return `${idx === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ');
  }, [net.lossHistory]);

  const cpuToneStyle = ACCENT_STYLES[cpuBadge.tone];
  const isTrainerHighlighted = safeStepIdx >= 5;

  // Stage-specific visual intensities (in Sandbox mode, keep full network & decision boundary live!)
  const stage: XorVisualStage = isSandbox ? 'loss' : step.visualStage;
  const stageProgress = isSandbox ? 1 : progress;
  const blueprintOpacity = stage === 'import' ? 0.22 + 0.72 * stageProgress : 1;
  const inputLit =
    stage === 'import'
      ? stageProgress * 0.45
      : stage === 'data'
        ? clamp01(stageProgress * 1.3)
        : 1;
  const w1BaseVisible =
    stage === 'import' || stage === 'data'
      ? 0
      : stage === 'w1'
        ? -1 // Progressive per-edge
        : 1;
  const w2BaseVisible =
    stage === 'import' || stage === 'data' || stage === 'w1'
      ? 0
      : stage === 'w2'
        ? -1 // Progressive per-edge
        : 1;

  const forwardPhaseW1 =
    stage === 'forward' && stageProgress > 0 ? clamp01(stageProgress / 0.55) : 0;
  const forwardPhaseW2 =
    stage === 'forward' && stageProgress > 0.42
      ? clamp01((stageProgress - 0.42) / 0.58)
      : 0;

  const backpropPhaseW2 =
    stage === 'backprop' && stageProgress > 0 ? clamp01(stageProgress / 0.52) : 0;
  const backpropPhaseW1 =
    stage === 'backprop' && stageProgress > 0.45
      ? clamp01((stageProgress - 0.45) / 0.55)
      : 0;

  const pyStatusBadge = getPyStatusBadge(
    pyStatus,
    isRunningGuidedPy || isRunningSandbox
  );
  const sandboxRamTotalBytes = useMemo(
    () => (sandboxResult?.tensors ?? []).reduce((sum, t) => sum + t.bytes, 0),
    [sandboxResult]
  );
  const guidedRamTotalBytes = useMemo(
    () => (guidedPyResult?.tensors ?? []).reduce((sum, t) => sum + t.bytes, 0),
    [guidedPyResult]
  );

  return (
    <div
      style={{
        background: PALETTE.canvas,
        color: PALETTE.ivory,
        borderRadius: 18,
        border: `1px solid ${PALETTE.hairline}`,
        padding: '14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        overflowX: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      {/* 0. SLEEK 2-MODE SEGMENTED TOGGLE */}
      <div
        role="tablist"
        aria-label="Neural Lab mode"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 6,
          padding: 4,
          borderRadius: 12,
          background: PALETTE.elevated,
          border: `1px solid ${PALETTE.hairline}`,
          minWidth: 0,
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={!isSandbox}
          onClick={() => setLabMode('guided')}
          style={{
            minHeight: 44,
            minWidth: 0,
            padding: '0 10px',
            borderRadius: 9,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
            fontSize: 13,
            fontWeight: !isSandbox ? 700 : 500,
            color: !isSandbox ? '#eff6ff' : PALETTE.slate,
            background: !isSandbox ? PALETTE.sapphireSoft : 'transparent',
            border: `1px solid ${!isSandbox ? PALETTE.sapphireBorder : 'transparent'}`,
            transition: 'all 140ms ease',
            whiteSpace: 'nowrap',
          }}
        >
          <BookOpen size={15} aria-hidden="true" />
          <span>Guided Steps</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={isSandbox}
          onClick={() => setLabMode('sandbox')}
          style={{
            minHeight: 44,
            minWidth: 0,
            padding: '0 10px',
            borderRadius: 9,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
            fontSize: 13,
            fontWeight: isSandbox ? 700 : 500,
            color: isSandbox ? '#ecfdf5' : PALETTE.slate,
            background: isSandbox ? PALETTE.emeraldSoft : 'transparent',
            border: `1px solid ${isSandbox ? PALETTE.emeraldBorder : 'transparent'}`,
            transition: 'all 140ms ease',
            whiteSpace: 'nowrap',
          }}
        >
          <Code2 size={15} aria-hidden="true" />
          <span>Python Sandbox</span>
        </button>
      </div>

      {/* 1. TOP HEADER (Guided Steps Navigator OR Python Sandbox Header) */}
      {!isSandbox ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              minWidth: 0,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  color: '#60a5fa',
                  fontFamily: MONO_FONT,
                }}
              >
                Build an XOR Neural Network in NumPy · Step {step.stepNumber}/8
              </div>
              <h2
                style={{
                  margin: '3px 0 0',
                  fontSize: 17,
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: PALETTE.ivory,
                  lineHeight: 1.25,
                }}
              >
                {step.title}
              </h2>
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 10px',
                borderRadius: 999,
                background: PALETTE.elevated,
                border: `1px solid ${PALETTE.hairline}`,
                fontSize: 12,
                fontFamily: MONO_FONT,
                color: PALETTE.slate,
                flexShrink: 0,
              }}
            >
              <span style={{ color: PALETTE.emerald, fontWeight: 700 }}>
                {neural.completedStepIds.length}
              </span>
              <span>/ 8 built</span>
            </div>
          </div>

          <p
            style={{
              margin: 0,
              fontSize: 13,
              lineHeight: 1.45,
              color: PALETTE.slate,
            }}
          >
            {step.objective}
          </p>

          {/* Horizontal Scrollable Step Pill Strip */}
          <div
            role="tablist"
            aria-label="XOR curriculum steps"
            style={{
              display: 'flex',
              gap: 6,
              overflowX: 'auto',
              paddingBottom: 2,
              scrollbarWidth: 'thin',
              minWidth: 0,
            }}
          >
            {XOR_CURRICULUM_STEPS.map((s, idx) => {
              const isActive = idx === safeStepIdx;
              const isCompleted = neural.completedStepIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectStep(idx)}
                  style={{
                    minHeight: 44,
                    minWidth: 0,
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '0 12px',
                    borderRadius: 11,
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: isActive ? 600 : 500,
                    fontFamily: MONO_FONT,
                    color: isActive
                      ? '#eff6ff'
                      : isCompleted
                        ? '#a7f3d0'
                        : PALETTE.slate,
                    background: isActive
                      ? PALETTE.sapphireSoft
                      : isCompleted
                        ? 'rgba(16, 185, 129, 0.08)'
                        : PALETTE.elevated,
                    border: `1px solid ${
                      isActive
                        ? PALETTE.sapphire
                        : isCompleted
                          ? PALETTE.emeraldBorder
                          : PALETTE.hairline
                    }`,
                    transition: 'border-color 140ms ease, background 140ms ease',
                  }}
                >
                  {isCompleted ? (
                    <Check size={13} color={PALETTE.emerald} aria-hidden="true" />
                  ) : (
                    <span
                      style={{
                        color: isActive ? '#60a5fa' : PALETTE.dim,
                        fontWeight: 700,
                      }}
                    >
                      {s.stepNumber}
                    </span>
                  )}
                  <span>{s.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              minWidth: 0,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  color: '#34d399',
                  fontFamily: MONO_FONT,
                }}
              >
                Real CPython 3.12 + NumPy · Pyodide WebAssembly
              </div>
              <h2
                style={{
                  margin: '3px 0 0',
                  fontSize: 17,
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: PALETTE.ivory,
                  lineHeight: 1.25,
                }}
              >
                Live Python + NumPy Neural Sandbox
              </h2>
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 10px',
                borderRadius: 999,
                background: pyStatusBadge.bg,
                border: `1px solid ${pyStatusBadge.border}`,
                fontSize: 11.5,
                fontFamily: MONO_FONT,
                color: pyStatusBadge.color,
                maxWidth: '100%',
              }}
            >
              {pyStatusBadge.spinning && (
                <Loader2
                  size={12}
                  aria-hidden="true"
                  style={{ animation: 'phoenix-spin 1s linear infinite', flexShrink: 0 }}
                />
              )}
              <span>{pyStatusBadge.label}</span>
            </div>
          </div>

          <p
            style={{
              margin: 0,
              fontSize: 13,
              lineHeight: 1.45,
              color: PALETTE.slate,
            }}
          >
            Edit real NumPy code below and run it directly in your browser via WebAssembly. Any{' '}
            <code style={{ fontFamily: MONO_FONT, color: '#93c5fd' }}>W1</code> (2×4) &amp;{' '}
            <code style={{ fontFamily: MONO_FONT, color: '#93c5fd' }}>W2</code> (4×1) arrays sync
            straight into the live Neural X-Ray &amp; Decision Boundary.
          </p>
        </div>
      )}

      {/* 2. THE UNIFIED 3-IN-1 LIVE X-RAY STAGE */}
      <section
        aria-label="Live Neural X-Ray Stage"
        style={{
          background: PALETTE.stage,
          border: `1px solid ${PALETTE.hairlineStrong}`,
          borderRadius: 16,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
        }}
      >
        {/* A) Top Integrated Bar — Computer & Memory (RAM) */}
        <div
          style={{
            padding: '10px 12px',
            borderBottom: `1px solid ${PALETTE.hairline}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
            background: 'rgba(255, 255, 255, 0.015)',
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 9px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 700,
              fontFamily: MONO_FONT,
              letterSpacing: '0.03em',
              color: cpuBadge.active ? cpuToneStyle.color : PALETTE.dim,
              background: cpuBadge.active ? cpuToneStyle.bg : 'rgba(255,255,255,0.03)',
              border: `1px solid ${cpuBadge.active ? cpuToneStyle.border : PALETTE.hairline}`,
              flexShrink: 0,
            }}
          >
            <Cpu size={12} aria-hidden="true" />
            <span>{cpuBadge.label}</span>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              flex: 1,
              minWidth: 0,
            }}
          >
            {isSandbox && sandboxResult && sandboxResult.tensors.length > 0
              ? sandboxResult.tensors.slice(0, 5).map((tensor: PyTensorInfo) => (
                  <div
                    key={`stage-ram-${tensor.name}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 8px',
                      borderRadius: 8,
                      fontSize: 11,
                      fontFamily: MONO_FONT,
                      background: PALETTE.emeraldSoft,
                      border: `1px solid ${PALETTE.emeraldBorder}`,
                      color: PALETTE.ivory,
                      maxWidth: '100%',
                      minWidth: 0,
                    }}
                  >
                    <span style={{ color: '#34d399', fontWeight: 700 }}>{tensor.name}</span>
                    <span style={{ color: PALETTE.slate }}>{tensor.shape}</span>
                    <span style={{ color: '#6ee7b7', fontSize: 10.5 }}>
                      {formatBytes(tensor.bytes)}
                    </span>
                  </div>
                ))
              : step.ramBlocks.map((block) => {
                  const allocated = stageProgress >= block.revealAt;
                  const tone = ACCENT_STYLES[block.accent];
                  return (
                    <div
                      key={`${step.id}-${block.addr}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '4px 8px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontFamily: MONO_FONT,
                        background: allocated ? tone.bg : 'rgba(255, 255, 255, 0.02)',
                        border: `1px solid ${allocated ? tone.border : PALETTE.hairline}`,
                        color: allocated ? PALETTE.ivory : PALETTE.dim,
                        opacity: allocated ? 1 : 0.6,
                        transition: 'all 180ms ease',
                        maxWidth: '100%',
                        minWidth: 0,
                      }}
                    >
                      <span style={{ color: allocated ? tone.color : PALETTE.dim, fontWeight: 700 }}>
                        {block.addr}
                      </span>
                      <span style={{ fontWeight: 600 }}>{block.name}</span>
                      <span style={{ color: PALETTE.slate }}>{block.shape}</span>
                      <span
                        style={{
                          color: allocated ? tone.color : PALETTE.dim,
                          fontSize: 10.5,
                        }}
                      >
                        {allocated ? block.bytes : 'unalloc'}
                      </span>
                    </div>
                  );
                })}
          </div>
        </div>

        {/* B) Center Stage — Interactive Neural Network SVG (2 -> 4 -> 1) + 2D XOR Decision Boundary */}
        <div
          style={{
            padding: '12px 12px 10px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            minWidth: 0,
          }}
        >
          {/* Neural Network SVG */}
          <div
            style={{
              flex: '1 1 280px',
              minWidth: 0,
              maxWidth: showDecisionBoundary ? 420 : 520,
            }}
          >
            <svg
              viewBox="0 0 360 190"
              role="img"
              aria-label="2-4-1 XOR neural network live architecture"
              style={{
                width: '100%',
                height: 'auto',
                display: 'block',
              }}
            >
              {/* Subtle column layer headers */}
              <text
                x="54"
                y="14"
                textAnchor="middle"
                fill={PALETTE.dim}
                fontSize="9"
                fontFamily={MONO_FONT}
              >
                INPUT (2)
              </text>
              <text
                x="180"
                y="12"
                textAnchor="middle"
                fill={PALETTE.dim}
                fontSize="9"
                fontFamily={MONO_FONT}
              >
                HIDDEN · σ (4)
              </text>
              <text
                x="306"
                y="14"
                textAnchor="middle"
                fill={PALETTE.dim}
                fontSize="9"
                fontFamily={MONO_FONT}
              >
                OUTPUT (1)
              </text>

              {/* W1 Synapses (2 x 4 = 8 edges) */}
              {INPUT_POS.map((inNode, i) =>
                HIDDEN_POS.map((hidNode, j) => {
                  const edgeIdx = i * 4 + j;
                  const weight = net.w1[i][j];
                  const reveal =
                    w1BaseVisible === 1
                      ? 1
                      : w1BaseVisible === 0
                        ? 0
                        : clamp01((stageProgress * 8 - edgeIdx) * 1.45);
                  const isPositive = weight >= 0;
                  const strokeColor = isPositive ? PALETTE.sapphire : PALETTE.coral;
                  const strokeW = 1 + Math.min(2.6, Math.abs(weight) * 0.78);

                  const pulseFwdX =
                    inNode.x + (hidNode.x - inNode.x) * forwardPhaseW1;
                  const pulseFwdY =
                    inNode.y + (hidNode.y - inNode.y) * forwardPhaseW1;

                  const pulseBackX =
                    hidNode.x + (inNode.x - hidNode.x) * backpropPhaseW1;
                  const pulseBackY =
                    hidNode.y + (inNode.y - hidNode.y) * backpropPhaseW1;

                  return (
                    <g key={`w1-${i}-${j}`}>
                      {/* Blueprint guide line */}
                      <line
                        x1={inNode.x + 17}
                        y1={inNode.y}
                        x2={hidNode.x - 16}
                        y2={hidNode.y}
                        stroke="rgba(148, 163, 184, 0.16)"
                        strokeWidth={1}
                        strokeDasharray="3 3"
                        opacity={blueprintOpacity}
                      />

                      {/* Real signed weight line */}
                      {reveal > 0 && (
                        <line
                          x1={inNode.x + 17}
                          y1={inNode.y}
                          x2={hidNode.x - 16}
                          y2={hidNode.y}
                          stroke={strokeColor}
                          strokeWidth={strokeW}
                          strokeLinecap="round"
                          opacity={0.22 + 0.65 * reveal}
                        />
                      )}

                      {/* Forward sapphire signal pulse */}
                      {stage === 'forward' && stageProgress > 0 && forwardPhaseW1 < 1 && (
                        <circle
                          cx={pulseFwdX}
                          cy={pulseFwdY}
                          r={3.2}
                          fill="#60a5fa"
                          opacity={0.95}
                        />
                      )}

                      {/* Backprop amber-gold gradient pulse (travels right -> left) */}
                      {stage === 'backprop' && stageProgress > 0.45 && (
                        <circle
                          cx={pulseBackX}
                          cy={pulseBackY}
                          r={3.2}
                          fill={PALETTE.amber}
                          opacity={backpropPhaseW1 < 1 ? 0.95 : 0.45}
                        />
                      )}
                    </g>
                  );
                })
              )}

              {/* W2 Synapses (4 x 1 = 4 edges) */}
              {HIDDEN_POS.map((hidNode, j) => {
                const weight = net.w2[j];
                const reveal =
                  w2BaseVisible === 1
                    ? 1
                    : w2BaseVisible === 0
                      ? 0
                      : clamp01((stageProgress * 4 - j) * 1.4);
                const isPositive = weight >= 0;
                const strokeColor = isPositive ? PALETTE.sapphire : PALETTE.coral;
                const strokeW = 1.1 + Math.min(2.8, Math.abs(weight) * 0.82);

                const pulseFwdX =
                  hidNode.x + (OUTPUT_POS.x - hidNode.x) * forwardPhaseW2;
                const pulseFwdY =
                  hidNode.y + (OUTPUT_POS.y - hidNode.y) * forwardPhaseW2;

                const pulseBackX =
                  OUTPUT_POS.x + (hidNode.x - OUTPUT_POS.x) * backpropPhaseW2;
                const pulseBackY =
                  OUTPUT_POS.y + (hidNode.y - OUTPUT_POS.y) * backpropPhaseW2;

                return (
                  <g key={`w2-${j}`}>
                    <line
                      x1={hidNode.x + 16}
                      y1={hidNode.y}
                      x2={OUTPUT_POS.x - 19}
                      y2={OUTPUT_POS.y}
                      stroke="rgba(148, 163, 184, 0.16)"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                      opacity={blueprintOpacity}
                    />
                    {reveal > 0 && (
                      <line
                        x1={hidNode.x + 16}
                        y1={hidNode.y}
                        x2={OUTPUT_POS.x - 19}
                        y2={OUTPUT_POS.y}
                        stroke={strokeColor}
                        strokeWidth={strokeW}
                        strokeLinecap="round"
                        opacity={0.28 + 0.65 * reveal}
                      />
                    )}
                    {stage === 'forward' && stageProgress > 0.42 && forwardPhaseW2 < 1 && (
                      <circle
                        cx={pulseFwdX}
                        cy={pulseFwdY}
                        r={3.5}
                        fill="#60a5fa"
                        opacity={0.95}
                      />
                    )}
                    {stage === 'backprop' && stageProgress > 0 && (
                      <circle
                        cx={pulseBackX}
                        cy={pulseBackY}
                        r={3.5}
                        fill={PALETTE.amber}
                        opacity={backpropPhaseW2 < 1 ? 0.95 : 0.45}
                      />
                    )}
                  </g>
                );
              })}

              {/* Input Neurons (x1, x2) */}
              {INPUT_POS.map((node, i) => {
                const val = activePreset.x[i];
                const isHigh = val === 1;
                const showValue =
                  stage === 'import'
                    ? false
                    : stage === 'data'
                      ? stageProgress >= (i === 0 ? 0.2 : 0.5)
                      : true;
                return (
                  <g key={node.label} opacity={stage === 'import' ? blueprintOpacity : 1}>
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={17}
                      fill={
                        showValue && isHigh
                          ? 'rgba(59, 130, 246, 0.22)'
                          : PALETTE.elevated
                      }
                      stroke={
                        showValue && isHigh
                          ? PALETTE.sapphire
                          : inputLit > 0.4
                            ? 'rgba(148, 163, 184, 0.55)'
                            : 'rgba(148, 163, 184, 0.25)'
                      }
                      strokeWidth={showValue && isHigh ? 2 : 1.3}
                      strokeDasharray={stage === 'import' ? '3 2' : undefined}
                    />
                    <text
                      x={node.x}
                      y={showValue ? node.y - 2 : node.y + 4}
                      textAnchor="middle"
                      fill={PALETTE.ivory}
                      fontSize="10.5"
                      fontWeight="700"
                      fontFamily={MONO_FONT}
                    >
                      {node.label}
                    </text>
                    {showValue && (
                      <text
                        x={node.x}
                        y={node.y + 10}
                        textAnchor="middle"
                        fill={isHigh ? '#93c5fd' : PALETTE.slate}
                        fontSize="10"
                        fontWeight="700"
                        fontFamily={MONO_FONT}
                      >
                        {val}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Hidden Neurons (h1..h4) */}
              {HIDDEN_POS.map((node, j) => {
                const act = forwardPass.a1[j] ?? 0.5;
                const sigmoidReveal =
                  stage === 'sigmoid'
                    ? clamp01((stageProgress * 4 - j * 0.65) * 1.4)
                    : stage === 'forward' || stage === 'loss' || stage === 'backprop'
                      ? 1
                      : 0;
                const activeForward =
                  stage === 'forward' ? clamp01((stageProgress - 0.25) * 2) : 1;
                const showAct =
                  (stage === 'sigmoid' && sigmoidReveal > 0.4) ||
                  (stage === 'forward' && stageProgress >= 0.45) ||
                  stage === 'loss' ||
                  stage === 'backprop';

                const ringColor =
                  stage === 'backprop' && stageProgress > 0.35
                    ? PALETTE.amber
                    : sigmoidReveal > 0.2
                      ? PALETTE.emerald
                      : 'rgba(148, 163, 184, 0.32)';

                return (
                  <g key={node.label} opacity={stage === 'import' ? blueprintOpacity : 1}>
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={16}
                      fill={
                        showAct
                          ? `rgba(16, 185, 129, ${(0.08 + act * 0.24 * activeForward).toFixed(2)})`
                          : PALETTE.elevated
                      }
                      stroke={ringColor}
                      strokeWidth={sigmoidReveal > 0.2 ? 1.8 : 1.2}
                      strokeDasharray={stage === 'import' ? '3 2' : undefined}
                    />
                    {/* Mini S-curve overlay on sigmoid stage */}
                    {stage === 'sigmoid' && sigmoidReveal > 0.15 && (
                      <path
                        d={`M ${node.x - 9} ${node.y + 5} C ${node.x - 3} ${node.y + 5}, ${node.x + 3} ${node.y - 5}, ${node.x + 9} ${node.y - 5}`}
                        fill="none"
                        stroke={PALETTE.emerald}
                        strokeWidth={1.4}
                        opacity={0.75 * sigmoidReveal}
                      />
                    )}
                    <text
                      x={node.x}
                      y={showAct ? node.y - 2 : node.y + 3.5}
                      textAnchor="middle"
                      fill={PALETTE.ivory}
                      fontSize="9.5"
                      fontWeight="700"
                      fontFamily={MONO_FONT}
                    >
                      {node.label}
                    </text>
                    {showAct && (
                      <text
                        x={node.x}
                        y={node.y + 9}
                        textAnchor="middle"
                        fill="#6ee7b7"
                        fontSize="8.5"
                        fontWeight="600"
                        fontFamily={MONO_FONT}
                      >
                        {act.toFixed(2)}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Output Neuron (y_hat) */}
              {(() => {
                const showYHat =
                  (stage === 'forward' && stageProgress >= 0.72) ||
                  stage === 'loss' ||
                  stage === 'backprop' ||
                  net.epoch > 0;
                const yHatVal = forwardPass.yHat;
                const isClose = Math.abs(forwardPass.error) < 0.25;
                const outStroke =
                  stage === 'backprop' && stageProgress > 0.1
                    ? PALETTE.amber
                    : showYHat
                      ? isClose
                        ? PALETTE.emerald
                        : PALETTE.sapphire
                      : 'rgba(148, 163, 184, 0.35)';
                return (
                  <g opacity={stage === 'import' ? blueprintOpacity : 1}>
                    <circle
                      cx={OUTPUT_POS.x}
                      cy={OUTPUT_POS.y}
                      r={19}
                      fill={
                        showYHat
                          ? isClose
                            ? 'rgba(16, 185, 129, 0.18)'
                            : 'rgba(59, 130, 246, 0.18)'
                          : PALETTE.elevated
                      }
                      stroke={outStroke}
                      strokeWidth={showYHat ? 2 : 1.3}
                      strokeDasharray={stage === 'import' ? '3 2' : undefined}
                    />
                    <text
                      x={OUTPUT_POS.x}
                      y={showYHat ? OUTPUT_POS.y - 3 : OUTPUT_POS.y + 4}
                      textAnchor="middle"
                      fill={PALETTE.ivory}
                      fontSize="11"
                      fontWeight="700"
                      fontFamily={MONO_FONT}
                    >
                      ŷ
                    </text>
                    {showYHat && (
                      <text
                        x={OUTPUT_POS.x}
                        y={OUTPUT_POS.y + 10}
                        textAnchor="middle"
                        fill={isClose ? '#6ee7b7' : '#93c5fd'}
                        fontSize="9.5"
                        fontWeight="700"
                        fontFamily={MONO_FONT}
                      >
                        {yHatVal.toFixed(2)}
                      </text>
                    )}
                  </g>
                );
              })()}

              {/* Target y badge on data / forward / loss / backprop */}
              {(stage === 'data' || stage === 'forward' || stage === 'loss' || stage === 'backprop') && (
                <g
                  opacity={
                    stage === 'data' ? clamp01((stageProgress - 0.55) * 2.5) : 1
                  }
                >
                  <rect
                    x="275"
                    y="124"
                    width="62"
                    height="22"
                    rx="6"
                    fill={
                      activePreset.y === 1 ? PALETTE.sapphireSoft : 'rgba(255,255,255,0.05)'
                    }
                    stroke={
                      activePreset.y === 1 ? PALETTE.sapphireBorder : PALETTE.hairlineStrong
                    }
                  />
                  <text
                    x="306"
                    y="138"
                    textAnchor="middle"
                    fill={activePreset.y === 1 ? '#93c5fd' : PALETTE.slate}
                    fontSize="9.5"
                    fontWeight="700"
                    fontFamily={MONO_FONT}
                  >
                    y = {activePreset.y}
                  </text>
                </g>
              )}

              {/* Loss stage: y_hat vs y error bar + MSE badge */}
              {stage === 'loss' && (
                <g opacity={0.35 + 0.65 * stageProgress}>
                  <rect
                    x="252"
                    y="153"
                    width="102"
                    height="28"
                    rx="6"
                    fill="rgba(244, 63, 94, 0.1)"
                    stroke={PALETTE.coralBorder}
                  />
                  {/* Error track 0..1 */}
                  <line
                    x1="262"
                    y1="163"
                    x2="344"
                    y2="163"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  {/* Residual span between y and yHat */}
                  <line
                    x1={262 + Math.min(activePreset.y, forwardPass.yHat) * 82}
                    y1="163"
                    x2={262 + Math.max(activePreset.y, forwardPass.yHat) * 82}
                    y2="163"
                    stroke={PALETTE.coral}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  <circle
                    cx={262 + activePreset.y * 82}
                    cy="163"
                    r="3"
                    fill={PALETTE.emerald}
                  />
                  <circle
                    cx={262 + forwardPass.yHat * 82}
                    cy="163"
                    r="3"
                    fill="#93c5fd"
                  />
                  <text
                    x="303"
                    y="176"
                    textAnchor="middle"
                    fill="#fda4af"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily={MONO_FONT}
                  >
                    MSE {net.loss.toFixed(4)}
                  </text>
                </g>
              )}

              {/* Import stage subtle NumPy badge */}
              {stage === 'import' && stageProgress > 0.35 && (
                <g opacity={clamp01((stageProgress - 0.35) * 1.6)}>
                  <rect
                    x="128"
                    y="170"
                    width="104"
                    height="16"
                    rx="5"
                    fill={PALETTE.sapphireSoft}
                    stroke={PALETTE.sapphireBorder}
                  />
                  <text
                    x="180"
                    y="181"
                    textAnchor="middle"
                    fill="#93c5fd"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily={MONO_FONT}
                  >
                    np.ndarray · 2→4→1
                  </text>
                </g>
              )}

              {/* Backprop stage gradient label */}
              {stage === 'backprop' && stageProgress > 0.15 && (
                <g opacity={clamp01((stageProgress - 0.15) * 1.4)}>
                  <rect
                    x="120"
                    y="170"
                    width="120"
                    height="16"
                    rx="5"
                    fill={PALETTE.amberSoft}
                    stroke={PALETTE.amberBorder}
                  />
                  <text
                    x="180"
                    y="181"
                    textAnchor="middle"
                    fill="#fcd34d"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily={MONO_FONT}
                  >
                    ← ∇L flowing back
                  </text>
                </g>
              )}
            </svg>
          </div>

          {/* 2D XOR Decision Boundary Heatmap (14x14 SVG grid) */}
          {showDecisionBoundary && (
            <div
              style={{
                flex: '0 0 auto',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                padding: '8px 10px',
                borderRadius: 12,
                background: 'rgba(9, 12, 18, 0.72)',
                border: `1px solid ${PALETTE.hairline}`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  gap: 8,
                  fontSize: 10.5,
                  fontFamily: MONO_FONT,
                  color: PALETTE.slate,
                }}
              >
                <span style={{ color: PALETTE.ivory, fontWeight: 600 }}>
                  XOR Boundary
                </span>
                <span style={{ color: net.loss < 0.02 ? PALETTE.emerald : '#60a5fa' }}>
                  {syncedFromPython ? `${net.epoch} ep · NumPy` : `${net.epoch} ep`}
                </span>
              </div>

              <svg
                viewBox="0 0 140 140"
                width="132"
                height="132"
                role="img"
                aria-label="2D XOR decision boundary heatmap"
                style={{
                  display: 'block',
                  borderRadius: 8,
                  border: `1px solid ${PALETTE.hairlineStrong}`,
                }}
              >
                {/* 14x14 probability grid: row=0 is x2=0 (bottom), col=0 is x1=0 (left) */}
                {decisionGrid.map((rowVals, rowIdx) =>
                  rowVals.map((prob, colIdx) => {
                    const cell = 10;
                    const x = colIdx * cell;
                    const y = (13 - rowIdx) * cell;
                    return (
                      <rect
                        key={`cell-${rowIdx}-${colIdx}`}
                        x={x}
                        y={y}
                        width={cell + 0.4}
                        height={cell + 0.4}
                        fill={interpolateProbColor(prob)}
                      />
                    );
                  })
                )}

                {/* 4 XOR Truth Table Corner Markers */}
                {XOR_INPUT_PRESETS.map((pt, idx) => {
                  const cx = 14 + pt.x[0] * 112;
                  const cy = 126 - pt.x[1] * 112;
                  const isSelected = idx === activeInputIdx;
                  return (
                    <g key={`corner-${pt.label}`}>
                      {isSelected && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={10.5}
                          fill="none"
                          stroke={PALETTE.amber}
                          strokeWidth={1.8}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={6.5}
                        fill={pt.y === 1 ? PALETTE.sapphire : PALETTE.coral}
                        stroke="#090c12"
                        strokeWidth={1.6}
                      />
                      <text
                        x={cx}
                        y={cy + 3}
                        textAnchor="middle"
                        fill={PALETTE.ivory}
                        fontSize="7.5"
                        fontWeight="700"
                        fontFamily={MONO_FONT}
                      >
                        {pt.y}
                      </text>
                    </g>
                  );
                })}
              </svg>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  width: '100%',
                  fontSize: 10,
                  fontFamily: MONO_FONT,
                  color: PALETTE.dim,
                }}
              >
                <span style={{ color: '#fda4af' }}>■ 0 (coral)</span>
                <span style={{ color: '#93c5fd' }}>■ 1 (blue)</span>
              </div>
            </div>
          )}
        </div>

        {/* Interactive XOR Input Selector inside Stage Footer */}
        <div
          style={{
            padding: '8px 12px',
            borderTop: `1px solid ${PALETTE.hairline}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
            background: 'rgba(255, 255, 255, 0.01)',
            minWidth: 0,
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontFamily: MONO_FONT,
              color: PALETTE.dim,
              marginRight: 2,
            }}
          >
            INPUT:
          </span>
          {XOR_INPUT_PRESETS.map((preset, idx) => {
            const active = idx === activeInputIdx;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => setActiveInputIdx(idx)}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  flex: '1 1 auto',
                  padding: '0 8px',
                  borderRadius: 9,
                  cursor: 'pointer',
                  fontSize: 11.5,
                  fontWeight: active ? 700 : 500,
                  fontFamily: MONO_FONT,
                  color: active ? '#eff6ff' : PALETTE.slate,
                  background: active ? PALETTE.sapphireSoft : 'rgba(255, 255, 255, 0.025)',
                  border: `1px solid ${active ? PALETTE.sapphire : PALETTE.hairline}`,
                  whiteSpace: 'nowrap',
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* C) Bottom Integrated Bar — Live Numeric Math Equation */}
        <div
          style={{
            padding: '10px 12px',
            borderTop: `1px solid ${PALETTE.hairline}`,
            background: 'rgba(9, 12, 18, 0.55)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                fontFamily: MONO_FONT,
                color: '#fcd34d',
              }}
            >
              {isSandbox ? 'ℒ = (1 / N) ∑ (yᵢ − ŷᵢ)² · Live NumPy Forward' : step.mathSymbol}
            </span>
            <span
              style={{
                fontSize: 11,
                fontFamily: MONO_FONT,
                color: stageProgress > 0 ? '#6ee7b7' : PALETTE.dim,
              }}
            >
              {isSandbox
                ? syncedFromPython
                  ? '✓ Synced from NumPy'
                  : 'Run Sandbox to sync'
                : `${Math.round(progress * 100)}% revealed`}
            </span>
          </div>

          <div
            style={{
              fontSize: 12,
              fontFamily: MONO_FONT,
              lineHeight: 1.45,
              wordBreak: 'break-word',
              minWidth: 0,
            }}
          >
            {stageProgress <= 0 ? (
              <span style={{ color: PALETTE.dim }}>
                Type below to compute live numbers for [{activePreset.x[0]}, {activePreset.x[1]}]…
              </span>
            ) : (
              <>
                <span style={{ color: '#93c5fd' }}>{liveMath.prefix}</span>
                <span
                  style={{
                    color: stageProgress >= 0.45 ? PALETTE.ivory : 'rgba(148, 163, 184, 0.25)',
                    transition: 'color 150ms ease',
                  }}
                >
                  {liveMath.mid}
                </span>
                <span
                  style={{
                    color: stageProgress >= 0.8 ? '#34d399' : 'rgba(148, 163, 184, 0.2)',
                    fontWeight: 700,
                    transition: 'color 150ms ease',
                  }}
                >
                  {liveMath.result}
                </span>
              </>
            )}
          </div>
        </div>
      </section>

      {!isSandbox ? (
        <>
          {/* 3. LIVE GHOST-TEXT CODE EDITOR */}
          <section
            aria-label="Live Ghost-Text NumPy Editor"
            style={{
              background: PALETTE.editor,
              border: `1px solid ${
                isStepExactMatch
                  ? PALETTE.emeraldBorder
                  : hasMismatch
                    ? PALETTE.coralBorder
                    : PALETTE.hairlineStrong
              }`,
              borderRadius: 14,
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  fontFamily: MONO_FONT,
                  color: PALETTE.slate,
                }}
              >
                xor_net.py · Line {step.stepNumber}
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {priorSteps.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setShowPriorLines((v) => !v)}
                    style={{
                      minHeight: 44,
                      padding: '0 10px',
                      borderRadius: 8,
                      background: 'transparent',
                      border: `1px solid ${PALETTE.hairline}`,
                      color: PALETTE.slate,
                      fontSize: 11.5,
                      fontFamily: MONO_FONT,
                      cursor: 'pointer',
                    }}
                  >
                    {showPriorLines ? 'Collapse prior' : `All ${priorSteps.length} prior`}
                  </button>
                )}
                <span
                  style={{
                    fontSize: 11.5,
                    fontFamily: MONO_FONT,
                    fontWeight: 700,
                    color: isStepExactMatch
                      ? PALETTE.emerald
                      : hasMismatch
                        ? '#fb7185'
                        : '#60a5fa',
                  }}
                >
                  {isStepExactMatch
                    ? '✓ Exact match'
                    : hasMismatch
                      ? `Typo at col ${matchedLen + 1}`
                      : `${matchedLen}/${step.targetCode.length}`}
                </span>
              </div>
            </div>

            {/* Prior completed / preceding lines (subtle 2-line preview or expanded) */}
            {visiblePriorSteps.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  padding: '6px 8px',
                  borderRadius: 8,
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: `1px solid ${PALETTE.hairline}`,
                  overflowX: 'auto',
                }}
              >
                {visiblePriorSteps.map((ps) => (
                  <div
                    key={`prior-${ps.id}`}
                    style={{
                      display: 'flex',
                      gap: 10,
                      fontFamily: MONO_FONT,
                      fontSize: 12,
                      lineHeight: 1.4,
                      whiteSpace: 'pre',
                      color: PALETTE.dim,
                    }}
                  >
                    <span style={{ userSelect: 'none', width: 14, textAlign: 'right' }}>
                      {ps.stepNumber}
                    </span>
                    <span>{ps.targetCode}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Active Ghost-Text Input Track */}
            <div
              onClick={() => inputRef.current?.focus()}
              style={{
                position: 'relative',
                overflowX: 'auto',
                borderRadius: 10,
                background: PALETTE.elevated,
                border: `1px solid ${PALETTE.hairline}`,
                padding: '2px 10px',
                minWidth: 0,
                cursor: 'text',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  display: 'inline-block',
                  minWidth: '100%',
                  width: `${Math.max(step.targetCode.length, typed.length) + 3}ch`,
                  minHeight: 44,
                }}
              >
                {/* Visual Ghost + Matched + Mismatch Overlay */}
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    fontFamily: MONO_FONT,
                    fontSize: 16,
                    lineHeight: '44px',
                    letterSpacing: '0px',
                    whiteSpace: 'pre',
                    pointerEvents: 'none',
                  }}
                >
                  <span style={{ color: '#34d399' }}>
                    {typed.slice(0, matchedLen)}
                  </span>
                  {typed.length > matchedLen && (
                    <span
                      style={{
                        color: '#fb7185',
                        background: 'rgba(244, 63, 94, 0.2)',
                        borderRadius: 3,
                      }}
                    >
                      {typed.slice(matchedLen)}
                    </span>
                  )}
                  <span style={{ color: 'rgba(148, 163, 184, 0.36)' }}>
                    {step.targetCode.slice(typed.length)}
                  </span>
                </div>

                {/* Transparent Synchronized Input */}
                <input
                  ref={inputRef}
                  type="text"
                  value={typed}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  autoCapitalize="off"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-label={`Type code for step ${step.stepNumber}: ${step.targetCode}`}
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    width: '100%',
                    minHeight: 44,
                    height: 44,
                    padding: 0,
                    margin: 0,
                    border: 0,
                    outline: 'none',
                    background: 'transparent',
                    color: 'transparent',
                    caretColor: '#60a5fa',
                    fontFamily: MONO_FONT,
                    fontSize: 16,
                    lineHeight: '44px',
                    letterSpacing: '0px',
                  }}
                />
              </div>
            </div>

            {/* Non-blurring Python / NumPy Programmer Symbol Bar */}
            <CodeSymbolBar
              targetRef={inputRef}
              value={typed}
              onChange={handleCodeChange}
              ariaLabel="Python and NumPy symbol bar for Guided Steps"
            />

            {/* Mobile-Friendly Action Bar (>= 44px touch targets) */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 8,
                minWidth: 0,
              }}
            >
              <button
                type="button"
                onClick={handleInsertToken}
                disabled={isStepExactMatch}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  padding: '0 8px',
                  borderRadius: 10,
                  cursor: isStepExactMatch ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: PALETTE.sapphireSoft,
                  border: `1px solid ${PALETTE.sapphireBorder}`,
                  color: isStepExactMatch ? PALETTE.dim : '#93c5fd',
                  opacity: isStepExactMatch ? 0.5 : 1,
                  whiteSpace: 'nowrap',
                }}
              >
                <Wand2 size={14} aria-hidden="true" />
                <span>+ Token</span>
              </button>

              <button
                type="button"
                onClick={handleToggleAutoType}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  padding: '0 8px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: isAutoTyping ? PALETTE.amberSoft : PALETTE.elevated,
                  border: `1px solid ${
                    isAutoTyping ? PALETTE.amberBorder : PALETTE.hairlineStrong
                  }`,
                  color: isAutoTyping ? '#fcd34d' : PALETTE.ivory,
                  whiteSpace: 'nowrap',
                }}
              >
                {isAutoTyping ? (
                  <Square size={13} aria-hidden="true" />
                ) : (
                  <Sparkles size={14} aria-hidden="true" />
                )}
                <span>{isAutoTyping ? 'Stop' : 'Auto-Type'}</span>
              </button>

              <button
                type="button"
                onClick={handleClearStep}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  padding: '0 8px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: PALETTE.elevated,
                  border: `1px solid ${PALETTE.hairline}`,
                  color: PALETTE.slate,
                  whiteSpace: 'nowrap',
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>Clear</span>
              </button>

              <button
                type="button"
                onClick={handleNextStep}
                disabled={safeStepIdx >= XOR_CURRICULUM_STEPS.length - 1}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  padding: '0 8px',
                  borderRadius: 10,
                  cursor:
                    safeStepIdx >= XOR_CURRICULUM_STEPS.length - 1
                      ? 'default'
                      : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: isStepExactMatch ? PALETTE.emeraldSoft : PALETTE.elevated,
                  border: `1px solid ${
                    isStepExactMatch ? PALETTE.emeraldBorder : PALETTE.hairlineStrong
                  }`,
                  color:
                    safeStepIdx >= XOR_CURRICULUM_STEPS.length - 1
                      ? PALETTE.dim
                      : isStepExactMatch
                        ? '#6ee7b7'
                        : PALETTE.ivory,
                  opacity: safeStepIdx >= XOR_CURRICULUM_STEPS.length - 1 ? 0.5 : 1,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>Next</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* 3B. REAL CPYTHON + NUMPY STEP RUNNER & CONSOLE */}
          <section
            aria-label="Run Guided Step in Real CPython and NumPy"
            style={{
              background: PALETTE.elevated,
              border: `1px solid ${
                guidedPyResult?.ok
                  ? PALETTE.emeraldBorder
                  : guidedPyResult && !guidedPyResult.ok
                    ? PALETTE.coralBorder
                    : PALETTE.hairline
              }`,
              borderRadius: 14,
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                minWidth: 0,
              }}
            >
              <button
                type="button"
                onClick={handleRunGuidedPython}
                disabled={isRunningGuidedPy || isRunningSandbox}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  padding: '0 14px',
                  borderRadius: 10,
                  cursor: isRunningGuidedPy || isRunningSandbox ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 7,
                  fontSize: 13,
                  fontWeight: 700,
                  background: PALETTE.emeraldSoft,
                  border: `1px solid ${PALETTE.emeraldBorder}`,
                  color: '#6ee7b7',
                  opacity: isRunningGuidedPy || isRunningSandbox ? 0.78 : 1,
                  whiteSpace: 'nowrap',
                }}
              >
                {isRunningGuidedPy ? (
                  <Loader2
                    size={14}
                    aria-hidden="true"
                    style={{ animation: 'phoenix-spin 1s linear infinite' }}
                  />
                ) : (
                  <Terminal size={14} aria-hidden="true" />
                )}
                <span>
                  {isRunningGuidedPy ? 'Running CPython…' : `Run Python (Steps 1–${step.stepNumber})`}
                </span>
              </button>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 9px',
                  borderRadius: 999,
                  background: pyStatusBadge.bg,
                  border: `1px solid ${pyStatusBadge.border}`,
                  fontSize: 11,
                  fontFamily: MONO_FONT,
                  color: pyStatusBadge.color,
                  maxWidth: '100%',
                }}
              >
                {pyStatusBadge.spinning && (
                  <Loader2
                    size={11}
                    aria-hidden="true"
                    style={{ animation: 'phoenix-spin 1s linear infinite', flexShrink: 0 }}
                  />
                )}
                <span>{pyStatusBadge.label}</span>
              </div>
            </div>

            {guidedPyResult && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  padding: '10px',
                  borderRadius: 10,
                  background: PALETTE.canvas,
                  border: `1px solid ${PALETTE.hairline}`,
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                    fontSize: 11,
                    fontFamily: MONO_FONT,
                  }}
                >
                  <span
                    style={{
                      color: guidedPyResult.ok ? '#34d399' : '#fb7185',
                      fontWeight: 700,
                    }}
                  >
                    {guidedPyResult.ok ? '✓ CPython stdout' : '✗ CPython Traceback'}
                  </span>
                  <span style={{ color: PALETTE.dim }}>
                    {guidedPyResult.durationMs.toFixed(1)} ms · {guidedPyResult.tensors.length}{' '}
                    ndarray{guidedPyResult.tensors.length === 1 ? '' : 's'} ({formatBytes(guidedRamTotalBytes)})
                  </span>
                </div>

                {guidedPyResult.stdout && (
                  <pre
                    style={{
                      margin: 0,
                      fontFamily: MONO_FONT,
                      fontSize: 12,
                      lineHeight: 1.45,
                      color: '#ecfdf5',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {guidedPyResult.stdout.trimEnd()}
                  </pre>
                )}

                {guidedPyResult.stderr && (
                  <pre
                    style={{
                      margin: 0,
                      padding: '8px',
                      borderRadius: 8,
                      background: 'rgba(244, 63, 94, 0.08)',
                      border: `1px solid ${PALETTE.coralBorder}`,
                      fontFamily: MONO_FONT,
                      fontSize: 11.5,
                      lineHeight: 1.45,
                      color: '#fda4af',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {guidedPyResult.stderr.trimEnd()}
                  </pre>
                )}

                {guidedPyResult.tensors.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 6,
                      paddingTop: 4,
                      borderTop: `1px solid ${PALETTE.hairline}`,
                      minWidth: 0,
                    }}
                  >
                    {guidedPyResult.tensors.map((tensor) => (
                      <div
                        key={`guided-ram-${tensor.name}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 8px',
                          borderRadius: 8,
                          fontSize: 11,
                          fontFamily: MONO_FONT,
                          background: PALETTE.sapphireSoft,
                          border: `1px solid ${PALETTE.sapphireBorder}`,
                          color: PALETTE.ivory,
                          maxWidth: '100%',
                          minWidth: 0,
                        }}
                      >
                        <span style={{ color: '#60a5fa', fontWeight: 700 }}>{tensor.name}</span>
                        <span style={{ color: PALETTE.slate }}>{tensor.shape}</span>
                        <span style={{ color: PALETTE.dim }}>{tensor.dtype}</span>
                        <span style={{ color: '#34d399', fontWeight: 700 }}>
                          {formatBytes(tensor.bytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 4. INTERACTIVE LIVE XOR TRAINER (Real Backprop in Browser!) */}
          <section
            aria-label="Live XOR Backprop Trainer"
            style={{
              background: PALETTE.elevated,
              border: `1px solid ${
                isTrainerHighlighted ? PALETTE.sapphireBorder : PALETTE.hairline
              }`,
              borderRadius: 14,
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
                minWidth: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <Activity
                  size={15}
                  color={net.loss < 0.02 ? PALETTE.emerald : PALETTE.sapphire}
                  aria-hidden="true"
                />
                <div style={{ fontFamily: MONO_FONT, fontSize: 12.5 }}>
                  <span style={{ color: PALETTE.slate }}>Epoch: </span>
                  <strong style={{ color: PALETTE.ivory }}>{net.epoch}</strong>
                  <span style={{ color: PALETTE.dim }}> · </span>
                  <span style={{ color: PALETTE.slate }}>MSE Loss: </span>
                  <strong
                    style={{
                      color:
                        net.loss < 0.02
                          ? PALETTE.emerald
                          : net.loss < 0.12
                            ? PALETTE.amber
                            : '#fda4af',
                    }}
                  >
                    {net.loss.toFixed(4)}
                  </strong>
                </div>
              </div>

              {/* Crisp SVG Loss Sparkline */}
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 8px',
                  borderRadius: 8,
                  background: PALETTE.canvas,
                  border: `1px solid ${PALETTE.hairline}`,
                }}
              >
                <span
                  style={{
                    fontSize: 10,
                    fontFamily: MONO_FONT,
                    color: PALETTE.dim,
                  }}
                >
                  MSE
                </span>
                <svg
                  viewBox="0 0 110 28"
                  width="110"
                  height="28"
                  role="img"
                  aria-label="MSE loss curve sparkline"
                  style={{ display: 'block' }}
                >
                  <line
                    x1="0"
                    y1="25"
                    x2="110"
                    y2="25"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="1"
                  />
                  {sparkPath && (
                    <path
                      d={sparkPath}
                      fill="none"
                      stroke={net.loss < 0.02 ? PALETTE.emerald : PALETTE.sapphire}
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </svg>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 8,
                minWidth: 0,
              }}
            >
              <button
                type="button"
                onClick={() => handleTrainBatch(100)}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  padding: '0 10px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: PALETTE.sapphireSoft,
                  border: `1px solid ${PALETTE.sapphireBorder}`,
                  color: '#93c5fd',
                  whiteSpace: 'nowrap',
                }}
              >
                <Play size={13} aria-hidden="true" />
                <span>Train +100</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!isAutoTraining && net.epoch >= 1000) {
                    const fresh = createXorNetwork(42);
                    netRef.current = fresh;
                    setNet(fresh);
                    onUpdateNeural((prev) => ({ ...prev, epochsTrained: 0 }));
                  }
                  setIsAutoTraining((v) => !v);
                }}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  padding: '0 10px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: isAutoTraining ? PALETTE.amberSoft : PALETTE.emeraldSoft,
                  border: `1px solid ${
                    isAutoTraining ? PALETTE.amberBorder : PALETTE.emeraldBorder
                  }`,
                  color: isAutoTraining ? '#fcd34d' : '#6ee7b7',
                  whiteSpace: 'nowrap',
                }}
              >
                {isAutoTraining ? (
                  <Square size={13} aria-hidden="true" />
                ) : (
                  <Sparkles size={13} aria-hidden="true" />
                )}
                <span>{isAutoTraining ? 'Pause' : 'Auto-Train'}</span>
              </button>

              <button
                type="button"
                onClick={handleResetNetwork}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  padding: '0 10px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: `1px solid ${PALETTE.hairline}`,
                  color: PALETTE.slate,
                  whiteSpace: 'nowrap',
                }}
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>
          </section>

          {/* 5. CONCISE "WHAT THIS DOES" & "WHY THIS, NOT THAT" INSIGHT CARD */}
          <section
            aria-label="Concept Explanation"
            style={{
              background: PALETTE.elevated,
              border: `1px solid ${PALETTE.hairline}`,
              borderRadius: 14,
              padding: '12px 14px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 12,
              minWidth: 0,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  fontFamily: MONO_FONT,
                  color: '#60a5fa',
                }}
              >
                What This Does
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: 13,
                  lineHeight: 1.5,
                  color: PALETTE.ivory,
                }}
              >
                {step.whatItDoes}
              </p>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                minWidth: 0,
                borderTop: 'none',
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  fontFamily: MONO_FONT,
                  color: PALETTE.amber,
                }}
              >
                Why This, Not That
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: 13,
                  lineHeight: 1.5,
                  color: PALETTE.slate,
                }}
              >
                <strong style={{ color: PALETTE.ivory }}>
                  Why {step.whyThisNotThat.choice} instead of {step.whyThisNotThat.insteadOf}?
                </strong>{' '}
                {step.whyThisNotThat.reason}
              </p>
            </div>
          </section>
        </>
      ) : (
        <>
          {/* PYTHON SANDBOX PLAYGROUND */}
          <section
            aria-label="Python NumPy Sandbox Editor"
            style={{
              background: PALETTE.editor,
              border: `1px solid ${PALETTE.hairlineStrong}`,
              borderRadius: 14,
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  fontFamily: MONO_FONT,
                  color: PALETTE.slate,
                }}
              >
                xor_sandbox.py · Editable CPython + NumPy
              </span>

              <span
                style={{
                  fontSize: 11,
                  fontFamily: MONO_FONT,
                  color: syncedFromPython ? '#34d399' : PALETTE.dim,
                }}
              >
                {syncedFromPython
                  ? `✓ Synced W1/W2 · Loss ${net.loss.toFixed(4)}`
                  : 'Define W1 (2×4) & W2 (4×1) to sync SVG'}
              </span>
            </div>

            {/* Quick Preset Chips */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 6,
                minWidth: 0,
              }}
            >
              {SANDBOX_PRESETS.map((preset) => {
                const isActive = preset.id === activePresetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectSandboxPreset(preset.id)}
                    style={{
                      minHeight: 44,
                      minWidth: 0,
                      padding: '0 11px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      fontSize: 12,
                      fontWeight: isActive ? 700 : 500,
                      fontFamily: MONO_FONT,
                      color: isActive ? '#eff6ff' : PALETTE.slate,
                      background: isActive ? PALETTE.sapphireSoft : PALETTE.elevated,
                      border: `1px solid ${
                        isActive ? PALETTE.sapphireBorder : PALETTE.hairline
                      }`,
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Dark Monospace Python Editor */}
            <textarea
              ref={sandboxTextareaRef}
              value={sandboxCode}
              onChange={(e) => setSandboxCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  const target = e.currentTarget;
                  const start = target.selectionStart ?? 0;
                  const end = target.selectionEnd ?? start;
                  const next = `${sandboxCode.slice(0, start)}    ${sandboxCode.slice(end)}`;
                  setSandboxCode(next);
                  window.requestAnimationFrame(() => {
                    target.setSelectionRange(start + 4, start + 4);
                  });
                }
              }}
              aria-label="Python NumPy sandbox code editor"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              style={{
                width: '100%',
                minHeight: 220,
                boxSizing: 'border-box',
                padding: '12px',
                borderRadius: 10,
                background: PALETTE.elevated,
                border: `1px solid ${PALETTE.hairlineStrong}`,
                color: PALETTE.ivory,
                caretColor: '#34d399',
                fontFamily: MONO_FONT,
                fontSize: 14,
                lineHeight: 1.55,
                tabSize: 4,
                whiteSpace: 'pre',
                overflowX: 'auto',
                overflowY: 'auto',
                resize: 'vertical',
                outline: 'none',
              }}
            />

            {/* Non-blurring Python / NumPy Programmer Symbol Bar */}
            <CodeSymbolBar
              targetRef={sandboxTextareaRef}
              value={sandboxCode}
              onChange={setSandboxCode}
              includeIndent
              ariaLabel="Python and NumPy symbol bar for Python Sandbox"
            />

            {/* Primary Sandbox Actions (>=44px touch targets) */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                minWidth: 0,
              }}
            >
              <button
                type="button"
                onClick={handleRunSandboxPython}
                disabled={isRunningSandbox || isRunningGuidedPy}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  flex: '1 1 190px',
                  padding: '0 14px',
                  borderRadius: 10,
                  cursor: isRunningSandbox || isRunningGuidedPy ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  fontSize: 13.5,
                  fontWeight: 700,
                  background: PALETTE.emeraldSoft,
                  border: `1px solid ${PALETTE.emeraldBorder}`,
                  color: '#6ee7b7',
                  opacity: isRunningSandbox || isRunningGuidedPy ? 0.78 : 1,
                  whiteSpace: 'nowrap',
                }}
              >
                {isRunningSandbox ? (
                  <Loader2
                    size={15}
                    aria-hidden="true"
                    style={{ animation: 'phoenix-spin 1s linear infinite' }}
                  />
                ) : (
                  <Play size={15} aria-hidden="true" />
                )}
                <span>
                  {isRunningSandbox ? 'Running in CPython…' : 'Run Python (NumPy)'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleResetSandboxCode}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  flex: '0 1 auto',
                  padding: '0 14px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 600,
                  background: PALETTE.elevated,
                  border: `1px solid ${PALETTE.hairlineStrong}`,
                  color: PALETTE.slate,
                  whiteSpace: 'nowrap',
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset Code</span>
              </button>
            </div>
          </section>

          {/* LIVE PYTHON CONSOLE OUTPUT */}
          <section
            aria-label="Live Python Console Output"
            style={{
              background: PALETTE.elevated,
              border: `1px solid ${
                sandboxResult
                  ? sandboxResult.ok
                    ? PALETTE.emeraldBorder
                    : PALETTE.coralBorder
                  : PALETTE.hairline
              }`,
              borderRadius: 14,
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                minWidth: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Terminal
                  size={14}
                  color={
                    sandboxResult
                      ? sandboxResult.ok
                        ? PALETTE.emerald
                        : PALETTE.coral
                      : PALETTE.slate
                  }
                  aria-hidden="true"
                />
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    fontFamily: MONO_FONT,
                    color: sandboxResult
                      ? sandboxResult.ok
                        ? '#34d399'
                        : '#fb7185'
                      : PALETTE.slate,
                  }}
                >
                  {sandboxResult
                    ? sandboxResult.ok
                      ? 'Python Console Output · Exit 0'
                      : 'Python Traceback'
                    : 'Python Console Output'}
                </span>
              </div>

              {sandboxResult && (
                <span
                  style={{
                    fontSize: 11,
                    fontFamily: MONO_FONT,
                    color: PALETTE.dim,
                  }}
                >
                  {sandboxResult.durationMs.toFixed(1)} ms
                </span>
              )}
            </div>

            {!sandboxResult ? (
              <div
                style={{
                  padding: '10px',
                  borderRadius: 10,
                  background: PALETTE.canvas,
                  border: `1px solid ${PALETTE.hairline}`,
                  fontFamily: MONO_FONT,
                  fontSize: 12,
                  lineHeight: 1.5,
                  color: PALETTE.dim,
                }}
              >
                Tap <strong style={{ color: '#6ee7b7' }}>Run Python (NumPy)</strong> to execute real
                CPython + NumPy in WebAssembly and sync trained weights into the Neural X-Ray above.
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  padding: '10px',
                  borderRadius: 10,
                  background: PALETTE.canvas,
                  border: `1px solid ${PALETTE.hairline}`,
                  minWidth: 0,
                }}
              >
                {sandboxResult.stdout ? (
                  <pre
                    style={{
                      margin: 0,
                      fontFamily: MONO_FONT,
                      fontSize: 12.5,
                      lineHeight: 1.5,
                      color: '#ecfdf5',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {sandboxResult.stdout.trimEnd()}
                  </pre>
                ) : (
                  sandboxResult.ok && (
                    <span
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: 12,
                        color: PALETTE.dim,
                      }}
                    >
                      (Script completed with no stdout output)
                    </span>
                  )
                )}

                {sandboxResult.stderr && (
                  <pre
                    style={{
                      margin: 0,
                      padding: '8px',
                      borderRadius: 8,
                      background: 'rgba(244, 63, 94, 0.08)',
                      border: `1px solid ${PALETTE.coralBorder}`,
                      fontFamily: MONO_FONT,
                      fontSize: 12,
                      lineHeight: 1.45,
                      color: '#fda4af',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {sandboxResult.stderr.trimEnd()}
                  </pre>
                )}
              </div>
            )}
          </section>

          {/* REAL NUMPY RAM INSPECTOR */}
          <section
            aria-label="Real NumPy RAM Inspector"
            style={{
              background: PALETTE.elevated,
              border: `1px solid ${PALETTE.hairline}`,
              borderRadius: 14,
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Database size={14} color="#60a5fa" aria-hidden="true" />
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    fontFamily: MONO_FONT,
                    color: PALETTE.ivory,
                  }}
                >
                  Real NumPy RAM Inspector
                </span>
              </div>

              <span
                style={{
                  fontSize: 11,
                  fontFamily: MONO_FONT,
                  color: sandboxResult?.tensors.length ? '#34d399' : PALETTE.dim,
                }}
              >
                {sandboxResult
                  ? `${sandboxResult.tensors.length} ndarray${sandboxResult.tensors.length === 1 ? '' : 's'} · ${formatBytes(sandboxRamTotalBytes)}`
                  : '0 ndarrays allocated'}
              </span>
            </div>

            {!sandboxResult || sandboxResult.tensors.length === 0 ? (
              <div
                style={{
                  fontSize: 12,
                  fontFamily: MONO_FONT,
                  color: PALETTE.dim,
                }}
              >
                Every <code style={{ color: '#93c5fd' }}>np.ndarray</code> created in your script
                appears here with exact CPython shape, dtype, and{' '}
                <code style={{ color: '#34d399' }}>.nbytes</code> RAM size.
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: 8,
                  minWidth: 0,
                }}
              >
                {sandboxResult.tensors.map((tensor) => (
                  <div
                    key={`inspector-${tensor.name}`}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: PALETTE.canvas,
                      border: `1px solid ${PALETTE.hairline}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        fontFamily: MONO_FONT,
                        fontSize: 12,
                      }}
                    >
                      <span style={{ color: '#60a5fa', fontWeight: 700 }}>{tensor.name}</span>
                      <span style={{ color: '#34d399', fontWeight: 700 }}>
                        {formatBytes(tensor.bytes)}
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontFamily: MONO_FONT,
                        fontSize: 11,
                        color: PALETTE.slate,
                      }}
                    >
                      <span>shape {tensor.shape}</span>
                      <span style={{ color: PALETTE.dim }}>·</span>
                      <span>{tensor.dtype}</span>
                    </div>
                    <div
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: 11,
                        color: PALETTE.dim,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={tensor.preview}
                    >
                      {tensor.preview}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
      <style>{`
        @keyframes phoenix-spin { to { transform: rotate(360deg); } }
        .phoenix-symbol-key {
          transition: transform 80ms ease, background-color 80ms ease, border-color 80ms ease;
        }
        .phoenix-symbol-key:active {
          transform: scale(0.94);
          background-color: #1e293b !important;
          border-color: rgba(96, 165, 250, 0.48) !important;
        }
        .phoenix-symbol-bar::-webkit-scrollbar {
          height: 4px;
        }
        .phoenix-symbol-bar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.14);
          border-radius: 999px;
        }
      `}</style>
    </div>
  );
};
