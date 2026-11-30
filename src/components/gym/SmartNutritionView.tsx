import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Globe,
  Plus,
  ScanBarcode,
  Search,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import {
  calculatePortionMacros,
  lookupBarcodeOpenFoodFacts,
  searchLocalWholeFoods,
  searchOpenFoodFacts,
  sumMealMacros,
  type FoodUnitOption,
  type MealBuilderIngredient,
  type NutritionItemRef,
} from '../../services/foodLookup';
import type { FoodEntry, FoodStaple, NutritionTargets } from '../../types/phoenix';
import { clampNumber, newId } from '../../utils/safety';

interface SmartNutritionViewProps {
  todayKey: string;
  todayFoods: FoodEntry[];
  customStaples: FoodStaple[];
  nutritionTargets: NutritionTargets;
  waterToday: number;
  initialMode?: 'overview' | 'builder' | 'scanner';
  onLogFood: (entry: FoodEntry, saveAsMeal?: FoodStaple) => void;
  onDeleteFood: (id: string) => void;
  onDeleteStaple: (id: string) => void;
  onQuickLogStaple: (staple: FoodStaple) => void;
  onAddWater: (deltaLiters: number) => void;
  onSaveTargets: (targets: NutritionTargets) => void;
}

const MEAL_SLOTS: Array<{ id: FoodEntry['meal']; label: string }> = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snack', label: 'Snacks' },
];

export const SmartNutritionView: React.FC<SmartNutritionViewProps> = ({
  todayKey,
  todayFoods,
  customStaples,
  nutritionTargets,
  waterToday,
  initialMode = 'overview',
  onLogFood,
  onDeleteFood,
  onDeleteStaple,
  onQuickLogStaple,
  onAddWater,
  onSaveTargets,
}) => {
  const [mode, setMode] = useState<'overview' | 'builder' | 'scanner'>(initialMode);
  const [mealType, setMealType] = useState<FoodEntry['meal']>('lunch');
  const [showTargetsForm, setShowTargetsForm] = useState(false);
  const [expandedMeals, setExpandedMeals] = useState<Record<FoodEntry['meal'], boolean>>({
    breakfast: true,
    lunch: true,
    dinner: true,
    snack: true,
  });

  // Targets draft
  const [targetCalDraft, setTargetCalDraft] = useState<string | null>(null);
  const [targetProDraft, setTargetProDraft] = useState<string | null>(null);
  const [targetCarbDraft, setTargetCarbDraft] = useState<string | null>(null);
  const [targetFatDraft, setTargetFatDraft] = useState<string | null>(null);
  const [targetWaterDraft, setTargetWaterDraft] = useState<string | null>(null);

  // Barcode Scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [scannedItem, setScannedItem] = useState<NutritionItemRef | null>(null);
  const [scannedQty, setScannedQty] = useState('100');
  const [scannedUnitIdx, setScannedUnitIdx] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerStopRef = useRef<(() => void) | null>(null);

  // Meal Builder state ("eggs + rice + oil" auto-calculator)
  const [searchQuery, setSearchQuery] = useState('');
  const [onlineResults, setOnlineResults] = useState<NutritionItemRef[]>([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineSearched, setOnlineSearched] = useState(false);
  const [pickingItem, setPickingItem] = useState<NutritionItemRef | null>(null);
  const [pickQty, setPickQty] = useState('1');
  const [pickUnitIdx, setPickUnitIdx] = useState(0);
  const [mealIngredients, setMealIngredients] = useState<MealBuilderIngredient[]>([]);
  const [mealNameDraft, setMealNameDraft] = useState('');
  const [saveCustomMeal, setSaveCustomMeal] = useState(false);

  // Release camera stream cleanly without triggering setState inside effects
  const releaseCameraStream = () => {
    if (scannerStopRef.current) {
      scannerStopRef.current();
      scannerStopRef.current = null;
    }
  };

  const stopCamera = () => {
    releaseCameraStream();
    setCameraActive(false);
  };

  const switchMode = (nextMode: 'overview' | 'builder' | 'scanner') => {
    if (nextMode !== 'scanner') {
      stopCamera();
    }
    setMode(nextMode);
  };

  useEffect(() => {
    return () => releaseCameraStream();
  }, []);

  const todayMacros = useMemo(
    () =>
      todayFoods.reduce(
        (acc, f) => ({
          calories: acc.calories + f.calories,
          protein: acc.protein + f.protein,
          carbs: acc.carbs + f.carbs,
          fat: acc.fat + f.fat,
        }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 }
      ),
    [todayFoods]
  );

  const localMatches = useMemo(() => searchLocalWholeFoods(searchQuery), [searchQuery]);
  const mealTotals = useMemo(() => sumMealMacros(mealIngredients), [mealIngredients]);

  /* ---------------- Barcode Lookup & Live Camera Scanner ---------------- */

  const runBarcodeLookup = async (code: string) => {
    const clean = code.replace(/[^0-9]/g, '');
    if (clean.length < 4) {
      setLookupError('Enter or scan a valid barcode (at least 4 digits).');
      return;
    }
    stopCamera();
    setLookupLoading(true);
    setLookupError(null);
    setScannedItem(null);
    try {
      const item = await lookupBarcodeOpenFoodFacts(clean);
      if (!item) {
        setLookupError(`Product ${clean} was not found in Open Food Facts. Try searching by name in Build Meal.`);
      } else {
        setScannedItem(item);
        const defIdx = item.defaultUnitIndex ?? 0;
        setScannedUnitIdx(defIdx);
        setScannedQty(String(item.defaultQty ?? 100));
      }
    } catch {
      setLookupError('Could not reach Open Food Facts (offline or network blocked).');
    } finally {
      setLookupLoading(false);
    }
  };

  const startCameraScanner = async () => {
    setCameraError(null);
    setLookupError(null);
    setScannedItem(null);
    setCameraActive(true);
    try {
      const { BrowserMultiFormatReader } = await import('@zxing/browser');
      const reader = new BrowserMultiFormatReader();
      // Wait 1 frame so <video> mounts
      await new Promise((r) => window.requestAnimationFrame(r));
      const videoEl = videoRef.current;
      if (!videoEl) {
        setCameraError('Camera preview could not initialize.');
        setCameraActive(false);
        return;
      }
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } } },
        videoEl,
        (result) => {
          if (result) {
            const code = result.getText();
            setBarcodeInput(code);
            void runBarcodeLookup(code);
          }
        }
      );
      scannerStopRef.current = () => {
        try {
          controls.stop();
        } catch {
          // ignore
        }
      };
    } catch {
      setCameraActive(false);
      setCameraError('Camera permission denied or unavailable. Type the barcode numbers below instead.');
    }
  };

  const scannedUnit: FoodUnitOption | null = scannedItem
    ? scannedItem.units[scannedUnitIdx] ?? scannedItem.units[0]
    : null;
  const scannedMacros = useMemo(() => {
    if (!scannedItem || !scannedUnit) return null;
    return calculatePortionMacros(scannedItem, parseFloat(scannedQty) || 0, scannedUnit);
  }, [scannedItem, scannedUnit, scannedQty]);

  const handleLogScannedDirectly = () => {
    if (!scannedItem || !scannedUnit || !scannedMacros || scannedMacros.grams <= 0) return;
    const qtyNum = parseFloat(scannedQty) || 0;
    const label = `${scannedItem.name}${scannedItem.brand ? ` (${scannedItem.brand})` : ''} · ${qtyNum} ${scannedUnit.label}`;
    onLogFood({
      id: newId('food'),
      date: todayKey,
      meal: mealType,
      name: label,
      calories: scannedMacros.calories,
      protein: Math.round(scannedMacros.protein),
      carbs: Math.round(scannedMacros.carbs),
      fat: Math.round(scannedMacros.fat),
    });
    setScannedItem(null);
    setBarcodeInput('');
    switchMode('overview');
  };

  const handleAddScannedToMeal = () => {
    if (!scannedItem || !scannedUnit || !scannedMacros || scannedMacros.grams <= 0) return;
    const qtyNum = parseFloat(scannedQty) || 0;
    setMealIngredients((prev) => [
      ...prev,
      {
        id: newId('ing'),
        item: scannedItem,
        qty: qtyNum,
        unit: scannedUnit,
        macros: scannedMacros,
      },
    ]);
    setScannedItem(null);
    setBarcodeInput('');
    switchMode('builder');
  };

  /* ---------------- Meal Builder ("eggs + rice + oil") ---------------- */

  const startPickingIngredient = (item: NutritionItemRef) => {
    setPickingItem(item);
    const idx = item.defaultUnitIndex ?? 0;
    setPickUnitIdx(idx);
    setPickQty(String(item.defaultQty ?? 100));
  };

  const pickingUnit: FoodUnitOption | null = pickingItem
    ? pickingItem.units[pickUnitIdx] ?? pickingItem.units[0]
    : null;
  const pickingMacros = useMemo(() => {
    if (!pickingItem || !pickingUnit) return null;
    return calculatePortionMacros(pickingItem, parseFloat(pickQty) || 0, pickingUnit);
  }, [pickingItem, pickingUnit, pickQty]);

  const handleConfirmAddIngredient = () => {
    if (!pickingItem || !pickingUnit || !pickingMacros || pickingMacros.grams <= 0) return;
    const qtyNum = parseFloat(pickQty) || 0;
    setMealIngredients((prev) => [
      ...prev,
      {
        id: newId('ing'),
        item: pickingItem,
        qty: qtyNum,
        unit: pickingUnit,
        macros: pickingMacros,
      },
    ]);
    setPickingItem(null);
    setSearchQuery('');
    setOnlineResults([]);
    setOnlineSearched(false);
  };

  const handleSearchPackagedOnline = async () => {
    if (searchQuery.trim().length < 2) return;
    setOnlineLoading(true);
    setOnlineSearched(true);
    try {
      const res = await searchOpenFoodFacts(searchQuery);
      setOnlineResults(res);
    } catch {
      setOnlineResults([]);
    } finally {
      setOnlineLoading(false);
    }
  };

  const handleLogBuiltMeal = () => {
    if (mealIngredients.length === 0) return;
    const autoName = mealIngredients
      .map((i) => i.item.name.split('(')[0].trim())
      .slice(0, 4)
      .join(' + ');
    const finalName = mealNameDraft.trim() || autoName;

    const entry: FoodEntry = {
      id: newId('food'),
      date: todayKey,
      meal: mealType,
      name: finalName,
      calories: mealTotals.calories,
      protein: mealTotals.protein,
      carbs: mealTotals.carbs,
      fat: mealTotals.fat,
    };

    const staple: FoodStaple | undefined = saveCustomMeal
      ? {
          id: newId('staple'),
          name: finalName,
          meal: mealType,
          calories: mealTotals.calories,
          protein: mealTotals.protein,
          carbs: mealTotals.carbs,
          fat: mealTotals.fat,
        }
      : undefined;

    onLogFood(entry, staple);
    setMealIngredients([]);
    setMealNameDraft('');
    setSaveCustomMeal(false);
    switchMode('overview');
  };

  const handleTargetsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveTargets({
      calories: Math.round(clampNumber(parseFloat(targetCalDraft ?? String(nutritionTargets.calories)) || 2200, 1000, 6000, 2200)),
      protein: Math.round(clampNumber(parseFloat(targetProDraft ?? String(nutritionTargets.protein)) || 160, 40, 400, 160)),
      carbs: Math.round(clampNumber(parseFloat(targetCarbDraft ?? String(nutritionTargets.carbs)) || 220, 0, 800, 220)),
      fat: Math.round(clampNumber(parseFloat(targetFatDraft ?? String(nutritionTargets.fat)) || 70, 20, 250, 70)),
      waterLiters: Number(clampNumber(parseFloat(targetWaterDraft ?? String(nutritionTargets.waterLiters)) || 3, 0.5, 10, 3).toFixed(1)),
    });
    setTargetCalDraft(null);
    setTargetProDraft(null);
    setTargetCarbDraft(null);
    setTargetFatDraft(null);
    setTargetWaterDraft(null);
    setShowTargetsForm(false);
  };

  const goalKcal = Math.max(1, nutritionTargets.calories);
  const consumedKcal = todayMacros.calories;
  const remainingKcal = goalKcal - consumedKcal;
  const consumedPct = Math.min(1, consumedKcal / goalKcal);
  const remainingPct = Math.max(0, Math.min(1, remainingKcal / goalKcal));

  // Cronometer-style 8 tappable water glasses (each glass = 1/8 of daily water goal)
  const WATER_GLASSES = 8;
  const glassLiters = Math.max(0.15, nutritionTargets.waterLiters / WATER_GLASSES);
  const filledGlasses = Math.min(WATER_GLASSES, Math.round(waterToday / glassLiters));
  const waterPct = Math.min(100, Math.round((waterToday / Math.max(0.1, nutritionTargets.waterLiters)) * 100));
  const waterMl = Math.round(waterToday * 1000);
  const waterGoalMl = Math.round(nutritionTargets.waterLiters * 1000);

  const handleTapWaterGlass = (glassIndex: number) => {
    // Tapping the current last filled glass empties that 1 glass; otherwise fills up to glassIndex + 1
    const nextCount = glassIndex + 1 === filledGlasses ? glassIndex : glassIndex + 1;
    const nextLiters = Number((nextCount * glassLiters).toFixed(2));
    onAddWater(nextLiters - waterToday);
  };

  const RING_R = 34;
  const RING_C = 2 * Math.PI * RING_R;

  return (
    <>
      {/* Cronometer-Style Energy Summary Card (3 Circular Rings + Macro Bars) */}
      <div className="cal-card">
        <div className="cal-row-between">
          <span className="cal-section-eyebrow" style={{ margin: 0, letterSpacing: '0.07em', textTransform: 'uppercase' }}>
            Energy Summary
          </span>
          <button
            type="button"
            className="cal-text-btn"
            onClick={() => setShowTargetsForm((v) => !v)}
          >
            {showTargetsForm ? 'Close' : 'Target ⇄'}
          </button>
        </div>

        <div className="cal-energy-rings">
          {/* Ring 1: Consumed */}
          <div className="cal-energy-ring-item">
            <svg viewBox="0 0 84 84" className="cal-ring-svg" aria-hidden="true">
              <circle cx="42" cy="42" r={RING_R} className="cal-ring-track" />
              {consumedPct > 0 && (
                <circle
                  cx="42"
                  cy="42"
                  r={RING_R}
                  className="cal-ring-arc"
                  stroke="#28c273"
                  strokeDasharray={`${consumedPct * RING_C} ${RING_C}`}
                  transform="rotate(-90 42 42)"
                />
              )}
              <text x="42" y="40" textAnchor="middle" className="cal-ring-val">{consumedKcal}</text>
              <text x="42" y="54" textAnchor="middle" className="cal-ring-unit">kcal</text>
            </svg>
            <span className="cal-ring-label">Consumed</span>
          </div>

          {/* Ring 2: Daily Target */}
          <div className="cal-energy-ring-item">
            <svg viewBox="0 0 84 84" className="cal-ring-svg" aria-hidden="true">
              <circle cx="42" cy="42" r={RING_R} className="cal-ring-track" />
              <circle
                cx="42"
                cy="42"
                r={RING_R}
                className="cal-ring-arc"
                stroke="#5ea0ff"
                strokeDasharray={`${RING_C * 0.88} ${RING_C}`}
                transform="rotate(-90 42 42)"
              />
              <text x="42" y="40" textAnchor="middle" className="cal-ring-val">{goalKcal}</text>
              <text x="42" y="54" textAnchor="middle" className="cal-ring-unit">kcal</text>
            </svg>
            <span className="cal-ring-label">Target</span>
          </div>

          {/* Ring 3: Remaining */}
          <div className="cal-energy-ring-item">
            <svg viewBox="0 0 84 84" className="cal-ring-svg" aria-hidden="true">
              <circle cx="42" cy="42" r={RING_R} className="cal-ring-track" />
              <circle
                cx="42"
                cy="42"
                r={RING_R}
                className="cal-ring-arc"
                stroke={remainingKcal < 0 ? '#f44348' : '#34d399'}
                strokeDasharray={`${(remainingKcal < 0 ? 1 : remainingPct) * RING_C} ${RING_C}`}
                transform="rotate(-90 42 42)"
              />
              <text x="42" y="40" textAnchor="middle" className="cal-ring-val">
                {remainingKcal < 0 ? `+${Math.abs(remainingKcal)}` : remainingKcal}
              </text>
              <text x="42" y="54" textAnchor="middle" className="cal-ring-unit">kcal</text>
            </svg>
            <span className="cal-ring-label" style={remainingKcal < 0 ? { color: '#ff6b70' } : undefined}>
              {remainingKcal < 0 ? 'Over' : 'Remaining'}
            </span>
          </div>
        </div>

        {/* Compact Macro Progress Bars (Protein / Carbs / Fat) */}
        <div className="cal-grid-3" style={{ gap: 10 }}>
          {(
            [
              { label: 'Protein', cur: todayMacros.protein, goal: nutritionTargets.protein, color: '#28c273' },
              { label: 'Carbs', cur: todayMacros.carbs, goal: nutritionTargets.carbs, color: '#f59842' },
              { label: 'Fat', cur: todayMacros.fat, goal: nutritionTargets.fat, color: '#c084fc' },
            ] as const
          ).map((m) => {
            const pct = Math.min(100, Math.round((m.cur / Math.max(1, m.goal)) * 100));
            return (
              <div key={m.label} className="cal-macro-row">
                <div className="cal-row-between" style={{ fontSize: 11.5 }}>
                  <span style={{ fontWeight: 700, color: 'var(--cal-ink)' }}>{m.label}</span>
                  <span className="cal-tiny-date">{m.cur}/{m.goal}g</span>
                </div>
                <div className="cal-bar-track">
                  <div className="cal-bar-fill" style={{ width: `${pct}%`, background: m.color }} />
                </div>
              </div>
            );
          })}
        </div>

        {showTargetsForm && (
          <form className="cal-stack" style={{ gap: 10, paddingTop: 10, borderTop: '1px solid var(--cal-line)' }} onSubmit={handleTargetsSubmit}>
            <div className="cal-grid-2">
              <label className="cal-field">
                <span className="cal-field-label">Calories (kcal)</span>
                <input
                  type="number"
                  className="cal-input"
                  value={targetCalDraft ?? String(nutritionTargets.calories)}
                  onChange={(e) => setTargetCalDraft(e.target.value)}
                />
              </label>
              <label className="cal-field">
                <span className="cal-field-label">Protein (g)</span>
                <input
                  type="number"
                  className="cal-input"
                  value={targetProDraft ?? String(nutritionTargets.protein)}
                  onChange={(e) => setTargetProDraft(e.target.value)}
                />
              </label>
              <label className="cal-field">
                <span className="cal-field-label">Carbs (g)</span>
                <input
                  type="number"
                  className="cal-input"
                  value={targetCarbDraft ?? String(nutritionTargets.carbs)}
                  onChange={(e) => setTargetCarbDraft(e.target.value)}
                />
              </label>
              <label className="cal-field">
                <span className="cal-field-label">Fat (g)</span>
                <input
                  type="number"
                  className="cal-input"
                  value={targetFatDraft ?? String(nutritionTargets.fat)}
                  onChange={(e) => setTargetFatDraft(e.target.value)}
                />
              </label>
            </div>
            <label className="cal-field">
              <span className="cal-field-label">Water Goal (L)</span>
              <input
                type="number"
                step="0.1"
                className="cal-input"
                value={targetWaterDraft ?? String(nutritionTargets.waterLiters)}
                onChange={(e) => setTargetWaterDraft(e.target.value)}
              />
            </label>
            <button type="submit" className="cal-blue-btn">
              Save Targets
            </button>
          </form>
        )}
      </div>

      {/* Cronometer-Style Tappable Water Glasses Card (IMG_3239) */}
      <div className="cal-card" style={{ gap: 12 }}>
        <div className="cal-row-between">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="cal-icon-quiet"
              aria-label="Add one glass of water"
              style={{ color: '#38bdf8' }}
              onClick={() => onAddWater(Number(glassLiters.toFixed(2)))}
            >
              <Plus size={18} aria-hidden="true" />
            </button>
            <div>
              <strong style={{ display: 'block', fontSize: 15, color: 'var(--cal-ink)' }}>Water</strong>
              <span className="cal-tiny-date">
                {waterMl} / {waterGoalMl} ml
              </span>
            </div>
          </div>
          <span className="cal-tiny-date" style={{ fontWeight: 700, color: '#38bdf8' }}>
            {waterPct}%
          </span>
        </div>

        <div className="cal-water-glasses" role="group" aria-label="Water intake glasses">
          {Array.from({ length: WATER_GLASSES }, (_, idx) => {
            const isFilled = idx < filledGlasses;
            const isNext = idx === filledGlasses;
            return (
              <button
                key={idx}
                type="button"
                className={`cal-water-glass-btn ${isFilled ? 'filled' : ''}`}
                aria-label={`Set water to ${idx + 1} of ${WATER_GLASSES} glasses`}
                aria-pressed={isFilled}
                onClick={() => handleTapWaterGlass(idx)}
              >
                <svg viewBox="0 0 32 42" className="cal-glass-svg" aria-hidden="true">
                  {isFilled && (
                    <path
                      d="M5.5 11 L26.5 11 L24 38 L8 38 Z"
                      fill="rgba(56, 189, 248, 0.42)"
                    />
                  )}
                  <path
                    d="M3 4 L29 4 L25.5 39 L6.5 39 Z"
                    fill="none"
                    stroke={isFilled || isNext ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)'}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />
                  {isNext && (
                    <path
                      d="M16 15 V27 M10 21 H22"
                      stroke="#38bdf8"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  )}
                </svg>
              </button>
            );
          })}
        </div>

        <div className="cal-water-summary-bar">
          <div className="cal-row-between" style={{ fontSize: 12.5 }}>
            <span style={{ fontWeight: 600, color: 'var(--cal-ink)' }}>
              Total Water · <span className="cal-muted-text">{waterToday.toFixed(2)} L</span>
            </span>
            <span className="cal-tiny-date">{waterPct}%</span>
          </div>
          <div className="cal-bar-track">
            <div className="cal-bar-fill" style={{ width: `${waterPct}%`, background: '#38bdf8' }} />
          </div>
        </div>
      </div>

      {/* Zero-Manual-Math Action Bar: Scan Barcode OR Build Meal */}
      <div className="cal-grid-2">
        <button
          type="button"
          className={mode === 'scanner' ? 'cal-blue-btn' : 'cal-white-action-btn'}
          onClick={() => switchMode(mode === 'scanner' ? 'overview' : 'scanner')}
        >
          <ScanBarcode size={18} aria-hidden="true" />
          <span>Scan Barcode</span>
        </button>
        <button
          type="button"
          className={mode === 'builder' ? 'cal-blue-btn' : 'cal-white-action-btn'}
          onClick={() => switchMode(mode === 'builder' ? 'overview' : 'builder')}
        >
          <Utensils size={17} aria-hidden="true" />
          <span>Build Meal</span>
        </button>
      </div>

      {/* ============================================================
          MODE 1: BARCODE SCANNER + AUTO PORTION CALCULATOR
         ============================================================ */}
      {mode === 'scanner' && (
        <div className="cal-card cal-stack" style={{ gap: 12 }}>
          <div className="cal-row-between">
            <div>
              <h3 className="cal-card-title">Scan Packaged Food</h3>
              <p className="cal-card-sub">Point camera at barcode or type digits — just pick your portion.</p>
            </div>
            <button type="button" className="cal-circle-btn" aria-label="Close scanner" onClick={() => switchMode('overview')}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          {!cameraActive ? (
            <button type="button" className="cal-blue-btn" onClick={() => void startCameraScanner()}>
              <Camera size={17} aria-hidden="true" />
              <span>Open Camera Scanner</span>
            </button>
          ) : (
            <div className="cal-camera-wrap">
              <video ref={videoRef} className="cal-camera-video" playsInline muted />
              <div className="cal-camera-reticle" aria-hidden="true" />
              <button type="button" className="cal-soft-btn" onClick={stopCamera} style={{ marginTop: 8 }}>
                Stop Camera
              </button>
            </div>
          )}

          {cameraError && <p className="cal-card-sub" style={{ color: '#fbbf24' }}>{cameraError}</p>}

          {/* Barcode number fallback */}
          <form
            style={{ display: 'flex', gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              void runBarcodeLookup(barcodeInput);
            }}
          >
            <input
              type="text"
              inputMode="numeric"
              className="cal-input"
              placeholder="Or enter barcode (e.g. 5449000000996)"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
            />
            <button type="submit" className="cal-soft-btn" disabled={lookupLoading}>
              {lookupLoading ? '…' : 'Find'}
            </button>
          </form>

          {lookupError && <p className="cal-card-sub" style={{ color: '#ff6b70' }}>{lookupError}</p>}

          {/* Found Product -> Portion Picker Only (ZERO manual calorie entry!) */}
          {scannedItem && scannedUnit && scannedMacros && (
            <div className="cal-portion-box">
              <div>
                <strong style={{ fontSize: 16, color: 'var(--cal-ink)' }}>{scannedItem.name}</strong>
                {scannedItem.brand && <div className="cal-tiny-date">{scannedItem.brand}</div>}
                <div className="cal-tiny-date" style={{ marginTop: 2 }}>
                  Per 100g: {scannedItem.per100g.calories} kcal · P {scannedItem.per100g.protein}g · C {scannedItem.per100g.carbs}g · F {scannedItem.per100g.fat}g
                </div>
              </div>

              <div className="cal-grid-2">
                <label className="cal-field">
                  <span className="cal-field-label">Portion Eaten</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    className="cal-input"
                    value={scannedQty}
                    onChange={(e) => setScannedQty(e.target.value)}
                  />
                </label>
                <label className="cal-field">
                  <span className="cal-field-label">Unit</span>
                  <select
                    className="cal-input"
                    value={scannedUnitIdx}
                    onChange={(e) => setScannedUnitIdx(Number(e.target.value))}
                  >
                    {scannedItem.units.map((u, i) => (
                      <option key={u.label} value={i}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="cal-macro-preview">
                <strong>{scannedMacros.calories} kcal</strong>
                <span>P {Math.round(scannedMacros.protein)}g</span>
                <span>C {Math.round(scannedMacros.carbs)}g</span>
                <span>F {Math.round(scannedMacros.fat)}g</span>
              </div>

              <div className="cal-seg-row">
                <button type="button" className="cal-red-btn" style={{ flex: 1 }} onClick={handleLogScannedDirectly}>
                  Log Food
                </button>
                <button type="button" className="cal-soft-btn" onClick={handleAddScannedToMeal}>
                  + To Meal
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          MODE 2: MEAL BUILDER (Eggs + Rice + Oil -> Auto-Calculates!)
         ============================================================ */}
      {mode === 'builder' && (
        <div className="cal-card cal-stack" style={{ gap: 12 }}>
          <div className="cal-row-between">
            <div>
              <h3 className="cal-card-title">Build Meal</h3>
              <p className="cal-card-sub">Add ingredients (eggs, rice, oil…) and pick portions — totals calculate automatically.</p>
            </div>
            <button type="button" className="cal-circle-btn" aria-label="Close meal builder" onClick={() => switchMode('overview')}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          {/* Meal Slot Selector */}
          <div className="cal-seg-row">
            {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                className={`cal-seg-btn ${mealType === slot ? 'active' : ''}`}
                style={{ textTransform: 'capitalize', fontSize: 12.5 }}
                onClick={() => setMealType(slot)}
              >
                {slot}
              </button>
            ))}
          </div>

          {/* Current Ingredients in This Meal */}
          {mealIngredients.length > 0 && (
            <div className="cal-portion-box">
              <div className="cal-hairline-list">
                {mealIngredients.map((ing) => (
                  <div key={ing.id} className="cal-hairline-row" style={{ padding: '8px 0' }}>
                    <div>
                      <strong style={{ display: 'block', fontSize: 14, color: 'var(--cal-ink)' }}>
                        {ing.item.name}
                      </strong>
                      <span className="cal-tiny-date">
                        {ing.qty} {ing.unit.label} · {ing.macros.calories} kcal · P {Math.round(ing.macros.protein)}g · C {Math.round(ing.macros.carbs)}g · F {Math.round(ing.macros.fat)}g
                      </span>
                    </div>
                    <button
                      type="button"
                      className="cal-icon-quiet"
                      aria-label={`Remove ${ing.item.name}`}
                      onClick={() => setMealIngredients((prev) => prev.filter((x) => x.id !== ing.id))}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="cal-macro-preview">
                <strong>Total: {mealTotals.calories} kcal</strong>
                <span>P {mealTotals.protein}g</span>
                <span>C {mealTotals.carbs}g</span>
                <span>F {mealTotals.fat}g</span>
              </div>

              <input
                className="cal-input"
                placeholder="Optional meal name (e.g. Post-Workout Bowl)"
                value={mealNameDraft}
                onChange={(e) => setMealNameDraft(e.target.value)}
              />

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--cal-muted)' }}>
                <input type="checkbox" checked={saveCustomMeal} onChange={(e) => setSaveCustomMeal(e.target.checked)} />
                <span>Save as 1-tap reusable custom meal</span>
              </label>

              <button type="button" className="cal-red-btn" onClick={handleLogBuiltMeal}>
                Log Meal ({mealTotals.calories} kcal)
              </button>
            </div>
          )}

          {/* Portion Picker when an ingredient is tapped */}
          {pickingItem && pickingUnit && pickingMacros ? (
            <div className="cal-portion-box">
              <div className="cal-row-between">
                <strong style={{ fontSize: 15.5, color: 'var(--cal-ink)' }}>{pickingItem.name}</strong>
                <button type="button" className="cal-text-btn" onClick={() => setPickingItem(null)}>
                  Change
                </button>
              </div>
              <div className="cal-grid-2">
                <label className="cal-field">
                  <span className="cal-field-label">Amount</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    className="cal-input"
                    value={pickQty}
                    onChange={(e) => setPickQty(e.target.value)}
                    autoFocus
                  />
                </label>
                <label className="cal-field">
                  <span className="cal-field-label">Unit</span>
                  <select
                    className="cal-input"
                    value={pickUnitIdx}
                    onChange={(e) => setPickUnitIdx(Number(e.target.value))}
                  >
                    {pickingItem.units.map((u, i) => (
                      <option key={u.label} value={i}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="cal-macro-preview">
                <strong>{pickingMacros.calories} kcal</strong>
                <span>P {Math.round(pickingMacros.protein)}g</span>
                <span>C {Math.round(pickingMacros.carbs)}g</span>
                <span>F {Math.round(pickingMacros.fat)}g</span>
              </div>

              <button type="button" className="cal-blue-btn" onClick={handleConfirmAddIngredient}>
                <Plus size={16} aria-hidden="true" />
                <span>Add Ingredient to Meal</span>
              </button>
            </div>
          ) : (
            <>
              {/* Ingredient Search Bar (Whole foods instant + packaged brands via Open Food Facts) */}
              <div className="cal-search-wrap">
                <Search size={16} aria-hidden="true" className="cal-search-icon" />
                <input
                  className="cal-input"
                  style={{ paddingLeft: 38 }}
                  placeholder="Search eggs, rice, olive oil, chicken, oats…"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setOnlineSearched(false);
                  }}
                />
              </div>

              <div className="cal-hairline-list" style={{ maxHeight: 240, overflowY: 'auto' }}>
                {localMatches.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="cal-hairline-btn"
                    onClick={() => startPickingIngredient(item)}
                  >
                    <div style={{ textAlign: 'left' }}>
                      <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--cal-ink)' }}>
                        {item.name}
                      </strong>
                      <span className="cal-tiny-date">
                        {item.per100g.calories} kcal / 100g · P {item.per100g.protein}g
                      </span>
                    </div>
                    <span className="cal-soft-pill" style={{ color: 'var(--cal-blue)' }}>+ Add</span>
                  </button>
                ))}

                {onlineResults.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="cal-hairline-btn"
                    onClick={() => startPickingIngredient(item)}
                  >
                    <div style={{ textAlign: 'left' }}>
                      <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--cal-ink)' }}>
                        {item.name}
                      </strong>
                      <span className="cal-tiny-date">
                        {item.brand ? `${item.brand} · ` : ''}
                        {item.per100g.calories} kcal / 100g · P {item.per100g.protein}g
                      </span>
                    </div>
                    <span className="cal-soft-pill" style={{ color: 'var(--cal-blue)' }}>+ Add</span>
                  </button>
                ))}
              </div>

              {/* Search Packaged Brands Online / Scan Barcode right into meal */}
              <div className="cal-seg-row">
                {searchQuery.trim().length >= 2 && (
                  <button
                    type="button"
                    className="cal-soft-btn"
                    style={{ flex: 1 }}
                    disabled={onlineLoading}
                    onClick={() => void handleSearchPackagedOnline()}
                  >
                    <Globe size={15} aria-hidden="true" />
                    <span>
                      {onlineLoading
                        ? 'Searching…'
                        : onlineSearched
                          ? 'Search Online Again'
                          : `Search "${searchQuery.trim()}" Online`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="cal-soft-btn"
                  style={{ flex: 1 }}
                  onClick={() => switchMode('scanner')}
                >
                  <ScanBarcode size={15} aria-hidden="true" />
                  <span>Scan Barcode</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Saved Reusable Custom Meals (1-tap log!) */}
      {customStaples.length > 0 && (
        <div className="cal-card">
          <div className="cal-section-eyebrow" style={{ marginTop: 0 }}>Saved Custom Meals</div>
          <div className="cal-hairline-list">
            {customStaples.map((st) => (
              <div key={st.id} className="cal-hairline-row">
                <button
                  type="button"
                  className="cal-plain-btn"
                  style={{ flex: 1, textAlign: 'left' }}
                  onClick={() => onQuickLogStaple(st)}
                >
                  <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--cal-ink)' }}>
                    {st.name}
                  </strong>
                  <span className="cal-tiny-date">
                    {st.calories} kcal · P {st.protein}g · C {st.carbs}g · F {st.fat}g
                  </span>
                </button>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button type="button" className="cal-soft-pill-btn" onClick={() => onQuickLogStaple(st)}>
                    + Log
                  </button>
                  <button
                    type="button"
                    className="cal-icon-quiet"
                    aria-label={`Delete saved meal ${st.name}`}
                    onClick={() => onDeleteStaple(st.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cronometer-Style Collapsible Meal Slots (IMG_3239) */}
      <div className="cal-stack" style={{ gap: 10 }}>
        {MEAL_SLOTS.map((slot) => {
          const items = todayFoods.filter((f) => f.meal === slot.id);
          const slotKcal = items.reduce((s, f) => s + f.calories, 0);
          const isOpen = expandedMeals[slot.id];
          return (
            <div key={slot.id} className="cal-card cal-meal-slot-card">
              <div className="cal-row-between">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    className="cal-icon-quiet"
                    aria-label={`Add food to ${slot.label}`}
                    style={{ color: 'var(--cal-blue)' }}
                    onClick={() => {
                      setMealType(slot.id);
                      switchMode('builder');
                    }}
                  >
                    <Plus size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="cal-plain-btn"
                    style={{ textAlign: 'left' }}
                    onClick={() =>
                      setExpandedMeals((prev) => ({ ...prev, [slot.id]: !prev[slot.id] }))
                    }
                  >
                    <strong style={{ fontSize: 15, color: 'var(--cal-ink)' }}>{slot.label}</strong>
                    {slotKcal > 0 && (
                      <span className="cal-tiny-date" style={{ marginLeft: 8 }}>
                        {slotKcal} kcal
                      </span>
                    )}
                  </button>
                </div>
                <button
                  type="button"
                  className="cal-icon-quiet"
                  aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${slot.label}`}
                  onClick={() =>
                    setExpandedMeals((prev) => ({ ...prev, [slot.id]: !prev[slot.id] }))
                  }
                >
                  {isOpen ? <ChevronUp size={17} aria-hidden="true" /> : <ChevronDown size={17} aria-hidden="true" />}
                </button>
              </div>

              {isOpen && items.length > 0 && (
                <div className="cal-hairline-list" style={{ paddingTop: 4 }}>
                  {items.map((f) => (
                    <div key={f.id} className="cal-hairline-row" style={{ padding: '8px 0' }}>
                      <div>
                        <strong style={{ display: 'block', fontSize: 14, color: 'var(--cal-ink)' }}>{f.name}</strong>
                        <span className="cal-tiny-date">
                          {f.calories} kcal · P {f.protein}g · C {f.carbs}g · F {f.fat}g
                        </span>
                      </div>
                      <button
                        type="button"
                        className="cal-icon-quiet"
                        aria-label={`Delete ${f.name}`}
                        onClick={() => onDeleteFood(f.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
};
