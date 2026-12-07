import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Check,
  Code2,
  Cpu,
  Database,
  Loader2,
  MessageCircleQuestion,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Wand2,
  X,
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
  askNeuralTutor,
  type NeuralTutorContext,
  type TutorMessage,
} from '../../services/neuralTutor';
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
  onClose?: () => void;
  geminiApiKey?: string;
  geminiModel?: string;
}

const XOR_INPUT_PRESETS: ReadonlyArray<{ x: [number, number]; y: 0 | 1; label: string }> = [
  { x: [0, 0], y: 0, label: '[0, 0] → 0' },
  { x: [0, 1], y: 1, label: '[0, 1] → 1' },
  { x: [1, 0], y: 1, label: '[1, 0] → 1' },
  { x: [1, 1], y: 0, label: '[1, 1] → 0' },
];

const DEFAULT_SANDBOX_CODE = `import numpy as np

np.random.seed(42)

# All 4 XOR questions -> expected answers
inputs = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], dtype=float)
expected = np.array([[0], [1], [1], [0]], dtype=float)

# 2 inputs -> 4 hidden detectors -> 1 final guess
layer1_weights = np.random.randn(2, 4) * 1.4
layer1_bias = np.zeros((1, 4))
output_weights = np.random.randn(4, 1) * 1.4
output_bias = np.zeros((1, 1))

def squash(score):
    return 1.0 / (1.0 + np.exp(-np.clip(score, -40, 40)))

# Practice for 1,000 rounds (epochs)
step_size = 1.5
for epoch in range(1000):
    hidden = squash(inputs @ layer1_weights + layer1_bias)
    guess = squash(hidden @ output_weights + output_bias)
    error = float(np.mean((expected - guess) ** 2))

    error_signal = (2.0 / len(inputs)) * (guess - expected) * guess * (1.0 - guess)
    hidden_signal = (error_signal @ output_weights.T) * hidden * (1.0 - hidden)

    output_weights -= step_size * (hidden.T @ error_signal)
    output_bias -= step_size * np.sum(error_signal, axis=0, keepdims=True)
    layer1_weights -= step_size * (inputs.T @ hidden_signal)
    layer1_bias -= step_size * np.sum(hidden_signal, axis=0, keepdims=True)

print(f"Average Error: {error:.4f}")
print("Our Guesses:", np.round(guess.ravel(), 3))
print("Expected:   ", expected.ravel().astype(int))`;

const SANDBOX_PRESETS: ReadonlyArray<{ id: string; label: string; code: string }> = [
  {
    id: 'xor-1000',
    label: 'XOR 1000 Epochs',
    code: DEFAULT_SANDBOX_CODE,
  },
  {
    id: 'inspect-grads',
    label: 'Inspect Weights & Nudges',
    code: `import numpy as np

np.random.seed(42)
inputs = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], dtype=float)
expected = np.array([[0], [1], [1], [0]], dtype=float)

layer1_weights = np.random.randn(2, 4) * 1.4
layer1_bias = np.zeros((1, 4))
output_weights = np.random.randn(4, 1) * 1.4
output_bias = np.zeros((1, 1))

def squash(score):
    return 1.0 / (1.0 + np.exp(-score))

# One forward guess + blame calculation
raw_scores = inputs @ layer1_weights + layer1_bias
hidden = squash(raw_scores)
guess = squash(hidden @ output_weights + output_bias)
error = float(np.mean((expected - guess) ** 2))

step_size = 1.2
error_signal = (2.0 / len(inputs)) * (guess - expected) * guess * (1.0 - guess)
output_nudge = hidden.T @ error_signal
hidden_signal = (error_signal @ output_weights.T) * hidden * (1.0 - hidden)
layer1_nudge = inputs.T @ hidden_signal

print("layer1_weights shape:", layer1_weights.shape, "| RAM:", layer1_weights.nbytes, "B")
print("layer1_weights:\\n", np.round(layer1_weights, 3))
print("hidden signals:\\n", np.round(hidden, 3))
print("output_weights nudge:", np.round(output_nudge.ravel(), 4))
print(f"Single-round Error: {error:.4f}")`,
  },
  {
    id: 'relu-tanh',
    label: 'Try Tanh / ReLU Squash',
    code: `import numpy as np

np.random.seed(7)
inputs = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], dtype=float)
expected = np.array([[0], [1], [1], [0]], dtype=float)

layer1_weights = np.random.randn(2, 4) * 1.2
layer1_bias = np.zeros((1, 4))
output_weights = np.random.randn(4, 1) * 1.2
output_bias = np.zeros((1, 1))

def squash(score):
    return 1.0 / (1.0 + np.exp(-np.clip(score, -40, 40)))

# Swap np.tanh(raw_scores) for np.maximum(0, raw_scores) (ReLU)!
step_size = 0.6
for epoch in range(1000):
    raw_scores = inputs @ layer1_weights + layer1_bias
    hidden = np.tanh(raw_scores)
    guess = squash(hidden @ output_weights + output_bias)
    error = float(np.mean((expected - guess) ** 2))

    error_signal = (2.0 / len(inputs)) * (guess - expected) * guess * (1.0 - guess)
    hidden_signal = (error_signal @ output_weights.T) * (1.0 - hidden ** 2)

    output_weights -= step_size * (hidden.T @ error_signal)
    output_bias -= step_size * np.sum(error_signal, axis=0, keepdims=True)
    layer1_weights -= step_size * (inputs.T @ hidden_signal)
    layer1_bias -= step_size * np.sum(hidden_signal, axis=0, keepdims=True)

print(f"Tanh Hidden Error: {error:.4f}")
print("Our Guesses:", np.round(guess.ravel(), 3))`,
  },
];

const TUTOR_QUICK_PILLS: ReadonlyArray<string> = [
  'What is an epoch?',
  'What is neuron sensitivity / weight?',
  "Explain this line like I'm 12",
  "Why can't 1 line solve XOR?",
  'What does @ do?',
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
  sapphireText: '#60a5fa',
  sapphireSoft: 'rgba(59, 130, 246, 0.14)',
  sapphireBorder: 'rgba(59, 130, 246, 0.38)',
  amber: '#f59e0b',
  amberSoft: 'rgba(245, 158, 11, 0.14)',
  amberBorder: 'rgba(245, 158, 11, 0.38)',
  emerald: '#10b981',
  emeraldText: '#34d399',
  emeraldSoft: 'rgba(16, 185, 129, 0.14)',
  emeraldBorder: 'rgba(16, 185, 129, 0.38)',
  coral: '#f43f5e',
  coralText: '#fb7185',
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

function formatSignedShort(value: number): string {
  const rounded = Math.abs(value) < 0.05 ? 0 : value;
  return rounded >= 0 ? `+${rounded.toFixed(1)}` : rounded.toFixed(1);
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

const AUTO_PAIR_MAP: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '"': '"',
  "'": "'",
};

const CLOSING_DELIM_TO_OPENER: Record<string, string> = {
  ')': '(',
  ']': '[',
  '}': '{',
  '"': '"',
  "'": "'",
};

const CLOSER_BRACKETS = new Set([')', ']', '}']);

interface AutoPairResult {
  value: string;
  caret: number;
}

/**
 * Diffs prevValue vs nextValue at caret so iOS Safari software keyboards
 * (which frequently emit key: 'Unidentified' on onKeyDown) as well as
 * hardware keyboards and symbol-bar taps all get IDE auto-closing pairs,
 * smart over-type, and smart pair backspace.
 */
function applySmartAutoPair(
  prevValue: string,
  nextValue: string,
  nextCaret: number | null
): AutoPairResult {
  const caret =
    nextCaret === null
      ? nextValue.length
      : Math.max(0, Math.min(nextValue.length, nextCaret));

  // Case 1: Exactly 1 character inserted
  if (nextValue.length === prevValue.length + 1 && caret >= 1) {
    const insertIdx = caret - 1;
    const prefixMatches = nextValue.slice(0, insertIdx) === prevValue.slice(0, insertIdx);
    const suffixMatches = nextValue.slice(caret) === prevValue.slice(insertIdx);
    if (prefixMatches && suffixMatches) {
      const ch = nextValue[insertIdx];
      const afterChar = nextValue[caret];

      if (ch === '"' || ch === "'") {
        if (afterChar === ch) {
          return {
            value: prevValue,
            caret: insertIdx + 1,
          };
        }
        return {
          value: nextValue.slice(0, caret) + ch + nextValue.slice(caret),
          caret,
        };
      }

      const closer = AUTO_PAIR_MAP[ch];
      if (closer) {
        return {
          value: nextValue.slice(0, caret) + closer + nextValue.slice(caret),
          caret,
        };
      }

      if (CLOSER_BRACKETS.has(ch) && afterChar === ch) {
        return {
          value: prevValue,
          caret: insertIdx + 1,
        };
      }
    }
  }

  // Case 2: Exactly 1 character deleted (Smart Pair Backspace)
  if (nextValue.length === prevValue.length - 1 && caret >= 0 && caret < prevValue.length) {
    const delIdx = caret;
    const prefixMatches = nextValue.slice(0, delIdx) === prevValue.slice(0, delIdx);
    const suffixMatches = nextValue.slice(delIdx) === prevValue.slice(delIdx + 1);
    if (prefixMatches && suffixMatches) {
      const deletedChar = prevValue[delIdx];
      const followingChar = nextValue[delIdx];
      if (deletedChar && AUTO_PAIR_MAP[deletedChar] === followingChar) {
        return {
          value: nextValue.slice(0, delIdx) + nextValue.slice(delIdx + 1),
          caret: delIdx,
        };
      }
    }
  }

  return { value: nextValue, caret };
}

interface GuidedMatchAnalysis {
  matchedLen: number;
  mismatchPart: string;
  pendingClosers: string;
  hasMismatch: boolean;
}

function analyzeGuidedMatch(typed: string, target: string): GuidedMatchAnalysis {
  const matchedLen = getMatchedPrefixLength(typed, target);
  if (typed.length <= matchedLen) {
    return {
      matchedLen,
      mismatchPart: '',
      pendingClosers: '',
      hasMismatch: false,
    };
  }

  const tail = typed.slice(matchedLen);
  let pendingStart = tail.length;
  while (pendingStart > 0 && CLOSING_DELIM_TO_OPENER[tail[pendingStart - 1]] !== undefined) {
    pendingStart -= 1;
  }

  const rawMismatch = tail.slice(0, pendingStart);
  const candidatePending = tail.slice(pendingStart);
  if (candidatePending.length === 0) {
    return {
      matchedLen,
      mismatchPart: rawMismatch,
      pendingClosers: '',
      hasMismatch: rawMismatch.length > 0,
    };
  }

  const beforePending = typed.slice(0, matchedLen + pendingStart);
  const openCounts: Record<string, number> = { '(': 0, '[': 0, '{': 0, '"': 0, "'": 0 };
  for (let i = 0; i < beforePending.length; i += 1) {
    const ch = beforePending[i];
    if (ch === '(' || ch === '[' || ch === '{') {
      openCounts[ch] += 1;
    } else if (ch === ')') {
      openCounts['('] = Math.max(0, openCounts['('] - 1);
    } else if (ch === ']') {
      openCounts['['] = Math.max(0, openCounts['['] - 1);
    } else if (ch === '}') {
      openCounts['{'] = Math.max(0, openCounts['{'] - 1);
    } else if (ch === '"' || ch === "'") {
      openCounts[ch] = openCounts[ch] === 0 ? 1 : 0;
    }
  }

  const targetRemaining = target.slice(matchedLen);
  let targetSearchIdx = 0;
  let validCount = 0;
  const tempCounts = { ...openCounts };

  for (let i = 0; i < candidatePending.length; i += 1) {
    const c = candidatePending[i];
    const opener = CLOSING_DELIM_TO_OPENER[c];
    const foundAt = targetRemaining.indexOf(c, targetSearchIdx);
    if (opener && tempCounts[opener] > 0 && foundAt !== -1) {
      tempCounts[opener] -= 1;
      targetSearchIdx = foundAt + 1;
      validCount += 1;
    } else {
      break;
    }
  }

  if (validCount === candidatePending.length) {
    return {
      matchedLen,
      mismatchPart: rawMismatch,
      pendingClosers: candidatePending,
      hasMismatch: rawMismatch.length > 0,
    };
  }

  return {
    matchedLen,
    mismatchPart: tail,
    pendingClosers: '',
    hasMismatch: true,
  };
}

const STAGE_TO_STEP_SPEC: Record<XorVisualStage, NeuralStepSpec> = {
  import: XOR_CURRICULUM_STEPS[0],
  data: XOR_CURRICULUM_STEPS[1],
  w1: XOR_CURRICULUM_STEPS[2],
  w2: XOR_CURRICULUM_STEPS[3],
  sigmoid: XOR_CURRICULUM_STEPS[4],
  forward: XOR_CURRICULUM_STEPS[5],
  loss: XOR_CURRICULUM_STEPS[6],
  backprop: XOR_CURRICULUM_STEPS[7],
};

interface LiveSandboxVisual {
  stage: XorVisualStage;
  liveProgress: number;
  activeTokenLabel: string;
  currentLine: string;
}

function classifySandboxLine(
  trimmed: string,
  beforeCaret: string,
  caretWord: string
): { stage: XorVisualStage; activeTokenLabel: string } | null {
  if (!trimmed || trimmed.startsWith('#')) return null;

  const lower = trimmed.toLowerCase();
  const wordLower = caretWord.toLowerCase();
  const nearCaret = beforeCaret.slice(-22).toLowerCase();

  // 1. Backprop & gradient descent updates (plain-English + classic names)
  if (
    /\berror_signal\b|\bhidden_signal\b|\bstep_size\b|\boutput_nudge\b|\blayer1_nudge\b|\bweight_nudge\b|\bd_out\b|\bd_hidden\b|\bdw\d*\b|\bgrad(?:_\w+)?\b|\.t\b|-=|\blr\b|\bepoch\b/i.test(
      trimmed
    ) ||
    /\b(error_s|hidden_s|step_s|d_o|d_h|epoc)/.test(wordLower)
  ) {
    if (trimmed.includes('-=')) {
      return { stage: 'backprop', activeTokenLabel: 'Live: weights -= step_size · nudge' };
    }
    if (/\.T\b/.test(trimmed)) {
      return { stage: 'backprop', activeTokenLabel: 'Live: hidden.T @ error_signal' };
    }
    if (/\b(step_size|lr|epoch)\b/i.test(trimmed)) {
      return { stage: 'backprop', activeTokenLabel: 'Live: Training Loop · Learn' };
    }
    return { stage: 'backprop', activeTokenLabel: 'Live: error_signal · Blame & Nudge' };
  }

  // 2. Loss / Error computation (plain-English + classic names)
  if (
    /\berror\b|\bloss\b|np\.mean|\bmean\(|\*\*\s*2\b/i.test(trimmed) ||
    /np\.me/.test(nearCaret)
  ) {
    if (/np\.mean|mean\(/i.test(trimmed)) {
      return { stage: 'loss', activeTokenLabel: 'Live: np.mean((expected - guess)²)' };
    }
    return { stage: 'loss', activeTokenLabel: 'Live: error · Average Miss' };
  }

  // 3. Cursor-focused squash / activation token inside compound expressions
  if (
    /(?:^|\.)(squa|squash|sig|sigmoid|tanh|relu|maximum|exp)/.test(wordLower) ||
    /(squash|sigmoid|np\.exp|tanh|relu|maximum)\s*\(?$/.test(nearCaret)
  ) {
    if (wordLower.includes('tanh') || nearCaret.includes('tanh')) {
      return { stage: 'sigmoid', activeTokenLabel: 'Live: np.tanh(score) · Squash' };
    }
    if (
      wordLower.includes('relu') ||
      wordLower.includes('max') ||
      nearCaret.includes('relu') ||
      nearCaret.includes('maximum')
    ) {
      return { stage: 'sigmoid', activeTokenLabel: 'Live: ReLU max(0, score) · Squash' };
    }
    if (nearCaret.includes('np.exp')) {
      return { stage: 'sigmoid', activeTokenLabel: 'Live: np.exp(-score) · S-Curve' };
    }
    return { stage: 'sigmoid', activeTokenLabel: 'Live: squash(score) · 0%–100%' };
  }

  // 4. Forward matrix multiply & hidden / guess signals
  if (
    /@|np\.dot|\bdot\(|\bmatmul\b|\bhidden\b|\braw_scores\b|\bguess\b|\ba1\b|\bz1\b|\by_hat\b/.test(
      trimmed
    )
  ) {
    if (/@/.test(trimmed) || /np\.dot|\bmatmul\b/.test(trimmed)) {
      const hasOutputWeights = /\boutput_weights\b|\bW2\b/.test(trimmed);
      return {
        stage: 'forward',
        activeTokenLabel: hasOutputWeights
          ? 'Live: hidden @ output_weights → guess'
          : 'Live: inputs @ layer1_weights → hidden',
      };
    }
    if (/\bguess\b|\by_hat\b/.test(trimmed)) {
      return { stage: 'forward', activeTokenLabel: 'Live: guess · Final Answer' };
    }
    return { stage: 'forward', activeTokenLabel: 'Live: hidden · Forward Pass' };
  }

  // 5. Pure squash / activation definitions without @
  if (/squash|sigmoid|np\.exp|tanh|relu|maximum|\bscore\b/.test(lower)) {
    if (lower.includes('tanh')) {
      return { stage: 'sigmoid', activeTokenLabel: 'Live: np.tanh(score) · Squash' };
    }
    if (lower.includes('relu') || lower.includes('maximum')) {
      return { stage: 'sigmoid', activeTokenLabel: 'Live: ReLU max(0, score)' };
    }
    return { stage: 'sigmoid', activeTokenLabel: 'Live: squash(score) · S-Curve' };
  }

  // 6. Output layer weights (output_weights / output_bias / W2 / b2)
  if (/\boutput_weights\b|\boutput_bias\b|\bW2\b|\bb2\b/.test(trimmed)) {
    return { stage: 'w2', activeTokenLabel: 'Live: output_weights (4×1) · Final Guess' };
  }

  // 7. Hidden layer weights (layer1_weights / layer1_bias / W1 / b1 / randn / zeros)
  if (
    /\blayer1_weights\b|\blayer1_bias\b|\bW1\b|\bb1\b|randn|zeros|\brand/.test(trimmed)
  ) {
    if (/randn/.test(trimmed)) {
      return { stage: 'w1', activeTokenLabel: 'Live: np.random.randn(2, 4) · 4 Detectors' };
    }
    if (/zeros/.test(trimmed)) {
      return { stage: 'w1', activeTokenLabel: 'Live: np.zeros · Bias Offsets' };
    }
    return { stage: 'w1', activeTokenLabel: 'Live: layer1_weights (2×4) · Detectors' };
  }

  // 8. Data / XOR input & expected arrays (inputs / expected / X / y)
  if (
    /\binputs\b|\bexpected\b|np\.array|np\.ar|\b[Xy]\s*=|\[\s*\[/.test(trimmed)
  ) {
    if (/\bexpected\b|\by\s*=/.test(trimmed)) {
      return { stage: 'data', activeTokenLabel: 'Live: expected (4×1) · True Answers' };
    }
    return { stage: 'data', activeTokenLabel: 'Live: inputs (4×2) · 4 XOR Questions' };
  }

  // 9. Imports / seed
  if (/import\s+n|numpy|\bimport\b|seed/.test(lower)) {
    return { stage: 'import', activeTokenLabel: 'Live: import numpy as np · Vector Engine' };
  }

  if (/\bprint\s*\(/.test(trimmed)) {
    return { stage: 'loss', activeTokenLabel: 'Live: print() · Inspect Numbers' };
  }

  return null;
}

function detectLiveSandboxVisual(code: string, caretPos: number): LiveSandboxVisual {
  const safeCaret = Math.max(0, Math.min(code.length, caretPos));
  const before = code.slice(0, safeCaret);
  const lineStart = before.lastIndexOf('\n') + 1;
  const afterNewline = code.indexOf('\n', safeCaret);
  const lineEnd = afterNewline === -1 ? code.length : afterNewline;

  const currentLine = code.slice(lineStart, lineEnd);
  const trimmed = currentLine.trim();
  const caretCol = Math.max(0, Math.min(currentLine.length, safeCaret - lineStart));
  const beforeCaret = currentLine.slice(0, caretCol);

  const leftWordMatch = beforeCaret.match(/[A-Za-z_][A-Za-z0-9_.]*$/);
  const rightWordMatch = currentLine.slice(caretCol).match(/^[A-Za-z0-9_.]+/);
  const caretWord = `${leftWordMatch?.[0] ?? ''}${rightWordMatch?.[0] ?? ''}`;

  const directMatch = classifySandboxLine(trimmed, beforeCaret, caretWord);
  if (directMatch) {
    const lenProgress = clamp01(trimmed.length / 24);
    const hasCompleteCall = /\([^)]*\)/.test(trimmed) || /=\s*\S+/.test(trimmed);
    const liveProgress = Math.max(
      0.28,
      Math.min(1, 0.28 + lenProgress * 0.6 + (hasCompleteCall ? 0.12 : 0))
    );
    return {
      stage: directMatch.stage,
      liveProgress,
      activeTokenLabel: directMatch.activeTokenLabel,
      currentLine: trimmed,
    };
  }

  const prevLines = code.slice(0, lineStart).split('\n');
  for (let i = prevLines.length - 1; i >= 0; i -= 1) {
    const candidate = prevLines[i].trim();
    const matched = classifySandboxLine(candidate, candidate, '');
    if (matched) {
      return {
        stage: matched.stage,
        liveProgress: 0.92,
        activeTokenLabel: matched.activeTokenLabel,
        currentLine: candidate,
      };
    }
  }

  return {
    stage: 'import',
    liveProgress: 0.28,
    activeTokenLabel: 'Live: Tap any line to X-Ray',
    currentLine: trimmed,
  };
}

function getCpuBadgeLabel(stage: XorVisualStage, progress: number): {
  label: string;
  active: boolean;
  tone: 'blue' | 'gold' | 'emerald' | 'rose';
} {
  if (progress <= 0) {
    return { label: 'LAB · READY', active: false, tone: 'blue' };
  }
  switch (stage) {
    case 'import':
      return {
        label: progress >= 0.55 ? 'ENGINE · 8× PARALLEL' : 'ENGINE · LOADING NP',
        active: true,
        tone: 'blue',
      };
    case 'data':
      return { label: 'RAM · 4 XOR ROWS', active: true, tone: 'blue' };
    case 'w1':
    case 'w2':
      return { label: 'KNOBS · RANDOM INIT', active: true, tone: 'gold' };
    case 'sigmoid':
      return { label: 'SQUASH · 0%..100%', active: true, tone: 'emerald' };
    case 'forward':
      return { label: 'FLOW · @ MULTIPLY', active: true, tone: 'blue' };
    case 'loss':
      return { label: 'SCORE · MSE ERROR', active: true, tone: 'rose' };
    case 'backprop':
      return { label: 'LEARN · NUDGE DOWNHILL', active: true, tone: 'gold' };
  }
}

function interpolateProbColor(p: number): string {
  const clamped = clamp01(p);
  if (clamped < 0.5) {
    const t = clamped / 0.5;
    const r = Math.round(190 * (1 - t) + 28 * t);
    const g = Math.round(45 * (1 - t) + 36 * t);
    const b = Math.round(78 * (1 - t) + 54 * t);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const t = (clamped - 0.5) / 0.5;
  const r = Math.round(28 * (1 - t) + 37 * t);
  const g = Math.round(36 * (1 - t) + 122 * t);
  const b = Math.round(54 * (1 - t) + 245 * t);
  return `rgb(${r}, ${g}, ${b})`;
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
      label: 'Loading NumPy Engine (~10MB, cached once)…',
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

  // Step 2: inputs & expected
  if (stepIdx >= 1) {
    lines.push(resolveStepLine(1));
    lines.push('expected = np.array([[0],[1],[1],[0]])');
    if (stepIdx === 1) {
      lines.push('print("inputs shape:", inputs.shape, "| RAM:", inputs.nbytes, "B")');
      lines.push('print("expected shape:", expected.shape, "| RAM:", expected.nbytes, "B")');
      return lines.join('\n');
    }
  }

  // Step 3: layer1_weights
  if (stepIdx >= 2) {
    lines.push(resolveStepLine(2));
    lines.push('layer1_bias = np.zeros((1, 4))');
    if (stepIdx === 2) {
      lines.push(
        'print("layer1_weights shape:", layer1_weights.shape, "| RAM:", layer1_weights.nbytes, "B")'
      );
      lines.push('print("layer1_weights[0]:", np.round(layer1_weights[0], 3))');
      return lines.join('\n');
    }
  }

  // Step 4: output_weights
  if (stepIdx >= 3) {
    lines.push(resolveStepLine(3));
    lines.push('output_bias = np.zeros((1, 1))');
    if (stepIdx === 3) {
      lines.push(
        'print("output_weights shape:", output_weights.shape, "| RAM:", output_weights.nbytes, "B")'
      );
      lines.push('print("output_weights:", np.round(output_weights.ravel(), 3))');
      return lines.join('\n');
    }
  }

  // Step 5: squash
  if (stepIdx >= 4) {
    lines.push(resolveStepLine(4));
    if (stepIdx === 4) {
      lines.push('probe = np.array([-2.0, 0.0, 2.0])');
      lines.push('print("squash([-2, 0, 2]):", np.round(squash(probe), 4))');
      return lines.join('\n');
    }
  }

  // Step 6: hidden & guess
  if (stepIdx >= 5) {
    lines.push(resolveStepLine(5));
    lines.push('guess = squash(hidden @ output_weights + output_bias)');
    if (stepIdx === 5) {
      lines.push('print("hidden shape:", hidden.shape, "| RAM:", hidden.nbytes, "B")');
      lines.push('print("guess:", np.round(guess.ravel(), 4))');
      return lines.join('\n');
    }
  }

  // Step 7: error
  if (stepIdx >= 6) {
    lines.push(resolveStepLine(6));
    if (stepIdx === 6) {
      lines.push('print("guess:", np.round(guess.ravel(), 4))');
      lines.push('print(f"Average Error (MSE): {error:.4f}")');
      return lines.join('\n');
    }
  }

  // Step 8: backprop update
  if (stepIdx >= 7) {
    lines.push('step_size = 1.2');
    lines.push('error_signal = (2 / len(inputs)) * (guess - expected) * guess * (1 - guess)');
    lines.push('weights_before = output_weights.copy()');
    lines.push(resolveStepLine(7));
    lines.push('print(f"Error before nudge: {error:.4f}")');
    lines.push('print("nudge:", np.round((output_weights - weights_before).ravel(), 4))');
    lines.push('print("output_weights updated:", np.round(output_weights.ravel(), 4))');
  }

  return lines.join('\n');
}

const MATH_KEYWORD_REGEX =
  /\b(inputs|expected|layer1_weights|output_weights|weights|step_size|error_signal|hidden|squash|guess|error|score|blame|np)\b/g;

function getSemanticTokenColor(token: string): string {
  if (token === 'inputs' || token === 'np') return PALETTE.sapphireText;
  if (
    token === 'layer1_weights' ||
    token === 'output_weights' ||
    token === 'weights' ||
    token === 'step_size'
  ) {
    return PALETTE.amber;
  }
  if (token === 'hidden' || token === 'squash' || token === 'score') {
    return PALETTE.emeraldText;
  }
  return PALETTE.coralText;
}

function renderColorCodedFormula(text: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  MATH_KEYWORD_REGEX.lastIndex = 0;
  while ((match = MATH_KEYWORD_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const word = match[0];
    parts.push(
      <span
        key={`${match.index}-${word}`}
        style={{ color: getSemanticTokenColor(word), fontWeight: 700 }}
      >
        {word}
      </span>
    );
    lastIndex = match.index + word.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function renderInlineTutorFormatting(line: string): React.ReactNode {
  const segments = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return segments.map((seg, idx) => {
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return (
        <strong key={idx} style={{ color: PALETTE.ivory, fontWeight: 700 }}>
          {seg.slice(2, -2)}
        </strong>
      );
    }
    if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
      return (
        <code
          key={idx}
          style={{
            fontFamily: MONO_FONT,
            fontSize: '0.92em',
            padding: '1px 5px',
            borderRadius: 5,
            background: 'rgba(59, 130, 246, 0.16)',
            color: '#93c5fd',
          }}
        >
          {seg.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{seg}</React.Fragment>;
  });
}

function renderTutorText(text: string): React.ReactNode {
  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {blocks.map((block, bIdx) => {
        const isTip = block.startsWith('_') && block.endsWith('_') && block.length > 2;
        const cleanBlock = isTip ? block.slice(1, -1) : block;
        const lines = cleanBlock.split('\n');
        return (
          <div
            key={bIdx}
            style={{
              fontSize: isTip ? 12 : 13.5,
              lineHeight: 1.5,
              color: isTip ? '#fcd34d' : '#e2e8f0',
              fontStyle: isTip ? 'italic' : 'normal',
            }}
          >
            {lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInlineTutorFormatting(line)}
              </React.Fragment>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/* ============================================================================
 * 1-to-1 Tailored Visuals for Each of the 8 Visual Stages
 * ============================================================================ */

interface StageVisualProps {
  stage: XorVisualStage;
  stageProgress: number;
  net: XorNetwork;
  forwardPass: XorForwardPass;
  allPasses: ReadonlyArray<XorForwardPass>;
  activeInputIdx: number;
  selectedHiddenIdx: number;
  onSelectHiddenIdx: (idx: number) => void;
  decisionGrid: number[][];
  syncedFromPython: boolean;
}

const W1_BADGE_TS: ReadonlyArray<ReadonlyArray<number>> = [
  [0.3, 0.72, 0.3, 0.72],
  [0.52, 0.52, 0.3, 0.72],
];

const W2_BADGE_TS: ReadonlyArray<number> = [0.36, 0.62, 0.36, 0.62];

const StageVisual: React.FC<StageVisualProps> = ({
  stage,
  stageProgress,
  net,
  forwardPass,
  allPasses,
  activeInputIdx,
  selectedHiddenIdx,
  onSelectHiddenIdx,
  decisionGrid,
  syncedFromPython,
}) => {
  const activePreset = XOR_INPUT_PRESETS[activeInputIdx] ?? XOR_INPUT_PRESETS[1];

  // 1. IMPORT: Python Loop (1-by-1) vs NumPy Vector Engine (8 numbers at once)
  if (stage === 'import') {
    const litCount = Math.max(1, Math.round(stageProgress * 8));
    const parallelLit = stageProgress >= 0.45;
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 8,
          width: '100%',
          minWidth: 0,
        }}
      >
        {/* Python Loop (Slow 1-by-1) */}
        <div
          style={{
            padding: '8px',
            borderRadius: 10,
            background: 'rgba(255, 255, 255, 0.025)',
            border: `1px solid ${PALETTE.hairline}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 4,
              fontFamily: MONO_FONT,
              fontSize: 10.5,
            }}
          >
            <span style={{ color: PALETTE.slate, fontWeight: 700 }}>Python Loop</span>
            <span style={{ color: PALETTE.amber, fontWeight: 700 }}>1 by 1</span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 4,
            }}
          >
            {Array.from({ length: 8 }).map((_, idx) => {
              const stepNum = idx + 1;
              const isCursor = idx === (litCount - 1) % 8;
              return (
                <div
                  key={`loop-${idx}`}
                  style={{
                    height: 22,
                    borderRadius: 5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: MONO_FONT,
                    fontSize: 10,
                    fontWeight: 700,
                    background: isCursor ? PALETTE.amberSoft : 'rgba(255,255,255,0.03)',
                    border: `1px solid ${isCursor ? PALETTE.amberBorder : PALETTE.hairline}`,
                    color: isCursor ? '#fcd34d' : PALETTE.dim,
                  }}
                >
                  #{stepNum}
                </div>
              );
            })}
          </div>
          <div style={{ fontSize: 10.5, color: PALETTE.dim, fontFamily: MONO_FONT }}>
            8 separate steps
          </div>
        </div>

        {/* NumPy Vector Engine (8 at once) */}
        <div
          style={{
            padding: '8px',
            borderRadius: 10,
            background: parallelLit ? 'rgba(59, 130, 246, 0.10)' : 'rgba(255, 255, 255, 0.025)',
            border: `1px solid ${parallelLit ? PALETTE.sapphireBorder : PALETTE.hairline}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            minWidth: 0,
            transition: 'all 180ms ease',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 4,
              fontFamily: MONO_FONT,
              fontSize: 10.5,
            }}
          >
            <span style={{ color: '#93c5fd', fontWeight: 700 }}>NumPy (np)</span>
            <span style={{ color: parallelLit ? PALETTE.emeraldText : PALETTE.dim, fontWeight: 700 }}>
              {parallelLit ? 'ALL 8 AT ONCE' : 'LOADING…'}
            </span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: 4,
              padding: 3,
              borderRadius: 7,
              background: parallelLit ? 'rgba(16, 185, 129, 0.12)' : 'transparent',
              border: `1px solid ${parallelLit ? PALETTE.emeraldBorder : 'transparent'}`,
            }}
          >
            {Array.from({ length: 8 }).map((_, idx) => {
              const active = stageProgress > 0 && idx < litCount;
              return (
                <div
                  key={`vec-${idx}`}
                  style={{
                    height: 19,
                    borderRadius: 4,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: MONO_FONT,
                    fontSize: 9.5,
                    fontWeight: 700,
                    background: active ? 'rgba(59, 130, 246, 0.30)' : 'rgba(255,255,255,0.03)',
                    border: `1px solid ${active ? '#60a5fa' : PALETTE.hairline}`,
                    color: active ? '#eff6ff' : PALETTE.dim,
                    transition: 'all 120ms ease',
                  }}
                >
                  ⚡
                </div>
              );
            })}
          </div>
          <div
            style={{
              fontSize: 10.5,
              color: parallelLit ? '#6ee7b7' : PALETTE.slate,
              fontFamily: MONO_FONT,
              fontWeight: 600,
            }}
          >
            8 numbers in 1 shot
          </div>
        </div>
      </div>
    );
  }

  // 2. DATA: XOR 2D Scatter Plot + Dashed Red Straight-Line Failure + 4-Row RAM Table
  if (stage === 'data') {
    const thresholds = [0.18, 0.4, 0.65, 0.86];
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 1fr)',
          gap: 8,
          alignItems: 'center',
          width: '100%',
          minWidth: 0,
        }}
      >
        {/* XOR 2D Scatter Plot */}
        <div
          style={{
            padding: '4px 6px',
            borderRadius: 10,
            background: 'rgba(9, 12, 18, 0.72)',
            border: `1px solid ${PALETTE.hairline}`,
            minWidth: 0,
          }}
        >
          <svg
            viewBox="0 0 164 128"
            role="img"
            aria-label="XOR 2D scatter plot showing why 1 straight line cannot separate the corners"
            style={{ width: '100%', height: 'auto', maxHeight: 118, display: 'block' }}
          >
            {/* Grid box */}
            <rect
              x="26"
              y="12"
              width="112"
              height="88"
              rx="6"
              fill="rgba(255,255,255,0.02)"
              stroke="rgba(255,255,255,0.12)"
            />
            <line
              x1="82"
              y1="12"
              x2="82"
              y2="100"
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="3 3"
            />
            <line
              x1="26"
              y1="56"
              x2="138"
              y2="56"
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="3 3"
            />

            {/* Dashed red line showing 1 straight line fails */}
            <line
              x1="32"
              y1="78"
              x2="132"
              y2="24"
              stroke={PALETTE.coral}
              strokeWidth="2"
              strokeDasharray="5 4"
              opacity={stageProgress >= 0.4 ? 0.9 : 0.35}
            />
            <rect
              x="36"
              y="43"
              width="92"
              height="16"
              rx="4"
              fill="rgba(244, 63, 94, 0.22)"
              stroke={PALETTE.coralBorder}
            />
            <text
              x="82"
              y="54"
              textAnchor="middle"
              fill="#fda4af"
              fontSize="8.5"
              fontWeight="700"
              fontFamily={MONO_FONT}
            >
              1 line can&apos;t split!
            </text>

            {/* 4 XOR Dots */}
            {XOR_INPUT_PRESETS.map((pt, idx) => {
              const cx = 42 + pt.x[0] * 80;
              const cy = 84 - pt.x[1] * 56;
              const revealed = stageProgress === 0 || stageProgress >= thresholds[idx];
              const isSelected = idx === activeInputIdx;
              return (
                <g key={pt.label} opacity={revealed ? 1 : 0.22}>
                  {isSelected && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={12}
                      fill="none"
                      stroke={PALETTE.amber}
                      strokeWidth={2}
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={8}
                    fill={pt.y === 1 ? PALETTE.sapphire : PALETTE.coral}
                    stroke="#090c12"
                    strokeWidth={1.6}
                  />
                  <text
                    x={cx}
                    y={cy + 3}
                    textAnchor="middle"
                    fill={PALETTE.ivory}
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily={MONO_FONT}
                  >
                    {pt.y}
                  </text>
                </g>
              );
            })}

            {/* Axis labels */}
            <text
              x="82"
              y="118"
              textAnchor="middle"
              fill={PALETTE.sapphireText}
              fontSize="8.5"
              fontWeight="600"
              fontFamily={MONO_FONT}
            >
              input 1 (0 → 1)
            </text>
            <text
              x="12"
              y="56"
              textAnchor="middle"
              fill={PALETTE.sapphireText}
              fontSize="8.5"
              fontWeight="600"
              fontFamily={MONO_FONT}
              transform="rotate(-90 12 56)"
            >
              input 2
            </text>
          </svg>
        </div>

        {/* 4-Row RAM Input Table */}
        <div
          style={{
            borderRadius: 10,
            background: 'rgba(9, 12, 18, 0.72)',
            border: `1px solid ${PALETTE.hairline}`,
            overflow: 'hidden',
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto',
              padding: '4px 8px',
              background: 'rgba(255,255,255,0.03)',
              borderBottom: `1px solid ${PALETTE.hairline}`,
              fontFamily: MONO_FONT,
              fontSize: 10,
              fontWeight: 700,
            }}
          >
            <span style={{ color: PALETTE.sapphireText }}>inputs[row]</span>
            <span style={{ color: PALETTE.coralText }}>expected</span>
          </div>
          {XOR_INPUT_PRESETS.map((pt, idx) => {
            const revealed = stageProgress >= thresholds[idx];
            const isSelected = idx === activeInputIdx;
            return (
              <div
                key={`row-${pt.label}`}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto',
                  alignItems: 'center',
                  padding: '4px 8px',
                  borderBottom: idx < 3 ? `1px solid ${PALETTE.hairline}` : 'none',
                  background: isSelected
                    ? 'rgba(59, 130, 246, 0.16)'
                    : revealed
                      ? 'rgba(16, 185, 129, 0.05)'
                      : 'transparent',
                  opacity: revealed || stageProgress === 0 ? 1 : 0.35,
                  fontFamily: MONO_FONT,
                  fontSize: 11,
                  transition: 'all 140ms ease',
                }}
              >
                <span style={{ color: isSelected ? '#eff6ff' : PALETTE.ivory, fontWeight: 600 }}>
                  [{pt.x[0]}, {pt.x[1]}]
                </span>
                <span
                  style={{
                    color: pt.y === 1 ? '#60a5fa' : '#fb7185',
                    fontWeight: 700,
                  }}
                >
                  → {pt.y}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 3. W1: Focused 2 Inputs -> 4 Hidden Detectors SVG with all 8 actual random weights labeled
  if (stage === 'w1') {
    const inPos = [
      { x: 46, y: 44, label: 'in₁' },
      { x: 46, y: 112, label: 'in₂' },
    ];
    const hidPos = [
      { x: 310, y: 22, label: 'h₁' },
      { x: 310, y: 56, label: 'h₂' },
      { x: 310, y: 90, label: 'h₃' },
      { x: 310, y: 124, label: 'h₄' },
    ];

    return (
      <svg
        viewBox="0 0 360 148"
        role="img"
        aria-label="2 inputs connecting to 4 hidden detectors with 8 labeled weights"
        style={{ width: '100%', height: 'auto', maxHeight: 138, display: 'block' }}
      >
        <text
          x="46"
          y="12"
          textAnchor="middle"
          fill={PALETTE.sapphireText}
          fontSize="8.5"
          fontWeight="700"
          fontFamily={MONO_FONT}
        >
          INPUTS (2)
        </text>
        <text
          x="180"
          y="12"
          textAnchor="middle"
          fill={PALETTE.amber}
          fontSize="8.5"
          fontWeight="700"
          fontFamily={MONO_FONT}
        >
          layer1_weights (2×4 = 8 knobs)
        </text>
        <text
          x="310"
          y="12"
          textAnchor="middle"
          fill={PALETTE.emeraldText}
          fontSize="8.5"
          fontWeight="700"
          fontFamily={MONO_FONT}
        >
          DETECTORS (4)
        </text>

        {inPos.map((inNode, i) =>
          hidPos.map((hidNode, j) => {
            const edgeIdx = i * 4 + j;
            const weight = net.w1[i][j];
            const reveal =
              stageProgress <= 0 ? 0.18 : clamp01((stageProgress * 8 - edgeIdx) * 1.45);
            const isPositive = weight >= 0;
            const strokeColor = isPositive ? PALETTE.sapphireText : PALETTE.coralText;
            const t = W1_BADGE_TS[i][j];
            const lx = inNode.x + (hidNode.x - inNode.x) * t;
            const ly = inNode.y + (hidNode.y - inNode.y) * t;

            return (
              <g key={`w1-edge-${i}-${j}`}>
                <line
                  x1={inNode.x + 15}
                  y1={inNode.y}
                  x2={hidNode.x - 13}
                  y2={hidNode.y}
                  stroke="rgba(148, 163, 184, 0.2)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                {reveal > 0 && (
                  <line
                    x1={inNode.x + 15}
                    y1={inNode.y}
                    x2={hidNode.x - 13}
                    y2={hidNode.y}
                    stroke={strokeColor}
                    strokeWidth={1.1 + Math.min(2.2, Math.abs(weight) * 0.7)}
                    strokeLinecap="round"
                    opacity={0.25 + 0.7 * reveal}
                  />
                )}
                {reveal > 0.25 && (
                  <g opacity={reveal}>
                    <rect
                      x={lx - 18}
                      y={ly - 7}
                      width="36"
                      height="14"
                      rx="4"
                      fill="#0b0f19"
                      stroke={isPositive ? PALETTE.sapphireBorder : PALETTE.coralBorder}
                      strokeWidth="0.9"
                    />
                    <text
                      x={lx}
                      y={ly + 3}
                      textAnchor="middle"
                      fill={isPositive ? '#93c5fd' : '#fda4af'}
                      fontSize="8"
                      fontWeight="700"
                      fontFamily={MONO_FONT}
                    >
                      {formatSigned(weight)}
                    </text>
                  </g>
                )}
              </g>
            );
          })
        )}

        {inPos.map((node, i) => {
          const val = activePreset.x[i];
          return (
            <g key={node.label}>
              <circle
                cx={node.x}
                cy={node.y}
                r={15}
                fill={val === 1 ? 'rgba(59, 130, 246, 0.22)' : PALETTE.elevated}
                stroke={PALETTE.sapphireText}
                strokeWidth={1.8}
              />
              <text
                x={node.x}
                y={node.y - 1.5}
                textAnchor="middle"
                fill={PALETTE.ivory}
                fontSize="8.5"
                fontWeight="700"
                fontFamily={MONO_FONT}
              >
                {node.label}
              </text>
              <text
                x={node.x}
                y={node.y + 8.5}
                textAnchor="middle"
                fill="#93c5fd"
                fontSize="8.5"
                fontWeight="700"
                fontFamily={MONO_FONT}
              >
                {val}
              </text>
            </g>
          );
        })}

        {hidPos.map((node) => (
          <g key={node.label}>
            <circle
              cx={node.x}
              cy={node.y}
              r={12}
              fill="rgba(16, 185, 129, 0.14)"
              stroke={PALETTE.emeraldText}
              strokeWidth={1.6}
            />
            <text
              x={node.x}
              y={node.y + 3.5}
              textAnchor="middle"
              fill={PALETTE.ivory}
              fontSize="8.5"
              fontWeight="700"
              fontFamily={MONO_FONT}
            >
              {node.label}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  // 4. W2: Focused 4 Hidden Detectors -> 1 Final Guess SVG with 4 actual weights labeled
  if (stage === 'w2') {
    const hidPos = [
      { x: 58, y: 24, label: 'h₁' },
      { x: 58, y: 54, label: 'h₂' },
      { x: 58, y: 84, label: 'h₃' },
      { x: 58, y: 114, label: 'h₄' },
    ];
    const outPos = { x: 300, y: 69 };

    return (
      <svg
        viewBox="0 0 360 138"
        role="img"
        aria-label="4 hidden detectors connecting to 1 final guess with 4 labeled output weights"
        style={{ width: '100%', height: 'auto', maxHeight: 132, display: 'block' }}
      >
        <text
          x="58"
          y="10"
          textAnchor="middle"
          fill={PALETTE.emeraldText}
          fontSize="8.5"
          fontWeight="700"
          fontFamily={MONO_FONT}
        >
          DETECTORS (4)
        </text>
        <text
          x="180"
          y="10"
          textAnchor="middle"
          fill={PALETTE.amber}
          fontSize="8.5"
          fontWeight="700"
          fontFamily={MONO_FONT}
        >
          output_weights (4×1 trust knobs)
        </text>
        <text
          x="300"
          y="10"
          textAnchor="middle"
          fill={PALETTE.coralText}
          fontSize="8.5"
          fontWeight="700"
          fontFamily={MONO_FONT}
        >
          FINAL GUESS
        </text>

        {hidPos.map((hidNode, j) => {
          const weight = net.w2[j];
          const reveal = stageProgress <= 0 ? 0.2 : clamp01((stageProgress * 4 - j) * 1.4);
          const isPositive = weight >= 0;
          const strokeColor = isPositive ? PALETTE.amber : PALETTE.coralText;
          const t = W2_BADGE_TS[j];
          const lx = hidNode.x + (outPos.x - hidNode.x) * t;
          const ly = hidNode.y + (outPos.y - hidNode.y) * t;

          return (
            <g key={`w2-edge-${j}`}>
              <line
                x1={hidNode.x + 14}
                y1={hidNode.y}
                x2={outPos.x - 18}
                y2={outPos.y}
                stroke="rgba(148, 163, 184, 0.2)"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              {reveal > 0 && (
                <line
                  x1={hidNode.x + 14}
                  y1={hidNode.y}
                  x2={outPos.x - 18}
                  y2={outPos.y}
                  stroke={strokeColor}
                  strokeWidth={1.3 + Math.min(2.5, Math.abs(weight) * 0.8)}
                  strokeLinecap="round"
                  opacity={0.25 + 0.72 * reveal}
                />
              )}
              {reveal > 0.25 && (
                <g opacity={reveal}>
                  <rect
                    x={lx - 20}
                    y={ly - 7.5}
                    width="40"
                    height="15"
                    rx="4"
                    fill="#0b0f19"
                    stroke={isPositive ? PALETTE.amberBorder : PALETTE.coralBorder}
                    strokeWidth="0.9"
                  />
                  <text
                    x={lx}
                    y={ly + 3}
                    textAnchor="middle"
                    fill={isPositive ? '#fcd34d' : '#fda4af'}
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily={MONO_FONT}
                  >
                    {formatSigned(weight)}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {hidPos.map((node, j) => {
          const act = forwardPass.a1[j] ?? 0.5;
          return (
            <g key={node.label}>
              <circle
                cx={node.x}
                cy={node.y}
                r={12}
                fill="rgba(16, 185, 129, 0.16)"
                stroke={PALETTE.emeraldText}
                strokeWidth={1.5}
              />
              <text
                x={node.x}
                y={node.y - 1.5}
                textAnchor="middle"
                fill={PALETTE.ivory}
                fontSize="8"
                fontWeight="700"
                fontFamily={MONO_FONT}
              >
                {node.label}
              </text>
              <text
                x={node.x}
                y={node.y + 7.5}
                textAnchor="middle"
                fill="#6ee7b7"
                fontSize="7.2"
                fontWeight="700"
                fontFamily={MONO_FONT}
              >
                {act.toFixed(2)}
              </text>
            </g>
          );
        })}

        <g>
          <circle
            cx={outPos.x}
            cy={outPos.y}
            r={18}
            fill="rgba(244, 63, 94, 0.14)"
            stroke={PALETTE.coralText}
            strokeWidth={1.8}
          />
          <text
            x={outPos.x}
            y={outPos.y - 2}
            textAnchor="middle"
            fill={PALETTE.ivory}
            fontSize="9"
            fontWeight="700"
            fontFamily={MONO_FONT}
          >
            guess
          </text>
          <text
            x={outPos.x}
            y={outPos.y + 9.5}
            textAnchor="middle"
            fill="#fda4af"
            fontSize="9"
            fontWeight="700"
            fontFamily={MONO_FONT}
          >
            {forwardPass.yHat.toFixed(2)}
          </text>
        </g>
      </svg>
    );
  }

  // 5. SIGMOID / SQUASH: Big Clear Interactive S-Curve Graph (-6..+6 vs 0%..100%)
  if (stage === 'sigmoid') {
    const left = 36;
    const right = 324;
    const top = 16;
    const bottom = 104;
    const plotW = right - left;
    const plotH = bottom - top;

    const toSvgX = (score: number) => left + ((Math.max(-6, Math.min(6, score)) + 6) / 12) * plotW;
    const toSvgY = (prob: number) => bottom - clamp01(prob) * plotH;

    const fullPathPts: string[] = [];
    const activePathPts: string[] = [];
    const sweepMax = -6 + 12 * (stageProgress <= 0 ? 1 : stageProgress);
    for (let i = 0; i <= 48; i += 1) {
      const s = -6 + (i / 48) * 12;
      const p = sigmoidScalar(s);
      const cmd = `${i === 0 ? 'M' : 'L'}${toSvgX(s).toFixed(1)},${toSvgY(p).toFixed(1)}`;
      fullPathPts.push(cmd);
      if (s <= sweepMax + 0.01) {
        activePathPts.push(cmd);
      }
    }

    const rawScore = forwardPass.z1[selectedHiddenIdx] ?? 0;
    const squashed = forwardPass.a1[selectedHiddenIdx] ?? sigmoidScalar(rawScore);
    const dotX = toSvgX(rawScore);
    const dotY = toSvgY(squashed);

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%', minWidth: 0 }}>
        {/* Interactive detector picker */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              fontFamily: MONO_FONT,
              fontSize: 10.5,
              color: PALETTE.emeraldText,
              fontWeight: 700,
            }}
          >
            Tap detector to plot its live score:
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            {[0, 1, 2, 3].map((idx) => {
              const active = idx === selectedHiddenIdx;
              return (
                <button
                  key={`sig-h-${idx}`}
                  type="button"
                  onClick={() => onSelectHiddenIdx(idx)}
                  aria-label={`Inspect hidden detector h${idx + 1} on S-curve`}
                  style={{
                    minHeight: 44,
                    minWidth: 44,
                    padding: '0 8px',
                    borderRadius: 8,
                    fontFamily: MONO_FONT,
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: active ? PALETTE.emeraldSoft : PALETTE.elevated,
                    border: `1px solid ${active ? PALETTE.emeraldBorder : PALETTE.hairline}`,
                    color: active ? '#6ee7b7' : PALETTE.slate,
                  }}
                >
                  h{idx + 1}
                </button>
              );
            })}
          </div>
        </div>

        <svg
          viewBox="0 0 340 124"
          role="img"
          aria-label="Interactive S-curve graph converting raw score from -6 to +6 into 0% to 100%"
          style={{ width: '100%', height: 'auto', maxHeight: 122, display: 'block' }}
        >
          {/* Plot grid */}
          <line x1={left} y1={top} x2={left} y2={bottom} stroke="rgba(255,255,255,0.18)" />
          <line x1={left} y1={bottom} x2={right} y2={bottom} stroke="rgba(255,255,255,0.18)" />
          <line
            x1={left}
            y1={toSvgY(0.5)}
            x2={right}
            y2={toSvgY(0.5)}
            stroke="rgba(255,255,255,0.12)"
            strokeDasharray="4 3"
          />
          <line
            x1={left}
            y1={top}
            x2={right}
            y2={top}
            stroke="rgba(255,255,255,0.08)"
            strokeDasharray="3 3"
          />
          <line
            x1={toSvgX(0)}
            y1={top}
            x2={toSvgX(0)}
            y2={bottom}
            stroke="rgba(255,255,255,0.14)"
            strokeDasharray="4 3"
          />

          {/* Y-axis labels */}
          <text
            x={left - 5}
            y={top + 4}
            textAnchor="end"
            fill={PALETTE.slate}
            fontSize="8.5"
            fontFamily={MONO_FONT}
          >
            100%
          </text>
          <text
            x={left - 5}
            y={toSvgY(0.5) + 3}
            textAnchor="end"
            fill={PALETTE.slate}
            fontSize="8.5"
            fontFamily={MONO_FONT}
          >
            50%
          </text>
          <text
            x={left - 5}
            y={bottom + 3}
            textAnchor="end"
            fill={PALETTE.slate}
            fontSize="8.5"
            fontFamily={MONO_FONT}
          >
            0%
          </text>

          {/* X-axis ticks */}
          {[-6, -3, 0, 3, 6].map((tick) => (
            <text
              key={`tick-${tick}`}
              x={toSvgX(tick)}
              y={bottom + 13}
              textAnchor="middle"
              fill={tick === 0 ? PALETTE.ivory : PALETTE.slate}
              fontSize="8.5"
              fontFamily={MONO_FONT}
            >
              {tick > 0 ? `+${tick}` : `${tick}`}
            </text>
          ))}

          {/* Ghost full S-curve */}
          <path
            d={fullPathPts.join(' ')}
            fill="none"
            stroke="rgba(52, 211, 153, 0.24)"
            strokeWidth="2"
            strokeDasharray="4 3"
          />

          {/* Active drawn S-curve */}
          <path
            d={activePathPts.join(' ')}
            fill="none"
            stroke={PALETTE.emeraldText}
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Crosshairs to glowing emerald dot */}
          <line
            x1={dotX}
            y1={dotY}
            x2={dotX}
            y2={bottom}
            stroke={PALETTE.amber}
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
          <line
            x1={left}
            y1={dotY}
            x2={dotX}
            y2={dotY}
            stroke={PALETTE.emeraldText}
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />

          {/* Glowing emerald dot */}
          <circle cx={dotX} cy={dotY} r="9" fill="rgba(16, 185, 129, 0.28)" />
          <circle
            cx={dotX}
            cy={dotY}
            r="4.8"
            fill={PALETTE.emeraldText}
            stroke="#090c12"
            strokeWidth="1.5"
          />

          {/* Live readout badge */}
          <rect
            x="176"
            y="16"
            width="148"
            height="19"
            rx="5"
            fill="rgba(11, 15, 25, 0.92)"
            stroke={PALETTE.emeraldBorder}
          />
          <text
            x="250"
            y="28.5"
            textAnchor="middle"
            fill="#6ee7b7"
            fontSize="8.5"
            fontWeight="700"
            fontFamily={MONO_FONT}
          >
            h{selectedHiddenIdx + 1}: {formatSigned(rawScore)} → {(squashed * 100).toFixed(0)}%
          </text>
        </svg>
      </div>
    );
  }

  // 6. FORWARD: Full 2 -> 4 -> 1 Network with animated sapphire pulses
  if (stage === 'forward') {
    const inPos = [
      { x: 48, y: 44, label: 'in₁' },
      { x: 48, y: 100, label: 'in₂' },
    ];
    const hidPos = [
      { x: 178, y: 24, label: 'h₁' },
      { x: 178, y: 53, label: 'h₂' },
      { x: 178, y: 82, label: 'h₃' },
      { x: 178, y: 111, label: 'h₄' },
    ];
    const outPos = { x: 306, y: 60 };
    const phase1 = stageProgress <= 0 ? 0 : clamp01(stageProgress / 0.55);
    const phase2 = stageProgress <= 0.42 ? 0 : clamp01((stageProgress - 0.42) / 0.58);
    const showHiddenVals = stageProgress >= 0.38 || stageProgress === 0;
    const showGuessVal = stageProgress >= 0.72 || stageProgress === 0;
    const isClose = Math.abs(forwardPass.error) < 0.25;

    return (
      <svg
        viewBox="0 0 360 134"
        role="img"
        aria-label="Full 2 to 4 to 1 neural network showing forward signals flowing into hidden and guess"
        style={{ width: '100%', height: 'auto', maxHeight: 128, display: 'block' }}
      >
        <text
          x="48"
          y="10"
          textAnchor="middle"
          fill={PALETTE.sapphireText}
          fontSize="8"
          fontWeight="700"
          fontFamily={MONO_FONT}
        >
          INPUTS
        </text>
        <text
          x="178"
          y="10"
          textAnchor="middle"
          fill={PALETTE.emeraldText}
          fontSize="8"
          fontWeight="700"
          fontFamily={MONO_FONT}
        >
          HIDDEN (squash)
        </text>
        <text
          x="306"
          y="10"
          textAnchor="middle"
          fill={PALETTE.coralText}
          fontSize="8"
          fontWeight="700"
          fontFamily={MONO_FONT}
        >
          GUESS
        </text>

        {/* W1 links + pulses */}
        {inPos.map((inNode, i) =>
          hidPos.map((hidNode, j) => {
            const weight = net.w1[i][j];
            const px = inNode.x + (hidNode.x - inNode.x) * phase1;
            const py = inNode.y + (hidNode.y - inNode.y) * phase1;
            return (
              <g key={`fwd-w1-${i}-${j}`}>
                <line
                  x1={inNode.x + 14}
                  y1={inNode.y}
                  x2={hidNode.x - 13}
                  y2={hidNode.y}
                  stroke={weight >= 0 ? PALETTE.sapphire : PALETTE.coral}
                  strokeWidth={1 + Math.min(2, Math.abs(weight) * 0.65)}
                  opacity={0.55}
                />
                {stageProgress > 0 && phase1 < 1 && (
                  <circle cx={px} cy={py} r={3.2} fill="#60a5fa" opacity={0.95} />
                )}
              </g>
            );
          })
        )}

        {/* W2 links + pulses */}
        {hidPos.map((hidNode, j) => {
          const weight = net.w2[j];
          const px = hidNode.x + (outPos.x - hidNode.x) * phase2;
          const py = hidNode.y + (outPos.y - hidNode.y) * phase2;
          return (
            <g key={`fwd-w2-${j}`}>
              <line
                x1={hidNode.x + 13}
                y1={hidNode.y}
                x2={outPos.x - 16}
                y2={outPos.y}
                stroke={weight >= 0 ? PALETTE.amber : PALETTE.coral}
                strokeWidth={1.1 + Math.min(2.2, Math.abs(weight) * 0.7)}
                opacity={0.62}
              />
              {stageProgress > 0.42 && phase2 < 1 && (
                <circle cx={px} cy={py} r={3.4} fill="#60a5fa" opacity={0.95} />
              )}
            </g>
          );
        })}

        {/* Input Nodes */}
        {inPos.map((node, i) => {
          const val = activePreset.x[i];
          return (
            <g key={node.label}>
              <circle
                cx={node.x}
                cy={node.y}
                r={14}
                fill={val === 1 ? 'rgba(59, 130, 246, 0.25)' : PALETTE.elevated}
                stroke={val === 1 ? PALETTE.sapphireText : 'rgba(148,163,184,0.45)'}
                strokeWidth={1.8}
              />
              <text
                x={node.x}
                y={node.y - 1.5}
                textAnchor="middle"
                fill={PALETTE.ivory}
                fontSize="8.5"
                fontWeight="700"
                fontFamily={MONO_FONT}
              >
                {node.label}
              </text>
              <text
                x={node.x}
                y={node.y + 8}
                textAnchor="middle"
                fill="#93c5fd"
                fontSize="8.5"
                fontWeight="700"
                fontFamily={MONO_FONT}
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Hidden Nodes */}
        {hidPos.map((node, j) => {
          const act = forwardPass.a1[j] ?? 0.5;
          return (
            <g key={node.label}>
              <circle
                cx={node.x}
                cy={node.y}
                r={12.5}
                fill={`rgba(16, 185, 129, ${(0.1 + act * 0.28).toFixed(2)})`}
                stroke={PALETTE.emeraldText}
                strokeWidth={1.6}
              />
              <text
                x={node.x}
                y={showHiddenVals ? node.y - 1.5 : node.y + 3}
                textAnchor="middle"
                fill={PALETTE.ivory}
                fontSize="7.5"
                fontWeight="700"
                fontFamily={MONO_FONT}
              >
                {node.label}
              </text>
              {showHiddenVals && (
                <text
                  x={node.x}
                  y={node.y + 7.5}
                  textAnchor="middle"
                  fill="#6ee7b7"
                  fontSize="7.5"
                  fontWeight="700"
                  fontFamily={MONO_FONT}
                >
                  {act.toFixed(2)}
                </text>
              )}
            </g>
          );
        })}

        {/* Guess Node */}
        <g>
          <circle
            cx={outPos.x}
            cy={outPos.y}
            r={16.5}
            fill={isClose ? 'rgba(16, 185, 129, 0.2)' : 'rgba(59, 130, 246, 0.2)'}
            stroke={isClose ? PALETTE.emeraldText : PALETTE.sapphireText}
            strokeWidth={1.8}
          />
          <text
            x={outPos.x}
            y={showGuessVal ? outPos.y - 2 : outPos.y + 3}
            textAnchor="middle"
            fill={PALETTE.ivory}
            fontSize="8.5"
            fontWeight="700"
            fontFamily={MONO_FONT}
          >
            guess
          </text>
          {showGuessVal && (
            <text
              x={outPos.x}
              y={outPos.y + 9}
              textAnchor="middle"
              fill={isClose ? '#6ee7b7' : '#93c5fd'}
              fontSize="8.5"
              fontWeight="700"
              fontFamily={MONO_FONT}
            >
              {forwardPass.yHat.toFixed(2)}
            </text>
          )}
        </g>

        {/* Expected badge */}
        <rect
          x="266"
          y="86"
          width="80"
          height="18"
          rx="5"
          fill="rgba(255,255,255,0.04)"
          stroke={PALETTE.hairlineStrong}
        />
        <text
          x="306"
          y="98"
          textAnchor="middle"
          fill={PALETTE.coralText}
          fontSize="8.5"
          fontWeight="700"
          fontFamily={MONO_FONT}
        >
          expected = {activePreset.y}
        </text>
      </svg>
    );
  }

  // 7. LOSS / ERROR: Clean 4-Row Visual Scoreboard comparing Expected vs Our Guess + Big Average Error
  if (stage === 'loss') {
    const errorTone =
      net.loss < 0.02 ? PALETTE.emeraldText : net.loss < 0.12 ? PALETTE.amber : PALETTE.coralText;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%', minWidth: 0 }}>
        {/* Big Average Error Readout */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '5px 10px',
            borderRadius: 9,
            background: 'rgba(244, 63, 94, 0.10)',
            border: `1px solid ${net.loss < 0.02 ? PALETTE.emeraldBorder : PALETTE.coralBorder}`,
          }}
        >
          <span
            style={{
              fontFamily: MONO_FONT,
              fontSize: 11,
              fontWeight: 700,
              color: PALETTE.ivory,
            }}
          >
            Average Error (MSE):
          </span>
          <span
            style={{
              fontFamily: MONO_FONT,
              fontSize: 15,
              fontWeight: 800,
              color: errorTone,
            }}
          >
            {net.loss.toFixed(4)}
          </span>
        </div>

        {/* 4-row Scoreboard */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 5,
            minWidth: 0,
          }}
        >
          {allPasses.map((p, idx) => {
            const isSelected = idx === activeInputIdx;
            const miss = Math.abs(p.target - p.yHat);
            const leftPct = Math.min(p.target, p.yHat) * 100;
            const gapPct = Math.max(2, miss * 100);
            const rowReveal = stageProgress <= 0 ? 1 : clamp01(stageProgress * 1.4 - idx * 0.15);
            return (
              <div
                key={`score-row-${idx}`}
                style={{
                  padding: '5px 7px',
                  borderRadius: 8,
                  background: isSelected
                    ? 'rgba(59, 130, 246, 0.14)'
                    : 'rgba(255, 255, 255, 0.025)',
                  border: `1px solid ${isSelected ? PALETTE.sapphireBorder : PALETTE.hairline}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  opacity: 0.4 + 0.6 * rowReveal,
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 4,
                    fontFamily: MONO_FONT,
                    fontSize: 10.5,
                  }}
                >
                  <span style={{ color: PALETTE.sapphireText, fontWeight: 700 }}>
                    [{p.x[0]},{p.x[1]}]
                  </span>
                  <span style={{ color: PALETTE.slate }}>
                    exp <strong style={{ color: PALETTE.ivory }}>{p.target}</strong> · guess{' '}
                    <strong style={{ color: '#93c5fd' }}>{p.yHat.toFixed(2)}</strong>
                  </span>
                </div>
                <div
                  style={{
                    position: 'relative',
                    height: 6,
                    borderRadius: 999,
                    background: 'rgba(255, 255, 255, 0.08)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: `${leftPct.toFixed(1)}%`,
                      width: `${gapPct.toFixed(1)}%`,
                      borderRadius: 999,
                      background: miss < 0.15 ? PALETTE.emeraldText : PALETTE.coral,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 8. BACKPROP / LEARN: Gradient Descent Hill-Ball SVG + 14x14 2D XOR Decision Boundary Heatmap
  const errRatio = clamp01(net.loss / 0.28);
  // Quadratic valley curve: x from 20..164, center 92. Ball sits at t in [0, 1] on left side (0 = top-left high error, 1 = bottom center 0 error)
  const ballProgress = 1 - errRatio; // 0 = high error, 1 = solved!
  const ballT = 0.12 + 0.38 * ballProgress; // maps to left-to-bottom of quadratic bezier M 20 20 Q 92 128 164 20
  const oneMinusT = 1 - ballT;
  const ballX = oneMinusT * oneMinusT * 20 + 2 * oneMinusT * ballT * 92 + ballT * ballT * 164;
  const ballY = oneMinusT * oneMinusT * 20 + 2 * oneMinusT * ballT * 128 + ballT * ballT * 20;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1.35fr) auto',
        gap: 8,
        alignItems: 'center',
        width: '100%',
        minWidth: 0,
      }}
    >
      {/* Gradient Descent Hill-Ball SVG */}
      <div
        style={{
          padding: '4px 6px',
          borderRadius: 10,
          background: 'rgba(9, 12, 18, 0.72)',
          border: `1px solid ${PALETTE.amberBorder}`,
          minWidth: 0,
        }}
      >
        <svg
          viewBox="0 0 184 102"
          role="img"
          aria-label="Gradient descent hill showing the gold ball rolling down toward 0 error"
          style={{ width: '100%', height: 'auto', maxHeight: 96, display: 'block' }}
        >
          <text
            x="10"
            y="11"
            fill={PALETTE.coralText}
            fontSize="8"
            fontWeight="700"
            fontFamily={MONO_FONT}
          >
            High Error
          </text>
          <text
            x="174"
            y="11"
            textAnchor="end"
            fill={PALETTE.amber}
            fontSize="8"
            fontWeight="700"
            fontFamily={MONO_FONT}
          >
            Epoch {net.epoch}
          </text>

          {/* Error valley U-curve */}
          <path
            d="M 20 20 Q 92 128 164 20"
            fill="none"
            stroke="rgba(148, 163, 184, 0.35)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M 20 20 Q 92 128 164 20"
            fill="none"
            stroke="url(#phoenixHillGrad)"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id="phoenixHillGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={PALETTE.coral} />
              <stop offset="50%" stopColor={PALETTE.emeraldText} />
              <stop offset="100%" stopColor={PALETTE.coral} />
            </linearGradient>
          </defs>

          {/* Goal dot at bottom of valley */}
          <circle cx="92" cy="74" r="3.5" fill={PALETTE.emeraldText} opacity={0.75} />
          <text
            x="92"
            y="92"
            textAnchor="middle"
            fill={PALETTE.emeraldText}
            fontSize="8"
            fontWeight="700"
            fontFamily={MONO_FONT}
          >
            0 Error Goal
          </text>

          {/* Downhill nudge arrow when learning */}
          {stageProgress > 0 && errRatio > 0.08 && (
            <line
              x1={ballX + 7}
              y1={ballY + 5}
              x2={Math.min(89, ballX + 20)}
              y2={Math.min(72, ballY + 14)}
              stroke={PALETTE.amber}
              strokeWidth="2"
              strokeLinecap="round"
            />
          )}

          {/* Glowing Gold Ball rolling down the hill */}
          <circle cx={ballX} cy={ballY} r="10" fill="rgba(245, 158, 11, 0.28)" />
          <circle
            cx={ballX}
            cy={ballY}
            r="5.5"
            fill={PALETTE.amber}
            stroke="#090c12"
            strokeWidth="1.5"
          />
        </svg>
      </div>

      {/* Crisp 14x14 2D XOR Decision Boundary Heatmap */}
      <div
        style={{
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 3,
          padding: '4px 6px',
          borderRadius: 10,
          background: 'rgba(9, 12, 18, 0.72)',
          border: `1px solid ${syncedFromPython ? PALETTE.emeraldBorder : PALETTE.amberBorder}`,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            gap: 4,
            fontSize: 9.5,
            fontFamily: MONO_FONT,
          }}
        >
          <span style={{ color: PALETTE.ivory, fontWeight: 700 }}>XOR MAP</span>
          <span style={{ color: net.loss < 0.02 ? PALETTE.emeraldText : '#60a5fa', fontWeight: 700 }}>
            {net.epoch}ep
          </span>
        </div>

        <svg
          viewBox="0 0 140 140"
          width="74"
          height="74"
          shapeRendering="crispEdges"
          role="img"
          aria-label="14 by 14 2D XOR decision boundary heatmap"
          style={{
            display: 'block',
            borderRadius: 6,
            border: `1px solid ${PALETTE.hairlineStrong}`,
          }}
        >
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
                    r={11.5}
                    fill="none"
                    stroke={PALETTE.amber}
                    strokeWidth={2}
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={7}
                  fill={pt.y === 1 ? PALETTE.sapphire : PALETTE.coral}
                  stroke="#090c12"
                  strokeWidth={1.6}
                />
                <text
                  x={cx}
                  y={cy + 3}
                  textAnchor="middle"
                  fill={PALETTE.ivory}
                  fontSize="8"
                  fontWeight="700"
                  fontFamily={MONO_FONT}
                >
                  {pt.y}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

/* ============================================================================
 * Prominent, Color-Coded, Never-Clipped Live Math Card
 * ============================================================================ */

interface LiveMathCardProps {
  step: NeuralStepSpec;
  net: XorNetwork;
  pass: XorForwardPass;
  selectedHiddenIdx: number;
  activePreset: { x: [number, number]; y: 0 | 1; label: string };
  onCycleInput: () => void;
}

const LiveMathCard: React.FC<LiveMathCardProps> = ({
  step,
  net,
  pass,
  selectedHiddenIdx,
  activePreset,
  onCycleInput,
}) => {
  const [x1, x2] = pass.x;
  const hIdx = Math.max(0, Math.min(3, selectedHiddenIdx));
  const w10 = net.w1[0][hIdx];
  const w11 = net.w1[1][hIdx];
  const b1 = net.b1[hIdx];
  const z1 = pass.z1[hIdx] ?? 0;
  const a1 = pass.a1[hIdx] ?? 0;
  const sampleErr = (pass.target - pass.yHat) ** 2;

  const renderLivePluggedNumbers = (): React.ReactNode => {
    switch (step.visualStage) {
      case 'import':
        return (
          <>
            <span style={{ color: PALETTE.sapphireText, fontWeight: 700 }}>inputs</span> [4×2] ×{' '}
            <span style={{ color: PALETTE.amber, fontWeight: 700 }}>weights</span> [2×4] →{' '}
            <span style={{ color: PALETTE.emeraldText, fontWeight: 700 }}>16 scores at once</span>{' '}
            ·{' '}
            <span style={{ color: PALETTE.coralText, fontWeight: 700 }}>
              guess {pass.yHat.toFixed(2)}
            </span>{' '}
            for [{x1}, {x2}]
          </>
        );
      case 'data':
        return (
          <>
            <span style={{ color: PALETTE.sapphireText, fontWeight: 700 }}>
              inputs = [{x1}, {x2}]
            </span>{' '}
            →{' '}
            <span style={{ color: PALETTE.coralText, fontWeight: 700 }}>
              expected = {pass.target}
            </span>{' '}
            ({x1 ^ x2 ? 'one is 1, not both' : x1 === 1 ? 'both are 1 → 0' : 'both are 0 → 0'})
          </>
        );
      case 'w1':
        return (
          <>
            <span style={{ color: PALETTE.sapphireText, fontWeight: 700 }}>{x1}</span> × (
            <span style={{ color: PALETTE.amber, fontWeight: 700 }}>{formatSigned(w10)}</span>) +{' '}
            <span style={{ color: PALETTE.sapphireText, fontWeight: 700 }}>{x2}</span> × (
            <span style={{ color: PALETTE.amber, fontWeight: 700 }}>{formatSigned(w11)}</span>)
            {Math.abs(b1) >= 0.005 ? ` + (${formatSigned(b1)})` : ''} ={' '}
            <span style={{ color: PALETTE.ivory, fontWeight: 700 }}>{z1.toFixed(2)}</span> →{' '}
            <span style={{ color: PALETTE.emeraldText, fontWeight: 700 }}>
              squash({z1.toFixed(2)}) = {a1.toFixed(2)}
            </span>
          </>
        );
      case 'w2': {
        const terms = pass.a1.map((hVal, j) => (
          <React.Fragment key={`w2-term-${j}`}>
            {j > 0 && ' + '}
            <span style={{ color: PALETTE.emeraldText, fontWeight: 700 }}>
              {hVal.toFixed(2)}
            </span>
            ×(
            <span style={{ color: PALETTE.amber, fontWeight: 700 }}>
              {formatSignedShort(net.w2[j])}
            </span>
            )
          </React.Fragment>
        ));
        return (
          <>
            {terms}
            {Math.abs(net.b2) >= 0.005 ? ` + (${formatSignedShort(net.b2)})` : ''} ={' '}
            <span style={{ color: PALETTE.ivory, fontWeight: 700 }}>{pass.z2.toFixed(2)}</span> →{' '}
            <span style={{ color: PALETTE.coralText, fontWeight: 700 }}>
              guess = {pass.yHat.toFixed(2)}
            </span>
          </>
        );
      }
      case 'sigmoid':
        return (
          <>
            h{hIdx + 1} raw score ={' '}
            <span style={{ color: PALETTE.amber, fontWeight: 700 }}>{formatSigned(z1)}</span> →{' '}
            <span style={{ color: PALETTE.emeraldText, fontWeight: 700 }}>
              squash({formatSigned(z1)}) = {a1.toFixed(3)} ({(a1 * 100).toFixed(1)}%)
            </span>
          </>
        );
      case 'forward':
        return (
          <>
            <span style={{ color: PALETTE.sapphireText, fontWeight: 700 }}>
              inputs [{x1}, {x2}]
            </span>{' '}
            →{' '}
            <span style={{ color: PALETTE.emeraldText, fontWeight: 700 }}>
              hidden [{pass.a1.map((v) => v.toFixed(2)).join(', ')}]
            </span>{' '}
            →{' '}
            <span style={{ color: PALETTE.coralText, fontWeight: 700 }}>
              guess = {pass.yHat.toFixed(2)}
            </span>{' '}
            (expected {pass.target})
          </>
        );
      case 'loss':
        return (
          <>
            (<span style={{ color: PALETTE.coralText, fontWeight: 700 }}>{pass.target}</span> −{' '}
            <span style={{ color: PALETTE.sapphireText, fontWeight: 700 }}>
              {pass.yHat.toFixed(2)}
            </span>
            )² = <span style={{ color: PALETTE.ivory, fontWeight: 700 }}>{sampleErr.toFixed(4)}</span>{' '}
            on [{x1},{x2}] ·{' '}
            <span style={{ color: PALETTE.coralText, fontWeight: 700 }}>
              Average Error = {net.loss.toFixed(4)}
            </span>
          </>
        );
      case 'backprop': {
        const dOut = 0.5 * (pass.yHat - pass.target) * pass.yHat * (1 - pass.yHat);
        const oldW = net.w2[0];
        const nudge = 1.2 * (pass.a1[0] ?? 0) * dOut;
        const nextW = oldW - nudge;
        return (
          <>
            w₂[0]:{' '}
            <span style={{ color: PALETTE.amber, fontWeight: 700 }}>{formatSigned(oldW)}</span> −{' '}
            <span style={{ color: PALETTE.amber, fontWeight: 700 }}>1.2</span> × (
            <span style={{ color: PALETTE.coralText, fontWeight: 700 }}>
              {formatSigned(nudge / 1.2)}
            </span>
            ) ={' '}
            <span style={{ color: PALETTE.emeraldText, fontWeight: 700 }}>
              {formatSigned(nextW)}
            </span>{' '}
            ·{' '}
            <span style={{ color: PALETTE.coralText, fontWeight: 700 }}>
              Error {net.loss.toFixed(4)}
            </span>
          </>
        );
      }
    }
  };

  return (
    <div
      style={{
        padding: '8px 10px',
        borderTop: `1px solid ${PALETTE.hairline}`,
        background: 'rgba(8, 11, 18, 0.92)',
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span
            style={{
              fontFamily: MONO_FONT,
              fontSize: 10.5,
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              padding: '2px 7px',
              borderRadius: 6,
              background: PALETTE.amberSoft,
              border: `1px solid ${PALETTE.amberBorder}`,
              color: '#fcd34d',
            }}
          >
            Live Math
          </span>
          <span
            style={{
              fontFamily: MONO_FONT,
              fontSize: 11,
              color: PALETTE.slate,
            }}
          >
            <span style={{ color: PALETTE.sapphireText }}>inputs</span> ·{' '}
            <span style={{ color: PALETTE.amber }}>weights</span> ·{' '}
            <span style={{ color: PALETTE.emeraldText }}>hidden</span> ·{' '}
            <span style={{ color: PALETTE.coralText }}>error</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onCycleInput}
          aria-label={`Cycle active XOR input (current ${activePreset.label})`}
          style={{
            minHeight: 44,
            padding: '0 10px',
            borderRadius: 8,
            background: PALETTE.sapphireSoft,
            border: `1px solid ${PALETTE.sapphireBorder}`,
            color: '#93c5fd',
            fontFamily: MONO_FONT,
            fontSize: 11.5,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          Test [{activePreset.x[0]}, {activePreset.x[1]}] → {activePreset.y} ↻
        </button>
      </div>

      {/* Line 1: Formula in plain words */}
      <div
        style={{
          fontFamily: MONO_FONT,
          fontSize: 13,
          lineHeight: 1.45,
          color: '#cbd5e1',
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
          minWidth: 0,
        }}
      >
        {renderColorCodedFormula(step.mathSymbol)}
      </div>

      {/* Line 2: Live Plugged-In Numbers */}
      <div
        style={{
          fontFamily: MONO_FONT,
          fontSize: 13.5,
          lineHeight: 1.5,
          color: PALETTE.ivory,
          padding: '6px 8px',
          borderRadius: 8,
          background: 'rgba(255, 255, 255, 0.04)',
          border: `1px solid ${PALETTE.hairline}`,
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
          minWidth: 0,
        }}
      >
        {renderLivePluggedNumbers()}
      </div>
    </div>
  );
};

/* ============================================================================
 * Non-Blurring Python & NumPy Symbol Bar
 * ============================================================================ */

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
  { id: 'lparen', label: '(', insertText: '(', ariaLabel: 'Insert auto-paired parentheses ()' },
  { id: 'rparen', label: ')', insertText: ')', ariaLabel: 'Insert or skip closing parenthesis )' },
  { id: 'lbracket', label: '[', insertText: '[', ariaLabel: 'Insert auto-paired brackets []' },
  { id: 'rbracket', label: ']', insertText: ']', ariaLabel: 'Insert or skip closing bracket ]' },
  { id: 'squote', label: "'", insertText: "'", ariaLabel: "Insert auto-paired single quotes ''" },
  { id: 'dquote', label: '"', insertText: '"', ariaLabel: 'Insert auto-paired double quotes ""' },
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
  onChange: (nextValue: string, nextCaret?: number) => void;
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
        const rawNext = currentValue.slice(0, start - 1) + currentValue.slice(end);
        const paired = applySmartAutoPair(currentValue, rawNext, start - 1);
        nextValue = paired.value;
        nextCaret = paired.caret;
      }
    } else if (keyDef.insertText !== undefined) {
      const insert = keyDef.insertText;
      if (insert.length === 1 && start === end) {
        const rawNext = currentValue.slice(0, start) + insert + currentValue.slice(end);
        const paired = applySmartAutoPair(currentValue, rawNext, start + 1);
        nextValue = paired.value;
        nextCaret = paired.caret;
      } else {
        const offset = keyDef.caretOffset ?? insert.length;
        nextValue = currentValue.slice(0, start) + insert + currentValue.slice(end);
        nextCaret = start + offset;
      }
    }

    target.focus({ preventScroll: true });
    if (nextValue !== currentValue || nextCaret !== start) {
      onChange(nextValue, nextCaret);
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
        scrollbarWidth: 'none',
        padding: '2px 14px 2px 0',
        minWidth: 0,
        maxWidth: '100%',
        maskImage: 'linear-gradient(to right, #000 calc(100% - 20px), transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to right, #000 calc(100% - 20px), transparent 100%)',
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
              minWidth: 44,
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

/* ============================================================================
 * Slide-Over AI Neural Tutor Chat Drawer
 * ============================================================================ */

interface NeuralTutorDrawerProps {
  open: boolean;
  onClose: () => void;
  hasGeminiKey: boolean;
  messages: TutorMessage[];
  isThinking: boolean;
  draft: string;
  onDraftChange: (val: string) => void;
  onSendQuestion: (question: string) => void;
  activeContext: NeuralTutorContext;
}

const NeuralTutorDrawer: React.FC<NeuralTutorDrawerProps> = ({
  open,
  onClose,
  hasGeminiKey,
  messages,
  isThinking,
  draft,
  onDraftChange,
  onSendQuestion,
  activeContext,
}) => {
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const tutorInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, messages.length, isThinking]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || isThinking) return;
    onDraftChange('');
    onSendQuestion(clean);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Neural Tutor Chat"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 30,
        background: '#0b0f19',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        minWidth: 0,
        animation: 'phoenix-slide-up 180ms ease-out',
      }}
    >
      {/* Drawer Header */}
      <div
        style={{
          padding: '10px 12px',
          borderBottom: `1px solid ${PALETTE.hairlineStrong}`,
          background: '#0e1422',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              background: 'linear-gradient(135deg, rgba(59,130,246,0.28), rgba(245,158,11,0.28))',
              border: '1px solid rgba(245, 158, 11, 0.45)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Sparkles size={15} color="#fcd34d" aria-hidden="true" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 14.5,
                fontWeight: 700,
                color: PALETTE.ivory,
                lineHeight: 1.2,
              }}
            >
              AI Neural Tutor
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <span
                style={{
                  fontFamily: MONO_FONT,
                  fontSize: 10.5,
                  fontWeight: 700,
                  padding: '1px 7px',
                  borderRadius: 999,
                  background: hasGeminiKey ? PALETTE.emeraldSoft : PALETTE.amberSoft,
                  border: `1px solid ${hasGeminiKey ? PALETTE.emeraldBorder : PALETTE.amberBorder}`,
                  color: hasGeminiKey ? '#6ee7b7' : '#fcd34d',
                }}
              >
                {hasGeminiKey ? 'Gemini Live' : 'Instant Offline Tutor'}
              </span>
              <span
                style={{
                  fontFamily: MONO_FONT,
                  fontSize: 10.5,
                  color: PALETTE.dim,
                }}
              >
                Step {activeContext.stepNumber}/8
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Neural Tutor"
          style={{
            width: 44,
            height: 44,
            minWidth: 44,
            minHeight: 44,
            borderRadius: 11,
            background: '#141b2d',
            border: `1px solid ${PALETTE.hairlineStrong}`,
            color: PALETTE.ivory,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {/* 5 One-Tap Quick Confusion Pills */}
      <div
        style={{
          padding: '8px 12px',
          borderBottom: `1px solid ${PALETTE.hairline}`,
          background: 'rgba(255, 255, 255, 0.015)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          flexShrink: 0,
        }}
      >
        {TUTOR_QUICK_PILLS.map((pill) => (
          <button
            key={pill}
            type="button"
            disabled={isThinking}
            onClick={() => onSendQuestion(pill)}
            style={{
              minHeight: 44,
              padding: '6px 11px',
              borderRadius: 999,
              background: '#141b2d',
              border: `1px solid ${PALETTE.sapphireBorder}`,
              color: '#dbeafe',
              fontSize: 12,
              fontWeight: 600,
              cursor: isThinking ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              textAlign: 'left',
            }}
          >
            {pill}
          </button>
        ))}
      </div>

      {/* Scrollable Conversation Thread */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {/* Always-clear screen awareness card */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            background: '#141b2d',
            border: `1px solid ${PALETTE.hairlineStrong}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div
            style={{
              fontFamily: MONO_FONT,
              fontSize: 11,
              fontWeight: 700,
              color: '#93c5fd',
            }}
          >
            Watching live: Step {activeContext.stepNumber}/8 · {activeContext.stepTitle}
          </div>
          <div style={{ fontSize: 13, lineHeight: 1.45, color: PALETTE.slate }}>
            Ask me anything about what&apos;s on your screen — epochs, weights,{' '}
            <code style={{ fontFamily: MONO_FONT, color: '#6ee7b7' }}>@</code>,{' '}
            <code style={{ fontFamily: MONO_FONT, color: '#6ee7b7' }}>squash()</code>, or why this
            line works.
          </div>
        </div>

        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              style={{
                alignSelf: isUser ? 'flex-end' : 'flex-start',
                maxWidth: '90%',
                padding: '10px 12px',
                borderRadius: isUser ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                background: isUser ? 'rgba(37, 99, 235, 0.28)' : '#141b2d',
                border: `1px solid ${isUser ? PALETTE.sapphireBorder : PALETTE.hairlineStrong}`,
                color: PALETTE.ivory,
                overflowWrap: 'anywhere',
              }}
            >
              {isUser ? (
                <div style={{ fontSize: 13.5, lineHeight: 1.45, fontWeight: 500 }}>{msg.text}</div>
              ) : (
                renderTutorText(msg.text)
              )}
            </div>
          );
        })}

        {isThinking && (
          <div
            style={{
              alignSelf: 'flex-start',
              padding: '10px 12px',
              borderRadius: '14px 14px 14px 4px',
              background: '#141b2d',
              border: `1px solid ${PALETTE.hairlineStrong}`,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 13,
              color: '#93c5fd',
            }}
          >
            <Loader2
              size={14}
              aria-hidden="true"
              style={{ animation: 'phoenix-spin 1s linear infinite' }}
            />
            <span>Explaining in plain English…</span>
          </div>
        )}
        <div ref={threadEndRef} />
      </div>

      {/* Bottom Input Bar */}
      <form
        onSubmit={handleSubmit}
        style={{
          padding: '10px 12px',
          borderTop: `1px solid ${PALETTE.hairlineStrong}`,
          background: '#0e1422',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexShrink: 0,
        }}
      >
        <input
          ref={tutorInputRef}
          type="text"
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder="Ask anything about this code or math…"
          aria-label="Ask AI Neural Tutor a question"
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 44,
            height: 44,
            padding: '0 12px',
            borderRadius: 10,
            background: '#141b2d',
            border: `1px solid ${PALETTE.hairlineStrong}`,
            color: PALETTE.ivory,
            fontSize: 16,
            outline: 'none',
          }}
        />
        <button
          type="submit"
          disabled={!draft.trim() || isThinking}
          aria-label="Send question to AI Neural Tutor"
          style={{
            minWidth: 44,
            minHeight: 44,
            height: 44,
            padding: '0 14px',
            borderRadius: 10,
            background:
              draft.trim() && !isThinking ? PALETTE.sapphire : 'rgba(255, 255, 255, 0.06)',
            border: `1px solid ${
              draft.trim() && !isThinking ? PALETTE.sapphireBorder : PALETTE.hairline
            }`,
            color: draft.trim() && !isThinking ? '#ffffff' : PALETTE.dim,
            cursor: draft.trim() && !isThinking ? 'pointer' : 'not-allowed',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            fontSize: 13,
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          <Send size={15} aria-hidden="true" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
};

/* ============================================================================
 * Main NeuralLabPanel
 * ============================================================================ */

export const NeuralLabPanel: React.FC<NeuralLabPanelProps> = ({
  neural,
  onUpdateNeural,
  onClose,
  geminiApiKey,
  geminiModel,
}) => {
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
  const [selectedHiddenIdx, setSelectedHiddenIdx] = useState<number>(0);
  const [isAutoTyping, setIsAutoTyping] = useState<boolean>(false);
  const [isAutoTraining, setIsAutoTraining] = useState<boolean>(false);
  const [showPriorLines, setShowPriorLines] = useState<boolean>(false);

  // Pyodide CPython + NumPy runtime state
  const [pyStatus, setPyStatus] = useState<PyodideStatus>(() => getPyodideStatus());
  const [isRunningGuidedPy, setIsRunningGuidedPy] = useState<boolean>(false);
  const [guidedPyResult, setGuidedPyResult] = useState<PyRunResult | null>(null);

  const [activePresetId, setActivePresetId] = useState<string>(SANDBOX_PRESETS[0].id);
  const [sandboxCode, setSandboxCode] = useState<string>(DEFAULT_SANDBOX_CODE);
  const [sandboxCaret, setSandboxCaret] = useState<number>(0);
  const [isRunningSandbox, setIsRunningSandbox] = useState<boolean>(false);
  const [sandboxResult, setSandboxResult] = useState<PyRunResult | null>(null);
  const [syncedFromPython, setSyncedFromPython] = useState<boolean>(false);

  // Ask AI Tutor Chat state
  const [tutorOpen, setTutorOpen] = useState<boolean>(false);
  const [tutorMessages, setTutorMessages] = useState<TutorMessage[]>([]);
  const [tutorDraft, setTutorDraft] = useState<string>('');
  const [isTutorThinking, setIsTutorThinking] = useState<boolean>(false);
  const tutorMessagesRef = useRef<TutorMessage[]>(tutorMessages);

  useEffect(() => {
    tutorMessagesRef.current = tutorMessages;
  }, [tutorMessages]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const sandboxTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingGuidedCaretRef = useRef<number | null>(null);
  const pendingSandboxCaretRef = useRef<number | null>(null);

  const isSandbox = labMode === 'sandbox';
  const typed = neural.typedByStep[step.id] ?? '';
  const guidedMatch = useMemo(
    () => analyzeGuidedMatch(typed, step.targetCode),
    [typed, step.targetCode]
  );
  const { matchedLen, mismatchPart, pendingClosers, hasMismatch } = guidedMatch;
  const ghostRemainder = !hasMismatch
    ? step.targetCode.slice(
        matchedLen,
        pendingClosers.length > 0 && step.targetCode.endsWith(pendingClosers)
          ? step.targetCode.length - pendingClosers.length
          : step.targetCode.length
      )
    : step.targetCode.slice(matchedLen + mismatchPart.length);
  const progress =
    step.targetCode.length > 0 ? clamp01(matchedLen / step.targetCode.length) : 0;
  const isStepExactMatch = typed.trim() === step.targetCode;

  const sandboxVisual = useMemo(
    () => detectLiveSandboxVisual(sandboxCode, sandboxCaret),
    [sandboxCode, sandboxCaret]
  );

  const stage: XorVisualStage = isSandbox ? sandboxVisual.stage : step.visualStage;
  const stageProgress = isSandbox ? sandboxVisual.liveProgress : progress;
  const activeStepSpec = isSandbox ? STAGE_TO_STEP_SPEC[stage] : step;

  const activePreset = XOR_INPUT_PRESETS[activeInputIdx] ?? XOR_INPUT_PRESETS[1];
  const allPasses = useMemo(
    () => XOR_INPUT_PRESETS.map((pt) => forwardXor(net, pt.x[0], pt.x[1])),
    [net]
  );
  const forwardPass = allPasses[activeInputIdx] ?? allPasses[1];

  const showDecisionBoundary =
    stage === 'backprop' || (isSandbox && syncedFromPython);

  const decisionGrid = useMemo(
    () => (showDecisionBoundary ? computeXorDecisionGrid(net, 14) : []),
    [net, showDecisionBoundary]
  );

  const cpuBadge =
    isSandbox && (pyStatus === 'loading-runtime' || pyStatus === 'loading-numpy')
      ? {
          label: 'WASM · BOOTING',
          active: true,
          tone: 'gold' as const,
        }
      : getCpuBadgeLabel(stage, stageProgress);

  useLayoutEffect(() => {
    const caret = pendingGuidedCaretRef.current;
    if (caret === null) return;
    pendingGuidedCaretRef.current = null;
    const el = inputRef.current;
    if (!el) return;
    try {
      el.setSelectionRange(caret, caret);
    } catch {
      // Ignore if selection range is unavailable
    }
  }, [typed]);

  useLayoutEffect(() => {
    const caret = pendingSandboxCaretRef.current;
    if (caret === null) return;
    pendingSandboxCaretRef.current = null;
    const el = sandboxTextareaRef.current;
    if (!el) return;
    try {
      el.setSelectionRange(caret, caret);
    } catch {
      // Ignore if selection range is unavailable
    }
  }, [sandboxCode]);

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

  const handleGuidedInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const res = applySmartAutoPair(typed, el.value, el.selectionStart);
    pendingGuidedCaretRef.current = res.caret;
    if (res.value === typed && el.value !== typed) {
      el.value = res.value;
      try {
        el.setSelectionRange(res.caret, res.caret);
      } catch {
        // Ignore if selection range is unavailable
      }
    }
    handleCodeChange(res.value);
  };

  const handleSandboxTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const res = applySmartAutoPair(sandboxCode, el.value, el.selectionStart);
    pendingSandboxCaretRef.current = res.caret;
    if (res.value === sandboxCode && el.value !== sandboxCode) {
      el.value = res.value;
      try {
        el.setSelectionRange(res.caret, res.caret);
      } catch {
        // Ignore if selection range is unavailable
      }
    }
    setSandboxCode(res.value);
    setSandboxCaret(res.caret);
  };

  const handleInsertToken = () => {
    setIsAutoTyping(false);
    const cleanPrefix = step.targetCode.slice(0, matchedLen);
    const token = getNextCodeToken(step.targetCode, matchedLen);
    if (!token) return;
    const nextTyped = cleanPrefix + token;
    pendingGuidedCaretRef.current = nextTyped.length;
    handleCodeChange(nextTyped);
    inputRef.current?.focus();
  };

  const handleClearStep = () => {
    setIsAutoTyping(false);
    pendingGuidedCaretRef.current = 0;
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
    setSandboxCaret(0);
  };

  const handleResetSandboxCode = () => {
    const found =
      SANDBOX_PRESETS.find((p) => p.id === activePresetId) ?? SANDBOX_PRESETS[0];
    setSandboxCode(found.code);
    setSandboxCaret(0);
  };

  const tutorContext: NeuralTutorContext = useMemo(
    () => ({
      stepNumber: activeStepSpec.stepNumber,
      stepTitle: activeStepSpec.title,
      targetCode: isSandbox
        ? sandboxVisual.currentLine || activeStepSpec.targetCode
        : step.targetCode,
      typedCode: isSandbox ? sandboxCode : typed,
      mode: labMode,
      activeInput: activePreset.x,
      expectedOutput: activePreset.y,
      currentGuess: forwardPass.yHat,
      epoch: net.epoch,
      loss: net.loss,
    }),
    [
      activeStepSpec.stepNumber,
      activeStepSpec.title,
      activeStepSpec.targetCode,
      isSandbox,
      sandboxVisual.currentLine,
      step.targetCode,
      sandboxCode,
      typed,
      labMode,
      activePreset.x,
      activePreset.y,
      forwardPass.yHat,
      net.epoch,
      net.loss,
    ]
  );

  const handleSendTutorQuestion = async (question: string) => {
    const clean = question.trim();
    if (!clean || isTutorThinking) return;

    const userMsg: TutorMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: clean,
    };

    const prevHistory = tutorMessagesRef.current;
    const nextWithUser = [...prevHistory, userMsg];
    tutorMessagesRef.current = nextWithUser;
    setTutorMessages(nextWithUser);
    setIsTutorThinking(true);

    try {
      const res = await askNeuralTutor({
        question: clean,
        history: prevHistory,
        context: tutorContext,
        apiKey: geminiApiKey,
        model: geminiModel,
      });
      const assistantMsg: TutorMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        text: res.reply,
      };
      setTutorMessages((curr) => [...curr, assistantMsg]);
    } finally {
      setIsTutorThinking(false);
    }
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

  const activeTokenPill = isSandbox
    ? sandboxVisual.activeTokenLabel
    : progress <= 0
      ? `Step ${step.stepNumber}/8 · ${step.shortLabel}`
      : isStepExactMatch
        ? `✓ ${step.shortLabel} Complete`
        : `Live: ${step.shortLabel} · ${Math.round(progress * 100)}%`;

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
        position: 'relative',
        background: PALETTE.canvas,
        color: PALETTE.ivory,
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        maxWidth: '100%',
        overflow: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      {/* Main Scrollable Lab Body */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          WebkitOverflowScrolling: 'touch',
          width: '100%',
          maxWidth: '100%',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            padding: '8px 10px calc(24px + env(safe-area-inset-bottom, 0px))',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            minWidth: 0,
            boxSizing: 'border-box',
          }}
        >
          {/* 0. COMPACT 2-MODE SEGMENTED TOGGLE + ASK AI TUTOR + 44x44 CLOSE BUTTON */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              minWidth: 0,
            }}
          >
            <div
              role="tablist"
              aria-label="Neural Lab mode"
              style={{
                flex: 1,
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 4,
                padding: 3,
                borderRadius: 11,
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
                  padding: '0 6px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  fontSize: 11.5,
                  fontWeight: !isSandbox ? 700 : 500,
                  color: !isSandbox ? '#eff6ff' : PALETTE.slate,
                  background: !isSandbox ? PALETTE.sapphireSoft : 'transparent',
                  border: `1px solid ${!isSandbox ? PALETTE.sapphireBorder : 'transparent'}`,
                  transition: 'all 140ms ease',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                <BookOpen size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>Guided Steps</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={isSandbox}
                onClick={() => setLabMode('sandbox')}
                style={{
                  minHeight: 44,
                  minWidth: 0,
                  padding: '0 6px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  fontSize: 11.5,
                  fontWeight: isSandbox ? 700 : 500,
                  color: isSandbox ? '#ecfdf5' : PALETTE.slate,
                  background: isSandbox ? PALETTE.emeraldSoft : 'transparent',
                  border: `1px solid ${isSandbox ? PALETTE.emeraldBorder : 'transparent'}`,
                  transition: 'all 140ms ease',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                <Code2 size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>Python Sandbox</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setTutorOpen(true)}
              aria-label="Open AI Neural Tutor Chat"
              style={{
                minHeight: 44,
                minWidth: 44,
                padding: '0 10px',
                borderRadius: 999,
                background:
                  'linear-gradient(135deg, rgba(59, 130, 246, 0.24), rgba(245, 158, 11, 0.22))',
                border: '1px solid rgba(245, 158, 11, 0.5)',
                color: '#fef3c7',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                flexShrink: 0,
                whiteSpace: 'nowrap',
              }}
            >
              <MessageCircleQuestion size={15} color="#fcd34d" aria-hidden="true" />
              <span>Ask AI</span>
            </button>

            {onClose && (
              <button
                type="button"
                className="cal-circle-btn th-close-btn"
                aria-label="Close Neural Lab"
                onClick={onClose}
                style={{
                  width: 44,
                  height: 44,
                  minWidth: 44,
                  minHeight: 44,
                  background: PALETTE.elevated,
                  border: `1px solid ${PALETTE.hairlineStrong}`,
                  color: PALETTE.ivory,
                  flexShrink: 0,
                }}
              >
                <X size={17} aria-hidden="true" />
              </button>
            )}
          </div>

          {/* 1. COMPACT STEP PILLS IN GUIDED MODE */}
          {!isSandbox && (
            <div
              role="tablist"
              aria-label="XOR curriculum steps"
              className="phoenix-hide-scroll"
              style={{
                display: 'flex',
                gap: 5,
                overflowX: 'auto',
                scrollbarWidth: 'none',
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
                      gap: 5,
                      padding: '0 10px',
                      borderRadius: 9,
                      cursor: 'pointer',
                      fontSize: 11.5,
                      fontWeight: isActive ? 700 : 500,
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
                      <Check size={12} color={PALETTE.emerald} aria-hidden="true" />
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
          )}

          {/* 2. STICKY 1-TO-1 LIVE X-RAY STAGE + PROMINENT COLOR-CODED LIVE MATH */}
          <section
            className="neural-xray-stage"
            aria-label="Live Neural X-Ray Stage"
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 8,
              background: '#0b0f19',
              border: `1px solid ${PALETTE.hairlineStrong}`,
              borderRadius: 14,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              minWidth: 0,
              boxShadow: '0 8px 20px rgba(0, 0, 0, 0.45)',
            }}
          >
            {/* A) Compact Stage Header */}
            <div
              style={{
                padding: '5px 8px 3px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                background: 'rgba(255, 255, 255, 0.02)',
                minWidth: 0,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  minWidth: 0,
                  flex: 1,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 7px',
                    borderRadius: 999,
                    fontSize: 10,
                    fontWeight: 700,
                    fontFamily: MONO_FONT,
                    letterSpacing: '0.02em',
                    color: cpuBadge.active ? cpuToneStyle.color : PALETTE.dim,
                    background: cpuBadge.active ? cpuToneStyle.bg : 'rgba(255,255,255,0.03)',
                    border: `1px solid ${cpuBadge.active ? cpuToneStyle.border : PALETTE.hairline}`,
                    flexShrink: 0,
                  }}
                >
                  <Cpu size={10} aria-hidden="true" />
                  <span>{cpuBadge.label}</span>
                </div>

                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '2px 7px',
                    borderRadius: 999,
                    fontSize: 10,
                    fontWeight: 600,
                    fontFamily: MONO_FONT,
                    color: '#dbeafe',
                    background: 'rgba(59, 130, 246, 0.12)',
                    border: '1px solid rgba(59, 130, 246, 0.28)',
                    overflow: 'hidden',
                    minWidth: 0,
                    maxWidth: '100%',
                  }}
                >
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      minWidth: 0,
                    }}
                  >
                    {activeTokenPill}
                  </span>
                </span>
              </div>

              <span
                style={{
                  fontSize: 10,
                  fontFamily: MONO_FONT,
                  fontWeight: 600,
                  color: syncedFromPython
                    ? '#34d399'
                    : stageProgress > 0
                      ? '#6ee7b7'
                      : PALETTE.dim,
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                }}
              >
                {isSandbox
                  ? syncedFromPython
                    ? '✓ WASM'
                    : `${Math.round(stageProgress * 100)}%`
                  : `${Math.round(progress * 100)}%`}
              </span>
            </div>

            {/* A2) 1-Line RAM Chips Bar */}
            <div
              className="phoenix-hide-scroll"
              style={{
                padding: '2px 16px 4px 8px',
                borderBottom: `1px solid ${PALETTE.hairline}`,
                display: 'flex',
                flexWrap: 'nowrap',
                alignItems: 'center',
                gap: 5,
                overflowX: 'auto',
                scrollbarWidth: 'none',
                background: 'rgba(255, 255, 255, 0.015)',
                minWidth: 0,
                maskImage: 'linear-gradient(to right, #000 calc(100% - 20px), transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(to right, #000 calc(100% - 20px), transparent 100%)',
              }}
            >
              {activeStepSpec.ramBlocks.map((block) => {
                const allocated = stageProgress >= block.revealAt;
                const tone = ACCENT_STYLES[block.accent];
                return (
                  <div
                    key={`${activeStepSpec.id}-${block.addr}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 6px',
                      borderRadius: 6,
                      fontSize: 10,
                      fontFamily: MONO_FONT,
                      background: allocated ? tone.bg : 'rgba(255, 255, 255, 0.02)',
                      border: `1px solid ${allocated ? tone.border : PALETTE.hairline}`,
                      color: allocated ? PALETTE.ivory : PALETTE.dim,
                      opacity: allocated ? 1 : 0.58,
                      transition: 'all 160ms ease',
                      flexShrink: 0,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span style={{ color: allocated ? tone.color : PALETTE.dim, fontWeight: 700 }}>
                      {block.addr}
                    </span>
                    <span style={{ fontWeight: 600 }}>{block.name}</span>
                    <span style={{ color: PALETTE.slate }}>{block.shape}</span>
                    <span style={{ color: allocated ? tone.color : PALETTE.dim }}>
                      {allocated ? block.bytes : 'unalloc'}
                    </span>
                  </div>
                );
              })}

              {isSandbox && sandboxResult && sandboxResult.tensors.length > 0 && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 6px',
                    borderRadius: 6,
                    fontSize: 10,
                    fontFamily: MONO_FONT,
                    background: PALETTE.emeraldSoft,
                    border: `1px solid ${PALETTE.emeraldBorder}`,
                    color: '#6ee7b7',
                    flexShrink: 0,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span>
                    {sandboxResult.tensors.length} ndarrays · {formatBytes(sandboxRamTotalBytes)}
                  </span>
                </div>
              )}
            </div>

            {/* B) Dedicated 1-to-1 Visual Matching Current Code */}
            <div
              style={{
                padding: '8px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 0,
              }}
            >
              <StageVisual
                stage={stage}
                stageProgress={stageProgress}
                net={net}
                forwardPass={forwardPass}
                allPasses={allPasses}
                activeInputIdx={activeInputIdx}
                selectedHiddenIdx={selectedHiddenIdx}
                onSelectHiddenIdx={setSelectedHiddenIdx}
                decisionGrid={decisionGrid}
                syncedFromPython={syncedFromPython}
              />
            </div>

            {/* C) Prominent, Impossible-to-Miss Color-Coded Live Math Card */}
            <LiveMathCard
              step={activeStepSpec}
              net={net}
              pass={forwardPass}
              selectedHiddenIdx={selectedHiddenIdx}
              activePreset={activePreset}
              onCycleInput={() =>
                setActiveInputIdx((idx) => (idx + 1) % XOR_INPUT_PRESETS.length)
              }
            />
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
                  padding: '10px',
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
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                      fontFamily: MONO_FONT,
                      color: PALETTE.slate,
                    }}
                  >
                    xor_net.py · Step {step.stepNumber}/8 · {step.shortLabel}
                  </span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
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
                          fontSize: 11,
                          fontFamily: MONO_FONT,
                          cursor: 'pointer',
                        }}
                      >
                        {showPriorLines ? 'Collapse' : `${priorSteps.length} prior`}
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

                {visiblePriorSteps.length > 0 && showPriorLines && (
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
                          fontSize: 11.5,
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
                      {mismatchPart.length > 0 && (
                        <span
                          style={{
                            color: '#fb7185',
                            background: 'rgba(244, 63, 94, 0.2)',
                            borderRadius: 3,
                          }}
                        >
                          {mismatchPart}
                        </span>
                      )}
                      {pendingClosers.length > 0 && (
                        <span style={{ color: 'rgba(96, 165, 250, 0.85)' }}>
                          {pendingClosers}
                        </span>
                      )}
                      <span style={{ color: 'rgba(148, 163, 184, 0.36)' }}>
                        {ghostRemainder}
                      </span>
                    </div>

                    <input
                      ref={inputRef}
                      type="text"
                      value={typed}
                      onChange={handleGuidedInputChange}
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
                  onChange={(nextVal, nextCaret) => {
                    if (nextCaret !== undefined) {
                      pendingGuidedCaretRef.current = nextCaret;
                    }
                    handleCodeChange(nextVal);
                  }}
                  ariaLabel="Python and NumPy symbol bar for Guided Steps"
                />

                {/* Mobile-Friendly Action Bar (>= 44px touch targets) */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                    gap: 7,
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
                      padding: '0 6px',
                      borderRadius: 10,
                      cursor: isStepExactMatch ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      fontSize: 12,
                      fontWeight: 600,
                      background: PALETTE.sapphireSoft,
                      border: `1px solid ${PALETTE.sapphireBorder}`,
                      color: isStepExactMatch ? PALETTE.dim : '#93c5fd',
                      opacity: isStepExactMatch ? 0.5 : 1,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <Wand2 size={13} aria-hidden="true" />
                    <span>+ Token</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleAutoType}
                    style={{
                      minHeight: 44,
                      minWidth: 0,
                      padding: '0 6px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      fontSize: 12,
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
                      <Square size={12} aria-hidden="true" />
                    ) : (
                      <Sparkles size={13} aria-hidden="true" />
                    )}
                    <span>{isAutoTyping ? 'Stop' : 'Auto-Type'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleClearStep}
                    style={{
                      minHeight: 44,
                      minWidth: 0,
                      padding: '0 6px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      fontSize: 12,
                      fontWeight: 600,
                      background: PALETTE.elevated,
                      border: `1px solid ${PALETTE.hairline}`,
                      color: PALETTE.slate,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    <span>Clear</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNextStep}
                    disabled={safeStepIdx >= XOR_CURRICULUM_STEPS.length - 1}
                    style={{
                      minHeight: 44,
                      minWidth: 0,
                      padding: '0 6px',
                      borderRadius: 10,
                      cursor:
                        safeStepIdx >= XOR_CURRICULUM_STEPS.length - 1
                          ? 'default'
                          : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      fontSize: 12,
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
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>
              </section>

              {/* 4. STEP OBJECTIVE + "WHAT THIS DOES" & "WHY THIS, NOT THAT" */}
              <section
                aria-label="Concept Explanation"
                style={{
                  background: PALETTE.elevated,
                  border: `1px solid ${PALETTE.hairline}`,
                  borderRadius: 14,
                  padding: '12px 14px',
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
                        fontSize: 10.5,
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
                        margin: '2px 0 0',
                        fontSize: 16,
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
                      gap: 5,
                      padding: '4px 9px',
                      borderRadius: 999,
                      background: PALETTE.canvas,
                      border: `1px solid ${PALETTE.hairline}`,
                      fontSize: 11.5,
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

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 12,
                    paddingTop: 8,
                    borderTop: `1px solid ${PALETTE.hairline}`,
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

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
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
                </div>
              </section>

              {/* 5. REAL CPYTHON + NUMPY STEP RUNNER & CONSOLE */}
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
                      {isRunningGuidedPy
                        ? 'Running CPython…'
                        : `Run Python (Steps 1–${step.stepNumber})`}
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
                        ndarray{guidedPyResult.tensors.length === 1 ? '' : 's'} (
                        {formatBytes(guidedRamTotalBytes)})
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

              {/* 6. INTERACTIVE LIVE XOR TRAINER */}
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
                      <span style={{ color: PALETTE.slate }}>Average Error: </span>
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
                      ERROR
                    </span>
                    <svg
                      viewBox="0 0 110 28"
                      width="110"
                      height="28"
                      role="img"
                      aria-label="Average error curve sparkline"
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

                {/* Interactive XOR Input Preset Buttons */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                    gap: 6,
                    minWidth: 0,
                  }}
                >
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
                          padding: '0 4px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          fontSize: 11,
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
                  padding: '10px',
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
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                      fontFamily: MONO_FONT,
                      color: PALETTE.slate,
                    }}
                  >
                    xor_sandbox.py · Editable CPython + NumPy
                  </span>

                  <span
                    style={{
                      fontSize: 10.5,
                      fontFamily: MONO_FONT,
                      color: syncedFromPython ? '#34d399' : PALETTE.dim,
                    }}
                  >
                    {syncedFromPython
                      ? `✓ Synced weights · Error ${net.loss.toFixed(4)}`
                      : 'Tap any line to X-Ray · Run to sync'}
                  </span>
                </div>

                {/* Dark Monospace Python Editor */}
                <textarea
                  ref={sandboxTextareaRef}
                  value={sandboxCode}
                  onChange={handleSandboxTextareaChange}
                  onClick={(e) => setSandboxCaret(e.currentTarget.selectionStart ?? 0)}
                  onKeyUp={(e) => setSandboxCaret(e.currentTarget.selectionStart ?? 0)}
                  onSelect={(e) => setSandboxCaret(e.currentTarget.selectionStart ?? 0)}
                  onKeyDown={(e) => {
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      const target = e.currentTarget;
                      const start = target.selectionStart ?? 0;
                      const end = target.selectionEnd ?? start;
                      const next = `${sandboxCode.slice(0, start)}    ${sandboxCode.slice(end)}`;
                      const nextCaret = start + 4;
                      pendingSandboxCaretRef.current = nextCaret;
                      setSandboxCode(next);
                      setSandboxCaret(nextCaret);
                    }
                  }}
                  aria-label="Python NumPy sandbox code editor"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  style={{
                    width: '100%',
                    minHeight: 164,
                    boxSizing: 'border-box',
                    padding: '10px',
                    borderRadius: 10,
                    background: PALETTE.elevated,
                    border: `1px solid ${PALETTE.hairlineStrong}`,
                    color: PALETTE.ivory,
                    caretColor: '#34d399',
                    fontFamily: MONO_FONT,
                    fontSize: 14,
                    lineHeight: 1.5,
                    tabSize: 4,
                    whiteSpace: 'pre',
                    overflowX: 'auto',
                    overflowY: 'auto',
                    resize: 'none',
                    outline: 'none',
                  }}
                />

                {/* Non-blurring Python / NumPy Programmer Symbol Bar */}
                <CodeSymbolBar
                  targetRef={sandboxTextareaRef}
                  value={sandboxCode}
                  onChange={(nextVal, nextCaret) => {
                    if (nextCaret !== undefined) {
                      pendingSandboxCaretRef.current = nextCaret;
                      setSandboxCaret(nextCaret);
                    }
                    setSandboxCode(nextVal);
                  }}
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
                          padding: '0 10px',
                          borderRadius: 9,
                          cursor: 'pointer',
                          fontSize: 11.5,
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
                    Tap <strong style={{ color: '#6ee7b7' }}>Run Python (NumPy)</strong> to execute
                    real CPython + NumPy in WebAssembly and sync trained weights into the Neural
                    X-Ray above.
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
                    Every <code style={{ color: '#93c5fd' }}>np.ndarray</code> created in your
                    script appears here with exact CPython shape, dtype, and{' '}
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
                    {sandboxResult.tensors.map((tensor: PyTensorInfo) => (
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

              {/* CPython WASM Runtime Info Card */}
              <section
                aria-label="CPython WebAssembly Sandbox Info"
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
                    minWidth: 0,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 10.5,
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
                        margin: '2px 0 0',
                        fontSize: 15.5,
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

                <p
                  style={{
                    margin: 0,
                    fontSize: 12.5,
                    lineHeight: 1.45,
                    color: PALETTE.slate,
                  }}
                >
                  Edit real NumPy code above and run it directly in your browser via WebAssembly.
                  Both plain-English names (
                  <code style={{ fontFamily: MONO_FONT, color: '#93c5fd' }}>layer1_weights</code>{' '}
                  &amp;{' '}
                  <code style={{ fontFamily: MONO_FONT, color: '#93c5fd' }}>output_weights</code>)
                  and classic names (
                  <code style={{ fontFamily: MONO_FONT, color: '#93c5fd' }}>W1</code> &amp;{' '}
                  <code style={{ fontFamily: MONO_FONT, color: '#93c5fd' }}>W2</code>) sync
                  straight into the live Neural X-Ray &amp; Decision Boundary.
                </p>
              </section>
            </>
          )}
        </div>
      </div>

      {/* Slide-Over AI Neural Tutor Chat Drawer */}
      <NeuralTutorDrawer
        open={tutorOpen}
        onClose={() => setTutorOpen(false)}
        hasGeminiKey={Boolean(geminiApiKey?.trim())}
        messages={tutorMessages}
        isThinking={isTutorThinking}
        draft={tutorDraft}
        onDraftChange={setTutorDraft}
        onSendQuestion={handleSendTutorQuestion}
        activeContext={tutorContext}
      />

      <style>{`
        @keyframes phoenix-spin { to { transform: rotate(360deg); } }
        @keyframes phoenix-slide-up {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .phoenix-symbol-key {
          transition: transform 80ms ease, background-color 80ms ease, border-color 80ms ease;
        }
        .phoenix-symbol-key:active {
          transform: scale(0.94);
          background-color: #1e293b !important;
          border-color: rgba(96, 165, 250, 0.48) !important;
        }
        .phoenix-symbol-bar::-webkit-scrollbar {
          display: none;
        }
        .phoenix-hide-scroll::-webkit-scrollbar {
          display: none;
        }
      `}</style>
    </div>
  );
};
