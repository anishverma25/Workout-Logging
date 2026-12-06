import { describe, expect, it } from 'vitest';
import { onRequest } from '../../functions/_middleware.ts';

/** The Pages middleware on its own: the page body, a status and the robots header. */
async function serve(url: string, body = '<!doctype html><title>Macrotrophy</title>') {
  return onRequest({
    request: new Request(url),
    env: { VITE_CANONICAL_ORIGIN: 'https://macrotrophy.in' },
    next: async () =>
      new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }),
  });
}

describe('server answers for pages', () => {
  it('a made-up address is a 404 with the same page and noindex', async () => {
    const res = await serve('https://macrotrophy.in/this-page-does-not-exist');
    expect(res.status).toBe(404);
    expect(res.headers.get('x-robots-tag')).toBe('noindex, follow');
    expect(await res.text()).toContain('<title>Macrotrophy</title>');
  });

  it('real screens and public pages keep 200', async () => {
    for (const path of [
      '/',
      '/science',
      '/terms',
      '/sign-in',
      '/history',
      '/history/abc',
      '/community/p/1',
    ]) {
      expect((await serve(`https://macrotrophy.in${path}`)).status, path).toBe(200);
    }
    // A public page has no robots header; a private screen is noindex.
    expect((await serve('https://macrotrophy.in/science')).headers.get('x-robots-tag')).toBeNull();
    expect((await serve('https://macrotrophy.in/history')).headers.get('x-robots-tag')).toBe(
      'noindex, follow',
    );
  });

  it('old addresses still move with a 301, and files are left alone', async () => {
    const moved = await serve('https://overloadgym.in/nope');
    expect(moved.status).toBe(301);
    const file = await onRequest({
      request: new Request('https://macrotrophy.in/robots.txt'),
      env: {},
      next: async () =>
        new Response('User-agent: *', { headers: { 'content-type': 'text/plain' } }),
    });
    expect(file.status).toBe(200);
  });
});
