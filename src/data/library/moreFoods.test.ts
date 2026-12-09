import { describe, expect, it } from 'vitest';
import { atwaterKcal, unitGrams } from '@/domain/nutrition/calc';
import { spoonMeasure } from './measures';
import { searchFoods } from '@/domain/nutrition/search';
import { FOODS } from './foods';
import { __test, loadMoreFoods } from './moreFoods';

describe('the long tail of the food library', () => {
  it('loads USDA foods and Indian Nutrient Databank dishes', async () => {
    const more = await loadMoreFoods();
    expect(more.filter((f) => f.source === 'usda').length).toBeGreaterThan(8000);
    expect(more.filter((f) => f.source === 'indb').length).toBeGreaterThan(800);
    expect(new Set(more.map((f) => f.id)).size).toBe(more.length);
  });

  it('reads household measures as one piece', () => {
    expect(__test.measure(140, '1 cup, chopped or diced')).toEqual({
      g: 140,
      name: ['cup, chopped or diced', 'cups, chopped or diced'],
    });
    expect(__test.measure(28.35, '1 oz')).toEqual({ g: 28.4, name: ['oz', 'oz'] });
    expect(__test.measure(60, '0.5 cup')?.g).toBe(120);
    expect(__test.measure(null, null)).toBeNull();
  });

  it("starts spoon foods at a spoon, by the food's own main word (December 2026)", async () => {
    expect(spoonMeasure('Honey')?.unit).toBe('tbsp');
    expect(spoonMeasure('Oil, olive, salad or cooking')?.unit).toBe('tsp');
    expect(spoonMeasure('Tomato ketchup')?.unit).toBe('tbsp');
    expect(spoonMeasure('Peanut butter, smooth style')?.unit).toBe('tsp');
    expect(spoonMeasure('Soy sauce made from soy (tamari)')?.unit).toBe('tbsp');
    expect(spoonMeasure('Syrups, maple')?.unit).toBe('tbsp');
    // Dishes named after a spoon food are dishes.
    for (const dish of [
      'Honey chilli potato',
      'Butter chicken',
      'Cookies, butter, commercially prepared',
      'Sauce, pasta, spaghetti/marinara, ready-to-serve',
      'Apple and honey sorbet (Seb aur shehad ka sharbat)',
      'Oil cake',
      'Chilli chicken in sauce',
      'Paneer in tomato sauce',
      'Bread and butter pudding',
      'Peanut butter and jelly sandwich',
    ])
      expect(spoonMeasure(dish), dish).toBeNull();

    const more = await loadMoreFoods();
    const byId = (id: string) => more.find((f) => f.id === id)!;
    const honey = byId('usda-19296');
    expect(honey.units[0]).toBe('tbsp');
    // A tablespoon of honey is about 21 g, about 64 kcal; the cup is still offered.
    const g = unitGrams(honey, 'tbsp', null)!;
    expect(g).toBeGreaterThan(19);
    expect(g).toBeLessThan(23);
    expect(honey.units).toContain('piece');
    expect(byId('indb-BFP602').units.slice(0, 2)).toEqual(['tbsp', 'tsp']);
    expect(byId('indb-ASC266').units[0]).toBe('tbsp');
    // A sensible household measure from USDA stays as it was.
    expect(byId('usda-16124').units[0]).toBe('piece');
    // No spoon food anywhere in the long tail starts at more than about 300 kcal.
    for (const f of more.filter((x) => x.units[0] === 'tbsp' || x.units[0] === 'tsp')) {
      const kcal = (f.defaultAmount * (unitGrams(f, f.units[0]!, null) ?? 0) * f.per100.kcal) / 100;
      expect(kcal, f.name).toBeLessThan(300);
    }
  });

  it('marks meat, fish and egg foods for the diet filter', () => {
    expect(__test.usdaDiet('0500', 'Chicken, broilers or fryers, breast')).toBe('nonveg');
    expect(__test.usdaDiet('2100', 'Fast foods, hamburger')).toBe('veg');
    expect(__test.usdaDiet('2100', 'Fast foods, chicken tenders')).toBe('nonveg');
    expect(__test.usdaDiet('0100', 'Egg, whole, cooked, fried')).toBe('egg');
    expect(__test.usdaDiet('1100', 'Eggplant, raw')).toBe('veg');
  });

  it('keeps the curated library first in search', async () => {
    const all = [...FOODS, ...(await loadMoreFoods())];
    expect(searchFoods(all, 'chicken breast', null)[0]!.id).toBe('chicken-breast');
    expect(searchFoods(all, 'dal', null)[0]!.id).toBe('dal-tadka');
    expect(searchFoods(all, 'roti', null)[0]!.id).toBe('roti');
    // Foods only the long tail has are still found.
    expect(searchFoods(all, 'avocado', null).length).toBeGreaterThan(0);
    // Only a vegetarian spice paste made for cooking chicken (December 2026 additions).
    expect(
      searchFoods(all, 'chicken', 'veg').every(
        (f) => f.diet === 'veg' && /cooking paste/i.test(f.name),
      ),
    ).toBe(true);
  });

  it('every Indian Nutrient Databank dish adds up', async () => {
    for (const f of (await loadMoreFoods()).filter((x) => x.source === 'indb')) {
      if (f.per100.kcal < 20) continue;
      const ratio = atwaterKcal(f.per100) / f.per100.kcal;
      expect(ratio, f.name).toBeGreaterThan(0.8);
      expect(ratio, f.name).toBeLessThan(1.2);
    }
  });
});
