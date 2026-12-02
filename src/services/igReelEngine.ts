import { DEFAULT_GEMINI_MODEL } from './gemini.ts';

export interface HookFormula {
  id: number;
  name: string;
  template: string;
  example: string;
  onScreen: string;
  bestFor: string;
  trap: string;
  matchRegex: RegExp;
}

export const HOOK_FORMULAS: HookFormula[] = [
  {
    id: 1,
    name: 'Cost Confession',
    template: '{Specific amount} is what {one mistake} cost me.',
    example: '$18,000 is what one missing clause cost me.',
    onScreen: '$18,000 MISTAKE',
    bestFor: 'Trust, fast. People finish the videos where you are the one who looks bad.',
    trap: "A fake cost. 'It cost me my peace of mind' is not a number and everybody can hear that.",
    matchRegex: /\$\s?\d[\d,]*\s+(?:is|was) what\b|\bcost (?:me|us|him|her|them)\b|\blost\b[^.!?]{0,20}\$\s?\d/i,
  },
  {
    id: 2,
    name: 'Negative Command',
    template: 'Stop {common action}. Do {alternative} instead.',
    example: 'Stop posting three times a day. Post twice and reply to every comment for an hour.',
    onScreen: 'STOP POSTING DAILY',
    bestFor: 'Saves and arguments. The imperative gets attention that a statement does not.',
    trap: 'Telling people to stop doing something nobody does. The habit has to be one the viewer recognises in themselves.',
    matchRegex: /^\s*(?:stop|quit|never|don'?t|dont|please)\b[^.!?]{0,30}\b(?:do|be|make|buy|use|start|say|post|send|take|charge)?\b|\b(?:do not|don'?t|dont|never) (?:do|be|make|buy|use|start|say|post|take)\b|\bquit your\b/i,
  },
  {
    id: 3,
    name: 'Nobody Tells You',
    template: 'Nobody tells you that {uncomfortable truth about the thing they want}.',
    example: 'Nobody tells you that your first 30 reels are supposed to flop.',
    onScreen: 'YOUR FIRST 30 WILL FLOP',
    bestFor: 'New audiences. It positions you as the person who says the quiet part.',
    trap: 'Picking a truth everybody already says. If the comments are agreeing before you finish, it was not a secret.',
    matchRegex: /\b(?:nobody|no one|nobody ever)\s+(?:ever\s+)?(?:tells|told|talks|talked|says|said|mentions|teaches)\b|\bwhat (?:nobody|no one) (?:tells|says)\b/i,
  },
  {
    id: 4,
    name: 'The Replacement',
    template: '{This thing} replaced {expensive thing} for {price}.',
    example: 'This $12 tool replaced the editor I was paying $2,000 a month.',
    onScreen: '$2,000 -> $12',
    bestFor: 'Demos and tool videos. The price gap does the work.',
    trap: 'Overstating the replacement. If it replaced 60% of the job, say 60%, or the comments will say it for you.',
    matchRegex: /\breplaced?\b[^.!?]*\$\s?\d|\$\s?\d[^.!?]*\breplaced?\b|\binstead of (?:paying|hiring)\b/i,
  },
  {
    id: 5,
    name: 'Time Collapse',
    template: 'This used to take me {long time}. It now takes {short time}.',
    example: 'Proposals used to take me five hours. They take twenty minutes now.',
    onScreen: '5 HOURS -> 20 MIN',
    bestFor: 'Process videos where the payoff is speed. Reads instantly on screen.',
    trap: 'A ratio nobody believes. 40 hours to 4 seconds gets treated as a lie even when it is true.',
    matchRegex: /\bused to take\b|\bnow (?:it )?(?:only )?takes?\b|\btakes? (?:me )?\d+\s*(?:sec|second|min|minute|hour|hr)/i,
  },
  {
    id: 6,
    name: 'The Receipt',
    template: 'I {did thing} for {N days}. Here are the actual numbers.',
    example: 'I posted one reel a day for 60 days. Here is what it did to my DMs.',
    onScreen: '60 DAYS. REAL NUMBERS.',
    bestFor: 'Experiments. Pairs with a screen recording of the real dashboard, which is the whole value.',
    trap: 'Not showing the screen. A numbers video with no screen recording is a numbers claim.',
    matchRegex: /\bi\s+\w+(?:ed)?\s+[^.!?]{0,30}\bfor\s+\d+\s+(?:days?|weeks?|months?|years?)\b|\bhere (?:are|is) (?:the|my)\b[^.!?]*\bnumbers\b|\bwe(?:'ll| will)? do \$\s?\d/i,
  },
  {
    id: 7,
    name: 'Wrong Way, Right Way',
    template: 'You are doing {thing} wrong, and it is not your fault. {The fix}.',
    example: 'You are writing captions wrong, and it is not your fault. Instagram hides everything after line one.',
    onScreen: 'YOUR CAPTIONS ARE CUT',
    bestFor: "Teaching. The 'not your fault' half stops it reading as an insult, which is what kills this one.",
    trap: "Skipping the absolution. 'You are doing it wrong' on its own makes people leave rather than learn.",
    matchRegex: /\b(?:big(?:gest)?|common|the) mistake\b|\bmistake (?:that|people|i)\b|\byou'?(?:re| are) doing\b[^.!?]*\bwrong\b|\bdoing (?:it|this) wrong\b/i,
  },
  {
    id: 8,
    name: 'Insider Leak',
    template: 'I spent {N years} {inside the thing}. Here is what we never said out loud.',
    example: 'I spent six years selling agency retainers. Here is what we never put in the proposal.',
    onScreen: '6 YEARS INSIDE',
    bestFor: 'Authority without a credential slide. Works only if the years are real.',
    trap: 'Promising a secret and delivering the brochure. The comments are merciless about this one.',
    matchRegex: /\bi (?:spent|worked|ran|was|have been)\b[^.!?]*\b\d+\s*\+?\s*years?\b|\bwe never (?:told|said|showed)\b|\bnobody (?:puts|tells you about)\b|\bi (?:sell|sold|run)\b[^.!?]*\$\s?\d/i,
  },
  {
    id: 9,
    name: 'The Steal',
    template: 'Steal this {artifact}. It took me {time} to get right.',
    example: 'Steal this four-line follow-up. It took me two years and a lot of dead leads.',
    onScreen: 'STEAL THIS',
    bestFor: 'Saves and sends, which are the two metrics that move reach the most.',
    trap: 'The artifact not being on screen. If they cannot screenshot it, there is nothing to steal.',
    matchRegex: /^\s*steal\b|\bsteal (?:this|these|my)\b|^\s*(?:here'?s|this is) (?:the|my) (?:exact|literal)\b/i,
  },
  {
    id: 10,
    name: 'If This, Then Watch',
    template: 'If you {specific situation}, this {short time} fixes it.',
    example: 'If your reels get views and no followers, the next 40 seconds fix it.',
    onScreen: 'VIEWS BUT NO FOLLOWERS?',
    bestFor: 'Qualifying hard. Fewer people stay, and the ones who do are the ones who buy.',
    trap: "A situation so broad it qualifies nobody. 'If you want to grow' is not a situation.",
    matchRegex: /^\s*if (?:you|i|we|your|my|they)\b/i,
  },
  {
    id: 11,
    name: 'Numbered With A Favourite',
    template: '{N} {things} that {outcome}. Number {k} is the one nobody uses.',
    example: 'Five caption edits that double saves. Number four is the one nobody does.',
    onScreen: '5 EDITS. #4 IS THE ONE.',
    bestFor: 'Retention through the middle: naming a favourite gives people a reason to stay past three.',
    trap: 'N above seven. Nobody believes you have nine good ones, and you do not.',
    matchRegex: /^\s*(?:here are\s+)?\d+\s+\w+|\bnumber \d+\b|\b(?:three|four|five|seven|ten)\s+\w+\s+(?:every|that|you)\b/i,
  },
  {
    id: 12,
    name: 'The Objection',
    template: '"{Objection they actually say}." Fine. Here is the version that works anyway.',
    example: '"I don\'t want to be on camera." Fine. Here is the faceless version that still sells.',
    onScreen: '"I HATE BEING ON CAMERA"',
    bestFor: 'Selling to the people who already said no once.',
    trap: 'Inventing the objection. Pull it verbatim from a DM or a comment, including the bad grammar.',
    matchRegex: /^\s*["“'][^"”']{5,120}["”'][,.]?\s*(?:fine|ok|okay|sure|right|here)/i,
  },
  {
    id: 13,
    name: 'Before And After, On Screen',
    template: '{Show the old thing}. {Show the new thing}. {One sentence on the lever}.',
    example: 'This was my profile in March. This is it now. I changed the name field, nothing else.',
    onScreen: 'MARCH  /  NOW',
    bestFor: 'Anything visual. The cut between the two frames is the hook, the words are secondary.',
    trap: 'Three levers. Name one thing that changed or the transformation stops being believable.',
    matchRegex: /\b(?:this|that) was\b[^.!?]*[.!?]\s*(?:this|that) is\b|\bbefore\b[^.!?]*\bafter\b|\bi (?:look|looked) back at\b/i,
  },
  {
    id: 14,
    name: 'The Callout',
    template: '{Specific group}, this is the one you have been ignoring.',
    example: 'Photographers charging under $2,000: this is the pricing page you have been avoiding.',
    onScreen: 'PHOTOGRAPHERS UNDER $2K',
    bestFor: 'Cutting a broad audience down to the one that converts. Send rate goes up because people tag each other.',
    trap: "A group so large it is not a callout. 'Entrepreneurs' is not a group.",
    matchRegex: /^\s*(?:every|all|any)\s+\w+|^\s*[a-z][\w ]{2,28}(?:ers|ists|ors|ants)\b\s*[,:]|^\s*for (?:viewers|people|anyone|those|everyone)\b|^\s*(?:attention|listen up)\b/i,
  },
  {
    id: 15,
    name: 'The Flop Record',
    template: 'My first {N} {attempts} did nothing. Here is what changed on {N+1}.',
    example: 'My first 47 reels averaged 300 views. Number 48 did 400,000. One thing was different.',
    onScreen: '47 FLOPS, THEN THIS',
    bestFor: 'People at the start, which is most of the audience. High comment rate.',
    trap: "Making the change sound like luck. If the answer is 'I got lucky', there is no video.",
    matchRegex: /\bmy first\s+\d+\b|\bfirst\s+\d+\s+(?:reels?|videos?|posts?|clients?|months?)\b/i,
  },
  {
    id: 16,
    name: 'The Verbatim Question',
    template: '"{Question exactly as it was asked}" - I get this every week.',
    example: '"How do I post consistently without hating it?" I get this one every week.',
    onScreen: 'ASKED EVERY WEEK',
    bestFor: 'Search. A question typed the way people type it is what Instagram search is matching against.',
    trap: 'Tidying the question up. The value is that it is in their words, typos and all.',
    matchRegex: /^\s*["“']?(?:how|what|what'?s|why|when|where|who|which|can|should|do|does|did|is|are|have you|would you)\b[^?]{3,110}\?/i,
  },
  {
    id: 17,
    name: 'Head To Head',
    template: '{A} versus {B}. I ran both for {time} and one of them was not close.',
    example: 'Carousels versus reels. I ran both for 90 days and it was not close.',
    onScreen: 'CAROUSELS vs REELS',
    bestFor: 'Comments. People arrive already holding an opinion, which is the point.',
    trap: 'Refusing to pick. A comparison with a diplomatic ending is a video with no ending.',
    matchRegex: /\b(?:vs\.?|versus)\b|\bdifferences? between\b|\b(?:a|the) or (?:b|the)\b/i,
  },
  {
    id: 18,
    name: 'Cold Open Demo',
    template: '{Start mid-action, already doing the thing.} Watch what this does.',
    example: "Watch what happens when I paste a competitor's caption into this.",
    onScreen: 'WATCH THIS',
    bestFor: 'Screen recordings and anything with a visible result. No setup at all, the hand is already moving.',
    trap: 'A result that takes twelve seconds to arrive. If the payoff is slow, cut to it and show the wait afterwards.',
    matchRegex: /^\s*watch (?:what|this|me)\b|^\s*(?:let me|lemme) show you\b|^\s*repeat after me\b/i,
  },
  {
    id: 19,
    name: 'The Deadline',
    template: '{Thing} changes on {date}. Do {action} before then.',
    example: 'Your top nine grid crops change the second you post a reel. Fix the covers first.',
    onScreen: 'BEFORE YOU POST AGAIN',
    bestFor: 'Urgency that is real. Platform changes, seasonal windows, policy updates.',
    trap: 'Manufactured urgency. One fake deadline and every future one is discounted.',
    matchRegex: /\bbefore (?:you|it|they|the)\b[^.!?]*\b(?:change|changes|end|ends|close|closes|expires|goes)\b|\bchanges on\b|\bby 20\d\d\b/i,
  },
  {
    id: 20,
    name: 'Permission',
    template: 'You do not need {the thing everyone says you need}.',
    example: 'You do not need a niche. You need one person you can name.',
    onScreen: "YOU DON'T NEED A NICHE",
    bestFor: 'Relief. Very high save rate, because it removes a blocker rather than adding a task.',
    trap: 'Removing the blocker and putting nothing in its place. The second half is the whole video.',
    matchRegex: /\byou (?:do not|don'?t|dont) need\b|\bstop (?:trying to|worrying about)\b/i,
  },
  {
    id: 21,
    name: 'Mid-Sentence Start',
    template: '{...and that is when {the turn}.}',
    example: '...and that is when the client asked for the money back. Three days after approving it.',
    onScreen: 'HE ASKED FOR A REFUND',
    bestFor: 'Stories. Starting mid-scene makes the viewer feel they arrived late, which is a reason to stay.',
    trap: 'Never going back to fill in the gap. Deliver the setup by second eight or it reads as a mistake.',
    matchRegex: /^\s*(?:\.\.\.|…)|^\s*(?:and (?:that'?s|that is|then) when|so (?:he|she|they) (?:said|asked))\b|^\s*(?:uh|um)\b/i,
  },
  {
    id: 22,
    name: 'Contrarian Flip',
    template: '{Well-known saying, inverted.}',
    example: 'Nice guys finish first.',
    onScreen: 'NICE GUYS FINISH FIRST',
    bestFor: 'Comments. The viewer has to stop and check whether they misheard you.',
    trap: 'Flipping a saying nobody says. The original has to be a reflex, or the inversion is just a sentence.',
    matchRegex: /^\s*[A-Za-z][\w' ]{2,34}\b(?:finish|finishes|win|wins|lose|loses|beats?|is|are)\s+(?:first|last|dead|wrong|right|better|overrated|underrated)\b/i,
  },
  {
    id: 23,
    name: 'The Statistic',
    template: '{N}% of {group} {surprising fact}.',
    example: '33% of high school graduates never read another book.',
    onScreen: '33% NEVER READ AGAIN',
    bestFor: 'Sends. A number a person can repeat at dinner gets sent to somebody.',
    trap: 'A statistic you cannot source. Say where it came from in the video or do not use it.',
    matchRegex: /^\s*\d[\d,.]*\s?%|\b\d[\d,.]*\s?%\s+of\b/i,
  },
  {
    id: 24,
    name: 'The Reveal',
    template: 'This is the new {thing}.',
    example: 'This is the new Sony point and shoot, and it fixes the one thing I hated.',
    onScreen: 'THE NEW ONE',
    bestFor: 'Anything physical or visual. The object is the hook and the words are captions on it.',
    trap: 'Holding the thing up without saying what it changes. A reveal with no stake is an advert.',
    matchRegex: /^\s*(?:so,?\s+)?(?:this|these|here) (?:is|are)\s+(?:the\s+)?(?:new|my new)\b|^\s*(?:so,?\s+)?this (?:new|tiny|little)\b|^\s*this \w+ has (?:the|a)\b/i,
  },
  {
    id: 25,
    name: "Someone Else's Result",
    template: 'There was one {person} who {outcome} in {time}.',
    example: 'There was one creator who grew a million subscribers in a single month.',
    onScreen: '1M SUBS IN ONE MONTH',
    bestFor: 'Proof when the user does not have their own number yet. Third-person is allowed if it is true.',
    trap: 'No name and no link. An anonymous miracle is a rumour.',
    matchRegex: /\bthere (?:was|is) (?:one|a|this)\b|\b(?:one|a) (?:guy|girl|creator|student|founder|kid|client|friend) (?:i know |who |that )(?:\w+ed|grew|made|built|went|took|got|hit)\b|\bwe had a new\b/i,
  },
  {
    id: 26,
    name: 'The Superlative',
    template: 'The {fastest / biggest / only} {thing} is {the answer}.',
    example: 'The fastest way to get confident is to build evidence you cannot argue with.',
    onScreen: 'THE FASTEST WAY',
    bestFor: 'One-claim videos with no story attached. It is the most common shape in the wild and the easiest to write badly.',
    trap: "A superlative with a soft answer. If the second half is 'consistency', you have said nothing and the comments will tell you.",
    matchRegex: /^\s*(?:the\s+)?(?:fastest|quickest|best|worst|biggest|greatest|easiest|hardest|only|number one|#1|most important)\s+\w+|\bthe (?:fastest|best|worst|biggest|greatest|only) way to\b/i,
  },
];

export const CLASSIFY_ORDER = [
  1, 23, 5, 4, 3, 15, 20, 7, 9, 26, 25, 24, 18, 17, 8, 6, 16, 12, 10, 2, 13, 19, 21, 22, 11, 14,
] as const;

export function classifyHookFormula(line: string): HookFormula | null {
  for (const id of CLASSIFY_ORDER) {
    const formula = HOOK_FORMULAS.find((f) => f.id === id);
    if (formula && formula.matchRegex.test(line)) {
      return formula;
    }
  }
  return null;
}

/* ============================================================================
   hookscore.py faithful TypeScript port
   ============================================================================ */

export type HookCheckKey = 'LENGTH' | 'SPECIFICITY' | 'STAKES' | 'FRONTLOAD' | 'ADDRESS';
export type HookVerdict = 'STRONG' | 'OK' | 'WEAK';

export interface HookCheckResult {
  score: number;
  detail: string;
}

export interface HookScoreResult {
  hook: string;
  score: number;
  verdict: HookVerdict;
  weakest: HookCheckKey;
  checks: Record<HookCheckKey, HookCheckResult>;
  flags: string[];
  notes: string[];
}

const WORD_RE = /[A-Za-z0-9$%'’-]+/g;
const NUMBER_GLOBAL_RE =
  /\$\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?(?:%|k\b|x\b|hrs?\b|hours?\b|mins?\b|minutes?\b|days?\b|weeks?\b|months?\b|years?\b)?/gi;
const NUMBER_ANCHORED_RE =
  /^(?:\$\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:%|k\b|x\b|hrs?\b|hours?\b|mins?\b|minutes?\b|days?\b|weeks?\b|months?\b|years?\b)?)$/i;
const PROPER_GLOBAL_RE = /\b[A-Z][a-z]{2,}\b/g;
const PROPER_ANCHORED_RE = /^[A-Z][a-z]{2,}$/;
const HASHTAG_RE = /(?:^|\s)#\w+/;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;

const SPOKEN_NUMBERS = new Set([
  'zero', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'fifteen', 'twenty', 'thirty', 'forty', 'fifty',
  'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'thousand', 'million',
  'billion', 'dozen', 'half', 'twice', 'triple',
]);

const MONEY_WORDS = new Set([
  'dollars', 'dollar', 'bucks', 'grand', 'percent', 'cents',
  'millionaire', 'billionaire', 'revenue', 'profit', 'salary', 'rent',
]);

const STAKES = new Set([
  'stop', 'never', 'wrong', 'mistake', 'mistakes', 'lost', 'lose', 'losing',
  'cost', 'costs', 'broke', 'broken', 'failed', 'failure', 'fail', 'nobody',
  'no', 'not', "don't", 'dont', "doesn't", "didn't", "can't", "won't",
  'quit', 'quitting', 'fired', 'deleted', 'delete', 'killed', 'kills', 'kill',
  'replaced', 'replaces', 'cut', 'beat', 'free', 'paid', 'charged', 'hired',
  'saved', 'first',
  'banned', 'illegal', 'worst', 'hate', 'hated', 'wasted', 'waste', 'scam',
  'lie', 'lied', 'lying', 'truth', 'secret', 'hidden', 'stole', 'stolen',
  'before', 'until', 'instead', 'but', 'except', 'unless', 'problem',
  'risk', 'danger', 'warning', 'regret', 'wish', 'should', "shouldn't",
  'still', 'already', 'only', 'without', 'versus', 'vs', 'actually',
]);

const WEAK_OPENERS = [
  'so', 'ok', 'okay', 'hey', 'hi', 'hello', 'guys', 'yo', 'alright',
  'welcome', 'today', 'basically', 'honestly', 'look', 'listen', 'um',
  'just', 'let', 'lets', "let's", 'i wanted', 'i want', 'one of',
  'have you', 'did you', 'do you', 'are you', 'in this', 'in today',
  'the thing', 'a lot', 'there is', 'there are', 'this is', 'it is',
  'as a', 'when it', "if you've", 'you know',
];

const IMPERATIVES = new Set([
  'stop', 'steal', 'copy', 'delete', 'try', 'watch', 'read', 'save',
  'use', 'build', 'make', 'write', 'send', 'take', 'start', 'quit',
  'never', 'always', "don't", 'dont', 'do', 'put', 'run', 'check',
]);

const DEALBREAKERS: Array<{ pattern: RegExp; message: string }> = [
  {
    pattern: /^\s*(?:stop scrolling|don'?t scroll)/i,
    message: 'Opens with "stop scrolling". Asking for attention proves you have not earned it.',
  },
  {
    pattern: /\b(?:in (?:this|today'?s) (?:video|reel)|i'?m going to show you|i'?ll show you how)\b/i,
    message: 'Video preamble. Delete it and open on the payoff.',
  },
  {
    pattern: /^\s*(?:hey |hi |what'?s up |welcome )/i,
    message: 'Greeting. Nobody came to the feed to be greeted.',
  },
  {
    pattern: HASHTAG_RE,
    message: 'Hashtag in the hook. Hashtags belong at the bottom of the caption, if anywhere.',
  },
  {
    pattern: EMOJI_RE,
    message: 'Emoji in the hook. On-screen text at hook size has room for words or for an emoji, not both.',
  },
];

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, n));
}

function extractWords(text: string): string[] {
  const withoutThousands = text.replace(/(\d),(?=\d)/g, '$1');
  return withoutThousands.match(WORD_RE) ?? [];
}

function stripQuotes(token: string): string {
  return token.toLowerCase().replace(/^['’]+|['’]+$/g, '');
}

function findNonLeadingPropers(text: string): string[] {
  const out = new Set<string>();
  const re = new RegExp(PROPER_GLOBAL_RE.source, 'g');
  let m: RegExpExecArray | null = re.exec(text);
  while (m !== null) {
    if (m.index > 0) {
      out.add(m[0]);
    }
    m = re.exec(text);
  }
  return Array.from(out).sort();
}

function checkLength(text: string): HookCheckResult {
  const w = extractWords(text);
  const n = w.length;
  const secs = n / 2.75;
  const chars = text.trim().length;
  let score: number;
  if (n >= 5 && n <= 12) {
    score = 100;
  } else if (n < 5) {
    score = clampScore(100 - (5 - n) * 20);
  } else {
    score = clampScore(100 - (n - 12) * 11);
  }
  if (chars > 60) {
    score -= 12;
  }
  return {
    score: clampScore(score),
    detail: `${n} words, ${chars} chars, ~${secs.toFixed(1)}s spoken (want 5-12 words)`,
  };
}

function checkSpecificity(text: string): HookCheckResult {
  const nums = (text.match(NUMBER_GLOBAL_RE) ?? []).map((n) => n.trim()).filter(Boolean);
  const propers = findNonLeadingPropers(text);
  const low = extractWords(text).map(stripQuotes);
  const spoken = low.filter((w) => SPOKEN_NUMBERS.has(w) || MONEY_WORDS.has(w));
  const hits = nums.length + propers.length + spoken.length;
  const score = hits === 0 ? 15 : clampScore(45 + hits * 30);
  const found = [...nums.slice(0, 2), ...propers.slice(0, 2), ...spoken.slice(0, 2)].join(', ');
  return {
    score,
    detail:
      `${hits} concrete marker(s)` +
      (found ? `: ${found}` : ' - no number, no name, nothing checkable'),
  };
}

function checkStakes(text: string): HookCheckResult {
  const low = extractWords(text).map(stripQuotes);
  const markerSet = new Set(low.filter((x) => STAKES.has(x)));
  const markers = Array.from(markerSet).sort();
  if (/\$\s?\d/.test(text)) {
    markers.push('a price');
  }
  const n = markers.length;
  const score = n === 0 ? 20 : n === 1 ? 70 : 100;
  return {
    score: clampScore(score),
    detail:
      `${n} tension marker(s)` +
      (markers.length > 0
        ? `: ${markers.slice(0, 4).join(', ')}`
        : ' - nothing is at stake in this line'),
  };
}

function checkFrontload(text: string): HookCheckResult {
  const w = extractWords(text);
  if (w.length === 0) {
    return { score: 0, detail: 'empty' };
  }
  const low = w.map(stripQuotes);
  const opener = low.slice(0, 2).join(' ');
  let penalty = 0;
  let hitOpener: string | null = null;
  for (const weak of WEAK_OPENERS) {
    if (opener.startsWith(weak) || low[0] === weak) {
      penalty = 30;
      hitOpener = weak;
      break;
    }
  }

  let payload: number | null = null;
  for (let i = 0; i < low.length; i += 1) {
    const token = low[i];
    if (
      STAKES.has(token) ||
      SPOKEN_NUMBERS.has(token) ||
      MONEY_WORDS.has(token) ||
      NUMBER_ANCHORED_RE.test(w[i]) ||
      (i > 0 && PROPER_ANCHORED_RE.test(w[i]))
    ) {
      payload = i;
      break;
    }
  }

  let base: number;
  let where: string;
  if (payload === null) {
    base = 30;
    where = 'no payload word anywhere in the line';
  } else if (payload <= 3) {
    base = 100;
    where = `payload at word ${payload + 1}`;
  } else if (payload <= 6) {
    base = 70;
    where = `payload at word ${payload + 1}, could move forward`;
  } else {
    base = 40;
    where = `payload at word ${payload + 1}, too late`;
  }

  const detail = where + (hitOpener ? `; weak opener "${hitOpener}"` : '');
  return {
    score: clampScore(base - penalty),
    detail,
  };
}

function checkAddress(text: string): HookCheckResult {
  const low = text.toLowerCase();
  const w = extractWords(text).map(stripQuotes);
  if (/\b(you|your|you're|youre|yourself)\b/.test(low)) {
    return { score: 100, detail: 'speaks to the viewer' };
  }
  if (w.length > 0 && IMPERATIVES.has(w[0])) {
    return { score: 90, detail: `imperative opener ("${w[0]}")` };
  }
  if (/\b(i|my|me|we|our)\b/.test(low)) {
    return { score: 70, detail: 'first person, no viewer named' };
  }
  return { score: 35, detail: 'third person, nobody in the room' };
}

const CHECK_ORDER: HookCheckKey[] = ['LENGTH', 'SPECIFICITY', 'STAKES', 'FRONTLOAD', 'ADDRESS'];

export function scoreHook(line: string): HookScoreResult {
  const trimmed = line.trim();
  const checks: Record<HookCheckKey, HookCheckResult> = {
    LENGTH: checkLength(trimmed),
    SPECIFICITY: checkSpecificity(trimmed),
    STAKES: checkStakes(trimmed),
    FRONTLOAD: checkFrontload(trimmed),
    ADDRESS: checkAddress(trimmed),
  };

  const flags = DEALBREAKERS.filter((d) => d.pattern.test(trimmed)).map((d) => d.message);
  const scores = CHECK_ORDER.map((k) => checks[k].score);
  const meanScore = scores.reduce((a, b) => a + b, 0) / scores.length;
  const minScore = Math.min(...scores);
  const rawOverall = meanScore * 0.6 + minScore * 0.4 - flags.length * 15;
  const overall = Math.round(clampScore(rawOverall) * 10) / 10;

  const verdict: HookVerdict =
    overall >= 70 && minScore >= 55 && flags.length === 0 ? 'STRONG' : overall >= 50 ? 'OK' : 'WEAK';

  let weakest: HookCheckKey = CHECK_ORDER[0];
  for (const key of CHECK_ORDER) {
    if (checks[key].score < checks[weakest].score) {
      weakest = key;
    }
  }

  const notes: string[] = [...flags];
  if (verdict !== 'STRONG') {
    notes.push(`Weakest property: ${weakest} (${Math.round(checks[weakest].score)}/100) — ${checks[weakest].detail}.`);
  }

  return {
    hook: trimmed,
    score: overall,
    verdict,
    weakest,
    checks,
    flags,
    notes,
  };
}

/* ============================================================================
   beats.py faithful TypeScript port
   ============================================================================ */

const SENT_RE = /[^.!?]+[.!?]*/g;
const CONCRETE_NUM_RE = /\$\s?\d|\b\d[\d,.]*\b/g;
const BEAT_STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'of', 'to', 'in', 'on', 'for',
  'with', 'that', 'this', 'it', 'is', 'are', 'was', 'were', 'be', 'been',
  'you', 'your', 'i', 'my', 'me', 'we', 'our', 'they', 'them', 'he', 'she',
  'so', 'just', 'not', 'no', 'do', 'did', 'does', 'have', 'has', 'had',
  'will', 'can', 'at', 'as', 'by', 'from', 'out', 'up', 'off', 'one', 'all',
]);

const DEFAULT_WPM = 165;
const HOOK_WINDOW = 3.0;
const MAX_BEAT = 4.0;
const ABSTRACT_RUN = 3;

export interface BeatRow {
  n: number;
  start: number;
  dur: number;
  words: number;
  text: string;
  concrete: number;
  label: string;
  flags: string[];
}

export interface BeatAnalysisResult {
  wpm: number;
  target: number;
  totalSeconds: number;
  totalWords: number;
  beats: BeatRow[];
  notes: string[];
  flags: string[];
  passed: boolean;
  loopWords: string[];
}

function prettyToken(token: string): string {
  return token.replace(/(\d)(?=(\d{3})+$)/g, '$1,');
}

export function formatTimecode(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function countConcreteMarkers(text: string): number {
  const numMatches = text.match(CONCRETE_NUM_RE) ?? [];
  const properMatches = findNonLeadingPropers(text);
  return numMatches.length + properMatches.length;
}

function splitBeats(raw: string, wps: number): string[] {
  const beats: string[] = [];
  const lines = raw.split(/\r?\n/).map((l) => l.trim());
  for (const line of lines) {
    if (!line) continue;
    if (extractWords(line).length / wps <= MAX_BEAT * 1.5) {
      beats.push(line);
      continue;
    }
    const parts = (line.match(SENT_RE) ?? []).map((p) => p.trim()).filter(Boolean);
    let buf = '';
    for (const part of parts) {
      const candidate = (buf ? `${buf} ${part}` : part).trim();
      if (buf && extractWords(candidate).length / wps > MAX_BEAT) {
        beats.push(buf);
        buf = part;
      } else {
        buf = candidate;
      }
    }
    if (buf) {
      beats.push(buf);
    }
  }
  return beats;
}

export function analyzeBeats(script: string, targetSec: number): BeatAnalysisResult {
  const wpm = DEFAULT_WPM;
  const wps = wpm / 60;
  const beatTexts = splitBeats(script, wps);

  if (beatTexts.length === 0) {
    return {
      wpm,
      target: targetSec,
      totalSeconds: 0,
      totalWords: 0,
      beats: [],
      notes: ['Empty script — add lines to time the beat sheet.'],
      flags: ['Empty script'],
      passed: false,
      loopWords: [],
    };
  }

  const rows: BeatRow[] = [];
  let clock = 0;
  for (let i = 0; i < beatTexts.length; i += 1) {
    const text = beatTexts[i];
    const nWords = extractWords(text).length;
    const dur = nWords / wps;
    rows.push({
      n: i + 1,
      start: Math.round(clock * 100) / 100,
      dur: Math.round(dur * 100) / 100,
      words: nWords,
      text,
      concrete: countConcreteMarkers(text),
      label: '',
      flags: [],
    });
    clock += dur;
  }

  const total = clock;

  for (const r of rows) {
    if (r.n === 1 || r.start + r.dur <= HOOK_WINDOW) {
      r.label = 'HOOK';
    }
  }
  const lastRow = rows[rows.length - 1];
  lastRow.label = lastRow.label !== 'HOOK' ? 'CTA' : 'HOOK/CTA';

  const half = total / 2;
  for (const r of rows) {
    if (!r.label && r.start <= half && half < r.start + r.dur) {
      r.label = 'MID';
    }
  }

  const notes: string[] = [];
  const summaryFlags: string[] = [];

  if (rows[0].dur > HOOK_WINDOW) {
    const msg = `hook runs ${rows[0].dur.toFixed(1)}s, past the 3s mark`;
    rows[0].flags.push(msg);
    summaryFlags.push('Hook over 3s');
    notes.push(
      `Beat 1 takes ${rows[0].dur.toFixed(1)}s to say. Cut it to ${Math.floor(HOOK_WINDOW * wps)} words or fewer, or the hook lands after the decision has been made.`
    );
  }

  if (rows[0].concrete === 0) {
    notes.push(
      'Beat 1 has no number and no name in it. Hooks without something checkable are the ones that get scrolled.'
    );
  }

  for (const r of rows) {
    if (r.dur > MAX_BEAT) {
      r.flags.push(`${r.dur.toFixed(1)}s on one beat`);
    }
  }
  const longBeats = rows.filter((r) => r.dur > MAX_BEAT).map((r) => r.n);
  if (longBeats.length > 0) {
    summaryFlags.push(`Beat ${longBeats.join(', ')} > 4s`);
    notes.push(
      `Beat(s) ${longBeats.join(', ')} run past 4s. Either split the line or change what is on screen inside it. A static frame is where people leave.`
    );
  }

  let abstractRun = 0;
  let runStart: number | null = null;
  let hasAbstractRun = false;
  for (const r of rows) {
    if (r.concrete === 0) {
      abstractRun += 1;
      runStart = runStart ?? r.n;
      if (abstractRun === ABSTRACT_RUN) {
        hasAbstractRun = true;
        notes.push(
          `Beats ${runStart}-${r.n} have nothing concrete in them. Put a number, a name or a price in one of them.`
        );
      }
    } else {
      abstractRun = 0;
      runStart = null;
    }
  }
  if (hasAbstractRun) {
    summaryFlags.push('3 abstract beats');
  }

  const firstWords = new Set(
    extractWords(rows[0].text)
      .map((w) => w.toLowerCase())
      .filter((w) => !BEAT_STOPWORDS.has(w))
  );
  const lastWords = new Set(
    extractWords(lastRow.text)
      .map((w) => w.toLowerCase())
      .filter((w) => !BEAT_STOPWORDS.has(w))
  );
  const loopWords = Array.from(firstWords)
    .filter((w) => lastWords.has(w))
    .map(prettyToken)
    .sort();

  if (loopWords.length > 0) {
    notes.push(
      `Loops: the last beat repeats "${loopWords.slice(0, 3).join(', ')}" from the hook. Second watches are free reach.`
    );
  } else {
    summaryFlags.push('No loop echo');
    notes.push(
      'No loop. The last beat shares no word with the hook, so the video ends flat. Echoing one word from beat 1 is the cheapest replay you get.'
    );
  }

  if (targetSec > 0) {
    const delta = total - targetSec;
    if (Math.abs(delta) <= targetSec * 0.1) {
      notes.push(`Length is on target (${total.toFixed(1)}s against ${targetSec}s).`);
    } else if (delta > 0) {
      notes.push(`${delta.toFixed(1)}s over target. Cut about ${Math.floor(delta * wps)} words.`);
    } else {
      notes.push(
        `${(-delta).toFixed(1)}s under target. Either add ${Math.floor(-delta * wps)} words or shoot it short. Short is usually right.`
      );
    }
  }

  const passed =
    rows[0].dur <= HOOK_WINDOW && longBeats.length === 0 && !hasAbstractRun && loopWords.length > 0;

  return {
    wpm,
    target: targetSec,
    totalSeconds: Math.round(total * 100) / 100,
    totalWords: rows.reduce((s, r) => s + r.words, 0),
    beats: rows,
    notes,
    flags: summaryFlags,
    passed,
    loopWords,
  };
}

/* ============================================================================
   Hook Options + Script Generation (Offline 26-Formula Engine + Gemini Engine)
   ============================================================================ */

export interface HookOption {
  id: string;
  formulaId: number;
  formulaName: string;
  spoken: string;
  onScreen: string;
  scoreResult: HookScoreResult;
}

export interface GeneratedReelResult {
  idea: string;
  platform: string;
  targetSec: number;
  hooks: HookOption[];
  selectedHookId: string;
  script: string;
  sections: Array<{
    stage: 'HOOK' | 'STAKE' | 'BODY' | 'PAYOFF' | 'LOOP';
    timecode: string;
    spoken: string;
    onScreen: string;
  }>;
  beatAnalysis: BeatAnalysisResult;
  engine: 'gemini' | 'offline';
  errorNote?: string;
}

function truncateOnScreen(text: string): string {
  const words = text
    .replace(/["'“”]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
  return words.join(' ').toUpperCase();
}

function extractSubjectFragment(idea: string): {
  clean: string;
  numberToken: string | null;
  timeToken: string | null;
  priceToken: string | null;
  topicShort: string;
} {
  const clean = idea.trim().replace(/\s+/g, ' ');
  const priceToken = clean.match(/\$\s?\d[\d,]*(?:\.\d+)?/)?.[0] ?? null;
  const timeToken =
    clean.match(/\b\d+\s*(?:hours?|hrs?|minutes?|mins?|seconds?|secs?|days?|weeks?|months?|years?)\b/i)?.[0] ??
    null;
  const numberToken =
    clean.match(/\b\d[\d,.]*(?:\s?%|\s?k|\s?x)?\b/i)?.[0] ?? null;

  const stripped = clean
    .replace(/^(?:about|how to|why|make a reel about)\s+/i, '')
    .replace(/[.!?]+$/, '');
  const words = stripped.split(/\s+/).filter(Boolean);
  const topicShort = words.slice(0, 6).join(' ');

  return { clean, numberToken, timeToken, priceToken, topicShort };
}

function pickFittingFormulaIds(idea: string): [number, number, number] {
  const low = idea.toLowerCase();
  const picked: number[] = [];

  const pushUnique = (id: number) => {
    if (!picked.includes(id) && picked.length < 3) picked.push(id);
  };

  if (/\$\s?\d|\bcost\b|\bprice\b|\bwaste|\blost\b/.test(low)) pushUnique(1);
  if (/\bvs\b|\bversus\b|\bcompare|\bthan\b/.test(low)) pushUnique(17);
  if (/\bhour|\bhr|\bmin|\bminute|\bday|\bweek|\bslow|\bfast|\bstall\b/.test(low)) pushUnique(5);
  if (/\bmistake|\bwrong|\brush|\bstop\b|\bnever\b|\bruin|\bdon'?t\b/.test(low)) pushUnique(2);
  if (/\?/.test(low) || /^(?:why|how|what|when)\b/.test(low)) pushUnique(16);
  if (/\bsecret|\bnobody|\btruth|\bhid|\binside\b|\byears?\b/.test(low)) pushUnique(3);
  if (/\b\d+\s*%/.test(low)) pushUnique(23);
  if (/\bpull\b|\bslice\b|\bcut\b|\bplate\b|\bpour\b|\bsmoke\b|\bgrill\b|\bwatch\b/.test(low)) {
    pushUnique(18);
  }
  if (/\bnew\b|\bmenu\b|\bdrop\b|\blaunch\b|\bdish\b/.test(low)) pushUnique(24);
  if (/\brecipe|\btemplate|\bformula|\bchecklist|\bstep/.test(low)) pushUnique(9);
  if (/\berbil|\bfoodie|\bcustomer|\bchef|\bowner|\bfounder/.test(low)) pushUnique(14);
  if (/\bif\b|\bproblem|\bfix|\bissue/.test(low)) pushUnique(10);

  // Fill remaining slots with versatile high-scoring formulas
  for (const fallbackId of [7, 3, 2, 18, 20, 10]) {
    pushUnique(fallbackId);
  }

  return [picked[0], picked[1], picked[2]];
}

function buildHookForFormula(formula: HookFormula, idea: string): { spoken: string; onScreen: string } {
  const { numberToken, timeToken, priceToken, topicShort } = extractSubjectFragment(idea);
  const concrete = priceToken || timeToken || numberToken || '14-hour';
  const subject = topicShort || 'this brisket pull';
  const shortCards = subject.split(/\s+/).slice(0, 4).join(' ').toUpperCase();

  switch (formula.id) {
    case 1:
      return {
        spoken: `${priceToken ?? '$180'} is what rushing ${subject} just cost you.`,
        onScreen: truncateOnScreen(`${priceToken ?? '$180'} MISTAKE`),
      };
    case 2:
      return {
        spoken: `Stop rushing ${subject}. Wait out the ${timeToken ?? '4-hour'} stall instead.`,
        onScreen: truncateOnScreen(`STOP RUSHING ${shortCards}`),
      };
    case 3:
      return {
        spoken: `Nobody tells you why ${subject} fails before hour ${numberToken ?? '8'}.`,
        onScreen: truncateOnScreen(`WHY IT FAILS AT HOUR ${numberToken ?? '8'}`),
      };
    case 5:
      return {
        spoken: `${subject} used to take ${timeToken ?? '14 hours'} wrong. You fix it in 30 seconds.`,
        onScreen: truncateOnScreen(`${concrete} -> 30 SEC`),
      };
    case 7:
      return {
        spoken: `You are judging ${subject} wrong, and it is not your fault. Watch hour ${numberToken ?? '12'}.`,
        onScreen: truncateOnScreen(`NOT YOUR FAULT`),
      };
    case 9:
      return {
        spoken: `Steal this ${concrete} ${subject} check before you cut your next batch.`,
        onScreen: truncateOnScreen(`STEAL THIS CHECK`),
      };
    case 10:
      return {
        spoken: `If your ${subject} turns out dry at ${concrete}, the next 25 seconds fix it.`,
        onScreen: truncateOnScreen(`DRY AT ${concrete}?`),
      };
    case 14:
      return {
        spoken: `Erbil BBQ lovers, this ${concrete} ${subject} rule is what you never see.`,
        onScreen: truncateOnScreen(`ERBIL BBQ RULE`),
      };
    case 16:
      return {
        spoken: `"Why does ${subject} take ${concrete}?" You asked, so watch this cut.`,
        onScreen: truncateOnScreen(`ASKED EVERY WEEK`),
      };
    case 17:
      return {
        spoken: `${concrete} slow smoke versus 20-minute grill: one loses half its weight.`,
        onScreen: truncateOnScreen(`${concrete} vs 20 MIN`),
      };
    case 18:
      return {
        spoken: `Watch what happens at hour ${numberToken ?? '14'} when you don't rush ${subject}.`,
        onScreen: truncateOnScreen(`WATCH HOUR ${numberToken ?? '14'}`),
      };
    case 20:
      return {
        spoken: `You do not need shortcuts for ${subject}. You need ${concrete} of patience.`,
        onScreen: truncateOnScreen(`NO SHORTCUTS NEEDED`),
      };
    case 23:
      return {
        spoken: `80% of people pull ${subject} too early and lose the bark.`,
        onScreen: truncateOnScreen(`80% PULL TOO EARLY`),
      };
    case 24:
      return {
        spoken: `This is our ${concrete} ${subject}, and you can see why nothing gets rushed.`,
        onScreen: truncateOnScreen(`${concrete} REVEAL`),
      };
    default:
      return {
        spoken: `You never rush ${subject} at ${concrete}, and here is why you taste it.`,
        onScreen: truncateOnScreen(`NEVER RUSH ${shortCards}`),
      };
  }
}

export function generateHookOptionsOffline(idea: string): HookOption[] {
  const cleanIdea = idea.trim() || '14-hour smoked brisket pull — why we never rush the stall';
  const ids = pickFittingFormulaIds(cleanIdea);

  const options: HookOption[] = ids.map((id, idx) => {
    const formula = HOOK_FORMULAS.find((f) => f.id === id) ?? HOOK_FORMULAS[idx];
    const built = buildHookForFormula(formula, cleanIdea);
    const scoreResult = scoreHook(built.spoken);
    return {
      id: `hook-${formula.id}`,
      formulaId: formula.id,
      formulaName: formula.name,
      spoken: built.spoken,
      onScreen: built.onScreen,
      scoreResult,
    };
  });

  return options.sort((a, b) => b.scoreResult.score - a.scoreResult.score);
}

export function buildOfflineScriptForHook(
  idea: string,
  hook: HookOption,
  targetSec: number,
  platform: string
): GeneratedReelResult {
  const { numberToken, timeToken, priceToken, topicShort } = extractSubjectFragment(idea);
  const concrete = priceToken || timeToken || numberToken || '14 hours';
  const subject = topicShort || 'this smoked brisket';
  const hookContentWords = extractWords(hook.spoken)
    .map((w) => w.toLowerCase())
    .filter((w) => !BEAT_STOPWORDS.has(w) && w.length >= 3);
  const loopAnchor = hookContentWords[hookContentWords.length - 1] ?? hookContentWords[0] ?? 'smoke';

  const bodyLines =
    targetSec <= 15
      ? [
          {
            stage: 'STAKE' as const,
            spoken: `Pull ${subject} five degrees early and the fat stays tight.`,
            onScreen: 'TOO EARLY = TOUGH',
          },
          {
            stage: 'BODY' as const,
            spoken: `At ${concrete}, the collagen melts into bark you can bend.`,
            onScreen: `${concrete.toUpperCase()} RENDER`,
          },
          {
            stage: 'PAYOFF' as const,
            spoken: `One slice shows the juice running clean across the board.`,
            onScreen: 'REAL WOOD SMOKE',
          },
        ]
      : targetSec <= 30
        ? [
            {
              stage: 'STAKE' as const,
              spoken: `If you rush that window, you serve dry meat and waste ${concrete}.`,
              onScreen: 'RUSHING RUINS IT',
            },
            {
              stage: 'BODY' as const,
              spoken: `Around hour 7, the brisket hits the stall at 165 degrees.`,
              onScreen: 'THE 165°F STALL',
            },
            {
              stage: 'BODY' as const,
              spoken: `Most kitchens crank the heat to save 90 minutes on the clock.`,
              onScreen: 'THE SHORTCUT TRAP',
            },
            {
              stage: 'BODY' as const,
              spoken: `We hold real wood smoke steady until the bark sets dark.`,
              onScreen: 'HOLD THE WOOD FIRE',
            },
            {
              stage: 'PAYOFF' as const,
              spoken: `When you press the slice, it folds over your finger with zero pull.`,
              onScreen: 'ZERO-RESISTANCE PULL',
            },
          ]
        : [
            {
              stage: 'STAKE' as const,
              spoken: `Rush one step in ${subject} and you pay full price for dry meat.`,
              onScreen: 'WHY TIME MATTERS',
            },
            {
              stage: 'BODY' as const,
              spoken: `Hour 1 starts over seasoned oak at 250 degrees in Erbil.`,
              onScreen: '250°F REAL OAK',
            },
            {
              stage: 'BODY' as const,
              spoken: `Around hour 7, the brisket stalls at 165 degrees and stops climbing.`,
              onScreen: 'THE 165°F STALL',
            },
            {
              stage: 'BODY' as const,
              spoken: `Cranking the heat saves 90 minutes, and squeezes every drop out.`,
              onScreen: 'HIGH HEAT SQUEEZES JUICE',
            },
            {
              stage: 'BODY' as const,
              spoken: `Instead we wrap tight in butcher paper and ride the smoke through.`,
              onScreen: 'BUTCHER PAPER WRAP',
            },
            {
              stage: 'BODY' as const,
              spoken: `After ${concrete} plus a 2-hour rest, the bark locks in.`,
              onScreen: '2-HOUR REST WINDOW',
            },
            {
              stage: 'PAYOFF' as const,
              spoken: `Look at that bend test—tender enough to split with a fork.`,
              onScreen: 'FORK-TENDER BEND TEST',
            },
          ];

  const ctaWord = platform.toLowerCase().includes('tiktok') ? 'save' : 'comment';
  const loopLine = {
    stage: 'LOOP' as const,
    spoken: `${ctaWord === 'save' ? 'Save' : 'Comment'} "EMBER" before Friday sellout—that is why we guard ${loopAnchor}.`,
    onScreen: ctaWord === 'save' ? 'SAVE FOR FRIDAY' : 'COMMENT "EMBER"',
  };

  const rawLines = [
    { stage: 'HOOK' as const, spoken: hook.spoken, onScreen: hook.onScreen },
    ...bodyLines,
    loopLine,
  ];

  const script = rawLines.map((l) => l.spoken).join('\n');
  const beatAnalysis = analyzeBeats(script, targetSec);

  const sections = rawLines.map((l, idx) => ({
    stage: l.stage,
    timecode: formatTimecode(beatAnalysis.beats[idx]?.start ?? 0),
    spoken: l.spoken,
    onScreen: l.onScreen,
  }));

  return {
    idea,
    platform,
    targetSec,
    hooks: [hook],
    selectedHookId: hook.id,
    script,
    sections,
    beatAnalysis,
    engine: 'offline',
  };
}

/* ============================================================================
   Gemini + ig-reel REST integration
   ============================================================================ */

interface GeminiReelPayload {
  hooks?: Array<{
    formulaId?: number;
    formulaName?: string;
    spoken?: string;
    onScreen?: string;
  }>;
  sections?: Array<{
    stage?: string;
    spoken?: string;
    onScreen?: string;
  }>;
  script?: string;
}

export async function generateReelWithGemini(
  apiKey: string,
  model: string,
  idea: string,
  targetSec: number,
  platform: string
): Promise<GeneratedReelResult> {
  const trimmedKey = apiKey.trim();
  const offlineHooks = generateHookOptionsOffline(idea);
  const offlineTop = buildOfflineScriptForHook(idea, offlineHooks[0], targetSec, platform);
  offlineTop.hooks = offlineHooks;

  if (!trimmedKey) {
    return offlineTop;
  }

  const safeModel = model.replace(/[^a-zA-Z0-9._-]/g, '') || DEFAULT_GEMINI_MODEL;

  const formulaList = HOOK_FORMULAS.map((f) => `#${f.id} ${f.name}: ${f.template}`).join('\n');

  const systemInstruction = `You are the ig-reel short-form script engine for Ember Smoke & Flavor (authentic low-and-slow wood-smoked BBQ in Erbil).
Follow these strict rules:
1. Pick 3 DISTINCT formulas from the 26 hook formulas below that genuinely fit the user's idea (never 3 rewrites of one formula).
2. Write the spoken hook and on-screen hook separately:
   - Spoken hook: 5 to 12 words, under 3 seconds at 165 wpm, starts mid-action with NO greeting ("hey", "guys", "welcome") and NO preamble ("in this video", "today I'll show you"). Include a concrete number/time/price/name and something at stake. Address "you" or start with a strong imperative.
   - On-screen hook: 6 words or fewer, uppercase punchy card read in 1 second before the viewer hears audio.
3. Write the full ${targetSec}-second spoken script for ${platform} using the #1 strongest hook, structured in beats (one short spoken line per beat, each beat <= 10 words / <= 4s, plain spoken language with contractions, zero fluff):
   - HOOK (0:00-0:02)
   - STAKE (0:02-0:07)
   - BODY (one idea per beat, frame change every beat, include concrete numbers/temps/times)
   - PAYOFF (deliver what the hook promised)
   - LOOP (final beat with ONE clear ask and echoing at least one key content word from the hook so replay loops cleanly)
4. Return ONLY valid JSON with no markdown fences:
{
  "hooks": [
    { "formulaId": 5, "formulaName": "Time Collapse", "spoken": "...", "onScreen": "..." },
    { "formulaId": 2, "formulaName": "Negative Command", "spoken": "...", "onScreen": "..." },
    { "formulaId": 18, "formulaName": "Cold Open Demo", "spoken": "...", "onScreen": "..." }
  ],
  "sections": [
    { "stage": "HOOK", "spoken": "...", "onScreen": "..." },
    { "stage": "STAKE", "spoken": "...", "onScreen": "..." },
    { "stage": "BODY", "spoken": "...", "onScreen": "..." },
    { "stage": "PAYOFF", "spoken": "...", "onScreen": "..." },
    { "stage": "LOOP", "spoken": "...", "onScreen": "..." }
  ]
}

26 Hook Formulas:
${formulaList}`;

  const requestWithModel = async (targetModel: string): Promise<Response> => {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`;
    return fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Idea: ${idea}\nPlatform: ${platform}\nTarget length: ${targetSec} seconds (~${Math.round((targetSec * 165) / 60)} words total at 165 wpm).`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.65,
        },
      }),
    });
  };

  try {
    let res = await requestWithModel(safeModel);
    if (res.status === 404 && safeModel !== DEFAULT_GEMINI_MODEL) {
      res = await requestWithModel(DEFAULT_GEMINI_MODEL);
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini API ${res.status}: ${errText.slice(0, 140) || res.statusText}`);
    }

    const data = await res.json();
    const rawText: string =
      data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
    if (!rawText.trim()) {
      throw new Error('Gemini returned an empty response.');
    }

    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as GeminiReelPayload;

    const rawHooks = Array.isArray(parsed.hooks) ? parsed.hooks : [];
    const scoredHooks: HookOption[] = rawHooks
      .filter((h) => typeof h.spoken === 'string' && h.spoken.trim().length > 0)
      .slice(0, 3)
      .map((h, idx) => {
        const formulaId = typeof h.formulaId === 'number' ? h.formulaId : (offlineHooks[idx]?.formulaId ?? 1);
        const matchedFormula = HOOK_FORMULAS.find((f) => f.id === formulaId);
        const spoken = (h.spoken ?? '').trim();
        const detected = matchedFormula ?? classifyHookFormula(spoken);
        const formulaName =
          (typeof h.formulaName === 'string' && h.formulaName.trim()) ||
          detected?.name ||
          'Hook';
        const onScreen = truncateOnScreen(
          typeof h.onScreen === 'string' && h.onScreen.trim()
            ? h.onScreen
            : spoken
        );
        return {
          id: `hook-${formulaId}-${idx}`,
          formulaId,
          formulaName,
          spoken,
          onScreen,
          scoreResult: scoreHook(spoken),
        };
      });

    const finalHooks = (scoredHooks.length > 0 ? scoredHooks : offlineHooks).sort(
      (a, b) => b.scoreResult.score - a.scoreResult.score
    );
    const winningHook = finalHooks[0];

    const rawSections = Array.isArray(parsed.sections) ? parsed.sections : [];
    const normalizedSections = rawSections
      .filter((s) => typeof s.spoken === 'string' && s.spoken.trim().length > 0)
      .map((s) => {
        const rawStage = String(s.stage ?? 'BODY').toUpperCase();
        const stage: 'HOOK' | 'STAKE' | 'BODY' | 'PAYOFF' | 'LOOP' =
          rawStage === 'HOOK' ||
          rawStage === 'STAKE' ||
          rawStage === 'BODY' ||
          rawStage === 'PAYOFF' ||
          rawStage === 'LOOP'
            ? rawStage
            : 'BODY';
        const spoken = (s.spoken ?? '').trim();
        return {
          stage,
          spoken,
          onScreen: truncateOnScreen(
            typeof s.onScreen === 'string' && s.onScreen.trim() ? s.onScreen : spoken
          ),
        };
      });

    if (normalizedSections.length === 0) {
      const fallback = buildOfflineScriptForHook(idea, winningHook, targetSec, platform);
      return {
        ...fallback,
        hooks: finalHooks,
        selectedHookId: winningHook.id,
        engine: 'gemini',
      };
    }

    // Ensure beat 1 matches the highest-scored hook if Gemini's sections[0] differed
    if (normalizedSections[0].stage === 'HOOK') {
      normalizedSections[0].spoken = winningHook.spoken;
      normalizedSections[0].onScreen = winningHook.onScreen;
    }

    const script = normalizedSections.map((s) => s.spoken).join('\n');
    const beatAnalysis = analyzeBeats(script, targetSec);

    const sectionsWithTc = normalizedSections.map((s, idx) => ({
      ...s,
      timecode: formatTimecode(beatAnalysis.beats[idx]?.start ?? 0),
    }));

    return {
      idea,
      platform,
      targetSec,
      hooks: finalHooks,
      selectedHookId: winningHook.id,
      script,
      sections: sectionsWithTc,
      beatAnalysis,
      engine: 'gemini',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Gemini request failed — using local ig-reel engine.';
    return {
      ...offlineTop,
      hooks: offlineHooks,
      engine: 'offline',
      errorNote: errMsg,
    };
  }
}
