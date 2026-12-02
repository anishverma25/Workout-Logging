import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readExport } from '@/domain/import/formats';
import { planImport, type ExerciseChoice } from '@/domain/import/plan';
import { buildSessions } from '@/domain/analytics/sessions';
import { WorkoutDatabase } from '../db';
import { applyImport } from './importer';
import { ensureSystemExercises } from './training';

/**
 * Saving an import: ordinary records that sync, the person's choices respected, and the same
 * export imported twice adds nothing.
 */

const fixture = (name: string) => ({
  name,
  text: readFileSync(join(__dirname, '../../domain/import/fixtures', name), 'utf8'),
});

let db: WorkoutDatabase;
let n = 0;
beforeEach(async () => {
  db = new WorkoutDatabase(`import-${++n}`, { syncEnabled: true });
  await db.open();
  await ensureSystemExercises(db);
});
afterEach(async () => {
  await db.delete();
});

async function importHevy(namespace = 'user-a') {
  const log = readExport([fixture('hevy-workouts.csv'), fixture('hevy-measurements.csv')], {
    strongUnit: 'kg',
  });
  const plan = planImport(log, await db.exercises.toArray());
  const choices: Record<string, ExerciseChoice> = Object.fromEntries(
    plan.exercises.map((e) => [e.name, e.choice]),
  );
  return { log, plan, choices, result: await applyImport(db, log, choices, namespace) };
}

describe('applyImport', () => {
  it('saves workouts, sets, custom exercises and body data as synced user records', async () => {
    const { result } = await importHevy();
    expect(result).toMatchObject({
      workoutsAdded: 2,
      workoutsSkipped: 0,
      setsAdded: 13,
      bodyWeightsAdded: 2,
      measurementsAdded: 1,
      dropped: 0,
    });
    // Single-arm pushdown and Kelso shrugs (seat note) have no library match; the dumbbell
    // pullover joined the library in November 2026.
    expect(result.exercisesCreated).toBe(2);

    const workouts = await db.workouts.toArray();
    expect(workouts.every((w) => w.origin === 'user' && w.status === 'completed')).toBe(true);
    const sets = await db.sets.toArray();
    expect(sets.every((s) => s.completedAt !== null)).toBe(true);
    // RPE 8 becomes RIR 2, so hard-set counts work on imported training too.
    expect(sets.find((s) => s.rpe === 8)!.rir).toBe(2);
    const custom = (await db.exercises.toArray()).filter((e) => e.isCustom);
    expect(custom.map((e) => e.name).sort()).toEqual([
      'KELSO SHRUGS (seat full down)',
      'Single Arm Triceps Pushdown (Cable)',
    ]);
    // Everything is queued to sync to the account.
    const queued = await db.outbox.count();
    expect(queued).toBe(2 + 10 + 13 + 2 + 2 + 1);
  });

  it('feeds the same analytics as training logged in the app', async () => {
    await importHevy();
    const exercises = await db.exercises.toArray();
    const sessions = buildSessions({
      profile: null,
      exercises,
      routines: [],
      routineDays: [],
      routineExercises: [],
      workouts: await db.workouts.toArray(),
      workoutExercises: await db.workoutExercises.toArray(),
      sets: await db.sets.toArray(),
      bodyWeights: [],
      measurements: [],
      goals: [],
    });
    expect(sessions).toHaveLength(2);
    const bench = exercises.find((e) => e.name === 'Barbell bench press')!;
    const upper = sessions.find((s) => s.workout.name === 'Upper A')!;
    expect(upper.exercises.some((e) => e.exercise?.id === bench.id)).toBe(true);
  });

  it('adds nothing when the same export is imported again, even after a deletion', async () => {
    await importHevy();
    const first = await db.workouts.toArray();
    await db.workouts.update(first[0]!.id, { deletedAt: new Date().toISOString() });
    const { result } = await importHevy();
    expect(result).toMatchObject({
      workoutsAdded: 0,
      workoutsSkipped: 2,
      setsAdded: 0,
      exercisesCreated: 0,
      bodyWeightsAdded: 0,
      measurementsAdded: 0,
    });
    expect(await db.workouts.count()).toBe(2);
    // The deleted one stays deleted.
    expect((await db.workouts.get(first[0]!.id))!.deletedAt).not.toBeNull();
  });

  it('keeps ids apart between accounts, so the server never sees a clash', async () => {
    await importHevy('user-a');
    const a = (await db.workouts.toArray()).map((w) => w.id);
    const other = new WorkoutDatabase(`import-other-${n}`, { syncEnabled: true });
    await other.open();
    await ensureSystemExercises(other);
    const log = readExport([fixture('hevy-workouts.csv')], { strongUnit: 'kg' });
    const plan = planImport(log, await other.exercises.toArray());
    await applyImport(
      other,
      log,
      Object.fromEntries(plan.exercises.map((e) => [e.name, e.choice])),
      'user-b',
    );
    const b = (await other.workouts.toArray()).map((w) => w.id);
    expect(b.some((id) => a.includes(id))).toBe(false);
    await other.delete();
  });

  it('follows the person’s choices, and leaves out impossible values', async () => {
    const log = readExport([fixture('hevy-workouts.csv')], { strongUnit: 'kg' });
    log.workouts[1]!.exercises[0]!.sets[1]!.weightKg = 2000;
    const plan = planImport(log, await db.exercises.toArray());
    const legPress = (await db.exercises.toArray()).find((e) => e.name === 'Hack squat')!;
    const choices: Record<string, ExerciseChoice> = Object.fromEntries(
      plan.exercises.map((e) => [e.name, e.choice]),
    );
    choices['Leg Press (Machine)'] = { kind: 'existing', exerciseId: legPress.id };
    const result = await applyImport(db, log, choices, 'user-a');
    expect(result.dropped).toBe(1);
    expect(result.setsAdded).toBe(12);
    const we = (await db.workoutExercises.toArray()).find((e) => e.exerciseId === legPress.id);
    expect(we?.exerciseName).toBe('Hack squat');
  });
});

describe('the routine from recent workouts', () => {
  it('is created active, with its days and slots, and the workouts linked to their days', async () => {
    const log = readExport([fixture('hevy-workouts.csv')], { strongUnit: 'kg' });
    const plan = planImport(log, await db.exercises.toArray());
    const choices = Object.fromEntries(plan.exercises.map((e) => [e.name, e.choice]));
    const result = await applyImport(db, log, choices, 'user-a', { routine: plan.routine });
    expect(result.routine).toMatchObject({ name: 'My Hevy routine', days: 2, active: true });

    const routine = (await db.routines.toArray())[0]!;
    expect(routine).toMatchObject({
      isActive: true,
      description: 'Imported from Hevy',
      origin: 'user',
    });
    const days = (await db.routineDays.toArray()).sort((a, b) => a.order - b.order);
    expect(days.map((d) => d.name)).toEqual(['Lower B', 'Upper A']);
    const slots = await db.routineExercises.toArray();
    expect(slots).toHaveLength(10);
    const bench = (await db.exercises.toArray()).find((e) => e.name === 'Barbell bench press')!;
    expect(slots.find((s) => s.exerciseId === bench.id)).toMatchObject({
      targetSets: 2,
      repMin: 7,
      repMax: 8,
      targetRir: 2,
    });
    // The imported workouts belong to their days, as if they had been logged here.
    const upper = (await db.workouts.toArray()).find((w) => w.name === 'Upper A')!;
    expect(upper.routineDayId).toBe(days[1]!.id);
    expect(upper.routineId).toBe(routine.id);
  });

  it('is not made twice, and does not replace a routine the person already uses', async () => {
    await db.routines.add({
      id: '22222222-2222-4222-8222-222222222222',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deletedAt: null,
      origin: 'user',
      name: 'Mine',
      description: null,
      isActive: true,
    });
    const log = readExport([fixture('hevy-workouts.csv')], { strongUnit: 'kg' });
    const plan = planImport(log, await db.exercises.toArray());
    const choices = Object.fromEntries(plan.exercises.map((e) => [e.name, e.choice]));
    const first = await applyImport(db, log, choices, 'user-a', { routine: plan.routine });
    expect(first.routine).toMatchObject({ active: false });
    const again = await applyImport(db, log, choices, 'user-a', { routine: plan.routine });
    expect(again.routine).toBeNull();
    expect(await db.routines.count()).toBe(2);
  });
});

describe('import from another app (December 2026)', () => {
  async function importFitbod() {
    const { parseCsvRows } = await import('@/domain/import/csv');
    const { readGenericRows, readGenericWorkouts } = await import('@/domain/import/generic');
    const file = readGenericRows(parseCsvRows(fixture('fitbod.csv').text));
    const log = readGenericWorkouts(file, { unit: 'kg', appName: 'Fitbod' });
    const plan = planImport(log, await db.exercises.toArray());
    const choices: Record<string, ExerciseChoice> = Object.fromEntries(
      plan.exercises.map((x) => [x.name, x.choice]),
    );
    return applyImport(db, log, choices, 'user-a', { routine: plan.routine });
  }

  it('saves the workouts once, however many times the file is imported', async () => {
    const first = await importFitbod();
    expect(first.workoutsAdded).toBe(3);
    const again = await importFitbod();
    expect(again.workoutsAdded).toBe(0);
    expect(await db.workouts.count()).toBe(3);
    const sets = await db.sets.toArray();
    expect(sets.filter((s) => s.setType === 'warmup')).toHaveLength(1);
  });

  it('names the rebuilt routine after the app, so setup skips its own routine step', async () => {
    await importFitbod();
    const routines = await db.routines.toArray();
    for (const r of routines) expect(r.description).toBe('Imported from Fitbod');
  });
});
