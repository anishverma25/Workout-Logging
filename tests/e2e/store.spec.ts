import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { FAKE_SUPABASE, PASSWORD, signUpFresh, uniqueEmail } from './session';
import { answerQuestions, reachSavePage } from './onboardingSteps';

/**
 * The App Store and Play Store apps' web files (`pnpm build:store`, docs/store-apps.md), served
 * the way Capacitor serves them on the phone (tests/store/serve.mjs). They must open straight
 * into the app, with no website home page, no service worker and no install or reload prompts,
 * and keep working from the phone's own copy when the server cannot be reached.
 */

test('a first open goes straight into the app, with no home page or service worker', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/(start|welcome)/);
  await expect(page.locator('#landing')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-landing'))).toBe(
    false,
  );
  // The start-up mark has faded out (or is already gone).
  await expect(page.locator('#boot:not(.out)')).toHaveCount(0);
  expect(await page.locator('link[rel="manifest"]').count()).toBe(0);
  const workers = await page.evaluate(async () =>
    'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0,
  );
  expect(workers).toBe(0);
});

test('sign up, open pages directly, and keep working when the server is unreachable', async ({
  page,
}) => {
  const email = await signUpFresh(page);

  // A path typed or restored on the phone opens the app at that page (Capacitor serves the app).
  await page.goto('/food');
  await expect(page).toHaveURL(/\/food/);
  await expect(page.locator('main h1').first()).toBeVisible();

  // Website-only prompts are gone: no install card, no "reload the app" note.
  await page.goto('/settings');
  await expect(page.locator('main h1').first()).toBeVisible();
  await expect(page.getByText('Install the app')).toHaveCount(0);
  await page.goto('/more');
  await expect(page.locator('main h1').first()).toBeVisible();
  await expect(page.locator('[data-reload-note]')).toHaveCount(0);

  // The phone keeps its own copy of the files and the account's data: with the server cut off,
  // the app still opens signed in.
  await page.route(`${FAKE_SUPABASE}/**`, (route) => route.abort('internetdisconnected'));
  await page.goto('/');
  await expect(page).not.toHaveURL(/sign-in|start|welcome/);
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 20_000 });
  await page.unroute(`${FAKE_SUPABASE}/**`);

  // And signing in again works from the store build.
  await page.goto('/account');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/sign-in/);
  const button = page.locator('[data-continue-email]');
  if (await button.isVisible()) await button.click();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/sign-in/);
});

test('the policies have their own Back, since the apps have no browser buttons', async ({
  page,
}) => {
  await signUpFresh(page);
  await page.goto('/more');
  await page.getByRole('navigation', { name: 'Legal' }).getByRole('link').first().click();
  await expect(page).not.toHaveURL(/\/more/);
  await expect(page.getByText('Open the app')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/more/);
});

/**
 * The iPhone back swipe (ios/App/App/MainViewController.swift) asks the page whether it may go
 * back with this script. Read from the Swift file itself, so the two can never drift apart.
 */
const backSwipeCheck = (() => {
  const swift = readFileSync('ios/App/App/MainViewController.swift', 'utf8');
  const m = /checkScript = """\n([\s\S]*?)\n\s*"""/.exec(swift);
  if (!m?.[1]) throw new Error('checkScript not found in MainViewController.swift');
  return m[1];
})();

test('the back swipe goes back only inside the app, and never under an open sheet', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/(start|welcome)/);
  // The first page the app opens on: nowhere to go back to.
  expect(await page.evaluate(backSwipeCheck)).toBe(false);

  await signUpFresh(page);
  await page.locator('[data-tab="/food"]:visible').first().click();
  await expect(page).toHaveURL(/\/food/);
  expect(await page.evaluate(backSwipeCheck)).toBe(true);

  // With a sheet open the swipe does nothing (the sheet has its own close button).
  await page.locator('[data-add-food]').first().click();
  await expect(page.locator('dialog[open]').first()).toBeVisible();
  expect(await page.evaluate(backSwipeCheck)).toBe(false);
});

/** What the native app puts on the page (window.Capacitor), faked for one platform. */
const fakePlatform = (platform: string) => {
  const w = window as unknown as { Capacitor: unknown; CapacitorCustomPlatform: unknown };
  w.Capacitor = { getPlatform: () => platform };
  // Once @capacitor/core loads (haptics), it rebuilds window.Capacitor and asks this instead.
  w.CapacitorCustomPlatform = { name: platform };
};

test('Sign in with Apple shows on iPhone only, first, and never on Android', async ({ page }) => {
  await page.addInitScript(fakePlatform, 'ios');
  await page.goto('/sign-in');
  const apple = page.locator('[data-apple-sign-in] button');
  await expect(apple).toHaveText(/Continue with Apple/);
  await expect(page.locator('[data-continue-email]')).toBeVisible();
  // Apple comes before email (and before Google when the owner's switch shows it).
  const order = await page.evaluate(() => {
    const a = document.querySelector('[data-apple-sign-in]');
    const e = document.querySelector('[data-continue-email]');
    return !!(a && e && a.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order).toBe(true);

  const android = await page.context().newPage();
  await android.addInitScript(fakePlatform, 'android');
  await android.goto('/sign-in');
  await expect(android.locator('[data-continue-email]')).toBeVisible();
  await expect(android.locator('[data-apple-sign-in]')).toHaveCount(0);
});

test('saving a plan on iPhone offers Apple and email as equal buttons; email opens the form', async ({
  page,
}) => {
  await page.addInitScript(fakePlatform, 'ios');
  await answerQuestions(page);
  await reachSavePage(page);
  await expect(page.locator('[data-apple-sign-in] button')).toBeVisible();
  const email = page.locator('[data-continue-email]');
  await expect(email).toBeVisible();
  await expect(page.locator('[data-save-plan]')).toHaveCount(0);
  await expect(page.getByText(/By saving your plan you agree/)).toBeVisible();

  await email.click();
  await expect(page.locator('[data-save-plan]')).toBeVisible();
  await expect(email).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Email' }).fill(uniqueEmail('store-save'));
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.locator('[data-save-submit]').click();
  await expect(page).not.toHaveURL(/\/start\/save/, { timeout: 20_000 });
});
