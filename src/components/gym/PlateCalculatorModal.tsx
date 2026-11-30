import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';

interface PlateCalculatorModalProps {
  initialWeightKg?: number;
  onClose: () => void;
}

const METRIC_PLATES: Array<{ kg: number; color: string; heightPx: number }> = [
  { kg: 25, color: '#d94848', heightPx: 64 },
  { kg: 20, color: '#3b82d6', heightPx: 60 },
  { kg: 15, color: '#d4a63a', heightPx: 54 },
  { kg: 10, color: '#3ea367', heightPx: 48 },
  { kg: 5, color: '#d8dde6', heightPx: 40 },
  { kg: 2.5, color: '#586272', heightPx: 34 },
  { kg: 1.25, color: '#8f98a8', heightPx: 28 },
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
    <div className="gym-submodal-backdrop" role="dialog" aria-modal="true" aria-label="Barbell plate calculator">
      <div className="gym-submodal-card">
        <div className="row-between">
          <div>
            <strong style={{ fontSize: 'var(--text-base)' }}>Barbell Plate Calculator</strong>
            <div className="meta-row">Metric plates per side (kg)</div>
          </div>
          <button type="button" className="sheet-close-btn" aria-label="Close plate calculator" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="panel-stack" style={{ gap: 10, marginTop: 8 }}>
          <label className="field-group">
            <span className="field-label">Target Weight (kg)</span>
            <input
              type="number"
              step="1.25"
              className="input mono"
              value={targetDraft}
              onChange={(e) => setTargetDraft(e.target.value)}
            />
          </label>
          <div className="field-group">
            <span className="field-label">Barbell (kg)</span>
            <div className="row" style={{ gap: 6 }}>
              {[20, 15, 10].map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={barKg === w}
                  className={`btn btn-sm ${barKg === w ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ flex: 1 }}
                  onClick={() => setBarKg(w)}
                >
                  {w} kg
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Visual Metric Barbell Sleeve */}
        <div className="barbell-visual" aria-label={`Loaded ${result.loadedTotal} kilograms`}>
          <div className="barbell-shaft" />
          <div className="barbell-collar" />
          <div className="barbell-plates">
            {result.perSide.length === 0 ? (
              <span className="meta-row" style={{ marginLeft: 10 }}>Empty bar ({barKg} kg)</span>
            ) : (
              result.perSide.map((p, idx) => (
                <div
                  key={`${p.kg}-${idx}`}
                  className="barbell-plate"
                  style={{ height: p.heightPx, backgroundColor: p.color }}
                  title={`${p.kg} kg`}
                >
                  <span>{p.kg}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="row-between" style={{ marginTop: 8 }}>
          <span className="meta-row">Load per side</span>
          <strong className="mono" style={{ color: 'var(--b-accent-text)' }}>
            {result.loadedTotal} kg total
          </strong>
        </div>

        {groupedCounts.length > 0 && (
          <div className="row-wrap" style={{ marginTop: 8 }}>
            {groupedCounts.map(([kg, count]) => (
              <span key={kg} className="tag accent mono">
                {count} × {kg} kg
              </span>
            ))}
          </div>
        )}
        {result.remainder > 0.05 && (
          <div className="meta-row" style={{ marginTop: 6, color: 'var(--semantic-warn)' }}>
            Nearest loadable with 1.25 kg plates: {result.loadedTotal} kg ({result.remainder} kg short)
          </div>
        )}
      </div>
    </div>
  );
};
