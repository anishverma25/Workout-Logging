import { TRIAL_DAYS } from '../domain/entitlement/limits';
/**
 * The pages anyone can open without an account, with what search engines and link previews
 * show for each. One list serves three places:
 *
 * - the build (`build/seo.ts`), which writes a copy of index.html per page with its own title,
 *   description and canonical address, and the sitemap;
 * - `usePageMeta`, which sets the same three in the browser as people move between pages;
 * - the tests, which keep the list, the router and the sitemap in step.
 *
 * Only relative imports and no browser APIs here: the build reads this file from Node.
 */

import { GUIDES, SITE_ORIGIN, guideHtml, guide, structuredData } from './marketing';

export { SITE_ORIGIN };

export interface PublicPage {
  path: string;
  /** The full title, as it shows in search results and the browser tab. */
  title: string;
  /** About 150 characters: the line under the title in search results. */
  description: string;
  /** Listed in sitemap.xml. Sign in and password pages are reachable but not worth listing. */
  inSitemap: boolean;
  /**
   * Kept out of search results (`noindex, follow`): the sign-in and sign-up forms, which have
   * nothing to read. Links on them are still followed.
   */
  noindex?: boolean;
  /** Shown as a trail under the result (BreadcrumbList): pages one level below home. */
  breadcrumb?: string;
  /**
   * The day this page's words last changed (YYYY-MM-DD), written into sitemap.xml as lastmod.
   * Only set when the date is known for sure; change it in the same commit as the words. A page
   * without it simply has no lastmod (search engines treat a wrong date worse than none).
   */
  updated?: string;
}

export const HOME_PAGE: PublicPage = {
  path: '/',
  title: 'Macrotrophy: Workout Tracker, Indian Food Calorie Counter',
  description: `Log every set and every Indian meal in one app. Macrotrophy plans your next week from both, with Macrotrophy AI and a weekly report. ${TRIAL_DAYS} days of Pro free.`,
  inSitemap: true,
  // The approved home page went live on 5 December 2026.
  updated: '2026-12-05',
};

/** The science page, open to everyone: every formula in the app and the research behind it. */
export const SCIENCE_PAGE: PublicPage = {
  path: '/science',
  title: 'The science behind every number | Macrotrophy',
  description:
    'Estimated one rep max, hard sets, volume, body weight trend, calories and protein: the formula behind every number in Macrotrophy and the research it rests on.',
  inSitemap: true,
  breadcrumb: 'The science',
};

export const PUBLIC_PAGES: PublicPage[] = [
  HOME_PAGE,
  SCIENCE_PAGE,
  ...GUIDES.map((g) => ({
    path: g.path,
    title: g.title,
    description: g.description,
    inSitemap: true,
    breadcrumb: g.heading,
  })),
  {
    path: '/welcome',
    title: 'Take the tour | Macrotrophy',
    description:
      'See how Macrotrophy logs workouts and Indian meals, tracks your progress and coaches you with Macrotrophy AI, using sample data and no account.',
    // The tour is sample screens drawn by the app, saying what the home page already says in
    // full HTML. Kept out of search results so it never competes with the home page; its
    // links are still followed. (December 2026, SEO report item 22b.)
    inSitemap: false,
    noindex: true,
  },
  {
    path: '/sign-up',
    title: 'Create your account | Macrotrophy',
    description:
      'Create a free Macrotrophy account to log workouts, keep your training backed up and see your progress on every device.',
    inSitemap: false,
    noindex: true,
  },
  {
    path: '/start',
    title: 'Get started | Macrotrophy',
    description:
      'Answer a few questions and get a training and food plan made for you, then save it with a free account.',
    // The new onboarding (December 2026): screens drawn by the app, kept out of search results.
    inSitemap: false,
    noindex: true,
  },
  {
    path: '/start/save',
    title: 'Save your personal plan | Macrotrophy',
    description: 'Create a free Macrotrophy account to keep your plan on every device.',
    inSitemap: false,
    noindex: true,
  },
  {
    path: '/sign-in',
    title: 'Sign in | Macrotrophy',
    description: 'Sign in to Macrotrophy to log your workouts and see your progress.',
    inSitemap: false,
    noindex: true,
  },
  {
    path: '/terms',
    title: 'Terms and conditions | Macrotrophy',
    description:
      'The rules for using Macrotrophy, the workout log and progress tracker, in plain language.',
    inSitemap: true,
  },
  {
    path: '/privacy',
    title: 'Privacy policy | Macrotrophy',
    description:
      'What Macrotrophy keeps about you and your training, why, and how you can remove it.',
    inSitemap: true,
    // Where members come from and daily visit totals were added.
    updated: '2026-12-06',
  },
  {
    path: '/refunds',
    title: 'Cancellation and refund policy | Macrotrophy',
    description: 'How to cancel Macrotrophy Pro, and when a payment can be refunded.',
    inSitemap: true,
  },
  {
    path: '/contact',
    title: 'Contact us | Macrotrophy',
    description: 'How to reach the Macrotrophy team, by email or on Instagram.',
    inSitemap: true,
  },
];

export function publicPage(path: string): PublicPage | undefined {
  return PUBLIC_PAGES.find((p) => p.path === path);
}

/** BreadcrumbList structured data for a page one level below home, or null. */
export function breadcrumbData(page: PublicPage): string | null {
  if (!page.breadcrumb) return null;
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Macrotrophy', item: `${SITE_ORIGIN}/` },
      {
        '@type': 'ListItem',
        position: 2,
        name: page.breadcrumb,
        item: `${SITE_ORIGIN}${page.path}`,
      },
    ],
  };
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

export const ROBOTS_NOINDEX = '<meta name="robots" content="noindex, follow" />';

/** sitemap.xml for the pages worth listing. No dates: a wrong date is worse than none. */
export function sitemapXml(pages: PublicPage[] = PUBLIC_PAGES): string {
  const urls = pages
    .filter((p) => p.inSitemap)
    .map(
      (p) =>
        `  <url><loc>${SITE_ORIGIN}${p.path}</loc>${p.updated ? `<lastmod>${p.updated}</lastmod>` : ''}</url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

const escapeAttr = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * index.html for one public page: its title, description and canonical address (also in the
 * share preview tags), and without the landing page, which belongs to the home page only.
 * Throws if a tag it must replace is missing, so a changed index.html fails the build.
 */
export function pageHtml(indexHtml: string, page: PublicPage, rootHtml?: string): string {
  const url = `${SITE_ORIGIN}${page.path}`;
  const replacements: [RegExp, string][] = [
    [/<title>[^<]*<\/title>/, `<title>${escapeAttr(page.title)}</title>`],
    [
      /<meta name="description" content="[^"]*" \/>/,
      `<meta name="description" content="${escapeAttr(page.description)}" />`,
    ],
    [/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`],
    [/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`],
    [
      /<meta property="og:title" content="[^"]*" \/>/,
      `<meta property="og:title" content="${escapeAttr(page.title)}" />`,
    ],
    [
      /<meta name="twitter:title" content="[^"]*" \/>/,
      `<meta name="twitter:title" content="${escapeAttr(page.title)}" />`,
    ],
    [
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:description" content="${escapeAttr(page.description)}" />`,
    ],
    [
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/>/,
      `<meta name="twitter:description" content="${escapeAttr(page.description)}" />`,
    ],
  ];
  let html = indexHtml;
  for (const [pattern, value] of replacements) {
    if (!pattern.test(html)) throw new Error(`index.html is missing ${pattern}`);
    html = html.replace(pattern, value);
  }
  if (page.path === '/') {
    if (!html.includes('</head>')) throw new Error('index.html is missing </head>');
    return html.replace('</head>', `    ${structuredData()}\n  </head>`);
  }
  const landing = /\s*<!-- landing:start -->[\s\S]*<!-- landing:end -->/;
  if (!landing.test(html)) throw new Error('index.html is missing the landing markers');
  html = html.replace(landing, '');
  const head = [page.noindex ? ROBOTS_NOINDEX : null, breadcrumbData(page)].filter(Boolean);
  if (head.length) html = html.replace('</head>', `    ${head.join('\n    ')}\n  </head>`);
  const g = guide(page.path);
  const body = g ? guideHtml(g) : rootHtml;
  if (body) {
    if (!html.includes('<div id="root"></div>')) throw new Error('index.html is missing #root');
    html = html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  }
  return html;
}
