import { expect, test } from '@playwright/test';
import { signUpFresh } from './session';

/**
 * AI limits by plan (December 2026, migration 0048): a trial member sees the trial and Pro
 * numbers on the Pro page, read from the server, and what is left today on Ask AI.
 */
test('a trial member sees trial and Pro AI limits, and what is left today', async ({ page }) => {
  await signUpFresh(page, { tag: 'ai-limits' });
  await page.goto('/pro');
  const table = page.locator('[data-ai-limits-compare]');
  await expect(table).toBeVisible();
  const row = (name: string) => table.getByRole('row', { name: new RegExp(name) });
  await expect(row('Plate, label and menu photos')).toContainText('4');
  await expect(row('Plate, label and menu photos')).toContainText('10');
  await expect(row('Ask AI')).toContainText('8');
  await expect(row('Ask AI')).toContainText('25');
  await expect(row('Chat and Explain')).toContainText('20');
  await expect(row('Chat and Explain')).toContainText('60');
  if (process.env.SHOTS_DIR) {
    await table.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/ai-limits-pro.png` });
  }

  await page.goto('/food');
  await page.locator('[data-add-food]').click();
  const sheet = page.getByRole('dialog');
  await sheet.locator('[data-type-meal]').click();
  await sheet.getByRole('button', { name: 'Turn on' }).click();
  await expect(sheet.locator('[data-ai-left="food"]')).toHaveText(
    '8 of 8 Ask AI answers left today',
  );
  await sheet.locator('#ai-food').fill('2 roti and dal');
  await sheet.getByRole('button', { name: 'Work it out' }).click();
  await expect(sheet.locator('[data-ai-result]')).toBeVisible();
  await expect(sheet.locator('[data-ai-left="food"]')).toHaveText(
    '7 of 8 Ask AI answers left today',
  );
});
