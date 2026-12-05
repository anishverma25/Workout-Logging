import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_PATHS, isKnownPath } from './appPaths';
import { GUIDES } from './marketing';
import { PUBLIC_PAGES } from './publicPages';

const PUBLIC = PUBLIC_PAGES.map((p) => p.path);
const ROUTER = readFileSync('src/app/router.tsx', 'utf8');
/** Literal route paths in the router (development-only and the catch-all left out). */
const ROUTES = [...ROUTER.matchAll(/path: '([^']*)'/g)]
  .map((m) => m[1]!)
  .filter((p) => p !== '*' && p !== '__crash');

describe('addresses the server answers with 404', () => {
  it('every screen in the router is known, so no real screen ever gets a 404', () => {
    for (const route of ROUTES) expect(APP_PATHS, route).toContain(route);
    for (const guide of GUIDES) expect(isKnownPath(guide.path, PUBLIC), guide.path).toBe(true);
  });

  it('nothing in the list is gone from the router', () => {
    for (const path of APP_PATHS.filter(Boolean)) expect(ROUTES, path).toContain(path);
  });

  it('known addresses, with ids and a trailing slash', () => {
    for (const path of [
      '/',
      '/history',
      '/history/3f2a9b1c-0000-4000-8000-000000000000',
      '/workouts/abc/summary',
      '/community/p/123',
      '/groups/global',
      '/sign-in/',
      '/r',
      ...PUBLIC,
    ]) {
      expect(isKnownPath(path, PUBLIC), path).toBe(true);
    }
  });

  it('made-up addresses are not', () => {
    for (const path of [
      '/nope',
      '/history/a/b',
      '/workouts/abc',
      '/wp-admin',
      '/guides/made-up',
      '/blog',
    ]) {
      expect(isKnownPath(path, PUBLIC), path).toBe(false);
    }
  });
});
