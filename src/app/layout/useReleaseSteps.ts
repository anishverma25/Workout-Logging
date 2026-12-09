import { useMemo } from 'react';
import { useCycle } from '@/features/cycle/useCycle';
import { DEC_CYCLE_STEPS, RELEASE_STEPS, type ReleaseStep } from './whatsNewContent';

/** Women 18 or over, or who have not given an age yet. Unset sex finds it in More instead. */
const CYCLE_AUDIENCES = new Set(['invite', 'ask_age']);

/**
 * The latest release's parts for this person: the cycle and health part only for women who can
 * use it. `ready` is false until the profile has loaded, so the list never changes mid-way.
 */
export function useReleaseSteps(): {
  ready: boolean;
  steps: ReleaseStep[];
  /** The earlier December parts, for the "What is new" page. */
  earlier: ReleaseStep[];
} {
  const cycle = useCycle();
  const forCycle =
    !cycle.loading &&
    // Women who can use it, and anyone already using it.
    ((cycle.female && CYCLE_AUDIENCES.has(cycle.audience)) || cycle.context !== null);
  return useMemo(
    () => ({
      ready: !cycle.loading,
      // Macrotrophy for Women is announced only to women who can use it.
      steps: RELEASE_STEPS.filter((s) => !s.forCycle || forCycle),
      earlier: DEC_CYCLE_STEPS.filter((s) => !s.forCycle || forCycle),
    }),
    [cycle.loading, forCycle],
  );
}
