import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, Check, RotateCcw } from 'lucide-react';
import { triggerHaptic } from '../../services/haptics';
import {
  AZKAR_CATEGORIES,
  fetchHisnAzkarCategories,
  toArabicDigits,
  type AzkarCategory,
  type AzkarItem,
} from '../../services/masjidApi';

interface AzkarViewProps {
  todayProgress: Record<string, number>;
  onIncrement: (dhikrId: string, target: number) => void;
  onResetCategory: (ids: string[]) => void;
  onBack: () => void;
}

const SIBHA_MIN_TARGET = 10;
const DRAG_THRESHOLD_PX = 28;
const FLICK_UP_PX = -16;
const WHEEL_COOLDOWN_MS = 135;
const SNAP_ANIM_MS = 155;

// Quadratic Bezier curve for the realistic bowed Sibha cord inside an 86x156 SVG viewBox
const ARC_P0 = { x: 52, y: 8 };
const ARC_P1 = { x: 22, y: 78 };
const ARC_P2 = { x: 52, y: 150 };

// Bead rest positions along the curve (t in [0, 1]) leaving a ~34px open cord gap in the middle
const T_TOP_OUT = 0.04;
const T_TOP_2 = 0.16;
const T_TOP_1 = 0.295;
const T_LEAD = 0.675;
const T_BOT_2 = 0.81;
const T_BOT_3 = 0.945;
const T_BOT_IN = 1.07;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleArc(t: number): { x: number; y: number; angleDeg: number } {
  const clamped = Math.max(-0.08, Math.min(1.12, t));
  const u = 1 - clamped;
  const x = u * u * ARC_P0.x + 2 * u * clamped * ARC_P1.x + clamped * clamped * ARC_P2.x;
  const y = u * u * ARC_P0.y + 2 * u * clamped * ARC_P1.y + clamped * clamped * ARC_P2.y;
  const dx = 2 * u * (ARC_P1.x - ARC_P0.x) + 2 * clamped * (ARC_P2.x - ARC_P1.x);
  const dy = 2 * u * (ARC_P1.y - ARC_P0.y) + 2 * clamped * (ARC_P2.y - ARC_P1.y);
  const angleDeg = (Math.atan2(-dx, dy) * 180) / Math.PI;
  return { x, y, angleDeg };
}

function cleanDhikrDisplayText(text: string): string {
  return text.replace(/\(\(/g, '').replace(/\)\)/g, '').replace(/\s{2,}/g, ' ').trim();
}

interface PointerSession {
  pointerId: number;
  startY: number;
  lastStepY: number;
  stepped: number;
  moved: boolean;
}

interface InlineSibhaCardProps {
  item: AzkarItem;
  currentCount: number;
  isVanishing?: boolean;
  onIncrement: (dhikrId: string, target: number) => void;
  onComplete?: (dhikrId: string) => void;
}

interface RenderedBead {
  key: string;
  beadNumber: number;
  t: number;
  opacity: number;
  scale: number;
}

const InlineSibhaCard: React.FC<InlineSibhaCardProps> = ({
  item,
  currentCount,
  isVanishing = false,
  onIncrement,
  onComplete,
}) => {
  const uid = useId().replace(/:/g, '');
  const [dragProgress, setDragProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [snapProgress, setSnapProgress] = useState<number | null>(null);
  const [pulseTick, setPulseTick] = useState(0);

  const countRef = useRef(currentCount);
  const pointerRef = useRef<PointerSession | null>(null);
  const lastWheelAtRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    countRef.current = currentCount;
  }, [currentCount]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const triggerSnapGlide = useCallback((startFrom = 0) => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setSnapProgress(null);
      return;
    }
    const from = Math.max(0, Math.min(0.95, startFrom));
    const startTs = performance.now();
    const duration = Math.max(65, Math.round(SNAP_ANIM_MS * (1 - from)));
    setSnapProgress(from);

    const step = (now: number) => {
      const elapsed = now - startTs;
      const raw = Math.min(1, elapsed / duration);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - raw, 3);
      const val = from + (1 - from) * eased;
      if (raw >= 1) {
        rafRef.current = null;
        setSnapProgress(null);
      } else {
        setSnapProgress(val);
        rafRef.current = window.requestAnimationFrame(step);
      }
    };
    rafRef.current = window.requestAnimationFrame(step);
  }, []);

  const advanceBead = useCallback(
    (animateGlide: boolean, fromProgress = 0) => {
      if (countRef.current >= item.targetCount) return;
      countRef.current += 1;
      const isFinalBead = countRef.current >= item.targetCount;
      onIncrement(item.id, item.targetCount);
      setPulseTick((t) => t + 1);
      if (isFinalBead) {
        triggerHaptic('success');
        onComplete?.(item.id);
      } else {
        triggerHaptic('bead');
      }
      if (animateGlide && !isFinalBead) {
        triggerSnapGlide(fromProgress);
      }
    },
    [item.id, item.targetCount, onComplete, onIncrement, triggerSnapGlide]
  );

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (countRef.current >= item.targetCount) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setSnapProgress(null);
    pointerRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastStepY: event.clientY,
      stepped: 0,
      moved: false,
    };
    setIsDragging(true);
    setDragProgress(0);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const session = pointerRef.current;
    if (!session || session.pointerId !== event.pointerId) return;

    const totalDy = event.clientY - session.startY;
    if (Math.abs(totalDy) > 6) {
      session.moved = true;
    }

    // Strictly 1 bead per swipe gesture — never multi-fire on a single flick
    if (session.stepped > 0) {
      setDragProgress(0);
      return;
    }

    if (totalDy < 0) {
      const nextProgress = Math.max(0, Math.min(1, -totalDy / 38));
      setDragProgress(nextProgress);
      if (totalDy <= -38 && countRef.current < item.targetCount) {
        session.stepped = 1;
        setDragProgress(0);
        advanceBead(true, 0.72);
      }
    } else {
      setDragProgress(0);
    }
  };

  const finishPointer = (event: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const session = pointerRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    pointerRef.current = null;

    const dy = event.clientY - session.lastStepY;
    const currentP = Math.max(0, Math.min(1, -dy / DRAG_THRESHOLD_PX));

    setIsDragging(false);
    setDragProgress(0);

    if (cancelled || countRef.current >= item.targetCount) return;

    if (session.stepped === 0 && dy <= FLICK_UP_PX) {
      advanceBead(true, currentP);
    } else if (!session.moved) {
      advanceBead(true, 0);
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (countRef.current >= item.targetCount) return;
    if (Math.abs(event.deltaY) < 8) return;
    const now = performance.now();
    if (now - lastWheelAtRef.current < WHEEL_COOLDOWN_MS) return;
    lastWheelAtRef.current = now;
    advanceBead(true, 0);
  };

  const handleTrackKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowUp') {
      event.preventDefault();
      advanceBead(true, 0);
    }
  };

  const displayCount = Math.min(item.targetCount, currentCount);
  const pct = Math.min(100, Math.round((displayCount / item.targetCount) * 100));
  const cleanText = cleanDhikrDisplayText(item.textAr);

  // Unified bead transition math: both live drag and tap snap-glide use the exact same curve kinematics
  const isSnapping = !isDragging && snapProgress !== null;
  const p = isSnapping ? snapProgress : dragProgress;
  const baseCount = isSnapping ? Math.max(0, displayCount - 1) : displayCount;

  const push = Math.max(0, (p - 0.45) / 0.55);
  const follow = Math.min(1, p * 1.15);
  const leadLift = 1 + Math.sin(p * Math.PI) * 0.08;

  const beads: RenderedBead[] = [
    {
      key: `b-${baseCount - 1}`,
      beadNumber: baseCount - 1,
      t: lerp(T_TOP_2, T_TOP_OUT, push),
      opacity: Math.max(0, 1 - push * 1.15),
      scale: lerp(0.95, 0.78, push),
    },
    {
      key: `b-${baseCount}`,
      beadNumber: baseCount,
      t: lerp(T_TOP_1, T_TOP_2, push),
      opacity: 1,
      scale: lerp(0.98, 0.95, push),
    },
    {
      key: `b-${baseCount + 1}`,
      beadNumber: baseCount + 1,
      t: lerp(T_LEAD, T_TOP_1, p),
      opacity: 1,
      scale: leadLift,
    },
    {
      key: `b-${baseCount + 2}`,
      beadNumber: baseCount + 2,
      t: lerp(T_BOT_2, T_LEAD, follow),
      opacity: 1,
      scale: lerp(0.97, 1, follow),
    },
    {
      key: `b-${baseCount + 3}`,
      beadNumber: baseCount + 3,
      t: lerp(T_BOT_3, T_BOT_2, follow),
      opacity: 0.94,
      scale: lerp(0.92, 0.97, follow),
    },
  ];

  if (follow > 0.02) {
    beads.push({
      key: `b-${baseCount + 4}`,
      beadNumber: baseCount + 4,
      t: lerp(T_BOT_IN, T_BOT_3, follow),
      opacity: Math.min(0.94, follow * 1.1),
      scale: lerp(0.78, 0.92, follow),
    });
  }

  const emeraldGradId = `sibha-em-${uid}`;
  const goldGradId = `sibha-au-${uid}`;
  const spacerGradId = `sibha-sp-${uid}`;
  const cordGradId = `sibha-cd-${uid}`;
  const shahidaGradId = `sibha-sh-${uid}`;
  const shahidaPos = sampleArc(0.032);
  const gapPos = sampleArc(0.49);

  return (
    <article
      className={`masjid-inline-sibha-card ${isVanishing ? 'masjid-azkar-vanishing' : ''}`}
      dir="rtl"
    >
      <div className="masjid-inline-sibha-body">
        <p className="masjid-inline-sibha-text">{cleanText}</p>
        {item.noteAr && <span className="masjid-inline-sibha-note">{item.noteAr}</span>}
        <div className="masjid-inline-sibha-foot">
          <span
            key={pulseTick}
            className={`masjid-count-pill masjid-inline-sibha-count ${
              isVanishing ? 'done' : pulseTick > 0 ? 'masjid-sibha-pill-pulse' : ''
            }`}
            aria-live="polite"
          >
            {isVanishing ? (
              <Check size={13} strokeWidth={3} className="masjid-azkar-check-pop" aria-hidden="true" />
            ) : null}
            <span>
              {toArabicDigits(displayCount)} / {toArabicDigits(item.targetCount)}
            </span>
          </span>
          <div className="cal-bar-track" style={{ flex: 1 }}>
            <div
              className="cal-bar-fill"
              style={{ width: `${pct}%`, background: '#22c55e' }}
            />
          </div>
        </div>
      </div>

      <div
        className={`masjid-inline-sibha-track ${isDragging ? 'dragging' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={`التسبيح ${toArabicDigits(displayCount)} من ${toArabicDigits(item.targetCount)} — اسحب للأعلى أو اضغط للتسبيح`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointer(e, false)}
        onPointerCancel={(e) => finishPointer(e, true)}
        onWheel={handleWheel}
        onKeyDown={handleTrackKeyDown}
      >
        <svg
          className="masjid-inline-sibha-svg"
          viewBox="0 0 86 156"
          width="86"
          height="156"
          aria-hidden="true"
        >
          <defs>
            {/* Deep emerald-jade 3D prayer bead */}
            <radialGradient id={emeraldGradId} cx="33%" cy="28%" r="68%" fx="30%" fy="25%">
              <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0.95" />
              <stop offset="20%" stopColor="#10b981" />
              <stop offset="52%" stopColor="#0b4d38" />
              <stop offset="82%" stopColor="#042218" />
              <stop offset="100%" stopColor="#010c08" />
            </radialGradient>

            {/* Warm antique-gold 33rd divider bead (فاصل) */}
            <radialGradient id={goldGradId} cx="33%" cy="27%" r="68%" fx="30%" fy="24%">
              <stop offset="0%" stopColor="#fffbeb" />
              <stop offset="22%" stopColor="#f6d580" />
              <stop offset="56%" stopColor="#c78f28" />
              <stop offset="84%" stopColor="#6b460f" />
              <stop offset="100%" stopColor="#2a1804" />
            </radialGradient>

            {/* Metallic antique-gold collar spacer rings */}
            <linearGradient id={spacerGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#5a3b0c" />
              <stop offset="35%" stopColor="#f8de96" />
              <stop offset="68%" stopColor="#b88426" />
              <stop offset="100%" stopColor="#462d07" />
            </linearGradient>

            {/* Braided gold silk cord */}
            <linearGradient id={cordGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#8c641f" />
              <stop offset="30%" stopColor="#e8c36c" />
              <stop offset="55%" stopColor="#b88930" />
              <stop offset="82%" stopColor="#e6bf67" />
              <stop offset="100%" stopColor="#775316" />
            </linearGradient>

            {/* Golden Shahida / tassel cap */}
            <linearGradient id={shahidaGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef3c7" />
              <stop offset="45%" stopColor="#dfb459" />
              <stop offset="100%" stopColor="#6c4911" />
            </linearGradient>
          </defs>

          {/* 1. Curved braided gold cord — ALWAYS rendered FIRST / BEHIND every bead */}
          <g>
            <path
              d="M 52 8 Q 22 78 52 150"
              fill="none"
              stroke="rgba(0, 0, 0, 0.55)"
              strokeWidth="4.4"
              strokeLinecap="round"
              transform="translate(1.5, 1.5)"
            />
            <path
              d="M 52 8 Q 22 78 52 150"
              fill="none"
              stroke={`url(#${cordGradId})`}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M 52 8 Q 22 78 52 150"
              fill="none"
              stroke="rgba(255, 245, 210, 0.5)"
              strokeWidth="1.2"
              strokeDasharray="2.5 3.5"
              strokeLinecap="round"
            />
          </g>

          {/* Subtle upward swipe chevron in the open cord gap before first count */}
          {displayCount === 0 && !isDragging && (
            <g
              className="masjid-inline-sibha-chevron"
              transform={`translate(${gapPos.x + 17}, ${gapPos.y})`}
            >
              <path
                d="M -3.5 2 L 0 -2 L 3.5 2"
                fill="none"
                stroke="rgba(223, 180, 89, 0.62)"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* 2. Glossy 3D-shaded prayer beads along the curved arc */}
          <g>
            {beads.map((bead) => {
              const pos = sampleArc(bead.t);
              const isDivider = bead.beadNumber > 0 && bead.beadNumber % 33 === 0;
              const r = isDivider ? 10.6 : 9.3;
              const spacerW = isDivider ? 7.6 : 6.4;
              return (
                <g
                  key={bead.key}
                  transform={`translate(${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}) rotate(${pos.angleDeg.toFixed(1)}) scale(${bead.scale.toFixed(3)})`}
                  opacity={bead.opacity.toFixed(3)}
                >
                  {/* Contact drop shadow */}
                  <ellipse
                    cx="2.2"
                    cy="2.8"
                    rx={r * 0.94}
                    ry={r * 0.9}
                    fill="rgba(0, 0, 0, 0.48)"
                  />

                  {/* Top & bottom metallic gold collar spacer discs */}
                  <rect
                    x={-spacerW / 2}
                    y={-r - 1.3}
                    width={spacerW}
                    height="2.4"
                    rx="1.1"
                    fill={`url(#${spacerGradId})`}
                  />
                  <rect
                    x={-spacerW / 2}
                    y={r - 1.1}
                    width={spacerW}
                    height="2.4"
                    rx="1.1"
                    fill={`url(#${spacerGradId})`}
                  />

                  {/* 3D radial-gradient bead sphere */}
                  <circle
                    cx="0"
                    cy="0"
                    r={r}
                    fill={`url(#${isDivider ? goldGradId : emeraldGradId})`}
                    stroke={isDivider ? 'rgba(254, 243, 199, 0.48)' : 'rgba(52, 211, 153, 0.22)'}
                    strokeWidth="0.7"
                  />

                  {/* Ornate equatorial gold band on every 33rd divider bead */}
                  {isDivider && (
                    <ellipse
                      cx="0"
                      cy="0.4"
                      rx={r - 0.8}
                      ry="2.3"
                      fill="none"
                      stroke="rgba(255, 248, 220, 0.42)"
                      strokeWidth="0.9"
                    />
                  )}

                  {/* Crisp upper-left specular catchlight */}
                  <ellipse
                    cx={isDivider ? -3.4 : -3.1}
                    cy={isDivider ? -3.8 : -3.3}
                    rx={isDivider ? 3.3 : 2.8}
                    ry={isDivider ? 1.9 : 1.6}
                    transform="rotate(-30)"
                    fill={isDivider ? 'rgba(255, 255, 255, 0.85)' : 'rgba(236, 253, 245, 0.72)'}
                  />
                </g>
              );
            })}
          </g>

          {/* 3. Golden Shahida (الشاهدة) & silk tassel cap accent at top end of cord */}
          <g
            transform={`translate(${shahidaPos.x.toFixed(2)}, ${shahidaPos.y.toFixed(2)}) rotate(${shahidaPos.angleDeg.toFixed(1)})`}
          >
            {/* Subtle silk tassel strands curving from top finial */}
            <path
              d="M -1.4 -7.5 C -3 -11, -5 -12.5, -6.5 -12.5 M 0 -7.8 C 0 -11.5, -1.5 -13.2, -2.5 -13.6 M 1.4 -7.5 C 2.6 -10.8, 3.8 -12.2, 5.2 -12.2"
              fill="none"
              stroke="rgba(223, 180, 89, 0.58)"
              strokeWidth="1.05"
              strokeLinecap="round"
            />
            {/* Tapered antique-gold Shahida cap */}
            <path
              d="M -2.2 -7.2 L 2.2 -7.2 L 4.4 2.4 C 4.4 4.2, -4.4 4.2, -4.4 2.4 Z"
              fill={`url(#${shahidaGradId})`}
              stroke="rgba(255, 247, 214, 0.45)"
              strokeWidth="0.6"
            />
            <rect
              x="-4.6"
              y="2.1"
              width="9.2"
              height="2.1"
              rx="1"
              fill={`url(#${spacerGradId})`}
            />
            <circle cx="0" cy="-7.4" r="2" fill={`url(#${shahidaGradId})`} />
          </g>
        </svg>
      </div>
    </article>
  );
};

export const AzkarView: React.FC<AzkarViewProps> = ({
  todayProgress,
  onIncrement,
  onResetCategory,
  onBack,
}) => {
  const [categories, setCategories] = useState<AzkarCategory[]>(AZKAR_CATEGORIES);
  const [catId, setCatId] = useState<string>('morning');
  const [vanishingIds, setVanishingIds] = useState<Set<string>>(() => new Set());
  const [pillPulseTicks, setPillPulseTicks] = useState<Record<string, number>>({});
  const vanishTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    let cancelled = false;
    void fetchHisnAzkarCategories().then((dataset) => {
      if (!cancelled && dataset.categories.length > 0) {
        setCategories(dataset.categories);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timers = vanishTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const scheduleVanish = useCallback((dhikrId: string) => {
    setVanishingIds((prev) => {
      if (prev.has(dhikrId)) return prev;
      const next = new Set(prev);
      next.add(dhikrId);
      return next;
    });

    const existing = vanishTimersRef.current.get(dhikrId);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }

    const timerId = window.setTimeout(() => {
      vanishTimersRef.current.delete(dhikrId);
      setVanishingIds((prev) => {
        if (!prev.has(dhikrId)) return prev;
        const next = new Set(prev);
        next.delete(dhikrId);
        return next;
      });
    }, 320);
    vanishTimersRef.current.set(dhikrId, timerId);
  }, []);

  const clearVanishing = useCallback(() => {
    vanishTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    vanishTimersRef.current.clear();
    setVanishingIds(new Set());
  }, []);

  const handleRegularCardTap = useCallback(
    (item: AzkarItem) => {
      if (vanishingIds.has(item.id)) return;
      const cur = todayProgress[item.id] ?? 0;
      if (cur >= item.targetCount) return;
      const nextVal = cur + 1;
      onIncrement(item.id, item.targetCount);
      if (nextVal >= item.targetCount) {
        triggerHaptic('success');
        scheduleVanish(item.id);
      } else {
        triggerHaptic('light');
        setPillPulseTicks((prev) => ({
          ...prev,
          [item.id]: (prev[item.id] ?? 0) + 1,
        }));
      }
    },
    [onIncrement, scheduleVanish, todayProgress, vanishingIds]
  );

  const category = categories.find((c) => c.id === catId) ?? categories[0];

  const completedInCat = category.items.filter(
    (item) => (todayProgress[item.id] ?? 0) >= item.targetCount
  ).length;
  const remainingItems = category.items.filter(
    (item) => (todayProgress[item.id] ?? 0) < item.targetCount || vanishingIds.has(item.id)
  );
  const categoryPct =
    category.items.length > 0
      ? Math.min(100, Math.round((completedInCat / category.items.length) * 100))
      : 0;
  const allCompleted = category.items.length > 0 && remainingItems.length === 0;

  return (
    <div className="cal-screen masjid-screen">
      <header className="cal-topbar">
        <button
          type="button"
          className="cal-circle-btn"
          aria-label="Back to Masjid"
          onClick={() => {
            triggerHaptic('light');
            onBack();
          }}
          style={{ minWidth: 44, minHeight: 44 }}
        >
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <h2 className="cal-topbar-title">الأذكار</h2>
        <button
          type="button"
          className="cal-circle-btn"
          aria-label="Reset category counts"
          onClick={() => {
            triggerHaptic('medium');
            clearVanishing();
            onResetCategory(category.items.map((i) => i.id));
          }}
          style={{ minWidth: 44, minHeight: 44 }}
        >
          <RotateCcw size={16} aria-hidden="true" />
        </button>
      </header>

      {/* Category pills — pinned directly below header so flex column overflow never clips them */}
      <div
        className="masjid-chip-row"
        role="tablist"
        aria-label="Azkar categories"
        dir="rtl"
        style={{
          flexShrink: 0,
          width: '100%',
          maxWidth: '100%',
          boxSizing: 'border-box',
          padding: '10px 16px 12px',
          gap: 8,
          background: 'var(--cal-surface)',
          borderBottom: '1px solid var(--cal-line)',
          alignItems: 'center',
          overflowX: 'auto',
          overflowY: 'hidden',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {categories.map((c) => {
          const doneCount = c.items.filter((i) => (todayProgress[i.id] ?? 0) >= i.targetCount).length;
          const active = c.id === category.id;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`masjid-pill-tab ${active ? 'active' : ''}`}
              onClick={() => {
                triggerHaptic('light');
                setCatId(c.id);
              }}
              style={{
                flexShrink: 0,
                minHeight: 44,
                padding: '8px 14px',
              }}
            >
              <span>{c.titleAr}</span>
              <span className="masjid-pill-count">
                {toArabicDigits(doneCount)}/{toArabicDigits(c.items.length)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="cal-scroll-body">
        <div className="cal-stack" style={{ gap: 8, padding: '0 2px' }} dir="rtl">
          <div className="cal-row-between">
            <div>
              <strong style={{ display: 'block', fontSize: 16, color: 'var(--cal-ink)' }}>
                {category.titleAr}
              </strong>
              <span className="cal-tiny-date">{category.subtitleAr}</span>
            </div>
            <span className="masjid-emerald-badge">
              {toArabicDigits(completedInCat)} / {toArabicDigits(category.items.length)}
            </span>
          </div>

          <div className="cal-bar-track" style={{ width: '100%' }}>
            <div
              className="cal-bar-fill"
              style={{ width: `${categoryPct}%`, background: '#22c55e' }}
            />
          </div>

          <p
            style={{
              margin: 0,
              fontSize: 11.5,
              lineHeight: 1.5,
              color: 'var(--cal-muted)',
              opacity: 0.85,
            }}
          >
            المصدر: كتاب حصن المسلم — الشيخ سعيد بن علي بن وهف القحطاني
          </p>
        </div>

        {allCompleted ? (
          <div
            dir="rtl"
            style={{
              marginTop: 14,
              padding: '28px 20px',
              borderRadius: 16,
              background: 'rgba(34, 197, 94, 0.08)',
              border: '1px solid rgba(74, 222, 128, 0.28)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: 'rgba(34, 197, 94, 0.16)',
                border: '1px solid rgba(74, 222, 128, 0.45)',
                color: '#4ade80',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-hidden="true"
            >
              <Check size={24} />
            </div>
            <strong style={{ fontSize: 16.5, color: 'var(--cal-ink)', lineHeight: 1.6 }}>
              ✓ أتممت {category.titleAr} بحمد الله
            </strong>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                clearVanishing();
                onResetCategory(category.items.map((i) => i.id));
              }}
              style={{
                minHeight: 44,
                minWidth: 120,
                padding: '0 20px',
                borderRadius: 999,
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                color: 'var(--cal-ink)',
                fontSize: 14,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>إعادة</span>
            </button>
          </div>
        ) : (
          <div className="cal-stack" style={{ gap: 10 }}>
            {remainingItems.map((item) => {
              const cur = todayProgress[item.id] ?? 0;
              const isVanishing = vanishingIds.has(item.id);
              if (item.targetCount >= SIBHA_MIN_TARGET) {
                return (
                  <InlineSibhaCard
                    key={item.id}
                    item={item}
                    currentCount={cur}
                    isVanishing={isVanishing}
                    onIncrement={onIncrement}
                    onComplete={scheduleVanish}
                  />
                );
              }
              const displayCount = Math.min(item.targetCount, cur);
              const pct = Math.min(100, Math.round((displayCount / item.targetCount) * 100));
              const pulseTick = pillPulseTicks[item.id] ?? 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  dir="rtl"
                  className={`masjid-azkar-card ${isVanishing ? 'masjid-azkar-vanishing' : ''}`}
                  onClick={() => handleRegularCardTap(item)}
                >
                  <p className="masjid-azkar-text">{cleanDhikrDisplayText(item.textAr)}</p>
                  {item.noteAr && <span className="masjid-azkar-note">{item.noteAr}</span>}
                  <div className="masjid-azkar-foot">
                    <div className="cal-bar-track" style={{ flex: 1 }}>
                      <div
                        className="cal-bar-fill"
                        style={{ width: `${pct}%`, background: '#22c55e' }}
                      />
                    </div>
                    <span
                      key={pulseTick}
                      className={`masjid-count-pill ${
                        isVanishing ? 'done' : pulseTick > 0 ? 'masjid-count-pill-pop' : ''
                      }`}
                    >
                      {isVanishing ? (
                        <Check
                          size={13}
                          strokeWidth={3}
                          className="masjid-azkar-check-pop"
                          aria-hidden="true"
                        />
                      ) : null}
                      <span>
                        {toArabicDigits(displayCount)} / {toArabicDigits(item.targetCount)}
                      </span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};


