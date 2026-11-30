import React, { useMemo, useState } from 'react';
import { LineChart, Plus, Search, Trash2, X } from 'lucide-react';
import { estimate1RM } from '../../data/muscleAnatomy';
import type {
  PhoenixState,
  ProgressChartCategory,
  ProgressChartPin,
} from '../../types/phoenix';
import { newId } from '../../utils/safety';

interface ProgressChartsViewProps {
  state: PhoenixState;
  onAddPin: (pin: ProgressChartPin) => void;
  onRemovePin: (id: string) => void;
  onCloseBuilding?: () => void;
}

type RangeKey = '1M' | '3M' | 'ALL';

const CATEGORIES: Array<{ id: ProgressChartCategory; label: string; emptyLabel: string }> = [
  { id: 'exercises', label: 'Exercises', emptyLabel: 'exercise' },
  { id: 'cardio', label: 'Cardio', emptyLabel: 'cardio' },
  { id: 'nutrition', label: 'Nutrition', emptyLabel: 'nutrition' },
  { id: 'body-stats', label: 'Body Stats', emptyLabel: 'body stat' },
  { id: 'habits', label: 'Habits', emptyLabel: 'habit' },
];

interface DataPoint {
  date: string;
  value: number;
}

interface MetricOption {
  metricKey: string;
  label: string;
  unit: string;
  lastLogged?: string;
}

function filterByRange(points: DataPoint[], range: RangeKey): DataPoint[] {
  if (range === 'ALL' || points.length === 0) return points;
  const days = range === '1M' ? 30 : 90;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  return points.filter((p) => p.date >= cutoffStr);
}

function getSeriesForPin(
  state: PhoenixState,
  category: ProgressChartCategory,
  metricKey: string
): { points: DataPoint[]; unit: string; subtitle: string } {
  if (category === 'exercises') {
    const key = metricKey.trim().toLowerCase();
    const byDate = new Map<string, number>();
    for (const w of state.workouts) {
      for (const ex of w.exercises) {
        if (ex.name.trim().toLowerCase() !== key) continue;
        let best = 0;
        for (const s of ex.sets) {
          const rm = estimate1RM(s.weightKg, s.reps);
          if (rm > best) best = rm;
        }
        if (best > 0) {
          byDate.set(w.date, Math.max(byDate.get(w.date) ?? 0, best));
        }
      }
    }
    const points = Array.from(byDate.entries())
      .map(([date, value]) => ({ date, value }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return { points, unit: 'kg', subtitle: 'Estimated 1RM (kg)' };
  }

  if (category === 'cardio') {
    const key = metricKey.trim().toLowerCase();
    const byDate = new Map<string, number>();
    for (const c of state.cardioEntries) {
      if (c.activity.trim().toLowerCase() !== key) continue;
      const mins = Number((c.durationSeconds / 60).toFixed(1));
      byDate.set(c.date, Number(((byDate.get(c.date) ?? 0) + mins).toFixed(1)));
    }
    const points = Array.from(byDate.entries())
      .map(([date, value]) => ({ date, value }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return { points, unit: 'min', subtitle: 'Duration (min)' };
  }

  if (category === 'nutrition') {
    const byDate = new Map<string, number>();
    for (const f of state.foodEntries) {
      const add =
        metricKey === 'calories'
          ? f.calories
          : metricKey === 'protein'
            ? f.protein
            : metricKey === 'carbs'
              ? f.carbs
              : f.fat;
      byDate.set(f.date, Math.round((byDate.get(f.date) ?? 0) + add));
    }
    const points = Array.from(byDate.entries())
      .map(([date, value]) => ({ date, value }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const unit = metricKey === 'calories' ? 'kcal' : 'g';
    return { points, unit, subtitle: `Daily ${metricKey}` };
  }

  if (category === 'body-stats') {
    const points: DataPoint[] = [];
    for (const m of state.measurements) {
      const val =
        metricKey === 'weightKg'
          ? m.weightKg
          : metricKey === 'bodyFatPct'
            ? m.bodyFatPct
            : m.waistCm;
      if (typeof val === 'number' && val > 0) {
        points.push({ date: m.date, value: val });
      }
    }
    points.sort((a, b) => a.date.localeCompare(b.date));
    const unit = metricKey === 'weightKg' ? 'kg' : metricKey === 'bodyFatPct' ? '%' : 'cm';
    return { points, unit, subtitle: 'Synced via Eufy / Apple Health' };
  }

  const points = Object.entries(state.dailySteps)
    .filter(([, v]) => v > 0)
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { points, unit: 'steps', subtitle: 'Synced via Casio / Apple Health' };
}

const CaliberChartCard: React.FC<{
  pin: ProgressChartPin;
  state: PhoenixState;
  range: RangeKey;
  onRemove: () => void;
}> = ({ pin, state, range, onRemove }) => {
  const { points: allPoints, unit, subtitle } = useMemo(
    () => getSeriesForPin(state, pin.category, pin.metricKey),
    [state, pin.category, pin.metricKey]
  );
  const points = useMemo(() => filterByRange(allPoints, range), [allPoints, range]);

  const latest = points[points.length - 1];
  const first = points[0];
  const delta = latest && first && points.length > 1 ? Number((latest.value - first.value).toFixed(1)) : null;

  const w = 320;
  const h = 114;
  const padX = 12;
  const padY = 14;

  const { linePath, areaPath, coords } = useMemo(() => {
    if (points.length === 0) return { linePath: '', areaPath: '', coords: [] as Array<{ x: number; y: number; p: DataPoint }> };
    const vals = points.map((p) => p.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;

    const pts = points.map((p, idx) => {
      const x = points.length === 1 ? w / 2 : padX + (idx / (points.length - 1)) * (w - padX * 2);
      const y = h - padY - ((p.value - min) / span) * (h - padY * 2);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), p };
    });

    const line = pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
    const area =
      pts.length > 1
        ? `${line} L ${pts[pts.length - 1].x} ${h - 4} L ${pts[0].x} ${h - 4} Z`
        : '';

    return { linePath: line, areaPath: area, coords: pts };
  }, [points]);

  return (
    <div className="cal-card">
      <div className="cal-row-between">
        <div>
          <h3 className="cal-card-title">{pin.label}</h3>
          <p className="cal-card-sub">{subtitle}</p>
        </div>
        <button
          type="button"
          className="cal-icon-quiet"
          aria-label={`Remove ${pin.label} chart`}
          onClick={onRemove}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>

      {latest ? (
        <>
          <div className="cal-row-between" style={{ alignItems: 'baseline' }}>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--cal-ink)', letterSpacing: '-0.02em' }}>
              {latest.value.toLocaleString()}{' '}
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--cal-muted)' }}>{unit}</span>
            </div>
            {delta !== null && (
              <span
                className="cal-soft-pill"
                style={{
                  background: delta >= 0 ? 'rgba(40, 194, 115, 0.16)' : 'rgba(244, 67, 72, 0.16)',
                  color: delta >= 0 ? '#4ade80' : '#ff6b70',
                }}
              >
                {delta > 0 ? `+${delta}` : delta} {unit}
              </span>
            )}
          </div>

          <svg viewBox={`0 0 ${w} ${h}`} className="cal-chart-svg" role="img" aria-label={`${pin.label} progress trend`}>
            <line x1={padX} y1={padY} x2={w - padX} y2={padY} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
            <line x1={padX} y1={h / 2} x2={w - padX} y2={h / 2} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
            <line x1={padX} y1={h - padY} x2={w - padX} y2={h - padY} stroke="rgba(255,255,255,0.12)" />
            {areaPath && <path d={areaPath} fill="rgba(94, 160, 255, 0.16)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#5ea0ff"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {coords.map((pt, i) => (
              <circle
                key={`${pt.p.date}-${i}`}
                cx={pt.x}
                cy={pt.y}
                r={coords.length === 1 ? 5 : 3.5}
                fill="#141824"
                stroke="#5ea0ff"
                strokeWidth="2.4"
              >
                <title>{`${pt.p.date}: ${pt.p.value} ${unit}`}</title>
              </circle>
            ))}
          </svg>

          <div className="cal-row-between cal-tiny-date">
            <span>{points[0]?.date}</span>
            <span>{latest.date}</span>
          </div>
        </>
      ) : (
        <p className="cal-muted-text" style={{ padding: '12px 0' }}>
          No data logged in this range yet.
        </p>
      )}
    </div>
  );
};

export const ProgressChartsView: React.FC<ProgressChartsViewProps> = ({
  state,
  onAddPin,
  onRemovePin,
  onCloseBuilding,
}) => {
  const [category, setCategory] = useState<ProgressChartCategory>('exercises');
  const [range, setRange] = useState<RangeKey>('3M');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const categoryMeta = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0];
  const categoryPins = useMemo(
    () => state.pinnedCharts.filter((p) => p.category === category),
    [state.pinnedCharts, category]
  );

  const availableOptions = useMemo<MetricOption[]>(() => {
    if (category === 'exercises') {
      const seen = new Map<string, { label: string; lastDate?: string }>();
      for (const w of state.workouts) {
        for (const ex of w.exercises) {
          const k = ex.name.trim().toLowerCase();
          if (!k) continue;
          const prev = seen.get(k);
          if (!prev || (prev.lastDate ?? '') < w.date) {
            seen.set(k, { label: ex.name.trim(), lastDate: w.date });
          }
        }
      }
      for (const p of state.gymPlans) {
        for (const wo of p.workouts) {
          for (const ex of wo.exercises) {
            const k = ex.name.trim().toLowerCase();
            if (k && !seen.has(k)) {
              seen.set(k, { label: ex.name.trim() });
            }
          }
        }
      }
      return Array.from(seen.values())
        .map((v) => ({
          metricKey: v.label,
          label: v.label,
          unit: 'kg',
          lastLogged: v.lastDate,
        }))
        .sort((a, b) => (b.lastLogged ?? '').localeCompare(a.lastLogged ?? '') || a.label.localeCompare(b.label));
    }

    if (category === 'cardio') {
      const defaults = ['Walking', 'Running', 'Cycling', 'Boxing', 'HIIT'];
      const map = new Map<string, string | undefined>(defaults.map((d) => [d, undefined]));
      for (const c of state.cardioEntries) {
        const cur = map.get(c.activity);
        if (!cur || cur < c.date) map.set(c.activity, c.date);
      }
      return Array.from(map.entries()).map(([label, lastLogged]) => ({
        metricKey: label,
        label,
        unit: 'min',
        lastLogged,
      }));
    }

    if (category === 'nutrition') {
      const lastDate = state.foodEntries
        .map((f) => f.date)
        .sort()
        .at(-1);
      return [
        { metricKey: 'protein', label: 'Protein', unit: 'g', lastLogged: lastDate },
        { metricKey: 'calories', label: 'Calories', unit: 'kcal', lastLogged: lastDate },
        { metricKey: 'carbs', label: 'Carbs', unit: 'g', lastLogged: lastDate },
        { metricKey: 'fat', label: 'Fat', unit: 'g', lastLogged: lastDate },
      ];
    }

    if (category === 'body-stats') {
      const sorted = [...state.measurements].sort((a, b) => b.date.localeCompare(a.date));
      return [
        {
          metricKey: 'weightKg',
          label: 'Body Weight (kg)',
          unit: 'kg',
          lastLogged: sorted.find((m) => m.weightKg !== undefined)?.date,
        },
        {
          metricKey: 'bodyFatPct',
          label: 'Body Fat (%)',
          unit: '%',
          lastLogged: sorted.find((m) => m.bodyFatPct !== undefined)?.date,
        },
        {
          metricKey: 'waistCm',
          label: 'Waist (cm)',
          unit: 'cm',
          lastLogged: sorted.find((m) => m.waistCm !== undefined)?.date,
        },
      ];
    }

    const lastStepDate = Object.entries(state.dailySteps)
      .filter(([, v]) => v > 0)
      .map(([d]) => d)
      .sort()
      .at(-1);
    return [{ metricKey: 'steps', label: 'Daily Steps', unit: 'steps', lastLogged: lastStepDate }];
  }, [category, state.workouts, state.gymPlans, state.cardioEntries, state.foodEntries, state.measurements, state.dailySteps]);

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return availableOptions;
    return availableOptions.filter((o) => o.label.toLowerCase().includes(q));
  }, [availableOptions, searchQuery]);

  const handleSelectOption = (opt: MetricOption) => {
    const exists = state.pinnedCharts.some(
      (p) => p.category === category && p.metricKey.toLowerCase() === opt.metricKey.toLowerCase()
    );
    if (!exists) {
      onAddPin({
        id: newId('chart'),
        category,
        metricKey: opt.metricKey,
        label: opt.label,
      });
    }
    setPickerOpen(false);
    setSearchQuery('');
  };

  return (
    <div className="cal-screen">
      {/* Caliber White Progress Header (IMG_3188) */}
      <header className="cal-topbar">
        {onCloseBuilding ? (
          <button
            type="button"
            className="cal-circle-btn"
            aria-label="Return to 3D city"
            onClick={onCloseBuilding}
          >
            <X size={17} aria-hidden="true" />
          </button>
        ) : (
          <span style={{ width: 38 }} aria-hidden="true" />
        )}
        <h2 className="cal-topbar-title">Progress</h2>
        <button
          type="button"
          className="cal-circle-btn"
          aria-label="Add progress chart"
          onClick={() => setPickerOpen(true)}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      </header>

      {/* Scrollable Crimson-Underline Category Bar (IMG_3188) */}
      <div className="cal-underline-tabs scrollable" role="tablist" aria-label="Progress categories">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={category === c.id}
            className={`cal-underline-tab ${category === c.id ? 'active' : ''}`}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="cal-scroll-body">
        {categoryPins.length > 0 && (
          <div className="cal-row-between">
            <span className="cal-section-eyebrow" style={{ margin: 0 }}>
              Charts ({categoryPins.length})
            </span>
            <div className="cal-range-pills">
              {(['1M', '3M', 'ALL'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`cal-range-pill ${range === r ? 'active' : ''}`}
                  onClick={() => setRange(r)}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Exact Caliber Empty State Card (IMG_3188) */}
        {categoryPins.length === 0 ? (
          <div className="cal-card cal-empty-card">
            <div className="cal-empty-icon-ring" aria-hidden="true">
              <LineChart size={22} />
            </div>
            <p className="cal-muted-text" style={{ margin: 0 }}>
              You haven&apos;t added any {categoryMeta.emptyLabel} charts yet.
            </p>
            <button
              type="button"
              className="cal-blue-btn"
              style={{ minWidth: 184, marginTop: 6 }}
              onClick={() => setPickerOpen(true)}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Add Chart</span>
            </button>
          </div>
        ) : (
          categoryPins.map((pin) => (
            <CaliberChartCard
              key={pin.id}
              pin={pin}
              state={state}
              range={range}
              onRemove={() => onRemovePin(pin.id)}
            />
          ))
        )}
      </div>

      {/* Add Chart Modal */}
      {pickerOpen && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Add progress chart"
          onClick={() => setPickerOpen(false)}
        >
          <div className="cal-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <h3 className="cal-card-title">Add {categoryMeta.label} Chart</h3>
              <button
                type="button"
                className="cal-circle-btn"
                aria-label="Close chart picker"
                onClick={() => setPickerOpen(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {category === 'exercises' && (
              <div className="cal-search-wrap">
                <Search size={16} aria-hidden="true" className="cal-search-icon" />
                <input
                  className="cal-input"
                  style={{ paddingLeft: 38 }}
                  placeholder="Search your exercises…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            )}

            {filteredOptions.length === 0 ? (
              <p className="cal-muted-text" style={{ textAlign: 'center', padding: '18px 0' }}>
                {category === 'exercises'
                  ? 'Create a workout plan or log an exercise first, then pin it here.'
                  : 'No matching metrics found.'}
              </p>
            ) : (
              <div className="cal-hairline-list" style={{ maxHeight: 300, overflowY: 'auto' }}>
                {filteredOptions.map((opt) => {
                  const alreadyPinned = state.pinnedCharts.some(
                    (p) => p.category === category && p.metricKey.toLowerCase() === opt.metricKey.toLowerCase()
                  );
                  return (
                    <button
                      key={opt.metricKey}
                      type="button"
                      className="cal-hairline-btn"
                      disabled={alreadyPinned}
                      onClick={() => handleSelectOption(opt)}
                    >
                      <div style={{ textAlign: 'left' }}>
                        <strong style={{ display: 'block', fontSize: 15, color: 'var(--cal-ink)' }}>{opt.label}</strong>
                        <span className="cal-tiny-date">
                          {opt.lastLogged ? `Last logged: ${opt.lastLogged}` : 'Not logged yet'}
                        </span>
                      </div>
                      <span className="cal-soft-pill" style={{ color: alreadyPinned ? '#7d8aa8' : '#5ea0ff' }}>
                        {alreadyPinned ? 'Added' : '+ Add'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
