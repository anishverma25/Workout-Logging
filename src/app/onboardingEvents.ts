import { supabase } from '@/data/sync/supabase';
import { isAutomated } from './acquisition';
import type { AppFlags } from './flags';

/**
 * Onboarding steps for the owner's funnel (migration 0049): the step's name only, never an
 * answer, health or cycle detail. Sent before an account exists with the random onboarding id
 * made on this phone, and linked to the account once it opens. Automated browsers are skipped
 * (except the e2e build, so the tests can check it). Failures are ignored: the funnel must never
 * get in the way.
 */
export type Variant = 'a' | 'b';

/** A stable number 0 to 99 from the onboarding id (FNV-1a), the same on every visit. */
export function bucket(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % 100;
}

/** The Pro screen variant: B (with the founder note) unless the test is on. */
export function assignVariant(id: string, test: AppFlags['paywall_test']): Variant {
  if (!test.on) return 'b';
  return bucket(id) < test.b ? 'b' : 'a';
}

const version = () =>
  (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'local')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 24);

function platform(): string {
  if (typeof window === 'undefined') return 'web';
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return 'pwa';
  } catch {
    // Older browsers.
  }
  return 'web';
}

/** Steps already sent in this page, so a re-render never counts one twice. */
const sent = new Set<string>();

export function recordStep(session: string, step: string, variant: Variant | '' = ''): void {
  if (!supabase) return;
  const key = `${session}:${step}`;
  if (sent.has(key)) return;
  sent.add(key);
  if (import.meta.env.MODE !== 'e2e' && typeof navigator !== 'undefined' && isAutomated(navigator))
    return;
  void supabase
    .rpc('record_onboarding_event', {
      p_session: session,
      p_step: step,
      p_variant: variant,
      p_platform: platform(),
      p_version: version(),
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

/** Links this phone's onboarding steps to the account just made. */
export async function linkSession(session: string): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.rpc('link_onboarding_session', { p_session: session });
  } catch {
    // The funnel is never worth an error.
  }
}
