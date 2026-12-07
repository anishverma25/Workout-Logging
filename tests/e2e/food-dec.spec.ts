import { expect, test, type Page } from '@playwright/test';
import { expireTrial, signUpFresh } from './session';

/**
 * Food, December 2026: Quick add (calories only), Create your own at the top of Add food,
 * results each in their own box, the plain food first in search, and the recipe builder in Pro.
 */
const SHOTS = process.env.FOOD_SHOTS;
async function shot(page: Page, name: string, full = false) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full });
}

test('quick add logs just the calories, with an optional name, macros and meal', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signUpFresh(page, { tag: 'quick' });
  await page.goto('/food');
  const row = page.locator('[data-quick-add-row]');
  await row.scrollIntoViewIfNeeded();
  await shot(page, 'food-quick-row');
  await row.locator('[data-quick-add]').click();
  const sheet = page.getByRole('dialog', { name: 'Quick add' });
  // Nothing but the calories is needed.
  await sheet.locator('[data-quick-save]').click();
  await expect(sheet.getByText('Enter the calories.')).toBeVisible();
  await sheet.getByRole('textbox', { name: 'Calories' }).fill('450');
  await sheet.getByRole('textbox', { name: 'Name (optional)' }).fill('Wedding plate');
  await sheet.getByRole('textbox', { name: 'Protein' }).fill('20');
  await sheet.getByRole('radio', { name: 'Dinner' }).click();
  await shot(page, 'food-quick-sheet');
  await sheet.locator('[data-quick-save]').click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText('Wedding plate')).toBeVisible();
  await expect(page.getByText('Quick add', { exact: true }).first()).toBeVisible();
});

test('Add food: create your own at the top, results in their own boxes, honey first', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signUpFresh(page, { tag: 'addfood' });
  await page.goto('/food');
  await page
    .getByRole('button', { name: /^Add food/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: 'Add food' });
  const create = sheet.locator('[data-create-own-food]');
  await expect(create).toBeVisible();
  await shot(page, 'addfood-top');
  // Each search result is its own box, with space between them.
  await sheet.getByRole('searchbox').fill('tofu');
  const items = sheet.locator('[data-result-list] > li');
  await expect(items.first()).toBeVisible();
  const [a, b] = [await items.nth(0).boundingBox(), await items.nth(1).boundingBox()];
  expect(b!.y - (a!.y + a!.height)).toBeGreaterThanOrEqual(6);
  await shot(page, 'addfood-tofu');
  await sheet.getByRole('searchbox').fill('honey');
  await expect(items.first()).toContainText(/^Honey/);
  await shot(page, 'addfood-honey');
  // Create your own opens the form.
  await sheet.getByRole('searchbox').fill('');
  await create.click();
  await expect(page.getByRole('dialog', { name: 'Add your own' })).toBeVisible();
});

test('the recipe builder is Pro; recipes stay loggable', async ({ page }) => {
  test.setTimeout(90_000);
  const email = await signUpFresh(page, { tag: 'recipe-pro' });
  await page.goto('/food/recipe/new');
  await expect(page.locator('[data-recipe-locked]')).toHaveCount(0);
  await expireTrial(email);
  await page.goto('/food');
  await page.reload();
  await page.goto('/food/recipe/new');
  await expect(page.locator('[data-recipe-locked]')).toContainText('Recipe builder');
  await shot(page, 'recipe-locked');
});
