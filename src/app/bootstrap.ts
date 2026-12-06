import { requestPersistentStorage } from '@/data/storage';
import { initAccount } from './account';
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
  // Ask the browser not to evict local data. Silently ignored where unsupported.
  void requestPersistentStorage();
}
