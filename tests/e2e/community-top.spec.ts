import { expect, test } from '@playwright/test';
import { signUpFresh } from './session';

/** Owner, 9 Dec: no subtitle, and the switch, Ask bar, search and tabs sit higher and closer. */
test('Community starts with its controls right under the title', async ({ page }) => {
  await signUpFresh(page, { tag: 'community-top' });
  await page.goto('/community');
  const main = page.locator('[data-community-page]');
  await expect(main).toBeVisible();
  await expect(page.getByText('Ask, answer and share with lifters across India.')).toHaveCount(0);
  const title = await page.getByRole('heading', { level: 1, name: 'Community' }).boundingBox();
  const hub = await page
    .getByRole('radiogroup', { name: 'Leaderboards and Community' })
    .boundingBox();
  // The switch sits close under the title.
  expect(hub!.y - (title!.y + title!.height)).toBeLessThanOrEqual(16);
  const feed = page.locator('[data-feed-controls]');
  await expect(feed).toBeVisible();
  if (process.env.SHOTS_DIR)
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/community-top.png` });
});
