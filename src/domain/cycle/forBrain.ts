import type { CycleEntry, HealthContext } from '@/domain/models/schemas';
import { isOn, latestContext, noCutReason } from './context';
import { daysByDate, periodsFrom } from './cycles';
import { underfueling } from './flags';
import { protectTrend } from './protect';
import { cycleSafety } from './safety';

/**
 * Everything from her cycle that the Brain and the food targets may use (plan sections 9.3, 8.7
 * and 10), and nothing else: whether a cut is allowed, whether a period is near the weigh-ins,
 * and which weigh-ins her own pre-period window leaves out of the trend.
 *
 * `brainOn` is the `cycle_brain` switch: off keeps only the 1A safety (pregnancy, the one-week
 * wait near a period) and turns off the under-fueling stop and the weigh-in protection.
 */
export interface CycleForBrain<T> {
  noCut: 'pregnant' | 'underfueling' | null;
  periodNear: boolean;
  /** Weigh-ins for the trend: her window's weigh-ins left out once it is established. */
  weights: T[];
  /** The weigh-ins left out (charts still show them). */
  left: T[];
}

export function cycleForBrain<T extends { measuredAt: string; weightKg: number }>(input: {
  entries: CycleEntry[];
  contexts: HealthContext[];
  weights: T[];
  /** The Monday after the week the Brain reads, or null outside the Brain (targets). */
  nextWeekStart: string | null;
  today: string;
  brainOn: boolean;
}): CycleForBrain<T> {
  const { entries, contexts, weights, today } = input;
  const ctx = latestContext(contexts)?.data ?? null;
  const pregnant = noCutReason(ctx);
  const safety = input.nextWeekStart ? cycleSafety(entries, contexts, input.nextWeekStart) : null;
  const base: CycleForBrain<T> = {
    noCut: pregnant,
    periodNear: safety?.periodNear ?? false,
    weights,
    left: [],
  };
  if (!isOn(ctx) || !input.brainOn) return base;
  const periods = periodsFrom(entries, today);
  const fuel = underfueling({
    today,
    ctx,
    days: daysByDate(entries),
    periods,
    totals: [],
    deficitGoal: false,
    weeklyChange: null,
    recentKcal: [],
  });
  const kept = protectTrend(weights, entries, contexts, today);
  return {
    ...base,
    noCut: pregnant ?? (fuel.on ? 'underfueling' : null),
    weights: kept.kept,
    left: kept.left,
  };
}
