export interface FoodPreset {
  name: string;
  serving: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack';
}

/** Curated everyday, gym, BBQ, and Middle Eastern / Kurdish food database for fast Cronometer-style logging. */
export const FOOD_LIBRARY: FoodPreset[] = [
  { name: 'Grilled Chicken Breast', serving: '200g', calories: 330, protein: 62, carbs: 0, fat: 7, meal: 'lunch' },
  { name: 'Smoked Beef Brisket (ESF)', serving: '200g', calories: 560, protein: 48, carbs: 4, fat: 38, meal: 'dinner' },
  { name: 'Smoked Chicken Quarter', serving: '250g', calories: 440, protein: 52, carbs: 2, fat: 24, meal: 'dinner' },
  { name: 'Beef Kabab (2 Skewers)', serving: '180g', calories: 470, protein: 38, carbs: 3, fat: 33, meal: 'lunch' },
  { name: 'Chicken Tikka Skewers', serving: '200g', calories: 340, protein: 54, carbs: 4, fat: 11, meal: 'lunch' },
  { name: 'Chicken Shawarma Wrap', serving: '1 wrap', calories: 520, protein: 36, carbs: 46, fat: 20, meal: 'lunch' },
  { name: 'Cooked Basmati Rice', serving: '200g', calories: 260, protein: 5, carbs: 56, fat: 1, meal: 'lunch' },
  { name: 'Iraqi Samoon Bread', serving: '1 piece', calories: 240, protein: 8, carbs: 48, fat: 2, meal: 'breakfast' },
  { name: 'Whole Eggs (3 Large)', serving: '3 eggs', calories: 215, protein: 18, carbs: 1, fat: 15, meal: 'breakfast' },
  { name: 'Whole Eggs (4 Large)', serving: '4 eggs', calories: 290, protein: 24, carbs: 2, fat: 20, meal: 'breakfast' },
  { name: 'Egg Whites (6)', serving: '200g', calories: 104, protein: 22, carbs: 1, fat: 0, meal: 'breakfast' },
  { name: 'Greek Yogurt (Full Fat)', serving: '200g', calories: 190, protein: 18, carbs: 8, fat: 10, meal: 'snack' },
  { name: 'Labneh + Olive Oil', serving: '100g + 1 tsp', calories: 195, protein: 9, carbs: 5, fat: 15, meal: 'breakfast' },
  { name: 'Hummus Bowl', serving: '100g', calories: 175, protein: 8, carbs: 14, fat: 10, meal: 'snack' },
  { name: 'Lentil Soup (Shorba)', serving: '1 bowl', calories: 210, protein: 13, carbs: 32, fat: 3, meal: 'dinner' },
  { name: 'Rolled Oats (Dry)', serving: '80g', calories: 305, protein: 11, carbs: 54, fat: 5, meal: 'breakfast' },
  { name: 'Whey Protein Scoop', serving: '32g', calories: 125, protein: 25, carbs: 3, fat: 2, meal: 'snack' },
  { name: 'Lean Ground Beef (90/10)', serving: '200g cooked', calories: 420, protein: 52, carbs: 0, fat: 22, meal: 'dinner' },
  { name: 'Grilled Salmon Fillet', serving: '180g', calories: 370, protein: 40, carbs: 0, fat: 22, meal: 'dinner' },
  { name: 'Canned Tuna in Water', serving: '1 can (130g)', calories: 150, protein: 33, carbs: 0, fat: 1, meal: 'lunch' },
  { name: 'Roasted Potatoes', serving: '250g', calories: 230, protein: 5, carbs: 50, fat: 2, meal: 'lunch' },
  { name: 'Sweet Potato (Baked)', serving: '200g', calories: 180, protein: 4, carbs: 41, fat: 0, meal: 'lunch' },
  { name: 'Banana (Medium)', serving: '120g', calories: 105, protein: 1, carbs: 27, fat: 0, meal: 'snack' },
  { name: 'Medjool Dates (3)', serving: '72g', calories: 200, protein: 2, carbs: 54, fat: 0, meal: 'snack' },
  { name: 'Peanut Butter', serving: '2 tbsp (32g)', calories: 190, protein: 8, carbs: 6, fat: 16, meal: 'snack' },
  { name: 'Mixed Almonds / Walnuts', serving: '30g', calories: 185, protein: 6, carbs: 5, fat: 16, meal: 'snack' },
  { name: 'Extra Virgin Olive Oil', serving: '1 tbsp', calories: 120, protein: 0, carbs: 0, fat: 14, meal: 'lunch' },
  { name: 'Whole Milk', serving: '300ml', calories: 185, protein: 10, carbs: 14, fat: 10, meal: 'snack' },
  { name: 'Cottage Cheese', serving: '200g', calories: 195, protein: 24, carbs: 6, fat: 8, meal: 'snack' },
  { name: 'Fattoush / Green Salad', serving: '1 bowl', calories: 140, protein: 3, carbs: 16, fat: 7, meal: 'lunch' },
];
