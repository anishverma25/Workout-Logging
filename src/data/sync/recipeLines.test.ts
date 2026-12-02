import { createTestServer, PGliteRemote, type TestServer } from '@/test/server';
import { WorkoutDatabase } from '../db';
import { INGREDIENT_FOODS } from '../library/recipeIngredients';
import { saveRecipe } from '../repositories/food';
import { lineFromFood } from '@/domain/nutrition/recipe';
import { syncOnce } from './engine';

/** Migration 0043 (December 2026): recipe builder lines sync between devices. */
let server: TestServer;
let user: string;
let other: string;
let n = 0;
const open: WorkoutDatabase[] = [];

async function device(): Promise<WorkoutDatabase> {
  const db = new WorkoutDatabase(`recipe-sync-${++n}`, { syncEnabled: true });
  await db.open();
  open.push(db);
  return db;
}

beforeAll(async () => {
  server = await createTestServer();
  user = await server.createUser('cook@example.com');
  other = await server.createUser('other@example.com');
}, 30_000);
afterAll(async () => {
  for (const db of open) await db.delete();
  await server.close();
});

const ing = (id: string) => INGREDIENT_FOODS.find((f) => f.id === `ing:${id}`)!;

it('a recipe made on the phone opens on the laptop with every line', async () => {
  const phone = await device();
  const laptop = await device();
  const remote = new PGliteRemote(server, user);
  const typed = {
    ...lineFromFood(ing('oil'), 20, 'g', 20),
    ref: 'typed:homemade-masala',
    name: 'Homemade garam masala',
    source: 'typed' as const,
  };
  const saved = await saveRecipe(phone, {
    name: 'Dal makhani',
    lines: [
      lineFromFood(ing('rajma'), 150, 'g', 150),
      lineFromFood(ing('butter'), 40, 'g', 40),
      typed,
    ],
    servings: 3,
    cookedG: 900,
  });
  await syncOnce(phone, remote, user);
  await syncOnce(laptop, remote, user);
  const there = await laptop.customFoods.get(saved.id);
  expect(there?.recipeLines).toEqual(saved.recipeLines);
  expect(there).toMatchObject({ name: 'Dal makhani', servings: 3, cookedG: 900, kcal: saved.kcal });
  // Another account never sees it.
  const theirs = await server.asUser(other, (tx) =>
    tx.query('select id from public.custom_foods where id = $1', [saved.id]),
  );
  expect(theirs.rows).toHaveLength(0);
});

it('the server refuses more than 40 lines', async () => {
  const line = { ...lineFromFood(ing('rajma'), 10, 'g', 10) };
  await expect(
    server.asUser(user, (tx) =>
      tx.query(
        `insert into public.custom_foods (id, user_id, name, kind, kcal, protein_g, carbs_g, fat_g,
           fibre_g, diet, recipe_lines, created_at, updated_at)
         values (gen_random_uuid(), $1, 'Too long', 'recipe', 100, 1, 1, 1, 0, 'veg', $2::jsonb,
           now(), now())`,
        [user, JSON.stringify(Array.from({ length: 41 }, () => line))],
      ),
    ),
  ).rejects.toThrow(/recipe_lines/);
});
