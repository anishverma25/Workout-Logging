import { healthBrand } from '@/app/healthBrand';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Flame, Footprints, Plus } from 'lucide-react';
import { BottomSheet, CapsuleButton, TextButton } from '@/components/kit';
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

const tile =
  'flex size-[1.875rem] shrink-0 items-center justify-center rounded-[0.5rem] bg-fill text-text-1';

/**
 * Today's steps and calories burned on Home, as two rows of the numbers card: each number big,
 * one action beside it, and "Where from?" under the calories (Apple Health, your workouts, and
 * what was left out so nothing counts twice). The full day is on Activity.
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
  const healthSteps = burn.health?.steps ?? null;
  const stepCount = healthSteps ?? typedSteps?.steps ?? null;
  const weightKg = ctx.snapshot?.weightKg ?? null;
  const tilde = burn.total > 0 && burn.estimated ? '~' : '';
  const net = eatenKcal - burn.total;

  return (
    <div data-activity-card>
      <div className="flex items-center gap-3 py-3" data-home-steps>
        <Link to="/activity" className="pressable chrome flex min-w-0 flex-1 items-center gap-3">
          <span className={tile}>
            <Footprints className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="type-headline block text-text-1">
              <span className="type-metric-sm tabular" data-activity-steps>
                {n(stepCount ?? 0)}
              </span>{' '}
              <span className="font-normal text-text-2">steps</span>
            </span>
            <span className="type-subhead block truncate text-text-2">
              {healthSteps !== null
                ? `From ${healthBrand().name}`
                : typedSteps
                  ? 'Typed by you'
                  : health.offered && !health.connected
                    ? `Connect ${healthBrand().name} on Activity`
                    : 'None yet today'}
            </span>
          </span>
        </Link>
        {healthSteps === null ? (
          <CapsuleButton
            icon={<Footprints aria-hidden />}
            onClick={() => setStepsOpen(true)}
            aria-label={typedSteps?.steps ? 'Edit steps' : 'Add steps'}
            data-home-add-steps
          >
            Steps
          </CapsuleButton>
        ) : null}
      </div>

      <section
        aria-labelledby="activity-card-title"
        className="border-t-[0.5px] border-divider py-3"
        data-home-burned
      >
        <div className="flex items-center gap-3">
          <Link to="/activity" className="pressable chrome flex min-w-0 flex-1 items-center gap-3">
            <span className={tile}>
              <Flame className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <h3 id="activity-card-title" className="type-headline text-text-1">
                <span className="type-metric-sm tabular" data-activity-burned>
                  {tilde}
                  {n(burn.total)}
                </span>{' '}
                <span className="font-normal text-text-2">kcal burned</span>
              </h3>
              <span className="type-subhead block truncate text-text-2">
                net{' '}
                <span className="tabular" data-activity-net>
                  {net < 0 ? '−' : ''}
                  {n(Math.abs(net))}
                </span>{' '}
                kcal
              </span>
            </span>
          </Link>
          <CapsuleButton
            icon={<Plus aria-hidden />}
            onClick={() => setCardio(true)}
            aria-label="Add cardio"
            data-home-add-cardio
          >
            Cardio
          </CapsuleButton>
        </div>
        {burn.total > 0 ? (
          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 pl-[2.625rem]">
            {burn.health ? null : (
              <span className="type-caption text-text-2" data-estimate-note>
                Estimated, can be wrong
              </span>
            )}
            <TextButton small onClick={() => setSourcesOpen(true)} data-burn-sources-open>
              Where from?
            </TextButton>
          </div>
        ) : null}
      </section>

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
    </div>
  );
}
