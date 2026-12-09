import { useMemo } from 'react';
import { useAppFlags } from '@/app/flags';
import { useHealthData } from '@/data/hooks';
import { cycleForBrain } from '@/domain/cycle/forBrain';
import type { BodyWeightEntry } from '@/domain/models/schemas';

/**
 * The weigh-ins the trend, the goal pace and real maintenance should use, and whether the
 * energy target may hold a deficit (plan 9.3 and 8.7). Charts keep using every weigh-in.
 */
export function useCycleTrend(weights: BodyWeightEntry[] | undefined, today: string) {
  const health = useHealthData();
  const flags = useAppFlags();
  return useMemo(() => {
    const all = weights ?? [];
    if (!health.data)
      return { weights: all, noDeficit: false, left: [] as BodyWeightEntry[] };
    const c = cycleForBrain({
      entries: health.data.entries,
      contexts: health.data.contexts,
      weights: all,
      nextWeekStart: null,
      today,
      brainOn: flags.cycle_brain,
    });
    return { weights: c.weights, noDeficit: c.noCut !== null, left: c.left };
  }, [weights, health.data, today, flags.cycle_brain]);
}
