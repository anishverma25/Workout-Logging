import { requestPersistentStorage } from '@/data/storage';
import { getAccountState, initAccount, subscribeAccount } from './account';
import { startAcquisition } from './acquisitionSync';
import { startEntitlement } from './entitlement';
import { startErrorReports } from './errorReport';
import { startFeedback } from './feedback';
import { startFlags } from './flags';

export async function bootstrap(): Promise<void> {
  // Picks the guest or account database before the first render.
  await initAccount();
  startEntitlement();
  startFeedback();
  startFlags();
  // After start-up, so a failure while opening is shown by the start-up check, not lost here.
  startErrorReports();
  // A new account's first touch (where they came from), sent once.
  startAcquisition();
  // Store apps: confirm App Store purchases paid but not yet confirmed (never in the website).
  startStore();
  // Store apps: weigh-ins from Apple Health, when the person connected it on this phone.
  startHealth();
  startReminders();
  // Ask the browser not to evict local data. Silently ignored where unsupported.
  void requestPersistentStorage();
}

function startStore() {
  // `__NATIVE__` itself, so the website's build drops the import entirely.
  if (!__NATIVE__) return;
  void import('./storePurchases')
    .then((m) => m.startStorePurchases())
    .catch((err: unknown) => console.error('Store purchases did not start', err));
}

function startReminders() {
  // `__NATIVE__` itself, so the website's build drops the import entirely.
  if (!__NATIVE__) return;
  // Signing out removes this account's reminders from the phone.
  let signedIn = getAccountState().user !== null;
  subscribeAccount(() => {
    const now = getAccountState().user !== null;
    if (signedIn && !now) {
      void import('./reminders')
        .then((m) => m.clearReminders())
        .catch((err: unknown) => console.error('Reminders not cleared', err));
    }
    signedIn = now;
  });
}

function startHealth() {
  // `__NATIVE__` itself, so the website's build drops the import entirely.
  if (!__NATIVE__) return;
  void import('./health')
    .then((m) => m.startHealthSync({ get: getAccountState, subscribe: subscribeAccount }))
    .catch((err: unknown) => console.error('Apple Health did not start', err));
}
