import './styles/index.css';
import { startsLight } from './app/startPath';
import { captureTouch } from './app/acquisition';
import { hasStoredSession } from './app/landing';

// Where a visitor came from: kept on this device until they sign up (src/app/acquisition.ts).
captureTouch(hasStoredSession());

/**
 * The entry point stays tiny. A first-time visitor reading the public home page gets only the
 * page's own motion and the offline copy (landingStart); everyone else gets the whole app
 * (appStart). The home page is complete HTML, so it never waits for the app's code.
 *
 * If a file of the new version is missing (a deploy still spreading), the start-up check in
 * index.html sees "Could not load /assets/..." and repairs, exactly as it does for a script tag.
 */
const loaded = startsLight() ? import('./app/landingStart') : import('./app/appStart');
loaded.catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  const check = window.__overload;
  if (check && check.errors.length < 4) check.errors.push(`Could not load /assets/ (${message})`);
  console.error('Startup failed', err);
});
