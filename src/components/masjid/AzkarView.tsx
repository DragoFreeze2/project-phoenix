import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, RotateCcw } from 'lucide-react';
import {
  AZKAR_CATEGORIES,
  fetchHisnAzkarCategories,
  toArabicDigits,
  type AzkarCategory,
} from '../../services/masjidApi';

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
  const [categories, setCategories] = useState<AzkarCategory[]>(AZKAR_CATEGORIES);
  const [catId, setCatId] = useState<string>('morning');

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
              return (
                <button
                  key={item.id}
                  type="button"
                  dir="rtl"
                  className="masjid-azkar-card"
                  onClick={() => onIncrement(item.id, item.targetCount)}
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
    </div>
  );
};
