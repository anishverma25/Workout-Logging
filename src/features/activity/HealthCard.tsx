import { useState } from 'react';
import { useAccount } from '@/app/account';
import { healthBrand } from '@/app/healthBrand';
import { CapsuleButton, Card, TextButton } from '@/components/kit';
import { useToast } from '@/components/ui/Toast';
import { HealthIcon } from './HealthIcon';
import { InfoButton } from './InfoButton';
import { loadHealth, type HealthDayState } from './useHealthDay';

/** Connects Apple Health (Health Connect on Android) and brings in the last 30 days of weigh-ins. Shared with onboarding. */
export function useConnectHealth() {
  const account = useAccount();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const connect = async (): Promise<boolean> => {
    const brand = healthBrand();
    setBusy(true);
    try {
      const health = await loadHealth();
      const result = await health.connectHealth();
      if (result === 'unavailable') {
        toast(
          brand.android
            ? 'Install or update Health Connect from the Play Store, then tap Connect again.'
            : 'Apple Health is not available on this phone.',
        );
        return false;
      }
      if (result === 'denied') {
        toast('Nothing was allowed. Tap Connect and allow at least steps or weight.');
        return false;
      }
      const userId = account.user?.id;
      if (userId) {
        const added = await health.syncHealthWeights(userId);
        if (added)
          toast(`${added} ${added === 1 ? 'weigh-in' : 'weigh-ins'} added from ${brand.name}`);
      }
      return true;
    } catch {
      toast(`Could not open ${brand.name}. Try again.`);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { connect, busy };
}

/** The health store on the Activity page (store apps only): one row, details behind the (i). */
export function HealthCard({ state }: { state: HealthDayState }) {
  const { connect, busy } = useConnectHealth();
  if (!state.offered) return null;
  const brand = healthBrand();
  return (
    <Card as="section" aria-labelledby="health-title" data-health-card>
      <div className="flex items-center gap-3">
        <HealthIcon size={36} />
        <div className="min-w-0 flex-1">
          <h2 id="health-title" className="type-headline text-text-1">
            {brand.name}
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
        <InfoButton title={brand.name} label={`About ${brand.name}`} data-health-info>
          <p className="type-body text-text-2">
            Macrotrophy reads your steps, active calories, workouts and weight. It never writes to{' '}
            {brand.name} or uses it for ads.
          </p>
          <p className="type-body text-text-2">
            A weigh-in you type always wins; {brand.name} only fills days with none.
          </p>
          <p className="type-body text-text-2">To change what Macrotrophy can read: {brand.manage}</p>
        </InfoButton>
      </div>
    </Card>
  );
}
