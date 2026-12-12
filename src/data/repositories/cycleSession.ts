import { levelsOf, strongestOf, type SymptomLevels } from '@/domain/cycle/levels';
import type { SessionChanges, SessionOption } from '@/domain/cycle/options';
import type { SessionRecord } from '@/domain/cycle/profile';
import type {
  CycleDayData,
  CycleSymptom,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '@/domain/models/schemas';
import type { WorkoutDatabase } from '../db';
import { logCycleDay } from './health';
import { getMeta, setMeta } from './meta';
import { deleteSet, restoreSet, swapWorkoutExercise } from './workouts';
import { patchRecord, patchRecords } from './write';

/**
 * The workout check-in on a hard day (plan "Macrotrophy for women", 8.2, pass 1B): applies the
 * options she chose to the sets not yet done, and puts them back exactly on Undo.
 *
 * What it changed is kept on this phone only (`meta`), so Undo can restore every value; the
 * check-in itself is kept on her cycle day (never in the profile or plan items, which feed the
 * AI). The workout gets the private `easyDay` tag when anything changed.
 */

const undoKey = (workoutId: string) => `cycle.checkin.undo.${workoutId}`;

interface SwapUndo {
  workoutExerciseId: string;
  exerciseId: string;
  exerciseName: string;
  sets: Pick<WorkoutSet, 'id' | 'exerciseId' | 'weightKg' | 'reps' | 'durationSec' | 'distanceM'>[];
}

export interface CheckInUndo {
  workoutId: string;
  date: string;
  removedSets: string[];
  rir: { workoutExerciseId: string; from: number | null }[];
  swaps: SwapUndo[];
  easyDayBefore: boolean | null;
}

export interface CheckInInput {
  workoutId: string;
  /** Her local day. */
  date: string;
  level: 'none' | 'mild' | 'strong';
  symptoms: CycleSymptom[];
  /** Each symptom's own level (December 2026). */
  symptomLevels?: SymptomLevels;
  options: SessionOption[];
  changes: SessionChanges;
  /** Working sets planned after the changes. */
  planned: number;
}

const tables = (db: WorkoutDatabase) => [
  db.workouts,
  db.workoutExercises,
  db.sets,
  db.exercises,
  db.routines,
  db.routineDays,
  db.routineExercises,
  db.cycleEntries,
  db.healthContext,
  db.meta,
  db.outbox,
];

const alive = <T extends { deletedAt: string | null }>(r: T | undefined): r is T =>
  !!r && r.deletedAt === null;

/** Saves her check-in on her cycle day, and applies the options to the workout. */
export async function applyCheckIn(db: WorkoutDatabase, input: CheckInInput): Promise<void> {
  await db.transaction('rw', tables(db), async () => {
    const workout = await db.workouts.get(input.workoutId);
    if (!alive(workout) || workout.status !== 'in_progress') return;
    const { changes } = input;
    const undo: CheckInUndo = {
      workoutId: input.workoutId,
      date: input.date,
      removedSets: [],
      rir: [],
      swaps: [],
      easyDayBefore: workout.easyDay ?? null,
    };

    // Gentler swaps: only exercises with nothing done yet, every value kept for Undo.
    for (const s of changes.swaps) {
      const we = await db.workoutExercises.get(s.workoutExerciseId);
      if (!alive(we)) continue;
      const sets = (await db.sets.where('workoutExerciseId').equals(we.id).toArray()).filter(
        (x) => x.deletedAt === null,
      );
      if (sets.some((x) => x.completedAt !== null)) continue;
      undo.swaps.push({
        workoutExerciseId: we.id,
        exerciseId: we.exerciseId,
        exerciseName: we.exerciseName,
        sets: sets.map((x) => ({
          id: x.id,
          exerciseId: x.exerciseId,
          weightKg: x.weightKg,
          reps: x.reps,
          durationSec: x.durationSec,
          distanceM: x.distanceM,
        })),
      });
      await swapWorkoutExercise(db, we.id, s.toExerciseId);
    }

    // Shorter: the last open working set of each accessory.
    for (const r of changes.removeSets) {
      const set = await db.sets.get(r.setId);
      if (!alive(set) || set.completedAt !== null) continue;
      await deleteSet(db, set.id);
      undo.removedSets.push(set.id);
    }

    // Lighter: one more rep in reserve on the exercise's target.
    for (const r of changes.rir) {
      const we = await db.workoutExercises.get(r.workoutExerciseId);
      if (!alive(we) || !we.target) continue;
      undo.rir.push({ workoutExerciseId: we.id, from: we.target.rir });
      await patchRecord<WorkoutExercise>(db, 'workoutExercises', we.id, {
        target: { ...we.target, rir: r.to },
      });
    }

    const changed = undo.swaps.length + undo.removedSets.length + undo.rir.length > 0;
    if (changed) await patchRecord<Workout>(db, 'workouts', workout.id, { easyDay: true });

    await saveRecord(db, input);
    if (changed) await setMeta(db, undoKey(workout.id), undo);
  });
}

/** Keeps the check-in on her day: how she felt, what she ticked and what she chose. */
async function saveRecord(db: WorkoutDatabase, input: CheckInInput) {
  const day = (await db.cycleEntries.where('date').equals(input.date).toArray())
    .filter((e) => e.deletedAt === null)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const old = (day?.data ?? {}) as CycleDayData & { sessions?: SessionRecord[] };
  const symptoms = [...new Set([...(old.symptoms ?? []), ...input.symptoms])];
  // Levels already on her day stay; what she ticked now wins for those symptoms.
  const symptomLevels: SymptomLevels = { ...levelsOf(old) };
  for (const x of input.symptoms)
    symptomLevels[x] = input.symptomLevels?.[x] ?? (input.level === 'strong' ? 'strong' : 'mild');
  const level =
    strongestOf(symptomLevels) === 'strong' || old.overall === 'strong' || input.level === 'strong'
      ? 'strong'
      : old.overall === 'mild' || input.level === 'mild'
        ? 'mild'
        : input.level;
  const sessions = (Array.isArray(old.sessions) ? old.sessions : []).filter(
    (r) => r.workoutId !== input.workoutId,
  );
  if (input.level !== 'none')
    sessions.push({
      workoutId: input.workoutId,
      level: input.level,
      symptoms: input.symptoms,
      options: input.options,
      planned: input.planned,
    });
  await logCycleDay(db, input.date, {
    overall: level,
    symptoms,
    symptomLevels,
    ...({ sessions } as object),
  } as Partial<CycleDayData>);
}

/** What the last check-in changed in this workout and can still put back, if anything. */
export const checkInUndo = (db: WorkoutDatabase, workoutId: string) =>
  getMeta<CheckInUndo>(db, undoKey(workoutId));

/**
 * Puts the workout back exactly as it was before the check-in's options. Sets done since then
 * stay done; a swapped exercise with a set done is left as it is. Her symptoms stay logged.
 */
export async function undoCheckIn(db: WorkoutDatabase, workoutId: string): Promise<boolean> {
  return db.transaction('rw', tables(db), async () => {
    const undo = await getMeta<CheckInUndo>(db, undoKey(workoutId));
    if (!undo) return false;
    for (const id of undo.removedSets) await restoreSet(db, id);
    for (const r of undo.rir) {
      const we = await db.workoutExercises.get(r.workoutExerciseId);
      if (!alive(we) || !we.target) continue;
      await patchRecord<WorkoutExercise>(db, 'workoutExercises', we.id, {
        target: { ...we.target, rir: r.from },
      });
    }
    for (const s of undo.swaps) {
      const we = await db.workoutExercises.get(s.workoutExerciseId);
      if (!alive(we)) continue;
      const sets = (await db.sets.where('workoutExerciseId').equals(we.id).toArray()).filter(
        (x) => x.deletedAt === null,
      );
      if (sets.some((x) => x.completedAt !== null)) continue;
      const original = await db.exercises.get(s.exerciseId);
      if (!alive(original)) continue;
      await swapWorkoutExercise(db, we.id, s.exerciseId);
      await patchRecord<WorkoutExercise>(db, 'workoutExercises', we.id, {
        exerciseName: s.exerciseName,
      });
      const saved = new Map(s.sets.map((x) => [x.id, x]));
      await patchRecords<WorkoutSet>(
        db,
        'sets',
        sets
          .filter((x) => saved.has(x.id))
          .map((x) => {
            const v = saved.get(x.id)!;
            return {
              id: x.id,
              changes: {
                exerciseId: v.exerciseId,
                weightKg: v.weightKg,
                reps: v.reps,
                durationSec: v.durationSec,
                distanceM: v.distanceM,
              },
            };
          }),
      );
    }
    await patchRecord<Workout>(db, 'workouts', workoutId, { easyDay: undo.easyDayBefore });
    // Undone options are not a choice she made: her past choices leave this session out.
    const day = (await db.cycleEntries.where('date').equals(undo.date).toArray())
      .filter((e) => e.deletedAt === null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    const sessions = (day?.data as { sessions?: SessionRecord[] } | undefined)?.sessions;
    if (day && Array.isArray(sessions))
      await logCycleDay(db, undo.date, {
        ...({ sessions: sessions.filter((r) => r.workoutId !== workoutId) } as object),
      } as Partial<CycleDayData>);
    await db.meta.delete(undoKey(workoutId));
    return true;
  });
}
