import { expect, test, type Page } from '@playwright/test';
import { signUpFresh } from './session';

/**
 * The release walkthrough (December 2026, women 1B): "Introducing Macrotrophy for Women", full
 * screen, shown once after the update and only to women who can use it. The "What is new" page
 * shows it first to everyone, then the earlier December parts.
 */

const WOMEN = [
  'Introducing Macrotrophy for Women',
  'A check-in for hard days',
  'Options that fit how you feel',
  'The app learns your cycle',
  'A summary for your doctor',
];
const EARLIER = ['Quick add, just the calories', 'The food you meant, first', 'Tag people with @'];

async function becomeWoman(page: Page) {
  await page.goto('/profile/edit');
  await page.getByRole('textbox', { name: 'Name' }).fill('Asha Rao');
  await page
    .getByRole('radiogroup', { name: 'Sex' })
    .getByRole('radio', { name: 'Female' })
    .click();
  await page.locator('[data-save-profile]').click();
  await expect(page).toHaveURL(/\/profile$/);
}

test('a woman sees Macrotrophy for Women card by card, and it ends on her cycle page', async ({
  page,
}) => {
  // An account from before the release: new accounts never see it.
  await signUpFresh(page, { tag: 'announce-woman+old' });
  await becomeWoman(page);
  await page.evaluate(() => localStorage.removeItem('overload.whatsNew'));
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'New in Macrotrophy' });
  await expect(dialog).toContainText(`1 of ${WOMEN.length}`);
  for (const [i, title] of WOMEN.entries()) {
    await expect(dialog.getByRole('heading', { name: title })).toBeVisible();
    // Each card has its picture, says who gets it, and fits without side scroll.
    await expect(dialog.getByRole('img')).toBeVisible();
    await expect(dialog.locator('[data-release-plan]')).not.toBeEmpty();
    const over = await dialog.evaluate((el) => {
      const body = el.querySelector('[data-sheet-body]') ?? el;
      return body.scrollWidth - body.clientWidth;
    });
    expect(over).toBeLessThanOrEqual(1);
    const box = await dialog.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual((page.viewportSize()?.height ?? 0) - 1);
    if (process.env.WOMEN_SHOTS)
      await page.screenshot({ path: `${process.env.WOMEN_SHOTS}/release-${i + 1}.png` });
    if (i < WOMEN.length - 1) await dialog.getByRole('button', { name: 'Next' }).click();
  }
  // Only the women's release: none of the earlier parts.
  for (const title of EARLIER) await expect(dialog.getByText(title)).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Open Cycle and health' }).click();
  await expect(page).toHaveURL(/\/cycle$/);
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'New in Macrotrophy' })).toHaveCount(0);
});

test('Later closes it for good, and What is new shows it first', async ({ page }) => {
  await signUpFresh(page, { tag: 'announce-later+old' });
  await becomeWoman(page);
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
  await expect(all.getByRole('heading', { level: 2 }).first()).toHaveText(WOMEN[0]!);
  for (const title of [...WOMEN, ...EARLIER])
    await expect(all.getByRole('heading', { name: title })).toBeVisible();
});

test('a man is never shown the walkthrough, and What is new still leads with it', async ({
  page,
}) => {
  await signUpFresh(page, { tag: 'announce+old' });
  await page.evaluate(() => localStorage.removeItem('overload.whatsNew'));
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByRole('dialog', { name: 'New in Macrotrophy' })).toHaveCount(0);
  await page.goto('/whats-new');
  const all = page.locator('[data-whats-new-page]');
  await expect(all.getByRole('heading', { name: WOMEN[0]! })).toBeVisible();
  for (const title of EARLIER)
    await expect(all.getByRole('heading', { name: title })).toBeVisible();
  // The earlier cycle and health part is for women only.
  await expect(all.getByRole('heading', { name: 'Cycle and health', exact: true })).toHaveCount(0);
});
