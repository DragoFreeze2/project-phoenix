export type ComboStyleId = 'boxing' | 'kickboxing' | 'defense';

export type ComboPaceId = 'steady' | 'fight' | 'blitz';

export interface DojoCombo {
  id: string;
  code: string;
  spoken: string;
  breakdown: string;
}

export interface ComboStyleOption {
  id: ComboStyleId;
  label: string;
  sessionStyle: string;
}

export interface ComboPaceOption {
  id: ComboPaceId;
  label: string;
  shortLabel: string;
  intervalMs: number;
}

export const COMBO_STYLES: ComboStyleOption[] = [
  { id: 'boxing', label: 'Boxing', sessionStyle: 'Boxing' },
  { id: 'kickboxing', label: 'Kickboxing', sessionStyle: 'Kickboxing / Muay Thai' },
  { id: 'defense', label: 'Defense', sessionStyle: 'Defense & Counters' },
];

export const COMBO_PACES: ComboPaceOption[] = [
  { id: 'steady', label: 'Steady 5s', shortLabel: '5s', intervalMs: 5000 },
  { id: 'fight', label: 'Fight 3.5s', shortLabel: '3.5s', intervalMs: 3500 },
  { id: 'blitz', label: 'Blitz 2.2s', shortLabel: '2.2s', intervalMs: 2200 },
];

export const COMBO_PACE_MS: Record<ComboPaceId, number> = {
  steady: 5000,
  fight: 3500,
  blitz: 2200,
};

export const DOJO_COMBOS: Record<ComboStyleId, DojoCombo[]> = {
  boxing: [
    {
      id: 'box-1-2',
      code: '1 - 2',
      spoken: 'One, two',
      breakdown: 'Jab · Cross',
    },
    {
      id: 'box-1-2-3',
      code: '1 - 2 - 3',
      spoken: 'One, two, three',
      breakdown: 'Jab · Cross · Lead Hook',
    },
    {
      id: 'box-1-1-2',
      code: '1 - 1 - 2',
      spoken: 'One, one, two',
      breakdown: 'Double Jab · Cross',
    },
    {
      id: 'box-1-2-3-2',
      code: '1 - 2 - 3 - 2',
      spoken: 'One, two, three, two',
      breakdown: 'Jab · Cross · Lead Hook · Cross',
    },
    {
      id: 'box-2-3-2',
      code: '2 - 3 - 2',
      spoken: 'Two, three, two',
      breakdown: 'Cross · Lead Hook · Cross',
    },
    {
      id: 'box-1-6-3-2',
      code: '1 - 6 - 3 - 2',
      spoken: 'One, six, three, two',
      breakdown: 'Jab · Rear Uppercut · Lead Hook · Cross',
    },
    {
      id: 'box-1-2-5-2',
      code: '1 - 2 - 5 - 2',
      spoken: 'One, two, five, two',
      breakdown: 'Jab · Cross · Lead Uppercut · Cross',
    },
    {
      id: 'box-1-2-3b-3',
      code: '1 - 2 - 3B - 3',
      spoken: 'One, two, body hook, head hook',
      breakdown: 'Jab · Cross · Lead Hook Body · Lead Hook Head',
    },
    {
      id: 'box-1b-2-3',
      code: '1B - 2 - 3',
      spoken: 'Body jab, two, three',
      breakdown: 'Jab to Body · Cross · Lead Hook',
    },
    {
      id: 'box-3-2-3',
      code: '3 - 2 - 3',
      spoken: 'Three, two, three',
      breakdown: 'Lead Hook · Cross · Lead Hook',
    },
  ],
  kickboxing: [
    {
      id: 'kb-1-2-low',
      code: '1 - 2 - LOW KICK',
      spoken: 'One, two, low kick',
      breakdown: 'Jab · Cross · Rear Low Kick',
    },
    {
      id: 'kb-1-2-3-body',
      code: '1 - 2 - 3 - BODY KICK',
      spoken: 'One, two, three, body kick',
      breakdown: 'Jab · Cross · Lead Hook · Rear Body Kick',
    },
    {
      id: 'kb-teep-1-2-knee',
      code: 'TEEP - 1 - 2 - KNEE',
      spoken: 'Teep, one, two, knee',
      breakdown: 'Lead Push Kick · Jab · Cross · Rear Knee',
    },
    {
      id: 'kb-jab-cross-switch',
      code: '1 - 2 - SWITCH KICK',
      spoken: 'Jab, cross, switch kick',
      breakdown: 'Jab · Cross · Switch Left Roundhouse',
    },
    {
      id: 'kb-1-2-elbow-knee',
      code: '1 - 2 - ELBOW - KNEE',
      spoken: 'One, two, elbow, knee',
      breakdown: 'Jab · Cross · Lead Elbow · Rear Knee',
    },
    {
      id: 'kb-inside-2-3-low',
      code: 'INSIDE KICK - 2 - 3',
      spoken: 'Inside leg kick, two, three',
      breakdown: 'Lead Inside Leg Kick · Cross · Lead Hook',
    },
    {
      id: 'kb-1-2-3-high',
      code: '1 - 2 - 3 - HIGH KICK',
      spoken: 'One, two, three, high kick',
      breakdown: 'Jab · Cross · Lead Hook · Rear Head Kick',
    },
    {
      id: 'kb-teep-fake-2-elbow',
      code: 'TEEP FAKE - 2 - ELBOW',
      spoken: 'Teep fake, cross, lead elbow',
      breakdown: 'Fake Teep Step-In · Cross · Lead Horizontal Elbow',
    },
    {
      id: 'kb-2-3-low-2',
      code: '2 - 3 - LOW KICK - 2',
      spoken: 'Two, three, low kick, two',
      breakdown: 'Cross · Lead Hook · Rear Low Kick · Cross',
    },
    {
      id: 'kb-1-switch-2-knee',
      code: '1 - SWITCH KICK - 2',
      spoken: 'One, switch kick, two',
      breakdown: 'Jab · Switch Body Kick · Cross',
    },
  ],
  defense: [
    {
      id: 'def-1-2-slip-2',
      code: '1 - 2 - SLIP - 2',
      spoken: 'One, two, slip, two',
      breakdown: 'Jab · Cross · Slip Right · Cross',
    },
    {
      id: 'def-1-2-roll-3-2',
      code: '1 - 2 - ROLL - 3 - 2',
      spoken: 'One, two, roll, three, two',
      breakdown: 'Jab · Cross · Roll Under · Lead Hook · Cross',
    },
    {
      id: 'def-parry-2-3',
      code: 'PARRY - 2 - 3',
      spoken: 'Parry, two, three',
      breakdown: 'Rear Hand Parry · Cross · Lead Hook',
    },
    {
      id: 'def-pull-2-3-2',
      code: 'PULL - 2 - 3 - 2',
      spoken: 'Pull, two, three, two',
      breakdown: 'Pull Back · Counter Cross · Lead Hook · Cross',
    },
    {
      id: 'def-slip-6-3-2',
      code: 'SLIP - 6 - 3 - 2',
      spoken: 'Slip, six, three, two',
      breakdown: 'Slip Right · Rear Uppercut · Lead Hook · Cross',
    },
    {
      id: 'def-block-low-2',
      code: 'BLOCK - LOW KICK - 2',
      spoken: 'Block, low kick, two',
      breakdown: 'Check Shield · Return Low Kick · Cross',
    },
    {
      id: 'def-slip-left-3-2',
      code: 'SLIP L - 3 - 2',
      spoken: 'Slip left, three, two',
      breakdown: 'Slip Outside Jab · Lead Hook · Cross',
    },
    {
      id: 'def-1-2-pivot-2',
      code: '1 - 2 - PIVOT - 2',
      spoken: 'One, two, pivot, two',
      breakdown: 'Jab · Cross · Lead-Foot Pivot · Counter Cross',
    },
    {
      id: 'def-cover-3-2-3',
      code: 'COVER - 3 - 2 - 3',
      spoken: 'Cover, three, two, three',
      breakdown: 'High Guard Absorb · Hook · Cross · Hook',
    },
    {
      id: 'def-roll-2-3-roll',
      code: 'ROLL - 2 - 3 - ROLL',
      spoken: 'Roll, two, three, roll out',
      breakdown: 'Roll Under Hook · Cross · Lead Hook · Roll Out',
    },
  ],
};

/**
 * Picks a fresh random combo index that never repeats `currentIdx`.
 */
export function pickNextComboIndex(length: number, currentIdx: number): number {
  if (length <= 1) return 0;
  const safeCurrent = ((currentIdx % length) + length) % length;
  const offset = 1 + Math.floor(Math.random() * (length - 1));
  return (safeCurrent + offset) % length;
}

/**
 * Safely normalizes persisted or curriculum style values into a valid ComboStyleId.
 */
export function normalizeComboStyle(raw: unknown): ComboStyleId {
  if (raw === 'boxing' || raw === 'kickboxing' || raw === 'defense') {
    return raw;
  }
  if (raw === 'muay-thai' || raw === 'muaythai' || raw === 'kicks') {
    return 'kickboxing';
  }
  return 'boxing';
}

export function normalizeComboPace(raw: unknown): ComboPaceId {
  if (raw === 'steady' || raw === 'fight' || raw === 'blitz') {
    return raw;
  }
  return 'fight';
}
