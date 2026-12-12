import { lazy, Suspense, useState } from 'react';
import { useAccount } from '@/app/account';
import { useProfile } from '@/data/hooks';
import { guidePending } from './guideState';

const Guide = lazy(() => import('./AppGuide'));

/**
 * Shows the app guide once to an account that the new onboarding marked on this phone, until it
 * is done or skipped on any phone (`profiles.guide_done_at`). Existing members are never
 * marked. The guide itself loads only when it is needed.
 */
export function AppGuideGate() {
  const account = useAccount();
  const userId = account.user?.id ?? null;
  const profile = useProfile();
  const [closed, setClosed] = useState(false);
  if (closed || !userId || profile.status !== 'success') return null;
  const own = profile.data && profile.data.origin === 'user' ? profile.data : null;
  if (!own || own.guideDoneAt || !guidePending(userId)) return null;
  return (
    <Suspense fallback={null}>
      <Guide userId={userId} onClose={() => setClosed(true)} />
    </Suspense>
  );
}
