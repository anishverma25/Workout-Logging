import type { WorkoutDatabase } from '@/data/db';
import { addBodyWeight } from '@/data/repositories/bodyweight';
import { addGoal } from '@/data/repositories/goals';
import { addMeasurement } from '@/data/repositories/measurements';
import { saveProfile, saveTargetSettings, type ProfileInput } from '@/data/repositories/profile';
import {
  createBlankRoutine,
  createRoutineFromTemplate,
  setActiveRoutine,
} from '@/data/repositories/routines';
import { intakeOutcome } from '@/domain/analytics/goalPlan';
import type { Profile } from '@/domain/models/schemas';
import type { WeightUnit } from '@/lib/units';
import { toDateKey } from '@/lib/dates';
import type { DietType, OwnTargets, Plan } from '@/features/setup/plan';

/** Everything a finished plan writes into the account. */
export interface PlanToSave {
  profile: {
    displayName: string;
    birthDate: string;
    sex: Profile['sex'];
    heightCm: number | null;
    trainingDays: number | null;
    sessionMinutes: number | null;
    equipment: Profile['equipment'];
    dailyActivity: Profile['dailyActivity'];
    dietType: DietType | null;
  };
  plan: Plan;
  own: OwnTargets;
  /** Body weight typed today, in the person's unit, or null. */
  weight: number | null;
  weightUnit: WeightUnit;
  waistCm: number | null;
  bodyFatPct: number | null;
  /** The routine: from the recommended template, a blank one to fill in, or none. */
  routine: 'template' | 'blank' | 'none';
  /** Extra profile fields onboarding keeps (motivation, reminders...). Setup leaves it out. */
  extra?: Omit<Partial<ProfileInput>, 'displayName' | 'birthDate'>;
}

/** The parts of a save, in order; each is done at most once when a `done` list is kept. */
export const PLAN_STEPS = ['profile', 'measurement', 'targets', 'weight', 'routine'] as const;
export type PlanStep = (typeof PLAN_STEPS)[number];

export interface ApplyOptions {
  /** Steps already done by an earlier, interrupted run: skipped. */
  done?: ReadonlySet<PlanStep>;
  /** Called after each step succeeds, so an interrupted run can carry on. */
  onStep?: (step: PlanStep) => void;
  now?: Date;
}

/**
 * Saves a plan into the account the same way first setup always has: the profile, any tape or
 * scan reading, the targets and body weight goal for a target weight, today's weight and the
 * routine. Each write goes through the usual repositories, so sync and the outbox are unchanged.
 */
export async function applyPlan(
  db: WorkoutDatabase,
  input: PlanToSave,
  options: ApplyOptions = {},
): Promise<{ routineId: string | null }> {
  const now = options.now ?? new Date();
  const today = toDateKey(now);
  const done = options.done ?? new Set<PlanStep>();
  const step = async (name: PlanStep, run: () => Promise<void>) => {
    if (done.has(name)) return;
    await run();
    options.onStep?.(name);
  };
  const { plan, own, profile } = input;
  let routineId: string | null = null;

  await step('profile', async () => {
    await saveProfile(
      db,
      {
        displayName: profile.displayName,
        birthDate: profile.birthDate || null,
        goal: plan.goal,
        experience: plan.experience,
        sex: profile.sex,
        heightCm: profile.heightCm,
        trainingDays: profile.trainingDays,
        sessionMinutes: profile.sessionMinutes,
        equipment: profile.equipment,
        dailyActivity: profile.dailyActivity,
        ...(profile.dietType ? { dietType: profile.dietType } : {}),
        ...(input.extra ?? {}),
      },
      now,
    );
  });

  await step('measurement', async () => {
    if (input.waistCm !== null || input.bodyFatPct !== null) {
      await addMeasurement(db, {
        date: today,
        unit: 'cm',
        values: { waistCm: input.waistCm },
        bodyFatPct: input.bodyFatPct,
        note: null,
      }).catch(() => undefined);
    }
  });

  await step('targets', async () => {
    const { targetInput, goalPlan } = plan;
    if (!targetInput || !goalPlan) return;
    const kcal = own.kcal ?? goalPlan.kcal;
    const proteinG = own.proteinG ?? goalPlan.proteinG;
    // Their targets follow the plan for the target weight, not the general goal estimate.
    await saveTargetSettings(db, {
      targetMode: 'own',
      calorieTarget: kcal,
      proteinTargetG: proteinG,
    });
    if (goalPlan.direction !== 'hold') {
      const outcome = intakeOutcome({ ...targetInput, kcal, proteinG });
      await addGoal(db, {
        kind: 'body_weight',
        exerciseId: null,
        targetValue: targetInput.targetKg,
        startValue: targetInput.weightKg,
        targetDate: outcome.date,
      }).catch(() => undefined);
    }
  });

  await step('weight', async () => {
    if (input.weight !== null) {
      await addBodyWeight(
        db,
        {
          weight: input.weight,
          unit: input.weightUnit,
          date: today,
          note: null,
        },
        now,
      );
    }
  });

  await step('routine', async () => {
    if (input.routine === 'blank') {
      const routine = await createBlankRoutine(db, profile.trainingDays ?? 3);
      await setActiveRoutine(db, routine.id);
      routineId = routine.id;
    } else if (input.routine === 'template' && plan.templateKey) {
      const routine = await createRoutineFromTemplate(db, plan.templateKey, undefined, {
        goal: plan.goal,
        experience: plan.experience,
        equipment: profile.equipment ?? null,
        sessionMinutes: profile.sessionMinutes,
      });
      await setActiveRoutine(db, routine.id);
      routineId = routine.id;
    }
  });

  return { routineId };
}
