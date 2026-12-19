import { healthBrand } from '@/app/healthBrand';
import { dayBurn, ownWorkoutsOn, workoutKcalOn } from '@/domain/activity/burn';
import {
  healthBurn,
  healthHasDay,
  type HealthBurn,
  type HealthDay,
} from '@/domain/activity/health';
import type { TrainingData } from '@/domain/analytics/sessions';
import type { ActivityLog } from '@/domain/models/schemas';

export interface BurnView {
  total: number;
  estimated: boolean;
  parts: { label: string; value: number }[];
  /** Set when Apple Health has the day: its numbers, and what was left out to avoid counting twice. */
  health: HealthBurn | null;
}

/** The day's calories burned: from Apple Health when it has the day, else from Macrotrophy alone. */
export function burnView(input: {
  logs: ActivityLog[];
  date: string;
  training: TrainingData | null | undefined;
  health: HealthDay | null;
}): BurnView {
  const training = input.training ?? null;
  if (healthHasDay(input.health)) {
    const h = healthBurn({
      logs: input.logs,
      date: input.date,
      own: training ? ownWorkoutsOn(training, input.date) : [],
      health: input.health,
    });
    return {
      total: h.total,
      estimated: h.estimated,
      parts: [
        { label: healthBrand().name, value: h.healthKcal },
        { label: 'Weights', value: h.workoutKcal },
      ],
      health: h,
    };
  }
  const weights = training
    ? workoutKcalOn(training, input.date)
    : { kcal: 0, sessions: 0, estimated: false };
  const b = dayBurn({ logs: input.logs, date: input.date, workoutKcal: weights.kcal });
  return {
    total: b.total,
    estimated: b.estimated,
    parts: [
      { label: 'Weights', value: b.workoutKcal },
      { label: 'Cardio', value: b.cardioKcal },
      { label: 'Steps', value: b.stepsKcal },
    ],
    health: null,
  };
}
