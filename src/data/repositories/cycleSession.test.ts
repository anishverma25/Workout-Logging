import { changesFor, planExercises, plannedWorkingSets } from '@/domain/cycle/options';
import { sessionRecords } from '@/domain/cycle/profile';
import { daysByDate } from '@/domain/cycle/cycles';
import { WorkoutDatabase } from '../db';
import { exerciseIdFor, SYSTEM_EXERCISE_KEYS } from '../library/exercises';
import { applyCheckIn, checkInUndo, undoCheckIn } from './cycleSession';
import { createRoutineFromTemplate } from './routines';
import { ensureSystemExercises } from './training';
import { addExercisesToWorkout, completeSet, startWorkoutFromDay, updateSet } from './workouts';

let db: WorkoutDatabase;
let n = 0;
beforeEach(async () => {
  db = new WorkoutDatabase(`cycle-session-${++n}`);
  await db.open();
  await ensureSystemExercises(db);
});
afterEach(async () => {
  await db.delete();
});

const KEY_BY_ID = new Map(SYSTEM_EXERCISE_KEYS.map((k) => [exerciseIdFor(k), k]));
const T0 = new Date(2026, 11, 7, 18, 0, 0);
const DAY = '2026-12-07';

async function legDayWithDeadlift() {
  const r = await createRoutineFromTemplate(db, 'ppl');
  const days = (await db.routineDays.where('routineId').equals(r.id).toArray()).sort(
    (a, b) => a.order - b.order,
  );
  const w = await startWorkoutFromDay(db, days[0]!.id, T0);
  await addExercisesToWorkout(db, w.id, [exerciseIdFor('deadlift')!]);
  return w;
}

/** Everything the logger shows for the workout, to compare before and after. */
async function snapshot(workoutId: string) {
  const wes = (await db.workoutExercises.where('workoutId').equals(workoutId).toArray())
    .filter((e) => e.deletedAt === null)
    .sort((a, b) => a.order - b.order);
  const sets = (await db.sets.where('workoutId').equals(workoutId).toArray())
    .filter((s) => s.deletedAt === null)
    .sort((a, b) => a.workoutExerciseId.localeCompare(b.workoutExerciseId) || a.order - b.order);
  return {
    exercises: wes.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      name: e.exerciseName,
      target: e.target,
    })),
    sets: sets.map((s) => ({
      id: s.id,
      we: s.workoutExerciseId,
      exerciseId: s.exerciseId,
      order: s.order,
      weightKg: s.weightKg,
      reps: s.reps,
      done: s.completedAt !== null,
    })),
  };
}

async function plan(workoutId: string) {
  // In the workout's own order, as the logger shows it (ids are random, so read order is not).
  const wes = (await db.workoutExercises.where('workoutId').equals(workoutId).toArray())
    .filter((e) => e.deletedAt === null)
    .sort((a, b) => a.order - b.order);
  const sets = (await db.sets.where('workoutId').equals(workoutId).toArray()).filter(
    (s) => s.deletedAt === null,
  );
  return planExercises(wes, sets, (id) => KEY_BY_ID.get(id) ?? null);
}

const target = (key: string) => ({
  key,
  exerciseId: exerciseIdFor(key)!,
  name: key,
  fits: true,
});

describe('the workout check-in', () => {
  it('changes only sets not yet done, and Undo puts every value back', async () => {
    const w = await legDayWithDeadlift();
    // Something typed and one set done on the first exercise.
    const first = await plan(w.id);
    const firstSet = first[0]!.sets[0]!;
    await updateSet(db, firstSet.id, { weightKg: 60, reps: 8 });
    await completeSet(db, firstSet.id, null, T0);
    const dead = first.find((e) => e.key === 'deadlift')!;
    await updateSet(db, dead.sets[0]!.id, { weightKg: 100, reps: 5 });

    const before = await snapshot(w.id);
    const exercises = await plan(w.id);
    const changes = changesFor(['shorter', 'lighter', 'gentler'], exercises, ['cramps'], target);
    expect(changes.removeSets.length).toBeGreaterThan(0);
    expect(changes.rir.length).toBeGreaterThan(0);
    expect(changes.swaps.map((s) => s.fromExerciseId)).toContain(exerciseIdFor('deadlift'));

    await applyCheckIn(db, {
      workoutId: w.id,
      date: DAY,
      level: 'strong',
      symptoms: ['cramps'],
      options: ['shorter', 'lighter', 'gentler'],
      changes,
      planned: plannedWorkingSets(exercises, changes),
    });

    const after = await snapshot(w.id);
    // The done set is untouched.
    expect(after.sets.find((s) => s.id === firstSet.id)).toEqual(
      before.sets.find((s) => s.id === firstSet.id),
    );
    expect(after.sets.length).toBe(before.sets.length - changes.removeSets.length);
    expect(after.exercises.map((e) => e.exerciseId)).toContain(exerciseIdFor('hip-thrust'));
    expect((await db.workouts.get(w.id))!.easyDay).toBe(true);
    // Her day keeps the check-in, privately.
    const records = sessionRecords(daysByDate(await db.cycleEntries.toArray()));
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      workoutId: w.id,
      options: ['shorter', 'lighter', 'gentler'],
    });

    expect(await undoCheckIn(db, w.id)).toBe(true);
    expect(await snapshot(w.id)).toEqual(before);
    expect((await db.workouts.get(w.id))!.easyDay ?? null).toBeNull();
    expect(await checkInUndo(db, w.id)).toBeUndefined();
    // Symptoms stay logged; the undone choice is not counted as a past choice.
    const day = (await db.cycleEntries.toArray()).find((e) => e.deletedAt === null)!;
    expect(day.data.symptoms).toEqual(['cramps']);
    expect(sessionRecords(daysByDate(await db.cycleEntries.toArray()))).toEqual([]);
  });

  it('keeps sets done after the check-in when undoing, and never swaps back a started lift', async () => {
    const w = await legDayWithDeadlift();
    const exercises = await plan(w.id);
    const changes = changesFor(['gentler'], exercises, ['back_pain'], target);
    await applyCheckIn(db, {
      workoutId: w.id,
      date: DAY,
      level: 'mild',
      symptoms: ['back_pain'],
      options: ['gentler'],
      changes,
      planned: plannedWorkingSets(exercises, changes),
    });
    const swapped = changes.swaps.find((s) => s.fromExerciseId === exerciseIdFor('deadlift'))!;
    const sets = (
      await db.sets.where('workoutExerciseId').equals(swapped.workoutExerciseId).toArray()
    ).filter((s) => s.deletedAt === null);
    await updateSet(db, sets[0]!.id, { weightKg: 80, reps: 10 });
    await completeSet(db, sets[0]!.id, null, T0);
    await undoCheckIn(db, w.id);
    const we = await db.workoutExercises.get(swapped.workoutExerciseId);
    expect(we!.exerciseId).toBe(exerciseIdFor('hip-thrust'));
    expect((await db.sets.get(sets[0]!.id))!.completedAt).not.toBeNull();
  });

  it('Keep my plan saves how she feels and changes nothing', async () => {
    const w = await legDayWithDeadlift();
    const before = await snapshot(w.id);
    const exercises = await plan(w.id);
    await applyCheckIn(db, {
      workoutId: w.id,
      date: DAY,
      level: 'mild',
      symptoms: ['bloating'],
      options: ['keep'],
      changes: { removeSets: [], rir: [], swaps: [] },
      planned: plannedWorkingSets(exercises, { removeSets: [], rir: [], swaps: [] }),
    });
    expect(await snapshot(w.id)).toEqual(before);
    expect((await db.workouts.get(w.id))!.easyDay ?? null).toBeNull();
    expect(await checkInUndo(db, w.id)).toBeUndefined();
    const day = (await db.cycleEntries.toArray())[0]!;
    expect(day.data).toMatchObject({ overall: 'mild', symptoms: ['bloating'] });
  });
});
