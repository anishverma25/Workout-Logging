import { GENTLER } from '@/domain/brain/life';
import type { CycleSymptom } from '@/domain/models/schemas';

/**
 * Better sessions on hard days (plan "Macrotrophy for women", section 8.2, pass 1B). Only her own
 * check-in starts this, never the calendar. Every option is a comfort choice and our own rule,
 * not a proven period treatment, and the sheet says so.
 *
 * Pure functions: which options to offer for what she ticked, and exactly which sets change.
 * Only sets not yet done ever change, and every change can be put back exactly.
 */

export const SESSION_OPTIONS = ['keep', 'shorter', 'lighter', 'gentler', 'movement'] as const;
export type SessionOption = (typeof SESSION_OPTIONS)[number];

export type Level = 'mild' | 'strong';

export interface Offer {
  option: SessionOption;
  /** One plain line: why it is offered. */
  why: string;
}

const WHY: Record<SessionOption, string> = {
  keep: 'Train as planned. You can still stop early if you need to.',
  shorter:
    'Drops the last set of each accessory. Fewer sets keep most of the training effect for one day.',
  lighter: 'One more rep in reserve on every set left. Fewer near-max efforts.',
  gentler:
    'Swaps lifts that load the lower back or press on the belly for supported versions. Same muscles.',
  movement: 'A 20 to 30 minute walk instead. Exercise may ease period pain.',
};

export const OPTION_LABEL: Record<SessionOption, string> = {
  keep: 'Keep my plan',
  shorter: 'Shorter',
  lighter: 'Lighter',
  gentler: 'Gentler swaps',
  movement: 'Light movement instead',
};

/** Her day: what she ticked, how strong, and whether today is a heavy-flow day. */
export interface CheckIn {
  level: Level;
  symptoms: CycleSymptom[];
  heavyFlow: boolean;
  /** Each symptom's own level; without it every symptom takes `level`. */
  levels?: Partial<Record<CycleSymptom, 'mild' | 'strong'>>;
}

/** Heavy flow with dizziness or breathlessness needs care today: no suggestions (section 8.7). */
export const isUrgent = (c: Pick<CheckIn, 'symptoms' | 'heavyFlow'>) =>
  c.heavyFlow && (c.symptoms.includes('dizziness') || c.symptoms.includes('breathlessness'));

/**
 * The options for what she ticked (table in section 8.2), most fitting first, with Keep my plan
 * always there. Her own past choice for the same symptom goes first once she has one.
 */
export function offersFor(c: CheckIn, past: SessionOption | null = null): Offer[] {
  if (isUrgent(c)) return [];
  const s = new Set(c.symptoms);
  const order: SessionOption[] = [];
  const add = (o: SessionOption) => {
    if (!order.includes(o)) order.push(o);
  };
  const keepFirst = s.has('bloating') || s.has('breast_tenderness') || c.heavyFlow;
  if (keepFirst) add('keep');
  if (s.has('cramps') || s.has('back_pain')) add('gentler');
  if (s.has('cramps') && (c.levels?.cramps ?? c.level) === 'strong') add('movement');
  if (s.has('tiredness') || s.has('poor_sleep') || s.has('low_mood')) add('shorter');
  if (s.has('headache') || s.has('dizziness') || s.has('breathlessness')) add('lighter');
  if (c.heavyFlow) add('shorter');
  if (s.has('bloating') || s.has('breast_tenderness')) add('gentler');
  // Nothing specific ticked: the two gentlest general choices.
  if (order.filter((o) => o !== 'keep').length === 0) {
    add('shorter');
    add('lighter');
  }
  add('keep');
  let out = order;
  if (past && out.includes(past)) out = [past, ...out.filter((o) => o !== past)];
  return out.map((option) => ({ option, why: WHY[option] }));
}

/**
 * Lifts that press on the belly or are done lying face down, and a version that does not:
 * for bloating and breast tenderness. Library keys, like `GENTLER`.
 */
export const BELLY_FRIENDLY: Record<string, string> = {
  'lying-leg-curl': 'seated-leg-curl',
  'chest-supported-row': 'seated-cable-row',
  'back-squat': 'leg-press',
  'front-squat': 'leg-press',
  deadlift: 'hip-thrust',
  'sumo-deadlift': 'hip-thrust',
  'barbell-row': 'seated-cable-row',
  'pendlay-row': 'seated-cable-row',
};

/** The swap table for what she ticked: lower back for cramps and back pain, belly otherwise. */
export function swapTable(symptoms: CycleSymptom[]): Record<string, string> {
  const s = new Set(symptoms);
  const table: Record<string, string> = {};
  if (s.has('bloating') || s.has('breast_tenderness')) Object.assign(table, BELLY_FRIENDLY);
  if (s.has('cramps') || s.has('back_pain')) Object.assign(table, GENTLER.lower_back);
  return table;
}

/** One exercise of the workout, as the option maths needs it. */
export interface PlanExercise {
  workoutExerciseId: string;
  exerciseId: string;
  /** Library key, when it is a library exercise. */
  key: string | null;
  name: string;
  order: number;
  rir: number | null;
  /** It has a target to put the reps in reserve on (free-added exercises have none). */
  hasTarget?: boolean;
  sets: { id: string; order: number; done: boolean; working: boolean }[];
}

/** The workout as the option maths needs it, from the logger's own rows. */
export function planExercises(
  exercises: {
    id: string;
    exerciseId: string;
    exerciseName: string;
    order: number;
    target: { rir: number | null } | null;
  }[],
  sets: {
    id: string;
    workoutExerciseId: string;
    order: number;
    completedAt: string | null;
    setType: string;
  }[],
  keyOf: (exerciseId: string) => string | null,
): PlanExercise[] {
  return exercises.map((we) => ({
    workoutExerciseId: we.id,
    exerciseId: we.exerciseId,
    key: keyOf(we.exerciseId),
    name: we.exerciseName,
    order: we.order,
    rir: we.target?.rir ?? null,
    hasTarget: we.target !== null,
    sets: sets
      .filter((s) => s.workoutExerciseId === we.id)
      // In the order they are shown, whatever order the database returned them in.
      .sort((a, b) => a.order - b.order)
      .map((s) => ({
        id: s.id,
        order: s.order,
        done: s.completedAt !== null,
        working: s.setType !== 'warmup',
      })),
  }));
}

/** A library exercise a swap can go to. */
export interface SwapTarget {
  key: string;
  exerciseId: string;
  name: string;
  /** Fits her equipment. */
  fits: boolean;
}

export interface SessionChanges {
  /** Open working sets taken off (Shorter). */
  removeSets: { setId: string; workoutExerciseId: string; name: string }[];
  /** Rep-in-reserve targets raised by one (Lighter). */
  rir: { workoutExerciseId: string; name: string; from: number | null; to: number }[];
  /** Exercises not started yet, swapped for a supported version (Gentler swaps). */
  swaps: {
    workoutExerciseId: string;
    fromExerciseId: string;
    fromName: string;
    toExerciseId: string;
    toName: string;
  }[];
}

export const NO_CHANGES: SessionChanges = { removeSets: [], rir: [], swaps: [] };

/** The usual reps in reserve when a lift has no target: Lighter then asks for this plus one. */
export const DEFAULT_RIR = 2;
/** Lighter never asks for more than this many reps in reserve. */
export const MAX_RIR = 5;
/** Shorter keeps the first two exercises whole: they are usually the main lifts. */
export const MAIN_LIFTS = 2;

/**
 * Exactly what the chosen options change. Sets already done never change; an exercise with a
 * set done is never swapped; Shorter never removes an exercise's last working set.
 */
export function changesFor(
  options: SessionOption[],
  exercises: PlanExercise[],
  symptoms: CycleSymptom[],
  targets: (key: string) => SwapTarget | null,
): SessionChanges {
  const out: SessionChanges = { removeSets: [], rir: [], swaps: [] };
  const sorted = [...exercises].sort((a, b) => a.order - b.order);
  const present = new Set(exercises.map((e) => e.exerciseId));

  if (options.includes('gentler')) {
    const table = swapTable(symptoms);
    for (const ex of sorted) {
      if (!ex.key || ex.sets.some((s) => s.done)) continue;
      const toKey = table[ex.key];
      const to = toKey ? targets(toKey) : null;
      if (!to || !to.fits || present.has(to.exerciseId)) continue;
      present.add(to.exerciseId);
      out.swaps.push({
        workoutExerciseId: ex.workoutExerciseId,
        fromExerciseId: ex.exerciseId,
        fromName: ex.name,
        toExerciseId: to.exerciseId,
        toName: to.name,
      });
    }
  }

  if (options.includes('shorter')) {
    sorted.forEach((ex, i) => {
      if (i < MAIN_LIFTS) return;
      const working = ex.sets.filter((s) => s.working);
      const open = working.filter((s) => !s.done).sort((a, b) => b.order - a.order);
      if (working.length < 2 || open.length === 0) return;
      out.removeSets.push({
        setId: open[0]!.id,
        workoutExerciseId: ex.workoutExerciseId,
        name: ex.name,
      });
    });
  }

  if (options.includes('lighter')) {
    for (const ex of sorted) {
      if (ex.hasTarget === false || !ex.sets.some((s) => s.working && !s.done)) continue;
      const from = ex.rir;
      const to = Math.min(MAX_RIR, (from ?? DEFAULT_RIR) + 1);
      if (from !== null && to <= from) continue;
      out.rir.push({ workoutExerciseId: ex.workoutExerciseId, name: ex.name, from, to });
    }
  }
  return out;
}

export const changeCount = (c: SessionChanges) =>
  c.removeSets.length + c.rir.length + c.swaps.length;

/** Working sets the session plans after the changes: for "finished all 18 sets". */
export function plannedWorkingSets(exercises: PlanExercise[], c: SessionChanges): number {
  const removed = new Set(c.removeSets.map((r) => r.setId));
  return exercises.reduce(
    (n, ex) => n + ex.sets.filter((s) => s.working && !removed.has(s.id)).length,
    0,
  );
}
