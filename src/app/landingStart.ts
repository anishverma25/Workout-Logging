import { registerServiceWorker } from './pwa';
import { markStarted } from './startup';
import { startLandingMotion } from './landingMotion';

/**
 * What a first-time visitor on the public home page runs: the page's motion and popups, and the
 * offline copy (registered after the page has loaded, as in the app, so it can install in the
 * background and the app opens at once when they go on). Nothing of the signed-in app.
 *
 * The page is readable before this runs. Motion starts when the browser is idle, or at the
 * visitor's first touch, click, key or scroll if that comes sooner, so the first paint never
 * waits for it and a tap on a card is never lost.
 */
registerServiceWorker();
markStarted();

const html = document.documentElement;
let started = false;
const EARLY = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;

function start() {
  if (started) return;
  started = true;
  EARLY.forEach((type) => window.removeEventListener(type, start, true));
  startLandingMotion(html);
}

EARLY.forEach((type) => window.addEventListener(type, start, { capture: true, passive: true }));
const idle = (
  window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }
).requestIdleCallback;
if (idle) idle(start, { timeout: 1500 });
else setTimeout(start, 200);
