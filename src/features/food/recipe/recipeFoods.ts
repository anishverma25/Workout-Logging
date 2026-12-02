import { FOODS } from '@/data/library/foods';
import { INGREDIENT_FOODS } from '@/data/library/recipeIngredients';
import { unitGrams, type Food } from '@/domain/nutrition/calc';
import type { RecipeLine } from '@/domain/nutrition/recipe';
import { normalize } from '@/domain/exercises/search';
import type { UnitId } from '@/domain/nutrition/types';

/**
 * What the recipe builder can search (December 2026): the basic ingredients first, then every
 * dish, pack, chain item and the long tail, then the person's own foods. Packs sold only by the
 * piece with no weight (a cup of ice cream) are left out: a recipe is counted in grams.
 */
export function builderPool(input: {
  own: Food[];
  shared: Food[];
  more: Food[];
  /** The recipe being edited, so it cannot be added to itself. */
  editingId: string | null;
}): Food[] {
  const names = new Set(INGREDIENT_FOODS.map((f) => normalize(f.name)));
  const keep = (f: Food) => !f.servingOnly && f.id !== input.editingId;
  // A library food named exactly like a basic ingredient is the same thing: show it once.
  const notDuplicate = (f: Food) => !names.has(normalize(f.name));
  return [
    ...INGREDIENT_FOODS,
    ...input.own.filter(keep),
    ...FOODS.filter((f) => keep(f) && notDuplicate(f)),
    ...input.shared.filter((f) => keep(f) && notDuplicate(f)),
    ...input.more.filter((f) => keep(f) && notDuplicate(f)),
  ];
}

/** Basic ingredients rank a little higher: a recipe is made from them. */
export const INGREDIENT_BOOST: ReadonlyMap<string, number> = new Map(
  INGREDIENT_FOODS.map((f) => [f.id, 1]),
);

/** The units a food can be measured in for a recipe, grams always included. */
export function recipeUnits(food: Food, katoriMl: number | null): UnitId[] {
  const units = food.units.filter((u) => {
    const g = unitGrams(food, u, null, katoriMl);
    return g !== null && g > 0;
  });
  return units.includes('g') ? units : [...units, 'g'];
}

/** The grams in `amount` of `unit` of a food, or null when it cannot be measured that way. */
export function gramsOf(
  food: Food,
  amount: number,
  unit: UnitId,
  katoriMl: number | null,
): number | null {
  if (!(amount > 0)) return null;
  const one = unitGrams(food, unit, null, katoriMl);
  return one === null || !(one > 0) ? null : one * amount;
}

/** What a person usually starts with: grams for most things, one piece of what comes in pieces. */
export function startingAmount(food: Food): { amount: number; unit: UnitId } {
  if (food.units[0] === 'piece' && food.pieceG) return { amount: 1, unit: 'piece' };
  if (food.units[0] === 'ml') return { amount: 100, unit: 'ml' };
  return { amount: 100, unit: 'g' };
}

/** The food a saved line came from, rebuilt from the numbers the line kept. */
export function foodOfLine(line: RecipeLine, found: Food | undefined): Food {
  if (found) return { ...found, per100: line.per100 };
  return {
    id: line.ref,
    name: line.name,
    aliases: [],
    category: 'basic',
    region: 'all',
    meals: ['breakfast', 'lunch', 'snacks', 'dinner'],
    diet: line.diet,
    jain: false,
    per100: line.per100,
    fatPer100: null,
    units: ['g'],
    defaultAmount: 100,
    density: 1,
    pieceG: null,
    pieceName: null,
    servingG: null,
    source: line.source === 'typed' ? 'custom' : line.source,
    recipe: null,
  };
}

/** Short names for where a line's numbers come from. */
export const SOURCE_SHORT: Record<RecipeLine['source'], string> = {
  recipe: 'Home recipe',
  ingredient: 'USDA',
  label: 'Pack label',
  chain: 'Chain menu',
  usda: 'USDA',
  indb: 'Indian Nutrient Databank',
  off: 'Open Food Facts',
  ai: 'Macrotrophy AI',
  custom: 'Your food',
  custom_recipe: 'Your recipe',
  community: 'Member label',
  typed: 'Your numbers',
};
