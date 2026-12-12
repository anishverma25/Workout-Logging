import { expect, type Page } from '@playwright/test';

/**
 * Macrotrophy needs an account: the whole app sits behind one, so almost every test starts by
 * creating a fresh one. Each test uses its own email, so they can run in parallel.
 *
 * An account always starts empty, exactly as a real one does. A test that needs training to
 * look at asks for the demo athlete, which the Settings screen can load in development and
 * end-to-end builds, and which never leaves the device.
 */

export const PASSWORD = 'correct-horse-9';

export const uniqueEmail = (tag = 'e2e') =>
  `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

export const FAKE_SUPABASE = 'http://localhost:54329';

/**
 * Stands in for time passing: the account's free trial ended this many days ago, on the
 * server, which is the only place access is decided.
 */
export async function expireTrial(email: string, daysAgo = 1) {
  const res = await fetch(`${FAKE_SUPABASE}/__test/expire-trial`, {
    method: 'POST',
    body: JSON.stringify({ email, daysAgo }),
  });
  expect(res.ok).toBe(true);
}

/** Makes the account `days` old, past the rules for accounts in their first 7 days. */
export async function ageAccount(email: string, days = 8) {
  const res = await fetch(`${FAKE_SUPABASE}/__test/age-account`, {
    method: 'POST',
    body: JSON.stringify({ email, days }),
  });
  expect(res.ok).toBe(true);
  expect(((await res.json()) as { changed: number }).changed).toBe(1);
}

/** Signs out and back in, so the phone's session carries what the server now says. */
export async function signInAgain(page: Page, email: string) {
  await page.goto('/account');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/sign-in/);
  await emailStep(page);
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/sign-in/);
}

/**
 * Sign up and sign in open on the welcome screen (December 2026): Continue with email opens the
 * form. Does nothing where the form is already showing.
 */
export async function emailStep(page: Page) {
  const button = page.locator('[data-continue-email]');
  const field = page.getByRole('textbox', { name: 'Email' });
  await expect(button.or(field).first()).toBeVisible();
  if (await button.isVisible()) await button.click();
  await expect(field).toBeVisible();
}

/** Setup's first step offers the import from another app; tests about setup go past it. */
export async function skipImportOffer(page: Page) {
  await page.locator('[data-import-skip]').click();
  await expect(page.getByRole('textbox', { name: 'Your name' })).toBeVisible();
}

/** Creates an account and returns the email it used. */
export async function signUpFresh(page: Page, { at = '/', tag = 'e2e' } = {}): Promise<string> {
  const email = uniqueEmail(tag);
  // Sign up opens setup by itself; a test that starts in setup names where setup leads.
  const target = at.startsWith('/setup')
    ? (new URLSearchParams(at.split('?')[1] ?? '').get('next') ?? '/')
    : at;
  await page.goto(`/sign-up?next=${encodeURIComponent(target)}`);
  await emailStep(page);
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).not.toHaveURL(/sign-up/);
  // A new account always opens setup first; tests that are not about setup leave it.
  await expect(page).toHaveURL(/\/setup/);
  if (at.startsWith('/setup')) {
    await skipImportOffer(page);
    return email;
  }
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page).not.toHaveURL(/\/setup/);
  return email;
}

/** Loads the demo athlete into the account that is open, through the Settings screen. */
export async function loadDemo(page: Page) {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Load demo data' }).click();
  await expect(page.locator('#demo-data').getByRole('status')).toContainText('workouts', {
    timeout: 30_000,
  });
}

/**
 * A fresh account with the demo athlete's training in it, on Home. What most screens need to
 * have something to show.
 */
export async function startWithDemo(page: Page, { tag = 'e2e' } = {}): Promise<string> {
  const email = await signUpFresh(page, { at: '/settings', tag });
  await loadDemo(page);
  await page.goto('/');
  await expect(page.locator('#today-title')).toBeVisible();
  return email;
}
