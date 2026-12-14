/**
 * Where this copy of the app runs.
 *
 * `IS_NATIVE` is true only in the App Store and Play Store apps, built with `pnpm build:store`
 * (`vite build --mode store`, docs/store-apps.md). It is a constant fixed at build time, so the
 * website's build keeps none of the native-only code and behaves exactly as before.
 *
 * The store apps carry their own copy of the web files (Capacitor, `capacitor.config.ts`) and
 * open from `capacitor://localhost` (iPhone) or `https://localhost` (Android). They have no
 * service worker, no public home page and no install prompt; new versions come from the store.
 */
export const IS_NATIVE: boolean = typeof __NATIVE__ !== 'undefined' && __NATIVE__;

/** The website. Links that leave the phone (emails, shared routines) always point here. */
export const PUBLIC_ORIGIN = 'https://macrotrophy.in';

/**
 * The address to put in a link someone else opens, or that comes back in an email: the page's
 * own address on the website, the public site in the store apps (whose `localhost` address
 * means nothing outside the phone).
 */
export function publicOrigin(): string {
  return IS_NATIVE ? PUBLIC_ORIGIN : window.location.origin;
}

/**
 * Which store app this is: 'ios', 'android', or null on the website. Read from the object the
 * native app puts on the page (`window.Capacitor`), so the website never loads Capacitor.
 */
export function nativePlatform(): 'ios' | 'android' | null {
  if (!IS_NATIVE || typeof window === 'undefined') return null;
  const cap = (window as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
  const platform = cap?.getPlatform?.();
  return platform === 'ios' || platform === 'android' ? platform : null;
}
