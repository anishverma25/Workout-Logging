import { WorkoutDatabase } from '../db';
import { customToFood, FOOD_BY_ID } from '../library/foods';
import { INGREDIENT_FOODS, legacyIngredients, recipeLinesOf } from '../library/recipeIngredients';
import { lineFromFood, summarizeRecipe, type RecipeLine } from '@/domain/nutrition/recipe';
import { unitGrams } from '@/domain/nutrition/calc';
import { CustomFood } from '@/domain/models/schemas';
import { FoodError, logFoods, saveCustomFood, saveRecipe } from './food';

/** The recipe builder's saving (December 2026), on a real local database with sync on. */
let db: WorkoutDatabase;
let n = 0;
beforeEach(async () => {
  db = new WorkoutDatabase(`recipe-${++n}`, { syncEnabled: true });
  await db.open();
});
afterEach(async () => {
  await db.delete();
});

const ing = (id: string) => INGREDIENT_FOODS.find((f) => f.id === `ing:${id}`)!;
const grams = (id: string, g: number) => lineFromFood(ing(id), g, 'g', g);

const CHOLE: RecipeLine[] = [
  grams('kabuli-chana', 250),
  lineFromFood(ing('oil'), 2, 'tbsp', unitGrams(ing('oil'), 'tbsp', null)! * 2),
  lineFromFood(ing('onion'), 2, 'piece', 220),
  grams('tomato', 200),
];

describe('the basic ingredients as foods', () => {
  it('are all searchable, with ids that never clash with the library', () => {
    expect(INGREDIENT_FOODS.length).toBeGreaterThan(250);
    for (const f of INGREDIENT_FOODS) {
      expect(f.id.startsWith('ing:')).toBe(true);
      expect(FOOD_BY_ID.has(f.id)).toBe(false);
      expect(f.per100.kcal).toBeGreaterThanOrEqual(0);
      expect(f.per100.kcal).toBeLessThanOrEqual(900);
      // Every unit offered can be measured.
      for (const u of f.units) expect(unitGrams(f, u, null)).toBeGreaterThan(0);
    }
    expect(new Set(INGREDIENT_FOODS.map((f) => f.id)).size).toBe(INGREDIENT_FOODS.length);
  });

  it('measure eggs by the piece and oil by the spoon', () => {
    expect(ing('egg').units[0]).toBe('piece');
    expect(unitGrams(ing('egg'), 'piece', null)).toBe(50);
    expect(ing('oil').units).toContain('tbsp');
    expect(unitGrams(ing('oil'), 'tbsp', null)).toBeCloseTo(13.8, 5);
    expect(ing('egg').diet).toBe('egg');
    expect(ing('chicken').diet).toBe('nonveg');
  });
});

describe('saveRecipe', () => {
  it('saves the pot with its lines, numbers per 100 g, servings and diet', async () => {
    const saved = await saveRecipe(db, {
      name: '  Pindi chole ',
      lines: CHOLE,
      servings: 4,
      cookedG: 1200,
    });
    const s = summarizeRecipe(CHOLE, 4, 1200);
    expect(saved).toMatchObject({
      name: 'Pindi chole',
      kind: 'recipe',
      servings: 4,
      cookedG: 1200,
      diet: 'veg',
      origin: 'user',
    });
    expect(saved.kcal).toBe(Math.round(s.per100.kcal));
    expect(saved.recipeLines).toHaveLength(4);
    // Every line is a basic ingredient, so older app versions still get their ingredient list.
    expect(saved.ingredients?.map((l) => l.id)).toEqual(['kabuli-chana', 'oil', 'onion', 'tomato']);
    // It is queued to sync, and the stored record passes the schema.
    expect(await db.outbox.count()).toBeGreaterThan(0);
    expect(CustomFood.safeParse(await db.customFoods.get(saved.id)).success).toBe(true);
  });

  it('logs a share of the pot and a weighed bowl from it', async () => {
    const saved = await saveRecipe(db, { name: 'Chole', lines: CHOLE, servings: 4, cookedG: 1200 });
    const food = customToFood(saved);
    expect(food.servingG).toBe(300);
    const [share, bowl] = await logFoods(
      db,
      [
        { food, amount: 1, unit: 'share', size: null, oilLevel: null },
        { food, amount: 150, unit: 'g', size: null, oilLevel: null },
      ],
      { date: '2026-12-02', meal: 'lunch' },
    );
    const perShare = summarizeRecipe(CHOLE, 4, 1200).perServing.kcal;
    // Logged from the rounded numbers per 100 g, so within a calorie or two of the exact share.
    expect(Math.abs(share!.kcal - perShare)).toBeLessThanOrEqual(2);
    expect(share!.grams).toBe(300);
    expect(bowl!.kcal).toBe(Math.round((saved.kcal * 150) / 100));
  });

  it('uses the raw weight when the pot was not weighed', async () => {
    const saved = await saveRecipe(db, { name: 'Chole', lines: CHOLE, servings: 4, cookedG: null });
    expect(saved.cookedG).toBe(Math.round(summarizeRecipe(CHOLE, 4, null).rawG * 10) / 10);
  });

  it('keeps any food from the library, with its own numbers, and leaves the old field empty', async () => {
    const paneer = FOOD_BY_ID.get('paneer-bhurji') ?? [...FOOD_BY_ID.values()][0]!;
    const lines = [...CHOLE, lineFromFood(paneer, 100, 'g', 100)];
    const saved = await saveRecipe(db, { name: 'Mix', lines, servings: 2, cookedG: null });
    expect(saved.ingredients).toBeNull();
    expect(saved.recipeLines![4]).toMatchObject({ ref: paneer.id, name: paneer.name });
  });

  it('edits in place, and past logs keep their own numbers', async () => {
    const saved = await saveRecipe(db, { name: 'Chole', lines: CHOLE, servings: 4, cookedG: 1200 });
    const [log] = await logFoods(
      db,
      [{ food: customToFood(saved), amount: 1, unit: 'share', size: null, oilLevel: null }],
      { date: '2026-12-02', meal: 'lunch' },
    );
    const lighter = CHOLE.filter((l) => l.ref !== 'ing:oil');
    const edited = await saveRecipe(
      db,
      { name: 'Chole, less oil', lines: lighter, servings: 4, cookedG: 1150 },
      saved.id,
    );
    expect(edited.id).toBe(saved.id);
    expect(edited.kcal).toBeLessThan(saved.kcal);
    expect((await db.foodLogs.get(log!.id))!.kcal).toBe(log!.kcal);
    expect(await db.customFoods.count()).toBe(1);
  });

  it('refuses what the builder refuses, with the same words', async () => {
    await expect(
      saveRecipe(db, { name: '', lines: CHOLE, servings: 4, cookedG: null }),
    ).rejects.toThrow(FoodError);
    await expect(
      saveRecipe(db, { name: 'X', lines: CHOLE, servings: 4, cookedG: 50 }),
    ).rejects.toThrow(/far below/);
    await expect(
      saveRecipe(db, { name: 'X', lines: [], servings: 4, cookedG: null }),
    ).rejects.toThrow(/at least one ingredient/);
    expect(await db.customFoods.count()).toBe(0);
  });
});

describe('recipes made before the builder', () => {
  it('open in the builder with the same numbers', async () => {
    const old = await saveCustomFood(db, {
      name: 'Mum’s rajma',
      recipe: {
        ingredients: [
          { id: 'rajma', grams: 200 },
          { id: 'onion', grams: 100 },
          { id: 'oil', grams: 30 },
        ],
        cookedG: 1000,
        servings: 4,
      },
    });
    const lines = recipeLinesOf(old);
    expect(lines.map((l) => l.ref)).toEqual(['ing:rajma', 'ing:onion', 'ing:oil']);
    const s = summarizeRecipe(lines, 4, 1000);
    expect(Math.round(s.per100.kcal)).toBe(old.kcal);
    // Saved again from the builder unchanged, the numbers stay the same.
    const again = await saveRecipe(
      db,
      { name: old.name, lines, servings: 4, cookedG: 1000 },
      old.id,
    );
    expect(again.kcal).toBe(old.kcal);
    expect(again.ingredients).toEqual(old.ingredients);
  });

  it('the old field is only filled when every line is a basic ingredient', () => {
    expect(legacyIngredients(CHOLE)).toHaveLength(4);
    expect(legacyIngredients([{ ...CHOLE[0]!, ref: 'typed:abc' }])).toBeNull();
    expect(legacyIngredients([])).toBeNull();
  });
});
