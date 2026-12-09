/**
 * The layout audit shared by the device checks (UI v3) and the release visual checks
 * (December 2026). Passed to page.evaluate, so it must not use anything from outside itself.
 */
export /** Layout problems inside `scopeSel` (a page's main, or an open sheet). Runs in the page. */
const audit = ({ screenW, scopeSel }: { screenW: number; scopeSel: string }) => {
  // The first visible match: the page also holds the landing's hidden <main> (December 2026,
  // found when the card-edge check below caught nothing), which has no size and no content.
  const found = [...document.querySelectorAll(scopeSel)].find(
    (el) => el.getBoundingClientRect().width > 0,
  );
  // A full-screen page (the import column check, setup) has no <main>: check the whole page.
  const scope = found ?? (scopeSel === 'main' ? document.body : null);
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
        !el.hasAttribute('data-compose-fab') &&
        // A whole-card tap area drawn behind its own controls (meal tiles) is hidden from
        // assistive tech and sits under the labelled button on purpose.
        el.getAttribute('aria-hidden') !== 'true'
      );
    })
    .slice(0, 250);
  for (let i = 0; i < taps.length; i++) {
    for (let j = i + 1; j < taps.length; j++) {
      const x = taps[i]!,
        y = taps[j]!;
      if (x.contains(y) || y.contains(x)) continue;
      // A docked bottom bar floats over the page, which scrolls behind it: not a clash.
      if (!x.closest('[data-bottom-bar]') !== !y.closest('[data-bottom-bar]')) continue;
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
      // A choice card with a title line and a note line is two lines by design, not a pill.
      const blocks = [...el.children].filter((k) => getComputedStyle(k).display === 'block');
      if (blocks.length > 1) return;
      // Only the label's text lines count: an icon beside it sits a pixel or two lower.
      const tops = new Set<number>();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        if (!(t.textContent || '').trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(t);
        for (const r of range.getClientRects()) if (r.width > 1) tops.add(Math.round(r.top / 4));
      }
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
  // Nothing may stick out of the card it sits in (December 2026: the Progress "Volume load"
  // change capsule ran past its tile). Cards are the rounded surfaces; scrolling rows are left out.
  scope.querySelectorAll('.rounded-card').forEach((card) => {
    const c = card.getBoundingClientRect();
    if (!c.width) return;
    card.querySelectorAll('button, a, p, span, dd, dt, h2, h3').forEach((el) => {
      if (el.closest('[data-scroll-x], .overflow-x-auto, .sr-only')) return;
      const inner = el.closest('.rounded-card');
      if (inner !== card) return;
      const b = el.getBoundingClientRect();
      if (b.width && (b.right > c.right + 1 || b.left < c.left - 1))
        out.push('out of its card: ' + (el.textContent || '').trim().slice(0, 30));
    });
  });
  // Where the title sits on the page, so a test that scrolled down first is not misread.
  const titleTop = h1 ? h1.getBoundingClientRect().top + window.scrollY : null;
  if (scopeSel === 'main' && titleTop !== null && titleTop < 20)
    out.push('title too close to top: ' + Math.round(titleTop));
  return [...new Set(out)].slice(0, 6);
};
