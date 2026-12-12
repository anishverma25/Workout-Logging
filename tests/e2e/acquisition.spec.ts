import { expect, test } from '@playwright/test';
import { FAKE_SUPABASE, emailStep, PASSWORD, uniqueEmail } from './session';

/**
 * Where a new member came from: the first touch is kept on the phone from the first visit and
 * sent once with the new account (src/app/acquisition.ts, migration 0046).
 */
async function stored(email: string) {
  const res = await fetch(`${FAKE_SUPABASE}/__test/acquisition`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return (await res.json()) as Record<string, string>[];
}

test('a tagged first visit is sent once with the new account', async ({ page }) => {
  // First visit from a tagged Instagram bio link, on the public home page.
  await page.goto('/?utm_source=instagram&utm_medium=bio&utm_campaign=Launch&utm_term=private');
  // A later visit with another tag does not replace the first touch.
  await page.goto('/science?utm_source=google&utm_medium=cpc');

  const email = uniqueEmail('acq');
  await page.goto('/sign-up?next=/');
  await emailStep(page);
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/setup/);

  await expect
    .poll(() => stored(email), { timeout: 15_000 })
    .toEqual([
      {
        category: 'social',
        source: 'instagram',
        medium: 'bio',
        campaign: 'launch',
        referrer: '',
        landing: '/',
      },
    ]);
  // Sent, then forgotten on the phone.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('overload.firstTouch')))
    .toBeNull();
});

test('a visit with nothing to go on is unattributed, never direct', async ({ page }) => {
  await page.goto('/');
  const email = uniqueEmail('acq0');
  await page.goto('/sign-up?next=/');
  await emailStep(page);
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/setup/);
  await expect
    .poll(() => stored(email), { timeout: 15_000 })
    .toEqual([
      {
        category: 'unattributed',
        source: '',
        medium: '',
        campaign: '',
        referrer: '',
        landing: '/',
      },
    ]);
});
