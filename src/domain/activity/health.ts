import type { ActivityLog, BodyWeightEntry } from '@/domain/models/schemas';
import { toDateKey } from '@/lib/dates';

/**
 * Apple Health (and later Health Connect) in the day's activity. Pure rules, used by the store
 * apps only; nothing here reads the phone.
 *
 * The owner's rule (13 December 2026): the day's active calories are Health's active calories
 * plus Macrotrophy's own estimate for each weight workout, except a workout a watch or another
 * app already recorded in Health at the same time: that one is already inside Health's number,
 * so ours is left out. Steps and cardio typed into Macrotrophy for a day Health covers are shown
 * but not added, because Health already counts that movement. Nothing is counted twice; when in
 * doubt the total is lower, never higher.
 */

export interface HealthWorkout {
  start: string;
  end: string;
  kcal: number | null;
  type: string;
  source?: string | null;
}

/** One day as Apple Health reports it: totals for the local calendar day. */
export interface HealthDay {
  date: string;
  steps: number | null;
  activeKcal: number | null;
  workouts: HealthWorkout[];
}

/** One of Macrotrophy's own weight workouts on the day, with its calories. */
export interface OwnWorkout {
  id: string;
  startedAt: string;
  endedAt: string;
  kcal: number;
  estimated: boolean;
}

export interface HealthBurn {
  /** Health's active calories for the day. */
  healthKcal: number;
  /** Our weight workouts not already inside Health's number. */
  workoutKcal: number;
  /** How many of our workouts a Health workout already covered. */
  coveredWorkouts: number;
  /** Cardio and steps calories typed into Macrotrophy for the day, left out of the total. */
  leftOutKcal: number;
  steps: number | null;
  total: number;
  /** Any part is an estimate (ours). Health's own number is a measurement from the phone or watch. */
  estimated: boolean;
}

const ms = (iso: string) => Date.parse(iso);

/** Share of our workout's time that a Health workout overlaps (0 to 1). */
export function overlapShare(own: { startedAt: string; endedAt: string }, h: HealthWorkout) {
  const a = ms(own.startedAt);
  const b = ms(own.endedAt);
  const length = b - a;
  if (!(length > 0)) return 0;
  const shared = Math.min(b, ms(h.end)) - Math.max(a, ms(h.start));
  return shared > 0 ? Math.min(1, shared / length) : 0;
}

/** A Health workout covering at least half of ours means the watch recorded the same session. */
export const COVERED_SHARE = 0.5;

export function isCovered(own: OwnWorkout, health: HealthWorkout[]): boolean {
  return health.some((h) => overlapShare(own, h) >= COVERED_SHARE);
}

/** True when Health has something for the day worth using instead of typed steps. */
export function healthHasDay(day: HealthDay | null): day is HealthDay {
  return !!day && ((day.activeKcal ?? 0) > 0 || (day.steps ?? 0) > 0 || day.workouts.length > 0);
}

export function healthBurn(input: {
  logs: ActivityLog[];
  date: string;
  own: OwnWorkout[];
  health: HealthDay;
}): HealthBurn {
  const healthKcal = Math.max(0, Math.round(input.health.activeKcal ?? 0));
  let workoutKcal = 0;
  let coveredWorkouts = 0;
  let estimated = false;
  for (const w of input.own) {
    if (isCovered(w, input.health.workouts)) {
      coveredWorkouts += 1;
      continue;
    }
    workoutKcal += w.kcal;
    if (w.estimated) estimated = true;
  }
  const leftOutKcal = input.logs
    .filter((l) => l.deletedAt === null && l.date === input.date)
    .reduce((t, l) => t + l.kcal, 0);
  return {
    healthKcal,
    workoutKcal,
    coveredWorkouts,
    leftOutKcal,
    steps: input.health.steps === null ? null : Math.round(input.health.steps),
    total: healthKcal + workoutKcal,
    estimated,
  };
}

// ---------------------------------------------------------------------------------------------
// Weight from Health
// ---------------------------------------------------------------------------------------------

/** The note on weigh-ins that came from Apple Health. */
export const HEALTH_WEIGHT_NOTE = 'From Apple Health';
/** The same note in the Android app (Health Connect). */
export const HEALTH_CONNECT_WEIGHT_NOTE = 'From Health Connect';
const HEALTH_NOTES = new Set([HEALTH_WEIGHT_NOTE, HEALTH_CONNECT_WEIGHT_NOTE]);

export const HEALTH_WEIGHT_DAYS = 30;

export interface HealthWeightSample {
  /** Health's own id for the sample, so it is imported once. */
  id: string;
  kg: number;
  at: string;
  source?: string | null;
}

export const isHealthWeight = (e: Pick<BodyWeightEntry, 'note'>) =>
  e.note != null && HEALTH_NOTES.has(e.note);

/**
 * Which Health weigh-ins to add: one a day (the latest that day), only for the last 30 days,
 * only on days with no weigh-in in Macrotrophy (a typed weight always wins), never one already
 * imported (even if the person deleted it later), and only weights the app accepts (20 to 400 kg).
 */
export function healthWeightsToAdd(input: {
  samples: HealthWeightSample[];
  existing: BodyWeightEntry[];
  /** Ids already used for imports: `idFor(sample)` of every earlier import, alive or deleted. */
  importedIds: Set<string>;
  idFor: (sample: HealthWeightSample) => string;
  now: Date;
}): { sample: HealthWeightSample; id: string; date: string }[] {
  const since = input.now.getTime() - HEALTH_WEIGHT_DAYS * 86_400_000;
  const taken = new Set(
    input.existing
      .filter((e) => e.deletedAt === null)
      .map((e) => toDateKey(new Date(e.measuredAt))),
  );
  const latest = new Map<string, HealthWeightSample>();
  for (const s of input.samples) {
    const t = ms(s.at);
    if (!Number.isFinite(t) || t < since || t > input.now.getTime()) continue;
    if (!(s.kg >= 20 && s.kg <= 400)) continue;
    const date = toDateKey(new Date(t));
    const held = latest.get(date);
    if (!held || ms(held.at) < t) latest.set(date, s);
  }
  const out: { sample: HealthWeightSample; id: string; date: string }[] = [];
  for (const [date, sample] of latest) {
    if (taken.has(date)) continue;
    const id = input.idFor(sample);
    if (input.importedIds.has(id)) continue;
    out.push({ sample, id, date });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
