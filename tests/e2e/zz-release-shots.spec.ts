import { expect, test, type Page } from '@playwright/test';
import { signUpFresh, startWithDemo } from './session';

const OUT = process.env.REL_SHOTS!;
const snap = (page: Page, name: string, clip?: { y: number; height: number }) =>
  page.screenshot({
    path: `${OUT}/${name}.png`,
    clip: clip
      ? { x: 0, y: clip.y, width: page.viewportSize()!.width, height: clip.height }
      : undefined,
  });

test('cycle', async ({ page }) => {
  test.setTimeout(120_000);
  await signUpFresh(page, { tag: 'relcycle' });
  await page.goto('/profile/edit');
  await page.getByRole('textbox', { name: 'Name' }).fill('Asha Rao');
  await page
    .getByRole('radiogroup', { name: 'Sex' })
    .getByRole('radio', { name: 'Female' })
    .click();
  await page.getByRole('textbox', { name: 'Birth date, day' }).click();
  await page.keyboard.type('14031996');
  await page.locator('[data-save-profile]').click();
  await expect(page).toHaveURL(/\/profile$/);
  await page.goto('/cycle');
  await page.locator('[data-cycle-setup-link]').click();
  await page.locator('[data-cycle-continue]').click();
  await page.getByRole('radio', { name: /^Regular periods/ }).click();
  await page.locator('[data-cycle-continue]').click();
  if (await page.locator('[data-cycle-setup="hard"]').isVisible()) {
    await page.getByRole('button', { name: 'Day 1', exact: true }).click();
    await page.getByRole('button', { name: 'Cramps', exact: true }).click();
    await page.getByRole('button', { name: 'Pads', exact: true }).click();
    await page.locator('[data-cycle-continue]').click();
  }
  await page.locator('[data-cycle-finish]').click();
  await page.locator('[data-cycle-started]').click();
  await page.locator('[data-cycle-log]').click();
  const sheet = page.getByRole('dialog', { name: 'Today' });
  await sheet.getByRole('button', { name: 'Medium', exact: true }).click();
  const pads = sheet.locator('[data-soak="pad"]');
  await pads.getByRole('button', { name: 'Increase Half soaked' }).click();
  await pads.getByRole('button', { name: 'Increase Fully soaked' }).click();
  await sheet.getByRole('radio', { name: 'Mild' }).click();
  await sheet.getByRole('button', { name: 'Cramps', exact: true }).click();
  await sheet.locator('[data-cycle-save]').click();
  await expect(sheet).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await snap(page, 'rel-cycle');
});

test('food', async ({ page }) => {
  test.setTimeout(120_000);
  await startWithDemo(page);
  await page.goto('/food');
  const row = page.locator('[data-quick-add-row]');
  await row.scrollIntoViewIfNeeded();
  const box = (await row.boundingBox())!;
  await page.evaluate((y) => window.scrollBy(0, y), box.y - 140);
  await page.waitForTimeout(400);
  await snap(page, 'rel-quick');
  await page
    .getByRole('button', { name: /^Add food/ })
    .first()
    .click();
  const add = page.getByRole('dialog', { name: 'Add food' });
  await add.getByRole('searchbox').fill('honey');
  await expect(add.locator('[data-result-list] > li').first()).toContainText(/^Honey/);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(400);
  await snap(page, 'rel-search');
});
