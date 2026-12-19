import { useState } from 'react';
import { X } from 'lucide-react';
import { useAccount } from '@/app/account';
import { healthBrand } from '@/app/healthBrand';
import { CapsuleButton } from '@/components/kit';
import { useConnectHealth } from '../activity/HealthCard';
import { HealthIcon } from '../activity/HealthIcon';
import { useHealthDay } from '../activity/useHealthDay';
import { anyGuidePending } from '../onboarding/guideState';
import { dismissHealthCard, healthCardDismissed } from './healthCardState';


/**
 * In the store apps, a one-time card on Home for members who have not connected Apple Health
 * (Health Connect on Android):
 * mainly those who joined before the app was in the App Store (new members are asked after
 * onboarding). Closed with the X or by connecting; never shown again for that account.
 */
export function HealthHomeCard({ today }: { today: string }) {
  const account = useAccount();
  const health = useHealthDay(today);
  const { connect, busy } = useConnectHealth();
  const userId = account.user?.id ?? null;
  const [closed, setClosed] = useState(() => (userId ? healthCardDismissed(userId) : true));
  if (!health.offered || health.loading || health.connected || closed || !userId) return null;
  if (anyGuidePending()) return null;
  const close = () => {
    dismissHealthCard(userId);
    setClosed(true);
  };
  return (
    <section
      aria-labelledby="health-home-title"
      className="relative mb-6 flex items-center gap-3 rounded-card bg-surface p-4"
      data-health-home-card
    >
      <HealthIcon size={44} />
      <div className="min-w-0 flex-1 pr-6">
        <h2 id="health-home-title" className="type-headline text-text-1">
          {healthBrand().name} is here
        </h2>
        <p className="type-meta text-text-2">Steps and calories burned fill in by themselves.</p>
        <CapsuleButton
          tone="lime"
          className="mt-2.5"
          onClick={() => void connect().then((ok) => ok && close())}
          data-health-home-connect
        >
          {busy ? 'Connecting...' : 'Connect'}
        </CapsuleButton>
      </div>
      <button
        type="button"
        onClick={close}
        aria-label="Close"
        className="pressable chrome tap-target absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-full text-text-2"
        data-health-home-close
      >
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}
