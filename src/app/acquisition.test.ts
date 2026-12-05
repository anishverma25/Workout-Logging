import { describe, expect, it } from 'vitest';
import {
  classify,
  cleanPath,
  cleanValue,
  isAutomated,
  referrerDomain,
  storedTouch,
} from './acquisition';

const DAY = '2026-12-06';
const touch = (url: string, referrer = '') => classify(new URL(url), referrer, DAY);

describe('first touch', () => {
  it('search engines are organic, with the engine as the source', () => {
    expect(touch('https://macrotrophy.in/', 'https://www.google.com/')).toMatchObject({
      category: 'organic',
      source: 'google',
      referrer: 'google.com',
      landing: '/',
    });
    expect(touch('https://macrotrophy.in/science', 'https://www.google.co.in/')?.source).toBe(
      'google',
    );
    expect(touch('https://macrotrophy.in/', 'https://www.bing.com/search?q=gym+app')).toMatchObject(
      {
        category: 'organic',
        source: 'bing',
        referrer: 'bing.com',
      },
    );
    expect(touch('https://macrotrophy.in/', 'https://duckduckgo.com/')?.source).toBe('duckduckgo');
  });

  it('AI assistants are told apart from search, by referrer or utm_source', () => {
    expect(touch('https://macrotrophy.in/', 'https://chatgpt.com/')).toMatchObject({
      category: 'ai',
      source: 'chatgpt',
    });
    expect(touch('https://macrotrophy.in/?utm_source=chatgpt.com')).toMatchObject({
      category: 'ai',
      source: 'chatgpt',
    });
    expect(touch('https://macrotrophy.in/', 'https://www.perplexity.ai/search/x')).toMatchObject({
      category: 'ai',
      source: 'perplexity',
    });
    // Gemini lives on a google.com address but is an assistant, not search.
    expect(touch('https://macrotrophy.in/', 'https://gemini.google.com/')).toMatchObject({
      category: 'ai',
      source: 'gemini',
    });
    expect(touch('https://macrotrophy.in/', 'https://copilot.microsoft.com/')?.source).toBe(
      'copilot',
    );
    expect(touch('https://macrotrophy.in/', 'https://claude.ai/')?.source).toBe('claude');
    expect(touch('https://macrotrophy.in/?utm_source=perplexity')).toMatchObject({
      category: 'ai',
      source: 'perplexity',
    });
  });

  it('campaign tags win and are kept, cleaned', () => {
    expect(
      touch('https://macrotrophy.in/?utm_source=Instagram&utm_medium=bio&utm_campaign=RISHI10'),
    ).toEqual({
      category: 'social',
      source: 'instagram',
      medium: 'bio',
      campaign: 'rishi10',
      referrer: '',
      landing: '/',
      day: DAY,
    });
    expect(touch('https://macrotrophy.in/?utm_source=google&utm_medium=cpc')?.category).toBe(
      'paid',
    );
    expect(touch('https://macrotrophy.in/?utm_source=brevo&utm_medium=email')?.category).toBe(
      'email',
    );
    expect(touch('https://macrotrophy.in/?utm_source=iitg_poster')).toMatchObject({
      category: 'campaign',
      source: 'iitg_poster',
    });
    expect(touch('https://macrotrophy.in/?utm_source=x<script>&utm_term=my+name')).toMatchObject({
      source: 'xscript',
    });
  });

  it('no referrer and no tag is unattributed, never direct', () => {
    expect(touch('https://macrotrophy.in/')).toMatchObject({
      category: 'unattributed',
      source: '',
      referrer: '',
    });
  });

  it('social sites, other sites, ad clicks and our own pages', () => {
    expect(touch('https://macrotrophy.in/', 'https://l.instagram.com/')).toMatchObject({
      category: 'social',
      source: 'instagram',
    });
    expect(touch('https://macrotrophy.in/', 'https://t.co/abc')).toMatchObject({
      category: 'social',
      source: 'x',
    });
    expect(
      touch('https://macrotrophy.in/', 'https://www.reddit.com/r/IndianFitness/x'),
    ).toMatchObject({
      category: 'social',
      source: 'reddit',
      referrer: 'reddit.com',
    });
    expect(touch('https://macrotrophy.in/', 'https://someblog.in/best-apps')).toMatchObject({
      category: 'referral',
      source: 'someblog.in',
      referrer: 'someblog.in',
    });
    expect(touch('https://macrotrophy.in/?gclid=abc')).toMatchObject({
      category: 'paid',
      source: 'google',
    });
    expect(touch('https://macrotrophy.in/sign-up', 'https://macrotrophy.in/')).toBeNull();
    expect(touch('https://macrotrophy.in/', 'https://overloadgym.in/')).toBeNull();
  });

  it('keeps nothing personal: the referrer is a domain, the page a path with ids folded', () => {
    expect(referrerDomain('https://www.google.com/search?q=anish+verma+weight')).toBe('google.com');
    expect(referrerDomain('android-app://com.google.android.gm/')).toBe('');
    expect(cleanPath('/r#abcdef')).toBe('/r');
    expect(cleanPath('/groups/3f2a9b1c-0000-4000-8000-000000000000?x=1')).toBe('/groups/:id');
    expect(cleanPath('/Guides/Indian-Food-Calorie-Counter')).toBe(
      '/guides/indian-food-calorie-counter',
    );
    expect(cleanValue('Summer Sale 2026!!')).toBe('summer_sale_2026');
    expect(cleanValue('a'.repeat(100))).toHaveLength(40);
  });

  it('a stored touch is checked again before it is sent', () => {
    const store = (v: unknown) => ({ getItem: () => JSON.stringify(v) });
    expect(storedTouch(store({ category: 'direct', source: 'x' }))).toBeNull();
    expect(
      storedTouch(store({ category: 'ai', source: 'ChatGPT!', landing: '/a?b', day: 'yesterday' })),
    ).toMatchObject({ category: 'ai', source: 'chatgpt', landing: '/a' });
    expect(storedTouch({ getItem: () => '{broken' })).toBeNull();
  });

  it('crawlers and test browsers are never counted as visits', () => {
    expect(isAutomated({ userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' })).toBe(true);
    expect(isAutomated({ userAgent: 'Mozilla/5.0 Chrome-Lighthouse' })).toBe(true);
    expect(
      isAutomated({
        userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile',
        webdriver: true,
      }),
    ).toBe(true);
    expect(isAutomated({ userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit Safari/604.1' })).toBe(false);
  });
});
