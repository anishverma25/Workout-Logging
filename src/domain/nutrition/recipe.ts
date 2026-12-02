import { roundNutrients, scaleNutrients, sumNutrients, type Food } from './calc';
import type { Nutrients, UnitId } from './types';

/**
 * The person's own recipe (December 2026): any food from the database, in grams or the food's
 * own measure, cooked into a pot that feeds a number of people. Pure maths, no screens.
 *
 * How the best trackers do it, and what this follows:
 * - Ingredients are counted as weighed (raw dal, oil from the bottle), each with its own numbers.
 * - The pot's nutrients are the sum of its ingredients. Cooking changes the weight (water goes in
 *   or boils off), not the calories, so the cooked weight only changes the numbers per 100 g. When
 *   the pot is weighed after cooking, a portion weighed from it is counted exactly; otherwise the
 *   raw weight stands in and a share is the pot divided by the people it feeds.
 * - Every line keeps its own numbers (a snapshot), so the recipe never changes when the library
 *   does, and logs keep their own numbers too, so editing a recipe never rewrites the past.
 */

export type RecipeDiet = 'veg' | 'egg' | 'nonveg';

export interface RecipeLine {
  /** The food it came from: a library id, the person's own food, or `typed:` / `ai:` ones. */
  ref: string;
  name: string;
  /** What the person entered, in `unit` (grams when the unit is g). */
  amount: number;
  unit: UnitId;
  /** The weight it adds to the pot. */
  grams: number;
  /** Its numbers per 100 g, kept with the recipe. */
  per100: Nutrients;
  diet: RecipeDiet;
  /** Where its numbers come from, shown under its name. */
  source: Food['source'] | 'typed';
}

export const RECIPE_LIMITS = {
  /** Lines in one recipe (the server allows 40). */
  lines: 40,
  servings: 50,
  name: 60,
  lineName: 60,
  /** One line up to 10 kg. */
  lineGrams: 10_000,
  /** A cooked pot between 30% and 6 times the raw weight (rice triples, a reduction halves). */
  cookedMin: 0.3,
  cookedMax: 6,
  /** The heaviest pot, as stored (20 kg). */
  potG: 20_000,
} as const;

export class RecipeError extends Error {}

const ZERO: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 };
const DIET_RANK: Record<RecipeDiet, number> = { veg: 0, egg: 1, nonveg: 2 };

/** Nutrients one line adds to the pot. */
export const lineNutrients = (l: Pick<RecipeLine, 'grams' | 'per100'>): Nutrients =>
  scaleNutrients(l.per100, l.grams / 100);

/** The strictest diet of the lines: one egg makes it egg, one piece of chicken non-veg. */
export function recipeDietOf(lines: Pick<RecipeLine, 'diet'>[]): RecipeDiet {
  return lines.reduce<RecipeDiet>((d, l) => (DIET_RANK[l.diet] > DIET_RANK[d] ? l.diet : d), 'veg');
}

export interface RecipeSummary {
  /** The whole pot. */
  total: Nutrients;
  /** Weight of everything that went in. */
  rawG: number;
  /** The weight the numbers per 100 g are taken over: the cooked pot, else the raw weight. */
  weightG: number;
  /** True when the person weighed the cooked pot. */
  weighed: boolean;
  per100: Nutrients;
  /** One share: the pot divided by the people it feeds. */
  perServing: Nutrients;
  servingG: number;
  diet: RecipeDiet;
  /** Lines by the calories they bring, largest first, with their share of the pot. */
  contributors: { index: number; name: string; kcal: number; share: number }[];
}

/**
 * Everything the builder shows, from the lines, the people it feeds and the cooked weight (null
 * when the pot was not weighed). Empty lines are left out; an empty recipe gives zeros.
 */
export function summarizeRecipe(
  lines: RecipeLine[],
  servings: number,
  cookedG: number | null,
): RecipeSummary {
  const used = lines.filter((l) => l.grams > 0);
  const total = used.length ? sumNutrients(used.map(lineNutrients)) : ZERO;
  const rawG = used.reduce((s, l) => s + l.grams, 0);
  const weighed = cookedG !== null && cookedG > 0;
  const weightG = weighed ? cookedG : rawG;
  const people = servings >= 1 ? servings : 1;
  const per100 = weightG > 0 ? scaleNutrients(total, 100 / weightG) : ZERO;
  const totalKcal = total.kcal;
  const contributors = lines
    .map((l, index) => ({ index, name: l.name, kcal: l.grams > 0 ? lineNutrients(l).kcal : 0 }))
    .filter((c) => c.kcal > 0)
    .map((c) => ({ ...c, share: totalKcal > 0 ? c.kcal / totalKcal : 0 }))
    .sort((a, b) => b.kcal - a.kcal || a.index - b.index);
  return {
    total,
    rawG,
    weightG,
    weighed,
    per100,
    perServing: scaleNutrients(total, 1 / people),
    servingG: weightG / people,
    diet: recipeDietOf(used),
    contributors,
  };
}

/**
 * Why the recipe cannot be saved yet, in the person's words, or null when it can. The same rules
 * guard the save in the repository, so a recipe that passes here always saves.
 */
export function recipeProblem(input: {
  name: string;
  lines: RecipeLine[];
  servings: number;
  cookedG: number | null;
}): string | null {
  const name = input.name.trim();
  if (!name) return 'Give your recipe a name.';
  if (name.length > RECIPE_LIMITS.name) return `Keep the name under ${RECIPE_LIMITS.name} letters.`;
  const used = input.lines.filter((l) => l.grams > 0);
  if (used.length === 0) return 'Add at least one ingredient.';
  if (input.lines.length > RECIPE_LIMITS.lines)
    return `A recipe can hold up to ${RECIPE_LIMITS.lines} ingredients.`;
  if (input.lines.some((l) => !(l.grams > 0)))
    return 'Every ingredient needs an amount. Remove the ones you did not use.';
  if (input.lines.some((l) => l.grams > RECIPE_LIMITS.lineGrams))
    return 'One ingredient can weigh up to 10 kg.';
  if (!Number.isInteger(input.servings) || input.servings < 1)
    return 'It should feed at least 1 person.';
  if (input.servings > RECIPE_LIMITS.servings)
    return `It can feed up to ${RECIPE_LIMITS.servings} people.`;
  const s = summarizeRecipe(input.lines, input.servings, input.cookedG);
  if (s.rawG > RECIPE_LIMITS.potG) return 'The whole pot can weigh up to 20 kg.';
  if (input.cookedG !== null) {
    if (!(input.cookedG > 0)) return 'Enter the cooked weight in grams, or leave it empty.';
    if (input.cookedG < s.rawG * RECIPE_LIMITS.cookedMin)
      return `The cooked weight is far below what went in (${Math.round(s.rawG).toLocaleString('en-IN')} g). Check it, or leave it empty.`;
    if (input.cookedG > s.rawG * RECIPE_LIMITS.cookedMax || input.cookedG > RECIPE_LIMITS.potG)
      return `The cooked weight is far above what went in (${Math.round(s.rawG).toLocaleString('en-IN')} g). Check it, or leave it empty.`;
  }
  // The library keeps foods per 100 g within these limits.
  const p = s.per100;
  if (p.kcal > 900 || p.proteinG > 100 || p.carbsG > 100 || p.fatG > 100 || p.fibreG > 100)
    return 'Per 100 g this is denser than any food can be. Check the cooked weight and the amounts.';
  return null;
}

/** The numbers a recipe is saved with: per 100 g, rounded the way every food is kept. */
export function recipePer100Rounded(lines: RecipeLine[], cookedG: number | null) {
  const s = summarizeRecipe(lines, 1, cookedG);
  const n = roundNutrients(s.per100);
  return {
    per100: {
      kcal: Math.min(900, n.kcal),
      proteinG: Math.min(100, n.proteinG),
      carbsG: Math.min(100, n.carbsG),
      fatG: Math.min(100, n.fatG),
      fibreG: Math.min(100, n.fibreG),
    },
    weightG: s.weightG,
    rawG: s.rawG,
    diet: s.diet,
  };
}

/** A line from a food the person picked, for `amount` of `unit` weighing `grams`. */
export function lineFromFood(
  food: Pick<Food, 'id' | 'name' | 'per100' | 'diet' | 'source'>,
  amount: number,
  unit: UnitId,
  grams: number,
): RecipeLine {
  return {
    ref: food.id,
    name: food.name.slice(0, RECIPE_LIMITS.lineName),
    amount,
    unit,
    grams: Math.round(grams * 10) / 10,
    per100: roundNutrients(food.per100),
    diet: food.diet,
    source: food.source,
  };
}

/** Macro split of the pot by energy (4, 4, 9 kcal a gram), for the bar. Sums to 1, or all 0. */
export function macroSplit(n: Nutrients): { protein: number; carbs: number; fat: number } {
  const p = n.proteinG * 4;
  const c = n.carbsG * 4;
  const f = n.fatG * 9;
  const sum = p + c + f;
  return sum > 0
    ? { protein: p / sum, carbs: c / sum, fat: f / sum }
    : { protein: 0, carbs: 0, fat: 0 };
}
