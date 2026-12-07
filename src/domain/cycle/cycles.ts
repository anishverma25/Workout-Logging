import type { CycleDayData, CycleEntry, HealthContextData } from '@/domain/models/schemas';
import { methodRule } from './context';

/**
 * Periods, cycle lengths, the predicted window and the bleeding score, from her own logs
 * (plan "Macrotrophy for women", sections 8.1 and 8.5). Pure functions over dates written as
 * `YYYY-MM-DD` in her own time zone, so travel never moves a logged day.
 *
 * Every rule here is a product rule unless it says otherwise; the science topic
 * `cycle-tracking` states them.
 */

/** A start within this many days of the previous start asks "New period or spotting?". */
export const SPOTTING_GAP_DAYS = 10;
/** A period with no end logged is closed after this many days, marked as a guess. */
export const GUESS_END_DAYS = 8;
/** Logged cycles needed before the window comes from her own logs instead of her answer. */
export const CYCLES_FOR_LOGS = 3;
/** The window uses her last this many cycles (shortest to longest). */
export const CYCLES_IN_WINDOW = 6;
/** No window when her cycles vary by more than this many days. */
export const MAX_WINDOW_DAYS = 10;
/** No window when any recent cycle was longer than this. */
export const MAX_CYCLE_DAYS = 45;
/** Window from what she told us: her stated range. */
export const STATED_RANGES: Record<string, [number, number] | null> = {
  '21_25': [21, 25],
  '26_30': [26, 30],
  '31_35': [31, 35],
  varies: null,
  unknown: null,
};

/** PBAC points (Higham, O'Brien and Shaw 1990): pads 1, 5, 20; tampons 1, 5, 10. */
export const PBAC_POINTS = {
  pad: { light: 1, half: 5, full: 20 },
  tampon: { light: 1, half: 5, full: 10 },
  clotSmall: 1,
  clotLarge: 5,
  flooding: 5,
} as const;
/** A score of 100 or more matched heavy menstrual bleeding in the original study. */
export const PBAC_HEAVY = 100;

const DAY = 86_400_000;
const toMs = (key: string) => Date.parse(`${key}T12:00:00Z`);
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
export const addDaysKey = (key: string, days: number) =>
  new Date(toMs(key) + days * DAY).toISOString().slice(0, 10);

export interface Period {
  start: string;
  /** Last day: logged, or a guess, or null while it is still going. */
  end: string | null;
  endGuessed: boolean;
  /** Days from start to end, both included (null while going). */
  days: number | null;
}

const alive = (e: CycleEntry) => e.deletedAt === null;

/** Her logged days, newest version per date, oldest first. */
export function daysByDate(entries: CycleEntry[]): Map<string, CycleDayData> {
  const out = new Map<string, CycleEntry>();
  for (const e of entries) {
    if (!alive(e)) continue;
    const had = out.get(e.date);
    if (!had || had.updatedAt < e.updatedAt) out.set(e.date, e);
  }
  return new Map(
    [...out.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, e]) => [d, e.data]),
  );
}

/** Periods from the days she marked as starts and ends, oldest first. */
export function periodsFrom(entries: CycleEntry[], today: string): Period[] {
  const days = daysByDate(entries);
  const starts = [...days.entries()].filter(([, d]) => d.periodStart).map(([k]) => k);
  const ends = [...days.entries()].filter(([, d]) => d.periodEnd).map(([k]) => k);
  return starts.map((start, i) => {
    const next = starts[i + 1] ?? null;
    const end = ends.find((e) => e >= start && (next === null || e < next)) ?? null;
    if (end) return { start, end, endGuessed: false, days: daysBetween(start, end) + 1 };
    const guess = addDaysKey(start, GUESS_END_DAYS - 1);
    // Closed as a guess once 8 days have passed or the next period started.
    if (guess < today || next !== null) {
      const last = next !== null && addDaysKey(next, -1) < guess ? addDaysKey(next, -1) : guess;
      return { start, end: last, endGuessed: true, days: daysBetween(start, last) + 1 };
    }
    return { start, end: null, endGuessed: false, days: null };
  });
}

/** The period going on today, if any. */
export const currentPeriod = (periods: Period[], today: string) =>
  periods.find((p) => p.start <= today && (p.end === null || p.end >= today)) ?? null;

/** Day of the period today (1 is the first day), or null. */
export function periodDay(periods: Period[], today: string): number | null {
  const p = currentPeriod(periods, today);
  return p ? daysBetween(p.start, today) + 1 : null;
}

/** Start to next start, oldest first. */
export function cycleLengths(periods: Period[]): number[] {
  return periods.slice(1).map((p, i) => daysBetween(periods[i]!.start, p.start));
}

/** A new start this close to the last one may be spotting: the app asks first. */
export function mayBeSpotting(periods: Period[], date: string): boolean {
  const before = periods.filter((p) => p.start < date).at(-1);
  return !!before && daysBetween(before.start, date) < SPOTTING_GAP_DAYS;
}

export type Prediction =
  | {
      kind: 'window';
      from: string;
      to: string;
      /** Where it came from: her answer in setup, or her own last cycles. */
      source: 'stated' | 'logs';
      cycles: number;
      /** The window has passed with no new period logged. */
      passed: boolean;
    }
  | { kind: 'none'; reason: 'method' | 'off' | 'varies' | 'no_data' | 'period_now' };

/**
 * The predicted window for her next period. Only for regular cycles and the copper coil, never
 * for hormonal methods, irregular cycles, pregnancy or "prefer not to say"; never one exact
 * date; always "not for birth control" where it is shown.
 */
export function predictNext(
  periods: Period[],
  ctx: HealthContextData | null,
  today: string,
): Prediction {
  if (!ctx || !methodRule(ctx.context).predicts) return { kind: 'none', reason: 'method' };
  if (ctx.predictionOn === false) return { kind: 'none', reason: 'off' };
  if (currentPeriod(periods, today)) return { kind: 'none', reason: 'period_now' };
  const lengths = cycleLengths(periods);
  const lastStart = periods.at(-1)?.start ?? ctx.lastStart ?? null;
  if (lengths.length >= CYCLES_FOR_LOGS && lastStart) {
    const recent = lengths.slice(-CYCLES_IN_WINDOW);
    const lo = Math.min(...recent);
    const hi = Math.max(...recent);
    if (hi - lo > MAX_WINDOW_DAYS || recent.some((n) => n > MAX_CYCLE_DAYS))
      return { kind: 'none', reason: 'varies' };
    const from = addDaysKey(lastStart, lo);
    const to = addDaysKey(lastStart, hi);
    return { kind: 'window', from, to, source: 'logs', cycles: recent.length, passed: to < today };
  }
  const range = ctx.statedLength ? STATED_RANGES[ctx.statedLength] : null;
  if (!range) return { kind: 'none', reason: ctx.statedLength ? 'varies' : 'no_data' };
  if (!lastStart) return { kind: 'none', reason: 'no_data' };
  let anchor = lastStart;
  // An old answer from setup rolls forward by her stated middle length until it reaches today;
  // her own logged start never does (a late period is hers to log, not ours to skip).
  if (!periods.length) {
    const mid = Math.round((range[0] + range[1]) / 2);
    while (addDaysKey(anchor, range[1]) < today) anchor = addDaysKey(anchor, mid);
  }
  const from = addDaysKey(anchor, range[0]);
  const to = addDaysKey(anchor, range[1]);
  return { kind: 'window', from, to, source: 'stated', cycles: lengths.length, passed: to < today };
}

export interface FlowTotals {
  /** PBAC score for the period, or null when no pad or tampon counts were logged. */
  pbac: number | null;
  /** Cup ml for the period, or null. */
  cupMl: number | null;
  /** Most cloth or underwear changes on one day, or null. */
  maxChanges: number | null;
  /** Heavy-flow signs ticked on any day. */
  signs: string[];
}

/** The bleeding chart for one period: pads, tampons, clots and flooding, as doctors score it. */
export function flowTotals(entries: CycleEntry[], period: Period, today: string): FlowTotals {
  const end = period.end ?? today;
  let products: number | null = null;
  let extras = 0;
  let cup: number | null = null;
  let changes: number | null = null;
  const signs = new Set<string>();
  for (const [date, d] of daysByDate(entries)) {
    if (date < period.start || date > end) continue;
    if (d.pads)
      products =
        (products ?? 0) +
        d.pads.light * PBAC_POINTS.pad.light +
        d.pads.half * PBAC_POINTS.pad.half +
        d.pads.full * PBAC_POINTS.pad.full;
    if (d.tampons)
      products =
        (products ?? 0) +
        d.tampons.light * PBAC_POINTS.tampon.light +
        d.tampons.half * PBAC_POINTS.tampon.half +
        d.tampons.full * PBAC_POINTS.tampon.full;
    extras +=
      (d.clotsSmall ?? 0) * PBAC_POINTS.clotSmall +
      (d.clotsLarge ?? 0) * PBAC_POINTS.clotLarge +
      (d.flooding ?? 0) * PBAC_POINTS.flooding;
    if (d.cupMl) cup = (cup ?? 0) + d.cupMl;
    if (d.changes) changes = Math.max(changes ?? 0, d.changes);
    for (const s of d.flowSigns ?? []) signs.add(s);
  }
  // The chart scores pads and tampons; clots and flooding add to it, never stand alone.
  const pbac = products === null ? null : products + extras;
  return { pbac, cupMl: cup, maxChanges: changes, signs: [...signs] };
}
