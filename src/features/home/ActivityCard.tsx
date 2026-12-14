import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Flame, Footprints, Plus } from 'lucide-react';
import { BottomSheet, TextButton } from '@/components/kit';
import type { QueryState } from '@/data/hooks';
import { useActivityData } from '@/data/hooks';
import { workoutKcalOn } from '@/domain/activity/burn';
import type { TrainingData } from '@/domain/analytics/sessions';
import { toDateKey } from '@/lib/dates';
import { BurnSources } from '../activity/BurnSources';
import { CardioSheet } from '../activity/CardioSheet';
import { StepsSheet } from '../activity/StepsSheet';
import { burnView } from '../activity/burnView';
import { useHealthDay } from '../activity/useHealthDay';
import { useFoodContextFrom } from '../food/useFoodContext';

const n = (v: number) => Math.round(v).toLocaleString('en-GB');

/**
 * Today's activity inside the Home food card: calories burned (Apple Health plus Macrotrophy's
 * own workouts in the iPhone app, else weights, cardio and steps), the net against what was
 * eaten, the day's steps, and where each number came from. The full day is on Activity.
 */
export function ActivitySection({
  training,
  now,
  eatenKcal,
}: {
  training: QueryState<TrainingData>;
  now: Date;
  /** Calories eaten today, for the net line. */
  eatenKcal: number;
}) {
  const ctx = useFoodContextFrom(now, training);
  const activity = useActivityData();
  const [cardio, setCardio] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const today = toDateKey(now);
  const health = useHealthDay(today);
  const logs = useMemo(() => activity.data ?? [], [activity.data]);
  const weights = useMemo(
    () =>
      ctx.status === 'success' && ctx.training
        ? workoutKcalOn(ctx.training, today)
        : { kcal: 0, sessions: 0, estimated: false },
    [ctx.status, ctx.training, today],
  );
  if (ctx.status !== 'success' || activity.status !== 'success') return null;
  const burn = burnView({ logs, date: today, training: ctx.training, health: health.day });
  const typedSteps =
    logs.find((l) => l.deletedAt === null && l.date === today && l.kind === 'steps') ?? null;
  const stepCount = burn.health?.steps ?? typedSteps?.steps ?? null;
  const weightKg = ctx.snapshot?.weightKg ?? null;
  const tilde = burn.total > 0 && burn.estimated ? '~' : '';
  const any = burn.total > 0 || (stepCount ?? 0) > 0;
  // With Apple Health counting steps, typing them here would only be left out.
  const offerSteps = !burn.health || burn.health.steps === null;

  return (
    <section aria-labelledby="activity-card-title" className="py-3" data-activity-card>
      <div className="flex items-center gap-3">
        <Link to="/activity" className="pressable chrome flex min-w-0 flex-1 items-center gap-3">
          <span className="flex size-[1.875rem] shrink-0 items-center justify-center rounded-[0.5rem] bg-fill text-text-1">
            <Flame className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <h3 id="activity-card-title" className="type-headline text-text-1">
              {any ? (
                <>
                  <span className="type-metric-sm" data-activity-burned>
                    {tilde}
                    {n(burn.total)}
                  </span>{' '}
                  <span className="font-normal text-text-2">kcal burned</span>
                </>
              ) : (
                'Activity'
              )}
            </h3>
            <span className="type-subhead block truncate text-text-2">
              {any ? (
                <>
                  net{' '}
                  <span className="tabular" data-activity-net>
                    {eatenKcal - burn.total < 0 ? '−' : ''}
                    {n(Math.abs(eatenKcal - burn.total))}
                  </span>
                  {stepCount ? (
                    <>
                      {' · '}
                      <span className="tabular" data-activity-steps>
                        {n(stepCount)}
                      </span>{' '}
                      steps
                    </>
                  ) : null}
                </>
              ) : health.offered && !health.connected ? (
                'Connect Apple Health on Activity'
              ) : (
                'None today'
              )}
            </span>
          </span>
        </Link>
        {offerSteps ? (
          <button
            type="button"
            onClick={() => setStepsOpen(true)}
            className="pressable chrome tap-target type-subhead inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-fill px-3 font-semibold text-text-1"
            aria-label={typedSteps?.steps ? 'Edit steps' : 'Add steps'}
            data-home-add-steps
          >
            <Footprints className="size-4" aria-hidden />
            Steps
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setCardio(true)}
          className="pressable chrome tap-target type-subhead inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-fill px-3 font-semibold text-text-1"
          aria-label="Add cardio"
          data-home-add-cardio
        >
          <Plus className="size-4" aria-hidden />
          Cardio
        </button>
      </div>
      {burn.total > 0 ? (
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 pl-[2.625rem]">
          <p className="type-caption min-w-0 text-text-2" data-estimate-note>
            {burn.parts
              .filter((p) => p.value > 0)
              .map((p) => `${p.label} ${n(p.value)}`)
              .join(' · ')}
            {burn.health ? '' : '. Rough estimates, can be wrong.'}
          </p>
          <TextButton small onClick={() => setSourcesOpen(true)} data-burn-sources-open>
            Where from?
          </TextButton>
        </div>
      ) : null}
      <BottomSheet
        open={sourcesOpen}
        onClose={() => setSourcesOpen(false)}
        title="Where today's numbers come from"
      >
        {sourcesOpen ? (
          <BurnSources view={burn} workouts={weights} typedSteps={typedSteps?.steps ?? null} />
        ) : null}
      </BottomSheet>
      <CardioSheet
        open={cardio}
        onClose={() => setCardio(false)}
        date={today}
        weightKg={weightKg}
      />
      <StepsSheet
        open={stepsOpen}
        onClose={() => setStepsOpen(false)}
        date={today}
        weightKg={weightKg}
        heightCm={ctx.profile?.heightCm ?? null}
        current={
          typedSteps?.steps
            ? {
                steps: typedSteps.steps,
                kcal: typedSteps.kcal,
                typed: typedSteps.kcalSource === 'typed',
              }
            : null
        }
      />
    </section>
  );
}
