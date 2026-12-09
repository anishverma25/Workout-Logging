import { test } from 'vitest';
import { writeFileSync } from 'node:fs';
import { FOODS } from '@/data/library/foods';
import { loadMoreFoods } from '@/data/library/moreFoods';

/**
 * Writes the whole food library to the JSON file named by DUMP, for
 * scripts/food-additions/build.py (docs/food-additions.md). Skipped in normal test runs.
 */
test.skipIf(!process.env.DUMP)(
  'dump the food library',
  async () => {
    const more = await loadMoreFoods();
    const main = new Set(FOODS.map((f) => f.id));
    const all = [...FOODS, ...more.filter((f) => !main.has(f.id))];
    const rows = all.map((f) => ({
      id: f.id,
      name: f.name,
      aliases: f.aliases,
      brand: f.brand ?? null,
      source: f.source,
      category: f.category,
      diet: f.diet,
      jain: f.jain,
      per100: f.per100,
      units: f.units,
      pieceG: f.pieceG,
      servingG: f.servingG,
      tier: main.has(f.id) ? 'main' : 'more',
      retired: f.retired ?? null,
    }));
    writeFileSync(process.env.DUMP!, JSON.stringify(rows));
  },
  60_000,
);
