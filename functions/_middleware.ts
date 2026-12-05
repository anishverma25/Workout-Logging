/**
 * Cloudflare Pages middleware: sends page requests on the old addresses to the custom domain
 * with a permanent (301) redirect, once `VITE_CANONICAL_ORIGIN` is set in the Pages project's
 * variables, and marks every page that is not a public page `X-Robots-Tag: noindex`
 * (robotsHeader in src/app/domain.ts). Pages look the same to people either way. `_routes.json` (build/seo.ts) keeps files and the service worker out of here.
 */
import { legacyRedirect, robotsHeader } from '../src/app/domain.ts';
import { PUBLIC_PAGES } from '../src/app/publicPages.ts';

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
    const tag = type.includes('text/html') ? robotsHeader(context.request.url, PUBLIC_PAGES) : null;
    if (tag) {
      const tagged = new Response(response.body, response);
      tagged.headers.set('X-Robots-Tag', tag);
      return tagged;
    }
  } catch {
    // Never let the header break the site.
  }
  return response;
}
