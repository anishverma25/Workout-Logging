import { useMemo } from 'react';
import { useCycle } from '@/features/cycle/useCycle';
import { RELEASE_STEPS, type ReleaseStep } from './whatsNewContent';

/** Women 18 or over, or who have not given an age yet. Unset sex finds it in More instead. */
const CYCLE_AUDIENCES = new Set(['invite', 'ask_age']);

/**
 * The latest release's parts for this person: the cycle and health part only for women who can
 * use it. `ready` is false until the profile has loaded, so the list never changes mid-way.
 */
export function useReleaseSteps(): { ready: boolean; steps: ReleaseStep[] } {
  const cycle = useCycle();
  const forCycle =
    !cycle.loading &&
    // Women who can use it, and anyone already using it.
    ((cycle.female && CYCLE_AUDIENCES.has(cycle.audience)) || cycle.context !== null);
  return useMemo(
    () => ({
      ready: !cycle.loading,
      steps: RELEASE_STEPS.filter((s) => !s.forCycle || forCycle),
    }),
    [cycle.loading, forCycle],
  );
}
