export type DojoTrack = 'boxing' | 'footwork' | 'kicks' | 'conditioning';

export interface DojoDrillPreset {
  rounds: number;
  workSec: number;
  restSec: number;
  style: 'boxing' | 'muaythai' | 'kicks';
  focus: string;
}

export interface DojoLesson {
  id: string;
  day: number;
  track: DojoTrack;
  topic: string;
  url: string;
  videoId: string;
  title: string;
  author: string;
  longTermBenefit: string;
  selfCoachCues: [string, string, string];
  drillPreset: DojoDrillPreset;
}

export const DOJO_TRACK_LABELS: Record<DojoTrack, string> = {
  boxing: 'Boxing',
  footwork: 'Footwork & Rope',
  kicks: 'Kicks',
  conditioning: 'Conditioning',
};

export const DOJO_CURRICULUM: DojoLesson[] = [
  {
    id: 'dojo-day-01',
    day: 1,
    track: 'boxing',
    topic: 'Stance & Guard',
    url: 'https://www.youtube.com/watch?v=e2S6-gwR0es',
    videoId: 'e2S6-gwR0es',
    title: 'Your Boxing Stance is Wrong',
    author: 'Tony Jeffries',
    longTermBenefit:
      'Builds an automatic, balanced base and tight defensive shell so every future punch and slip flows without losing your footing.',
    selfCoachCues: [
      'Feet shoulder-width apart with rear heel slightly lifted and knees soft.',
      'Chin tucked behind lead shoulder with elbows tucked gently to your ribs.',
      'Check a mirror: weight stays centered 50/50 rather than leaning onto the front leg.',
    ],
    drillPreset: {
      rounds: 3,
      workSec: 120,
      restSec: 45,
      style: 'boxing',
      focus: 'Stance balance, chin tuck & high guard',
    },
  },
  {
    id: 'dojo-day-02',
    day: 2,
    track: 'footwork',
    topic: 'Step-Drag Footwork',
    url: 'https://www.youtube.com/watch?v=dxleD8IU6W0',
    videoId: 'dxleD8IU6W0',
    title: 'Boxing Ladder Drill: Step-Drag Footwork #shorts',
    author: 'Marble Boxer',
    longTermBenefit:
      'Trains smooth, grounded ring movement without crossing your feet so you can enter and exit punching range safely under pressure.',
    selfCoachCues: [
      'Move the foot closest to the direction you are going first, then drag the other.',
      'Keep the same distance between your feet at the end of every step.',
      'Stay low and glide across the floor without bouncing your head up and down.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 90,
      restSec: 30,
      style: 'boxing',
      focus: 'Step-drag forward, back & lateral',
    },
  },
  {
    id: 'dojo-day-03',
    day: 3,
    track: 'footwork',
    topic: 'Defense & Pivots',
    url: 'https://www.youtube.com/watch?v=XV_SUG8mK-s',
    videoId: 'XV_SUG8mK-s',
    title: '🥊 MASTER 4 ELITE BOXING DEFENSE MOVES! 🔥 Slip, Block, Roll & Pivot Out Like a PRO! 😱💥#boxing',
    author: 'PunchLab',
    longTermBenefit:
      'Develops crisp defensive exits and off-angle pivots so you never get trapped backing up in a straight line.',
    selfCoachCues: [
      'Pivot on the ball of your lead foot while swinging your rear leg around smoothly.',
      'Keep your hands glued to your cheekbones throughout the turn.',
      'Finish every pivot squared up in your stance, ready to counter immediately.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 30,
      style: 'boxing',
      focus: 'Slip, roll & 45-degree pivot exits',
    },
  },
  {
    id: 'dojo-day-04',
    day: 4,
    track: 'boxing',
    topic: 'The Jab',
    url: 'https://www.youtube.com/watch?v=57W8Cig92_s',
    videoId: '57W8Cig92_s',
    title: '3 Ways to INSTANTLY Improve Your Jab 👊',
    author: 'John Oliver',
    longTermBenefit:
      'Sharpens your most versatile weapon for gauging distance, breaking rhythm, and setting up clean power shots.',
    selfCoachCues: [
      'Launch the fist straight from your cheek before your shoulder gives away a tell.',
      'Rotate your palm down at full extension so your lead shoulder shields your chin.',
      'Snap the hand straight back to your face faster than you threw it out.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 45,
      style: 'boxing',
      focus: 'Snap jab speed, range & instant recoil',
    },
  },
  {
    id: 'dojo-day-05',
    day: 5,
    track: 'boxing',
    topic: 'The Cross',
    url: 'https://www.youtube.com/watch?v=sK-6Ujp3KYY',
    videoId: 'sK-6Ujp3KYY',
    title: 'How to Throw the Perfect Cross (Right Hand / 2) in Boxing',
    author: 'Tony Jeffries',
    longTermBenefit:
      'Connects ground force through your rear hip and shoulder so straight punches carry real knockout mechanics without overreaching.',
    selfCoachCues: [
      'Squash the bug with your rear ball of the foot as your back hip turns forward.',
      'Keep your non-punching lead hand glued tightly to your jaw.',
      'Stop your head behind your front knee so you never fall forward off balance.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 45,
      style: 'boxing',
      focus: 'Rear hip rotation & straight cross',
    },
  },
  {
    id: 'dojo-day-06',
    day: 6,
    track: 'boxing',
    topic: 'The 1-2 Combo',
    url: 'https://www.youtube.com/watch?v=GhKHCOR_Gsw',
    videoId: 'GhKHCOR_Gsw',
    title: 'How to Throw the 1-2 in Boxing | 3 Footwork Variations of the Jab-Cross #boxing #jabcross',
    author: 'Precision Striking',
    longTermBenefit:
      'Synchronizes your feet and hands into a seamless jab-cross rhythm that closes distance cleanly and exits before counters arrive.',
    selfCoachCues: [
      'Step in lightly with the jab, then plant your lead foot as the cross fires.',
      'Pull the jab straight back to your chin at the exact moment the cross extends.',
      'Exit immediately after the 2 with a small step back or lateral angle.',
    ],
    drillPreset: {
      rounds: 5,
      workSec: 120,
      restSec: 45,
      style: 'boxing',
      focus: '1-2 rhythm with step-in & step-out',
    },
  },
  {
    id: 'dojo-day-07',
    day: 7,
    track: 'boxing',
    topic: 'Lead Hook',
    url: 'https://www.youtube.com/watch?v=9OL0Mt0La6M',
    videoId: '9OL0Mt0La6M',
    title: 'Get Knockout Power in your LEAD HOOK Instantly',
    author: 'Tony Jeffries',
    longTermBenefit:
      'Unlocks compact rotational power from your core and lead heel so close-range hooks land heavy without wide arm-swinging.',
    selfCoachCues: [
      'Pivot your lead foot inward and shift weight smoothly back toward your rear leg.',
      'Keep your elbow bent near 90 degrees and level with your wrist and shoulder.',
      'Keep your rear hand glued to your temple and return the hook tight to your chin.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 45,
      style: 'boxing',
      focus: 'Short lead hook & weight transfer',
    },
  },
  {
    id: 'dojo-day-08',
    day: 8,
    track: 'boxing',
    topic: 'Uppercuts',
    url: 'https://www.youtube.com/watch?v=eGqLaIeyQBE',
    videoId: 'eGqLaIeyQBE',
    title: 'Uppercut Fundamentals for Boxing',
    author: 'Precision Striking',
    longTermBenefit:
      'Teaches vertical drive from the legs and hips to split tight guards in close quarters without dropping your hands into danger.',
    selfCoachCues: [
      'Dip slightly with your knees rather than dropping your hand down to your waist.',
      'Drive upward through the hips and palm-in wrist, stopping at chin height.',
      'Keep the opposite hand anchored firmly against your jaw throughout the shot.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 45,
      style: 'boxing',
      focus: 'Tight lead & rear uppercut mechanics',
    },
  },
  {
    id: 'dojo-day-09',
    day: 9,
    track: 'boxing',
    topic: 'Slips',
    url: 'https://www.youtube.com/watch?v=DOWc7NMSuEQ',
    videoId: 'DOWc7NMSuEQ',
    title: 'How to SLIP Punches FASTER in BOXING for boxers',
    author: 'Tony Jeffries',
    longTermBenefit:
      'Builds effortless head movement off the centerline so straight punches miss by inches while keeping you loaded to counter.',
    selfCoachCues: [
      'Move your head just one head-width off center by rotating shoulders and bending knees.',
      'Keep your eyes locked forward on the mirror—never look down at the floor.',
      'Keep your guard up near your cheeks instead of dropping hands as you slip.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 30,
      style: 'boxing',
      focus: 'Fast slips & loaded counter posture',
    },
  },
  {
    id: 'dojo-day-10',
    day: 10,
    track: 'boxing',
    topic: 'Bob & Weave',
    url: 'https://www.youtube.com/watch?v=9eixKZH2Ap0',
    videoId: '9eixKZH2Ap0',
    title: 'Bob & weave simplified #boxeo  #boxing #boxefitness #boxingexercise #boxingworkout #boxingtraining',
    author: 'CoachJoshOfficial',
    longTermBenefit:
      'Instills smooth U-shaped leg dips under wide hooks so you evade laterally and rise right into counter-punching position.',
    selfCoachCues: [
      'Bend at the knees—not the waist—so your torso stays upright and balanced.',
      'Trace a clean U-shape with your head from one side to the other.',
      'Step laterally as you rise out of the roll to create a fresh attacking angle.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 30,
      style: 'boxing',
      focus: 'U-shaped rolls & lateral angle exits',
    },
  },
  {
    id: 'dojo-day-11',
    day: 11,
    track: 'boxing',
    topic: 'Blocking & Parrying',
    url: 'https://www.youtube.com/watch?v=hvIiIv-82SY',
    videoId: 'hvIiIv-82SY',
    title: 'Your Boxing Defense is WRONG (Do this instead )',
    author: 'Tony Jeffries',
    longTermBenefit:
      'Replaces panicked flinching with calm, energy-saving catches and parries that leave opponents wide open for immediate counters.',
    selfCoachCues: [
      'Parry with a short 2-inch downward/inward tap—never reach far out for the punch.',
      'Keep your eyes open and glued through your eyebrows when tightening your shell guard.',
      'Return the parrying hand back to your cheekbone immediately after deflecting.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 30,
      style: 'boxing',
      focus: 'Compact shell blocks, parries & counters',
    },
  },
  {
    id: 'dojo-day-12',
    day: 12,
    track: 'boxing',
    topic: 'Beginner Shadowboxing',
    url: 'https://www.youtube.com/watch?v=KidSVNv0WcY',
    videoId: 'KidSVNv0WcY',
    title: '10 Minute SHADOW BOXING WORKOUT for Beginners at Home',
    author: 'NateBowerFitness',
    longTermBenefit:
      'Stitches punches, footwork, and head movement into continuous flow so solo practice feels natural and transfers directly to real skill.',
    selfCoachCues: [
      'Visualize an opponent in front of you moving, jabbing, and circling back.',
      'Add one defensive move (slip, roll, or step-back) after almost every combination.',
      'Stay relaxed between bursts—snap only on impact and keep breathing out on punches.',
    ],
    drillPreset: {
      rounds: 5,
      workSec: 120,
      restSec: 30,
      style: 'boxing',
      focus: 'Continuous beginner shadowboxing flow',
    },
  },
  {
    id: 'dojo-day-13',
    day: 13,
    track: 'boxing',
    topic: '1-2-3 & Core Combos',
    url: 'https://www.youtube.com/watch?v=5g0NV7I4qJY',
    videoId: '5g0NV7I4qJY',
    title: '🇺🇲8 Essential Beginner Boxing Combos You Must Know 🥊',
    author: 'P R O M 👍',
    longTermBenefit:
      'Automates high-percentage punch chains like the 1-2-3 so combinations fire smoothly in rhythm without thinking through each shot.',
    selfCoachCues: [
      'Keep each punch connected in one fluid weight shift: forward on 1-2, back onto rear leg for 3.',
      'Exhale sharply ("shh") on every strike in the chain to keep your core braced.',
      'Finish the combo with a defensive exit—never admire your work in front of the mirror.',
    ],
    drillPreset: {
      rounds: 5,
      workSec: 150,
      restSec: 45,
      style: 'boxing',
      focus: '1-2-3 & essential 3-to-4 punch chains',
    },
  },
  {
    id: 'dojo-day-14',
    day: 14,
    track: 'kicks',
    topic: 'Teep Push Kick',
    url: 'https://www.youtube.com/watch?v=7rlAj7pyvnE',
    videoId: '7rlAj7pyvnE',
    title: 'How To Throw A Teep/Push Kick Tutorial - Basic Muay Thai Techniques',
    author: 'Sean "Muay Thai Guy" Fagan',
    longTermBenefit:
      'Establishes a sharp long-range jab with your legs to manage distance, halt forward pressure, and sharpen single-leg balance.',
    selfCoachCues: [
      'Chamber your knee high first before thrusting your hips and ball of the foot forward.',
      'Keep your standing heel lightly grounded and torso upright—do not lean far backward.',
      'Recoil the knee back up cleanly so you land right back in your balanced stance.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 45,
      style: 'muaythai',
      focus: 'Lead & rear teep chamber, thrust & recoil',
    },
  },
  {
    id: 'dojo-day-15',
    day: 15,
    track: 'kicks',
    topic: 'Roundhouse Kick',
    url: 'https://www.youtube.com/watch?v=wy_Kp-CtT78',
    videoId: 'wy_Kp-CtT78',
    title: 'How NOT To Muay Thai Kick: 8 Common Roundhouse Kick Mistakes',
    author: 'Sean "Muay Thai Guy" Fagan',
    longTermBenefit:
      'Builds proper hip turn-over and standing-foot pivot so your roundhouse generates whip-like rotation without straining knees or lower back.',
    selfCoachCues: [
      'Step the base foot out 45 degrees and rise onto the ball of the foot as hips turn over.',
      'Swing the kicking-side arm down for counterbalance while keeping the other hand guarding your chin.',
      'Return the kicking leg cleanly back to stance instead of letting it drop dead in front.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 45,
      style: 'muaythai',
      focus: 'Roundhouse hip turn-over & clean recovery',
    },
  },
  {
    id: 'dojo-day-16',
    day: 16,
    track: 'kicks',
    topic: 'Low Kick',
    url: 'https://www.youtube.com/watch?v=hGDdq8slYCY',
    videoId: 'hGDdq8slYCY',
    title: 'How To Land Damaging Low Kicks',
    author: 'Sean "Muay Thai Guy" Fagan',
    longTermBenefit:
      'Teaches you to disguise leg kicks behind hand setups and chop downward with your hips while staying safely outside counter-punch range.',
    selfCoachCues: [
      'Set up the kick with a jab or cross-hook first before stepping out at an angle.',
      'Turn your hip slightly over and chop downward at a slight angle rather than kicking upward.',
      'Keep your opposite hand glued to your jaw as you step off the centerline.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 45,
      style: 'muaythai',
      focus: 'Hand setups into angled low kicks',
    },
  },
  {
    id: 'dojo-day-17',
    day: 17,
    track: 'kicks',
    topic: 'Power Knees',
    url: 'https://www.youtube.com/watch?v=3Dsnzv-WtYU',
    videoId: '3Dsnzv-WtYU',
    title: 'The secret to powerful knees is not what you might think...',
    author: 'Sean "Muay Thai Guy" Fagan',
    longTermBenefit:
      'Trains explosive hip extension and upright posture on the ball of the foot so close-range knees pierce forward instead of lifting weakly.',
    selfCoachCues: [
      'Rise onto the ball of your standing foot and drive your hips forward like a spear.',
      'Point your kicking toes down and pull your heel tight toward your glute.',
      'Keep your hands high framing near your temples as your shoulders counterbalance.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 45,
      style: 'muaythai',
      focus: 'Forward hip-drive knees & high guard',
    },
  },
  {
    id: 'dojo-day-18',
    day: 18,
    track: 'kicks',
    topic: 'Checking Kicks',
    url: 'https://www.youtube.com/watch?v=1bwgC5NRZIg',
    videoId: '1bwgC5NRZIg',
    title: 'How To Block/Check A Kick Tutorial - Basic Muay Thai Defense Techniques',
    author: 'Sean "Muay Thai Guy" Fagan',
    longTermBenefit:
      'Hardens your balance and reflexive shin-to-elbow framing so incoming low and body kicks are absorbed safely and countered immediately.',
    selfCoachCues: [
      'Lift your knee up and outward at ~45 degrees to meet the angle of an incoming kick.',
      'Connect your raised shin cleanly toward your same-side elbow—no gap at the ribs.',
      'Flex your foot up (toes toward shin) and plant right back into stance ready to fire back.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 120,
      restSec: 30,
      style: 'muaythai',
      focus: 'Lead & rear shin checks + instant counters',
    },
  },
  {
    id: 'dojo-day-19',
    day: 19,
    track: 'footwork',
    topic: 'Ropeless Jump Rope',
    url: 'https://www.youtube.com/watch?v=Xe91upJY6_w',
    videoId: 'Xe91upJY6_w',
    title: 'No Space To Jump? Try A Ropeless Jump Rope',
    author: 'Jump Rope Dudes',
    longTermBenefit:
      'Builds aerobic stamina, light calves, and rhythmic footwork anywhere with zero gear so you stay sharp and bouncy in late rounds.',
    selfCoachCues: [
      'Stay on the balls of your feet and jump only 1–2 inches off the ground.',
      'Keep elbows tucked near your ribs and flick imaginary handles solely from the wrists.',
      'Maintain steady nasal-or-rhythmic breathing and relaxed shoulders for the whole round.',
    ],
    drillPreset: {
      rounds: 5,
      workSec: 120,
      restSec: 30,
      style: 'boxing',
      focus: 'Ropeless jump cadence & soft calf landings',
    },
  },
  {
    id: 'dojo-day-20',
    day: 20,
    track: 'footwork',
    topic: 'Boxer Skip',
    url: 'https://www.youtube.com/watch?v=fLiozP7GVeA',
    videoId: 'fLiozP7GVeA',
    title: 'Learn The Jump Rope Boxer Skip',
    author: 'Jump Rope Dudes',
    longTermBenefit:
      'Masters the classic energy-efficient weight shift from foot to foot so you can skip and move lightly for 15+ minutes without calf burn.',
    selfCoachCues: [
      'Shift 70% of your weight onto one foot while the opposite toe taps lightly beside it.',
      'Alternate 2-2 or 1-1 beats smoothly without kicking your heels backward.',
      'Keep your knees soft and ankles springy so every landing is almost silent.',
    ],
    drillPreset: {
      rounds: 5,
      workSec: 120,
      restSec: 30,
      style: 'boxing',
      focus: 'Alternating boxer skip weight transfer',
    },
  },
  {
    id: 'dojo-day-21',
    day: 21,
    track: 'conditioning',
    topic: 'Zone 2 Stamina Run',
    url: 'https://www.youtube.com/watch?v=fT5d1S6wYZg',
    videoId: 'fT5d1S6wYZg',
    title: 'How Long Zone 2 Training Takes to Show Results #zone2 #running #marathontraining #endurancetraining',
    author: 'Boring. Running.',
    longTermBenefit:
      'Grows mitochondrial density and a deep aerobic engine over months so your heart rate recovers fast between explosive rounds.',
    selfCoachCues: [
      'Hold a conversational pace where you can speak full sentences or breathe purely through your nose.',
      'Keep cadence light and tall rather than overstriding or sprinting hills.',
      'Stay patient and consistent—steady low-heart-rate minutes compound week after week.',
    ],
    drillPreset: {
      rounds: 3,
      workSec: 300,
      restSec: 60,
      style: 'boxing',
      focus: 'Steady Zone 2 aerobic pace / nasal breathing',
    },
  },
  {
    id: 'dojo-day-22',
    day: 22,
    track: 'conditioning',
    topic: 'Shadowboxing HIIT',
    url: 'https://www.youtube.com/watch?v=Xyvpj1qmWEw',
    videoId: 'Xyvpj1qmWEw',
    title: 'Shadow Boxing HIIT Workout - No Equipment needed',
    author: 'NateBowerFitness',
    longTermBenefit:
      'Conditions your muscles and lungs to keep throwing crisp, technical combinations under high-heart-rate round fatigue.',
    selfCoachCues: [
      'Keep your hands high even when tired—never let your guard drift down to your chest.',
      'Maintain clean technique during fast flurries: full extension and full snap-back.',
      'Use rest intervals for deep physiological sighs—double nose inhale, slow exhale.',
    ],
    drillPreset: {
      rounds: 6,
      workSec: 120,
      restSec: 30,
      style: 'boxing',
      focus: 'High-output shadowboxing intervals',
    },
  },
  {
    id: 'dojo-day-23',
    day: 23,
    track: 'conditioning',
    topic: 'Fighter Core Conditioning',
    url: 'https://www.youtube.com/watch?v=7W68b3Z3YsQ',
    videoId: '7W68b3Z3YsQ',
    title: '60 Minute | No Equipment All Boxing and Core | Shadow Boxing Workout | Nate Bower Fitness | Shred',
    author: 'NateBowerFitness',
    longTermBenefit:
      'Builds rotational trunk power and abdominal armor to absorb body shots and stabilize fast multi-punch combinations.',
    selfCoachCues: [
      'Brace your ribs down toward your pelvis—avoid arching your lower back on planks or crunches.',
      'Exhale sharply at the peak contraction of every rep, mimicking a punch impact.',
      'Move with control on rotational twists so obliques do the work, not momentum.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 90,
      restSec: 30,
      style: 'boxing',
      focus: 'Shadowboxing bursts + bodyweight core work',
    },
  },
  {
    id: 'dojo-day-24',
    day: 24,
    track: 'conditioning',
    topic: 'Hip Mobility for Kicks',
    url: 'https://www.youtube.com/watch?v=N-GcHp_dPmQ',
    videoId: 'N-GcHp_dPmQ',
    title: 'How To Unlock HEAD HIGH KICKS (Full Beginner Hip Mobility Tutorial)',
    author: 'Prab Gogna (MScPT) - Physio For Fighters',
    longTermBenefit:
      'Expands active hip range and end-range strength over months so kicks climb higher smoothly while protecting groins and hip flexors.',
    selfCoachCues: [
      'Move slowly into comfortable end ranges and breathe out to relax into the stretch.',
      'Engage your glutes and hip abductors actively during leg raises instead of swinging wildly.',
      'Keep your pelvis stacked and torso upright rather than rounding your lower back for fake height.',
    ],
    drillPreset: {
      rounds: 4,
      workSec: 90,
      restSec: 30,
      style: 'kicks',
      focus: 'Active hip openers & controlled leg holds',
    },
  },
  {
    id: 'dojo-day-25',
    day: 25,
    track: 'conditioning',
    topic: 'Neck & Shoulder Prehab',
    url: 'https://www.youtube.com/watch?v=uVgDE97JMqs',
    videoId: 'uVgDE97JMqs',
    title: 'Try These Boxing Neck Exercises to Build Strength with Low Risk Of Injuries',
    author: 'Andrii Khotin',
    longTermBenefit:
      'Fortifies deep neck stabilizers and shoulder endurance so your chin stays tucked and your guard stays up without neck strain.',
    selfCoachCues: [
      'Use smooth, controlled bodyweight or light hand-resistance—never jerk or force the neck.',
      'Keep your chin tucked gently toward your throat during holds to target deep flexors.',
      'Stop immediately if you feel any sharp pinch; stick to gentle muscular burn.',
    ],
    drillPreset: {
      rounds: 3,
      workSec: 90,
      restSec: 30,
      style: 'boxing',
      focus: 'Controlled neck prehab & guard endurance',
    },
  },
];
