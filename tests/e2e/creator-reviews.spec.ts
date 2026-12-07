import { expect, test, type Page } from '@playwright/test';
import { signUpFresh } from './session';

/**
 * Reviews in the tour and on the Pro offer after setup (December 2026): fitness creators with
 * their photos and handles, in the home page's priority order, their own words, no stars.
 */
const SHOTS = process.env.REVIEW_SHOTS;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

test('the Pro offer shows creators: photo, handle, words; tap, swipe and faces move between them', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signUpFresh(page, { tag: 'creators' });
  await page.goto('/trial');
  const box = page.locator('[data-creator-reviews]');
  await box.scrollIntoViewIfNeeded();
  await expect(box.locator('[data-creator]')).toHaveAttribute('data-creator', 'udayveer_10');
  await expect(box).toContainText('Udayveer Oberoi');
  await expect(box).toContainText('@udayveer_10');
  // Their photo loads (not the initials fallback).
  const img = box.locator('[data-creator] img');
  await expect(img).toHaveJSProperty('complete', true);
  expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  // No stars and no rating anywhere on the page.
  await expect(page.getByRole('img', { name: /out of 5 stars/ })).toHaveCount(0);
  await expect(page.locator('[data-rating-summary]')).toHaveCount(0);
  await shot(page, 'trial-creators');

  // A tap moves on; a face jumps straight to that creator.
  await box.getByRole('button', { name: /another creator/ }).click();
  await expect(box.locator('[data-creator]')).toHaveAttribute('data-creator', 'om.mortal');
  await box.getByRole('button', { name: "Show Jay Sapam's review" }).click();
  await expect(box.locator('[data-creator]')).toHaveAttribute('data-creator', 'jayyysapam');
  // The longest quote fits inside the card.
  await box.getByRole('button', { name: "Show Udayveer Oberoi's review" }).click();
  const quote = await box.locator('[data-creator] blockquote').boundingBox();
  const card = await box.boundingBox();
  expect(quote!.y + quote!.height).toBeLessThanOrEqual(card!.y + card!.height);
  await shot(page, 'trial-creators-long');

  // A swipe left moves on, a swipe right goes back.
  const area = box.getByRole('button', { name: /another creator/ });
  const b = (await area.boundingBox())!;
  const swipe = async (from: number, to: number) => {
    await page.mouse.move(b.x + from, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + to, b.y + b.height / 2, { steps: 5 });
    await page.mouse.up();
  };
  await swipe(b.width * 0.8, b.width * 0.2);
  await expect(box.locator('[data-creator]')).toHaveAttribute('data-creator', 'om.mortal');
  await swipe(b.width * 0.2, b.width * 0.8);
  await expect(box.locator('[data-creator]')).toHaveAttribute('data-creator', 'udayveer_10');
});
