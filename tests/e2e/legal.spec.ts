import { expect, test } from '@playwright/test';
import { signUpFresh } from './session';

const PAGES = [
  { path: '/terms', title: 'Terms and conditions' },
  { path: '/privacy', title: 'Privacy policy' },
  { path: '/refunds', title: 'Cancellation and refund policy' },
  { path: '/contact', title: 'Contact us' },
  { path: '/delete-account', title: 'Delete your account' },
];

for (const { path, title } of PAGES) {
  test(`the ${title} page opens for anyone and fits the screen`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(/Last updated/)).toBeVisible();
    // The other legal pages are one tap away.
    const legal = page.getByRole('navigation', { name: 'Legal' });
    await expect(legal.getByRole('link')).toHaveCount(5);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    expect(await page.locator('body').innerText()).not.toContain('—');
  });
}

test('the contact page shows who runs Macrotrophy and how to reach them', async ({ page }) => {
  await page.goto('/contact');
  await expect(page.getByText('Anish Verma, India', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'team@macrotrophy.in' })).toHaveAttribute(
    'href',
    'mailto:team@macrotrophy.in',
  );
  await expect(page.getByRole('link', { name: '@macrotrophy.in', exact: true })).toHaveAttribute(
    'href',
    'https://www.instagram.com/macrotrophy.in/',
  );
  // No personal email or phone number.
  await expect(page.getByText(/anish\.verma|82768/)).toHaveCount(0);
});

test('the refund policy says plainly that payments are not refunded', async ({ page }) => {
  await page.goto('/refunds');
  await expect(page.getByRole('heading', { name: 'No refunds' })).toBeVisible();
  await expect(page.getByText('Payments for Pro are not refundable.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cancel any time' })).toBeVisible();
});

test('sign up and the Pro page link to the policies', async ({ page }) => {
  await page.goto('/sign-up?next=/');
  // The welcome screen carries both policies.
  await expect(page.getByRole('link', { name: 'Privacy policy' })).toBeVisible();
  await page.getByRole('link', { name: 'Terms of service' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Terms and conditions' })).toBeVisible();
  await signUpFresh(page, { at: '/pro', tag: 'legal' });
  await page
    .getByRole('navigation', { name: 'Legal' })
    .getByRole('link', { name: 'Cancellation and refunds' })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Cancellation and refund policy' }),
  ).toBeVisible();
});
