import type { CycleEntry, HealthContext } from '@/domain/models/schemas';
import { toDateKey } from '@/lib/dates';
import { isOn, latestContext } from './context';
import { daysBetween, periodsFrom, predictNext } from './cycles';
import { weightWindow, type WeightWindow } from './profile';

/**
 * Plan 9.3 wired to the trend: the weigh-ins inside her own pre-period water window are left
 * out of the trend that feeds the Brain, the goal pace and real maintenance. Her charts still
 * show every dot. Nothing is left out until her window is established from her own weigh-ins,
 * and nothing at all when the cycle module is off.
 *
 * Besides the windows around logged starts, the days just before a predicted start (from her
 * own logged cycles) are left out too: that is when the water shows, before the period is
 * logged. Only days before the earliest predicted day count there, never the days after it.
 */
export interface Protected<T> {
  kept: T[];
  left: T[];
  window: WeightWindow | null;
}

export function protectTrend<T extends { measuredAt: string; weightKg: number }>(
  weights: T[],
  entries: CycleEntry[],
  contexts: HealthContext[],
  today: string,
): Protected<T> {
  const none: Protected<T> = { kept: weights, left: [], window: null };
  const ctx = latestContext(contexts)?.data ?? null;
  if (!isOn(ctx)) return none;
  const periods = periodsFrom(entries, today);
  if (periods.length === 0) return none;
  const dateOf = (w: T) => toDateKey(new Date(w.measuredAt));
  const window = weightWindow(
    periods,
    weights.map((w) => ({ date: dateOf(w), kg: w.weightKg })),
  );
  if (!window.established) return { ...none, window };
  const next = predictNext(periods, ctx, today);
  const predicted =
    next.kind === 'window' && next.source === 'logs' && !next.passed ? next.from : null;

  const kept: T[] = [];
  const left: T[] = [];
  for (const w of weights) {
    const d = dateOf(w);
    const nearLogged = periods.some((p) => {
      const o = daysBetween(p.start, d);
      return o >= window.from && o <= window.to;
    });
    const o = predicted ? daysBetween(predicted, d) : null;
    const beforePredicted = o !== null && o >= window.from && o < 0;
    (nearLogged || beforePredicted ? left : kept).push(w);
  }
  return { kept, left, window };
}
