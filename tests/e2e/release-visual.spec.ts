/**
 * Visual checks for the December release 2 screens (owner's request: "make sure there is a
 * visual check"): the story cards in every design, the muscle map, the Brain in both states, the
 * Why sheet and the welcome screen, on phones and a laptop. Each check fails on what a person
 * would see as a fault: text under Instagram's controls, boxes on top of each other, anything
 * off screen, buttons over buttons. With PREVIEW_OUT set, every screen is also saved as an image.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { audit } from './layoutAudit';
import { signUpFresh, startWithDemo } from './session';

const OUT = process.env.PREVIEW_OUT;
const shot = async (target: Page | Locator, name: string) => {
  if (OUT) await target.screenshot({ path: `${OUT}/${name}.png` });
};

/** The safe frame of `domain/share/layout.ts`: 64 px sides, 24 px inside Instagram's area. */
const FRAME = { left: 64, top: 274, right: 1016, bottom: 1626 };
const DESIGNS: [string, string][] = [
  ['A', 'Sticker stats'],
  ['B', 'Receipt'],
  ['C', 'LED scoreboard'],
  ['D', 'Achievement'],
  ['E', 'Die-cut sticker'],
  ['F', 'Caption note'],
  ['G', 'Rings widget'],
  ['H', 'Muscle map'],
];

type Box = { l: number; t: number; w: number; h: number };
const box = (v: string | null): Box | null => {
  if (!v) return null;
  const [l, t, w, h] = v.split(',').map(Number) as [number, number, number, number];
  return { l, t, w, h };
};
const inFrame = (b: Box) =>
  b.l >= FRAME.left - 1 &&
  b.t >= FRAME.top - 1 &&
  b.l + b.w <= FRAME.right + 1 &&
  b.t + b.h <= FRAME.bottom + 1;
const apart = (a: Box, b: Box) =>
  a.l + a.w <= b.l || b.l + b.w <= a.l || a.t + a.h <= b.t || b.t + b.h <= a.t;

/**
 * Share of pixels in Instagram's bottom strip and the card's side margins that differ from
 * the first design drawn on the same background. Nothing may be drawn there, so every design
 * must match the first. Runs in the page on the full 1080 × 1920 preview canvas.
 */
const strips = (reset: boolean) => {
  const c = document.querySelector('[data-story-canvas]') as HTMLCanvasElement;
  const ctx = c.getContext('2d')!;
  const parts = [
    ctx.getImageData(0, 1660, 1080, 260).data,
    ctx.getImageData(0, 300, 40, 1340).data,
    ctx.getImageData(1040, 300, 40, 1340).data,
  ];
  const w = window as unknown as { __strips?: Uint8ClampedArray[] };
  if (reset || !w.__strips) {
    w.__strips = parts.map((p) => new Uint8ClampedArray(p));
    return 0;
  }
  let diff = 0;
  let n = 0;
  parts.forEach((p, k) => {
    const ref = w.__strips![k]!;
    for (let i = 0; i < p.length; i += 4) {
      n += 1;
      if (
        Math.abs(p[i]! - ref[i]!) > 24 ||
        Math.abs(p[i + 1]! - ref[i + 1]!) > 24 ||
        Math.abs(p[i + 2]! - ref[i + 2]!) > 24
      )
        diff += 1;
    }
  });
  return diff / n;
};

test('story cards: every design stays in the safe frame, and the map never covers the stats', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 393, height: 852 });
  await startWithDemo(page, { tag: 'cards-visual' });
  await page.goto('/history');
  await page.locator('a[href^="/history/"]').first().click();
  await page.getByRole('button', { name: 'Workout options' }).click();
  await page.getByRole('menuitem', { name: 'Share' }).click();
  const sheet = page.getByRole('dialog', { name: 'Share to your story' });
  const canvas = sheet.locator('[data-story-canvas]');
  await expect(canvas).toBeVisible();
  await sheet.getByRole('button', { name: 'Champagne glow' }).click();

  const problems: string[] = [];
  let first = true;
  const check = async (label: string, id: string, withMap: boolean) => {
    await expect(canvas).toHaveAttribute('data-design', id);
    if (withMap) await expect(canvas).toHaveAttribute('data-map-box', /\d/, { timeout: 15_000 });
    await page.waitForTimeout(200);
    const stats = box(await canvas.getAttribute('data-box'))!;
    const map = box(await canvas.getAttribute('data-map-box'));
    if (!inFrame(stats))
      problems.push(`${label}: stats outside the safe frame ${JSON.stringify(stats)}`);
    if (map && !inFrame(map))
      problems.push(`${label}: map outside the safe frame ${JSON.stringify(map)}`);
    if (map && !apart(map, stats)) problems.push(`${label}: map covers the stats`);
    const changed = await page.evaluate(strips, first);
    first = false;
    if (changed > 0.001)
      problems.push(`${label}: drawn under Instagram's controls or on the edge (${changed})`);
  };

  for (const kind of ['Workout', 'New record']) {
    const chip = sheet.getByRole('button', { name: kind, exact: true });
    if (kind !== 'Workout') {
      if (!(await chip.count())) continue;
      await chip.click();
    }
    for (const [id, name] of DESIGNS) {
      const b = sheet.getByRole('button', { name, exact: true });
      if (!(await b.count())) continue;
      await b.click();
      await check(`${kind} ${name}`, id, id === 'H');
    }
  }

  // The map added to every other design of the workout card. The Workout and New record chips
  // only show when the demo workout has a record, which depends on the day the test runs; a
  // click on a missing chip used to wait until the test timed out.
  const workoutChip = sheet.getByRole('button', { name: 'Workout', exact: true });
  if (await workoutChip.count()) await workoutChip.click();
  await sheet.getByRole('button', { name: 'Sticker stats', exact: true }).click();
  await sheet.getByRole('switch', { name: 'Add the muscle map' }).click();
  for (const [id, name] of DESIGNS.slice(0, 7)) {
    await sheet.getByRole('button', { name, exact: true }).click();
    await check(`Workout ${name} with the map`, id, true);
    await shot(canvas, `card-with-map-${id}`);
  }

  // The editor itself: the controls never sit under the Share and Save bar.
  const r = await page.evaluate(audit, { screenW: 393, scopeSel: '[data-story-editor]' });
  problems.push(...r.map((x) => 'editor: ' + x));
  expect(problems).toEqual([]);
});

for (const [name, w, h] of [
  ['iphone16', 393, 852],
  ['galaxy', 360, 780],
  ['laptop', 1440, 900],
] as const) {
  test(`release 2 screens fit on ${name}: muscle map, Brain, Why`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: w, height: h });
    await startWithDemo(page, { tag: 'visual' });
    const problems: string[] = [];
    const scan = async (where: string, scopeSel = 'main') => {
      const r = await page.evaluate(audit, { screenW: w, scopeSel });
      problems.push(...r.map((x) => `${where}: ${x}`));
    };

    // The muscle map on a workout: both figures drawn, side by side, inside their card.
    const map = async (where: string) => {
      const card = page.locator('[data-muscle-map]').first();
      await card.scrollIntoViewIfNeeded();
      await expect(card.locator('[data-real-body-map="ready"]')).toBeVisible({ timeout: 15_000 });
      const c = (await card.boundingBox())!;
      const f = (await card.locator('[data-real-body="front"] svg').boundingBox())!;
      const b = (await card.locator('[data-real-body="back"] svg').boundingBox())!;
      if (f.width < 90 || b.width < 90) problems.push(`${where}: figures too small`);
      if (f.x + f.width > b.x + 1) problems.push(`${where}: figures overlap`);
      for (const x of [f, b])
        if (x.x < c.x - 1 || x.x + x.width > c.x + c.width + 1)
          problems.push(`${where}: figure outside its card`);
      await scan(where);
      await shot(card, `${name}-${where}-map`);
    };
    await page.goto('/history');
    await page.locator('a[href^="/history/"]').first().click();
    await map('workout');
    await page.goto('/');
    if (await page.locator('[data-muscle-map]').count()) await map('home');

    // The Brain page: the stage and its ring fit, nothing overlaps.
    await page.goto('/brain');
    const hero = page.locator('[data-brain-hero]');
    await expect(hero).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-brain-stage]')).not.toBeEmpty();
    await page.waitForTimeout(1500); // the ring animates in
    await scan('brain');
    const hb = (await hero.boundingBox())!;
    if (hb.x < 0 || hb.x + hb.width > w + 1) problems.push('brain: stage off screen');
    await shot(page, `${name}-brain`);

    // Why on a change of next week's plan.
    await page.goto('/report');
    await expect(page.locator('[data-next-week]')).toBeVisible({ timeout: 30_000 });
    await page.locator('[data-coming-up-add]').click();
    const form = page.locator('[data-coming-up-form]');
    await form.getByRole('button', { name: 'Exams' }).click();
    const day = (n: number) => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return d.toISOString().slice(0, 10);
    };
    await form.getByLabel('First day').fill(day(-7));
    await form.getByLabel('Last day').fill(day(14));
    await page.locator('[data-coming-up-save]').click();
    await page.locator('[data-plan-why]').first().click();
    const why = page.locator('[data-why-sheet]');
    await expect(why).toBeVisible();
    await page.waitForTimeout(400);
    await scan('why sheet', 'dialog[open]');
    await shot(page, `${name}-why`);

    expect(problems).toEqual([]);
  });
}

test('the Brain while it is still learning a new account', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 393, height: 852 });
  await signUpFresh(page, { tag: 'brain-new' });
  await page.goto('/brain');
  const hero = page.locator('[data-brain-hero]');
  await expect(hero).toBeVisible({ timeout: 20_000 });
  await expect(hero).not.toHaveAttribute('data-learned', 'true');
  await page.waitForTimeout(1500);
  expect(await page.evaluate(audit, { screenW: 393, scopeSel: 'main' })).toEqual([]);
  await shot(page, 'brain-learning');
});

for (const [name, w, h] of [
  ['iphone16', 393, 852],
  ['iphone-se', 375, 667],
  ['galaxy', 360, 780],
  ['laptop', 1440, 900],
] as const) {
  test(`welcome screen fits on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    for (const path of ['/sign-up?next=/', '/sign-in']) {
      await page.goto(path);
      const welcome = page.locator('[data-auth-welcome]');
      await expect(welcome).toBeVisible();
      await page.waitForTimeout(600);
      const problems = await page.evaluate(audit, { screenW: w, scopeSel: '[data-auth-welcome]' });
      // The orbit is art: it may never sit under the title or the buttons.
      const orbit = (await page.locator('[data-auth-orbit]').boundingBox())!;
      for (const sel of ['h1', '[data-continue-email]']) {
        const b = (await welcome.locator(sel).first().boundingBox())!;
        if (
          !apart(
            { l: orbit.x, t: orbit.y, w: orbit.width, h: orbit.height },
            { l: b.x, t: b.y, w: b.width, h: b.height },
          )
        )
          problems.push(`${path}: orbit under ${sel}`);
      }
      expect(problems).toEqual([]);
      await shot(page, `${name}-welcome${path.replace(/[/?=]/g, '-')}`);
    }
  });
}
