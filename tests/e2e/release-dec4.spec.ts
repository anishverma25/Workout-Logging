import { expect, test, type Page } from '@playwright/test';
import { startWithDemo } from './session';
import { audit } from './layoutAudit';

/**
 * December release 4: the food page with macro rings and meal tiles, slimmer Add food rows,
 * story sharing from the summary and the workout page, the lime Routines button, adding older
 * own exercises to the library, and the new science-based and powerlifting exercises. Each screen
 * runs the layout audit at phone and desktop widths.
 */

const WIDTHS = [360, 393, 1440] as const;

async function auditAt(page: Page, scopeSel = 'main') {
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: w > 1000 ? 900 : 844 });
    await page.waitForTimeout(150);
    const problems = await page.evaluate(audit, { screenW: w, scopeSel });
    expect(problems, `layout at ${w}px`).toEqual([]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test('food: macro rings, separate meal tiles, the whole tile opens Add food', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await startWithDemo(page);
  await page.goto('/food');
  // Four small rings for protein, carbs, fat and fibre.
  const rings = page.locator('[data-macro-bars] li');
  await expect(rings).toHaveCount(4);
  await expect(rings.first()).toContainText('Protein');
  await expect(rings.first()).toContainText(/of [\d,]+ g/);
  await auditAt(page);

  // Last time's meal logs in one tap from its chip, with its calories on it.
  const chip = page.locator('[data-usual="breakfast"]');
  await expect(chip).toContainText(/Log · [\d,]+ kcal/);
  await chip.click();
  await expect(page.locator('[data-meal="breakfast"] [data-meal-macros]')).toBeVisible();
  await auditAt(page);

  // Tapping the empty part of a meal tile opens Add food for that meal.
  const tile = page.locator('[data-meal-tile="dinner"]');
  await tile.click({ position: { x: 160, y: 20 } });
  const sheet = page.getByRole('dialog', { name: 'Add food' });
  await expect(sheet).toContainText(/dinner/i);
  // Each food is a slim box: name, then the portion, calories and protein on one line.
  const row = sheet.locator('[data-food-list] li').first();
  await expect(row.locator('[data-row-protein]')).toHaveText(/\d+ g protein/);
  const box = (await row.boundingBox())!;
  expect(box.height).toBeLessThan(90);
  await auditAt(page, 'dialog[open]');
  await row.locator('[data-quick-add]').click();
  await expect(row.locator('[data-on-plate]')).toBeVisible();
  await sheet.locator('[data-log-plate]').click();
  await expect(page.locator('[data-meal="dinner"] li')).not.toHaveCount(0);
});

test('a finished workout asks to share it, and the workout page shares in one tap', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await startWithDemo(page);
  // The Routines button is lime and leads to routines.
  await page.goto('/workout');
  const routines = page.locator('[data-routines-button]');
  await expect(routines).toHaveClass(/bg-lime/);
  await auditAt(page);
  await routines.click();
  await expect(page).toHaveURL(/\/routines/);

  await page.goto('/workout');
  await page
    .getByRole('button', { name: /^(Start|Repeat) / })
    .first()
    .click();
  await page
    .getByRole('button', { name: 'Skip the check-in' })
    .click({ timeout: 6000 })
    .catch(() => {});
  const ex1 = page.locator('section[aria-labelledby^="ex-"]').first();
  for (const n of [1, 2, 3]) {
    const b = ex1.getByRole('button', { name: `Mark set ${n} done` });
    if (await b.count()) await b.click();
  }
  await page.getByRole('button', { name: 'Finish' }).click();
  await page
    .getByRole('button', { name: /^Finish and save/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: /done$/ })).toBeVisible();
  const prompt = page.locator('[data-share-prompt]');
  await expect(prompt).toBeVisible();
  await auditAt(page);
  await prompt.click();
  const share = page.getByRole('dialog', { name: 'Share to your story' });
  await expect(share.locator('[data-story-canvas]')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/history');
  await page.locator('a[href^="/history/"]').first().click();
  const button = page.locator('[data-share-story]');
  await expect(button).toBeVisible();
  await auditAt(page);
  await button.click();
  const editor = page.getByRole('dialog', { name: 'Share to your story' });
  const canvas = editor.locator('[data-story-canvas]');
  await expect(canvas).toBeVisible();

  // December 2026: a finger that starts on the card scrolls to the controls; only a touch on the
  // stats box (or the map) moves it. Share sits at the right of the footer.
  expect(await canvas.evaluate((c) => getComputedStyle(c).touchAction)).toBe('pan-y');
  const card = (await canvas.boundingBox())!;
  // The stats box in card units (1080 wide), as the editor publishes it.
  const [left, top, w, h] = (await canvas.getAttribute('data-box'))!.split(',').map(Number) as [
    number,
    number,
    number,
    number,
  ];
  const k = card.width / 1080;
  const touch = (x: number, y: number) =>
    canvas.evaluate(
      (c, [px, py]) => {
        const t = new Touch({ identifier: 1, target: c, clientX: px!, clientY: py! });
        const e = new TouchEvent('touchstart', {
          cancelable: true,
          bubbles: true,
          touches: [t],
          targetTouches: [t],
          changedTouches: [t],
        });
        c.dispatchEvent(e);
        c.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [t] }));
        return e.defaultPrevented;
      },
      [x, y],
    );
  // The middle of the stats box: held for dragging.
  expect(await touch(card.x + (left + w / 2) * k, card.y + (top + h / 2) * k)).toBe(true);
  // A corner far from it: the page scrolls.
  const farX = left + w / 2 > 540 ? card.x + 8 : card.x + card.width - 8;
  const farY = top + h / 2 > 960 ? card.y + 8 : card.y + card.height - 8;
  expect(await touch(farX, farY)).toBe(false);
  // The main action (Share, or Save image where the phone cannot share files) sits at the right.
  const actions = editor.locator('[data-story-actions] button');
  const main = (await actions.last().boundingBox())!;
  const vp = page.viewportSize()!;
  expect(main.x + main.width).toBeGreaterThan(vp.width * 0.75);
  await expect(actions.last()).toHaveText(/^(Share|Save image)$/);
  await editor.locator('[data-story-edit-hint]').click();
  await expect(editor.locator('[data-story-controls]')).toBeInViewport();
});

test('an own exercise not in the library can be added for everyone later', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  // The library for everyone is shared by every test on the server (phone and desktop run at
  // once in CI), so the name is this run's own.
  const word = `viking${Date.now().toString(36)}`;
  const name = `Landmine ${word} press`;
  await page.setViewportSize({ width: 390, height: 844 });
  await startWithDemo(page);
  await page.goto('/exercises');
  await page.getByRole('button', { name: 'New exercise' }).click();
  const form = page.getByRole('dialog');
  await form.getByRole('textbox', { name: 'Name' }).fill(name);
  await form.getByRole('radio', { name: 'Delts', exact: true }).click();
  // Made without sharing, as every exercise before December was.
  await form.getByRole('button', { name: 'Create exercise' }).click();
  const detail = page.getByRole('dialog', { name });
  await expect(detail.locator('[data-share-this-exercise]')).toBeVisible();
  await page.keyboard.press('Escape');

  const row = page.locator('[data-share-own]');
  await expect(row).toContainText('1 exercise of yours is only on your account');
  await auditAt(page);
  await row.click();
  const sheet = page.getByRole('dialog', { name: 'Add to the library for everyone' });
  await auditAt(page, 'dialog[open]');
  await sheet.getByRole('button', { name: `Add ${name} to the library` }).click();
  await expect(sheet.locator(`[data-share-own-item="${name}"]`)).toContainText('Added');
  await page.keyboard.press('Escape');
  // Once in the library, the row goes away.
  await expect(row).toHaveCount(0);

  // Another member finds it.
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await other.newPage();
  await startWithDemo(p2);
  await p2.goto('/workout');
  await p2.getByRole('button', { name: 'Start empty workout' }).click();
  await p2.getByRole('button', { name: 'Add exercise' }).click();
  await p2.getByRole('searchbox', { name: 'Search exercises' }).fill(word);
  await expect(p2.getByRole('button', { name: new RegExp(name) }).first()).toContainText('Member');
  await other.close();
});

test('the new powerlifting and science-based exercises are in the library', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await startWithDemo(page);
  await page.goto('/exercises');
  const search = page.getByRole('searchbox').first();
  for (const [query, name] of [
    ['pause bench', 'Paused bench press'],
    ['spoto', 'Spoto press'],
    ['ssb', 'Safety bar squat'],
    ['block pull', 'Rack pull'],
    ['conventional', 'Deadlift'],
    ['pendulum', 'Pendulum squat'],
    ['jm press', 'JM press'],
  ] as const) {
    await search.fill(query);
    await expect(page.getByRole('button', { name: new RegExp(`^${name}`) }).first()).toBeVisible();
  }
  await search.fill('larsen');
  await page
    .getByRole('button', { name: /^Larsen press/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: 'Larsen press' });
  await expect(sheet).toContainText('Muscles worked');
  await auditAt(page, 'dialog[open]');
});
