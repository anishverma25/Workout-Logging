import { recommendProgram } from '@/data/library/programs';
import { energyPlan } from '@/domain/analytics/body';
import { intakeOutcome, targetPlan } from '@/domain/analytics/goalPlan';
import type { DailyActivity, Experience, Goal, GymAccess, Sex } from '@/domain/models/schemas';
import { ageFromBirthDate } from '@/lib/dates';
import { buildPlan, planNumbers, targetDate, type PlanAnswers } from './plan';

/** The plan exactly as setup computed it inline before it moved into buildPlan (Dec 2026). */
function oldSetupPlan(a: PlanAnswers) {
  const goal = a.goal ?? 'strength_hypertrophy';
  const experience = a.experience ?? 'beginner';
  const recommendation = a.trainingDays
    ? recommendProgram({ trainingDays: a.trainingDays, experience, goal })
    : null;
  const energy = energyPlan({
    noDeficit: a.pregnant,
    sex: a.sex,
    age: a.birthDate ? ageFromBirthDate(a.birthDate) : null,
    heightCm: a.heightCm,
    weightKg: a.weightKg,
    bodyFatPct: a.bodyFatPct,
    goal,
    dailyActivity: a.dailyActivity,
    plannedDays: a.trainingDays,
    loggedDaysPerWeek: null,
    sessionMinutes: a.sessionMinutes,
  });
  const targetInput =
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
          age: a.birthDate ? ageFromBirthDate(a.birthDate) : null,
          pregnant: a.pregnant,
        }
      : null;
  const goalPlan = targetInput ? targetPlan(targetInput) : null;
  return {
    goal,
    experience,
    recommendation,
    templateKey: recommendation?.template.key ?? null,
    energy,
    targetInput,
    goalPlan,
  };
}

const GOALS: (Goal | null)[] = [
  'hypertrophy',
  'strength',
  'strength_hypertrophy',
  'fat_loss',
  'recomposition',
  'general_fitness',
  null,
];
const LEVELS: (Experience | null)[] = ['beginner', 'intermediate', 'advanced', null];
const SEXES: (Sex | null)[] = ['male', 'female', 'unspecified', null];
const DAYS = [null, 2, 3, 4, 5, 6, 7];
const ACTIVITY: (DailyActivity | null)[] = ['sitting', 'mixed', 'on_feet', 'physical', null];
const EQUIPMENT: (GymAccess | null)[] = ['full_gym', 'dumbbells', 'home', null];
// Adult, under 18, no birth date.
const BIRTHS = ['1996-03-14', '2010-06-01', ''];
// Healthy, a BMI edge (target under 18.5), heavy, no weight.
const BODIES: { weightKg: number | null; targetKg: number | null; heightCm: number | null }[] = [
  { weightKg: 78, targetKg: 70, heightCm: 176 },
  { weightKg: 55, targetKg: 48, heightCm: 172 },
  { weightKg: 110, targetKg: 85, heightCm: 180 },
  { weightKg: 60, targetKg: 66, heightCm: 165 },
  { weightKg: 70, targetKg: null, heightCm: 170 },
  { weightKg: null, targetKg: 70, heightCm: 170 },
  { weightKg: 70, targetKg: 65, heightCm: null },
];

function* grid(): Generator<PlanAnswers> {
  let i = 0;
  for (const goal of GOALS)
    for (const experience of LEVELS)
      for (const sex of SEXES)
        for (const birthDate of BIRTHS)
          for (const body of BODIES) {
            i += 1;
            yield {
              goal,
              experience,
              sex,
              birthDate,
              ...body,
              trainingDays: DAYS[i % DAYS.length]!,
              sessionMinutes: i % 3 === 0 ? null : 45 + (i % 4) * 15,
              equipment: EQUIPMENT[i % EQUIPMENT.length]!,
              dailyActivity: ACTIVITY[i % ACTIVITY.length]!,
              bodyFatPct: i % 5 === 0 ? 18 : null,
              pregnant: sex === 'female' && i % 7 === 0,
              today: '2026-12-13',
            };
          }
}

describe('buildPlan', () => {
  it('gives exactly the plan setup always gave, for every kind of person', () => {
    let n = 0;
    for (const answers of grid()) {
      expect(buildPlan(answers)).toEqual(oldSetupPlan(answers));
      n += 1;
    }
    expect(n).toBeGreaterThan(2000);
  });

  it('never cuts calories for someone pregnant or under 18', () => {
    const base: PlanAnswers = {
      goal: 'fat_loss',
      experience: 'beginner',
      sex: 'female',
      birthDate: '1995-01-01',
      heightCm: 165,
      weightKg: 75,
      targetKg: 62,
      trainingDays: 3,
      sessionMinutes: 60,
      equipment: 'full_gym',
      dailyActivity: 'mixed',
      bodyFatPct: null,
      pregnant: true,
      today: '2026-12-13',
    };
    const pregnant = buildPlan(base);
    expect(pregnant.energy!.targetKcal).toBeGreaterThanOrEqual(pregnant.energy!.tdee - 50);
    expect(pregnant.goalPlan!.direction).toBe('hold');
    const teen = buildPlan({ ...base, pregnant: false, birthDate: '2011-05-05' });
    expect(teen.goalPlan!.direction).toBe('hold');
  });
});

describe('planNumbers and targetDate', () => {
  const answers: PlanAnswers = {
    goal: 'fat_loss',
    experience: 'intermediate',
    sex: 'male',
    birthDate: '1998-02-02',
    heightCm: 178,
    weightKg: 85,
    targetKg: 78,
    trainingDays: 4,
    sessionMinutes: 60,
    equipment: 'full_gym',
    dailyActivity: 'sitting',
    bodyFatPct: null,
    pregnant: false,
    today: '2026-12-13',
  };

  it('uses the target plan, then own numbers when typed', () => {
    const plan = buildPlan(answers);
    expect(planNumbers(plan)).toEqual({
      kcal: plan.goalPlan!.kcal,
      proteinG: plan.goalPlan!.proteinG,
    });
    expect(planNumbers(plan, { kcal: 2100, proteinG: null })).toEqual({
      kcal: 2100,
      proteinG: plan.goalPlan!.proteinG,
    });
    expect(targetDate(plan)).toBe(
      intakeOutcome({
        ...plan.targetInput!,
        kcal: plan.goalPlan!.kcal,
        proteinG: plan.goalPlan!.proteinG,
      }).date,
    );
  });

  it('falls back to the daily energy plan without a target weight', () => {
    const plan = buildPlan({ ...answers, targetKg: null });
    expect(plan.goalPlan).toBeNull();
    expect(planNumbers(plan).kcal).toBe(plan.energy!.targetKcal);
    expect(planNumbers(plan).proteinG).toBe(
      Math.round((plan.energy!.proteinG[0] + plan.energy!.proteinG[1]) / 2),
    );
    expect(targetDate(plan)).toBeNull();
  });
});
