import type { CycleEntry, HealthContext } from '@/domain/models/schemas';
import { isOn, latestContext, noCutReason } from './context';
import { addDaysKey, periodsFrom, predictNext } from './cycles';

/**
 * What the Brain and the targets need to know to stop misreading her body (plan sections 8.9
 * and 9.3, the parts that ship in pass 1A). Nothing else from her cycle ever reaches them.
 */
export interface CycleSafety {
  /** No calorie cut is proposed or allowed while this is set. */
  noCut: 'pregnant' | null;
  /**
   * A period started, or is expected to start, close to the week the Brain just read: the
   * weight may be water, so a calorie cut waits one week (product rule).
   */
  periodNear: boolean;
}

export const NO_SAFETY: CycleSafety = { noCut: null, periodNear: false };

/** Pre-period water can show from about a week before a start to a few days after it. */
export const WATER_BEFORE_DAYS = 7;
export const WATER_AFTER_DAYS = 3;

/**
 * For the week that ends the day before `nextWeekStart`: was a period logged as starting in it
 * or up to 3 days before it, or is one predicted (from her own logs or her answer) to start in
 * the 7 days after it?
 */
export function cycleSafety(
  entries: CycleEntry[],
  contexts: HealthContext[],
  nextWeekStart: string,
): CycleSafety {
  const ctx = latestContext(contexts)?.data ?? null;
  if (!isOn(ctx)) return NO_SAFETY;
  const noCut = noCutReason(ctx);
  const weekStart = addDaysKey(nextWeekStart, -7);
  const periods = periodsFrom(entries, addDaysKey(nextWeekStart, -1));
  const logged = periods.some(
    (p) => p.start >= addDaysKey(weekStart, -WATER_AFTER_DAYS) && p.start < nextWeekStart,
  );
  let predicted = false;
  const next = predictNext(periods, ctx, addDaysKey(nextWeekStart, -1));
  if (next.kind === 'window' && !next.passed)
    predicted = next.from < addDaysKey(nextWeekStart, WATER_BEFORE_DAYS) && next.to >= weekStart;
  return { noCut, periodNear: logged || predicted };
}
