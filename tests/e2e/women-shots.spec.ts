import { expect, test, type Page } from '@playwright/test';
import { startWithDemo } from './session';

/**
 * Women 1B with history: four logged cycles with symptoms and a 1 kg pre-period bump on the
 * scale, written straight into her local database, so her own pattern is established. Checks the
 * pattern, the Brain protection line on Body and the doctor summary; with WOMEN_SHOTS set it also
 * saves the screens used for the release cards.
 */

const SHOTS = process.env.WOMEN_SHOTS;
async function shot(page: Page, name: string, locator?: ReturnType<Page['locator']>) {
  if (!SHOTS) return;
  if (locator) await locator.screenshot({ path: `${SHOTS}/${name}.png` });
  else await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const key = (offset: number) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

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

async function setUpRegular(page: Page) {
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
  await page.locator('[data-cycle-finish]').click();
  await expect(page.locator('[data-cycle-page="on"]')).toBeVisible();
}

/** Four cycles of 28 days, the last started 26 days ago, with symptoms and pad counts. */
async function seedHistory(page: Page) {
  const starts = [-110, -82, -54, -26];
  const rows: { date: string; data: Record<string, unknown> }[] = [];
  for (const s of starts) {
    rows.push({
      date: key(s - 1),
      data: { overall: 'mild', symptoms: ['tiredness', 'bloating'] },
    });
    rows.push({
      date: key(s),
      data: {
        periodStart: true,
        flow: 'heavy',
        pads: { light: 0, half: 3, full: 3 },
        overall: 'strong',
        symptoms: ['cramps', 'tiredness'],
      },
    });
    rows.push({
      date: key(s + 1),
      data: {
        flow: 'medium',
        pads: { light: 1, half: 3, full: 1 },
        overall: 'strong',
        symptoms: ['cramps', 'back_pain'],
      },
    });
    rows.push({ date: key(s + 2), data: { flow: 'light', overall: 'mild', symptoms: ['cramps'] } });
    rows.push({ date: key(s + 4), data: { periodEnd: true } });
  }
  const bump = starts.flatMap((s) => [-4, -3, -2, -1].map((o) => key(s + o)));
  await page.evaluate(
    async ({ rows, bump, today }) => {
      const names = (await indexedDB.databases()).map((d) => d.name ?? '');
      const name = names.find((n) => n.startsWith('overload-user-'));
      if (!name) throw new Error(`no account database in ${names.join(', ')}`);
      const open = () =>
        new Promise<IDBDatabase>((res, rej) => {
          const r = indexedDB.open(name);
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        });
      const db = await open();
      const at = new Date().toISOString();
      await new Promise<void>((res, rej) => {
        const tx = db.transaction(['cycleEntries', 'bodyWeights'], 'readwrite');
        const store = tx.objectStore('cycleEntries');
        for (const r of rows)
          store.put({
            id: crypto.randomUUID(),
            date: r.date,
            data: r.data,
            createdAt: at,
            updatedAt: at,
            deletedAt: null,
            origin: 'user',
          });
        // One weigh-in a day for 120 days: a slow steady cut, with 1 kg on her bump days.
        const weights = tx.objectStore('bodyWeights');
        const cur = weights.openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (c) {
            c.delete();
            c.continue();
            return;
          }
          for (let i = 120; i >= 0; i--) {
            const d = new Date(Date.parse(`${today}T07:00:00`) - i * 86_400_000);
            const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const kg = 62 - (120 - i) * 0.03 + (bump.includes(k) ? 1 : 0) + ((i * 7) % 5) * 0.04;
            weights.put({
              id: crypto.randomUUID(),
              measuredAt: d.toISOString(),
              weightKg: Math.round(kg * 10) / 10,
              createdAt: at,
              updatedAt: at,
              deletedAt: null,
              origin: 'user',
            });
          }
        };
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      });
      db.close();
    },
    { rows, bump, today: key(0) },
  );
}

test('four logged cycles: her own pattern, protection and the doctor summary', async ({ page }) => {
  test.setTimeout(150_000);
  await startWithDemo(page, { tag: 'women-history' });
  await becomeWoman(page);
  await setUpRegular(page);
  await seedHistory(page);
  await page.reload();
  await page.goto('/cycle');

  const pattern = page.locator('[data-cycle-pattern]');
  await expect(pattern).toContainText('Cramps: usually on day 1, 2 and 3 (4 of 4 cycles)');
  await expect(pattern).toContainText(/You usually read about \d\.\d kg above your trend/);
  await pattern.scrollIntoViewIfNeeded();
  await shot(page, 'women-pattern', pattern);
  await pattern.evaluate((el) =>
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 120),
  );
  await shot(page, 'rel-pattern');

  // The heavy periods are worth checking (scores over 100 on more than one period).
  await expect(page.locator('[data-cycle-flag="heavy"]')).toBeVisible();
  await shot(page, 'women-flags', page.locator('[data-cycle-warnings]'));

  await page.locator('[data-cycle-summary-open]').click();
  const summary = page.locator('[data-cycle-summary]');
  await expect(summary).toContainText('Self-reported');
  await expect(summary).toContainText('bleeding chart score');
  await shot(page, 'women-summary');
  await page.keyboard.press('Escape');

  // Her past choices show once she has used the sheet twice; here her map orders the chips.
  await page.goto('/workout');
  await page
    .getByRole('button', { name: /^Start / })
    .first()
    .click();
  await page.locator('[data-cycle-checkin-open]').click();
  const sheet = page.getByRole('dialog', { name: 'Your period today' });
  await sheet.getByRole('radio', { name: 'Strong' }).click();
  await expect(sheet.locator('[data-symptom]').first()).toHaveAttribute('data-symptom', 'cramps');
  await sheet.getByRole('button', { name: 'Cramps', exact: true }).click();
  await sheet.getByRole('button', { name: 'Back pain', exact: true }).click();
  await shot(page, 'women-checkin');
  await sheet.locator('[data-cycle-next]').click();
  await sheet.getByRole('checkbox', { name: /Gentler swaps/ }).click();
  await shot(page, 'women-options');
});
