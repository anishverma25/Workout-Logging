import { expect, test } from '@playwright/test';
import { PASSWORD, signUpFresh } from './session';

/**
 * Deleting an account goes through the `account` function (which also ends a Sign in with
 * Apple link): the account is gone from the server, and its email cannot sign in again.
 */
test('deleting an account removes it from the server', async ({ page }) => {
  const email = await signUpFresh(page);
  let viaFunction = false;
  page.on('request', (r) => {
    if (r.url().includes('/functions/v1/account/delete')) viaFunction = true;
  });
  await page.goto('/account');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('textbox', { name: /Type DELETE/ }).fill('DELETE');
  await sheet.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page).not.toHaveURL(/\/account/, { timeout: 15_000 });
  expect(viaFunction).toBe(true);
  // No App Store note on the website for someone who never bought there.
  await page.goto('/sign-in');
  const button = page.locator('[data-continue-email]');
  const emailBox = page.getByRole('textbox', { name: 'Email' });
  // The sign-in page may open on its choice of ways to sign in: wait for either.
  await expect(button.or(emailBox).first()).toBeVisible({ timeout: 15_000 });
  if (await button.isVisible()) await button.click();
  await emailBox.fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('That email and password do not match.')).toBeVisible();
});

test('the website shows no App Store note to someone who never bought there', async ({ page }) => {
  await signUpFresh(page);
  await page.goto('/account');
  await expect(page.getByRole('button', { name: 'Delete my account' })).toBeVisible();
  await expect(page.locator('[data-store-cancel-note]')).toHaveCount(0);
});
