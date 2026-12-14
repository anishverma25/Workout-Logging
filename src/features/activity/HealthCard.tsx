import { useState } from 'react';
import appleHealthIcon from '@/assets/apple-health.webp';
import { useAccount } from '@/app/account';
import { CapsuleButton, Card, TextButton } from '@/components/kit';
import { useToast } from '@/components/ui/Toast';
import { InfoButton } from './InfoButton';
import { loadHealth, type HealthDayState } from './useHealthDay';

/** Connects Apple Health and brings in the last 30 days of weigh-ins. Shared with onboarding. */
export function useConnectHealth() {
  const account = useAccount();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const connect = async (): Promise<boolean> => {
    setBusy(true);
    try {
      const health = await loadHealth();
      const ok = await health.connectHealth();
      if (!ok) {
        toast('Apple Health is not available on this phone.');
        return false;
      }
      const userId = account.user?.id;
      if (userId) {
        const added = await health.syncHealthWeights(userId);
        if (added)
          toast(`${added} ${added === 1 ? 'weigh-in' : 'weigh-ins'} added from Apple Health`);
      }
      return true;
    } catch {
      toast('Could not open Apple Health. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { connect, busy };
}

/** Apple Health on the Activity page (iPhone app only): one row, details behind the (i). */
export function HealthCard({ state }: { state: HealthDayState }) {
  const { connect, busy } = useConnectHealth();
  if (!state.offered) return null;
  return (
    <Card as="section" aria-labelledby="health-title" data-health-card>
      <div className="flex items-center gap-3">
        <img
          src={appleHealthIcon}
          alt=""
          width={36}
          height={36}
          className="size-9 shrink-0 rounded-[22.5%]"
        />
        <div className="min-w-0 flex-1">
          <h2 id="health-title" className="type-headline text-text-1">
            Apple Health
          </h2>
          <p className="type-meta text-text-2">
            {state.connected ? (
              <span data-health-connected>Connected</span>
            ) : (
              'Steps, calories, workouts, weight'
            )}
          </p>
        </div>
        {state.connected ? (
          <TextButton
            small
            onClick={() => void loadHealth().then((h) => h.disconnectHealth())}
            data-health-stop
          >
            Stop
          </TextButton>
        ) : (
          <CapsuleButton tone="lime" onClick={() => void connect()} data-health-connect>
            {busy ? 'Connecting...' : 'Connect'}
          </CapsuleButton>
        )}
        <InfoButton title="Apple Health" label="About Apple Health" data-health-info>
          <p className="type-body text-text-2">
            Macrotrophy reads your steps, active calories, workouts and weight. It never writes to
            Apple Health or uses it for ads.
          </p>
          <p className="type-body text-text-2">
            A weigh-in you type always wins; Apple Health only fills days with none.
          </p>
          <p className="type-body text-text-2">
            To change what Macrotrophy can read: Settings, Health, Data Access and Devices,
            Macrotrophy.
          </p>
        </InfoButton>
      </div>
    </Card>
  );
}
