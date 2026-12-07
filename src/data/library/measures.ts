import type { Food } from '@/domain/nutrition/calc';
import type { FoodCategory, UnitId } from '@/domain/nutrition/types';

/**
 * The measures a food is eaten in, beyond the katori: a plate of biryani or chaat, a bowl of
 * dal or curd, ml of a drink. Weights are typical Indian servings (a full plate, a cereal-size
 * bowl), and the person can always type grams or any number of plates instead.
 */
export const PLATE_G: Partial<Record<FoodCategory, number>> = {
  rice: 300,
  chicken: 250,
  paneer: 250,
  meat: 250,
  fish: 250,
  egg: 250,
  breakfast: 200,
  snack: 200,
};

/** A full restaurant plate of biryani, pulao or fried rice. */
export const RICE_DISH_PLATE_G = 350;

export const BOWL_G: Partial<Record<FoodCategory, number>> = {
  dal: 250,
  sabzi: 250,
  dairy: 250,
  south: 250,
  fruit: 150,
};

/** The food with its extra measures, after its own first unit so the usual default stays. */
export function withMeasures(food: Food): Food {
  const has = (u: UnitId) => food.units.includes(u);
  const named = (food.pieceName ?? []).map((n) => n.toLowerCase());
  const add: UnitId[] = [];
  let plateG: number | null = null;
  let bowlG: number | null = null;
  // A full plate of biryani, pulao or fried rice is bigger than a plate of curry.
  const plate = /biryani|biriyani|pulao|pulav|fried rice/i.test(food.name)
    ? RICE_DISH_PLATE_G
    : PLATE_G[food.category];
  if (plate && has('katori') && !named.some((n) => n.startsWith('plate'))) {
    add.push('plate');
    plateG = plate;
  }
  const bowl = BOWL_G[food.category];
  if (
    bowl &&
    (has('katori') || (food.category === 'fruit' && has('piece'))) &&
    !named.includes('bowl')
  ) {
    add.push('bowl');
    bowlG = bowl;
  }
  if ((has('glass') || has('cup') || food.category === 'drink') && has('g')) add.push('ml');
  if (!add.length) return food;
  const [first, ...rest] = food.units;
  return { ...food, units: [first!, ...add, ...rest], plateG, bowlG };
}

/**
 * Foods eaten by the spoon (December 2026: honey from the reference database offered "1 cup,
 * 1,031 kcal" first, and ketchup a katori). A food counts when its own main word, the last word
 * before any comma ("Oil, olive", "Tomato ketchup", "Peanut butter"), is one of these, so
 * "Honey chilli potato" or "Butter chicken" never do. Densities in g per ml.
 */
const SPOON_WORDS: [RegExp, { density: number; unit: 'tbsp' | 'tsp' }][] = [
  [/^(honey|syrups?|molasses|treacle)$/, { density: 1.42, unit: 'tbsp' }],
  [/^(oils?|ghee|butter|margarine|shortening)$/, { density: 0.92, unit: 'tsp' }],
  [
    /^(jam|jams|jelly|jellies|marmalade|preserves|spreads?|nutella)$/,
    { density: 1.3, unit: 'tbsp' },
  ],
  [
    /^(ketchup|catsup|mayonnaise|mustard|dressings?|vinegar|sriracha)$/,
    { density: 1.05, unit: 'tbsp' },
  ],
];
const SPOON_SAUCE =
  /\b(soy|hot|chil+i|worcestershire|barbecue|fish|hoisin|oyster|teriyaki|mustard)\b/;

export function spoonMeasure(name: string): { density: number; unit: 'tbsp' | 'tsp' } | null {
  const head = name
    .toLowerCase()
    .split(',')[0]!
    .replace(/\([^)]*\)/g, ' ')
    // The main phrase only: "Soy sauce made from soy" is soy sauce, "Chilli chicken in sauce" is
    // chicken.
    .split(/\s+(?:made|with|in|of|from)\s+/)[0]!
    .trim();
  const last = head.split(/\s+/).pop() ?? '';
  // "Soy sauce", "Sauce, hot chile": a sauce only when it is a condiment one, never "Pasta sauce".
  const words = head.split(/\s+/);
  if (/^sauces?$/.test(words[0] ?? '') || /^sauces?$/.test(words.at(-1) ?? ''))
    return SPOON_SAUCE.test(name.toLowerCase()) ? { density: 1.1, unit: 'tbsp' } : null;
  for (const [word, m] of SPOON_WORDS) if (word.test(last)) return m;
  return null;
}
