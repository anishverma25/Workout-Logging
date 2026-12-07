import { expect, test } from '@playwright/test';
import { signUpFresh } from './session';

/**
 * The release walkthrough (December 2026): full screen, each part with a real screen of the
 * feature, shown once after the update and kept on the "What is new" page. Cycle and health is
 * shown only to women who can use it.
 */

const TITLES = ['Quick add, just the calories', 'The food you meant, first', 'Tag people with @'];
const CYCLE = 'Cycle and health';

test('the walkthrough explains every part of the release and ends on the plans', async ({
  page,
}) => {
  // An account from before the release: new accounts never see it.
  await signUpFresh(page, { tag: 'announce+old' });
  await page.evaluate(() => localStorage.removeItem('overload.whatsNew'));
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'New in Macrotrophy' });
  for (const [i, title] of TITLES.entries()) {
    await expect(dialog.getByText(title, { exact: true })).toBeVisible();
    // Every part has its drawing, says who gets it, and fits the screen without side scroll.
    await expect(dialog.getByRole('img')).toBeVisible();
    await expect(dialog.locator('[data-release-plan]')).not.toBeEmpty();
    const over = await dialog.evaluate((el) => {
      const body = el.querySelector('[data-sheet-body]') ?? el;
      return body.scrollWidth - body.clientWidth;
    });
    expect(over).toBeLessThanOrEqual(1);
    // Full screen, not a sheet.
    const box = await dialog.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual((page.viewportSize()?.height ?? 0) - 1);
    if (i < TITLES.length - 1) await dialog.getByRole('button', { name: 'Next' }).click();
  }
  await dialog.getByRole('button', { name: 'Open Community' }).click();
  await expect(page).toHaveURL(/\/community$/);
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'New in Macrotrophy' })).toHaveCount(0);
});

test('Later closes it for good, and it stays readable from More', async ({ page }) => {
  await signUpFresh(page, { tag: 'announce-later+old' });
  await page.evaluate(() => localStorage.removeItem('overload.whatsNew'));
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'New in Macrotrophy' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Later' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).first()).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'New in Macrotrophy' })).toHaveCount(0);

  await page.goto('/more');
  await page.getByRole('link', { name: 'What is new' }).first().click();
  const all = page.locator('[data-whats-new-page]');
  for (const title of TITLES) await expect(all.getByRole('heading', { name: title })).toBeVisible();
  await expect(all.getByRole('img')).toHaveCount(TITLES.length);
  await expect(all.getByRole('heading', { name: CYCLE })).toHaveCount(0);
});

test('a woman sees cycle and health first, and on the What is new page', async ({ page }) => {
  await signUpFresh(page, { tag: 'announce-woman+old' });
  await page.goto('/profile/edit');
  await page.getByRole('textbox', { name: 'Name' }).fill('Asha Rao');
  await page
    .getByRole('radiogroup', { name: 'Sex' })
    .getByRole('radio', { name: 'Female' })
    .click();
  await page.locator('[data-save-profile]').click();
  await expect(page).toHaveURL(/\/profile$/);
  await page.evaluate(() => localStorage.removeItem('overload.whatsNew'));
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'New in Macrotrophy' });
  await expect(dialog.getByText(CYCLE, { exact: true })).toBeVisible();
  await expect(dialog).toContainText(`1 of ${TITLES.length + 1}`);
  await expect(dialog.getByRole('img')).toBeVisible();
  for (let i = 0; i < TITLES.length; i++)
    await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText(TITLES.at(-1)!, { exact: true })).toBeVisible();
  await page.goto('/whats-new');
  await expect(
    page.locator('[data-whats-new-page]').getByRole('heading', { name: CYCLE }),
  ).toBeVisible();
});
