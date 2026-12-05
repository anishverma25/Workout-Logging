const MOTION_ATTR = 'data-lp-motion';

/**
 * The home page's motion and its interactive parts (index.html `#landing`, styles in
 * src/styles/landing.css, content from src/app/landingPage.ts):
 *
 * - section heads rise in as they scroll into view;
 * - the hero video starts once the page has loaded (never with reduced motion or data saver);
 * - five phones come together on scroll (desktop), the Brain gathers its inputs, the AI answer
 *   writes itself out;
 * - the card rails scroll with their buttons, cards open their popup (a real dialog);
 * - the topic list swaps the phone and chart, creator cards are balanced into columns.
 *
 * The page reads in full without any of this: every word, card, popup text, answer and
 * testimonial is in the HTML. Only transform, opacity and clip-path animate.
 */
export function startLandingMotion(html: HTMLElement): () => void {
  const root = document.getElementById('landing');
  if (!root) return () => {};
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const stops: (() => void)[] = [];
  const on = <K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    fn: (e: WindowEventMap[K]) => void,
    opts?: AddEventListenerOptions,
  ) => {
    target.addEventListener(type, fn, opts);
    stops.push(() => target.removeEventListener(type, fn, opts));
  };
  const listen = (
    el: Element,
    type: string,
    fn: (e: Event) => void,
    opts?: AddEventListenerOptions,
  ) => {
    el.addEventListener(type, fn, opts);
    stops.push(() => el.removeEventListener(type, fn, opts));
  };
  const observe = (io: IntersectionObserver) => stops.push(() => io.disconnect());
  const hasIO = typeof IntersectionObserver !== 'undefined';
  const $ = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends Element = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];

  // Reveal: whatever is already on screen shows at once, the rest rises in as it arrives.
  const heads = $$('.rv');
  if (hasIO && !reduced) {
    for (const el of heads) {
      if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('in');
    }
    html.setAttribute(MOTION_ATTR, '');
    stops.push(() => html.removeAttribute(MOTION_ATTR));
    const rio = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            rio.unobserve(e.target);
          }
        }),
      { rootMargin: '0px 0px -8% 0px' },
    );
    heads.forEach((el) => rio.observe(el));
    observe(rio);
  } else {
    heads.forEach((el) => el.classList.add('in'));
  }

  stops.push(startNav(root, listen));
  stops.push(startRails(root, listen, hasIO, reduced));
  stops.push(startModal(root, listen));
  stops.push(startHero(root, on, listen, hasIO, reduced));
  stops.push(startTopics(root, listen, hasIO, reduced));
  stops.push(startConverge(root, on));
  stops.push(startBrain(root, listen, hasIO, reduced));
  stops.push(startCreators(root, on));

  // The AI answer reveals top to bottom, like it is being written (the real pixels only).
  const ai = $('#ai');
  const aiPhone = ai?.querySelector('.phone');
  if (
    ai &&
    aiPhone &&
    hasIO &&
    !reduced &&
    aiPhone.getBoundingClientRect().top > window.innerHeight
  ) {
    ai.classList.add('pre');
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            ai.classList.remove('pre');
            io.disconnect();
          }
        }),
      { threshold: 0.5 },
    );
    io.observe(aiPhone);
    observe(io);
    stops.push(() => ai.classList.remove('pre'));
  }

  return () => stops.splice(0).forEach((s) => s());
}

type Listen = (
  el: Element,
  type: string,
  fn: (e: Event) => void,
  opts?: AddEventListenerOptions,
) => void;
type On = <K extends keyof WindowEventMap>(
  target: Window,
  type: K,
  fn: (e: WindowEventMap[K]) => void,
  opts?: AddEventListenerOptions,
) => void;

function startNav(root: HTMLElement, listen: Listen): () => void {
  const button = root.querySelector<HTMLButtonElement>('.menu-btn');
  const menu = root.querySelector<HTMLElement>('#menu');
  if (!button || !menu) return () => {};
  const set = (open: boolean) => {
    button.setAttribute('aria-expanded', String(open));
    menu.hidden = !open;
  };
  listen(button, 'click', () => set(button.getAttribute('aria-expanded') !== 'true'));
  menu.querySelectorAll('a').forEach((a) => listen(a, 'click', () => set(false)));
  return () => set(false);
}

function startRails(
  root: HTMLElement,
  listen: Listen,
  hasIO: boolean,
  reduced: boolean,
): () => void {
  const stops: (() => void)[] = [];
  const state = (r: HTMLElement) => {
    const b = root.querySelectorAll<HTMLButtonElement>(`[data-rail="${r.id}"]`);
    if (b[0]) b[0].disabled = r.scrollLeft < 8;
    if (b[1]) b[1].disabled = r.scrollLeft + r.clientWidth >= r.scrollWidth - 8;
  };
  root.querySelectorAll<HTMLElement>('.rail').forEach((r) => {
    listen(r, 'scroll', () => state(r), { passive: true });
    state(r);
  });
  root.querySelectorAll<HTMLButtonElement>('[data-rail]').forEach((b) =>
    listen(b, 'click', () => {
      const r = root.querySelector<HTMLElement>(`#${b.dataset.rail}`);
      const first = r?.firstElementChild;
      if (!r || !first) return;
      r.scrollBy({
        left: (first.getBoundingClientRect().width + 24) * Number(b.dataset.dir),
        behavior: reduced ? 'auto' : 'smooth',
      });
    }),
  );
  // The food photo recording plays only while its card is on screen.
  const videos = [...root.querySelectorAll<HTMLVideoElement>('.acard video')];
  if (hasIO && videos.length) {
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          const v = e.target as HTMLVideoElement;
          if (e.isIntersecting && !reduced) v.play().catch(() => {});
          else v.pause();
        }),
      { threshold: 0.4 },
    );
    videos.forEach((v) => io.observe(v));
    stops.push(() => io.disconnect());
  }
  return () => stops.forEach((s) => s());
}

function startModal(root: HTMLElement, listen: Listen): () => void {
  const dlg = root.querySelector<HTMLDialogElement>('#modal');
  const ph = root.querySelector<HTMLElement>('#mPh');
  const content = root.querySelector<HTMLElement>('#mContent');
  const avail = root.querySelector<HTMLElement>('#mAvail');
  const close = root.querySelector<HTMLButtonElement>('#mClose');
  if (!dlg || !ph || !content || !avail || !close || typeof dlg.showModal !== 'function') {
    return () => {};
  }
  let last: HTMLElement | null = null;
  const open = (card: HTMLElement) => {
    const src = card.querySelector<HTMLElement>('.m-src');
    if (!src) return;
    last = card;
    const label = src.querySelector('[data-m-title]')?.textContent ?? '';
    ph.replaceChildren();
    if (src.dataset.video) {
      const v = document.createElement('video');
      v.poster = src.dataset.poster ?? '';
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.autoplay = true;
      v.setAttribute('aria-label', label);
      for (const [ext, type] of [
        ['webm', 'video/webm'],
        ['mp4', 'video/mp4'],
      ] as const) {
        const s = document.createElement('source');
        s.src = `${src.dataset.video}.${ext}`;
        s.type = type;
        v.appendChild(s);
      }
      ph.appendChild(v);
      ph.classList.add('rec');
    } else {
      const img = document.createElement('img');
      img.src = src.dataset.screen ?? '';
      img.alt = label;
      ph.appendChild(img);
      ph.classList.remove('rec');
    }
    avail.textContent = src.dataset.avail ?? '';
    // The hidden copy is plain text (so the page keeps one heading outline); the open popup's
    // title is the dialog's heading.
    content.replaceChildren(
      ...[...src.children].map((n) => {
        if (!(n as HTMLElement).hasAttribute('data-m-title')) return n.cloneNode(true);
        const h = document.createElement('h2');
        h.id = 'mTitle';
        h.textContent = n.textContent;
        return h;
      }),
    );
    dlg.querySelector<HTMLElement>('.m-body')?.scrollTo(0, 0);
    dlg.querySelector<HTMLElement>('.m-panel')?.scrollTo(0, 0);
    document.documentElement.style.overflow = 'hidden';
    dlg.showModal();
    close.focus();
  };
  const onClose = () => {
    document.documentElement.style.overflow = '';
    ph.replaceChildren();
    last?.focus();
  };
  listen(dlg, 'close', onClose);
  listen(dlg, 'click', (e) => {
    if (e.target === dlg) dlg.close();
  });
  listen(close, 'click', () => dlg.close());
  root.querySelectorAll<HTMLElement>('.pcard, .acard').forEach((card) => {
    listen(card, 'click', (e) => {
      // A link inside a card (the Instagram button in a hidden copy never shows) opens itself.
      if ((e.target as Element).closest('a')) return;
      open(card);
    });
    listen(card, 'keydown', (e) => {
      const k = (e as KeyboardEvent).key;
      if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        open(card);
      }
    });
  });
  return () => {
    if (dlg.open) dlg.close();
    document.documentElement.style.overflow = '';
  };
}

function startHero(
  root: HTMLElement,
  on: On,
  listen: Listen,
  hasIO: boolean,
  reduced: boolean,
): () => void {
  const vid = root.querySelector<HTMLVideoElement>('#heroVid');
  const pause = root.querySelector<HTMLButtonElement>('#heroPause');
  if (!vid || !pause) return () => {};
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (reduced || conn?.saveData) {
    pause.hidden = true;
    return () => {};
  }
  const stops: (() => void)[] = [];
  const PAUSE = pause.innerHTML;
  const PLAY =
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>';
  let wanted = true;
  // The poster is what people see first; the video comes after everything else has loaded.
  const start = () => {
    const mobile = window.matchMedia('(max-width:700px)').matches;
    const base = `/landing/v4/v/hero-${mobile ? 'mobile' : 'desktop'}`;
    const webm = vid.canPlayType('video/webm; codecs="vp9"');
    vid.style.opacity = '0';
    vid.style.transition = 'opacity .6s ease';
    vid.addEventListener('playing', () => (vid.style.opacity = '1'), { once: true });
    vid.src = `${base}.${webm ? 'webm' : 'mp4'}`;
    vid.preload = 'auto';
    vid.play().catch(() => {});
  };
  const later = () => {
    const idle = (
      window as Window & { requestIdleCallback?: (f: () => void, o?: object) => number }
    ).requestIdleCallback;
    if (idle) idle(start, { timeout: 2500 });
    else setTimeout(start, 600);
  };
  if (document.readyState === 'complete') later();
  else on(window, 'load', later, { once: true });
  listen(pause, 'click', () => {
    if (vid.paused) {
      wanted = true;
      vid.play().catch(() => {});
      pause.innerHTML = PAUSE;
      pause.setAttribute('aria-label', 'Pause background video');
    } else {
      wanted = false;
      vid.pause();
      pause.innerHTML = PLAY;
      pause.setAttribute('aria-label', 'Play background video');
    }
  });
  if (hasIO) {
    const io = new IntersectionObserver((es) =>
      es.forEach((e) => {
        if (!e.isIntersecting) vid.pause();
        else if (wanted && vid.src) vid.play().catch(() => {});
      }),
    );
    io.observe(vid);
    stops.push(() => io.disconnect());
  }
  stops.push(() => vid.pause());
  return () => stops.forEach((s) => s());
}

function startTopics(
  root: HTMLElement,
  listen: Listen,
  hasIO: boolean,
  reduced: boolean,
): () => void {
  const items = [...root.querySelectorAll<HTMLLIElement>('#topics .topic')];
  const screen = root.querySelector<HTMLImageElement>('#deepScreen');
  const chart = root.querySelector<HTMLImageElement>('#deepCard');
  const float = root.querySelector<HTMLElement>('#deepFloat');
  if (!items.length || !screen || !chart || !float) return () => {};
  const stops: (() => void)[] = [];
  const draw = () => {
    if (reduced) return;
    float.classList.add('draw');
    void chart.offsetWidth;
    requestAnimationFrame(() => requestAnimationFrame(() => float.classList.remove('draw')));
  };
  let cur = 0;
  let timer = 0;
  const pick = (i: number) => {
    if (i === cur) return;
    cur = i;
    const li = items[i]!;
    items.forEach((it, k) => {
      it.setAttribute('aria-current', String(k === i));
      it.querySelector('button')?.setAttribute('aria-expanded', String(k === i));
    });
    screen.style.opacity = '0';
    chart.style.opacity = '0';
    window.clearTimeout(timer);
    timer = window.setTimeout(
      () => {
        screen.src = li.dataset.screen ?? screen.src;
        chart.src = li.dataset.card ?? chart.src;
        chart.alt = li.dataset.alt ?? '';
        const show = () => {
          screen.style.opacity = '1';
          chart.style.opacity = '1';
          draw();
        };
        if (chart.complete) show();
        else chart.onload = show;
      },
      reduced ? 0 : 220,
    );
  };
  items.forEach((li, i) => {
    const b = li.querySelector('button');
    if (b) listen(b, 'click', () => pick(i));
  });
  if (hasIO && !reduced) {
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            draw();
            io.disconnect();
          }
        }),
      { threshold: 0.5 },
    );
    io.observe(float);
    stops.push(() => io.disconnect());
  }
  stops.push(() => window.clearTimeout(timer));
  return () => stops.forEach((s) => s());
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

/** Section 3 (desktop only; phones and reduced motion see the still photo): reversible, no scroll hijack. */
function startConverge(root: HTMLElement, on: On): () => void {
  const sec = root.querySelector<HTMLElement>('#converge');
  const stage = root.querySelector<HTMLElement>('#cvStage');
  const cap = root.querySelector<HTMLElement>('#cvCap');
  const labels = root.querySelector<HTMLElement>('#cvLabels');
  if (!sec || !stage || !cap || !labels) return () => {};
  const phones = [...stage.querySelectorAll<HTMLElement>('.cv-phone')];
  const home = phones[2]?.querySelector<HTMLElement>('.layer');
  if (phones.length !== 5 || !home) return () => {};
  const frame = () => {
    if (sec.offsetParent === null) return; // hidden on this screen
    const r = sec.getBoundingClientRect();
    const total = r.height - window.innerHeight;
    const p = clamp(-r.top / Math.max(1, total));
    const W = stage.clientWidth;
    const pw = phones[0]!.offsetWidth;
    const gap = Math.min(pw * 1.08, (W - pw) / 4.2);
    const m = ease(seg(p, 0.28, 0.68));
    phones.forEach((el, i) => {
      const o = i - 2;
      const ao = Math.abs(o);
      const sg = Math.sign(o);
      const x0 = o * gap;
      const x1 = sg * pw * (ao === 1 ? 0.52 : 0.9);
      const x = x0 + (x1 - x0) * m;
      const s0 = 1 - 0.05 * ao;
      const s1 = o === 0 ? 1.16 : ao === 1 ? 0.86 : 0.72;
      const sc = s0 + (s1 - s0) * m;
      const y = o === 0 ? 0 : ao * 10 * m;
      el.style.transform = `translate3d(${x}px,${y}px,${-ao * 160 * m}px) rotateY(${-o * 14 * m}deg) scale(${sc})`;
      el.style.opacity = String(o === 0 ? 1 : 1 - 0.28 * m * (ao - 1));
      el.style.filter = o === 0 ? 'none' : `brightness(${1 - 0.18 * m * ao})`;
      el.style.zIndex = String(10 - ao);
    });
    home.style.opacity = String(seg(p, 0.62, 0.74));
    labels.style.opacity = String(1 - seg(p, 0.3, 0.45));
    cap.classList.toggle('on', p > 0.74);
  };
  let tick = 0;
  const onScroll = () => {
    if (!tick) tick = requestAnimationFrame(() => ((tick = 0), frame()));
  };
  on(window, 'scroll', onScroll, { passive: true });
  on(window, 'resize', frame);
  frame();
  return () => {
    if (tick) cancelAnimationFrame(tick);
    cap.classList.remove('on');
  };
}

/** Section 5: inputs arrive, gold lines draw into the ring, then the screen and next week's plan. */
function startBrain(
  root: HTMLElement,
  listen: Listen,
  hasIO: boolean,
  reduced: boolean,
): () => void {
  const brain = root.querySelector<HTMLElement>('#brain');
  const ring = root.querySelector<HTMLElement>('#bRing');
  const out = root.querySelector<HTMLElement>('#bOut');
  const ins = root.querySelector<HTMLElement>('#bInsight');
  const replay = root.querySelector<HTMLButtonElement>('#bReplay');
  const links = root.querySelector<SVGSVGElement>('#bLinks');
  const arc = ring?.querySelector<SVGCircleElement>('.arc');
  if (!brain || !ring || !out || !ins || !replay || !links || !arc) return () => {};
  const inputs = [...brain.querySelectorAll<HTMLElement>('.b-in-wrap')];
  const phone = () => window.matchMedia('(max-width:899px)').matches;
  let timers: number[] = [];
  const clear = () => {
    timers.forEach((t) => window.clearTimeout(t));
    timers = [];
  };
  const showAll = () => {
    clear();
    inputs.forEach((w) => {
      w.removeAttribute('style');
      const im = w.querySelector<HTMLElement>('.b-in');
      im?.removeAttribute('style');
      w.querySelector<HTMLElement>('.tag')?.removeAttribute('style');
    });
    // Keep the four positions the page set inline.
    const pos = ['left:0;top:0', 'right:0;top:0', 'left:0;bottom:0', 'right:0;bottom:0'];
    inputs.forEach((w, i) => w.setAttribute('style', pos[i] ?? ''));
    links.innerHTML = '';
    arc.style.cssText = '';
    ring.style.cssText = '';
    out.style.cssText = '';
    ins.style.cssText = '';
  };
  const reset = () => {
    clear();
    inputs.forEach((w) => {
      const im = w.querySelector<HTMLElement>('.b-in')!;
      im.style.opacity = '0';
      im.style.transform = 'translateY(16px)';
      w.querySelector<HTMLElement>('.tag')!.style.opacity = '0';
      w.style.transition = 'none';
      w.style.transform = 'none';
      w.style.opacity = '1';
    });
    arc.style.transition = 'none';
    arc.style.strokeDashoffset = '1';
    ring.style.opacity = '1';
    ring.style.scale = '1';
    out.style.opacity = '0';
    out.style.translate = '-50% -46%';
    ins.style.opacity = '0';
    ins.style.translate = '0 20px';
    replay.classList.remove('on');
  };
  const drawLinks = () => {
    const sr = brain.getBoundingClientRect();
    const rc = ring.getBoundingClientRect();
    const cx = rc.left + rc.width / 2 - sr.left;
    const cy = rc.top + rc.height / 2 - sr.top;
    const R = rc.width / 2;
    links.innerHTML = inputs
      .map((w) => {
        const b = w.querySelector('.b-in')!.getBoundingClientRect();
        const x = b.left - sr.left + b.width / 2;
        const y = b.top - sr.top + b.height / 2;
        const dx = cx - x;
        const dy = cy - y;
        const d = Math.hypot(dx, dy);
        const ex = cx - (dx / d) * R;
        const ey = cy - (dy / d) * R;
        const half = Math.min(b.width, b.height) * 0.5;
        const sx = x + (dx / d) * half;
        const sy = y + (dy / d) * half;
        const mx = (sx + ex) / 2 + (dy / d) * 30;
        const my = (sy + ey) / 2 - (dx / d) * 30;
        return `<path d="M${sx.toFixed(1)} ${sy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/><circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="3.5" opacity="0"/>`;
      })
      .join('');
    requestAnimationFrame(() =>
      links.querySelectorAll<SVGPathElement>('path').forEach((p, i) => {
        p.style.transition = `stroke-dashoffset .9s cubic-bezier(.4,0,.2,1) ${i * 0.12}s`;
        p.style.strokeDashoffset = '0';
        const c = p.nextElementSibling as SVGCircleElement | null;
        if (c) {
          c.style.transition = `opacity .3s ease ${0.8 + i * 0.12}s`;
          c.setAttribute('opacity', '1');
        }
      }),
    );
  };
  const play = () => {
    if (phone()) return showAll();
    reset();
    links.innerHTML = '';
    links.style.transition = 'none';
    links.style.opacity = '1';
    const T = (ms: number, f: () => void) => timers.push(window.setTimeout(f, ms));
    inputs.forEach((w, i) =>
      T(200 + i * 320, () => {
        const im = w.querySelector<HTMLElement>('.b-in')!;
        im.style.opacity = '1';
        im.style.transform = 'none';
        w.querySelector<HTMLElement>('.tag')!.style.opacity = '1';
      }),
    );
    T(1900, drawLinks);
    T(1900, () => {
      arc.style.transition = 'stroke-dashoffset 3.2s cubic-bezier(.4,0,.2,1)';
      arc.style.strokeDashoffset = '0';
    });
    T(3400, () => {
      const sr = brain.getBoundingClientRect();
      const rc = ring.getBoundingClientRect();
      const cx = rc.left + rc.width / 2 - sr.left;
      const cy = rc.top + rc.height / 2 - sr.top;
      inputs.forEach((w, i) => {
        const b = w.getBoundingClientRect();
        const dx = cx - (b.left - sr.left + b.width / 2);
        const dy = cy - (b.top - sr.top + b.height / 2);
        w.style.transition = `transform 1.3s cubic-bezier(.6,0,.25,1) ${i * 0.08}s,opacity .8s ease ${0.55 + i * 0.08}s`;
        w.style.transform = `translate(${dx}px,${dy}px) scale(.16)`;
        w.style.opacity = '0';
      });
      links.style.transition = 'opacity .9s ease .5s';
      links.style.opacity = '0';
    });
    T(5300, () => {
      ring.style.transition = 'opacity .6s,scale .8s cubic-bezier(.2,.8,.2,1)';
      ring.style.scale = '1.12';
    });
    T(5900, () => {
      ring.style.opacity = '0';
      ring.style.scale = '1.3';
      out.style.opacity = '1';
      out.style.translate = '-50% -50%';
    });
    T(6700, () => {
      ins.style.opacity = '1';
      ins.style.translate = '0 0';
    });
    T(7600, () => replay.classList.add('on'));
  };
  listen(replay, 'click', play);
  if (reduced || !hasIO) {
    // The end state, still: the screen and the plan, no inputs or ring.
    if (!phone()) {
      inputs.forEach((w) => (w.style.opacity = '0'));
      ring.style.opacity = '0';
    }
    return () => showAll();
  }
  // Only hide what is not on screen yet, so nothing someone is looking at disappears.
  if (!phone() && brain.getBoundingClientRect().top > window.innerHeight * 0.6) reset();
  const io = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (e.isIntersecting) {
          play();
          io.disconnect();
        }
      }),
    { threshold: 0.45 },
  );
  io.observe(brain);
  return () => {
    io.disconnect();
    showAll();
  };
}

/** Creator cards in balanced columns: lengths differ, so a plain grid leaves holes. */
function startCreators(root: HTMLElement, on: On): () => void {
  const grid = root.querySelector<HTMLElement>('#crGrid');
  if (!grid) return () => {};
  const cards = [...grid.querySelectorAll<HTMLElement>('.cr')];
  if (cards.length !== 7) return () => {};
  // Indexes into the cards (priority order); each plan keeps the columns close in height.
  const PLAN: Record<number, number[][]> = {
    1: [[0, 1, 2, 3, 4, 5, 6]],
    2: [
      [0, 2, 4, 5],
      [1, 3, 6],
    ],
    3: [
      [0, 1, 4],
      [2, 3],
      [5, 6],
    ],
  };
  let n = 0;
  const layout = () => {
    const want = window.innerWidth >= 1100 ? 3 : window.innerWidth >= 720 ? 2 : 1;
    if (want === n) return;
    n = want;
    grid.replaceChildren(
      ...PLAN[want]!.map((col) => {
        const d = document.createElement('div');
        d.className = 'cr-col';
        col.forEach((i) => d.appendChild(cards[i]!));
        return d;
      }),
    );
    grid.dataset.cols = String(want);
  };
  layout();
  on(window, 'resize', layout);
  return () => {
    grid.replaceChildren(...cards);
    delete grid.dataset.cols;
  };
}
