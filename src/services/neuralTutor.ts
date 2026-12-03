import { DEFAULT_GEMINI_MODEL } from './gemini.ts';

export interface TutorMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export interface NeuralTutorContext {
  stepNumber: number;
  stepTitle: string;
  targetCode: string;
  typedCode: string;
  mode: 'guided' | 'sandbox';
  activeInput: [number, number];
  expectedOutput: number;
  currentGuess: number;
  epoch: number;
  loss: number;
}

interface GeminiTurn {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

const OFFLINE_GEMINI_TIP =
  'Tip: Add a free Gemini API key in Settings (gear icon) to unlock unlimited custom AI answers.';

function formatGuessPct(guess: number): string {
  const clamped = Number.isFinite(guess) ? Math.max(0, Math.min(1, guess)) : 0;
  return `${(clamped * 100).toFixed(1)}%`;
}

function buildTutorSystemInstruction(context: NeuralTutorContext): string {
  const guessPct = formatGuessPct(context.currentGuess);
  const lossText = Number.isFinite(context.loss) ? context.loss.toFixed(4) : '0.0000';
  const typedText = context.typedCode.trim() ? context.typedCode : '(nothing typed yet)';

  return [
    "You are a blunt, crystal-clear Neural Networks tutor inside Project Phoenix's AI Lab. Explain concepts in plain everyday English (like explaining to a smart friend, zero textbook jargon). Always reference the concrete numbers from the user's current screen when helpful. Keep answers concise (3–6 short sentences or crisp bullets) unless they ask to go deeper.",
    '',
    'Live screen context:',
    `- Mode: ${context.mode === 'guided' ? 'Guided Steps' : 'Python Sandbox'}`,
    `- Current Step: Step ${context.stepNumber}/8 — ${context.stepTitle}`,
    `- Target Code: ${context.targetCode}`,
    `- Code Typed So Far: ${typedText}`,
    `- Active Input Pair: [${context.activeInput[0]}, ${context.activeInput[1]}] (expected answer: ${context.expectedOutput})`,
    `- Network's Current Guess: ${guessPct} (${context.currentGuess.toFixed(3)})`,
    `- Training Progress: Epoch ${context.epoch}, current error (MSE) = ${lossText}`,
  ].join('\n');
}

function sanitizeTutorHistory(history: TutorMessage[], question: string): GeminiTurn[] {
  const cleanQuestion = question.trim();
  const turns: GeminiTurn[] = [];

  for (const msg of history.slice(-10)) {
    const text = msg.text.trim();
    if (!text) continue;
    const role: 'user' | 'model' = msg.role === 'assistant' ? 'model' : 'user';
    if (turns.length === 0 && role !== 'user') continue;
    const last = turns[turns.length - 1];
    if (last && last.role === role) {
      last.parts[0].text = `${last.parts[0].text}\n\n${text}`;
    } else {
      turns.push({ role, parts: [{ text }] });
    }
  }

  let bounded = turns.slice(-8);
  while (bounded.length > 0 && bounded[0].role !== 'user') {
    bounded = bounded.slice(1);
  }

  if (cleanQuestion) {
    const last = bounded[bounded.length - 1];
    if (last && last.role === 'user') {
      if (last.parts[0].text !== cleanQuestion) {
        last.parts[0].text = `${last.parts[0].text}\n\n${cleanQuestion}`;
      }
    } else {
      bounded.push({ role: 'user', parts: [{ text: cleanQuestion }] });
    }
  }

  return bounded;
}

async function callGeminiTutor(
  apiKey: string,
  model: string,
  systemInstruction: string,
  contents: GeminiTurn[]
): Promise<string> {
  const safeModel = model.replace(/[^a-zA-Z0-9._-]/g, '') || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents,
      generationConfig: {
        temperature: 0.45,
      },
    }),
  });

  if (res.status === 404 && safeModel !== DEFAULT_GEMINI_MODEL) {
    return callGeminiTutor(apiKey, DEFAULT_GEMINI_MODEL, systemInstruction, contents);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 160) || res.statusText}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text =
    data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('') ?? '';
  if (!text.trim()) {
    throw new Error('Gemini returned an empty response.');
  }
  return text.trim();
}

function buildStepSummary(context: NeuralTutorContext): string {
  const [x1, x2] = context.activeInput;
  const guessPct = formatGuessPct(context.currentGuess);
  const lossText = Number.isFinite(context.loss) ? context.loss.toFixed(4) : '0.0000';

  const stepPlainEnglish: Record<number, string> = {
    1: 'You are loading NumPy (nicknamed `np`) so Python can crunch whole grids of numbers at C speed instead of crawling through slow loops.',
    2: 'You are packing all 4 XOR questions (`[0,0]`, `[0,1]`, `[1,0]`, `[1,1]`) into one 4×2 table called `inputs` so the network can test all 4 at once.',
    3: 'You are creating 4 hidden detectors (`layer1_weights`) with random starting knobs so each detector learns to watch a different pattern.',
    4: 'You are creating `output_weights` (4 random numbers) to decide how much to trust each hidden detector when making the final guess.',
    5: 'You are building `squash(score)`, an S-curve that turns any wild raw number (like −50 or +50) into a clean 0%–100% confidence.',
    6: 'You are pushing all 4 questions through the 4 hidden detectors (`inputs @ layer1_weights`) and squashing the results into 0%–100% signals inside `hidden`.',
    7: 'You are turning all 4 mistakes into a single `error` score by squaring `(expected - guess)` so misses cannot cancel each other out.',
    8: 'You are nudging `output_weights` slightly downhill (`-= step_size * ...`) in the direction that shrinks `error` on the next round.',
  };

  const stepLine =
    stepPlainEnglish[context.stepNumber] ??
    `You are working on \`${context.targetCode}\` inside ${context.mode === 'sandbox' ? 'the Python Sandbox' : 'Guided Steps'}.`;

  return [
    `**Step ${context.stepNumber}: ${context.stepTitle}** (\`${context.targetCode}\`)`,
    stepLine,
    `Right now on your screen, you are testing **[${x1}, ${x2}]** (expected **${context.expectedOutput}**). At **epoch ${context.epoch}**, the network guesses **${guessPct}** and total error is **${lossText}**.`,
  ].join('\n\n');
}

function buildOfflineTutorReply(question: string, context: NeuralTutorContext): string {
  const q = question.trim().toLowerCase();
  const [x1, x2] = context.activeInput;
  const guessPct = formatGuessPct(context.currentGuess);
  const lossText = Number.isFinite(context.loss) ? context.loss.toFixed(4) : '0.0000';

  let body = '';

  if (
    !q ||
    /\b(what is happening|what's happening|this step|current step|explain step|what does this do|stuck|help me)\b/i.test(
      q
    )
  ) {
    body = buildStepSummary(context);
  } else if (/\bepoch(s)?\b/i.test(q)) {
    body = [
      `An **epoch** is simply **1 full round of practice** across all 4 XOR questions.`,
      `In one epoch, the network guesses all 4 answers, checks how wrong it was (\`error\`), and nudges every weight once. Right now you are on **epoch ${context.epoch}** with error **${lossText}** — hit Train ~1,000 epochs and watch error drop near 0.000.`,
    ].join('\n\n');
  } else if (/\bstep_size\b|\blearning\s*rate\b|\blr\b/i.test(q)) {
    body = [
      `**\`step_size\`** (often called learning rate) controls **how big a nudge** the weights get after each mistake.`,
      `Too tiny (like \`0.01\`) and the network crawls forever; too huge (like \`50\`) and it overshoots the answer and bounces wildly. Around \`1.2\`–\`1.5\` walks smoothly downhill on XOR (currently at epoch **${context.epoch}**, error **${lossText}**).`,
    ].join('\n\n');
  } else if (/\b(hidden\s*layer|detector|detectors|hidden)\b/i.test(q)) {
    body = [
      `A **hidden detector** is a middle-layer mini-brain that looks for one useful clue in the inputs before the final decision.`,
      `One straight line cannot solve XOR, so \`layer1_weights\` creates **4 hidden detectors** that each draw a different line. The output layer then combines their 4 signals to nail \`[0,1]→1\` and \`[1,0]→1\` while keeping \`[0,0]→0\` and \`[1,1]→0\`.`,
    ].join('\n\n');
  } else if (/\b(xor|straight\s*line|linear|separable)\b/i.test(q)) {
    body = [
      `**XOR** means *"one OR the other, NOT both"* — \`[0,1]\` and \`[1,0]\` give **1**, while \`[0,0]\` and \`[1,1]\` give **0**.`,
      `Plot those 4 corners on a square: the 1s sit on opposite diagonals, so **no single straight line** can ever separate them. That is why we need 4 hidden detectors plus \`squash(...)\` to bend the decision boundary around the corners.`,
    ].join('\n\n');
  } else if (/\b(squash|sigmoid)\b/i.test(q)) {
    body = [
      `**\`squash(score)\`** (the sigmoid S-curve) takes any raw score from \`-∞\` to \`+∞\` and squeezes it neatly between **0% and 100%**.`,
      `Big negative scores squash near \`0.0\`, \`0\` lands right at \`0.5\` (50%), and big positive scores squash near \`1.0\`. For your active input **[${x1}, ${x2}]**, the final squashed guess is **${guessPct}** (expected **${context.expectedOutput}**).`,
    ].join('\n\n');
  } else if (/\.t\b|\btranspose\b/i.test(q)) {
    body = [
      `**\`.T\` (transpose)** just **flips a grid sideways** — rows become columns and columns become rows.`,
      `Here, \`hidden\` is **(4 questions × 4 detectors)** and \`error_signal\` is **(4 questions × 1)**. Flipping \`hidden.T\` to **(4 detectors × 4 questions)** lets \`hidden.T @ error_signal\` line up each detector's activity with each question's mistake, producing a **(4 × 1)** nudge that matches \`output_weights\`'s exact shape.`,
    ].join('\n\n');
  } else if (/@|\bmatrix\s*multipl|\bmatmul\b|\bdot\s*product\b/i.test(q)) {
    body = [
      `The **\`@\`** symbol multiplies two number grids together in **one C-speed shot**, matching every input with its weight and adding them up.`,
      `In \`inputs @ layer1_weights\`, a **(4 × 2)** table meets a **(2 × 4)** weight grid — the inner \`2\`s cancel out and you instantly get **(4 × 4)** raw scores (4 detector scores for each of the 4 XOR questions).`,
    ].join('\n\n');
  } else if (/\b(bias|layer1_bias|output_bias)\b/i.test(q)) {
    body = [
      `A **bias** is a detector's **resting threshold** — a constant offset added before squashing so a detector does not have to pass through \`[0, 0]\`.`,
      `Think of weights as the *tilt* of a line and bias as *sliding that line left, right, up, or down*. Without bias, a detector can only pivot around zero; with bias, it can shift anywhere on the map to separate XOR cleanly.`,
    ].join('\n\n');
  } else if (/\b(weight|weights|sensitivity|neuron)\b/i.test(q)) {
    body = [
      `A **weight** is just a **sensitivity knob** (or trust dial) on a connection.`,
      `Big positive weight = "when this input fires, push the score WAY up." Negative weight = "push the score down." Near zero = "ignore it." Right now at epoch **${context.epoch}**, training is tuning all weights so **[${x1}, ${x2}]** lands on **${context.expectedOutput}** (currently **${guessPct}**).`,
    ].join('\n\n');
  } else if (/\b(error|loss|mse)\b/i.test(q)) {
    body = [
      `**\`error\`** (Mean Squared Error) is a single scoreboard telling us **how wrong our 4 guesses are overall** — currently **${lossText}** at epoch **${context.epoch}**.`,
      `We square \`(expected - guess)\` before averaging for two reasons: negative and positive misses cannot cancel out to fake a zero, and big misses get punished much harder than tiny ones.`,
    ].join('\n\n');
  } else if (/\b(backprop|gradient|learn|nudge|blame)\b/i.test(q)) {
    body = [
      `**Learning (backprop)** is just **blaming the weights and nudging them downhill**.`,
      `First we check how far \`guess\` (**${guessPct}** on **[${x1}, ${x2}]**) missed \`expected\` (**${context.expectedOutput}**). Then we trace that blame backward through the weights and subtract a small step (\`-= step_size * blame\`) so error (**${lossText}**) drops on the next epoch.`,
    ].join('\n\n');
  } else {
    body = buildStepSummary(context);
  }

  return `${body}\n\n_${OFFLINE_GEMINI_TIP}_`;
}

export async function askNeuralTutor(opts: {
  question: string;
  history: TutorMessage[];
  context: NeuralTutorContext;
  apiKey?: string;
  model?: string;
}): Promise<{ reply: string; usedGemini: boolean }> {
  const { question, history, context, apiKey, model } = opts;
  const trimmedKey = apiKey?.trim() ?? '';

  if (trimmedKey) {
    try {
      const systemInstruction = buildTutorSystemInstruction(context);
      const contents = sanitizeTutorHistory(history, question);
      if (contents.length > 0) {
        const reply = await callGeminiTutor(
          trimmedKey,
          model?.trim() || DEFAULT_GEMINI_MODEL,
          systemInstruction,
          contents
        );
        return { reply, usedGemini: true };
      }
    } catch {
      // Fall back cleanly to the offline plain-English explainer
    }
  }

  return {
    reply: buildOfflineTutorReply(question, context),
    usedGemini: false,
  };
}
