import { expect, test, type Page } from '@playwright/test';
import { startWithDemo } from './session';
import { audit } from './layoutAudit';

/**
 * December release 3: the recipe builder (full page), import from any other app, and own
 * exercises with detailed muscles shared with everyone. Each flow also runs the layout audit
 * at phone and desktop widths.
 */

const WIDTHS = [360, 393, 1440] as const;

async function auditAt(page: Page, scopeSel = 'main') {
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: w > 1000 ? 900 : 844 });
    await page.waitForTimeout(150);
    const problems = await page.evaluate(audit, { screenW: w, scopeSel });
    expect(problems, `layout at ${w}px`).toEqual([]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

const amountInput = (page: Page) =>
  page.locator('[data-recipe-amount-input] input, input[data-recipe-amount-input]').first();

async function addFromLibrary(page: Page, query: string, amount: string) {
  await page.locator('[data-recipe-add]').click();
  await expect(page.locator('[data-recipe-search]')).toBeVisible();
  await page.getByRole('searchbox').fill(query);
  // Wait for this search's results, not the starter list shown before it.
  await page
    .locator('[data-recipe-results] [data-recipe-food]')
    .filter({ hasText: new RegExp(query.split(' ')[0]!, 'i') })
    .first()
    .click();
  await expect(page.locator('[data-recipe-amount]')).toBeVisible();
  // Foods measured only in grams have no unit choice.
  const grams = page.getByRole('radio', { name: 'grams', exact: true });
  if (await grams.count()) await grams.click();
  await amountInput(page).fill(amount);
  await page.locator('[data-recipe-amount-done]').click();
  await expect(page.locator('[data-recipe-builder]')).toBeVisible();
}

test('the recipe builder makes, saves, edits and logs a home recipe', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await startWithDemo(page);
  await page.goto('/food');
  await page.getByRole('link', { name: /Build a recipe/ }).click();
  await expect(page).toHaveURL(/\/food\/recipe\/new/);
  await expect(page.locator('[data-recipe-builder]')).toBeVisible();
  // Full page: no tab bar, an empty prompt instead of a block of zeros, Save off.
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  await expect(page.locator('[data-recipe-summary-empty]')).toBeVisible();
  await expect(page.locator('[data-save-recipe]')).toBeDisabled();
  await auditAt(page);

  await page
    .locator('[data-recipe-name] input, input[data-recipe-name]')
    .first()
    .fill('House chole');

  // An ingredient the library does not have, typed from its label: 400 kcal per 100 g.
  await page.locator('[data-recipe-add]').click();
  await page.getByRole('searchbox').fill('zzqq house masala');
  await expect(page.locator('[data-recipe-not-found]')).toBeVisible();
  await auditAt(page);
  await page.locator('[data-recipe-typed]').click();
  await expect(page.locator('[data-recipe-typed-form]')).toBeVisible();
  await auditAt(page);
  await page
    .locator('[data-typed-name] input, input[data-typed-name]')
    .first()
    .fill('House masala');
  await page.locator('[data-typed-kcal] input, input[data-typed-kcal]').first().fill('400');
  await page.locator('[data-typed-protein] input, input[data-typed-protein]').first().fill('10');
  await page.locator('[data-typed-carbs] input, input[data-typed-carbs]').first().fill('60');
  await page.locator('[data-typed-fat] input, input[data-typed-fat]').first().fill('12');
  await page.locator('[data-typed-next]').click();
  await expect(page.locator('[data-recipe-amount]')).toBeVisible();
  await amountInput(page).fill('50');
  await expect(page.locator('[data-recipe-adds]')).toContainText('200');
  await page.locator('[data-recipe-amount-done]').click();
  await expect(page.locator('[data-recipe-line]')).toHaveCount(1);

  // The whole pot is exactly what was put in.
  await page.getByRole('radio', { name: 'Whole pot' }).click();
  await expect(page.locator('[data-recipe-kcal]')).toHaveText('200');

  // Library foods by the gram.
  await addFromLibrary(page, 'kabuli', '250');
  await addFromLibrary(page, 'onion', '100');
  await expect(page.locator('[data-recipe-line]')).toHaveCount(3);
  await expect(page.locator('[data-recipe-contributors]')).toBeVisible();
  await auditAt(page);

  // Back from a step returns to the recipe, not out of it.
  await page.locator('[data-recipe-add]').click();
  await expect(page.locator('[data-recipe-search]')).toBeVisible();
  await page.goBack();
  await expect(page.locator('[data-recipe-builder]')).toBeVisible();
  await expect(page.locator('[data-recipe-line]')).toHaveCount(3);

  // Leaving with changes asks first; Keep editing keeps everything.
  await page.goBack();
  const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.locator('[data-recipe-line]')).toHaveCount(3);

  await page.locator('[data-save-recipe]').click();
  await expect(page).toHaveURL(/\/food$/);

  // It opens again from Food settings with its ingredients, and an edit saves.
  await page.getByRole('button', { name: /^Food settings/ }).click();
  const settings = page.getByRole('dialog', { name: 'Food settings' });
  await expect(settings).toContainText('House chole');
  await settings.getByRole('button', { name: 'Edit House chole' }).click();
  await expect(page).toHaveURL(/\/food\/recipe\/[^n]/);
  await expect(page.locator('[data-recipe-line]')).toHaveCount(3);
  await page.locator('[data-recipe-remove]').last().click();
  await expect(page.locator('[data-recipe-line]')).toHaveCount(2);
  await page.locator('[data-save-recipe]').click();
  await expect(page).toHaveURL(/\/food$/);

  // Logged from Add food like any food.
  await page.getByRole('button', { name: 'Add food to dinner' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('searchbox').fill('house chole');
  await sheet.locator('[data-food-results] [data-quick-add]').first().click();
  await sheet.locator('[data-log-plate]').click();
  await expect(page.locator('[data-meal="dinner"]')).toContainText('House chole');
});

const FIX = 'src/domain/import/fixtures';

for (const [file, app] of [
  ['fitbod.csv', 'Fitbod'],
  ['jefit.csv', 'JEFIT'],
  ['lyfta-like.csv', 'Lyfta'],
] as const) {
  test(`imports a ${app} export through the column check`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await startWithDemo(page);
    await page.goto('/import');
    await page.getByRole('radio', { name: /Another app/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('radio', { name: app, exact: true }).click();
    await auditAt(page);
    await page.locator('input[type=file]').setInputFiles(`${FIX}/${file}`);
    const columns = page.locator('[data-import-columns]');
    await expect(columns).toBeVisible();
    await expect(page.locator('[data-import-columns-error]')).toHaveCount(0);
    await expect(page.locator('[data-import-latest]')).toBeVisible();
    await auditAt(page);
    await page.locator('[data-import-columns-next]').click();
    await expect(page.getByRole('heading', { name: 'Check before importing' })).toBeVisible();
    await auditAt(page);
    await page
      .getByRole('button', { name: /^Import/ })
      .last()
      .click();
    await expect(
      page.getByText(new RegExp(`Imported from ${app}|from ${app}`)).first(),
    ).toBeVisible({ timeout: 15_000 });
  });
}

test('a wrong column is fixed on the column check, and the preview follows', async ({ page }) => {
  test.setTimeout(120_000);
  await startWithDemo(page);
  await page.goto('/import');
  await page.getByRole('radio', { name: /Another app/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('radio', { name: 'A spreadsheet', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles(`${FIX}/own-sheet.csv`);
  await expect(page.locator('[data-import-columns]')).toBeVisible();
  const date = page.locator('[data-import-column="date"] select');
  const chosen = await date.inputValue();
  await date.selectOption('');
  await expect(page.locator('[data-import-columns-error]')).toBeVisible();
  await expect(page.locator('[data-import-columns-next]')).toBeDisabled();
  await date.selectOption(chosen);
  await expect(page.locator('[data-import-columns-next]')).toBeEnabled();
});

test('an own exercise with detailed muscles is shared and another member uses it', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await startWithDemo(page);
  await page.goto('/exercises');
  await page
    .getByRole('button', { name: /New exercise|Create|Add exercise/ })
    .first()
    .click();
  const form = page.getByRole('dialog');
  await auditAt(page, 'dialog[open]');
  await form.getByRole('textbox', { name: 'Name' }).fill('Zercher carry walk');
  await form.getByRole('radio', { name: 'Traps', exact: true }).click();
  await form.getByRole('button', { name: 'Forearms', exact: true }).click();
  await form.locator('[data-share-exercise] [role=switch]').click();
  await form.getByRole('button', { name: 'Create exercise' }).click();
  await expect(page.getByText(/to the library for everyone/)).toBeVisible();
  const detail = page.getByRole('dialog', { name: 'Zercher carry walk' });
  await expect(detail).toContainText('Traps');
  await expect(detail).toContainText('Forearms');

  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await other.newPage();
  await startWithDemo(p2);
  await p2.goto('/workout');
  await p2.getByRole('button', { name: 'Start empty workout' }).click();
  await p2.getByRole('button', { name: 'Add exercise' }).click();
  await p2.getByRole('searchbox', { name: 'Search exercises' }).fill('zercher');
  const row = p2.getByRole('button', { name: /Zercher carry walk/ }).first();
  await expect(row).toContainText('Member');
  await expect(row).toContainText('Traps · Barbell');
  await auditAt(p2, 'dialog[open]');
  await row.click();
  await p2.getByRole('button', { name: 'Add 1 exercise' }).click();
  await expect(p2.getByRole('heading', { name: 'Zercher carry walk' })).toBeVisible();
  await other.close();
});
