import { expect, test, type Page } from '@playwright/test';
import { startWithDemo } from './session';

/**
 * Women 1B (plan "Macrotrophy for women", section 8.2): the workout check-in. Only her tap
 * starts it; options change only sets not yet done; Undo puts the plan back exactly.
 */

const SHOTS = process.env.CYCLE_SHOTS;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function becomeWoman(page: Page) {
  await page.goto('/profile/edit');
  await page.getByRole('textbox', { name: 'Name' }).fill('Asha Rao');
  await page
    .getByRole('radiogroup', { name: 'Sex' })
    .getByRole('radio', { name: 'Female' })
    .click();
  await page.getByRole('textbox', { name: 'Birth date, day' }).click();
  await page.keyboard.type('14031996');
  await page.locator('[data-save-profile]').click();
  await expect(page).toHaveURL(/\/profile$/);
}

async function setUpRegular(page: Page, { discreet = false } = {}) {
  await page.goto('/cycle');
  await page.locator('[data-cycle-setup-link]').click();
  await page.locator('[data-cycle-continue]').click();
  await page.getByRole('radio', { name: /^Regular periods/ }).click();
  await page.locator('[data-cycle-continue]').click();
  // Part B, her cycle details, follows a method with periods (December 2026).
  if (await page.locator('[data-cycle-setup="details"]').isVisible())
    await page.locator('[data-cycle-continue]').click();
  if (await page.locator('[data-cycle-setup="hard"]').isVisible()) {
    await page.getByRole('button', { name: 'Day 1', exact: true }).click();
    await page.getByRole('button', { name: 'Cramps', exact: true }).click();
    await page.locator('[data-cycle-continue]').click();
  }
  await expect(page.locator('[data-cycle-setup="privacy"]')).toBeVisible();
  if (discreet) await page.getByRole('switch', { name: 'Discreet mode' }).click();
  await page.locator('[data-cycle-finish]').click();
  await expect(page.locator('[data-cycle-page="on"]')).toBeVisible();
  await page.locator('[data-cycle-started]').click();
}

async function startWorkout(page: Page) {
  await page.goto('/workout');
  await page
    .getByRole('button', { name: /^Start / })
    .first()
    .click();
  await expect(page.locator('[data-exercise-card]').first()).toBeVisible();
}

/** The header's "0 of 21 sets". */
async function totalSets(page: Page) {
  const text = await page
    .locator('header')
    .getByText(/of \d+ sets/)
    .innerText();
  return Number(/of (\d+) sets/.exec(text)![1]);
}
const NAMES = '[data-exercise-card] h2:not(.sr-only)';

test('a hard day: she checks in, eases the plan, and Undo puts it back exactly', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await startWithDemo(page, { tag: 'checkin' });
  await becomeWoman(page);
  await setUpRegular(page);
  await startWorkout(page);

  const row = page.locator('[data-cycle-checkin-row]');
  await expect(row).toContainText('Period symptoms today?');
  await shot(page, 'checkin-row');
  const setsBefore = await totalSets(page);
  const namesBefore = await page.locator(NAMES).allInnerTexts();

  await row.locator('[data-cycle-checkin-open]').click();
  const sheet = page.getByRole('dialog', { name: 'Your period today' });
  await expect(sheet).toBeVisible();
  // Mild and Strong each have their own colour; the chips take it.
  await sheet.getByRole('radio', { name: 'Mild' }).click();
  await sheet.getByRole('button', { name: 'Tiredness', exact: true }).click();
  const mildChip = await sheet
    .locator('[data-symptom="tiredness"]')
    .evaluate((el) => getComputedStyle(el).color);
  await shot(page, 'checkin-mild');
  await sheet.getByRole('radio', { name: 'Strong' }).click();
  await sheet.getByRole('button', { name: 'Cramps', exact: true }).click();
  const strongChip = await sheet
    .locator('[data-symptom="tiredness"]')
    .evaluate((el) => getComputedStyle(el).color);
  expect(strongChip).not.toBe(mildChip);
  // Her setup answer (cramps) comes first.
  await expect(sheet.locator('[data-symptom]').first()).toHaveAttribute('data-symptom', 'cramps');
  await shot(page, 'checkin-strong');

  await sheet.locator('[data-cycle-next]').click();
  await expect(sheet.locator('[data-cycle-options]')).toBeVisible();
  // Cramps first offers gentler swaps and light movement; Keep my plan is always there.
  await expect(sheet.getByRole('checkbox', { name: /Gentler swaps/ })).toBeVisible();
  await expect(sheet.getByRole('checkbox', { name: /Light movement instead/ })).toBeVisible();
  await expect(sheet.getByRole('checkbox', { name: /Keep my plan/ })).toBeVisible();
  await sheet.getByRole('checkbox', { name: /Shorter/ }).click();
  // Lighter is not offered for cramps and tiredness (section 8.2 table).
  await expect(sheet.getByRole('checkbox', { name: /^Lighter/ })).toHaveCount(0);
  await sheet.getByRole('checkbox', { name: /Gentler swaps/ }).click();
  const preview = sheet.locator('[data-cycle-preview]');
  await expect(preview).toContainText('off');
  // Leg day: the back squat and Romanian deadlift go to supported versions; she can untick one.
  await expect(preview.locator('[data-cycle-swap]')).not.toHaveCount(0);
  await shot(page, 'checkin-options');
  await sheet.locator('[data-cycle-apply]').click();
  await expect(sheet).toHaveCount(0);

  await expect(row).toContainText('Eased: Shorter, Gentler swaps');
  expect(await totalSets(page)).toBeLessThan(setsBefore);
  await shot(page, 'checkin-eased');

  await row.locator('[data-cycle-undo]').click();
  await expect(page.locator('header').getByText(`0 of ${setsBefore} sets`)).toBeVisible();
  await expect(page.locator(NAMES)).toHaveText(namesBefore);
  await expect(row).not.toContainText('Eased');
});

test('discreet mode never names the period in the workout', async ({ page }) => {
  test.setTimeout(120_000);
  await startWithDemo(page, { tag: 'checkin-discreet' });
  await becomeWoman(page);
  await setUpRegular(page, { discreet: true });
  await startWorkout(page);
  const row = page.locator('[data-cycle-checkin-row]');
  await expect(row).toContainText('Symptoms today?');
  await expect(row).not.toContainText(/period/i);
  await row.locator('[data-cycle-checkin-open]').click();
  await expect(page.getByRole('dialog', { name: 'How you feel today' })).toBeVisible();
});

test('heavy flow with dizziness stops every suggestion and shows the urgent card', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await startWithDemo(page, { tag: 'checkin-urgent' });
  await becomeWoman(page);
  await setUpRegular(page);
  await startWorkout(page);
  await page.locator('[data-cycle-checkin-open]').click();
  const sheet = page.getByRole('dialog', { name: 'Your period today' });
  await sheet.getByRole('radio', { name: 'Strong' }).click();
  await sheet.getByRole('button', { name: 'Dizziness', exact: true }).click();
  await sheet.locator('[data-cycle-heavy]').click();
  await sheet.locator('[data-cycle-next]').click();
  await expect(sheet.locator('[data-cycle-urgent-card]')).toContainText('call 112');
  await expect(sheet.getByRole('checkbox')).toHaveCount(0);
  await shot(page, 'checkin-urgent');
});
