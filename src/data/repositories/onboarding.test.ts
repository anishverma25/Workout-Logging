import { ensureSystemExercises, pickProfile } from './training';
import { WorkoutDatabase } from '../db';
import { buildPlan, type PlanAnswers } from '@/features/setup/plan';
import { applyPlan, type PlanStep, type PlanToSave } from './onboarding';

let db: WorkoutDatabase;
beforeEach(async () => {
  db = new WorkoutDatabase(`onboarding-${Math.random()}`, { syncEnabled: true });
  await db.open();
  await ensureSystemExercises(db);
});
afterEach(() => db.delete());

const answers: PlanAnswers = {
  goal: 'fat_loss',
  experience: 'beginner',
  sex: 'male',
  birthDate: '1999-04-04',
  heightCm: 177,
  weightKg: 84,
  targetKg: 76,
  trainingDays: 3,
  sessionMinutes: 60,
  equipment: 'full_gym',
  dailyActivity: 'mixed',
  bodyFatPct: 22,
  pregnant: false,
  today: '2026-12-13',
};

const input = (over: Partial<PlanToSave> = {}): PlanToSave => ({
  profile: {
    displayName: 'Arjun',
    birthDate: answers.birthDate,
    sex: answers.sex,
    heightCm: answers.heightCm,
    trainingDays: answers.trainingDays,
    sessionMinutes: answers.sessionMinutes,
    equipment: answers.equipment,
    dailyActivity: answers.dailyActivity,
    dietType: 'nonveg',
  },
  plan: buildPlan(answers),
  own: { kcal: null, proteinG: null },
  weight: 84,
  weightUnit: 'kg',
  waistCm: 88,
  bodyFatPct: 22,
  routine: 'template',
  ...over,
});

const alive = <T extends { deletedAt: string | null }>(rows: T[]) =>
  rows.filter((r) => r.deletedAt === null);

describe('applyPlan', () => {
  it('saves the profile, reading, targets, goal, weight and an active routine', async () => {
    const { routineId } = await applyPlan(db, input());
    const [profile] = alive(await db.profiles.toArray());
    expect(profile).toMatchObject({
      displayName: 'Arjun',
      goal: 'fat_loss',
      dietType: 'nonveg',
      targetMode: 'own',
      origin: 'user',
    });
    expect(profile!.calorieTarget).toBe(input().plan.goalPlan!.kcal);
    expect(alive(await db.bodyMeasurements.toArray())).toHaveLength(1);
    expect(alive(await db.goals.toArray())).toHaveLength(1);
    expect(alive(await db.bodyWeights.toArray())).toHaveLength(1);
    const routines = alive(await db.routines.toArray());
    expect(routines).toHaveLength(1);
    expect(routines[0]!.id).toBe(routineId);
    expect(routines[0]!.isActive).toBe(true);
    // Every write is queued to sync.
    expect(await db.outbox.count()).toBeGreaterThan(5);
  });

  it('carries on after an interruption without writing anything twice', async () => {
    const done = new Set<PlanStep>();
    // The first run stops after the weight (as if the app closed before the routine).
    let calls = 0;
    await expect(
      applyPlan(db, input(), {
        onStep: (s) => {
          done.add(s);
          calls += 1;
          if (s === 'weight') throw new Error('closed');
        },
      }),
    ).rejects.toThrow('closed');
    expect(calls).toBe(4);
    await applyPlan(db, input(), { done, onStep: (s) => done.add(s) });
    expect(alive(await db.profiles.toArray())).toHaveLength(1);
    expect(alive(await db.bodyMeasurements.toArray())).toHaveLength(1);
    expect(alive(await db.goals.toArray())).toHaveLength(1);
    expect(alive(await db.bodyWeights.toArray())).toHaveLength(1);
    expect(alive(await db.routines.toArray())).toHaveLength(1);
  });

  it('a second full run with every step done writes nothing', async () => {
    await applyPlan(db, input());
    const before = await db.outbox.count();
    const all = new Set<PlanStep>(['profile', 'measurement', 'targets', 'weight', 'routine']);
    const { routineId } = await applyPlan(db, input(), { done: all });
    expect(routineId).toBeNull();
    expect(await db.outbox.count()).toBe(before);
  });

  it('makes no routine for "later" and an empty one to fill in for "blank"', async () => {
    await applyPlan(db, input({ routine: 'none' }));
    expect(alive(await db.routines.toArray())).toHaveLength(0);
    const { routineId } = await applyPlan(db, input({ routine: 'blank' }));
    expect(alive(await db.routines.toArray()).map((r) => r.id)).toEqual([routineId]);
  });

  it('saves no targets or goal without a target weight', async () => {
    const plan = buildPlan({ ...answers, targetKg: null });
    await applyPlan(db, input({ plan, waistCm: null, bodyFatPct: null }));
    const [profile] = alive(await db.profiles.toArray());
    expect(profile!.targetMode ?? null).not.toBe('own');
    expect(alive(await db.goals.toArray())).toHaveLength(0);
    expect(alive(await db.bodyMeasurements.toArray())).toHaveLength(0);
  });
});
