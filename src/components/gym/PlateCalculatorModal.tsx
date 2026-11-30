import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';

interface PlateCalculatorModalProps {
  initialWeightKg?: number;
  onClose: () => void;
}

const METRIC_PLATES: Array<{ kg: number; color: string; heightPx: number }> = [
  { kg: 25, color: '#eb4348', heightPx: 64 },
  { kg: 20, color: '#2f6fed', heightPx: 58 },
  { kg: 15, color: '#eab938', heightPx: 52 },
  { kg: 10, color: '#2eb872', heightPx: 46 },
  { kg: 5, color: '#cbd4e4', heightPx: 40 },
  { kg: 2.5, color: '#6b7896', heightPx: 34 },
  { kg: 1.25, color: '#9aa6bf', heightPx: 28 },
];

export const PlateCalculatorModal: React.FC<PlateCalculatorModalProps> = ({
  initialWeightKg = 60,
  onClose,
}) => {
  const [targetDraft, setTargetDraft] = useState(String(initialWeightKg > 0 ? initialWeightKg : 60));
  const [barKg, setBarKg] = useState<number>(20);

  const targetKg = parseFloat(targetDraft) || 0;

  const result = useMemo(() => {
    const perSideRaw = Math.max(0, (targetKg - barKg) / 2);
    let rem = perSideRaw;
    const perSide: Array<{ kg: number; color: string; heightPx: number }> = [];
    for (const plate of METRIC_PLATES) {
      while (rem >= plate.kg - 0.001 && perSide.length < 14) {
        perSide.push(plate);
        rem -= plate.kg;
      }
    }
    const loadedTotal = Number((barKg + perSide.reduce((s, p) => s + p.kg, 0) * 2).toFixed(2));
    return { perSide, loadedTotal, remainder: Number((rem * 2).toFixed(2)) };
  }, [targetKg, barKg]);

  const groupedCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of result.perSide) {
      counts.set(p.kg, (counts.get(p.kg) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [result.perSide]);

  return (
    <div
      className="cal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Barbell plate calculator"
      onClick={onClose}
    >
      <div className="cal-modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="cal-sheet-grabber" aria-hidden="true" />
        <div className="cal-row-between">
          <div>
            <h3 className="cal-card-title">Barbell Plate Calculator</h3>
            <p className="cal-card-sub">Metric plates per side (kg)</p>
          </div>
          <button
            type="button"
            className="cal-circle-btn"
            aria-label="Close plate calculator"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="cal-stack" style={{ gap: 12 }}>
          <label className="cal-field">
            <span className="cal-field-label">Target Weight (kg)</span>
            <input
              type="number"
              step="1.25"
              className="cal-input"
              value={targetDraft}
              onChange={(e) => setTargetDraft(e.target.value)}
            />
          </label>
          <div className="cal-field">
            <span className="cal-field-label">Barbell (kg)</span>
            <div className="cal-seg-row">
              {[20, 15, 10].map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={barKg === w}
                  className={`cal-seg-btn ${barKg === w ? 'active' : ''}`}
                  onClick={() => setBarKg(w)}
                >
                  {w} kg
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Visual Metric Barbell Sleeve */}
        <div className="cal-barbell-stage" aria-label={`Loaded ${result.loadedTotal} kilograms`}>
          <div className="cal-barbell-shaft" />
          <div className="cal-barbell-collar" />
          <div className="cal-barbell-plates">
            {result.perSide.length === 0 ? (
              <span className="cal-muted-text" style={{ marginLeft: 10 }}>
                Empty bar ({barKg} kg)
              </span>
            ) : (
              result.perSide.map((p, idx) => (
                <div
                  key={`${p.kg}-${idx}`}
                  className="cal-barbell-plate"
                  style={{ height: p.heightPx, backgroundColor: p.color }}
                  title={`${p.kg} kg`}
                >
                  <span>{p.kg}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="cal-row-between">
          <span className="cal-muted-text">Load per side</span>
          <strong style={{ color: '#5ea0ff', fontSize: 16 }}>{result.loadedTotal} kg total</strong>
        </div>

        {groupedCounts.length > 0 && (
          <div className="cal-chip-wrap">
            {groupedCounts.map(([kg, count]) => (
              <span key={kg} className="cal-soft-pill">
                {count} × {kg} kg
              </span>
            ))}
          </div>
        )}
        {result.remainder > 0.05 && (
          <div className="cal-card-sub" style={{ color: '#d97706' }}>
            Nearest loadable with 1.25 kg plates: {result.loadedTotal} kg ({result.remainder} kg short)
          </div>
        )}
      </div>
    </div>
  );
};
