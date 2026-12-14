import { expect, type Page } from '@playwright/test';

/** Onboarding v3 steps shared by the onboarding and store-app tests. */

export async function answerQuestions(page: Page, { name = 'Arjun' } = {}) {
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

/** From the plan to the save page: commit (hold the ring), reviews, what Pro adds. */
export async function reachSavePage(page: Page) {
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
}
