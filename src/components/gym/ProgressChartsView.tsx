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
}

type RangeKey = '1M' | '3M' | 'ALL';

const CATEGORIES: Array<{ id: ProgressChartCategory; label: string }> = [
  { id: 'exercises', label: 'Exercises' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'nutrition', label: 'Nutrition' },
  { id: 'body-stats', label: 'Body Stats' },
  { id: 'habits', label: 'Habits' },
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

  // habits (Steps)
  const points = Object.entries(state.dailySteps)
    .filter(([, v]) => v > 0)
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { points, unit: 'steps', subtitle: 'Synced via Casio / Apple Health' };
}

const SparkChartCard: React.FC<{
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
  const h = 112;
  const padX = 12;
  const padY = 14;

  const { linePath, areaPath, coords } = useMemo(() => {
    if (points.length === 0) return { linePath: '', areaPath: '', coords: [] as Array<{ x: number; y: number; p: DataPoint }> };
    const vals = points.map((p) => p.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;

    const pts = points.map((p, idx) => {
      const x =
        points.length === 1
          ? w / 2
          : padX + (idx / (points.length - 1)) * (w - padX * 2);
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
    <div className="panel-section">
      <div className="row-between">
        <div>
          <strong style={{ fontSize: 'var(--text-base)' }}>{pin.label}</strong>
          <div className="meta-row" style={{ marginTop: 2 }}>{subtitle}</div>
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ minWidth: 36, minHeight: 36, padding: 6 }}
          aria-label={`Remove ${pin.label} chart`}
          onClick={onRemove}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>

      {latest ? (
        <>
          <div className="row-between" style={{ alignItems: 'baseline' }}>
            <div className="mono" style={{ fontSize: 'var(--text-xl)', fontWeight: 700 }}>
              {latest.value.toLocaleString()} <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>{unit}</span>
            </div>
            {delta !== null && (
              <span
                className="tag mono"
                style={{
                  color: delta >= 0 ? 'var(--semantic-ok-text)' : 'var(--semantic-danger-text)',
                }}
              >
                {delta > 0 ? `+${delta}` : delta} {unit}
              </span>
            )}
          </div>

          <svg viewBox={`0 0 ${w} ${h}`} className="chart-svg" role="img" aria-label={`${pin.label} progress trend`}>
            <line x1={padX} y1={padY} x2={w - padX} y2={padY} stroke="var(--line-subtle)" strokeDasharray="3 4" />
            <line x1={padX} y1={h / 2} x2={w - padX} y2={h / 2} stroke="var(--line-subtle)" strokeDasharray="3 4" />
            <line x1={padX} y1={h - padY} x2={w - padX} y2={h - padY} stroke="var(--line-subtle)" />
            {areaPath && <path d={areaPath} fill="var(--b-accent-soft)" opacity="0.55" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="var(--b-accent)"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {coords.map((pt, i) => (
              <circle
                key={`${pt.p.date}-${i}`}
                cx={pt.x}
                cy={pt.y}
                r={coords.length === 1 ? 5 : 3.2}
                fill="var(--bg-surface)"
                stroke="var(--b-accent)"
                strokeWidth="2"
              >
                <title>{`${pt.p.date}: ${pt.p.value} ${unit}`}</title>
              </circle>
            ))}
          </svg>

          <div className="row-between mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
            <span>{points[0]?.date}</span>
            <span>{latest.date}</span>
          </div>
        </>
      ) : (
        <div className="meta-row" style={{ padding: '12px 0' }}>
          No data logged in this range yet.
        </div>
      )}
    </div>
  );
};

export const ProgressChartsView: React.FC<ProgressChartsViewProps> = ({
  state,
  onAddPin,
  onRemovePin,
}) => {
  const [category, setCategory] = useState<ProgressChartCategory>('exercises');
  const [range, setRange] = useState<RangeKey>('3M');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const categoryPins = useMemo(
    () => state.pinnedCharts.filter((p) => p.category === category),
    [state.pinnedCharts, category]
  );

  // Build available metrics for the active category with "Last logged: YYYY-MM-DD"
  const availableOptions = useMemo<MetricOption[]>(() => {
    if (category === 'exercises') {
      const seen = new Map<string, { label: string; lastDate?: string }>();
      // From logged workouts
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
      // Also include exercises from the user's custom plans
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

    // habits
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
    <div className="panel-stack">
      {/* Category Sub-Tabs: Exercises | Cardio | Nutrition | Body Stats | Habits */}
      <div className="row-between" style={{ gap: 8 }}>
        <div className="tab-bar" role="tablist" aria-label="Progress categories" style={{ flex: 1 }}>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={category === c.id}
              className={`tab-btn ${category === c.id ? 'active' : ''}`}
              onClick={() => setCategory(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ minWidth: 44, minHeight: 44, padding: 0, flexShrink: 0 }}
          aria-label="Add progress chart"
          onClick={() => setPickerOpen(true)}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Timeframe selector when charts exist */}
      {categoryPins.length > 0 && (
        <div className="row-between">
          <span className="section-label" style={{ margin: 0 }}>
            Pinned Charts ({categoryPins.length})
          </span>
          <div className="row" style={{ gap: 4 }}>
            {(['1M', '3M', 'ALL'] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`btn btn-sm ${range === r ? 'btn-primary' : 'btn-ghost'}`}
                style={{ minHeight: 32, padding: '4px 10px' }}
                onClick={() => setRange(r)}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Pinned Charts or Clean Empty State */}
      {categoryPins.length === 0 ? (
        <div className="empty-state">
          <LineChart size={30} style={{ color: 'var(--ink-muted)' }} aria-hidden="true" />
          <strong style={{ color: 'var(--ink-primary)' }}>No {CATEGORIES.find((c) => c.id === category)?.label} Charts</strong>
          <span>Pin the metrics you care about to track real progression over time.</span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ marginTop: 6 }}
            onClick={() => setPickerOpen(true)}
          >
            <Plus size={15} aria-hidden="true" />
            <span>Add Chart</span>
          </button>
        </div>
      ) : (
        categoryPins.map((pin) => (
          <SparkChartCard
            key={pin.id}
            pin={pin}
            state={state}
            range={range}
            onRemove={() => onRemovePin(pin.id)}
          />
        ))
      )}

      {/* Add Chart Picker Modal */}
      {pickerOpen && (
        <div
          className="gym-submodal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Add progress chart"
          onClick={() => setPickerOpen(false)}
        >
          <div className="gym-submodal-card" onClick={(e) => e.stopPropagation()}>
            <div className="row-between">
              <strong style={{ fontSize: 'var(--text-base)' }}>
                Add {CATEGORIES.find((c) => c.id === category)?.label} Chart
              </strong>
              <button
                type="button"
                className="sheet-close-btn"
                aria-label="Close chart picker"
                onClick={() => setPickerOpen(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {category === 'exercises' && (
              <label className="field-group">
                <div className="row" style={{ position: 'relative' }}>
                  <Search
                    size={15}
                    aria-hidden="true"
                    style={{ position: 'absolute', left: 12, color: 'var(--ink-muted)', pointerEvents: 'none' }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: 36 }}
                    placeholder="Search your exercises…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </label>
            )}

            {filteredOptions.length === 0 ? (
              <div className="empty-state" style={{ padding: '20px 14px' }}>
                <span>
                  {category === 'exercises'
                    ? 'Create a workout plan or log an exercise first, then pin it here.'
                    : 'No matching metrics found.'}
                </span>
              </div>
            ) : (
              <div className="hairline-list" style={{ maxHeight: 300, overflowY: 'auto' }}>
                {filteredOptions.map((opt) => {
                  const alreadyPinned = state.pinnedCharts.some(
                    (p) => p.category === category && p.metricKey.toLowerCase() === opt.metricKey.toLowerCase()
                  );
                  return (
                    <button
                      key={opt.metricKey}
                      type="button"
                      className="hairline-row"
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        background: 'transparent',
                        cursor: alreadyPinned ? 'default' : 'pointer',
                        opacity: alreadyPinned ? 0.55 : 1,
                      }}
                      disabled={alreadyPinned}
                      onClick={() => handleSelectOption(opt)}
                    >
                      <div>
                        <strong style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-primary)' }}>{opt.label}</strong>
                        <div className="meta-row" style={{ marginTop: 2 }}>
                          {opt.lastLogged ? `Last logged: ${opt.lastLogged}` : 'Not logged yet'}
                        </div>
                      </div>
                      <span className="tag">{alreadyPinned ? 'Pinned' : 'Pin'}</span>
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
