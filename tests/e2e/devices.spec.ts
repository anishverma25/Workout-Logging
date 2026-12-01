/**
 * Every main page on an iPhone 16 (393 px) and a small Galaxy (360 px) screen: nothing runs off
 * the side, the avatar stays beside the title, the title is clear of the top edge, and no two
 * buttons or links sit on top of each other (UI v3).
 */
import { expect, test } from '@playwright/test';
import { audit } from './layoutAudit';
import { startWithDemo } from './session';
const pages = [
  '/',
  '/food',
  '/activity',
  '/progress',
  '/history',
  '/routines',
  '/workout',
  '/more',
  '/body',
  '/records',
  '/settings',
  '/journey',
  '/badges',
  '/report',
  '/exercises',
  '/science',
  '/pro',
  '/coach',
  '/profile',
  '/profile/edit',
  '/feedback',
  '/groups',
  '/community',
];

for (const [name, w, h] of [
  ['iphone16', 393, 852],
  ['galaxy', 360, 780],
] as const) {
  test('fits on ' + name, async ({ page }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width: w, height: h });
    await startWithDemo(page);
    const problems: string[] = [];
    for (const p of pages) {
      await page.goto(p);
      await page.waitForLoadState('networkidle');
      const r = await page.evaluate(audit, { screenW: w, scopeSel: 'main' });
      if (r.length) problems.push(p + ': ' + r.join(' | '));
    }
    expect(problems).toEqual([]);
  });
}

/** Sheets and focused screens, checked the same way inside the sheet itself. */
for (const [name, w, h] of [
  ['iphone16', 393, 852],
  ['galaxy', 360, 780],
] as const) {
  test('sheets fit on ' + name, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: w, height: h });
    await startWithDemo(page);
    const problems: string[] = [];
    // New exercise: tracking chips, the load segmented control.
    await page.goto('/exercises');
    await page.getByRole('button', { name: 'New exercise' }).first().click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await sheet.getByRole('radio', { name: 'Weight and reps' }).click();
    const r1 = await page.evaluate(audit, { screenW: w, scopeSel: 'dialog[open]' });
    if (r1.length) problems.push('New exercise: ' + r1.join(' | '));
    // Edit profile: the goal choices.
    await page.goto('/profile/edit');
    await page.getByRole('button', { name: /^Goal/ }).click();
    await expect(page.locator('[data-choice-sheet]')).toBeVisible();
    const r2 = await page.evaluate(audit, { screenW: w, scopeSel: 'dialog[open]' });
    if (r2.length) problems.push('Goal sheet: ' + r2.join(' | '));
    expect(problems).toEqual([]);
  });
}
