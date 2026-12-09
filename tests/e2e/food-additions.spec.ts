import { expect, test, type Page } from '@playwright/test';
import { signUpFresh } from './session';

/**
 * December 2026 food additions and audit (docs/food-additions.md): new menus and dishes are found
 * and log at their own portions, Indian names find staples, a misleading alias no longer sends
 * a search to the wrong food, and a retired repeat never shows.
 */
const shot = (page: Page, name: string) =>
  process.env.SHOTS_DIR
    ? page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png` })
    : Promise.resolve();

async function search(page: Page, query: string) {
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('searchbox').fill(query);
  const rows = sheet.locator('[data-food-results] [data-food-row]');
  await expect(rows.first()).toBeVisible();
  return rows;
}

async function openProfile(page: Page, query: string, row: RegExp) {
  const sheet = page.getByRole('dialog');
  const rows = await search(page, query);
  await rows.filter({ hasText: row }).first().click();
  await expect(sheet.locator('[data-food-profile]')).toBeVisible();
  return sheet;
}

test('new menus and dishes log at their own portions; Indian names find staples', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await signUpFresh(page, { tag: 'food-additions' });
  await page.goto('/food');
  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('radio', { name: 'Lunch' }).click();

  // A KFC leg by the piece: one entry, not one per order size.
  const kfc = await search(page, 'kfc hot crispy leg');
  await expect(
    kfc.filter({ has: page.getByText('KFC Hot & Crispy Leg', { exact: true }) }),
  ).toHaveCount(1);
  await expect(kfc.filter({ hasText: /Leg 3 pc/ })).toHaveCount(0);
  await shot(page, 'additions-search-kfc');
  await openProfile(page, 'kfc hot crispy leg', /^KFC Hot & Crispy Leg/);
  await expect(sheet.locator('[data-portion-kcal]')).toHaveText('288');
  await shot(page, 'additions-kfc-leg');
  await sheet.locator('[data-profile-action]').click();

  // A dish the file added, with its own recipe estimate note.
  await openProfile(page, 'pyaaz kachori', /^Pyaaz kachori/);
  await expect(sheet.locator('[data-portion-kcal]')).toHaveText('275');
  await expect(sheet.locator('[data-food-profile]')).toContainText('Calculated from a home recipe');
  await shot(page, 'additions-pyaaz-kachori');
  await sheet.locator('[data-profile-action]').click();

  // A drink by the glass.
  await openProfile(page, 'sattu with milk', /^Sattu with milk/);
  await expect(sheet.locator('[data-portion-kcal]')).toHaveText('284');
  await sheet.locator('[data-profile-action]').click();

  // Indian names for staples.
  await expect((await search(page, 'sarson ka tel')).first()).toContainText(/Oil, mustard/);
  await expect((await search(page, 'avalakki')).first()).toContainText('Rice flakes, dry (poha)');
  await expect((await search(page, 'chawli')).first()).toContainText(/Cowpeas/);
  await shot(page, 'additions-search-chawli');

  // A misleading alias is gone: batata vada is not a vada pav.
  const vada = await search(page, 'batata vada');
  await expect(vada.first()).not.toContainText('Vada pav');
  // A repeat with a value that cannot be right never shows.
  const masalaVada = await search(page, 'masala vada');
  await expect(masalaVada.filter({ hasText: /^Masala vada/ })).toHaveCount(1);

  await sheet.locator('[data-log-plate]').click();
  const lunch = page.locator('[data-meal="lunch"]');
  await expect(lunch).toContainText('KFC Hot & Crispy Leg');
  await expect(lunch).toContainText('Pyaaz kachori');
  await expect(lunch).toContainText('Sattu with milk');
  await shot(page, 'additions-lunch');
});
