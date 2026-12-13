import { expect, test, type Page } from '@playwright/test';
import { audit } from './layoutAudit';
import { FAKE_SUPABASE, PASSWORD, signUpFresh, uniqueEmail } from './session';

/**
 * Onboarding v3 (December 2026): questions first, saved with an account, the plan applied once,
 * the Pro screen, "Coming from another app?", then the app guide once. Existing members never see
 * any of it.
 */

async function answerQuestions(page: Page, { name = 'Arjun' } = {}) {
  await page.goto('/start');
  await page.locator('[data-ob-new]').click();
  await page.locator('[data-choice=fat_loss]').click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-choice=confidence]').click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-choice=food_hard]').click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-ob-name]').fill(name);
  await page.locator('[data-segment=male]').click();
  await page.getByLabel('Birth date, day').fill('14');
  await page.getByLabel('Birth date, month').fill('03');
  await page.getByLabel('Birth date, year').fill('1999');
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-choice=beginner]').click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-days="4"]').click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-choice=full_gym]').click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-ob-height]').fill('176');
  await page.locator('[data-ob-weight]').fill('84');
  await page.locator('[data-target-weight]').fill('76');
  await page.locator('[data-ob-weight]').blur();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-choice=mixed]').click();
  await page.locator('[data-segment=nonveg]').click();
  await page.locator('[data-ob-continue]').click();
  await expect(page.locator('[data-plan-reveal]')).toBeVisible({ timeout: 15_000 });
}

async function commitAndSave(page: Page, email: string) {
  await page.locator('[data-ob-continue]').click();
  const ring = page.locator('[data-hold-commit]');
  const box = (await ring.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1400);
  await page.mouse.up();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-ob-continue]').click();
  await page.locator('[data-ob-continue]').click();
  await expect(page.locator('[data-save-plan]')).toBeVisible();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.locator('[data-save-submit]').click();
}

test('a new person answers, saves, picks Free, skips import, takes the guide once, and the plan is kept', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const email = uniqueEmail('ob3');
  // A first visit from a tagged link: where they came from is sent once with the new account.
  await page.goto('/?utm_source=instagram&utm_medium=bio&utm_campaign=Onboard');
  await answerQuestions(page);
  // A reload in the middle keeps every answer: the plan is still there.
  await page.reload();
  await expect(page.locator('[data-plan-reveal]')).toBeVisible({ timeout: 15_000 });
  await commitAndSave(page, email);

  await expect(page.locator('[data-plan-ready]')).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(
      async () => {
        const res = await fetch(`${FAKE_SUPABASE}/__test/acquisition`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        return ((await res.json()) as { source?: string }[])[0]?.source ?? null;
      },
      { timeout: 15_000 },
    )
    .toBe('instagram');
  await page.locator('[data-continue-free]').click();
  await expect(page).toHaveURL(/\/start\/import/);
  await page.locator('[data-choice=no]').click();
  await page.locator('[data-ob-continue]').click();
  await expect(page).toHaveURL((u) => u.pathname === '/');

  // The guide, stop by stop.
  await expect(page.locator('[data-app-guide=workout]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-guide-ring]')).toBeVisible();
  await page.locator('[data-guide-next]').click();
  await expect(page.locator('[data-app-guide=routines]')).toBeVisible();
  await page.locator('[data-guide-next]').click();
  await expect(page.locator('[data-app-guide=food]')).toBeVisible();
  await page.locator('[data-guide-next]').click();
  await expect(page.locator('[data-app-guide=community]')).toBeVisible();
  await expect(page.locator('[data-guide-karma]')).toContainText('Pro');
  await page.locator('[data-guide-next]').click();
  await expect(page.locator('[data-app-guide=username]')).toBeVisible();
  const username = `ob${Date.now().toString().slice(-8)}`;
  await page.locator('[data-username-input]').fill(username);
  await expect(page.getByText(`@${username} is free.`)).toBeVisible();
  await page.locator('[data-save-username]').click();
  await expect(page.locator('[data-app-guide=leaderboards]')).toBeVisible();
  // The board's own first question waits until after the guide.
  await expect(page.getByRole('dialog', { name: 'How should you appear?' })).toHaveCount(0);
  await page.locator('[data-guide-next]').click();
  await expect(page.locator('[data-app-guide=ai]')).toBeVisible();
  await page.locator('[data-guide-next]').click();
  await expect(page.locator('[data-app-guide]')).toHaveCount(0);
  await expect(page).toHaveURL((u) => u.pathname === '/');

  // Never again, after a reload or on another sign-in.
  await page.reload();
  await expect(page.locator('#today-title')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-app-guide]')).toHaveCount(0);

  // The answers were saved: name, weight and the routine.
  await expect(page.getByRole('heading', { name: /Arjun/ })).toBeVisible();
  await page.goto('/body');
  await expect(page.locator('main:visible')).toContainText(/84\s*kg/, { timeout: 15_000 });
  await page.goto('/workout');
  await expect(page.locator('[data-routines-button]')).toBeVisible();
  await expect(page.getByText(/Full body/).first()).toBeVisible();
});

test('the guide can be skipped at the first stop and never comes back', async ({ page }) => {
  test.setTimeout(180_000);
  await answerQuestions(page, { name: 'Meera' });
  await commitAndSave(page, uniqueEmail('ob3skip'));
  await expect(page.locator('[data-plan-ready]')).toBeVisible({ timeout: 30_000 });
  await page.locator('[data-continue-free]').click();
  // Yes shows the apps; Not now opens the app.
  await page.locator('[data-choice=yes]').click();
  await page.locator('[data-ob-continue]').click();
  await expect(page.locator('[data-import-app="hevy"]')).toBeVisible();
  await page.locator('[data-ob-back]').click();
  await page.locator('[data-choice=no]').click();
  await page.locator('[data-ob-continue]').click();
  await expect(page.locator('[data-app-guide=workout]')).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-guide-skip]').click();
  await expect(page.locator('[data-app-guide]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#today-title')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-app-guide]')).toHaveCount(0);
});

test('an existing member never sees onboarding, the guide or the new Pro screen', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signUpFresh(page, { tag: 'ob3old' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-app-guide]')).toHaveCount(0);
  // Signed in, /start goes home.
  await page.goto('/start');
  await expect(page).toHaveURL((u) => u.pathname === '/');
});

test('a taken email is sent to sign in and the answers stay', async ({ page }) => {
  test.setTimeout(180_000);
  const email = await signUpFresh(page, { tag: 'ob3taken' });
  await page.goto('/account');
  await page
    .getByRole('button', { name: /Sign out/ })
    .first()
    .click();
  const confirm = page.getByRole('dialog');
  if (await confirm.isVisible().catch(() => false))
    await confirm.getByRole('button', { name: /Sign out/ }).click();
  await expect(page).not.toHaveURL(/\/account/);
  await answerQuestions(page, { name: 'Ravi' });
  await commitAndSave(page, email);
  await expect(page.getByText(/Sign in to save this plan/).first()).toBeVisible({
    timeout: 15_000,
  });
});

for (const [label, w, h] of [
  ['galaxy', 360, 780],
  ['iphone16', 390, 844],
  ['laptop', 1440, 900],
] as const) {
  test(`onboarding screens fit on ${label}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    const check = async (where: string) => {
      await page.waitForTimeout(500);
      const problems = await page.evaluate(audit, { screenW: w, scopeSel: 'body' });
      expect(problems, where).toEqual([]);
    };
    await page.goto('/start');
    await expect(page.locator('[data-ob-new]')).toBeVisible();
    await check('welcome');
    await page.locator('[data-ob-new]').click();
    await expect(page.locator('[data-choice=fat_loss]')).toBeVisible();
    await check('goal');
    await page.locator('[data-choice=fat_loss]').click();
    await page.locator('[data-ob-continue]').click();
    await check('why');
  });
}

test('Create an account from sign in opens the onboarding, never a bare sign-up', async ({
  page,
}) => {
  await page.goto('/start');
  await page.locator('[data-ob-signin]').click();
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page).toHaveURL(/\/start$/);
  await expect(page.locator('[data-ob-new]')).toBeVisible();
  // The email step's own link goes there too.
  await page.goto('/sign-in?next=/');
  await page.locator('[data-continue-email]').click();
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page).toHaveURL(/\/start$/);
});
