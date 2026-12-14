import { useState } from 'react';
import { X } from 'lucide-react';
import appleHealthIcon from '@/assets/apple-health.webp';
import { useAccount } from '@/app/account';
import { CapsuleButton } from '@/components/kit';
import { useConnectHealth } from '../activity/HealthCard';
import { useHealthDay } from '../activity/useHealthDay';
import { anyGuidePending } from '../onboarding/guideState';

const key = (userId: string) => `overload.health.card.dismissed.${userId}`;

function dismissed(userId: string): boolean {
  try {
    return localStorage.getItem(key(userId)) === '1';
  } catch {
    return false;
  }
}

/**
 * In the iPhone app, a one-time card on Home for members who have not connected Apple Health:
 * mainly those who joined before the app was in the App Store (new members are asked after
 * onboarding). Closed with the X or by connecting; never shown again for that account.
 */
export function HealthHomeCard({ today }: { today: string }) {
  const account = useAccount();
  const health = useHealthDay(today);
  const { connect, busy } = useConnectHealth();
  const userId = account.user?.id ?? null;
  const [closed, setClosed] = useState(() => (userId ? dismissed(userId) : true));
  if (!health.offered || health.loading || health.connected || closed || !userId) return null;
  if (anyGuidePending()) return null;
  const close = () => {
    try {
      localStorage.setItem(key(userId), '1');
    } catch {
      // Hidden for this visit only.
    }
    setClosed(true);
  };
  return (
    <section
      aria-labelledby="health-home-title"
      className="relative flex items-center gap-3 rounded-card bg-surface p-4"
      data-health-home-card
    >
      <img
        src={appleHealthIcon}
        alt=""
        width={44}
        height={44}
        className="size-11 shrink-0 rounded-[22.5%]"
      />
      <div className="min-w-0 flex-1 pr-6">
        <h2 id="health-home-title" className="type-headline text-text-1">
          Apple Health is here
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
