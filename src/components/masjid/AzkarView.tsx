import React, { useState } from 'react';
import { ArrowLeft, Check, RotateCcw } from 'lucide-react';
import { AZKAR_CATEGORIES, toArabicDigits, type AzkarCategory } from '../../services/masjidApi';

interface AzkarViewProps {
  todayProgress: Record<string, number>;
  onIncrement: (dhikrId: string, target: number) => void;
  onResetCategory: (ids: string[]) => void;
  onBack: () => void;
}

export const AzkarView: React.FC<AzkarViewProps> = ({
  todayProgress,
  onIncrement,
  onResetCategory,
  onBack,
}) => {
  const [catId, setCatId] = useState<AzkarCategory['id']>('morning');
  const category = AZKAR_CATEGORIES.find((c) => c.id === catId) ?? AZKAR_CATEGORIES[0];

  const completedInCat = category.items.filter(
    (item) => (todayProgress[item.id] ?? 0) >= item.targetCount
  ).length;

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
          onClick={() => onResetCategory(category.items.map((i) => i.id))}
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
        {AZKAR_CATEGORIES.map((c) => {
          const doneCount = c.items.filter((i) => (todayProgress[i.id] ?? 0) >= i.targetCount).length;
          const active = c.id === catId;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`masjid-pill-tab ${active ? 'active' : ''}`}
              onClick={() => setCatId(c.id)}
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

        <div className="cal-row-between" dir="rtl" style={{ padding: '0 2px' }}>
          <div>
            <strong style={{ display: 'block', fontSize: 16, color: 'var(--cal-ink)' }}>{category.titleAr}</strong>
            <span className="cal-tiny-date">{category.subtitleAr}</span>
          </div>
          <span className="masjid-emerald-badge">
            {toArabicDigits(completedInCat)} / {toArabicDigits(category.items.length)}
          </span>
        </div>

        <div className="cal-stack" style={{ gap: 10 }}>
          {category.items.map((item) => {
            const cur = todayProgress[item.id] ?? 0;
            const done = cur >= item.targetCount;
            const pct = Math.min(100, Math.round((cur / item.targetCount) * 100));
            return (
              <button
                key={item.id}
                type="button"
                dir="rtl"
                className={`masjid-azkar-card ${done ? 'done' : ''}`}
                onClick={() => {
                  if (!done) onIncrement(item.id, item.targetCount);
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
                  <span className={`masjid-count-pill ${done ? 'done' : ''}`}>
                    {done ? (
                      <>
                        <Check size={14} aria-hidden="true" />
                        <span>تم</span>
                      </>
                    ) : (
                      <span>
                        {toArabicDigits(cur)} / {toArabicDigits(item.targetCount)}
                      </span>
                    )}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
