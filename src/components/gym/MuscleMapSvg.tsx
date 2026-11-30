import React, { useState } from 'react';
import { RotateCw } from 'lucide-react';
import { getMuscleLabel, MUSCLE_MAP, preferredMuscleView } from '../../data/muscleAnatomy';
import type { MuscleGroup } from '../../types/phoenix';

interface MuscleFigureProps {
  view: 'front' | 'back';
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
  highlight?: MuscleGroup | null;
  theme?: 'navy-thumb' | 'light-card';
  width?: number;
  height?: number;
}

/**
 * Caliber-faithful high-contrast anatomical figure:
 * - On dark navy thumbnails (#191c34): crisp white sculpted musculature with vivid red primary & warm salmon secondary.
 * - On light cards (#ffffff): crisp deep-navy sculpted musculature with white anatomical separation lines & red/pink muscle fills.
 */
const BodySvg: React.FC<MuscleFigureProps> = ({
  view,
  primary,
  secondary,
  highlight,
  theme = 'light-card',
  width = 112,
  height = 204,
}) => {
  const isThumb = theme === 'navy-thumb';

  const fillFor = (m: MuscleGroup): string => {
    if (highlight && highlight === m) return '#2f6fed';
    if (primary.includes(m)) return '#eb4348';
    if (secondary.includes(m)) return isThumb ? '#f5a6a3' : '#f4b3b5';
    return isThumb ? '#f4f6fb' : '#1b2340';
  };

  const opacityFor = (m: MuscleGroup): number => {
    if (highlight) return highlight === m ? 1 : 0.35;
    if (primary.includes(m)) return 1;
    if (secondary.includes(m)) return 0.95;
    return isThumb ? 0.92 : 0.88;
  };

  const baseSilhouette = isThumb ? '#d8dfec' : '#141b35';
  const lineStroke = isThumb ? '#191c34' : '#ffffff';

  return (
    <svg
      viewBox="0 0 120 220"
      role="img"
      aria-label={`${view === 'front' ? 'Front' : 'Back'} anatomical muscle diagram`}
      style={{ width, height, display: 'block', flexShrink: 0 }}
    >
      {/* Head & Neck */}
      <ellipse cx="60" cy="19" rx="10" ry="12" fill={baseSilhouette} stroke={lineStroke} strokeWidth="1.4" />
      <rect x="54.5" y="29" width="11" height="10" rx="3" fill={baseSilhouette} stroke={lineStroke} strokeWidth="1.2" />

      {/* Torso & Limb Base Silhouette */}
      <path
        d="M35 42 L85 42 L79 112 L41 112 Z"
        fill={baseSilhouette}
        stroke={lineStroke}
        strokeWidth="1.3"
      />
      {/* Arms */}
      <path d="M35 43 L20 79 L12 114 L21 116 L31 83 L40 58 Z" fill={baseSilhouette} stroke={lineStroke} strokeWidth="1.2" />
      <path d="M85 43 L100 79 L108 114 L99 116 L89 83 L80 58 Z" fill={baseSilhouette} stroke={lineStroke} strokeWidth="1.2" />
      {/* Hands */}
      <ellipse cx="15" cy="118" rx="4.2" ry="6" transform="rotate(14 15 118)" fill={baseSilhouette} />
      <ellipse cx="105" cy="118" rx="4.2" ry="6" transform="rotate(-14 105 118)" fill={baseSilhouette} />
      {/* Legs */}
      <path d="M41 112 L59 112 L56 164 L54 208 L44 208 L42 162 Z" fill={baseSilhouette} stroke={lineStroke} strokeWidth="1.3" />
      <path d="M61 112 L79 112 L78 162 L76 208 L66 208 L64 164 Z" fill={baseSilhouette} stroke={lineStroke} strokeWidth="1.3" />

      {view === 'front' ? (
        <g stroke={lineStroke} strokeWidth="1.35" strokeLinejoin="round">
          {/* Traps */}
          <path d="M44 37 L55 33 L55 41 L39 43 Z" fill={fillFor('traps')} opacity={opacityFor('traps')} />
          <path d="M76 37 L65 33 L65 41 L81 43 Z" fill={fillFor('traps')} opacity={opacityFor('traps')} />

          {/* Upper Chest */}
          <path d="M41 43 L59 43 L59 51 L41 52 Z" fill={fillFor('upper-chest')} opacity={opacityFor('upper-chest')} />
          <path d="M61 43 L79 43 L79 52 L61 51 Z" fill={fillFor('upper-chest')} opacity={opacityFor('upper-chest')} />

          {/* Mid Chest */}
          <path d="M41 52 L59 51 L59 65 L44 65 Z" fill={fillFor('mid-chest')} opacity={opacityFor('mid-chest')} />
          <path d="M61 51 L79 52 L76 65 L61 65 Z" fill={fillFor('mid-chest')} opacity={opacityFor('mid-chest')} />

          {/* Front Shoulders */}
          <ellipse cx="36" cy="50" rx="6.5" ry="9" transform="rotate(14 36 50)" fill={fillFor('front-shoulders')} opacity={opacityFor('front-shoulders')} />
          <ellipse cx="84" cy="50" rx="6.5" ry="9" transform="rotate(-14 84 50)" fill={fillFor('front-shoulders')} opacity={opacityFor('front-shoulders')} />

          {/* Mid Shoulders */}
          <path d="M29 45 Q33 41 37 44 L34 57 Q29 56 29 45 Z" fill={fillFor('mid-shoulders')} opacity={opacityFor('mid-shoulders')} />
          <path d="M91 45 Q87 41 83 44 L86 57 Q91 56 91 45 Z" fill={fillFor('mid-shoulders')} opacity={opacityFor('mid-shoulders')} />

          {/* Biceps */}
          <ellipse cx="30" cy="69" rx="4.8" ry="11" transform="rotate(16 30 69)" fill={fillFor('biceps')} opacity={opacityFor('biceps')} />
          <ellipse cx="90" cy="69" rx="4.8" ry="11" transform="rotate(-16 90 69)" fill={fillFor('biceps')} opacity={opacityFor('biceps')} />

          {/* Brachialis */}
          <ellipse cx="26.5" cy="76" rx="2.6" ry="7" transform="rotate(16 26.5 76)" fill={fillFor('brachialis')} opacity={opacityFor('brachialis')} />
          <ellipse cx="93.5" cy="76" rx="2.6" ry="7" transform="rotate(-16 93.5 76)" fill={fillFor('brachialis')} opacity={opacityFor('brachialis')} />

          {/* Forearms */}
          <path d="M22 83 L29 85 L22 112 L15 110 Z" fill={fillFor('forearms')} opacity={opacityFor('forearms')} />
          <path d="M98 83 L91 85 L98 112 L105 110 Z" fill={fillFor('forearms')} opacity={opacityFor('forearms')} />

          {/* 6-pack Abs */}
          {[0, 1, 2].map((row) => (
            <React.Fragment key={row}>
              <rect x="50.5" y={67 + row * 12} width="8.5" height="10" rx="2.2" fill={fillFor('abs')} opacity={opacityFor('abs')} />
              <rect x="61" y={67 + row * 12} width="8.5" height="10" rx="2.2" fill={fillFor('abs')} opacity={opacityFor('abs')} />
            </React.Fragment>
          ))}

          {/* Obliques */}
          <path d="M43 68 L49.5 68 L49.5 103 L42 100 Z" fill={fillFor('obliques')} opacity={opacityFor('obliques')} />
          <path d="M77 68 L70.5 68 L70.5 103 L78 100 Z" fill={fillFor('obliques')} opacity={opacityFor('obliques')} />

          {/* Quads */}
          <path d="M41 115 L58.5 115 L56.5 158 L43.5 158 Z" fill={fillFor('quads')} opacity={opacityFor('quads')} />
          <path d="M61.5 115 L79 115 L76.5 158 L63.5 158 Z" fill={fillFor('quads')} opacity={opacityFor('quads')} />

          {/* Calves (front shin outline) */}
          <path d="M44 166 L54 166 L52 204 L46 204 Z" fill={fillFor('calves')} opacity={opacityFor('calves')} />
          <path d="M66 166 L76 166 L74 204 L68 204 Z" fill={fillFor('calves')} opacity={opacityFor('calves')} />
        </g>
      ) : (
        <g stroke={lineStroke} strokeWidth="1.35" strokeLinejoin="round">
          {/* Traps diamond */}
          <path d="M52 34 L68 34 L75 47 L60 72 L45 47 Z" fill={fillFor('traps')} opacity={opacityFor('traps')} />

          {/* Rear Shoulders */}
          <ellipse cx="35" cy="51" rx="6.8" ry="8.5" transform="rotate(12 35 51)" fill={fillFor('rear-shoulders')} opacity={opacityFor('rear-shoulders')} />
          <ellipse cx="85" cy="51" rx="6.8" ry="8.5" transform="rotate(-12 85 51)" fill={fillFor('rear-shoulders')} opacity={opacityFor('rear-shoulders')} />

          {/* Mid Shoulders */}
          <path d="M28.5 46 Q32 42 36 45 L33 58 Q28 56 28.5 46 Z" fill={fillFor('mid-shoulders')} opacity={opacityFor('mid-shoulders')} />
          <path d="M91.5 46 Q88 42 84 45 L87 58 Q92 56 91.5 46 Z" fill={fillFor('mid-shoulders')} opacity={opacityFor('mid-shoulders')} />

          {/* Rhomboids */}
          <path d="M47 50 L59 50 L59 69 L49 69 Z" fill={fillFor('rhomboids')} opacity={opacityFor('rhomboids')} />
          <path d="M61 50 L73 50 L71 69 L61 69 Z" fill={fillFor('rhomboids')} opacity={opacityFor('rhomboids')} />

          {/* Teres Major */}
          <path d="M40 56 L48 56 L47 68 L39 64 Z" fill={fillFor('teres-major')} opacity={opacityFor('teres-major')} />
          <path d="M80 56 L72 56 L73 68 L81 64 Z" fill={fillFor('teres-major')} opacity={opacityFor('teres-major')} />

          {/* Lats */}
          <path d="M39 64 L52 70 L50 97 L42 93 Z" fill={fillFor('lats')} opacity={opacityFor('lats')} />
          <path d="M81 64 L68 70 L70 97 L78 93 Z" fill={fillFor('lats')} opacity={opacityFor('lats')} />

          {/* Erector Spinae */}
          <rect x="51.5" y="74" width="7" height="27" rx="3" fill={fillFor('erector-spinae')} opacity={opacityFor('erector-spinae')} />
          <rect x="61.5" y="74" width="7" height="27" rx="3" fill={fillFor('erector-spinae')} opacity={opacityFor('erector-spinae')} />

          {/* Triceps */}
          <ellipse cx="30" cy="69" rx="5" ry="11.5" transform="rotate(14 30 69)" fill={fillFor('triceps')} opacity={opacityFor('triceps')} />
          <ellipse cx="90" cy="69" rx="5" ry="11.5" transform="rotate(-14 90 69)" fill={fillFor('triceps')} opacity={opacityFor('triceps')} />

          {/* Forearms */}
          <path d="M22 83 L29 85 L22 112 L15 110 Z" fill={fillFor('forearms')} opacity={opacityFor('forearms')} />
          <path d="M98 83 L91 85 L98 112 L105 110 Z" fill={fillFor('forearms')} opacity={opacityFor('forearms')} />

          {/* Glutes */}
          <ellipse cx="50" cy="115" rx="10" ry="12" fill={fillFor('glutes')} opacity={opacityFor('glutes')} />
          <ellipse cx="70" cy="115" rx="10" ry="12" fill={fillFor('glutes')} opacity={opacityFor('glutes')} />

          {/* Hamstrings */}
          <path d="M41.5 127 L58.5 127 L56.5 161 L43.5 161 Z" fill={fillFor('hamstrings')} opacity={opacityFor('hamstrings')} />
          <path d="M61.5 127 L78.5 127 L76.5 161 L63.5 161 Z" fill={fillFor('hamstrings')} opacity={opacityFor('hamstrings')} />

          {/* Calves */}
          <ellipse cx="49" cy="180" rx="5.8" ry="14" fill={fillFor('calves')} opacity={opacityFor('calves')} />
          <ellipse cx="71" cy="180" rx="5.8" ry="14" fill={fillFor('calves')} opacity={opacityFor('calves')} />
        </g>
      )}
    </svg>
  );
};

/** Caliber GOLD feature: High-contrast #191c34 deep-navy rounded square muscle thumbnail beside each exercise. */
export const ExerciseMuscleThumb: React.FC<{
  primary: MuscleGroup[];
  secondary?: MuscleGroup[];
  size?: number;
}> = ({ primary, secondary = [], size = 56 }) => {
  const view = preferredMuscleView(primary);
  return (
    <div
      className="cal-muscle-thumb"
      aria-hidden="true"
      style={{ width: size, height: size }}
    >
      <BodySvg
        view={view}
        primary={primary}
        secondary={secondary}
        theme="navy-thumb"
        width={Math.round(size * 0.92)}
        height={Math.round(size * 1.48)}
      />
    </div>
  );
};

/** Dual Front + Back anatomical figure for Caliber Workout Complete summary card (IMG_3220). */
export const DualMuscleSummarySvg: React.FC<{
  primary: MuscleGroup[];
  secondary?: MuscleGroup[];
}> = ({ primary, secondary = [] }) => (
  <div className="cal-dual-muscle">
    <BodySvg view="front" primary={primary} secondary={secondary} theme="light-card" width={72} height={132} />
    <BodySvg view="back" primary={primary} secondary={secondary} theme="light-card" width={72} height={132} />
  </div>
);

/** Interactive Caliber "Muscles Involved" card (IMG_3213) with Flip View & tappable red/pink muscle chips. */
export const MusclesInvolvedCard: React.FC<{
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
  title?: string;
}> = ({ primary, secondary, title = 'Muscles Involved' }) => {
  const [view, setView] = useState<'front' | 'back'>(() => preferredMuscleView(primary));
  const [selected, setSelected] = useState<MuscleGroup | null>(null);

  const uniquePrimary = Array.from(new Set(primary));
  const uniqueSecondary = Array.from(new Set(secondary.filter((m) => !uniquePrimary.includes(m))));

  const handleSelectMuscle = (m: MuscleGroup) => {
    setSelected((prev) => (prev === m ? null : m));
    const preferred = MUSCLE_MAP[m]?.view;
    if (preferred === 'front' || preferred === 'back') {
      setView(preferred);
    }
  };

  return (
    <div className="cal-card">
      <div className="cal-row-between">
        <div>
          <h3 className="cal-card-title">{title}</h3>
          <p className="cal-card-sub">Tap the colored labels to learn more about each muscle group.</p>
        </div>
        <button
          type="button"
          className="cal-text-btn"
          onClick={() => setView((v) => (v === 'front' ? 'back' : 'front'))}
        >
          <RotateCw size={14} aria-hidden="true" />
          <span>{view === 'front' ? 'Flip to Back' : 'Flip to Front'}</span>
        </button>
      </div>

      <div className="cal-muscle-overview">
        <div className="cal-muscle-stage">
          <BodySvg
            view={view}
            primary={uniquePrimary}
            secondary={uniqueSecondary}
            highlight={selected}
            theme="light-card"
            width={108}
            height={196}
          />
        </div>

        <div className="cal-muscle-legend">
          <div>
            <div className="cal-legend-head">
              <span className="cal-dot-primary" aria-hidden="true" />
              <span>Primary</span>
            </div>
            <div className="cal-chip-wrap">
              {uniquePrimary.length === 0 ? (
                <span className="cal-muted-text">None tagged</span>
              ) : (
                uniquePrimary.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={selected === m}
                    className={`cal-muscle-chip primary ${selected === m ? 'selected' : ''}`}
                    onClick={() => handleSelectMuscle(m)}
                  >
                    {getMuscleLabel(m)}
                  </button>
                ))
              )}
            </div>
          </div>

          {uniqueSecondary.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="cal-legend-head">
                <span className="cal-dot-secondary" aria-hidden="true" />
                <span>Secondary</span>
              </div>
              <div className="cal-chip-wrap">
                {uniqueSecondary.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={selected === m}
                    className={`cal-muscle-chip secondary ${selected === m ? 'selected' : ''}`}
                    onClick={() => handleSelectMuscle(m)}
                  >
                    {getMuscleLabel(m)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selected && MUSCLE_MAP[selected] && (
            <div className="cal-cue-callout">
              <strong>{MUSCLE_MAP[selected].label}</strong>
              <span>{MUSCLE_MAP[selected].cue}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
