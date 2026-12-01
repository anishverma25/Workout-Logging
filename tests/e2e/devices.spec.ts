/**
 * Every main page on an iPhone 16 (393 px) and a small Galaxy (360 px) screen: nothing runs off
 * the side, the avatar stays beside the title, the title is clear of the top edge, and no two
 * buttons or links sit on top of each other (UI v3).
 */
import { expect, test } from '@playwright/test';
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
/** Layout problems inside `scopeSel` (a page's main, or an open sheet). Runs in the page. */
const audit = ({ screenW, scopeSel }: { screenW: number; scopeSel: string }) => {
  const scope = document.querySelector(scopeSel);
  if (!scope) return ['nothing to check: ' + scopeSel];
  // On a phone the layout viewport grows with anything that overflows, so innerWidth
  // would hide the problem: compare with the real screen width instead.
  const vw = Math.min(window.innerWidth, screenW);
  const out: string[] = [];
  if (document.documentElement.scrollWidth > vw || window.innerWidth > screenW)
    out.push('page scrolls sideways');
  scope.querySelectorAll('button, a, h1, h2, h3, p, span, label').forEach((el) => {
    const b = el.getBoundingClientRect();
    if (!b.width) return;
    if (el.closest('[data-scroll-x], .overflow-x-auto')) return;
    if (b.right > vw + 0.5 || b.left < -0.5)
      out.push('off screen: ' + (el.textContent || '').trim().slice(0, 30));
  });
  // The avatar must sit on the same line as the start of the title.
  const h1 = [...scope.querySelectorAll('h1')].find((e) => e.getBoundingClientRect().width > 0);
  const av = scope.querySelector('header a[href="/more"]');
  if (h1 && av) {
    const a = av.getBoundingClientRect(),
      t = h1.getBoundingClientRect();
    if (a.top > t.top + 12) out.push('avatar below title');
  }
  // No tappable thing may cover another: overlapping buttons mean a mistap on a phone.
  // The Community compose button floats over the feed by design (the page keeps room
  // below the last post for it), so it alone is left out.
  // What is really on screen: an element scrolled under a sheet's fixed footer is clipped by
  // its scroll area and cannot be tapped there, so only the visible part counts.
  const seen = (el: Element) => {
    let { left, top, right, bottom } = el.getBoundingClientRect();
    for (let p = el.parentElement; p; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (st.overflowX === 'visible' && st.overflowY === 'visible') continue;
      const r = p.getBoundingClientRect();
      left = Math.max(left, r.left);
      top = Math.max(top, r.top);
      right = Math.min(right, r.right);
      bottom = Math.min(bottom, r.bottom);
    }
    return { left, top, right, bottom };
  };
  const taps = [...scope.querySelectorAll('button, a')]
    .filter((el) => {
      const b = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return (
        b.width > 0 &&
        b.height > 0 &&
        st.visibility !== 'hidden' &&
        !el.closest('.sr-only') &&
        !el.hasAttribute('data-compose-fab')
      );
    })
    .slice(0, 250);
  for (let i = 0; i < taps.length; i++) {
    for (let j = i + 1; j < taps.length; j++) {
      const x = taps[i]!,
        y = taps[j]!;
      if (x.contains(y) || y.contains(x)) continue;
      const a = seen(x),
        b = seen(y);
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const hh = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 4 && hh > 4)
        out.push(
          'overlap: ' +
            (x.textContent || x.getAttribute('aria-label') || '').trim().slice(0, 20) +
            ' / ' +
            (y.textContent || y.getAttribute('aria-label') || '').trim().slice(0, 20),
        );
    }
  }

  // Short choices (segments, chips, pills) must keep their label on one line: a label
  // that wraps inside its pill is the "Total load" bug from the custom exercise sheet.
  scope
    .querySelectorAll('[role="radio"], [aria-pressed], [data-segmented] button')
    .forEach((el) => {
      const b = el.getBoundingClientRect();
      if (!b.width || b.height > 56) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      const tops = new Set(
        [...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top / 4)),
      );
      if (tops.size > 1) out.push('wrapped label: ' + (el.textContent || '').trim().slice(0, 30));
    });
  // Nothing may be cut by the edge of a sheet or card that clips (overflow hidden).
  if (scopeSel !== 'main')
    scope.querySelectorAll('[role="radio"], [aria-pressed]').forEach((el) => {
      if (el.closest('[data-scroll-x], .overflow-x-auto')) return;
      const b = el.getBoundingClientRect();
      const s = scope.getBoundingClientRect();
      if (b.width && (b.right > s.right + 0.5 || b.left < s.left - 0.5))
        out.push('cut by the sheet: ' + (el.textContent || '').trim().slice(0, 30));
    });
  if (scopeSel === 'main' && h1 && h1.getBoundingClientRect().top < 20)
    out.push('title too close to top: ' + Math.round(h1.getBoundingClientRect().top));
  return [...new Set(out)].slice(0, 6);
};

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
