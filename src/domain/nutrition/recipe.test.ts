import {
  lineFromFood,
  macroSplit,
  recipeDietOf,
  recipePer100Rounded,
  recipeProblem,
  summarizeRecipe,
  RECIPE_LIMITS,
  type RecipeLine,
} from './recipe';

const line = (
  name: string,
  grams: number,
  per100: [number, number, number, number, number],
  diet: RecipeLine['diet'] = 'veg',
): RecipeLine => ({
  ref: name.toLowerCase().replace(/\W+/g, '-'),
  name,
  amount: grams,
  unit: 'g',
  grams,
  per100: {
    kcal: per100[0],
    proteinG: per100[1],
    carbsG: per100[2],
    fatG: per100[3],
    fibreG: per100[4],
  },
  diet,
  source: 'ingredient',
});

// Rajma for four, counted by hand: dry rajma 200 g, oil 30 g, onion 150 g, tomato 200 g.
const RAJMA = [
  line('Rajma, dry', 200, [333, 23.6, 60, 0.8, 24.9]),
  line('Sunflower oil', 30, [884, 0, 0, 100, 0]),
  line('Onion', 150, [40, 1.1, 9.3, 0.1, 1.7]),
  line('Tomato', 200, [18, 0.9, 3.9, 0.2, 1.2]),
];

describe('summarizeRecipe', () => {
  it('adds every ingredient into the pot', () => {
    const s = summarizeRecipe(RAJMA, 4, null);
    // 666 + 265.2 + 60 + 36
    expect(s.total.kcal).toBeCloseTo(1027.2, 5);
    // 47.2 + 0 + 1.65 + 1.8
    expect(s.total.proteinG).toBeCloseTo(50.65, 5);
    expect(s.rawG).toBe(580);
    expect(s.weightG).toBe(580);
    expect(s.weighed).toBe(false);
  });

  it('splits the pot evenly between the people it feeds', () => {
    const s = summarizeRecipe(RAJMA, 4, null);
    expect(s.perServing.kcal).toBeCloseTo(1027.2 / 4, 5);
    expect(s.servingG).toBeCloseTo(145, 5);
  });

  it('keeps calories when cooking changes the weight, and only moves the numbers per 100 g', () => {
    const raw = summarizeRecipe(RAJMA, 4, null);
    const cooked = summarizeRecipe(RAJMA, 4, 1400);
    expect(cooked.total).toEqual(raw.total);
    expect(cooked.perServing).toEqual(raw.perServing);
    expect(cooked.weighed).toBe(true);
    expect(cooked.weightG).toBe(1400);
    expect(cooked.servingG).toBe(350);
    expect(cooked.per100.kcal).toBeCloseTo((1027.2 * 100) / 1400, 5);
    // A 350 g bowl weighed from the pot is exactly one share.
    expect((cooked.per100.kcal * 350) / 100).toBeCloseTo(cooked.perServing.kcal, 5);
  });

  it('ranks where the calories come from, largest first, with shares that add to one', () => {
    const s = summarizeRecipe(RAJMA, 4, null);
    expect(s.contributors.map((c) => c.name)).toEqual([
      'Rajma, dry',
      'Sunflower oil',
      'Onion',
      'Tomato',
    ]);
    expect(s.contributors.reduce((a, c) => a + c.share, 0)).toBeCloseTo(1, 10);
    expect(s.contributors[1]!.kcal).toBeCloseTo(265.2, 5);
  });

  it('leaves lines without an amount out, and gives zeros for an empty pot', () => {
    const s = summarizeRecipe([...RAJMA, { ...RAJMA[0]!, grams: 0 }], 4, null);
    expect(s.rawG).toBe(580);
    const empty = summarizeRecipe([], 4, null);
    expect(empty.total.kcal).toBe(0);
    expect(empty.per100.kcal).toBe(0);
    expect(empty.contributors).toEqual([]);
  });
});

describe('recipe diet', () => {
  it('takes the strictest ingredient', () => {
    expect(recipeDietOf(RAJMA)).toBe('veg');
    expect(recipeDietOf([...RAJMA, line('Egg', 50, [143, 12.6, 0.7, 9.5, 0], 'egg')])).toBe('egg');
    expect(
      recipeDietOf([
        line('Egg', 50, [143, 12.6, 0.7, 9.5, 0], 'egg'),
        line('Chicken breast', 200, [120, 22.5, 0, 2.6, 0], 'nonveg'),
      ]),
    ).toBe('nonveg');
  });
});

describe('recipeProblem', () => {
  const ok = { name: 'Rajma', lines: RAJMA, servings: 4, cookedG: null };
  it('passes a complete recipe', () => {
    expect(recipeProblem(ok)).toBeNull();
    expect(recipeProblem({ ...ok, cookedG: 1400 })).toBeNull();
  });
  it('asks for a name, an ingredient and amounts', () => {
    expect(recipeProblem({ ...ok, name: '  ' })).toMatch(/name/);
    expect(recipeProblem({ ...ok, lines: [] })).toMatch(/at least one ingredient/);
    expect(recipeProblem({ ...ok, lines: [...RAJMA, { ...RAJMA[0]!, grams: 0 }] })).toMatch(
      /needs an amount/,
    );
  });
  it('keeps servings whole and between 1 and 50', () => {
    expect(recipeProblem({ ...ok, servings: 0 })).toMatch(/at least 1/);
    expect(recipeProblem({ ...ok, servings: 2.5 })).toMatch(/at least 1/);
    expect(recipeProblem({ ...ok, servings: 51 })).toMatch(/up to 50/);
  });
  it('catches a cooked weight far from what went in', () => {
    expect(recipeProblem({ ...ok, cookedG: 100 })).toMatch(/far below/);
    expect(recipeProblem({ ...ok, cookedG: 580 * 7 })).toMatch(/far above/);
    expect(recipeProblem({ ...ok, cookedG: 580 * RECIPE_LIMITS.cookedMin })).toBeNull();
  });
  it('limits the number of ingredients and the weight of one', () => {
    const many = Array.from({ length: 41 }, (_, i) => line(`Thing ${i}`, 10, [100, 1, 1, 1, 0]));
    expect(recipeProblem({ ...ok, lines: many })).toMatch(/up to 40/);
    expect(
      recipeProblem({ ...ok, lines: [line('Rice', 10_001, [130, 2.7, 28, 0.3, 0.4])] }),
    ).toMatch(/10 kg/);
  });
  it('refuses numbers per 100 g no food can have', () => {
    // Pure oil pressed into a third of its weight would be 2,650 kcal per 100 g.
    expect(
      recipeProblem({ ...ok, lines: [line('Oil', 300, [884, 0, 0, 100, 0])], cookedG: 100 }),
    ).toMatch(/denser/);
  });
});

describe('saving', () => {
  it('rounds the numbers per 100 g the way foods are kept', () => {
    const r = recipePer100Rounded(RAJMA, null);
    expect(r.per100.kcal).toBe(Math.round((1027.2 / 580) * 100));
    expect(r.weightG).toBe(580);
    expect(r.diet).toBe('veg');
  });
  it('makes a line from a food with its own numbers kept', () => {
    const l = lineFromFood(
      {
        id: 'paneer',
        name: 'Paneer',
        per100: { kcal: 265, proteinG: 18.3, carbsG: 1.2, fatG: 20.8, fibreG: 0 },
        diet: 'veg',
        source: 'ingredient',
      },
      1,
      'katori',
      123.456,
    );
    expect(l).toMatchObject({ ref: 'paneer', amount: 1, unit: 'katori', grams: 123.5 });
    expect(l.per100.kcal).toBe(265);
  });
  it('splits energy between protein, carbs and fat', () => {
    const s = macroSplit({ kcal: 0, proteinG: 25, carbsG: 25, fatG: 0, fibreG: 0 });
    expect(s).toEqual({ protein: 0.5, carbs: 0.5, fat: 0 });
    expect(macroSplit({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 }).protein).toBe(0);
  });
});
