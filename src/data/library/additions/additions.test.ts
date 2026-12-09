import { beforeAll, describe, expect, it } from 'vitest';
import { portionNutrients, portionText, unitGrams, type Food } from '@/domain/nutrition/calc';
import { normalize } from '@/domain/exercises/search';
import { searchFoods } from '@/domain/nutrition/search';
import { FOODS } from '../foods';
import { loadMoreFoods } from '../moreFoods';
import { AUDIT, EXTRA_ALIASES } from '../corrections';
import rows from './rows.json';
import merged from './aliases.json';
import type { AdditionRow } from './index';

const ADDED = rows as unknown as AdditionRow[];
let all: Food[] = [];
let byId = new Map<string, Food>();

beforeAll(async () => {
  const more = await loadMoreFoods();
  const main = new Set(FOODS.map((f) => f.id));
  all = [...FOODS, ...more.filter((f) => !main.has(f.id))];
  byId = new Map(all.map((f) => [f.id, f]));
}, 60_000);

const kcalFor = (id: string, amount: number, unit: Food['units'][number]) => {
  const f = byId.get(id)!;
  const g = unitGrams(f, unit, null)! * amount;
  return Math.round(portionNutrients(f, g).kcal);
};
const firstIds = (q: string, diet: Parameters<typeof searchFoods>[2] = null, n = 5) =>
  searchFoods(all, q, diet, 30)
    .slice(0, n)
    .map((f) => f.id);

describe('food additions, December 2026', () => {
  it('adds every checked row once, with ids no other food uses', () => {
    expect(ADDED.length).toBe(1446);
    const ids = new Set<string>();
    for (const f of [...FOODS, ...all]) ids.add(f.id);
    expect(ids.size).toBe(new Set(all.map((f) => f.id)).size);
    expect(new Set(ADDED.map((r) => r.id)).size).toBe(ADDED.length);
    for (const r of ADDED) expect(byId.get(r.id)?.name).toBe(r.name);
  });

  it('never imports a product twice or a pack the library already has', () => {
    const key = (f: Food) => `${normalize(f.brand ?? '')}|${normalize(f.name)}`;
    const seen = new Map<string, string>();
    for (const f of all) {
      if (f.retired || f.variant) continue;
      if (!ADDED.some((r) => r.id === f.id)) continue;
      const k = key(f);
      expect(seen.get(k), `${f.id} repeats ${seen.get(k)}`).toBeUndefined();
      seen.set(k, f.id);
    }
    // KFC by the piece: the library's own entries stay, the file's 2, 3 ... 12 piece orders are
    // the same food and were not added.
    expect(byId.has('kfc-hot-crispy-1pc')).toBe(true);
    expect(byId.has('kfc-hot-crispy-2-pc')).toBe(false);
    expect(byId.has('kfc-hot-wings-4-pc')).toBe(false);
  });

  it('has possible values that add up (4/4/9) unless printed that way', () => {
    for (const r of ADDED) {
      const { kcal, p, c, f } = r;
      expect(kcal, r.id).toBeGreaterThanOrEqual(0);
      expect(kcal, r.id).toBeLessThanOrEqual(900);
      expect(p + c + f, r.id).toBeLessThanOrEqual(102);
      if (r.printed) continue;
      const fib = r.fibre ?? 0;
      const gap = Math.min(
        Math.abs(kcal - (4 * p + 4 * c + 9 * f)),
        Math.abs(kcal - (4 * p + 4 * Math.max(c - fib, 0) + 2 * fib + 9 * f)),
        Math.abs(kcal - (4 * p + 4 * c + 9 * f + 2 * fib)),
      );
      expect(gap, r.id).toBeLessThanOrEqual(Math.max(12, 0.15 * kcal));
    }
  });

  it('gives every food a portion it can be logged by', () => {
    for (const r of ADDED) {
      const f = byId.get(r.id)!;
      expect(f.units.length, r.id).toBeGreaterThan(0);
      for (const u of f.units) expect(unitGrams(f, u, null), `${r.id} ${u}`).toBeGreaterThan(0);
      expect(f.units.includes(r.ml ? 'ml' : 'g'), r.id).toBe(true);
      expect(f.defaultAmount, r.id).toBeGreaterThan(0);
      if (f.pieceName) expect(f.pieceName[1], r.id).not.toBe('');
    }
  });

  it('matches diet to the name', () => {
    const meat =
      /\b(chicken|mutton|lamb|fish|prawns?|pork|beef|bacon|ham|salami|pepperoni|tuna|sausages?)\b/i;
    const vegWord = /\b(soya|veg|veggie|paneer|mushroom|falafel|cooking paste)\b/i;
    for (const r of ADDED) {
      if (r.diet === 'veg' && meat.test(r.name)) expect(vegWord.test(r.name), r.name).toBe(true);
      if (r.jain) expect(r.diet, r.name).toBe('veg');
    }
    expect(byId.get('mt-ind-almond-croissant')?.diet).toBe('egg');
  });

  it('works out portions in grams, ml, pieces and servings', () => {
    // KFC leg by the piece: the file's own 288 kcal a leg.
    expect(kcalFor('kfc-hot-crispy-leg-1-pc', 1, 'piece')).toBe(288);
    expect(kcalFor('kfc-hot-crispy-leg-1-pc', 3, 'piece')).toBe(864);
    // A six-inch sub, and a footlong as two pieces.
    expect(kcalFor('subway-potato-chilli-cheese-6-inch-sub', 1, 'piece')).toBe(518);
    expect(kcalFor('subway-potato-chilli-cheese-6-inch-sub', 2, 'piece')).toBe(1036);
    // A drink by the glass and by the ml.
    expect(kcalFor('mt-ind-sattu-with-milk', 1, 'serving')).toBe(284);
    expect(kcalFor('mt-ind-sattu-with-milk', 100, 'ml')).toBe(114);
    // A pack in grams.
    expect(kcalFor('b-nestle-maggi-special-masala', 1, 'piece')).toBe(278);
    expect(kcalFor('b-nestle-maggi-special-masala', 35, 'g')).toBe(139);
    const sattu = byId.get('mt-ind-sattu-with-milk')!;
    expect(portionText(1, 'serving', null, sattu)).toBe('1 glass');
  });
});

describe('the December 2026 food audit', () => {
  it('names only foods that exist', () => {
    const ids = [
      ...Object.keys(AUDIT.SAME_FOOD),
      ...Object.keys(AUDIT.FAILED_CHECKS),
      ...Object.keys(AUDIT.RENAMED),
      ...Object.keys(AUDIT.WEIGHT_DOUBTFUL),
      ...AUDIT.OVER_100,
      ...Object.keys(EXTRA_ALIASES),
      ...Object.keys(merged),
    ];
    for (const id of ids) expect(byId.has(id), id).toBe(true);
    // Curated foods are corrected in foods.ts itself, never through the overlay.
    const main = new Set(FOODS.map((f) => f.id));
    for (const id of ids) expect(main.has(id), id).toBe(false);
  });

  it('keeps retired foods by id but out of search', () => {
    for (const id of [...Object.keys(AUDIT.SAME_FOOD), ...Object.keys(AUDIT.FAILED_CHECKS)]) {
      const f = byId.get(id)!;
      expect(f.retired, id).toBeTruthy();
      expect(
        searchFoods(all, f.name, null, 30).some((x) => x.id === id),
        id,
      ).toBe(false);
    }
  });

  it('tells the two recipes of a dish apart', () => {
    expect(firstIds('poha', null, 1)).toEqual(['poha']);
    expect(firstIds('poha databank', null, 3)).toContain('indb-BFP044');
    expect(byId.get('indb-ASC167')?.name).toBe('Sambar, databank recipe');
  });

  it('removed aliases that named a different food', () => {
    const wrong: [string, string][] = [
      ['misal-pav', 'misal pav'],
      ['dal-baati', 'dal baati churma'],
      ['vada-pav', 'batata vada'],
      ['tawa-paratha', 'lachha paratha'],
      ['poha', 'chivda'],
      ['almond-milk', 'badam milk unsweetened'],
      ['kachori', 'pyaaz kachori'],
      ['rabri', 'basundi'],
      ['peanut-chikki', 'gajak'],
      ['tres-leches', 'milk cake'],
      ['chocolate-cake-slice', 'chocolate pastry'],
    ];
    for (const [id, alias] of wrong) expect(byId.get(id)?.aliases, id).not.toContain(alias);
    // The foods those aliases pointed to are their own entries now.
    expect(firstIds('pyaaz kachori', null, 1)).toEqual(['mt-ind-pyaaz-kachori']);
    expect(firstIds('gajak', null, 1)).toEqual(['mt-ind-gajak']);
    expect(firstIds('misal pav', null, 1)).toEqual(['t300-misal-pav']);
  });

  it('finds Indian names for staples, in the right state', () => {
    const cases: [string, string][] = [
      ['arhar', 'usda-16101'],
      ['toor dal raw', 'usda-16101'],
      ['tur dal boiled', 'usda-16102'],
      ['lobia', 'usda-16062'],
      ['chawli', 'usda-16062'],
      ['sarson ka tel', 'usda-04583'],
      ['mungfali ka tel', 'usda-04042'],
      ['groundnut oil', 'usda-04042'],
      ['ankurit moong', 'usda-11043'],
      ['moong sprouts', 'usda-11043'],
      ['dry poha', 'nvif-rice-flakes-dry'],
      ['avalakki', 'nvif-rice-flakes-dry'],
      ['chira', 'nvif-rice-flakes-dry'],
      ['ber', 'mt-ind-ber-indian-jujube'],
      ['shahtoot', 'usda-09190'],
      ['kaccha anda', 'usda-01123'],
    ];
    for (const [q, id] of cases) expect(firstIds(q, null, 3), q).toContain(id);
  });

  it('logs menu items with doubtful weights by the piece, at the menu numbers', () => {
    const f = byId.get('c-starbucks-hazelnut-triangle')!;
    expect(f.units).toEqual(['piece']);
    expect(f.servingOnly).toBe(true);
    expect(Math.round(portionNutrients(f, f.pieceG!).kcal)).toBe(532);
    expect(byId.get('c-starbucks-vanilla-syrup~7.5')?.pieceName?.[0]).toBe('serving');
  });
});
