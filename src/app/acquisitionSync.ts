import { supabase } from '@/data/sync/supabase';
import { getAccountState, subscribeAccount } from './account';
import { FIRST_TOUCH_KEY, PENDING_KEY, storedTouch, type Touch } from './acquisition';

/**
 * Sends a new account's first touch once (src/app/acquisition.ts says what it holds). Only an
 * account made on this phone is ever sent (`markSignedUp` at sign-up); someone signing in to an
 * older account is never attributed to this phone's visit. The server keeps the first one it
 * gets and ignores accounts older than 14 days. It waits for a confirmed sign-in (an email
 * sign-up confirms later) and retries on later starts until it is sent.
 */

/** A new account was just made on this phone. */
export function markSignedUp(): void {
  try {
    localStorage.setItem(PENDING_KEY, '1');
  } catch {
    // Storage blocked: this sign-up is simply not attributed.
  }
}

const UNATTRIBUTED: Omit<Touch, 'day'> = {
  category: 'unattributed',
  source: '',
  medium: '',
  campaign: '',
  referrer: '',
  landing: '',
};

let sending = false;

export async function flushAcquisition(): Promise<void> {
  if (sending || !supabase || getAccountState().status !== 'signedIn') return;
  try {
    if (localStorage.getItem(PENDING_KEY) !== '1') return;
  } catch {
    return;
  }
  sending = true;
  try {
    const touch = storedTouch() ?? { ...UNATTRIBUTED, day: new Date().toISOString().slice(0, 10) };
    const { error } = await supabase.rpc('set_my_acquisition', {
      p_category: touch.category,
      p_source: touch.source,
      p_medium: touch.medium,
      p_campaign: touch.campaign,
      p_referrer: touch.referrer,
      p_landing: touch.landing,
      p_first_day: touch.day,
    });
    // Not live on the server yet, or offline: keep it for the next start.
    if (error) return;
    localStorage.removeItem(PENDING_KEY);
    localStorage.removeItem(FIRST_TOUCH_KEY);
  } catch {
    // Offline or storage blocked: try again later.
  } finally {
    sending = false;
  }
}

let started = false;

export function startAcquisition(): void {
  if (started) return;
  started = true;
  subscribeAccount(() => void flushAcquisition());
  window.addEventListener('online', () => void flushAcquisition());
  void flushAcquisition();
}
