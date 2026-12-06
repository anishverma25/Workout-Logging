/**
 * Checks the live site the way a search engine sees it (no scripts, no service worker):
 * robots.txt, the sitemap and every page in it, the "keep out of search" header on addresses
 * that are not public pages, llms.txt, the share image, and the moves from the old addresses.
 *
 *   node scripts/seo-live-check.mjs [https://macrotrophy.in]
 *
 * Run by .github/workflows/seo-live.yml after each deploy, and every day by seo-live-daily.yml on the
 * repository's default branch (scheduled runs only start from there). Exits 1 on a problem.
 */
const BASE = (process.argv[2] ?? 'https://macrotrophy.in').replace(/\/$/, '');
const LEGACY = ['https://overloadgym.in', 'https://www.macrotrophy.in'];
const problems = [];
const ok = [];
const fail = (m) => problems.push(m);
let seen = 0;
/** Records a step as passed only when it added no problem. */
const pass = (m) => {
  ok.push(problems.length === seen ? m : `${m}: see FAIL lines`);
  seen = problems.length;
};
/** Drawn by the app (the interactive tour): no heading in the HTML by design, kept out of search. */
const APP_DRAWN = ['/welcome'];

const get = (url, opts = {}) =>
  fetch(url, { redirect: 'manual', headers: { 'user-agent': 'MacrotrophySEOCheck/1.0' }, ...opts });

// robots.txt
{
  const r = await get(`${BASE}/robots.txt`);
  const t = await r.text();
  if (r.status !== 200) fail(`robots.txt status ${r.status}`);
  if (!(r.headers.get('content-type') ?? '').includes('text/plain'))
    fail('robots.txt is not text/plain');
  if (!/User-agent: \*\s+Allow: \//.test(t)) fail('robots.txt does not allow everyone');
  if (!t.includes(`Sitemap: ${BASE}/sitemap.xml`)) fail('robots.txt has no sitemap line');
  for (const bot of [
    'Googlebot',
    'Bingbot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'PerplexityBot',
    'Claude-SearchBot',
    'Claude-User',
  ])
    if (new RegExp(`User-agent: ${bot}\\s+Disallow: /\\s`).test(t))
      fail(`robots.txt blocks ${bot}`);
  pass('robots.txt');
}

// sitemap and every page in it
const locs = [];
{
  const r = await get(`${BASE}/sitemap.xml`);
  const t = await r.text();
  if (r.status !== 200) fail(`sitemap status ${r.status}`);
  if (!(r.headers.get('content-type') ?? '').includes('xml')) fail('sitemap is not XML');
  if (!t.startsWith('<?xml') || !t.includes('<urlset')) fail('sitemap is not a urlset');
  for (const m of t.matchAll(/<loc>([^<]+)<\/loc>/g)) locs.push(m[1]);
  if (locs.length < 5) fail(`sitemap lists only ${locs.length} URLs`);
  // A lastmod, where there is one, is a real day and never in the future.
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  for (const m of t.matchAll(/<lastmod>([^<]+)<\/lastmod>/g))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(m[1]) || m[1] > tomorrow) fail(`sitemap lastmod ${m[1]}`);
  for (const path of APP_DRAWN) if (locs.includes(`${BASE}${path}`)) fail(`sitemap lists ${path}`);
  pass(`sitemap (${locs.length} URLs)`);
}
const titles = new Map();
const descriptions = new Map();
for (const loc of locs) {
  if (!loc.startsWith(`${BASE}/`)) fail(`sitemap URL on another address: ${loc}`);
  const r = await get(loc);
  const t = await r.text();
  if (r.status !== 200) {
    fail(`${loc}: status ${r.status}`);
    continue;
  }
  const canonical = /<link rel="canonical" href="([^"]+)"/.exec(t)?.[1];
  const title = /<title>([^<]+)<\/title>/.exec(t)?.[1];
  const description = /<meta name="description" content="([^"]+)"/.exec(t)?.[1];
  if (canonical !== loc) fail(`${loc}: canonical is ${canonical}`);
  if (!title) fail(`${loc}: no title`);
  if (!description) fail(`${loc}: no description`);
  if (/name="robots" content="[^"]*noindex/.test(t)) fail(`${loc}: noindex in the page`);
  if ((r.headers.get('x-robots-tag') ?? '').includes('noindex')) fail(`${loc}: noindex header`);
  if (!/<h1[\s>]/.test(t) && !APP_DRAWN.includes(new URL(loc).pathname))
    fail(`${loc}: no h1 in the HTML`);
  if (!/property="og:image" content="https:/.test(t)) fail(`${loc}: no share image`);
  if (titles.has(title)) fail(`${loc}: same title as ${titles.get(title)}`);
  if (descriptions.has(description))
    fail(`${loc}: same description as ${descriptions.get(description)}`);
  titles.set(title, loc);
  descriptions.set(description, loc);
}
pass('every sitemap page: 200, own canonical, title, description, h1, indexable');

// The home page's words are in the HTML, before any script.
{
  const t = await (await get(`${BASE}/`)).text();
  for (const words of [
    'One app.',
    'Everything you need',
    'The creators you follow',
    'Make progress',
    'application/ld+json',
  ])
    if (!t.includes(words)) fail(`home HTML is missing "${words}"`);
  pass('home page readable without scripts');
}

// Addresses that are not public pages stay out of search; private screens never get indexed.
for (const path of [`/does-not-exist-${Date.now()}`, '/history', '/sign-in', ...APP_DRAWN]) {
  const r = await get(`${BASE}${path}`);
  if (!(r.headers.get('x-robots-tag') ?? '').includes('noindex'))
    fail(`${path}: no noindex header`);
}
pass('non-public addresses carry noindex');

// A made-up address is a real 404 (with the app's page); real screens are not.
{
  const missing = await get(`${BASE}/does-not-exist-${Date.now()}`);
  if (missing.status !== 404) fail(`made-up address: status ${missing.status}, expected 404`);
  if (!(await missing.text()).includes('<div id="root"'))
    fail('made-up address: page body missing');
  for (const path of ['/history', '/sign-in', '/welcome', '/groups/global']) {
    const r = await get(`${BASE}${path}`);
    if (r.status !== 200) fail(`${path}: status ${r.status}, expected 200`);
  }
  pass('made-up addresses answer 404, screens 200');
}

// Files for search and AI tools.
{
  const l = await get(`${BASE}/llms.txt`);
  if (l.status !== 200 || !(await l.text()).startsWith('# Macrotrophy')) fail('llms.txt missing');
  const o = await get(`${BASE}/og-image.jpg`);
  if (o.status !== 200 || !(o.headers.get('content-type') ?? '').includes('image/'))
    fail('share image missing');
  pass('llms.txt and share image');
}

// Old and www addresses move with one permanent redirect, path kept.
for (const origin of LEGACY) {
  const r = await get(`${origin}/terms`);
  const to = r.headers.get('location');
  if (![301, 308].includes(r.status) || to !== `${BASE}/terms`)
    fail(`${origin}/terms: ${r.status} to ${to}`);
}
pass('old and www addresses redirect permanently');

for (const m of ok) console.log(m.endsWith('see FAIL lines') ? `!!   ${m}` : `ok   ${m}`);
for (const m of problems) console.log(`FAIL ${m}`);
process.exit(problems.length ? 1 : 0);
