import type { AccountState } from './account';
import type { SyncState } from '@/data/sync/controller';

/**
 * Moving people from old addresses (`overload-gym.pages.dev`, and `overloadgym.in` since the
 * November 2026 rename to Macrotrophy) to the canonical one. Browsers keep data per address, so
 * a browser tab moves only once every change on this phone is saved to the account and its
 * phone-only progress photos are saved or let go. An app installed from an old address is never
 * moved: it keeps working and updating there, and shows how to install the new one.
 *
 * The move is off until `VITE_CANONICAL_ORIGIN` is set for the build (Cloudflare Pages,
 * Production), so the redirect can be switched on after the domain is approved for payments.
 */

/** Addresses that move to the canonical one. Previews and localhost never do. */
export const LEGACY_HOSTS = ['overload-gym.pages.dev', 'overloadgym.in', 'www.overloadgym.in'];

interface Place {
  hostname: string;
  pathname: string;
  search: string;
  hash: string;
}

/** Where this page should move to, or null when it should stay. Keeps path, query and hash. */
export function moveTarget(
  place: Place,
  canonicalOrigin: string | undefined,
  legacyHosts: string[] = LEGACY_HOSTS,
): string | null {
  if (!canonicalOrigin || !legacyHosts.includes(place.hostname)) return null;
  let origin: URL;
  try {
    origin = new URL(canonicalOrigin);
  } catch {
    return null;
  }
  if (origin.protocol !== 'https:' || origin.hostname === place.hostname) return null;
  return `${origin.origin}${place.pathname}${place.search}${place.hash}`;
}

/**
 * True when leaving this address loses nothing: no cloud (nothing to sync), no account open
 * (the sign-in screens and the tour), or an account with every change confirmed by the server.
 */
export function readyToMove(account: Pick<AccountState, 'status'>, sync: SyncState): boolean {
  if (account.status === 'unavailable' || account.status === 'signedOut') return true;
  if (account.status === 'loading') return false;
  return sync.phase === 'idle' && sync.pending === 0 && sync.rejected === 0;
}

/**
 * The server side of the move (`functions/_middleware.ts`): a permanent redirect for a page
 * request on an old address, or null to serve it as usual. Search engines follow a 301 and move
 * the old address's place in results to the new one.
 *
 * Safe for local data: a phone that already has the app installed on the old address opens it
 * from its service worker, which never asks the server, so its changes are still saved before
 * the app moves itself. Only a browser with nothing installed there reaches this redirect.
 */
export function legacyRedirect(
  method: string,
  requestUrl: string,
  canonicalOrigin: string | undefined,
  headers?: Pick<Headers, 'get'>,
): Response | null {
  if (method !== 'GET' && method !== 'HEAD') return null;
  // The service worker's own downloads are never redirected: an app installed on the old
  // address updates by downloading `/` there, and a redirect made every update fail, leaving
  // those apps on an old version (December 2026). Everything else moves, crawlers included
  // (some send `Sec-Fetch-Mode: cors` on every request, so that header decides nothing).
  if (headers?.get(WORKER_HEADER)) return null;
  const target = moveTarget(new URL(requestUrl), canonicalOrigin);
  if (!target) return null;
  return new Response(null, { status: 301, headers: { Location: target } });
}

/**
 * `X-Robots-Tag` for a page the server is about to send, or null to leave it as it is.
 *
 * Only the public pages (src/app/publicPages.ts) belong in search results. Every other address
 * is the app (private, behind sign-in) or a mistyped one, which Cloudflare Pages answers with the
 * home page and status 200; without this, search engines could index copies of the home page
 * under addresses that do not exist. Preview deployments (`*.pages.dev`) never belong in search
 * results at all. People see exactly the same page either way: this header only speaks to crawlers.
 */
export function robotsHeader(
  requestUrl: string,
  indexable: { path: string; noindex?: boolean }[],
): string | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.hostname.endsWith('.pages.dev')) return 'noindex, nofollow';
  // The old addresses: only an installed app's own downloads are served there now.
  if (LEGACY_HOSTS.includes(url.hostname)) return 'noindex, follow';
  const page = indexable.find((p) => p.path === url.pathname);
  if (!page) return 'noindex, follow';
  return page.noindex ? 'noindex, follow' : null;
}

/** Sent with every download the service worker makes (build/sw-template.js). */
export const WORKER_HEADER = 'x-overload-worker';

/** What the old address shows: nothing, the steps to install the new app, or a tab's move. */
export type MovePlan = 'stay' | 'install' | 'save-photos' | 'wait' | 'move';

/**
 * - An installed app (home screen) never leaves: it shows how to install the new one.
 * - A browser tab with phone-only photos first offers to save them.
 * - Then it waits for every change to be saved, and moves.
 */
export function movePlan(o: {
  target: string | null;
  installed: boolean;
  photos: number | null;
  photosDone: boolean;
  ready: boolean;
}): MovePlan {
  if (!o.target) return 'stay';
  if (o.installed) return 'install';
  if (o.photos === null) return 'wait';
  if (o.photos > 0 && !o.photosDone) return 'save-photos';
  return o.ready ? 'move' : 'wait';
}

/** The file name a saved progress photo gets: date, pose and a number, so they sort by date. */
export function photoFileName(takenAt: string, pose: string, n: number): string {
  return `macrotrophy-${takenAt.slice(0, 10)}-${pose}-${n + 1}.jpg`;
}
