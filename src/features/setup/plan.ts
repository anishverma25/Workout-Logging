import { recommendProgram } from '@/data/library/programs';
import { energyPlan } from '@/domain/analytics/body';
import { intakeOutcome, targetPlan, type TargetInput } from '@/domain/analytics/goalPlan';
import type {
  DailyActivity,
  Experience,
  Goal,
  GymAccess,
  Profile,
  Sex,
} from '@/domain/models/schemas';
import { ageFromBirthDate } from '@/lib/dates';

/**
 * The answers a plan is made from. The same for the setup page (signed in) and onboarding (on
 * the phone before an account), so both give exactly the same plan.
 */
export interface PlanAnswers {
  goal: Goal | null;
  experience: Experience | null;
  trainingDays: number | null;
  sessionMinutes: number | null;
  equipment: GymAccess | null;
  sex: Sex | null;
  /** yyyy-mm-dd or ''. */
  birthDate: string;
  heightCm: number | null;
  /** Body weight in kg today (already converted from the person's unit), or null. */
  weightKg: number | null;
  /** The weight they want to reach, in kg, or null. */
  targetKg: number | null;
  dailyActivity: DailyActivity | null;
  bodyFatPct: number | null;
  /** Pregnant or breastfeeding: no deficit anywhere. */
  pregnant: boolean;
  /** yyyy-mm-dd, the day the plan is made. */
  today: string;
}

export type DietType = NonNullable<Profile['dietType']>;

export interface Plan {
  goal: Goal;
  experience: Experience;
  recommendation: ReturnType<typeof recommendProgram>;
  templateKey: string | null;
  energy: ReturnType<typeof energyPlan>;
  targetInput: TargetInput | null;
  goalPlan: ReturnType<typeof targetPlan> | null;
}

/** The plan for these answers: the programme, daily energy and, with a target weight, its plan. */
export function buildPlan(a: PlanAnswers): Plan {
  const goal = a.goal ?? 'strength_hypertrophy';
  const experience = a.experience ?? 'beginner';
  const recommendation = a.trainingDays
    ? recommendProgram({ trainingDays: a.trainingDays, experience, goal })
    : null;
  const age = a.birthDate ? ageFromBirthDate(a.birthDate) : null;
  const energy = energyPlan({
    noDeficit: a.pregnant,
    sex: a.sex,
    age,
    heightCm: a.heightCm,
    weightKg: a.weightKg,
    bodyFatPct: a.bodyFatPct,
    goal,
    dailyActivity: a.dailyActivity,
    plannedDays: a.trainingDays,
    loggedDaysPerWeek: null,
    sessionMinutes: a.sessionMinutes,
  });
  const targetInput: TargetInput | null =
    energy && a.weightKg && a.targetKg
      ? {
          weightKg: a.weightKg,
          targetKg: a.targetKg,
          goal,
          experience,
          maintenanceKcal: energy.tdee,
          bmrKcal: energy.bmr,
          today: a.today,
          heightCm: a.heightCm,
          age,
          pregnant: a.pregnant,
        }
      : null;
  return {
    goal,
    experience,
    recommendation,
    templateKey: recommendation?.template.key ?? null,
    energy,
    targetInput,
    goalPlan: targetInput ? targetPlan(targetInput) : null,
  };
}

export interface OwnTargets {
  kcal: number | null;
  proteinG: number | null;
}

/** Daily calories and protein the plan shows: own numbers win, then the target plan, then energy. */
export function planNumbers(
  plan: Plan,
  own: OwnTargets = { kcal: null, proteinG: null },
): { kcal: number | null; proteinG: number | null } {
  if (plan.goalPlan) {
    return {
      kcal: own.kcal ?? plan.goalPlan.kcal,
      proteinG: own.proteinG ?? plan.goalPlan.proteinG,
    };
  }
  return {
    kcal: plan.energy?.targetKcal ?? null,
    proteinG: plan.energy
      ? Math.round((plan.energy.proteinG[0] + plan.energy.proteinG[1]) / 2)
      : null,
  };
}

/** When the target weight is reached with these numbers, or null without a target plan. */
export function targetDate(plan: Plan, own: OwnTargets = { kcal: null, proteinG: null }) {
  if (!plan.targetInput || !plan.goalPlan) return null;
  return intakeOutcome({
    ...plan.targetInput,
    kcal: own.kcal ?? plan.goalPlan.kcal,
    proteinG: own.proteinG ?? plan.goalPlan.proteinG,
  }).date;
}
