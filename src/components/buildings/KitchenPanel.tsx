import React, { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Droplets,
  ExternalLink,
  Link2,
  Plus,
  Search,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { FOOD_LIBRARY } from '../../data/foodLibrary';
import { usePhoenix } from '../../store/phoenixContext';
import type { FoodEntry, FoodStaple } from '../../types/phoenix';
import { clampNumber, newId, sanitizeHttpUrl } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';

type KitchenTab = 'nutrition' | 'recipes';

const KITCHEN_TABS: Array<{ id: KitchenTab; label: string }> = [
  { id: 'nutrition', label: 'Nutrition' },
  { id: 'recipes', label: 'Recipe Vault' },
];

const MEAL_LABELS: Record<FoodEntry['meal'], string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
};

export const KitchenPanel: React.FC<{ onOpenShareRouter: () => void }> = ({ onOpenShareRouter }) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [tab, setTab] = useState<KitchenTab>('nutrition');
  const [foodQuery, setFoodQuery] = useState('');

  // Collapsible forms (progressive disclosure)
  const [editingTargets, setEditingTargets] = useState(false);
  const [showCustomFood, setShowCustomFood] = useState(false);
  const [showAddRecipe, setShowAddRecipe] = useState(false);

  // Non-snapping target draft overrides (all 5 nutrition targets)
  const targets = state.nutritionTargets;
  const [calOverride, setCalTargetDraft] = useState<string | null>(null);
  const [protOverride, setProtTargetDraft] = useState<string | null>(null);
  const [carbOverride, setCarbTargetDraft] = useState<string | null>(null);
  const [fatOverride, setFatTargetDraft] = useState<string | null>(null);
  const [waterOverride, setWaterTargetDraft] = useState<string | null>(null);
  const calTargetDraft = calOverride ?? String(targets.calories);
  const protTargetDraft = protOverride ?? String(targets.protein);
  const carbTargetDraft = carbOverride ?? String(targets.carbs);
  const fatTargetDraft = fatOverride ?? String(targets.fat);
  const waterTargetDraft = waterOverride ?? String(targets.waterLiters);

  // Custom food form
  const [foodName, setFoodName] = useState('');
  const [meal, setMeal] = useState<FoodEntry['meal']>('lunch');
  const [cals, setCals] = useState('');
  const [prot, setProt] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [saveAsStaple, setSaveAsStaple] = useState(false);

  // Manual recipe form (with optional calories & protein for + Log to Today)
  const [recTitle, setRecTitle] = useState('');
  const [recUrl, setRecUrl] = useState('');
  const [recCals, setRecCals] = useState('');
  const [recProt, setRecProt] = useState('');
  const [recIng, setRecIng] = useState('');
  const [recNotes, setRecNotes] = useState('');

  const todayFoods = state.foodEntries.filter((f) => f.date === todayKey);
  const totals = todayFoods.reduce(
    (acc, f) => ({
      calories: acc.calories + f.calories,
      protein: acc.protein + f.protein,
      carbs: acc.carbs + f.carbs,
      fat: acc.fat + f.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
  const waterToday = state.dailyWater[todayKey] ?? 0;

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setTab((prev) => (prev === 'nutrition' ? 'recipes' : 'nutrition'));
  };

  // CRITICAL P0 FIX: explicitly omit id/date and place generated id + todayKey AFTER spread
  const logFood = (item: Omit<FoodEntry, 'id' | 'date'>) => {
    playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      foodEntries: [
        {
          ...item,
          id: newId('food'),
          date: todayKey,
        },
        ...prev.foodEntries,
      ],
    }));
  };

  const logStaple = (staple: FoodStaple) => {
    const { id: _stapleId, ...foodPayload } = staple;
    void _stapleId;
    logFood(foodPayload);
  };

  const deleteStaple = (id: string) => {
    updateState((prev) => ({
      ...prev,
      customStaples: (prev.customStaples ?? []).filter((s) => s.id !== id),
    }));
  };

  const clearTargetOverride = (field: keyof typeof targets) => {
    if (field === 'calories') setCalTargetDraft(null);
    if (field === 'protein') setProtTargetDraft(null);
    if (field === 'carbs') setCarbTargetDraft(null);
    if (field === 'fat') setFatTargetDraft(null);
    if (field === 'waterLiters') setWaterTargetDraft(null);
  };

  const commitTarget = (
    field: keyof typeof targets,
    raw: string,
    min: number,
    max: number,
    fallback: number,
    isFloat = false
  ) => {
    const parsed = isFloat ? parseFloat(raw) : parseInt(raw, 10);
    clearTargetOverride(field);
    if (!Number.isFinite(parsed)) {
      return;
    }
    const clamped = isFloat
      ? Number(clampNumber(parsed, min, max, fallback).toFixed(2))
      : Math.round(clampNumber(parsed, min, max, fallback));
    updateState((prev) => ({
      ...prev,
      nutritionTargets: {
        ...prev.nutritionTargets,
        [field]: clamped,
      },
    }));
  };

  const handleFoodSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!foodName.trim()) return;
    const entry: Omit<FoodEntry, 'id' | 'date'> = {
      name: foodName.trim(),
      meal,
      calories: Math.round(clampNumber(parseFloat(cals), 0, 5000, 0)),
      protein: Math.round(clampNumber(parseFloat(prot), 0, 400, 0)),
      carbs: Math.round(clampNumber(parseFloat(carbs), 0, 800, 0)),
      fat: Math.round(clampNumber(parseFloat(fat), 0, 300, 0)),
    };
    logFood(entry);
    if (saveAsStaple) {
      updateState((prev) => ({
        ...prev,
        customStaples: [{ ...entry, id: newId('stp') }, ...(prev.customStaples ?? [])],
      }));
    }
    setFoodName('');
    setCals('');
    setProt('');
    setCarbs('');
    setFat('');
    setSaveAsStaple(false);
    setShowCustomFood(false);
  };

  const adjustWater = (delta: number) => {
    updateState((prev) => ({
      ...prev,
      dailyWater: {
        ...prev.dailyWater,
        [todayKey]: Number(clampNumber((prev.dailyWater[todayKey] ?? 0) + delta, 0, 12, 0).toFixed(2)),
      },
    }));
  };

  const addRecipe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recTitle.trim()) return;
    const safeUrl = sanitizeHttpUrl(recUrl);
    const parsedCals = recCals.trim() ? Math.round(clampNumber(parseFloat(recCals), 0, 5000, 0)) : undefined;
    const parsedProt = recProt.trim() ? Math.round(clampNumber(parseFloat(recProt), 0, 400, 0)) : undefined;
    updateState((prev) => ({
      ...prev,
      recipes: [
        {
          id: newId('rec'),
          title: recTitle.trim(),
          sourceUrl: safeUrl,
          tags: ['personal'],
          ingredients: recIng
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          notes: recNotes.trim(),
          calories: parsedCals,
          protein: parsedProt,
          createdAt: todayKey,
        },
        ...prev.recipes,
      ],
    }));
    setRecTitle('');
    setRecUrl('');
    setRecCals('');
    setRecProt('');
    setRecIng('');
    setRecNotes('');
    setShowAddRecipe(false);
  };

  const staples = state.customStaples ?? [];
  const remCals = Math.max(0, targets.calories - totals.calories);
  const remProt = Math.max(0, targets.protein - totals.protein);
  const trimmedQuery = foodQuery.trim();
  const libraryMatches = trimmedQuery
    ? FOOD_LIBRARY.filter((f) => f.name.toLowerCase().includes(trimmedQuery.toLowerCase())).slice(0, 6)
    : [];

  const macroRows = [
    {
      label: 'Calories',
      value: `${totals.calories} / ${targets.calories} kcal`,
      sub: `${remCals} left`,
      ratio: Math.min(1, totals.calories / Math.max(1, targets.calories)),
      barClass: '',
    },
    {
      label: 'Protein',
      value: `${totals.protein} / ${targets.protein}g`,
      sub: `${remProt}g left`,
      ratio: Math.min(1, totals.protein / Math.max(1, targets.protein)),
      barClass: 'ok',
    },
    {
      label: 'Carbs',
      value: `${totals.carbs} / ${targets.carbs}g`,
      sub: `${Math.round((totals.carbs / Math.max(1, targets.carbs)) * 100)}%`,
      ratio: Math.min(1, totals.carbs / Math.max(1, targets.carbs)),
      barClass: 'warn',
    },
    {
      label: 'Fat',
      value: `${totals.fat} / ${targets.fat}g`,
      sub: `${Math.round((totals.fat / Math.max(1, targets.fat)) * 100)}%`,
      ratio: Math.min(1, totals.fat / Math.max(1, targets.fat)),
      barClass: '',
    },
  ];

  return (
    <div className="panel-stack">
      {/* WAI-ARIA Tab Bar */}
      <div className="tab-bar" role="tablist" aria-label="Kitchen sections" onKeyDown={handleTabKeyDown}>
        {KITCHEN_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.id === 'recipes' ? `Recipe Vault (${state.recipes.length})` : item.label}
          </button>
        ))}
      </div>

      {tab === 'nutrition' && (
        <>
          {/* Single Clean Macro Overview Card (4 hairline progress rows + water + collapsible 5-target editor) */}
          <div className="surface-block field-group">
            <div className="surface-row">
              <div className="row">
                <Utensils size={16} color="var(--b-accent)" aria-hidden="true" />
                <span style={{ fontWeight: 600, fontSize: 'var(--text-md)' }}>Daily Macros</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-expanded={editingTargets}
                onClick={() => setEditingTargets((v) => !v)}
              >
                {editingTargets ? 'Done' : 'Edit Targets'}
              </button>
            </div>

            <div className="hairline-list">
              {macroRows.map((m) => (
                <div key={m.label} className="hairline-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6, padding: '8px 0' }}>
                  <div className="row-between">
                    <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--ink-primary)' }}>{m.label}</span>
                    <div className="meta-row">
                      <span className="mono" style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-primary)' }}>
                        {m.value}
                      </span>
                      <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                        {m.sub}
                      </span>
                    </div>
                  </div>
                  <div className="progress-track">
                    <div className={`progress-fill ${m.barClass}`} style={{ transform: `scaleX(${m.ratio})` }} />
                  </div>
                </div>
              ))}
            </div>

            {/* Inline Water Bar */}
            <div className="surface-row stack-xs" style={{ paddingTop: 'var(--sp-2)', borderTop: '1px solid var(--line-subtle)' }}>
              <div className="row">
                <Droplets size={16} color="var(--b-accent-text)" aria-hidden="true" />
                <span style={{ fontSize: 'var(--text-sm)' }}>
                  Water <strong className="mono">{waterToday.toFixed(2)}L</strong> /{' '}
                  <span className="mono">{targets.waterLiters}L</span>
                </span>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-label="Subtract 250ml water"
                  disabled={waterToday <= 0}
                  onClick={() => adjustWater(-0.25)}
                >
                  −250ml
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => adjustWater(0.25)}>
                  +250ml
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => adjustWater(0.5)}>
                  +500ml
                </button>
              </div>
            </div>

            {/* Collapsible 5-Target Editor */}
            {editingTargets && (
              <div className="disclosure-body">
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Calories (kcal)</span>
                    <input
                      type="number"
                      className="input mono"
                      value={calTargetDraft}
                      onChange={(e) => setCalTargetDraft(e.target.value)}
                      onBlur={() => commitTarget('calories', calTargetDraft, 1000, 6000, 2400)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Protein (g)</span>
                    <input
                      type="number"
                      className="input mono"
                      value={protTargetDraft}
                      onChange={(e) => setProtTargetDraft(e.target.value)}
                      onBlur={() => commitTarget('protein', protTargetDraft, 40, 350, 170)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Carbs (g)</span>
                    <input
                      type="number"
                      className="input mono"
                      value={carbTargetDraft}
                      onChange={(e) => setCarbTargetDraft(e.target.value)}
                      onBlur={() => commitTarget('carbs', carbTargetDraft, 20, 700, 250)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Fat (g)</span>
                    <input
                      type="number"
                      className="input mono"
                      value={fatTargetDraft}
                      onChange={(e) => setFatTargetDraft(e.target.value)}
                      onBlur={() => commitTarget('fat', fatTargetDraft, 20, 250, 75)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Water (L)</span>
                    <input
                      type="number"
                      step="0.25"
                      className="input mono"
                      value={waterTargetDraft}
                      onChange={(e) => setWaterTargetDraft(e.target.value)}
                      onBlur={() => commitTarget('waterLiters', waterTargetDraft, 1, 8, 3, true)}
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* 30-Item Food Library Search */}
          <div className="panel-section">
            <label className="field-group">
              <span className="field-label row">
                <Search size={14} color="var(--b-accent-text)" aria-hidden="true" />
                <span>Food Library Search (30 staples)</span>
              </span>
              <input
                className="input"
                placeholder="Search chicken, kabab, brisket, eggs…"
                value={foodQuery}
                onChange={(e) => setFoodQuery(e.target.value)}
              />
            </label>

            {trimmedQuery && libraryMatches.length === 0 && (
              <div className="empty-state">
                <Search size={20} color="var(--b-accent)" aria-hidden="true" />
                <div>No foods matched “{trimmedQuery}”.</div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setFoodName(trimmedQuery);
                    setFoodQuery('');
                    setShowCustomFood(true);
                  }}
                >
                  <Plus size={14} aria-hidden="true" /> Log custom
                </button>
              </div>
            )}

            {libraryMatches.length > 0 && (
              <div className="hairline-list">
                {libraryMatches.map((item) => (
                  <div key={item.name} className="hairline-row" style={{ alignItems: 'center' }}>
                    <div className="list-item-main">
                      <div className="list-item-title">
                        {item.name}{' '}
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)', fontWeight: 400 }}>
                          ({item.serving})
                        </span>
                      </div>
                      <div className="meta-row mono" style={{ marginTop: 3 }}>
                        <span>{item.calories} kcal</span>
                        <span>{item.protein}g P</span>
                        <span>{item.carbs}g C</span>
                        <span>{item.fat}g F</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        logFood({
                          name: `${item.name} (${item.serving})`,
                          meal: item.meal,
                          calories: item.calories,
                          protein: item.protein,
                          carbs: item.carbs,
                          fat: item.fat,
                        });
                        setFoodQuery('');
                      }}
                    >
                      + Log
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Staple Quick-Add Chips (with delete button for custom staples) */}
          {staples.length > 0 && (
            <div className="field-group">
              <span className="field-label">Quick-Add Staples</span>
              <div className="row-wrap">
                {staples.map((st) => (
                  <div
                    key={st.id}
                    className="row"
                    style={{
                      gap: 0,
                      borderRadius: 'var(--rad-control)',
                      background: 'var(--bg-raised)',
                      border: '1px solid var(--line-default)',
                      overflow: 'hidden',
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ background: 'transparent', border: 'none', paddingRight: 8 }}
                      onClick={() => logStaple(st)}
                    >
                      + {st.name} ({st.protein}g P)
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove staple ${st.name}`}
                      title={`Remove ${st.name} from staples`}
                      onClick={() => deleteStaple(st.id)}
                      style={{
                        minWidth: 40,
                        minHeight: 40,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--ink-muted)',
                        borderLeft: '1px solid var(--line-subtle)',
                      }}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Today's Logged Meals IMMEDIATELY VISIBLE */}
          {todayFoods.length === 0 ? (
            <div className="empty-state">
              <Utensils size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No meals logged today yet. Tap a staple above or log a custom food.</div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setShowCustomFood(true)}
              >
                <Plus size={14} aria-hidden="true" /> Log Custom Food
              </button>
            </div>
          ) : (
            <div className="panel-section">
              <span className="field-label">Today’s Logged Meals ({todayFoods.length})</span>
              <div className="hairline-list">
                {todayFoods.map((f) => (
                  <div key={f.id} className="hairline-row">
                    <div className="list-item-main">
                      <div className="list-item-title">{f.name}</div>
                      <div className="meta-row mono" style={{ marginTop: 4 }}>
                        <span className="tag">{MEAL_LABELS[f.meal]}</span>
                        <span>{f.calories} kcal</span>
                        <span style={{ color: 'var(--b-accent-text)' }}>{f.protein}g P</span>
                        <span>{f.carbs}g C</span>
                        <span>{f.fat}g F</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-label={`Delete food ${f.name}`}
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          foodEntries: prev.foodEntries.filter((x) => x.id !== f.id),
                        }))
                      }
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Collapsible + Custom Food Form */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showCustomFood}
              onClick={() => setShowCustomFood((v) => !v)}
            >
              <span className="row">
                <Plus size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>Custom Food Entry</span>
              </span>
              {showCustomFood ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>

            {showCustomFood && (
              <form className="disclosure-body" onSubmit={handleFoodSubmit}>
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Food Name</span>
                    <input
                      className="input"
                      placeholder="e.g. Grilled Chicken"
                      value={foodName}
                      onChange={(e) => setFoodName(e.target.value)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Meal</span>
                    <select
                      className="select"
                      value={meal}
                      onChange={(e) => setMeal(e.target.value as FoodEntry['meal'])}
                    >
                      <option value="breakfast">Breakfast</option>
                      <option value="lunch">Lunch</option>
                      <option value="dinner">Dinner</option>
                      <option value="snack">Snack</option>
                    </select>
                  </label>
                </div>
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Calories</span>
                    <input type="number" className="input mono" placeholder="0" value={cals} onChange={(e) => setCals(e.target.value)} />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Protein (g)</span>
                    <input type="number" className="input mono" placeholder="0" value={prot} onChange={(e) => setProt(e.target.value)} />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Carbs (g)</span>
                    <input type="number" className="input mono" placeholder="0" value={carbs} onChange={(e) => setCarbs(e.target.value)} />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Fat (g)</span>
                    <input type="number" className="input mono" placeholder="0" value={fat} onChange={(e) => setFat(e.target.value)} />
                  </label>
                </div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    minHeight: 44,
                    fontSize: 'var(--text-sm)',
                    color: 'var(--ink-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={saveAsStaple}
                    onChange={(e) => setSaveAsStaple(e.target.checked)}
                    style={{ width: 20, height: 20, flexShrink: 0 }}
                  />
                  <span>Also save to quick-add staples</span>
                </label>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} aria-hidden="true" /> Log Food
                </button>
              </form>
            )}
          </div>
        </>
      )}

      {tab === 'recipes' && (
        <>
          {/* Compact Recipe Vault Header */}
          <div className="surface-block surface-row stack-xs">
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 'var(--text-base)' }}>Personal Recipe Vault</div>
              <div className="list-item-meta">Share any food Reel or add recipes with macros.</div>
            </div>
            <div className="row">
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenShareRouter}>
                <Link2 size={14} aria-hidden="true" /> Route Video
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-expanded={showAddRecipe}
                onClick={() => setShowAddRecipe((v) => !v)}
              >
                <Plus size={14} aria-hidden="true" /> Add Recipe
              </button>
            </div>
          </div>

          {/* Collapsible + Add Recipe Form (with optional Calories & Protein) */}
          {showAddRecipe && (
            <form className="panel-section" onSubmit={addRecipe}>
              <span className="field-label">New Personal Recipe</span>
              <label className="field-group">
                <span className="field-label">Recipe Name</span>
                <input
                  className="input"
                  placeholder="e.g. Smoked Sumac Chicken Bowl"
                  value={recTitle}
                  onChange={(e) => setRecTitle(e.target.value)}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Video / Reel URL (optional)</span>
                <input
                  className="input"
                  placeholder="https://..."
                  value={recUrl}
                  onChange={(e) => setRecUrl(e.target.value)}
                />
              </label>
              <div className="grid-2">
                <label className="field-group">
                  <span className="field-label">Calories (optional)</span>
                  <input
                    type="number"
                    className="input mono"
                    placeholder="e.g. 540"
                    value={recCals}
                    onChange={(e) => setRecCals(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Protein g (optional)</span>
                  <input
                    type="number"
                    className="input mono"
                    placeholder="e.g. 48"
                    value={recProt}
                    onChange={(e) => setRecProt(e.target.value)}
                  />
                </label>
              </div>
              <label className="field-group">
                <span className="field-label">Key Ingredients (comma-separated)</span>
                <input
                  className="input"
                  placeholder="Chicken breast, sumac, garlic, yogurt"
                  value={recIng}
                  onChange={(e) => setRecIng(e.target.value)}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Prep Notes</span>
                <textarea
                  className="textarea"
                  placeholder="Steps, cook time, or spice notes..."
                  value={recNotes}
                  onChange={(e) => setRecNotes(e.target.value)}
                />
              </label>
              <div className="row">
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                  <Plus size={15} aria-hidden="true" /> Save Recipe
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddRecipe(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Saved Recipes Visible First */}
          {state.recipes.length === 0 ? (
            <div className="empty-state">
              <BookOpen size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>Your recipe vault is empty. Route a cooking Reel or save your first go-to meal.</div>
              <div className="row">
                <button type="button" className="btn btn-primary btn-sm" onClick={onOpenShareRouter}>
                  Route Video
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAddRecipe(true)}>
                  + Add Recipe
                </button>
              </div>
            </div>
          ) : (
            <div className="panel-stack">
              {state.recipes.map((r) => {
                const safeHref = sanitizeHttpUrl(r.sourceUrl);
                return (
                  <div key={r.id} className="panel-section">
                    <div className="surface-row">
                      <h3 style={{ fontSize: 'var(--text-md)' }}>{r.title}</h3>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        aria-label={`Delete recipe ${r.title}`}
                        onClick={() =>
                          updateState((prev) => ({ ...prev, recipes: prev.recipes.filter((x) => x.id !== r.id) }))
                        }
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                    {(r.calories !== undefined || r.protein !== undefined) && (
                      <div className="surface-row stack-xs">
                        <div className="meta-row mono">
                          {r.calories !== undefined && <span className="tag tag-accent">{r.calories} kcal</span>}
                          {r.protein !== undefined && <span className="tag tag-ok">{r.protein}g protein</span>}
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            logFood({
                              name: r.title,
                              meal: 'dinner',
                              calories: r.calories ?? 0,
                              protein: r.protein ?? 0,
                              carbs: 0,
                              fat: 0,
                            });
                            setTab('nutrition');
                          }}
                        >
                          + Log to Today
                        </button>
                      </div>
                    )}
                    {r.ingredients.length > 0 && (
                      <div className="tag-row">
                        {r.ingredients.map((ing) => (
                          <span key={ing} className="tag">
                            {ing}
                          </span>
                        ))}
                      </div>
                    )}
                    {r.notes && <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>{r.notes}</p>}
                    {safeHref && (
                      <a className="inline-link" href={safeHref} target="_blank" rel="noopener noreferrer">
                        Open source video <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
