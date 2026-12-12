import { expect, test, type Page } from '@playwright/test';
import { signUpFresh } from './session';

/**
 * Cycle and health, pass 1A (plan "Macrotrophy for women"): set-up, logging, the bleeding chart,
 * the calendar, method rules, the pregnancy rule, discreet mode, under 18 and men.
 */

const SHOTS = process.env.CYCLE_SHOTS;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

/** A woman's profile, with a birth date when given (no birth date asks "18 or over?"). */
async function becomeWoman(page: Page, birth: string | null = '14031996') {
  await page.goto('/profile/edit');
  await page.getByRole('textbox', { name: 'Name' }).fill('Asha Rao');
  await page
    .getByRole('radiogroup', { name: 'Sex' })
    .getByRole('radio', { name: 'Female' })
    .click();
  if (birth) {
    await page.getByRole('textbox', { name: 'Birth date, day' }).click();
    await page.keyboard.type(birth);
  }
  await page.locator('[data-save-profile]').click();
  await expect(page).toHaveURL(/\/profile$/);
}

async function setUp(
  page: Page,
  method: RegExp,
  { products = ['Pads'], discreet = false }: { products?: string[]; discreet?: boolean } = {},
) {
  await page.goto('/cycle');
  await page.locator('[data-cycle-setup-link]').click();
  await expect(page.locator('[data-cycle-setup="help"]')).toBeVisible();
  await shot(page, 'setup-help');
  await page.locator('[data-cycle-continue]').click();
  await page.getByRole('radio', { name: method }).click();
  await shot(page, 'setup-cycle');
  await page.locator('[data-cycle-continue]').click();
  // Part B, her cycle details, follows a method with periods (December 2026).
  if (await page.locator('[data-cycle-setup="details"]').isVisible())
    await page.locator('[data-cycle-continue]').click();
  if (await page.locator('[data-cycle-setup="hard"]').isVisible()) {
    await page.getByRole('button', { name: 'Day 1', exact: true }).click();
    await page.getByRole('button', { name: 'Cramps', exact: true }).click();
    for (const p of products) await page.getByRole('button', { name: p, exact: true }).click();
    await shot(page, 'setup-hard');
    await page.locator('[data-cycle-continue]').click();
  }
  await expect(page.locator('[data-cycle-setup="privacy"]')).toBeVisible();
  if (discreet) await page.getByRole('switch', { name: 'Discreet mode' }).click();
  await shot(page, 'setup-privacy');
  await page.locator('[data-cycle-finish]').click();
  await expect(page.locator('[data-cycle-page="on"]')).toBeVisible();
}

test('a woman sets it up, logs a period with pad counts, and sees the calendar and chart', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signUpFresh(page, { tag: 'cycle' });
  await becomeWoman(page);
  // More lists it, and Home invites her once.
  await page.goto('/more');
  await expect(page.getByRole('link', { name: /Cycle and health/ })).toBeVisible();
  await page.goto('/');
  await expect(page.locator('[data-new-cycle-card]')).toBeVisible();

  await setUp(page, /^Copper IUD/);
  await shot(page, 'page-start');
  // The copper coil note, and nothing predicted yet.
  await expect(page.locator('[data-method-note]')).toContainText('copper coil');
  await page.locator('[data-cycle-started]').click();
  await expect(page.locator('[data-cycle-headline]')).toHaveText('Day 1 of your period');

  // Log today's pads: 1 light, 2 half, 1 full = 1 + 10 + 20 = 31, plus one large clot = 36.
  await page.locator('[data-cycle-log]').click();
  const sheet = page.getByRole('dialog', { name: 'Today' });
  await sheet.getByRole('button', { name: 'Medium', exact: true }).click();
  const pads = sheet.locator('[data-soak="pad"]');
  await pads.getByRole('button', { name: 'Increase Lightly soaked' }).click();
  await pads.getByRole('button', { name: 'Increase Half soaked' }).click();
  await pads.getByRole('button', { name: 'Increase Half soaked' }).click();
  await pads.getByRole('button', { name: 'Increase Fully soaked' }).click();
  await sheet.getByRole('button', { name: /^Increase Large clots/ }).click();
  await sheet.getByRole('radio', { name: 'Mild' }).click();
  await sheet.getByRole('button', { name: 'Cramps', exact: true }).click();
  await shot(page, 'day-sheet');
  await sheet.locator('[data-cycle-save]').click();
  await expect(page.locator('[data-cycle-pbac]')).toContainText('Bleeding chart score 36');
  await expect(page.locator(`[data-cycle-calendar] [data-period]`)).toHaveCount(1);
  await shot(page, 'page-logged');

  // Home: the line under the week, and the invitation is gone.
  await page.goto('/');
  await expect(page.locator('[data-home-cycle]')).toContainText('Day 1 of your period');
  await expect(page.locator('[data-new-cycle-card]')).toHaveCount(0);
  await shot(page, 'home');

  // Her data downloads as a CSV.
  await page.goto('/cycle');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download my cycle data/ }).click();
  expect((await download).suggestedFilename()).toMatch(/^macrotrophy-cycle-.*\.csv$/);
});

test('a start within 10 days asks whether it is spotting; spotting never starts a cycle', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signUpFresh(page, { tag: 'cycle-spot' });
  await becomeWoman(page);
  await setUp(page, /^Regular periods/);
  // A period that started 5 days ago, logged from the calendar.
  const fiveAgo = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() - 5);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  if (!(await page.locator(`[data-day="${fiveAgo}"]`).count()))
    await page.getByRole('button', { name: 'Previous month' }).click();
  await page.locator(`[data-day="${fiveAgo}"]`).click();
  const past = page.getByRole('dialog');
  await past.locator('[data-cycle-toggle="start"]').click();
  await past.locator('[data-cycle-save]').click();
  await expect(page.locator('[data-cycle-headline]')).toHaveText('Day 6 of your period');
  await page.locator('[data-cycle-end]').click();
  await expect(page.locator('[data-cycle-headline]')).toHaveText(
    'Day 6, the last day of your period',
  );

  // Marked as a new start today: the app asks first, and spotting does not start a cycle.
  await page.locator('[data-cycle-log]').click();
  const sheet = page.getByRole('dialog', { name: 'Today' });
  await sheet.locator('[data-cycle-toggle="start"]').click();
  await sheet.locator('[data-cycle-save]').click();
  await expect(sheet.locator('[data-cycle-spotting]')).toBeVisible();
  await sheet.getByRole('button', { name: 'Spotting' }).click();
  await expect(page.locator('[data-cycle-headline]')).toHaveText(
    'Day 6, the last day of your period',
  );
  await expect(page.locator('[data-cycle-calendar] [data-period]')).toHaveCount(6);
});

test('pregnant or breastfeeding: symptoms only, nothing predicted, and the doctor line', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signUpFresh(page, { tag: 'cycle-preg' });
  await becomeWoman(page);
  await setUp(page, /^Pregnant or breastfeeding/);
  await expect(page.locator('[data-method-note]')).toContainText('doctor');
  await expect(page.locator('[data-cycle-started]')).toHaveCount(0);
  await shot(page, 'pregnant');
});

test('discreet mode: Health in More, nothing on Home', async ({ page }) => {
  test.setTimeout(120_000);
  await signUpFresh(page, { tag: 'cycle-discreet' });
  await becomeWoman(page);
  await setUp(page, /^Regular periods/, { discreet: true });
  await page.locator('[data-cycle-started]').click();
  await page.goto('/more');
  await expect(page.getByRole('link', { name: 'Health', exact: true })).toBeVisible();
  await expect(page.getByText('Cycle and health')).toHaveCount(0);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.locator('[data-home-cycle]')).toHaveCount(0);
});

test('no birth date asks once; under 18 gets education only; men do not see it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signUpFresh(page, { tag: 'cycle-age' });
  await becomeWoman(page, null);
  await page.goto('/cycle');
  await page.locator('[data-cycle-setup-link]').click();
  await expect(page.locator('[data-cycle-setup="age"]')).toBeVisible();
  await page.getByRole('button', { name: 'No, I’m under 18' }).click();
  await expect(page.locator('[data-cycle-under-18]')).toBeVisible();

  await page.goto('/profile/edit');
  await page
    .getByRole('radiogroup', { name: 'Sex' })
    .getByRole('radio', { name: 'Male', exact: true })
    .click();
  await page.locator('[data-save-profile]').click();
  await page.goto('/more');
  await expect(page.getByText('Cycle and health')).toHaveCount(0);
});
