/**
 * Cloudflare Pages middleware: sends page requests on the old addresses to the custom domain
 * with a permanent (301) redirect, once `VITE_CANONICAL_ORIGIN` is set in the Pages project's
 * variables, and marks every page that is not a public page `X-Robots-Tag: noindex`
 * (robotsHeader in src/app/domain.ts). An address that is neither a screen of the app nor a
 * public page gets status 404 with the same page, so people still see the app's "not found"
 * screen and search engines drop it (src/app/appPaths.ts). Pages look the same to people either
 * way. `_routes.json` (build/seo.ts) keeps files and the service worker out of here.
 */
import { isKnownPath } from '../src/app/appPaths.ts';
import { legacyRedirect, robotsHeader } from '../src/app/domain.ts';
import { PUBLIC_PAGES } from '../src/app/publicPages.ts';

const PUBLIC_PATHS = PUBLIC_PAGES.map((p) => p.path);

interface PagesContext {
  request: Request;
  env: { VITE_CANONICAL_ORIGIN?: string };
  next: () => Promise<Response>;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  try {
    const { request, env } = context;
    const redirect = legacyRedirect(
      request.method,
      request.url,
      env.VITE_CANONICAL_ORIGIN,
      request.headers,
    );
    if (redirect) return redirect;
  } catch {
    // Never let the redirect break the site: serve the page as if it were not here.
  }
  const response = await context.next();
  try {
    // Search engines: only the public pages are for search results (robotsHeader).
    const type = response.headers.get('content-type') ?? '';
    if (!type.includes('text/html')) return response;
    const tag = robotsHeader(context.request.url, PUBLIC_PAGES);
    const missing =
      response.status === 200 && !isKnownPath(new URL(context.request.url).pathname, PUBLIC_PATHS);
    if (tag || missing) {
      const answer = new Response(response.body, {
        status: missing ? 404 : response.status,
        statusText: missing ? 'Not Found' : response.statusText,
        headers: response.headers,
      });
      if (tag) answer.headers.set('X-Robots-Tag', tag);
      return answer;
    }
  } catch {
    // Never let the header break the site.
  }
  return response;
}
