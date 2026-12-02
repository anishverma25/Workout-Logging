import type { CustomFood } from '@/domain/models/schemas';
import type { Food } from '@/domain/nutrition/calc';
import type { RecipeLine } from '@/domain/nutrition/recipe';
import type { Ingredient, UnitId } from '@/domain/nutrition/types';
import { RECIPE_INGREDIENTS, recipeDiet } from './foods';
import { INGREDIENTS } from './ingredients';

/**
 * The basic ingredients (raw dal, rice, oil, onion; USDA and IFCT values) as foods the recipe
 * builder can search, next to every dish, pack and chain item in the library (December 2026).
 * Ids are `ing:<ingredient>` so they never clash with a library food of the same name.
 */

/** One piece, for ingredients people count rather than weigh (USDA medium sizes). */
const PIECE_G: Partial<Record<string, number>> = {
  egg: 50,
  'egg-white': 33,
  onion: 110,
  tomato: 120,
  potato: 170,
  banana: 118,
  lemon: 48,
  'green-chilli': 5,
  garlic: 3,
  shallots: 10,
  'sweet-potato': 130,
};
const PIECE_NAME: Partial<Record<string, [string, string]>> = {
  egg: ['egg', 'eggs'],
  'egg-white': ['egg white', 'egg whites'],
  garlic: ['clove', 'cloves'],
  'green-chilli': ['chilli', 'chillies'],
  lemon: ['lemon', 'lemons'],
};

/** Fats are spooned; milks are poured. Other ingredients are weighed. */
function measuresOf(
  id: string,
  ing: Ingredient,
): Pick<Food, 'units' | 'density' | 'pieceG' | 'pieceName'> {
  const piece = PIECE_G[id] ?? null;
  if (piece)
    return { units: ['piece', 'g'], density: 1, pieceG: piece, pieceName: PIECE_NAME[id] ?? null };
  if (ing.fatG >= 80)
    return { units: ['g', 'tbsp', 'tsp'], density: 0.92, pieceG: null, pieceName: null };
  if (/milk/i.test(ing.name) && !/powder|condensed|chocolate|evaporated/i.test(ing.name))
    return { units: ['ml', 'g', 'cup'], density: 1.03, pieceG: null, pieceName: null };
  if (/^(sugar|honey|brown-sugar|ketchup)$/.test(id))
    return {
      units: ['g', 'tbsp', 'tsp'],
      density: id === 'honey' ? 1.42 : id === 'ketchup' ? 1.15 : 0.85,
      pieceG: null,
      pieceName: null,
    };
  return { units: ['g'], density: 1, pieceG: null, pieceName: null };
}

function ingredientFood(id: string, ing: Ingredient): Food {
  return {
    id: `ing:${id}`,
    name: ing.name,
    aliases: [],
    category: 'basic',
    region: 'all',
    meals: ['breakfast', 'lunch', 'snacks', 'dinner'],
    diet: recipeDiet([id]),
    jain: false,
    per100: {
      kcal: ing.kcal,
      proteinG: ing.proteinG,
      carbsG: ing.carbsG,
      fatG: ing.fatG,
      fibreG: ing.fibreG,
    },
    fatPer100: null,
    ...measuresOf(id, ing),
    defaultAmount: 1,
    servingG: null,
    source: 'ingredient',
    recipe: null,
  };
}

export const INGREDIENT_FOODS: Food[] = RECIPE_INGREDIENTS.map((i) => ingredientFood(i.id, i));

/**
 * The lines of a saved recipe, ready for the builder. Recipes made before December 2026 kept only
 * ingredient ids and grams; they become lines with the ingredient's current numbers, exactly as
 * they were counted when saved.
 */
export function recipeLinesOf(c: CustomFood): RecipeLine[] {
  if (c.recipeLines?.length) return c.recipeLines.map((l) => ({ ...l }) as RecipeLine);
  const all = INGREDIENTS as Record<string, Ingredient>;
  return (c.ingredients ?? []).flatMap((l) => {
    const ing = all[l.id];
    if (!ing) return [];
    const unit: UnitId = 'g';
    return [
      {
        ref: `ing:${l.id}`,
        name: ing.name.slice(0, 60),
        amount: l.grams,
        unit,
        grams: l.grams,
        per100: {
          kcal: ing.kcal,
          proteinG: ing.proteinG,
          carbsG: ing.carbsG,
          fatG: ing.fatG,
          fibreG: ing.fibreG,
        },
        diet: recipeDiet([l.id]),
        source: 'ingredient' as const,
      },
    ];
  });
}

/**
 * The older `ingredients` field, for app versions that read it: filled only when every line is a
 * basic ingredient weighed in grams, else null (older versions then simply show no lines).
 */
export function legacyIngredients(lines: RecipeLine[]): { id: string; grams: number }[] | null {
  const all = INGREDIENTS as Record<string, Ingredient>;
  const out: { id: string; grams: number }[] = [];
  for (const l of lines) {
    const id = l.ref.startsWith('ing:') ? l.ref.slice(4) : null;
    if (!id || !all[id]) return null;
    out.push({ id, grams: Math.round(l.grams * 10) / 10 });
  }
  return out.length ? out : null;
}
