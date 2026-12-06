import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, RotateCcw } from 'lucide-react';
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
const BEAD_STEP_PX = 52;
const FLICK_UP_PX = -28;
const WHEEL_COOLDOWN_MS = 135;
const FINISH_CLOSE_MS = 380;
const BEAD_OFFSETS = [-3, -2, -1, 0, 1, 2, 3] as const;

interface PointerSession {
  pointerId: number;
  startY: number;
  lastStepY: number;
  stepped: number;
  moved: boolean;
}

interface SibhaOverlayProps {
  item: AzkarItem;
  currentCount: number;
  onIncrement: (dhikrId: string, target: number) => void;
  onClose: () => void;
}

const SibhaOverlay: React.FC<SibhaOverlayProps> = ({
  item,
  currentCount,
  onIncrement,
  onClose,
}) => {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [pulseCount, setPulseCount] = useState(0);
  const [discreteRollId, setDiscreteRollId] = useState(0);
  const [isFinished, setIsFinished] = useState(currentCount >= item.targetCount);

  const countRef = useRef(currentCount);
  const finishedRef = useRef(currentCount >= item.targetCount);
  const pointerRef = useRef<PointerSession | null>(null);
  const lastWheelAtRef = useRef(0);

  useEffect(() => {
    countRef.current = currentCount;
    if (currentCount >= item.targetCount && !finishedRef.current) {
      finishedRef.current = true;
      setIsFinished(true);
    }
  }, [currentCount, item.targetCount]);

  useEffect(() => {
    if (!isFinished) return;
    const timer = window.setTimeout(() => {
      onClose();
    }, FINISH_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [isFinished, onClose]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const advanceBead = useCallback(
    (discrete: boolean) => {
      if (finishedRef.current || countRef.current >= item.targetCount) return;
      const next = countRef.current + 1;
      countRef.current = next;
      onIncrement(item.id, item.targetCount);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(10);
      }
      setPulseCount((c) => c + 1);
      if (discrete) {
        setDiscreteRollId((id) => id + 1);
      }
      if (next >= item.targetCount) {
        finishedRef.current = true;
        setIsFinished(true);
      }
    },
    [item.id, item.targetCount, onIncrement]
  );

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (finishedRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastStepY: event.clientY,
      stepped: 0,
      moved: false,
    };
    setIsDragging(true);
    setDragY(0);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const session = pointerRef.current;
    if (!session || session.pointerId !== event.pointerId) return;

    if (Math.abs(event.clientY - session.startY) > 6) {
      session.moved = true;
    }

    let dy = event.clientY - session.lastStepY;

    if (dy < 0) {
      while (dy <= -BEAD_STEP_PX && !finishedRef.current && countRef.current < item.targetCount) {
        advanceBead(false);
        session.lastStepY -= BEAD_STEP_PX;
        session.stepped += 1;
        dy = event.clientY - session.lastStepY;
      }
      setDragY(Math.max(-BEAD_STEP_PX, Math.min(0, dy)));
    } else {
      // Gentle downward rubber-band resistance
      setDragY(Math.min(18, dy * 0.22));
    }
  };

  const finishPointer = (event: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const session = pointerRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    pointerRef.current = null;
    setIsDragging(false);
    setDragY(0);

    if (cancelled || finishedRef.current) return;

    const dy = event.clientY - session.lastStepY;
    if (session.stepped === 0 && dy <= FLICK_UP_PX) {
      advanceBead(true);
    } else if (!session.moved) {
      advanceBead(true);
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (finishedRef.current) return;
    if (Math.abs(event.deltaY) < 6) return;
    const now = performance.now();
    if (now - lastWheelAtRef.current < WHEEL_COOLDOWN_MS) return;
    lastWheelAtRef.current = now;
    advanceBead(true);
  };

  const handleTrackKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowUp') {
      event.preventDefault();
      advanceBead(true);
    }
  };

  const displayCount = Math.min(item.targetCount, currentCount);
  const pct = Math.min(100, Math.round((displayCount / item.targetCount) * 100));

  return (
    <div
      className="masjid-sibha-overlay"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="المسبحة التفاعلية"
    >
      <header className="masjid-sibha-topbar">
        <button
          type="button"
          className="masjid-sibha-back-btn"
          onClick={onClose}
          aria-label="العودة إلى الأذكار"
        >
          <span className="masjid-sibha-back-chev" aria-hidden="true">
            ‹
          </span>
          <span>الأذكار</span>
        </button>

        <span className="masjid-sibha-counter-pill" aria-live="polite">
          {toArabicDigits(displayCount)} / {toArabicDigits(item.targetCount)}
        </span>
      </header>

      <div className="masjid-sibha-progress-track" aria-hidden="true">
        <div className="masjid-sibha-progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="masjid-sibha-dhikr-box">
        <p className="masjid-sibha-dhikr-text">{item.textAr}</p>
        {item.noteAr && <span className="masjid-sibha-dhikr-note">{item.noteAr}</span>}
      </div>

      <div
        className={`masjid-sibha-stage ${isDragging ? 'dragging' : ''} ${isFinished ? 'finished' : ''}`}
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
        <div className="masjid-sibha-cord" aria-hidden="true" />
        <div
          key={`ring-${pulseCount}`}
          className={`masjid-sibha-active-ring ${pulseCount > 0 ? 'pulse' : ''}`}
          aria-hidden="true"
        />

        <div
          className={`masjid-sibha-stack ${isDragging ? 'dragging' : ''}`}
          style={{ transform: `translate3d(0, ${dragY}px, 0)` }}
          aria-hidden="true"
        >
          <div
            key={`roll-${discreteRollId}`}
            className={`masjid-sibha-stack-inner ${discreteRollId > 0 && !isDragging ? 'roll' : ''}`}
          >
            {BEAD_OFFSETS.map((offset) => {
              const beadNumber = displayCount + offset;
              const isImam = beadNumber > 0 && beadNumber % 33 === 0;
              const isActive = offset === 0;
              const isPassed = offset < 0;
              const dist = Math.abs(offset);
              return (
                <div key={offset} className="masjid-sibha-slot">
                  <span
                    className={[
                      'masjid-sibha-bead',
                      isImam ? 'imam' : 'regular',
                      isActive ? 'active' : '',
                      isPassed ? 'passed' : '',
                      `dist-${dist}`,
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {isFinished && (
          <div className="masjid-sibha-done-banner" role="status" aria-live="assertive">
            <span className="masjid-sibha-done-check" aria-hidden="true">
              <Check size={20} />
            </span>
            <span>✓ تم بحمد الله</span>
          </div>
        )}
      </div>

      <p className={`masjid-sibha-hint ${displayCount > 0 || isFinished ? 'faded' : ''}`}>
        اسحب للأعلى للتسبيح
      </p>
    </div>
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
  const [activeSibhaId, setActiveSibhaId] = useState<string | null>(null);
  const handleCloseSibha = useCallback(() => setActiveSibhaId(null), []);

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

  const category = categories.find((c) => c.id === catId) ?? categories[0];

  const activeSibhaItem = activeSibhaId
    ? categories.flatMap((c) => c.items).find((item) => item.id === activeSibhaId) ?? null
    : null;

  const completedInCat = category.items.filter(
    (item) => (todayProgress[item.id] ?? 0) >= item.targetCount
  ).length;
  const remainingItems = category.items.filter(
    (item) => (todayProgress[item.id] ?? 0) < item.targetCount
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
          onClick={onBack}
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
            setActiveSibhaId(null);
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
                setActiveSibhaId(null);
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
              onClick={() => onResetCategory(category.items.map((i) => i.id))}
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
              const pct = Math.min(100, Math.round((cur / item.targetCount) * 100));
              const isSibha = item.targetCount >= SIBHA_MIN_TARGET;
              return (
                <button
                  key={item.id}
                  type="button"
                  dir="rtl"
                  className={`masjid-azkar-card ${isSibha ? 'has-sibha' : ''}`}
                  onClick={() => {
                    if (isSibha) {
                      setActiveSibhaId(item.id);
                    } else {
                      onIncrement(item.id, item.targetCount);
                    }
                  }}
                >
                  <p className="masjid-azkar-text">{item.textAr}</p>
                  {item.noteAr && <span className="masjid-azkar-note">{item.noteAr}</span>}
                  <div className="masjid-azkar-foot">
                    <div className="cal-bar-track" style={{ flex: 1 }}>
                      <div
                        className="cal-bar-fill"
                        style={{ width: `${pct}%`, background: '#22c55e' }}
                      />
                    </div>
                    {isSibha && (
                      <span className="masjid-sibha-chip" aria-label="فتح المسبحة">
                        <span className="masjid-sibha-mini-beads" aria-hidden="true">
                          <span className="masjid-sibha-mini-dot" />
                          <span className="masjid-sibha-mini-dot center" />
                          <span className="masjid-sibha-mini-dot" />
                        </span>
                        <span>مسبحة</span>
                      </span>
                    )}
                    <span className="masjid-count-pill">
                      <span>
                        {toArabicDigits(cur)} / {toArabicDigits(item.targetCount)}
                      </span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {activeSibhaItem && (
        <SibhaOverlay
          key={activeSibhaItem.id}
          item={activeSibhaItem}
          currentCount={todayProgress[activeSibhaItem.id] ?? 0}
          onIncrement={onIncrement}
          onClose={handleCloseSibha}
        />
      )}
    </div>
  );
};

