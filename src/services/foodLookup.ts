export interface FoodUnitOption {
  label: string; // e.g. "g", "egg", "tbsp", "cup", "serving"
  grams: number; // grams per 1 unit
}

export interface NutritionItemRef {
  id: string;
  name: string;
  brand?: string;
  barcode?: string;
  source: 'whole-food' | 'openfoodfacts';
  /** Exact macros per 100g (or 100ml for liquids) */
  per100g: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  units: FoodUnitOption[];
  defaultUnitIndex?: number;
  defaultQty?: number;
}

export interface CalculatedMacros {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  grams: number;
}

export interface MealBuilderIngredient {
  id: string;
  item: NutritionItemRef;
  qty: number;
  unit: FoodUnitOption;
  macros: CalculatedMacros;
}

/**
 * USDA-based per-100g whole-food & everyday Middle Eastern/gym ingredient catalog
 * with natural portion units so the user NEVER enters calories or macros manually.
 */
export const WHOLE_FOOD_CATALOG: NutritionItemRef[] = [
  // Eggs & Dairy
  {
    id: 'wf-egg',
    name: 'Whole Egg',
    source: 'whole-food',
    per100g: { calories: 155, protein: 12.6, carbs: 1.1, fat: 10.6 },
    units: [
      { label: 'egg (large)', grams: 50 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 3,
  },
  {
    id: 'wf-egg-white',
    name: 'Egg White',
    source: 'whole-food',
    per100g: { calories: 52, protein: 10.9, carbs: 0.7, fat: 0.2 },
    units: [
      { label: 'egg white', grams: 33 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 4,
  },
  {
    id: 'wf-greek-yogurt',
    name: 'Greek Yogurt (Full Fat)',
    source: 'whole-food',
    per100g: { calories: 97, protein: 9.0, carbs: 3.9, fat: 5.0 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'cup', grams: 200 },
      { label: 'tbsp', grams: 15 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 150,
  },
  {
    id: 'wf-greek-yogurt-0',
    name: 'Greek Yogurt (0% Fat)',
    source: 'whole-food',
    per100g: { calories: 59, protein: 10.2, carbs: 3.6, fat: 0.4 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'cup', grams: 200 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-labneh',
    name: 'Labneh',
    source: 'whole-food',
    per100g: { calories: 154, protein: 8.5, carbs: 4.5, fat: 11.5 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'tbsp', grams: 20 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 100,
  },
  {
    id: 'wf-cottage-cheese',
    name: 'Cottage Cheese',
    source: 'whole-food',
    per100g: { calories: 98, protein: 11.1, carbs: 3.4, fat: 4.3 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'cup', grams: 210 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 150,
  },
  {
    id: 'wf-feta',
    name: 'Feta Cheese',
    source: 'whole-food',
    per100g: { calories: 264, protein: 14.2, carbs: 4.1, fat: 21.3 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'slice', grams: 30 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 50,
  },
  {
    id: 'wf-cheddar',
    name: 'Cheddar Cheese',
    source: 'whole-food',
    per100g: { calories: 403, protein: 24.9, carbs: 1.3, fat: 33.1 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'slice', grams: 28 },
    ],
    defaultUnitIndex: 1,
    defaultQty: 1,
  },
  {
    id: 'wf-mozzarella',
    name: 'Mozzarella Cheese',
    source: 'whole-food',
    per100g: { calories: 280, protein: 27.5, carbs: 3.1, fat: 17.1 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'slice', grams: 28 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 40,
  },
  {
    id: 'wf-milk-whole',
    name: 'Whole Milk',
    source: 'whole-food',
    per100g: { calories: 61, protein: 3.2, carbs: 4.8, fat: 3.3 },
    units: [
      { label: 'ml', grams: 1 },
      { label: 'cup', grams: 240 },
    ],
    defaultUnitIndex: 1,
    defaultQty: 1,
  },
  {
    id: 'wf-milk-skim',
    name: 'Skim / Low-Fat Milk',
    source: 'whole-food',
    per100g: { calories: 42, protein: 3.4, carbs: 5.0, fat: 1.0 },
    units: [
      { label: 'ml', grams: 1 },
      { label: 'cup', grams: 240 },
    ],
    defaultUnitIndex: 1,
    defaultQty: 1,
  },

  // Oils, Fats & Sauces
  {
    id: 'wf-olive-oil',
    name: 'Olive Oil (Extra Virgin)',
    source: 'whole-food',
    per100g: { calories: 884, protein: 0, carbs: 0, fat: 100 },
    units: [
      { label: 'tbsp', grams: 14 },
      { label: 'tsp', grams: 5 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-cooking-oil',
    name: 'Vegetable / Sunflower Oil',
    source: 'whole-food',
    per100g: { calories: 884, protein: 0, carbs: 0, fat: 100 },
    units: [
      { label: 'tbsp', grams: 14 },
      { label: 'tsp', grams: 5 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-butter',
    name: 'Butter',
    source: 'whole-food',
    per100g: { calories: 717, protein: 0.9, carbs: 0.1, fat: 81.1 },
    units: [
      { label: 'tbsp', grams: 14 },
      { label: 'tsp', grams: 5 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-ghee',
    name: 'Ghee (Clarified Butter)',
    source: 'whole-food',
    per100g: { calories: 900, protein: 0, carbs: 0, fat: 99.5 },
    units: [
      { label: 'tbsp', grams: 14 },
      { label: 'tsp', grams: 5 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-peanut-butter',
    name: 'Peanut Butter',
    source: 'whole-food',
    per100g: { calories: 588, protein: 25.1, carbs: 20.0, fat: 50.4 },
    units: [
      { label: 'tbsp', grams: 16 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 2,
  },
  {
    id: 'wf-tahini',
    name: 'Tahini (Sesame Paste)',
    source: 'whole-food',
    per100g: { calories: 595, protein: 17.0, carbs: 21.2, fat: 53.8 },
    units: [
      { label: 'tbsp', grams: 15 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-mayo',
    name: 'Mayonnaise',
    source: 'whole-food',
    per100g: { calories: 680, protein: 1.0, carbs: 0.6, fat: 74.8 },
    units: [
      { label: 'tbsp', grams: 14 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-ketchup',
    name: 'Ketchup',
    source: 'whole-food',
    per100g: { calories: 112, protein: 1.7, carbs: 25.8, fat: 0.1 },
    units: [
      { label: 'tbsp', grams: 17 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-honey',
    name: 'Honey',
    source: 'whole-food',
    per100g: { calories: 304, protein: 0.3, carbs: 82.4, fat: 0 },
    units: [
      { label: 'tbsp', grams: 21 },
      { label: 'tsp', grams: 7 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },

  // Proteins (Meat, Poultry, Fish, Supplements)
  {
    id: 'wf-chicken-breast-cooked',
    name: 'Chicken Breast (Cooked / Grilled)',
    source: 'whole-food',
    per100g: { calories: 165, protein: 31.0, carbs: 0, fat: 3.6 },
    units: [{ label: 'g', grams: 1 }],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-chicken-breast-raw',
    name: 'Chicken Breast (Raw)',
    source: 'whole-food',
    per100g: { calories: 120, protein: 22.5, carbs: 0, fat: 2.6 },
    units: [{ label: 'g', grams: 1 }],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-chicken-thigh-cooked',
    name: 'Chicken Thigh (Cooked, Boneless)',
    source: 'whole-food',
    per100g: { calories: 209, protein: 26.0, carbs: 0, fat: 10.9 },
    units: [{ label: 'g', grams: 1 }],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-ground-beef-90',
    name: 'Lean Ground Beef (90/10 Cooked)',
    source: 'whole-food',
    per100g: { calories: 217, protein: 26.1, carbs: 0, fat: 11.7 },
    units: [{ label: 'g', grams: 1 }],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-ground-beef-80',
    name: 'Ground Beef (80/20 Cooked)',
    source: 'whole-food',
    per100g: { calories: 254, protein: 25.5, carbs: 0, fat: 16.0 },
    units: [{ label: 'g', grams: 1 }],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-steak',
    name: 'Beef Steak (Sirloin / Ribeye Lean)',
    source: 'whole-food',
    per100g: { calories: 206, protein: 27.3, carbs: 0, fat: 10.1 },
    units: [{ label: 'g', grams: 1 }],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-brisket',
    name: 'Smoked Beef Brisket',
    source: 'whole-food',
    per100g: { calories: 280, protein: 24.0, carbs: 1.5, fat: 19.0 },
    units: [{ label: 'g', grams: 1 }],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-beef-kabab',
    name: 'Beef Kabab (Grilled)',
    source: 'whole-food',
    per100g: { calories: 261, protein: 21.1, carbs: 1.7, fat: 18.3 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'skewer', grams: 90 },
    ],
    defaultUnitIndex: 1,
    defaultQty: 2,
  },
  {
    id: 'wf-chicken-tikka',
    name: 'Chicken Tikka',
    source: 'whole-food',
    per100g: { calories: 170, protein: 27.0, carbs: 2.0, fat: 5.5 },
    units: [{ label: 'g', grams: 1 }],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-salmon',
    name: 'Salmon Fillet (Cooked)',
    source: 'whole-food',
    per100g: { calories: 208, protein: 20.4, carbs: 0, fat: 13.4 },
    units: [{ label: 'g', grams: 1 }],
    defaultUnitIndex: 0,
    defaultQty: 180,
  },
  {
    id: 'wf-tuna-water',
    name: 'Tuna (Canned in Water, Drained)',
    source: 'whole-food',
    per100g: { calories: 116, protein: 25.5, carbs: 0, fat: 0.8 },
    units: [
      { label: 'can (130g)', grams: 130 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-whey',
    name: 'Whey Protein Powder',
    source: 'whole-food',
    per100g: { calories: 390, protein: 78.0, carbs: 9.0, fat: 5.5 },
    units: [
      { label: 'scoop (32g)', grams: 32 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },

  // Carbs, Rice, Breads & Legumes
  {
    id: 'wf-white-rice-cooked',
    name: 'White Rice (Cooked)',
    source: 'whole-food',
    per100g: { calories: 130, protein: 2.7, carbs: 28.2, fat: 0.3 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'cup cooked', grams: 160 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-basmati-cooked',
    name: 'Basmati Rice (Cooked)',
    source: 'whole-food',
    per100g: { calories: 130, protein: 2.6, carbs: 28.0, fat: 0.4 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'cup cooked', grams: 160 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-rice-dry',
    name: 'White / Basmati Rice (Dry Uncooked)',
    source: 'whole-food',
    per100g: { calories: 365, protein: 7.1, carbs: 80.0, fat: 0.7 },
    units: [{ label: 'g', grams: 1 }],
    defaultUnitIndex: 0,
    defaultQty: 80,
  },
  {
    id: 'wf-oats-dry',
    name: 'Rolled Oats (Dry)',
    source: 'whole-food',
    per100g: { calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'cup', grams: 80 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 80,
  },
  {
    id: 'wf-pasta-cooked',
    name: 'Pasta (Cooked)',
    source: 'whole-food',
    per100g: { calories: 158, protein: 5.8, carbs: 30.9, fat: 0.9 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'cup', grams: 140 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-potato',
    name: 'Potato (Boiled / Baked)',
    source: 'whole-food',
    per100g: { calories: 87, protein: 1.9, carbs: 20.1, fat: 0.1 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'medium potato', grams: 170 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 250,
  },
  {
    id: 'wf-sweet-potato',
    name: 'Sweet Potato (Baked)',
    source: 'whole-food',
    per100g: { calories: 90, protein: 2.0, carbs: 20.7, fat: 0.2 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'medium', grams: 150 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },
  {
    id: 'wf-samoon',
    name: 'Iraqi Samoon Bread',
    source: 'whole-food',
    per100g: { calories: 268, protein: 8.9, carbs: 53.0, fat: 2.2 },
    units: [
      { label: 'piece', grams: 90 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-bread-slice',
    name: 'Bread (Toast / Sourdough Slice)',
    source: 'whole-food',
    per100g: { calories: 265, protein: 9.0, carbs: 49.0, fat: 3.2 },
    units: [
      { label: 'slice', grams: 35 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 2,
  },
  {
    id: 'wf-pita',
    name: 'Pita / Tortilla Wrap',
    source: 'whole-food',
    per100g: { calories: 275, protein: 9.1, carbs: 55.7, fat: 1.2 },
    units: [
      { label: 'wrap', grams: 60 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-hummus',
    name: 'Hummus',
    source: 'whole-food',
    per100g: { calories: 166, protein: 7.9, carbs: 14.3, fat: 9.6 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'tbsp', grams: 15 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 100,
  },
  {
    id: 'wf-lentils',
    name: 'Lentils (Cooked)',
    source: 'whole-food',
    per100g: { calories: 116, protein: 9.0, carbs: 20.1, fat: 0.4 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'cup', grams: 200 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 200,
  },

  // Fruits, Nuts & Vegetables
  {
    id: 'wf-banana',
    name: 'Banana',
    source: 'whole-food',
    per100g: { calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3 },
    units: [
      { label: 'medium', grams: 118 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-apple',
    name: 'Apple',
    source: 'whole-food',
    per100g: { calories: 52, protein: 0.3, carbs: 13.8, fat: 0.2 },
    units: [
      { label: 'medium', grams: 180 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-dates',
    name: 'Medjool Dates',
    source: 'whole-food',
    per100g: { calories: 277, protein: 1.8, carbs: 75.0, fat: 0.2 },
    units: [
      { label: 'date', grams: 24 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 3,
  },
  {
    id: 'wf-avocado',
    name: 'Avocado',
    source: 'whole-food',
    per100g: { calories: 160, protein: 2.0, carbs: 8.5, fat: 14.7 },
    units: [
      { label: 'half', grams: 75 },
      { label: 'medium', grams: 150 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-almonds',
    name: 'Almonds',
    source: 'whole-food',
    per100g: { calories: 579, protein: 21.2, carbs: 21.6, fat: 49.9 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'handful (30g)', grams: 30 },
    ],
    defaultUnitIndex: 1,
    defaultQty: 1,
  },
  {
    id: 'wf-walnuts',
    name: 'Walnuts',
    source: 'whole-food',
    per100g: { calories: 654, protein: 15.2, carbs: 13.7, fat: 65.2 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'handful (30g)', grams: 30 },
    ],
    defaultUnitIndex: 1,
    defaultQty: 1,
  },
  {
    id: 'wf-tomato',
    name: 'Tomato',
    source: 'whole-food',
    per100g: { calories: 18, protein: 0.9, carbs: 3.9, fat: 0.2 },
    units: [
      { label: 'medium', grams: 120 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-cucumber',
    name: 'Cucumber',
    source: 'whole-food',
    per100g: { calories: 15, protein: 0.7, carbs: 3.6, fat: 0.1 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'medium', grams: 150 },
    ],
    defaultUnitIndex: 1,
    defaultQty: 1,
  },
  {
    id: 'wf-onion',
    name: 'Onion',
    source: 'whole-food',
    per100g: { calories: 40, protein: 1.1, carbs: 9.3, fat: 0.1 },
    units: [
      { label: 'medium', grams: 110 },
      { label: 'g', grams: 1 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 1,
  },
  {
    id: 'wf-broccoli',
    name: 'Broccoli',
    source: 'whole-food',
    per100g: { calories: 34, protein: 2.8, carbs: 6.6, fat: 0.4 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'cup', grams: 90 },
    ],
    defaultUnitIndex: 0,
    defaultQty: 150,
  },
  {
    id: 'wf-spinach',
    name: 'Spinach',
    source: 'whole-food',
    per100g: { calories: 23, protein: 2.9, carbs: 3.6, fat: 0.4 },
    units: [
      { label: 'g', grams: 1 },
      { label: 'handful', grams: 40 },
    ],
    defaultUnitIndex: 1,
    defaultQty: 1,
  },
];

export function calculatePortionMacros(
  item: NutritionItemRef,
  qty: number,
  unit: FoodUnitOption
): CalculatedMacros {
  const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const grams = Math.round(safeQty * unit.grams * 10) / 10;
  const factor = grams / 100;
  return {
    grams,
    calories: Math.round(item.per100g.calories * factor),
    protein: Math.round(item.per100g.protein * factor * 10) / 10,
    carbs: Math.round(item.per100g.carbs * factor * 10) / 10,
    fat: Math.round(item.per100g.fat * factor * 10) / 10,
  };
}

export function sumMealMacros(items: MealBuilderIngredient[]): {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
} {
  const totals = items.reduce(
    (acc, ing) => ({
      calories: acc.calories + ing.macros.calories,
      protein: acc.protein + ing.macros.protein,
      carbs: acc.carbs + ing.macros.carbs,
      fat: acc.fat + ing.macros.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
  return {
    calories: Math.round(totals.calories),
    protein: Math.round(totals.protein),
    carbs: Math.round(totals.carbs),
    fat: Math.round(totals.fat),
  };
}

export function searchLocalWholeFoods(query: string): NutritionItemRef[] {
  const q = query.trim().toLowerCase();
  if (!q) return WHOLE_FOOD_CATALOG.slice(0, 12);
  const terms = q.split(/\s+/).filter(Boolean);
  return WHOLE_FOOD_CATALOG.filter((item) => {
    const hay = `${item.name} ${item.brand ?? ''}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  }).slice(0, 18);
}

interface OffProductRaw {
  code?: string;
  product_name?: string;
  brands?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  nutriments?: Record<string, number | string | undefined>;
}

function numField(obj: Record<string, number | string | undefined> | undefined, key: string): number {
  if (!obj) return 0;
  const v = Number(obj[key]);
  return Number.isFinite(v) && v >= 0 ? v : 0;
}

function normalizeOpenFoodFactsProduct(raw: OffProductRaw, fallbackCode?: string): NutritionItemRef | null {
  const name = (raw.product_name || '').trim();
  if (!name) return null;

  const nut = raw.nutriments;
  const kcal =
    numField(nut, 'energy-kcal_100g') ||
    Math.round(numField(nut, 'energy-kj_100g') / 4.184) ||
    numField(nut, 'energy-kcal');
  const protein = numField(nut, 'proteins_100g') || numField(nut, 'proteins');
  const carbs = numField(nut, 'carbohydrates_100g') || numField(nut, 'carbohydrates');
  const fat = numField(nut, 'fat_100g') || numField(nut, 'fat');

  const units: FoodUnitOption[] = [{ label: 'g / ml', grams: 1 }];
  const servingQty = Number(raw.serving_quantity);
  if (Number.isFinite(servingQty) && servingQty >= 5 && servingQty <= 1000) {
    const srvLabel = raw.serving_size ? `serving (${raw.serving_size})` : `serving (${Math.round(servingQty)}g)`;
    units.unshift({ label: srvLabel, grams: servingQty });
  }

  const brand = (raw.brands || '').split(',')[0]?.trim() || undefined;
  const code = String(raw.code || fallbackCode || '').trim() || undefined;

  return {
    id: `off-${code || name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name,
    brand,
    barcode: code,
    source: 'openfoodfacts',
    per100g: {
      calories: Math.round(kcal),
      protein: Math.round(protein * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      fat: Math.round(fat * 10) / 10,
    },
    units,
    defaultUnitIndex: 0,
    defaultQty: units[0].grams === 1 ? 100 : 1,
  };
}

/**
 * Looks up any packaged barcode live via the free public Open Food Facts API (no API key needed).
 */
export async function lookupBarcodeOpenFoodFacts(barcode: string): Promise<NutritionItemRef | null> {
  const clean = barcode.replace(/[^0-9]/g, '');
  if (clean.length < 4) return null;
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json?fields=code,product_name,brands,serving_size,serving_quantity,nutriments`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  const data = (await res.json()) as { status?: number; product?: OffProductRaw };
  if (data.status !== 1 || !data.product) return null;
  return normalizeOpenFoodFactsProduct(data.product, clean);
}

/**
 * Searches packaged branded products live via Open Food Facts.
 */
export async function searchOpenFoodFacts(query: string): Promise<NutritionItemRef[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=8&fields=code,product_name,brands,serving_size,serving_quantity,nutriments`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return [];
  const data = (await res.json()) as { products?: OffProductRaw[] };
  if (!Array.isArray(data.products)) return [];
  const results: NutritionItemRef[] = [];
  for (const p of data.products) {
    const norm = normalizeOpenFoodFactsProduct(p);
    if (norm && norm.per100g.calories > 0) results.push(norm);
  }
  return results;
}
