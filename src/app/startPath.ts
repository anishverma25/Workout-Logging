import { LANDING_ATTR, wantsLanding } from './landing';

/** Sign-in links and OAuth return with these; the whole app must start to read them. */
const AUTH_IN_HASH =
  /(^#|&)(access_token|refresh_token|error|error_code|error_description|type|token_hash)=/;
const AUTH_IN_QUERY = [
  'code',
  'error',
  'error_code',
  'error_description',
  'token',
  'token_hash',
  'type',
  'access_token',
];

/**
 * True for a first-time visitor reading the public home page: the head script has shown it
 * (`data-landing`), the same rule still holds, and the address carries nothing the app must
 * read (a sign-in token in the hash or the query). Such a visitor needs none of the signed-in
 * app until they go on into it, and every link on the page is an ordinary link that loads it.
 * Everyone else, and every doubtful case, starts the whole app as before.
 */
export function startsLight(
  loc: Pick<Location, 'pathname' | 'hash' | 'search'> = window.location,
  html: Pick<Element, 'hasAttribute'> = document.documentElement,
): boolean {
  try {
    if (!html.hasAttribute(LANDING_ATTR)) return false;
    if (!wantsLanding(loc.pathname)) return false;
    if (AUTH_IN_HASH.test(loc.hash)) return false;
    const query = new URLSearchParams(loc.search);
    if (AUTH_IN_QUERY.some((key) => query.has(key))) return false;
    return true;
  } catch {
    return false;
  }
}
