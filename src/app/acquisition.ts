/**
 * Where new people come from (first touch), without cookies, third-party analytics or anything
 * personal (migration 20261206000046_acquisition.sql, owner reports in docs/admin-acquisition.md).
 *
 * What is kept, all of it sanitised here and checked again by the database:
 * - the category: organic search, AI assistant, social, referral, email, paid, campaign, or
 *   unattributed (no referrer and no campaign tag: typed address, an app that hides where it
 *   came from, or a bookmark; we never claim to know which, so it is never called "direct");
 * - the source (google, chatgpt, instagram...), the referring site's domain only (never its page),
 *   utm_source, utm_medium and utm_campaign (letters, numbers, dot, dash, underscore, 40 at most;
 *   utm_term and utm_content are dropped because they can carry search words);
 * - the first page, path only, with anything that looks like an id folded to `:id`;
 * - the day of the first visit.
 *
 * A visitor's first touch waits on this device until they sign up; then it is sent once with
 * their new account. Visits are only ever counted in daily totals per source and page.
 * This file has no imports so the tiny entry point (src/main.tsx) can use it.
 */

export type Category =
  'organic' | 'ai' | 'social' | 'referral' | 'email' | 'paid' | 'campaign' | 'unattributed';

export interface Touch {
  category: Category;
  source: string;
  medium: string;
  campaign: string;
  referrer: string;
  landing: string;
  day: string;
}

export const FIRST_TOUCH_KEY = 'overload.firstTouch';
export const PENDING_KEY = 'overload.acquisitionPending';
const VISIT_KEY = 'overload.visitCounted';

/** Our own addresses: moving between our pages is not a new source. */
const OWN = /(^|\.)(macrotrophy\.in|overloadgym\.in|overload-gym\.pages\.dev|localhost)$/;

/** Assistants that send people with a referrer or a utm_source naming themselves. */
const AI: [RegExp, string][] = [
  [/(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$/, 'chatgpt'],
  [/(^|\.)perplexity\.ai$/, 'perplexity'],
  [/(^|\.)(gemini\.google\.com|bard\.google\.com)$/, 'gemini'],
  [/(^|\.)(copilot\.microsoft\.com|copilot\.cloud\.microsoft)$/, 'copilot'],
  [/(^|\.)claude\.ai$/, 'claude'],
  [/(^|\.)(chat\.deepseek\.com|deepseek\.com)$/, 'deepseek'],
  [/(^|\.)(grok\.com|x\.ai)$/, 'grok'],
  [/(^|\.)meta\.ai$/, 'meta-ai'],
  [/(^|\.)you\.com$/, 'you'],
  [/(^|\.)phind\.com$/, 'phind'],
  [/(^|\.)poe\.com$/, 'poe'],
  [/(^|\.)chat\.mistral\.ai$/, 'mistral'],
];

const SEARCH: [RegExp, string][] = [
  [/(^|\.)google\.[a-z.]+$/, 'google'],
  [/(^|\.)bing\.com$/, 'bing'],
  [/(^|\.)duckduckgo\.com$/, 'duckduckgo'],
  [/(^|\.)search\.yahoo\.com$|(^|\.)yahoo\.com$/, 'yahoo'],
  [/(^|\.)ecosia\.org$/, 'ecosia'],
  [/(^|\.)yandex\.[a-z.]+$/, 'yandex'],
  [/(^|\.)baidu\.com$/, 'baidu'],
  [/(^|\.)search\.brave\.com$/, 'brave'],
];

const SOCIAL: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'facebook'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'x'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'linkedin'],
  [/(^|\.)reddit\.com$/, 'reddit'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
  [/(^|\.)(t\.me|telegram\.org)$/, 'telegram'],
  [/(^|\.)threads\.net$/, 'threads'],
  [/(^|\.)snapchat\.com$/, 'snapchat'],
  [/(^|\.)pinterest\.[a-z.]+$/, 'pinterest'],
  [/(^|\.)linktr\.ee$/, 'linktree'],
];

const EMAIL_HOSTS =
  /(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|mail\.yahoo\.com)$/;

/** Letters, numbers, dot, dash, underscore; lower case; 40 at most. Anything else is dropped. */
export function cleanValue(value: string | null | undefined, max = 40): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, max);
}

/** The referring site's host only: no page, no query, no www. */
export function referrerDomain(referrer: string | null | undefined): string {
  try {
    if (!referrer) return '';
    const url = new URL(referrer);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return cleanValue(url.hostname.replace(/^www\./, ''), 80);
  } catch {
    return '';
  }
}

/** The first page, path only, ids folded, 60 at most. */
export function cleanPath(pathname: string): string {
  const bare = String(pathname ?? '/').split(/[?#]/)[0] || '/';
  const folded = bare
    .toLowerCase()
    .split('/')
    // Words joined by dashes (a guide's slug) stay; anything with digits or one long run of
    // letters (an id, a code) is folded.
    .map((seg) =>
      /\d/.test(seg) || (seg.length >= 20 && !/^[a-z]+(-[a-z]+)+$/.test(seg))
        ? ':id'
        : seg.replace(/[^a-z0-9-]/g, ''),
    )
    .join('/');
  return (folded.startsWith('/') ? folded : `/${folded}`).slice(0, 60);
}

const match = (host: string, list: [RegExp, string][]) => list.find(([re]) => re.test(host))?.[1];

const PAID_MEDIUM = /^(cpc|ppc|paid|paid_social|paidsocial|display|cpm|ads?)$/;
const SOCIAL_MEDIUM =
  /^(social|social_media|bio|story|stories|reel|reels|post|influencer|creator)$/;

/**
 * One visit's touch: a campaign tag wins, then a paid click id, then the referring site.
 * Returns null for a move between our own pages (not a new source).
 */
export function classify(url: URL, referrer: string, day: string): Touch | null {
  const q = url.searchParams;
  const host = referrerDomain(referrer);
  const landing = cleanPath(url.pathname);
  const utmSource = cleanValue(q.get('utm_source'));
  const medium = cleanValue(q.get('utm_medium'));
  const campaign = cleanValue(q.get('utm_campaign'));
  const base = { medium, campaign, referrer: host && !OWN.test(host) ? host : '', landing, day };

  if (utmSource) {
    // ChatGPT and others add utm_source=chatgpt.com to the links they show.
    const named = match(utmSource, AI) ?? AI.find(([, name]) => utmSource.startsWith(name))?.[1];
    if (named) return { ...base, category: 'ai', source: named };
    if (PAID_MEDIUM.test(medium)) return { ...base, category: 'paid', source: utmSource };
    if (medium === 'email' || medium === 'newsletter')
      return { ...base, category: 'email', source: utmSource };
    const social = match(utmSource, SOCIAL) ?? SOCIAL.find(([, name]) => utmSource === name)?.[1];
    if (social || SOCIAL_MEDIUM.test(medium))
      return { ...base, category: 'social', source: social ?? utmSource };
    return { ...base, category: 'campaign', source: utmSource };
  }
  if (q.has('gclid') || q.has('gbraid') || q.has('wbraid'))
    return { ...base, category: 'paid', source: 'google' };
  if (q.has('msclkid')) return { ...base, category: 'paid', source: 'bing' };
  if (q.has('fbclid') && !host) return { ...base, category: 'social', source: 'facebook' };

  if (!host) return { ...base, category: 'unattributed', source: '' };
  if (OWN.test(host)) return null;
  const ai = match(host, AI);
  if (ai) return { ...base, category: 'ai', source: ai };
  if (EMAIL_HOSTS.test(host)) return { ...base, category: 'email', source: host };
  const search = match(host, SEARCH);
  if (search) return { ...base, category: 'organic', source: search };
  const social = match(host, SOCIAL);
  if (social) return { ...base, category: 'social', source: social };
  return { ...base, category: 'referral', source: host };
}

/** Automated browsers and crawlers are never counted. */
export function isAutomated(nav: Pick<Navigator, 'userAgent'> & { webdriver?: boolean }): boolean {
  return (
    nav.webdriver === true ||
    /bot|crawl|spider|slurp|lighthouse|headless|preview|facebookexternalhit|embedly|whatsapp/i.test(
      nav.userAgent,
    )
  );
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Called on every page load by the entry point, before anything else. For someone not signed in
 * on this device: keeps the first touch (never replaced by a later one) and counts the visit
 * once per browser session. Never throws.
 */
export function captureTouch(signedIn: boolean): void {
  try {
    if (signedIn) return;
    const touch = classify(new URL(window.location.href), document.referrer, today());
    if (!touch) return;
    if (!localStorage.getItem(FIRST_TOUCH_KEY))
      localStorage.setItem(FIRST_TOUCH_KEY, JSON.stringify(touch));
    // Crawlers and test browsers never sign up, but they must not be counted as visits.
    if (isAutomated(navigator) || sessionStorage.getItem(VISIT_KEY)) return;
    sessionStorage.setItem(VISIT_KEY, '1');
    countVisit(touch);
  } catch {
    // Storage blocked or an old browser: nothing is counted.
  }
}

/** The kept first touch, re-checked (it came from storage). */
export function storedTouch(storage: Pick<Storage, 'getItem'> = localStorage): Touch | null {
  try {
    const raw = storage.getItem(FIRST_TOUCH_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw) as Partial<Touch>;
    const categories: Category[] = [
      'organic',
      'ai',
      'social',
      'referral',
      'email',
      'paid',
      'campaign',
      'unattributed',
    ];
    if (!categories.includes(t.category as Category)) return null;
    return {
      category: t.category as Category,
      source: cleanValue(t.source, 80),
      medium: cleanValue(t.medium),
      campaign: cleanValue(t.campaign),
      referrer: cleanValue(t.referrer, 80),
      landing: cleanPath(t.landing ?? '/'),
      day: /^\d{4}-\d{2}-\d{2}$/.test(t.day ?? '') ? (t.day as string) : today(),
    };
  } catch {
    return null;
  }
}

/** One anonymous daily count, sent when the browser is idle. Fails silently. */
function countVisit(touch: Touch) {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !key || !import.meta.env.PROD || typeof fetch !== 'function') return;
  const send = () => {
    fetch(`${url}/rest/v1/rpc/record_visit`, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_category: touch.category,
        p_source: touch.source,
        p_medium: touch.medium,
        p_campaign: touch.campaign,
        p_referrer: touch.referrer,
        p_landing: touch.landing,
      }),
    }).catch(() => {});
  };
  const idle = (
    window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }
  ).requestIdleCallback;
  const later = () => (idle ? idle(send, { timeout: 5000 }) : setTimeout(send, 3000));
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later, { once: true });
}
