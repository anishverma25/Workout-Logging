import { useState } from 'react';
import { HeartPulse } from 'lucide-react';
import { useAccount } from '@/app/account';
import { Card, PrimaryButton, TextButton } from '@/components/kit';
import { useToast } from '@/components/ui/Toast';
import { loadHealth, type HealthDayState } from './useHealthDay';

/**
 * Apple Health on the Activity page in the iPhone app: connect, or what is being read and how to
 * stop it. Read only; nothing is written to Health.
 */
export function HealthCard({ state }: { state: HealthDayState }) {
  const account = useAccount();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!state.offered) return null;

  const connect = async () => {
    setBusy(true);
    try {
      const health = await loadHealth();
      const ok = await health.connectHealth();
      if (!ok) {
        toast('Apple Health is not available on this phone.');
        return;
      }
      const userId = account.user?.id;
      if (userId) {
        const added = await health.syncHealthWeights(userId);
        if (added)
          toast(`${added} ${added === 1 ? 'weigh-in' : 'weigh-ins'} added from Apple Health`);
      }
    } catch {
      toast('Could not open Apple Health. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card as="section" aria-labelledby="health-title" data-health-card>
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[0.625rem] bg-fill text-text-1">
          <HeartPulse className="size-5" aria-hidden />
        </span>
        <h2 id="health-title" className="type-title min-w-0 flex-1 text-text-1">
          Apple Health
        </h2>
      </div>
      {state.connected ? (
        <>
          <p className="type-meta mt-2 text-text-2" data-health-connected>
            Reading your steps, active calories, workouts and weight. A weigh-in you type always
            wins; Health only fills days with none.
          </p>
          <p className="type-caption mt-2 text-text-2">
            To change what Macrotrophy can read: Settings, Health, Data Access and Devices,
            Macrotrophy.
          </p>
          <div className="mt-3">
            <TextButton
              onClick={() => void loadHealth().then((h) => h.disconnectHealth())}
              data-health-stop
            >
              Stop reading on this phone
            </TextButton>
          </div>
        </>
      ) : (
        <>
          <p className="type-meta mt-2 text-text-2">
            Bring in your steps, active calories, watch workouts and weight, so calories burned are
            measured instead of guessed. Read only: Macrotrophy never writes to Apple Health or uses
            it for ads.
          </p>
          <PrimaryButton
            compact
            className="mt-3"
            loading={busy}
            onClick={() => void connect()}
            data-health-connect
          >
            Connect Apple Health
          </PrimaryButton>
        </>
      )}
    </Card>
  );
}
