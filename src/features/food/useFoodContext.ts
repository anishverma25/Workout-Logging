import { useMemo, useSyncExternalStore } from 'react';
import { useSharedFoods } from '@/app/sharedFoods';
import { useFoodData, useTrainingData, type QueryState } from '@/data/hooks';
import { useCycleTrend } from '../cycle/useCycleTrend';
import { customToFood, FOODS } from '@/data/library/foods';
import { moreFoodsStore } from '@/data/library/moreFoods';
import { bodySnapshot } from '@/domain/analytics/body';
import { buildSessions, isAlive, type TrainingData } from '@/domain/analytics/sessions';
import { loggedDaysPerWeek } from '@/domain/analytics/week';
import type { Food } from '@/domain/nutrition/calc';
import { dailyTargets } from '@/domain/nutrition/targets';
import { dayTotals, nutritionSummary, realMaintenance } from '@/domain/nutrition/analysis';
import type { Meal } from '@/domain/nutrition/types';
import { ageFromBirthDate, toDateKey } from '@/lib/dates';

/** The meal that fits the time of day: breakfast to 11, lunch to 4, snacks to 7, then dinner. */
export function mealForHour(hour: number): Meal {
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour < 19) return 'snacks';
  return 'dinner';
}

export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  snacks: 'Snacks',
  dinner: 'Dinner',
};

/**
 * Everything the food screens share: the library with the person's own foods, their logs,
 * their targets (their own, else calculated from their body and training), diet and katori.
 */
export function useFoodContext(now: Date) {
  return useFoodContextFrom(now, useTrainingData());
}

/** The same, for screens that already read the training data. */
export function useFoodContextFrom(now: Date, training: QueryState<TrainingData>) {
  const food = useFoodData();
  const data = training.data;
  const profile = data?.profile ?? null;

  // Recomputed once a day, not every minute.
  const day = toDateKey(now);
  // Pregnancy and the under-fueling stop hold the target at maintenance; her own pre-period
  // weigh-ins are left out of the trend (plan 8.7, 8.9 and 9.3).
  const trend = useCycleTrend(data?.bodyWeights, day);
  const noDeficit = trend.noDeficit;
  const trendWeights = trend.weights;
  const snapshot = useMemo(() => {
    if (!data) return null;
    const at = new Date(`${day}T12:00:00`);
    return bodySnapshot({
      profile,
      age: profile?.birthDate ? ageFromBirthDate(profile.birthDate, at) : null,
      bodyWeights: trendWeights,
      measurements: data.measurements,
      loggedDaysPerWeek: loggedDaysPerWeek(buildSessions(data), at),
      now: at,
      noDeficit,
    });
  }, [data, profile, day, noDeficit, trendWeights]);

  const more = useSyncExternalStore(moreFoodsStore.subscribe, moreFoodsStore.get);
  const shared = useSharedFoods();
  const foods = useMemo<Food[]>(
    () => [...(food.data?.customFoods ?? []).map(customToFood), ...FOODS, ...shared, ...more],
    [food.data?.customFoods, shared, more],
  );
  const foodById = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const trainingDates = useMemo(
    () =>
      new Set(
        (data?.workouts ?? [])
          .filter((w) => isAlive(w) && w.status === 'completed')
          .map((w) => toDateKey(new Date(w.startedAt))),
      ),
    [data?.workouts],
  );

  return {
    status:
      food.status === 'error' || training.status === 'error'
        ? ('error' as const)
        : food.status === 'success' && training.status === 'success'
          ? ('success' as const)
          : ('loading' as const),
    error: food.error ?? training.error,
    logs: food.data?.logs ?? [],
    customFoods: food.data?.customFoods ?? [],
    foods,
    foodById,
    profile,
    snapshot,
    targets: dailyTargets(profile, snapshot?.energy ?? null, snapshot?.weightKg ?? null),
    diet: profile?.dietType ?? null,
    katoriMl: profile?.katoriMl ?? null,
    trainingDates,
    training: data,
  };
}

export type FoodContext = ReturnType<typeof useFoodContext>;

/** What Macrotrophy AI is told about food, or null when nothing has been logged. */
export function nutritionBrief(ctx: FoodContext, now: Date, days = 14) {
  if (ctx.status !== 'success' || ctx.logs.length === 0) return null;
  return {
    summary: nutritionSummary({
      logs: ctx.logs,
      days,
      now,
      proteinTargetG: ctx.targets.proteinG,
      trainingDates: ctx.trainingDates,
    }),
    today: dayTotals(ctx.logs, toDateKey(now)),
    maintenance: ctx.snapshot
      ? realMaintenance({ logs: ctx.logs, trend: ctx.snapshot.trend, now })
      : null,
    targets: ctx.targets,
    diet: ctx.diet,
  };
}
