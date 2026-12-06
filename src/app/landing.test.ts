import { readFileSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import { PRO_FEATURES } from '@/domain/entitlement/entitlement';
import {
  FREE_DUELS,
  FREE_GROUPS,
  FREE_PROGRESS_DAYS,
  FREE_ROUTINES,
  PRO_DUELS,
  PRO_GROUPS,
} from '@/domain/entitlement/limits';
import { LANDING_ATTR, wantsLanding } from './landing';
import { COACHING_PRICE, FAQ, PUBLIC_PRICES, fillLanding, structuredData } from './marketing';
import { CARDS, CREATORS, LANDING_FAQ, LP, MORE, SPOTLIGHTS, igUrl } from './landingPage';
import { PUBLIC_PAGES } from './publicPages';

const INDEX = fillLanding(readFileSync('index.html', 'utf8'));
const LANDING = INDEX.slice(
  INDEX.indexOf('<!-- landing:start -->'),
  INDEX.indexOf('<!-- landing:end -->'),
);
const BOOT = /<script>([\s\S]*?)<\/script>/.exec(INDEX)?.[1] ?? '';
const decode = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const TEXT = decode(LANDING);

/**
 * Pro features the page lists before the app gates them: the owner moves the recipe builder to
 * Pro (December 2026). Remove a key here once PRO_FEATURES has it.
 */
const OWNER_PLANNED_PRO = ['recipe_builder'];

function fakeStorage(entries: Record<string, string>) {
  const keys = Object.keys(entries);
  return {
    get length() {
      return keys.length;
    },
    key: (i: number) => keys[i] ?? null,
    getItem: (k: string) => entries[k] ?? null,
    setItem: () => {},
    removeItem: () => {},
  };
}

/** Runs index.html's head script and reports whether it showed the home page. */
function bootShows(pathname: string, storage: ReturnType<typeof fakeStorage>): boolean {
  return boot(pathname, storage).shown;
}

/** Runs the head script and also lists what it preloaded. */
function boot(pathname: string, storage: ReturnType<typeof fakeStorage>) {
  let shown = false;
  const preloads: string[] = [];
  runInNewContext(BOOT, {
    location: { pathname },
    localStorage: storage,
    document: {
      documentElement: {
        setAttribute: (name: string) => {
          if (name === LANDING_ATTR) shown = true;
        },
      },
      createElement: () => {
        const attrs: Record<string, string> = {};
        return { attrs, setAttribute: (k: string, v: string) => (attrs[k] = v) };
      },
      head: {
        appendChild: (el: { attrs: Record<string, string> }) => preloads.push(el.attrs.href ?? ''),
      },
    },
  });
  return { shown, preloads };
}

const CASES: [string, string, Record<string, string>][] = [
  ['first visit at home', '/', {}],
  ['first visit elsewhere', '/history', {}],
  ['finished the tour', '/', { 'overload.seenTour': '1' }],
  ['signed in', '/', { 'sb-abcdef-auth-token': '{}' }],
  ['only a sign-in code waiting', '/', { 'sb-abcdef-auth-token-code-verifier': 'x' }],
  ['other app data', '/', { 'overload.whatsNew': 'x' }],
];

describe('public home page', () => {
  const original = globalThis.localStorage;
  afterEach(() => {
    globalThis.localStorage = original;
  });

  it.each(CASES)('head script and app agree: %s', (_name, path, entries) => {
    const storage = fakeStorage(entries);
    globalThis.localStorage = storage as unknown as Storage;
    expect(bootShows(path, storage)).toBe(wantsLanding(path));
  });

  it('shows only to a first visit at home', () => {
    expect(CASES.filter(([, p, e]) => bootShows(p, fakeStorage(e))).map(([n]) => n)).toEqual([
      'first visit at home',
      'only a sign-in code waiting',
      'other app data',
    ]);
  });

  it('preloads the home page files only for visitors, and the app font only for the app', () => {
    // Landing visitors never download the app's Inter files; the app never downloads the
    // home page's poster or Figtree (they would compete with what is on screen).
    const visitor = boot('/', fakeStorage({}));
    expect(visitor.preloads).toEqual([
      '/fonts/figtree-latin.woff2',
      '/landing/v4/v/poster-mobile.webp',
      '/landing/v4/v/poster-desktop.webp',
    ]);
    for (const [path, entries] of [
      ['/', { 'overload.seenTour': '1' }],
      ['/history', {}],
      ['/', { 'sb-abcdef-auth-token': '{}' }],
    ] as const) {
      const app = boot(path, fakeStorage(entries));
      expect(app.shown).toBe(false);
      expect(app.preloads).toEqual(['/fonts/inter-400.woff2', '/fonts/inter-600.woff2']);
    }
    expect(INDEX).not.toMatch(/<link rel="preload" href="\/fonts\/inter/);
  });

  it('fills every marker', () => {
    expect(LANDING).not.toMatch(/<!-- LP_/);
    expect(LANDING.match(/class="pcard"/g)).toHaveLength(CARDS.length);
    expect(LANDING.match(/class="acard"/g)).toHaveLength(MORE.length);
    expect(LANDING.match(/class="topic"/g)).toHaveLength(4);
    expect(LANDING.match(/class="cv-phone phone"/g)).toHaveLength(5);
  });

  it('has one main heading, a way to sign in, and no broken links, images or videos', () => {
    expect(LANDING.match(/<h1[\s>]/g)).toHaveLength(1);
    // One outline: a heading per section; hidden popup copies are plain text.
    expect(LANDING.match(/<h2[\s>]/g)).toHaveLength(10);
    expect(LANDING).not.toMatch(/class="m-src"[^>]*>(?:(?!<\/div>).)*<h[1-6]/s);
    expect(LANDING).toContain('href="/sign-in"');
    const paths = PUBLIC_PAGES.map((p) => p.path);
    const instagram = [
      'https://www.instagram.com/macrotrophy.in/',
      ...[...CREATORS, ...Object.values(SPOTLIGHTS)].filter((p) => p.ig).map((p) => igUrl(p.ig!)),
    ];
    for (const [, href] of LANDING.matchAll(/href="([^"]+)"/g)) {
      if (href!.startsWith('#')) expect(LANDING, href).toContain(`id="${href!.slice(1)}"`);
      else if (href!.startsWith('https://')) expect(instagram, href).toContain(href);
      else expect(paths, href).toContain(href!.split('?')[0]);
    }
    const files = new Set<string>();
    for (const [, v] of LANDING.matchAll(
      /(?:src|srcset|poster|data-screen|data-card|data-poster)="([^"]+)"/g,
    ))
      for (const part of v!.split(',')) files.add(part.trim().split(' ')[0]!);
    for (const [, v] of LANDING.matchAll(/data-video="([^"]+)"/g)) {
      files.add(`${v}.webm`);
      files.add(`${v}.mp4`);
    }
    // The hero video is chosen by the script.
    for (const f of ['hero-desktop', 'hero-mobile'])
      for (const ext of ['webm', 'mp4']) files.add(`${LP}/v/${f}.${ext}`);
    expect(files.size).toBeGreaterThan(40);
    for (const f of files) expect(existsSync(`public${f}`), f).toBe(true);
  });

  it('describes photos and people, and loads nothing big before it is needed', () => {
    // The hero poster is the largest thing on the first screen: visitors load it at once (the
    // script right after it), the installed app never does (it stays lazy while #landing hides).
    expect(LANDING).toMatch(
      /class="poster"[^>]*fetchpriority="high"[^>]*><\/picture>\s*<script>[^<]*i\.loading="eager"/,
    );
    for (const [, tag] of LANDING.matchAll(/(<img[^>]*>)/g)) {
      expect(tag, tag).toMatch(/ alt="/);
      if (/class="(pcimg|av)"/.test(tag!)) expect(tag).toMatch(/alt="[^"]{3,}"/);
      // Every picture waits until it is near the screen; the poster is preloaded by the head
      // script for visitors only, so the installed app never downloads it.
      expect(tag, tag).toMatch(/loading="lazy"/);
    }
    for (const [, tag] of LANDING.matchAll(/(<video[^>]*>)/g))
      expect(tag).toMatch(/preload="none"/);
  });

  it('says the trial length the server gives new accounts, everywhere', async () => {
    const { TRIAL_DAYS, TRIAL_HOURS } = await import('@/domain/entitlement/entitlement');
    const latest = readFileSync('supabase/migrations/20261115000033_trial_14_days.sql', 'utf8');
    expect(latest).toContain(`set default now() + interval '${TRIAL_HOURS} hours'`);
    const text = INDEX.replace(/<[^>]+>/g, ' ');
    const mentions = [...text.matchAll(/(\w+) days (?:of Pro|free)/gi)].map((m) => m[1]);
    expect(mentions.length).toBeGreaterThanOrEqual(4);
    for (const m of mentions) expect(Number(m)).toBe(TRIAL_DAYS);
    for (const m of INDEX.matchAll(/content="[^"]*?(\d+) days of Pro free/g))
      expect(Number(m[1])).toBe(TRIAL_DAYS);
  });

  it('shows the real prices, with nothing crossed out', () => {
    const seed = readFileSync('supabase/migrations/20261113000024_pricing_coupons.sql', 'utf8');
    expect(seed).toContain(
      `price_inr = case id when 'monthly' then ${PUBLIC_PRICES.monthly} when 'quarterly' then ${PUBLIC_PRICES.quarterly} else ${PUBLIC_PRICES.yearly} end`,
    );
    for (const [id, price] of Object.entries(PUBLIC_PRICES)) {
      const el = new RegExp(`data-plan-price="${id}">([^<]*)`).exec(LANDING)?.[1] ?? '';
      expect(el, id).toContain(`₹${price.toLocaleString('en-IN')}`);
    }
    // The FAQ says the same prices.
    const pro = LANDING_FAQ.find((f) => f.q.includes('Pro'))!;
    for (const price of Object.values(PUBLIC_PRICES))
      expect(pro.a).toContain(`₹${price.toLocaleString('en-IN')}`);
    expect(LANDING).not.toMatch(/<s[ >]/);
    expect(LANDING).not.toMatch(/early bird/i);
    expect(LANDING).not.toMatch(/₹[\d,]+ a day/);
    expect(COACHING_PRICE).toBe(999);
  });

  it('states the plan limits the app enforces', () => {
    expect(TEXT).toContain(`${FREE_ROUTINES} routines, or start from a template`);
    expect(TEXT).toContain(`Progress for the last ${FREE_PROGRESS_DAYS} days`);
    expect(TEXT).toContain(`${FREE_GROUPS} group and ${FREE_DUELS} duel a week`);
    expect(TEXT).toContain(`<b>${PRO_GROUPS} groups</b> and ${PRO_DUELS} duels a week`);
  });

  it('lists only real Pro features', () => {
    const keys = [...LANDING.matchAll(/data-feature="([^"]+)"/g)].flatMap((m) => m[1]!.split(' '));
    expect(keys.length).toBeGreaterThan(6);
    for (const k of keys)
      expect([...Object.keys(PRO_FEATURES), ...OWNER_PLANNED_PRO], k).toContain(k);
  });

  it('quotes each real review exactly once on the whole page', () => {
    const people = [...CREATORS, ...Object.values(SPOTLIGHTS)];
    for (const p of people) {
      const count = TEXT.split(p.q).length - 1;
      expect(count, p.name).toBe(1);
    }
    // Every spotlight is used by exactly one card.
    const used = [...CARDS, ...MORE].map((c) => c.m.rev).filter(Boolean);
    expect(new Set(used).size).toBe(used.length);
    expect([...used].sort()).toEqual(Object.keys(SPOTLIGHTS).sort());
    // Creators link to their Instagram and show their own photo; no follower counts.
    for (const c of CREATORS) {
      expect(LANDING).toContain(`href="${igUrl(c.ig!)}"`);
      expect(existsSync(`public${LP}/r/${c.img}.webp`)).toBe(true);
    }
    expect(TEXT).not.toMatch(/followers/i);
    expect(LANDING.match(/data-review>/g)).toHaveLength(CREATORS.length - 1);
  });

  it('answers the same questions in the page and in the structured data', () => {
    for (const f of LANDING_FAQ) expect(TEXT).toContain(`<span data-faq-q>${f.q}</span>`);
    expect(FAQ.map((f) => f.q)).toEqual(LANDING_FAQ.map((f) => f.q));
    const ld = structuredData();
    for (const f of LANDING_FAQ) expect(ld).toContain(JSON.stringify(f.q).slice(1, -1));
  });

  it('follows the copy rules', () => {
    expect(INDEX).not.toMatch(/—/);
  });
});

describe('llms.txt', () => {
  const llms = readFileSync('public/llms.txt', 'utf8');
  it('states the same prices, trial and limits as the app', async () => {
    const { TRIAL_DAYS } = await import('@/domain/entitlement/limits');
    for (const price of Object.values(PUBLIC_PRICES))
      expect(llms).toContain(`₹${price.toLocaleString('en-IN')}`);
    expect(llms).toContain(`${TRIAL_DAYS} days of Pro free`);
    expect(llms).toContain(`${FREE_ROUTINES} routines`);
    expect(llms).toContain(`${FREE_PROGRESS_DAYS} days of Progress`);
    expect(llms).toContain(`${FREE_GROUPS} group and ${FREE_DUELS} duel a week`);
    expect(llms).toContain(`${PRO_GROUPS} groups and ${PRO_DUELS} duels a week`);
    expect(llms).not.toMatch(/—/);
  });
  it('links only to public pages', () => {
    const paths = PUBLIC_PAGES.map((p) => p.path);
    for (const [, url] of llms.matchAll(/\((https:\/\/macrotrophy\.in[^)]*)\)/g))
      expect(paths).toContain(new URL(url!).pathname);
  });
});

describe('robots.txt', () => {
  const robots = readFileSync('public/robots.txt', 'utf8');
  it('opens public pages to search and AI search, and lists the sitemap', () => {
    expect(robots).toMatch(/User-agent: \*\nAllow: \//);
    expect(robots).toContain('Sitemap: https://macrotrophy.in/sitemap.xml');
    // Only directives every crawler understands (Lighthouse and Search Console flag others).
    for (const line of robots.split('\n'))
      if (line.trim() && !line.startsWith('#'))
        expect(line, line).toMatch(/^(User-agent|Allow|Disallow|Sitemap): \S/);
    // Search and answer crawlers are never blocked by name.
    for (const bot of [
      'Googlebot',
      'Bingbot',
      'OAI-SearchBot',
      'ChatGPT-User',
      'PerplexityBot',
      'Claude-SearchBot',
      'Claude-User',
      'Applebot\n',
    ])
      expect(robots).not.toContain(`User-agent: ${bot}`);
  });
});
