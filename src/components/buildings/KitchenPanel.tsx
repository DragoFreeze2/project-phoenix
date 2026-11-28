import React, { useState } from 'react';
import { Droplets, ExternalLink, Plus, Search, Trash2, Utensils } from 'lucide-react';
import { FOOD_LIBRARY } from '../../data/foodLibrary';
import { usePhoenix } from '../../store/phoenixContext';
import { clampNumber, newId, sanitizeHttpUrl } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';

type KitchenTab = 'nutrition' | 'recipes';

export const KitchenPanel: React.FC<{ onOpenShareRouter: () => void }> = ({ onOpenShareRouter }) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [tab, setTab] = useState<KitchenTab>('nutrition');
  const [foodQuery, setFoodQuery] = useState('');

  const [foodName, setFoodName] = useState('');
  const [meal, setMeal] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>('lunch');
  const [cals, setCals] = useState('');
  const [prot, setProt] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [saveAsStaple, setSaveAsStaple] = useState(false);
  const [editingTargets, setEditingTargets] = useState(false);

  const [recTitle, setRecTitle] = useState('');
  const [recUrl, setRecUrl] = useState('');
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
  const targets = state.nutritionTargets;

  const logFood = (item: {
    name: string;
    meal: 'breakfast' | 'lunch' | 'dinner' | 'snack';
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  }) => {
    playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      foodEntries: [{ id: newId('food'), date: todayKey, ...item }, ...prev.foodEntries],
    }));
  };

  const handleFoodSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!foodName.trim()) return;
    const entry = {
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
        customStaples: [{ id: newId('stp'), ...entry }, ...(prev.customStaples ?? [])],
      }));
    }
    setFoodName('');
    setCals('');
    setProt('');
    setCarbs('');
    setFat('');
    setSaveAsStaple(false);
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
          createdAt: todayKey,
        },
        ...prev.recipes,
      ],
    }));
    setRecTitle('');
    setRecUrl('');
    setRecIng('');
    setRecNotes('');
  };

  const staples = state.customStaples ?? [];
  const remCals = Math.max(0, targets.calories - totals.calories);
  const remProt = Math.max(0, targets.protein - totals.protein);
  const libraryMatches = foodQuery.trim()
    ? FOOD_LIBRARY.filter((f) => f.name.toLowerCase().includes(foodQuery.trim().toLowerCase())).slice(0, 6)
    : [];

  return (
    <>
      <div className="tabs-row" role="tablist" aria-label="Kitchen sections">
        <button type="button" className={`tab-btn ${tab === 'nutrition' ? 'active' : ''}`} onClick={() => setTab('nutrition')}>
          Nutrition (Cronometer)
        </button>
        <button type="button" className={`tab-btn ${tab === 'recipes' ? 'active' : ''}`} onClick={() => setTab('recipes')}>
          Recipe Vault ({state.recipes.length})
        </button>
      </div>

      {tab === 'nutrition' && (
        <>
          <div className="surface-block field-group">
            <div className="surface-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Utensils size={16} color="var(--sage)" />
                <span style={{ fontWeight: 600 }}>Daily Macros</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditingTargets((v) => !v)}
              >
                {editingTargets ? 'Done' : 'Edit Targets'}
              </button>
            </div>

            <div className="stat-strip">
              <div className="stat-cell">
                <div className="stat-label">Calories</div>
                <div className="stat-value">{totals.calories}</div>
                <div className="stat-sub">{remCals} left</div>
              </div>
              <div className="stat-cell">
                <div className="stat-label">Protein</div>
                <div className="stat-value">{totals.protein}g</div>
                <div className="stat-sub">{remProt}g left</div>
              </div>
              <div className="stat-cell">
                <div className="stat-label">Carbs / Fat</div>
                <div className="stat-value" style={{ fontSize: 15 }}>
                  {totals.carbs} / {totals.fat}
                </div>
                <div className="stat-sub">
                  /{targets.carbs}c · {targets.fat}f
                </div>
              </div>
            </div>

            <div className="field-group" style={{ gap: 4 }}>
              <div className="surface-row" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                <span>Protein goal</span>
                <span className="mono">{Math.round((totals.protein / Math.max(1, targets.protein)) * 100)}%</span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill sage"
                  style={{ transform: `scaleX(${Math.min(1, totals.protein / Math.max(1, targets.protein))})` }}
                />
              </div>
            </div>

            <div className="surface-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13.5 }}>
                <Droplets size={16} color="var(--brass)" />
                <span>
                  Water: <strong className="mono">{waterToday.toFixed(2)}L</strong> / {targets.waterLiters}L
                </span>
              </div>
              <div className="input-row">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => adjustWater(0.25)}>
                  +250ml
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => adjustWater(0.5)}>
                  +500ml
                </button>
              </div>
            </div>

            {editingTargets && (
              <div className="input-grid-2" style={{ paddingTop: 6 }}>
                <label className="field-group">
                  <span className="field-label">Calorie target</span>
                  <input
                    type="number"
                    className="input mono"
                    value={targets.calories}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        nutritionTargets: {
                          ...prev.nutritionTargets,
                          calories: Math.round(clampNumber(parseInt(e.target.value, 10), 1000, 6000, 2400)),
                        },
                      }))
                    }
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Protein target (g)</span>
                  <input
                    type="number"
                    className="input mono"
                    value={targets.protein}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        nutritionTargets: {
                          ...prev.nutritionTargets,
                          protein: Math.round(clampNumber(parseInt(e.target.value, 10), 40, 350, 170)),
                        },
                      }))
                    }
                  />
                </label>
              </div>
            )}
          </div>

          {/* Searchable Everyday / Kurdish / BBQ Food Library */}
          <div className="surface-block field-group">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Search size={15} color="var(--brass)" />
              <span className="section-label" style={{ marginBottom: 0 }}>
                Search food database (30 staples: chicken, kabab, brisket, eggs, rice...)
              </span>
            </div>
            <input
              className="input"
              placeholder="Type e.g. chicken, kabab, brisket, shawarma, oats..."
              value={foodQuery}
              onChange={(e) => setFoodQuery(e.target.value)}
            />
            {libraryMatches.length > 0 && (
              <div className="list-stack">
                {libraryMatches.map((item) => (
                  <div key={item.name} className="list-item" style={{ alignItems: 'center' }}>
                    <div className="list-item-main">
                      <div className="list-item-title">
                        {item.name}{' '}
                        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 400 }}>({item.serving})</span>
                      </div>
                      <div className="list-item-meta mono">
                        {item.calories} kcal · {item.protein}g P · {item.carbs}g C · {item.fat}g F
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

          <div className="field-group">
            <div className="section-label" style={{ marginBottom: 4 }}>
              Quick-add your staple meals
            </div>
            <div className="tag-row">
              {staples.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => logFood(st)}
                >
                  + {st.name} ({st.protein}g P)
                </button>
              ))}
            </div>
          </div>

          <form className="surface-block field-group" onSubmit={handleFoodSubmit}>
            <div className="section-label">Log food entry</div>
            <div className="input-grid-2">
              <input className="input" placeholder="Food / meal name" value={foodName} onChange={(e) => setFoodName(e.target.value)} />
              <select
                className="select"
                aria-label="Meal category"
                value={meal}
                onChange={(e) => setMeal(e.target.value as 'breakfast' | 'lunch' | 'dinner' | 'snack')}
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
              </select>
            </div>
            <div className="input-grid-2">
              <input type="number" className="input mono" placeholder="Calories" value={cals} onChange={(e) => setCals(e.target.value)} />
              <input type="number" className="input mono" placeholder="Protein (g)" value={prot} onChange={(e) => setProt(e.target.value)} />
              <input type="number" className="input mono" placeholder="Carbs (g)" value={carbs} onChange={(e) => setCarbs(e.target.value)} />
              <input type="number" className="input mono" placeholder="Fat (g)" value={fat} onChange={(e) => setFat(e.target.value)} />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={saveAsStaple}
                onChange={(e) => setSaveAsStaple(e.target.checked)}
              />
              Also save to my quick-add staples
            </label>
            <button type="submit" className="btn btn-primary">
              <Plus size={15} /> Log Food
            </button>
          </form>

          <div className="list-stack">
            {todayFoods.length === 0 ? (
              <div className="empty-state">Nothing logged for today yet. Tap a quick staple or log your first meal.</div>
            ) : (
              todayFoods.map((f) => (
                <div key={f.id} className="list-item">
                  <div className="list-item-main">
                    <div className="list-item-title">{f.name}</div>
                    <div className="list-item-meta mono">
                      {f.meal} · {f.calories} kcal · {f.protein}g P · {f.carbs}g C · {f.fat}g F
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label="Delete food entry"
                    onClick={() =>
                      updateState((prev) => ({ ...prev, foodEntries: prev.foodEntries.filter((x) => x.id !== f.id) }))
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {tab === 'recipes' && (
        <>
          <div className="surface-block surface-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 14.5 }}>Found a recipe Reel?</div>
              <div className="list-item-meta">Share or paste any video link to auto-file it here.</div>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenShareRouter}>
              Route Video
            </button>
          </div>

          <form className="surface-block field-group" onSubmit={addRecipe}>
            <div className="section-label">Add personal recipe manually</div>
            <input className="input" placeholder="Recipe name" value={recTitle} onChange={(e) => setRecTitle(e.target.value)} />
            <input className="input" placeholder="Video / Reel URL (optional)" value={recUrl} onChange={(e) => setRecUrl(e.target.value)} />
            <input className="input" placeholder="Key ingredients (comma-separated)" value={recIng} onChange={(e) => setRecIng(e.target.value)} />
            <textarea className="textarea" placeholder="Steps, macros, or spice notes..." value={recNotes} onChange={(e) => setRecNotes(e.target.value)} />
            <button type="submit" className="btn btn-secondary">
              <Plus size={15} /> Save Recipe
            </button>
          </form>

          <div className="list-stack">
            {state.recipes.map((r) => {
              const safeHref = sanitizeHttpUrl(r.sourceUrl);
              return (
                <div key={r.id} className="surface-block field-group">
                  <div className="surface-row">
                    <h3 style={{ fontSize: 15.5 }}>{r.title}</h3>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label="Delete recipe"
                      onClick={() =>
                        updateState((prev) => ({ ...prev, recipes: prev.recipes.filter((x) => x.id !== r.id) }))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  {(r.calories || r.protein) && (
                    <div className="surface-row">
                      <div className="mono" style={{ fontSize: 12.5, color: 'var(--sage-text)' }}>
                        {r.calories ? `${r.calories} kcal` : ''} {r.protein ? `· ${r.protein}g protein` : ''}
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
                  {r.notes && <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{r.notes}</p>}
                  {safeHref && (
                    <a className="inline-link" href={safeHref} target="_blank" rel="noopener noreferrer">
                      Open source video <ExternalLink size={13} />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
};
