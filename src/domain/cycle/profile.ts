import type { CycleDayData, CycleSymptom, HealthContextData } from '@/domain/models/schemas';
import { addDaysKey, daysBetween, type Period, type Prediction } from './cycles';
import { OPTION_LABEL, type Level, type SessionOption } from './options';

/**
 * Her cycle profile (plan "Macrotrophy for women", section 9, pass 1B): what makes the app
 * hers. Pure functions over her own logs. Every result says where it came from ("from your
 * last N cycles") and turns on only when its gate is met. All gates are product rules.
 */

// ---------------------------------------------------------------------------------------------
// 9.1 Her symptom map

/** Days around the start looked at: 7 before to 7 after (0 is day 1). */
export const MAP_FROM = -7;
export const MAP_TO = 7;
/** Cycles with symptom logs before the map is hers rather than her setup answers. */
export const MAP_CYCLES = 3;

export interface SymptomPattern {
  symptom: CycleSymptom;
  /** Days relative to the start (0 is day 1) where it showed in at least half her cycles. */
  days: number[];
  /** Cycles it showed on those days, and cycles looked at. */
  hits: number;
  cycles: number;
}

export interface SymptomMap {
  established: boolean;
  cycles: number;
  patterns: SymptomPattern[];
  /** The day she usually finds hardest (0 is day 1), or null. */
  hardDay: number | null;
}

const strongOf = (d: CycleDayData | undefined) =>
  d?.overall === 'strong' ? 2 : d?.overall === 'mild' ? 1 : 0;

/** Starts of periods whose window has at least one symptom logged. */
function cyclesWithSymptoms(days: Map<string, CycleDayData>, periods: Period[]) {
  return periods
    .map((p) => p.start)
    .filter((s) => {
      for (let o = MAP_FROM; o <= MAP_TO; o++) {
        const d = days.get(addDaysKey(s, o));
        if (d && (d.symptoms?.length || strongOf(d) > 0)) return true;
      }
      return false;
    });
}

const HARD_DAY_OFFSET: Record<string, number | null> = {
  before: -1,
  day1: 0,
  day2: 1,
  day3: 2,
  later: null,
  none: null,
};

export function symptomMap(
  days: Map<string, CycleDayData>,
  periods: Period[],
  ctx: HealthContextData | null,
): SymptomMap {
  const starts = cyclesWithSymptoms(days, periods).slice(-6);
  if (starts.length < MAP_CYCLES) {
    // Before her own pattern: the hard day she told us in setup, if any.
    const told = (ctx?.hardDays ?? [])
      .map((h) => HARD_DAY_OFFSET[h] ?? null)
      .filter((o) => o !== null);
    return { established: false, cycles: starts.length, patterns: [], hardDay: told[0] ?? null };
  }
  const half = Math.ceil(starts.length / 2);
  const symptoms = new Set<CycleSymptom>();
  for (const s of starts)
    for (let o = MAP_FROM; o <= MAP_TO; o++)
      for (const x of days.get(addDaysKey(s, o))?.symptoms ?? []) symptoms.add(x);
  const patterns: SymptomPattern[] = [];
  for (const symptom of symptoms) {
    const hitDays: number[] = [];
    let best = 0;
    for (let o = MAP_FROM; o <= MAP_TO; o++) {
      const n = starts.filter((s) => {
        const d = days.get(addDaysKey(s, o));
        return !!d && strongOf(d) > 0 && (d.symptoms ?? []).includes(symptom);
      }).length;
      if (n >= half && n >= 2) {
        hitDays.push(o);
        best = Math.max(best, n);
      }
    }
    if (hitDays.length)
      patterns.push({ symptom, days: hitDays, hits: best, cycles: starts.length });
  }
  patterns.sort((a, b) => b.hits - a.hits || a.days[0]! - b.days[0]!);
  // Her hardest day: the most strong days, seen in at least half her cycles.
  let hardDay: number | null = null;
  let top = 0;
  for (let o = MAP_FROM; o <= MAP_TO; o++) {
    const scores = starts.map((s) => strongOf(days.get(addDaysKey(s, o))));
    const seen = scores.filter((x) => x > 0).length;
    const sum = scores.reduce<number>((a, b) => a + b, 0);
    if (seen >= half && sum > top) {
      top = sum;
      hardDay = o;
    }
  }
  return { established: true, cycles: starts.length, patterns, hardDay };
}

/** "day 1", "day 2", "the day before it starts", "3 days before it starts". */
export function dayLabel(offset: number): string {
  if (offset >= 0) return `day ${offset + 1}`;
  if (offset === -1) return 'the day before it starts';
  return `${-offset} days before it starts`;
}

const SYMPTOM_WORD: Record<CycleSymptom, string> = {
  cramps: 'Cramps',
  tiredness: 'Tiredness',
  headache: 'Headaches',
  bloating: 'Bloating',
  back_pain: 'Back pain',
  breast_tenderness: 'Breast tenderness',
  low_mood: 'Low mood',
  poor_sleep: 'Poor sleep',
  dizziness: 'Dizziness',
  breathlessness: 'Breathlessness',
};

/** Days as words: "day 1 and 2", "the 2 days before it starts". */
function daysWords(days: number[]): string {
  if (days.every((d) => d >= 0)) {
    const nums = days.map((d) => d + 1);
    if (nums.length === 1) return `day ${nums[0]}`;
    return `day ${nums.slice(0, -1).join(', ')} and ${nums.at(-1)}`;
  }
  if (days.every((d) => d < 0)) {
    if (days.length === 1) return dayLabel(days[0]!);
    return `the ${days.length} days before it starts`;
  }
  return `from ${dayLabel(days[0]!)} to ${dayLabel(days.at(-1)!)}`;
}

/** One line per pattern: "Cramps: usually on day 1 and 2 (3 of 3 cycles)." */
export const patternLine = (p: SymptomPattern) =>
  `${SYMPTOM_WORD[p.symptom]}: usually ${p.days.every((d) => d >= 0) ? 'on ' : ''}${daysWords(p.days)} (${p.hits} of ${p.cycles} cycles).`;

/** Her usual symptoms first: the order of the chips in the check-in. */
export function chipOrder(
  map: SymptomMap,
  ctx: HealthContextData | null,
  all: readonly CycleSymptom[],
) {
  // Her most regular symptoms first: the most cycles, then the most days.
  const ranked = [...map.patterns].sort((a, b) => b.hits - a.hits || b.days.length - a.days.length);
  const first = [
    ...ranked.map((p) => p.symptom),
    ...((ctx?.usualSymptoms ?? []) as CycleSymptom[]),
  ];
  const seen = new Set<CycleSymptom>();
  const out: CycleSymptom[] = [];
  for (const s of [...first, ...all]) {
    if (all.includes(s) && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// 9.2 Her choices that worked

/** A check-in with options, kept privately on her cycle day (passthrough field `sessions`). */
export interface SessionRecord {
  workoutId: string;
  level: Level;
  symptoms: CycleSymptom[];
  options: SessionOption[];
  /** Working sets the workout planned after the options. */
  planned: number;
}

/** Her check-ins, oldest first, with their date. */
export function sessionRecords(days: Map<string, CycleDayData>) {
  const out: (SessionRecord & { date: string })[] = [];
  for (const [date, d] of days) {
    const list = (d as { sessions?: unknown }).sessions;
    if (!Array.isArray(list)) continue;
    for (const r of list as SessionRecord[])
      if (r && typeof r.workoutId === 'string' && Array.isArray(r.options))
        out.push({ ...r, symptoms: r.symptoms ?? [], date });
  }
  return out;
}

/** Uses of the sheet for a symptom before her past choice is shown first. */
export const PAST_CHOICE_USES = 2;

export interface PastChoice {
  symptom: CycleSymptom;
  option: SessionOption;
  done: number;
  planned: number;
}

/**
 * Her last choice for a symptom she ticked today, once she has used the sheet for it twice,
 * with how that session went (from her own workouts).
 */
export function pastChoice(
  records: (SessionRecord & { date: string })[],
  symptoms: CycleSymptom[],
  doneSets: (workoutId: string) => number | null,
): PastChoice | null {
  for (const symptom of symptoms) {
    const uses = records.filter((r) => r.symptoms.includes(symptom));
    if (uses.length < PAST_CHOICE_USES) continue;
    const last = uses.at(-1)!;
    const done = doneSets(last.workoutId);
    if (done === null) continue;
    const option = last.options.find((o) => o !== 'keep') ?? 'keep';
    return { symptom, option, done, planned: last.planned };
  }
  return null;
}

/** "Last time with cramps you chose Gentler swaps and finished all 18 sets." */
export function pastChoiceLine(p: PastChoice): string {
  const what = SYMPTOM_WORD[p.symptom].toLowerCase();
  const sets =
    p.done >= p.planned ? `finished all ${p.planned} sets` : `did ${p.done} of ${p.planned} sets`;
  return `Last time with ${what} you chose ${OPTION_LABEL[p.option]} and ${sets}.`;
}

// ---------------------------------------------------------------------------------------------
// 9.3 Her weight window, and protecting her from the Brain

export const WINDOW_BEFORE = 7;
export const WINDOW_AFTER = 3;
/** Cycles with at least 2 weigh-ins inside the window before it is hers. */
export const WEIGHT_CYCLES = 3;
export const WEIGHT_MIN_GAP_KG = 0.3;

export interface WeighIn {
  date: string;
  kg: number;
}

export interface WeightWindow {
  established: boolean;
  /** Days relative to the start that are left out of trends (inclusive), when established. */
  from: number;
  to: number;
  /** Her average gap above her trend inside the window. */
  gapKg: number;
  cycles: number;
  /** Of her last up to 4 cycles, how many read above the trend. */
  above: number;
  of: number;
}

const NO_WINDOW: WeightWindow = {
  established: false,
  from: 0,
  to: 0,
  gapKg: 0,
  cycles: 0,
  above: 0,
  of: 0,
};

/** Least squares line through points, evaluated at x. */
function lineAt(points: { x: number; y: number }[], x: number): number {
  const n = points.length;
  const mx = points.reduce((a, p) => a + p.x, 0) / n;
  const my = points.reduce((a, p) => a + p.y, 0) / n;
  const den = points.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  const b = den === 0 ? 0 : points.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / den;
  return my + b * (x - mx);
}

/** For one start: each weigh-in in the window less her trend from weigh-ins outside it. */
function gapsAround(start: string, weights: WeighIn[]): { offset: number; gap: number }[] | null {
  const inside: { offset: number; kg: number }[] = [];
  const outside: { x: number; y: number }[] = [];
  for (const w of weights) {
    const o = daysBetween(start, w.date);
    if (o >= -WINDOW_BEFORE && o <= WINDOW_AFTER) inside.push({ offset: o, kg: w.kg });
    else if (o >= -35 && o <= 21) outside.push({ x: o, y: w.kg });
  }
  if (inside.length < 2 || outside.length < 3) return null;
  return inside.map((p) => ({ offset: p.offset, gap: p.kg - lineAt(outside, p.offset) }));
}

export function weightWindow(periods: Period[], weights: WeighIn[]): WeightWindow {
  const cycles = periods
    .map((p) => gapsAround(p.start, weights))
    .filter((g): g is { offset: number; gap: number }[] => g !== null)
    .slice(-6);
  if (cycles.length < WEIGHT_CYCLES) return { ...NO_WINDOW, cycles: cycles.length };
  const last4 = cycles.slice(-4);
  const meanOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const above = last4.filter((c) => meanOf(c.map((g) => g.gap)) > 0).length;
  // Average gap per day across cycles, then the run of days that read above the trend.
  const byDay = new Map<number, number[]>();
  for (const c of cycles)
    for (const g of c) byDay.set(g.offset, [...(byDay.get(g.offset) ?? []), g.gap]);
  type Run = { from: number; to: number; sum: number; n: number };
  let best = null as Run | null;
  let run = null as Run | null;
  for (let o = -WINDOW_BEFORE; o <= WINDOW_AFTER; o++) {
    const xs = byDay.get(o);
    const avg = xs ? meanOf(xs) : null;
    if (avg !== null && avg > 0) {
      run = run
        ? { ...run, to: o, sum: run.sum + avg, n: run.n + 1 }
        : { from: o, to: o, sum: avg, n: 1 };
      if (!best || run.sum > best.sum) best = { ...run };
    } else if (avg !== null) run = null;
  }
  const gapKg = best ? best.sum / best.n : 0;
  const established = !!best && above >= 3 && gapKg >= WEIGHT_MIN_GAP_KG && best.n >= 2;
  return {
    established,
    from: best?.from ?? 0,
    to: best?.to ?? 0,
    gapKg: Math.round(gapKg * 10) / 10,
    cycles: cycles.length,
    above,
    of: last4.length,
  };
}

/** "the 4 days before your period", "the 3 days before and the first day of your period". */
export function windowWords(w: Pick<WeightWindow, 'from' | 'to'>): string {
  const before = w.from < 0 ? Math.min(w.to, -1) - w.from + 1 : 0;
  const during = w.to >= 0 ? w.to - Math.max(w.from, 0) + 1 : 0;
  if (during === 0) return `the ${before} ${before === 1 ? 'day' : 'days'} before your period`;
  if (before === 0)
    return during === 1
      ? 'the first day of your period'
      : `the first ${during} days of your period`;
  return `the ${before} ${before === 1 ? 'day' : 'days'} before and the first ${during === 1 ? 'day' : `${during} days`} of your period`;
}

/** "You usually read about 0.8 kg above your trend in the 4 days before your period (3 of 3 cycles)." */
export const weightLine = (w: WeightWindow) =>
  `You usually read about ${w.gapKg.toFixed(1)} kg above your trend in ${windowWords(w)} (${w.above} of ${w.of} cycles). This is usually water, and it passes.`;

/**
 * Weigh-ins inside her established window around each logged start, left out of the trend that
 * feeds the Brain, the goal pace and real maintenance (charts still show them). Before it is
 * established nothing is left out.
 */
export function protectWeights<T>(
  weights: T[],
  dateOf: (w: T) => string,
  periods: Period[],
  window: WeightWindow,
): { kept: T[]; left: T[] } {
  if (!window.established || periods.length === 0) return { kept: weights, left: [] };
  const kept: T[] = [];
  const left: T[] = [];
  for (const w of weights) {
    const d = dateOf(w);
    const inside = periods.some((p) => {
      const o = daysBetween(p.start, d);
      return o >= window.from && o <= window.to;
    });
    (inside ? left : kept).push(w);
  }
  return { kept, left };
}

// ---------------------------------------------------------------------------------------------
// 9.4 Her appetite window

export const APPETITE_DAYS = 7;
export const APPETITE_MIN_LOGGED = 5;
export const APPETITE_CYCLES = 3;
export const APPETITE_MIN_KCAL = 100;

export interface AppetiteWindow {
  established: boolean;
  /** Her usual extra, rounded to 10 kcal. */
  extraKcal: number;
  cycles: number;
  above: number;
  of: number;
}

export function appetiteWindow(periods: Period[], kcalByDate: Map<string, number>): AppetiteWindow {
  const diffs: number[] = [];
  for (const p of periods) {
    const pre: number[] = [];
    const other: number[] = [];
    for (let o = -28; o <= -1; o++) {
      const k = kcalByDate.get(addDaysKey(p.start, o));
      if (k === undefined) continue;
      (o >= -APPETITE_DAYS ? pre : other).push(k);
    }
    if (pre.length < APPETITE_MIN_LOGGED || other.length < APPETITE_MIN_LOGGED) continue;
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    diffs.push(mean(pre) - mean(other));
  }
  const recent = diffs.slice(-6);
  const last4 = recent.slice(-4);
  const above = last4.filter((d) => d > 0).length;
  const avg = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
  return {
    established: recent.length >= APPETITE_CYCLES && above >= 3 && avg >= APPETITE_MIN_KCAL,
    extraKcal: Math.round(avg / 10) * 10,
    cycles: recent.length,
    above,
    of: last4.length,
  };
}

export const appetiteLine = (a: AppetiteWindow) =>
  `You usually eat about ${a.extraKcal} kcal more in the week before your period (${a.above} of ${a.of} cycles). Many women do. Your weekly average is what moves your weight.`;

/**
 * Whether a day is one of her pre-period days: within the week before a logged start, or the
 * week before the earliest day of her predicted window.
 */
export function isPrePeriodDay(date: string, periods: Period[], prediction: Prediction): boolean {
  const near = (start: string) => {
    const o = daysBetween(date, start);
    return o >= 1 && o <= APPETITE_DAYS;
  };
  if (periods.some((p) => near(p.start))) return true;
  return prediction.kind === 'window' && !prediction.passed && near(prediction.from);
}

// ---------------------------------------------------------------------------------------------
// 9.5 Her strength on period days (Pro)

export const STRENGTH_SESSIONS = 6;
/** Period days 1 to 3. */
export const STRENGTH_DAYS = 3;

export interface LiftSession {
  date: string;
  liftId: string;
  e1rm: number;
}

export interface PeriodStrength {
  established: boolean;
  periodSessions: number;
  otherSessions: number;
  /** Mean change against her own trend on period days less other days, as a share. */
  diff: number;
  /** Her own session-to-session spread on other days, as a share. */
  spread: number;
  clear: boolean;
}

/**
 * Each lift's top set against that lift's own trend (log e1RM on the square root of weeks since
 * it was first logged, as the Brain does), on period days 1 to 3 against other days. A difference
 * counts only when it is bigger than her own normal spread.
 */
export function periodStrength(periods: Period[], lifts: LiftSession[]): PeriodStrength {
  const isPeriodDay = (date: string) =>
    periods.some((p) => {
      const o = daysBetween(p.start, date);
      return o >= 0 && o < STRENGTH_DAYS && (p.days === null || o < p.days);
    });
  const byLift = new Map<string, LiftSession[]>();
  for (const l of lifts) byLift.set(l.liftId, [...(byLift.get(l.liftId) ?? []), l]);
  const resid: { period: boolean; date: string; liftId: string; r: number }[] = [];
  for (const [liftId, list] of byLift) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length < 4) continue;
    const first = sorted[0]!.date;
    const pts = sorted.map((s) => ({
      x: Math.sqrt(daysBetween(first, s.date) / 7),
      y: Math.log(s.e1rm),
      s,
    }));
    // The trend from the other days only, so period days are compared against it fairly.
    const others = pts.filter((p) => !isPeriodDay(p.s.date));
    if (others.length < 3) continue;
    for (const p of pts)
      resid.push({
        period: isPeriodDay(p.s.date),
        date: p.s.date,
        liftId,
        r: Math.exp(p.y - lineAt(others, p.x)) - 1,
      });
  }
  // Only lifts seen on both kinds of day.
  const both = new Set(
    [...new Set(resid.map((r) => r.liftId))].filter(
      (id) =>
        resid.some((r) => r.liftId === id && r.period) &&
        resid.some((r) => r.liftId === id && !r.period),
    ),
  );
  const use = resid.filter((r) => both.has(r.liftId));
  const periodDays = new Set(use.filter((r) => r.period).map((r) => r.date));
  const otherDays = new Set(use.filter((r) => !r.period).map((r) => r.date));
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const p = use.filter((r) => r.period).map((r) => r.r);
  const o = use.filter((r) => !r.period).map((r) => r.r);
  const diff = mean(p) - mean(o);
  const mo = mean(o);
  const spread =
    o.length > 1 ? Math.sqrt(o.reduce((a, x) => a + (x - mo) ** 2, 0) / (o.length - 1)) : 0;
  const established = periodDays.size >= STRENGTH_SESSIONS && otherDays.size >= STRENGTH_SESSIONS;
  return {
    established,
    periodSessions: periodDays.size,
    otherSessions: otherDays.size,
    diff,
    spread,
    clear: established && Math.abs(diff) > spread && Math.abs(diff) >= 0.02,
  };
}

export function strengthLine(s: PeriodStrength): string {
  const pct = Math.round(Math.abs(s.diff) * 100);
  if (!s.clear)
    return `On your period days your top sets were within ${Math.max(1, pct)}% of your trend (${s.periodSessions} sessions). No clear difference.`;
  return `On your period days your top sets were about ${pct}% ${s.diff < 0 ? 'lower' : 'higher'} than your trend (${s.periodSessions} sessions).`;
}

// ---------------------------------------------------------------------------------------------
// 9.6 Planning ahead with her (heads-up)

/** Days ahead the heads-up shows. */
export const HEADS_UP_DAYS = 2;

export interface HeadsUp {
  /** The day she usually finds hard, by the predicted window. */
  date: string;
  hardDay: number;
  routineDayId: string;
  routineDayName: string;
  /** A free day within 3 days after, or null. */
  moveTo: string | null;
}

/**
 * Two days before her usual hard day, when a planned session falls on it. Only from her own hard
 * day and her predicted window; it never says a phase and never changes anything by itself.
 */
export function headsUp(input: {
  prediction: Prediction;
  hardDay: number | null;
  today: string;
  plannedOn: (date: string) => { id: string; name: string } | null;
}): HeadsUp | null {
  const { prediction, hardDay, today } = input;
  if (prediction.kind !== 'window' || prediction.passed || hardDay === null) return null;
  const date = addDaysKey(prediction.from, hardDay);
  const ahead = daysBetween(today, date);
  if (ahead < 1 || ahead > HEADS_UP_DAYS) return null;
  const day = input.plannedOn(date);
  if (!day) return null;
  let moveTo: string | null = null;
  for (let i = 1; i <= 3; i++) {
    const d = addDaysKey(date, i);
    if (!input.plannedOn(d)) {
      moveTo = d;
      break;
    }
  }
  return { date, hardDay, routineDayId: day.id, routineDayName: day.name, moveTo };
}
