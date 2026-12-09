import { useMemo } from 'react';
import { useAppFlags } from '@/app/flags';
import { useFoodData, useTrainingData } from '@/data/hooks';
import { activeRoutine, daysForRoutine, plannedDayOn } from '@/domain/analytics/schedule';
import { buildSessions, isAlive, isWorkingSet } from '@/domain/analytics/sessions';
import { estimateOneRepMax, supportsE1rm } from '@/domain/analytics/e1rm';
import { daysByDate, flowTotals, type Period } from '@/domain/cycle/cycles';
import { cycleState, type CycleState as RuleState } from '@/domain/cycle/flags';
import {
  appetiteWindow,
  headsUp,
  periodStrength,
  symptomMap,
  weightWindow,
  type AppetiteWindow,
  type HeadsUp,
  type LiftSession,
  type PeriodStrength,
  type SymptomMap,
  type WeightWindow,
} from '@/domain/cycle/profile';
import { addDays, toDateKey } from '@/lib/dates';
import { useCycle, type CycleState } from './useCycle';

/**
 * Her cycle profile from her own logs (plan section 9) and the rules of section 8.7, for the
 * cycle page, Home and Body. Pure maths in `domain/cycle`; this only gathers her data.
 */
export interface CycleProfile {
  cycle: CycleState;
  map: SymptomMap;
  weight: WeightWindow;
  appetite: AppetiteWindow;
  strength: PeriodStrength;
  rules: RuleState;
  heads: HeadsUp | null;
  /** Logged kcal per day, for the appetite rule on Food. */
  ready: boolean;
}

const EMPTY_WEIGHTS: { date: string; kg: number }[] = [];

export function useCycleProfile(): CycleProfile | null {
  const cycle = useCycle();
  const training = useTrainingData();
  const food = useFoodData();
  const flags = useAppFlags();
  return useMemo(() => {
    if (!cycle.on || !cycle.context) return null;
    const data = training.data;
    const today = cycle.today;
    const days = daysByDate(cycle.entries);
    const periods: Period[] = cycle.periods;
    const weighIns = data
      ? data.bodyWeights
          .filter(isAlive)
          .map((w) => ({ date: toDateKey(new Date(w.measuredAt)), kg: w.weightKg }))
      : EMPTY_WEIGHTS;
    const kcalByDate = new Map<string, number>();
    for (const l of food.data?.logs ?? [])
      if (l.deletedAt === null) kcalByDate.set(l.date, (kcalByDate.get(l.date) ?? 0) + l.kcal);

    const lifts: LiftSession[] = [];
    if (data)
      for (const s of buildSessions(data)) {
        const date = toDateKey(s.date);
        for (const ex of s.exercises) {
          if (!supportsE1rm(ex.exercise)) continue;
          let best = 0;
          for (const set of ex.sets.filter(isWorkingSet)) {
            const e = estimateOneRepMax(set.weightKg, set.reps, set.rir ?? null);
            if (e !== null && e > best) best = e;
          }
          if (best > 0) lifts.push({ date, liftId: ex.exercise!.id, e1rm: best });
        }
      }

    // Supporting signals for under-fueling: goal, weight pace, low intake on logged days.
    const recentKcal: number[] = [];
    for (let i = 0; i < 14; i++) {
      const k = kcalByDate.get(toDateKey(addDays(new Date(`${today}T12:00:00`), -i)));
      if (k !== undefined) recentKcal.push(k);
    }
    const mean = (from: number, to: number) => {
      const xs = weighIns.filter((w) => {
        const d = Math.round(
          (Date.parse(`${today}T12:00:00`) - Date.parse(`${w.date}T12:00:00`)) / 86_400_000,
        );
        return d >= from && d < to;
      });
      return xs.length >= 3 ? xs.reduce((a, w) => a + w.kg, 0) / xs.length : null;
    };
    const now = mean(0, 7);
    const before = mean(7, 14);
    const weeklyChange = now !== null && before !== null ? (now - before) / before : null;

    const map = symptomMap(days, periods, cycle.context);
    const rules = cycleState({
      today,
      ctx: cycle.context,
      days,
      periods,
      totals: periods.map((p) => flowTotals(cycle.entries, p, today)),
      deficitGoal: data?.profile?.goal === 'fat_loss',
      weeklyChange,
      recentKcal,
    });
    // The cycle_brain switch also turns off the stop that comes from her cycle profile.
    const safeRules: RuleState = flags.cycle_brain
      ? rules
      : { ...rules, noCut: rules.noCut === 'pregnant' ? 'pregnant' : null };

    const routineDays = data ? daysForRoutine(activeRoutine(data.routines), data.routineDays) : [];
    const heads =
      rules.urgent || cycle.discreet
        ? null
        : headsUp({
            prediction: cycle.prediction,
            hardDay: map.hardDay,
            today,
            plannedOn: (date) => {
              const d = plannedDayOn(new Date(`${date}T12:00:00`), routineDays);
              return d ? { id: d.id, name: d.name } : null;
            },
          });

    return {
      cycle,
      map,
      weight: weightWindow(periods, weighIns),
      appetite: appetiteWindow(periods, kcalByDate),
      strength: periodStrength(periods, lifts),
      rules: safeRules,
      heads,
      ready: training.status === 'success' && food.status === 'success',
    };
  }, [cycle, training.data, training.status, food.data, food.status, flags.cycle_brain]);
}
