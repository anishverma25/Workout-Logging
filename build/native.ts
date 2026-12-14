import type { Plugin } from 'vite';

/**
 * The App Store and Play Store build (`vite build --mode store`, docs/store-apps.md).
 *
 * The store apps open the bundled files straight into the app, so their `index.html` drops
 * what only the website needs: the public home page between the landing markers, the head
 * script that decides whether to show it, and the web app manifest. The start-up check stays:
 * it still offers Try again if the app ever fails to open.
 */

export const STORE_MODE = 'store';
/** Where the store build goes. The end-to-end tests build their own copy elsewhere. */
export const STORE_OUT_DIR = process.env.STORE_OUT_DIR || 'dist-store';

const LANDING_BLOCK = /<!-- landing:start -->[\s\S]*?<!-- landing:end -->/;
/** Inline scripts. The one that reads `overload.seenTour` decides whether the home page shows. */
const INLINE_SCRIPT = /<script>[\s\S]*?<\/script>/g;
const MANIFEST = /\s*<link rel="manifest"[^>]*>/;
/** The app's own text faces, preloaded as the head script does for app visitors on the web. */
const FONT_PRELOADS = ['inter-400', 'inter-600']
  .map(
    (f) =>
      `<link rel="preload" as="font" type="font/woff2" href="/fonts/${f}.woff2" crossorigin />`,
  )
  .join('\n    ');

/**
 * The page never zooms in the apps. iOS zooms in on a text box whose text is under 16 px and
 * then leaves the whole app zoomed and cut off at the side (owner's iPhone, 14 Dec 2026); an
 * app, unlike a website, never zooms. The web build keeps zoom for people who need it.
 */
const VIEWPORT = /(<meta\s+name="viewport"\s+content=")([^"]*)(")/;
const NO_ZOOM = 'minimum-scale=1.0, maximum-scale=1.0, user-scalable=no';

export function nativeHtml(html: string): string {
  if (!VIEWPORT.test(html)) throw new Error('store build: index.html has no viewport tag');
  const out = html
    .replace(VIEWPORT, (_m, a: string, content: string, b: string) =>
      content.includes('maximum-scale') ? `${a}${content}${b}` : `${a}${content}, ${NO_ZOOM}${b}`,
    )
    .replace(LANDING_BLOCK, '')
    .replace(INLINE_SCRIPT, (script) =>
      script.includes('overload.seenTour') && script.includes('data-landing')
        ? FONT_PRELOADS
        : script,
    )
    .replace(MANIFEST, '');
  if (/data-landing="|setAttribute\("data-landing"/.test(out))
    throw new Error('store build: the home page script is still in index.html');
  if (/id="landing"/.test(out))
    throw new Error('store build: the home page is still in index.html');
  return out;
}

export function nativeShell(): Plugin {
  return {
    name: 'overload-native-shell',
    apply: 'build',
    transformIndexHtml: { order: 'pre', handler: nativeHtml },
  };
}
