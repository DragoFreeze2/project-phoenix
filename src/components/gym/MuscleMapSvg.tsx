import React, { useState } from 'react';
import { RotateCw } from 'lucide-react';
import { getMuscleLabel, MUSCLE_MAP, preferredMuscleView } from '../../data/muscleAnatomy';
import type { MuscleGroup } from '../../types/phoenix';

interface MuscleFigureProps {
  view: 'front' | 'back';
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
  highlight?: MuscleGroup | null;
  compact?: boolean;
  width?: number;
  height?: number;
}

const BodySvg: React.FC<MuscleFigureProps> = ({
  view,
  primary,
  secondary,
  highlight,
  compact = false,
  width,
  height,
}) => {
  const fillFor = (m: MuscleGroup): string => {
    if (highlight && highlight === m) return '#ff7b4a';
    if (primary.includes(m)) return '#e84848';
    if (secondary.includes(m)) return '#d6998a';
    return compact ? '#323a46' : '#2a313c';
  };

  const opacityFor = (m: MuscleGroup): number => {
    if (highlight) return highlight === m ? 1 : 0.35;
    if (primary.includes(m)) return 0.98;
    if (secondary.includes(m)) return 0.78;
    return 0.72;
  };

  const baseBody = '#1c2129';
  const strokeCol = '#11151b';

  return (
    <svg
      viewBox="0 0 120 220"
      role="img"
      aria-label={`${view === 'front' ? 'Front' : 'Back'} anatomical muscle diagram`}
      style={{
        width: width ?? (compact ? 44 : 112),
        height: height ?? (compact ? 44 : 204),
        display: 'block',
        flexShrink: 0,
      }}
    >
      {/* Silhouette Head & Neck */}
      <circle cx="60" cy="20" r="11" fill={baseBody} stroke={strokeCol} strokeWidth="1.2" />
      <rect x="54" y="30" width="12" height="9" rx="3" fill={baseBody} />

      {/* Torso & Limb Silhouette Backdrop */}
      <path
        d="M36 42 L84 42 L80 112 L40 112 Z"
        fill={baseBody}
        stroke={strokeCol}
        strokeWidth="1.2"
      />
      {/* Arms */}
      <path d="M36 44 L22 78 L15 112 L24 114 L32 82 L40 58 Z" fill={baseBody} />
      <path d="M84 44 L98 78 L105 112 L96 114 L88 82 L80 58 Z" fill={baseBody} />
      {/* Legs */}
      <path d="M40 112 L59 112 L56 164 L54 206 L44 206 L42 162 Z" fill={baseBody} />
      <path d="M61 112 L80 112 L78 162 L76 206 L66 206 L64 164 Z" fill={baseBody} />

      {view === 'front' ? (
        <g stroke={strokeCol} strokeWidth="0.9">
          {/* Traps (front upper neck slope) */}
          <path d="M44 37 L55 34 L55 41 L40 43 Z" fill={fillFor('traps')} opacity={opacityFor('traps')} />
          <path d="M76 37 L65 34 L65 41 L80 43 Z" fill={fillFor('traps')} opacity={opacityFor('traps')} />

          {/* Upper Chest */}
          <path d="M41 44 L59 44 L59 51 L42 52 Z" fill={fillFor('upper-chest')} opacity={opacityFor('upper-chest')} />
          <path d="M61 44 L79 44 L78 52 L61 51 Z" fill={fillFor('upper-chest')} opacity={opacityFor('upper-chest')} />

          {/* Mid Chest */}
          <path d="M42 52 L59 51 L59 64 L44 63 Z" fill={fillFor('mid-chest')} opacity={opacityFor('mid-chest')} />
          <path d="M61 51 L78 52 L76 63 L61 64 Z" fill={fillFor('mid-chest')} opacity={opacityFor('mid-chest')} />

          {/* Front Shoulders */}
          <ellipse cx="36" cy="48" rx="6" ry="7.5" fill={fillFor('front-shoulders')} opacity={opacityFor('front-shoulders')} />
          <ellipse cx="84" cy="48" rx="6" ry="7.5" fill={fillFor('front-shoulders')} opacity={opacityFor('front-shoulders')} />

          {/* Mid Shoulders (outer deltoid cap) */}
          <path d="M29 45 Q27 52 31 58 L35 54 Q33 48 34 44 Z" fill={fillFor('mid-shoulders')} opacity={opacityFor('mid-shoulders')} />
          <path d="M91 45 Q93 52 89 58 L85 54 Q87 48 86 44 Z" fill={fillFor('mid-shoulders')} opacity={opacityFor('mid-shoulders')} />

          {/* Biceps */}
          <ellipse cx="31" cy="69" rx="4.6" ry="11" transform="rotate(14 31 69)" fill={fillFor('biceps')} opacity={opacityFor('biceps')} />
          <ellipse cx="89" cy="69" rx="4.6" ry="11" transform="rotate(-14 89 69)" fill={fillFor('biceps')} opacity={opacityFor('biceps')} />

          {/* Brachialis (outer lower upper-arm) */}
          <ellipse cx="26.5" cy="74" rx="2.6" ry="7" transform="rotate(14 26.5 74)" fill={fillFor('brachialis')} opacity={opacityFor('brachialis')} />
          <ellipse cx="93.5" cy="74" rx="2.6" ry="7" transform="rotate(-14 93.5 74)" fill={fillFor('brachialis')} opacity={opacityFor('brachialis')} />

          {/* Forearms */}
          <path d="M23 82 L29 84 L23 111 L17 109 Z" fill={fillFor('forearms')} opacity={opacityFor('forearms')} />
          <path d="M97 82 L91 84 L97 111 L103 109 Z" fill={fillFor('forearms')} opacity={opacityFor('forearms')} />

          {/* Abs (6-pack) */}
          <rect x="50" y="67" width="8.5" height="9" rx="2" fill={fillFor('abs')} opacity={opacityFor('abs')} />
          <rect x="61.5" y="67" width="8.5" height="9" rx="2" fill={fillFor('abs')} opacity={opacityFor('abs')} />
          <rect x="50" y="78" width="8.5" height="9" rx="2" fill={fillFor('abs')} opacity={opacityFor('abs')} />
          <rect x="61.5" y="78" width="8.5" height="9" rx="2" fill={fillFor('abs')} opacity={opacityFor('abs')} />
          <rect x="50.5" y="89" width="8" height="10" rx="2" fill={fillFor('abs')} opacity={opacityFor('abs')} />
          <rect x="61.5" y="89" width="8" height="10" rx="2" fill={fillFor('abs')} opacity={opacityFor('abs')} />

          {/* Obliques */}
          <path d="M43 68 L49 68 L49 98 L42 94 Z" fill={fillFor('obliques')} opacity={opacityFor('obliques')} />
          <path d="M77 68 L71 68 L71 98 L78 94 Z" fill={fillFor('obliques')} opacity={opacityFor('obliques')} />

          {/* Quads */}
          <path d="M41 114 L58 114 L56 158 L44 158 Z" fill={fillFor('quads')} opacity={opacityFor('quads')} />
          <path d="M62 114 L79 114 L76 158 L64 158 Z" fill={fillFor('quads')} opacity={opacityFor('quads')} />

          {/* Calves (front lower leg) */}
          <path d="M44 166 L54 166 L52 200 L46 200 Z" fill={fillFor('calves')} opacity={opacityFor('calves')} />
          <path d="M66 166 L76 166 L74 200 L68 200 Z" fill={fillFor('calves')} opacity={opacityFor('calves')} />
        </g>
      ) : (
        <g stroke={strokeCol} strokeWidth="0.9">
          {/* Traps */}
          <path d="M53 34 L67 34 L77 45 L60 63 L43 45 Z" fill={fillFor('traps')} opacity={opacityFor('traps')} />

          {/* Rear Shoulders */}
          <ellipse cx="36" cy="48" rx="6.2" ry="7.2" fill={fillFor('rear-shoulders')} opacity={opacityFor('rear-shoulders')} />
          <ellipse cx="84" cy="48" rx="6.2" ry="7.2" fill={fillFor('rear-shoulders')} opacity={opacityFor('rear-shoulders')} />

          {/* Mid Shoulders */}
          <path d="M29 45 Q27 52 31 58 L35 54 Q33 48 34 44 Z" fill={fillFor('mid-shoulders')} opacity={opacityFor('mid-shoulders')} />
          <path d="M91 45 Q93 52 89 58 L85 54 Q87 48 86 44 Z" fill={fillFor('mid-shoulders')} opacity={opacityFor('mid-shoulders')} />

          {/* Rhomboids */}
          <path d="M48 48 L59 48 L59 64 L49 62 Z" fill={fillFor('rhomboids')} opacity={opacityFor('rhomboids')} />
          <path d="M61 48 L72 48 L71 62 L61 64 Z" fill={fillFor('rhomboids')} opacity={opacityFor('rhomboids')} />

          {/* Teres Major */}
          <path d="M40 54 L48 53 L47 62 L40 62 Z" fill={fillFor('teres-major')} opacity={opacityFor('teres-major')} />
          <path d="M80 54 L72 53 L73 62 L80 62 Z" fill={fillFor('teres-major')} opacity={opacityFor('teres-major')} />

          {/* Lats */}
          <path d="M40 62 L56 64 L54 88 L43 85 Z" fill={fillFor('lats')} opacity={opacityFor('lats')} />
          <path d="M80 62 L64 64 L66 88 L77 85 Z" fill={fillFor('lats')} opacity={opacityFor('lats')} />

          {/* Erector Spinae (lower back) */}
          <rect x="52" y="74" width="6.8" height="27" rx="3" fill={fillFor('erector-spinae')} opacity={opacityFor('erector-spinae')} />
          <rect x="61.2" y="74" width="6.8" height="27" rx="3" fill={fillFor('erector-spinae')} opacity={opacityFor('erector-spinae')} />

          {/* Triceps */}
          <ellipse cx="31" cy="69" rx="4.8" ry="11.5" transform="rotate(14 31 69)" fill={fillFor('triceps')} opacity={opacityFor('triceps')} />
          <ellipse cx="89" cy="69" rx="4.8" ry="11.5" transform="rotate(-14 89 69)" fill={fillFor('triceps')} opacity={opacityFor('triceps')} />

          {/* Forearms */}
          <path d="M23 82 L29 84 L23 111 L17 109 Z" fill={fillFor('forearms')} opacity={opacityFor('forearms')} />
          <path d="M97 82 L91 84 L97 111 L103 109 Z" fill={fillFor('forearms')} opacity={opacityFor('forearms')} />

          {/* Glutes */}
          <ellipse cx="50" cy="114" rx="10" ry="12" fill={fillFor('glutes')} opacity={opacityFor('glutes')} />
          <ellipse cx="70" cy="114" rx="10" ry="12" fill={fillFor('glutes')} opacity={opacityFor('glutes')} />

          {/* Hamstrings */}
          <path d="M42 126 L58 126 L56 160 L44 160 Z" fill={fillFor('hamstrings')} opacity={opacityFor('hamstrings')} />
          <path d="M62 126 L78 126 L76 160 L64 160 Z" fill={fillFor('hamstrings')} opacity={opacityFor('hamstrings')} />

          {/* Calves */}
          <ellipse cx="49" cy="179" rx="5.5" ry="14" fill={fillFor('calves')} opacity={opacityFor('calves')} />
          <ellipse cx="71" cy="179" rx="5.5" ry="14" fill={fillFor('calves')} opacity={opacityFor('calves')} />
        </g>
      )}
    </svg>
  );
};

/** Compact dark-slate thumbnail badge shown beside each exercise card (GOLD feature). */
export const ExerciseMuscleThumb: React.FC<{
  primary: MuscleGroup[];
  secondary?: MuscleGroup[];
  size?: number;
}> = ({ primary, secondary = [], size }) => {
  const view = preferredMuscleView(primary);
  return (
    <div
      className="muscle-thumb"
      aria-hidden="true"
      style={size ? { width: size, height: size } : undefined}
    >
      <BodySvg view={view} primary={primary} secondary={secondary} compact />
    </div>
  );
};

/** Dual Front + Back anatomical map for the Workout Completion celebration summary. */
export const DualMuscleSummarySvg: React.FC<{
  primary: MuscleGroup[];
  secondary?: MuscleGroup[];
}> = ({ primary, secondary = [] }) => (
  <div className="muscle-dual-wrap">
    <BodySvg view="front" primary={primary} secondary={secondary} width={66} height={120} />
    <BodySvg view="back" primary={primary} secondary={secondary} width={66} height={120} />
  </div>
);

/** Full interactive "Muscles Involved" card with Flip View & tappable Primary / Secondary tags. */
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
    <div className="panel-section">
      <div className="row-between">
        <div className="section-label">{title}</div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setView((v) => (v === 'front' ? 'back' : 'front'))}
        >
          <RotateCw size={13} aria-hidden="true" />
          <span>Flip View ({view === 'front' ? 'Front' : 'Back'})</span>
        </button>
      </div>

      <div className="muscle-detail-grid">
        <div className="muscle-figure-stage">
          <BodySvg view={view} primary={uniquePrimary} secondary={uniqueSecondary} highlight={selected} />
        </div>

        <div className="muscle-tags-col">
          <div>
            <div className="muscle-group-heading">
              <span className="muscle-legend-dot primary" aria-hidden="true" />
              <span>Primary</span>
            </div>
            <div className="row-wrap" style={{ marginTop: 6 }}>
              {uniquePrimary.length === 0 ? (
                <span className="empty-state" style={{ padding: 0 }}>None tagged</span>
              ) : (
                uniquePrimary.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={selected === m}
                    className={`muscle-chip primary ${selected === m ? 'selected' : ''}`}
                    onClick={() => handleSelectMuscle(m)}
                  >
                    {getMuscleLabel(m)}
                  </button>
                ))
              )}
            </div>
          </div>

          {uniqueSecondary.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div className="muscle-group-heading">
                <span className="muscle-legend-dot secondary" aria-hidden="true" />
                <span>Secondary</span>
              </div>
              <div className="row-wrap" style={{ marginTop: 6 }}>
                {uniqueSecondary.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={selected === m}
                    className={`muscle-chip secondary ${selected === m ? 'selected' : ''}`}
                    onClick={() => handleSelectMuscle(m)}
                  >
                    {getMuscleLabel(m)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selected && MUSCLE_MAP[selected] && (
            <div className="muscle-cue-box">
              <strong>{MUSCLE_MAP[selected].label}</strong>
              <span>{MUSCLE_MAP[selected].cue}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
