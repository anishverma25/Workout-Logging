import { expect, test } from '@playwright/test';
import { startWithDemo } from './session';

/** The public home page: what search engines and first-time visitors see at `/`. */

const HEADING = 'One app. Everything fitness.';

test('a first visit opens the public home page, which leads to an account', async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: HEADING })).toBeVisible();
  await expect(page).toHaveTitle('Macrotrophy: Workout Tracker, Indian Food Calorie Counter');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    /Log every set and every Indian meal/,
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://macrotrophy.in/',
  );
  // Real content to read, not an empty app shell.
  await expect(page.locator('#landing h2')).toHaveCount(10);
  await expect(page.locator('[data-review]')).toHaveCount(7);
  await expect(page.locator('[data-plan-price]')).toHaveCount(3);
  await expect(page.locator('#landing .pcard')).toHaveCount(6);
  await expect(page.locator('#landing .acard')).toHaveCount(8);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
  expect(await page.locator('body').innerText()).not.toContain('—');

  // A card opens its popup with the real screen and its creator's words, and closes again.
  const card = page.locator('#landing .pcard').first();
  await card.scrollIntoViewIfNeeded();
  await card.click();
  const dialog = page.locator('#modal');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Make every rep count.' })).toBeVisible();
  await expect(dialog.getByText('Gagan Verma')).toBeVisible();
  await expect(dialog.locator('#mPh img')).toHaveAttribute(
    'src',
    /\/landing\/v4\/s\/logger\.webp$/,
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(card).toBeFocused();

  // The topic list swaps the chart.
  await page.getByRole('button', { name: /Know how much you/ }).click();
  await expect(page.locator('#deepCard')).toHaveAttribute('src', /volume-chart\.webp$/);

  await page.getByRole('link', { name: 'Take the tour' }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByText('Sample data', { exact: true })).toBeVisible();

  await page.goto('/');
  await page.locator('#landing .hero-cta').click();
  // Get started opens the onboarding's Welcome (December 2026): I'm new, or Sign in.
  await expect(page).toHaveURL(/\/start$/);
  await expect(page.locator('[data-ob-new]')).toBeVisible();
  await expect(page.locator('[data-ob-signin]')).toBeVisible();

  await page.goto('/');
  // Phones keep Sign in in the menu; wider screens show it in the bar.
  const menuButton = page.locator('#landing .menu-btn');
  if (await menuButton.isVisible()) await menuButton.click();
  await page.locator('#landing a[href="/sign-in"]:visible').first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('the top bar keeps every link on one line at in-between widths', async ({ page }) => {
  for (const width of [1000, 1024, 1100, 1240, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const heights = await page
      .locator('#landing .nav-links a, #landing .nav-signin')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    for (const h of heights) expect(h, `${width}px`).toBeLessThan(24);
  }
});

test('on a phone the menu opens, and the page fits the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: HEADING })).toBeVisible();
  const menu = page.locator('#menu');
  await expect(menu).toBeHidden();
  await page.locator('#landing .menu-btn').click();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Sign in' })).toBeVisible();
  // The full-width button keeps its words in the middle.
  const box = await menu.locator('.btn').boundingBox();
  const text = await menu.locator('.btn').evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const t = r.getBoundingClientRect();
    return { left: t.left, right: t.right };
  });
  expect(Math.abs(text.left - box!.x - (box!.x + box!.width - text.right))).toBeLessThan(6);
  await menu.getByRole('link', { name: 'Membership' }).click();
  await expect(menu).toBeHidden();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});

test('files opened directly are never answered with the page', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(robots.headers()['content-type']).toContain('text/plain');
  expect(await robots.text()).toContain('Sitemap: https://macrotrophy.in/sitemap.xml');
  const llms = await request.get('/llms.txt');
  expect(await llms.text()).toContain('# Macrotrophy');
});

test('a policy page leads back to the home page inside the app', async ({ page }) => {
  await page.goto('/terms');
  await expect(page.getByRole('heading', { level: 1, name: HEADING })).toBeHidden();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://macrotrophy.in/terms',
  );
  await page.getByRole('link', { name: 'Open the app' }).click();
  await expect(page.getByRole('heading', { level: 1, name: HEADING })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://macrotrophy.in/',
  );
});

test('after the tour, the home address goes to sign in as before', async ({ page }) => {
  await page.goto('/welcome');
  await page.evaluate(() => localStorage.setItem('overload.seenTour', '1'));
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { level: 1, name: HEADING })).toBeHidden();
});

test('someone signed in never sees the home page, even for a moment', async ({ page }) => {
  await startWithDemo(page, { tag: 'landing' });
  await page.goto('/');
  // Checked as the page is parsed, before the app starts: the head script already decided.
  const shown = await page.evaluate(() => document.documentElement.hasAttribute('data-landing'));
  expect(shown).toBe(false);
  await expect(page.locator('#landing')).toBeHidden();
  await expect(page.locator('#today-title')).toBeVisible();
  await expect(page).toHaveTitle('Macrotrophy');
});
