import { healthBrand } from '@/app/healthBrand';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Dumbbell, Flame, Footprints, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/app/layout/PageHeader';
import {
  BottomSheet,
  CapsuleButton,
  Card,
  ErrorState,
  ListRow,
  Skeleton,
  TextButton,
} from '@/components/kit';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { useActivityData } from '@/data/hooks';
import { deleteActivity, restoreActivity } from '@/data/repositories/activity';
import { kindOf, workoutKcalOn } from '@/domain/activity/burn';
import type { ActivityLog } from '@/domain/models/schemas';
import { useNow } from '@/lib/useNow';
import { DayNav } from '../food/DayNav';
import { useDayParam } from '../food/useDayParam';
import { useFoodContext } from '../food/useFoodContext';
import { EvidenceLink } from '../science/EvidenceLink';
import { BurnSources } from './BurnSources';
import { CardioSheet } from './CardioSheet';
import { EstimateNote } from './EstimateNote';
import { HealthCard } from './HealthCard';
import { InfoButton } from './InfoButton';
import { StepsSheet } from './StepsSheet';
import { burnView } from './burnView';
import { useHealthDay } from './useHealthDay';

const n = (v: number) => Math.round(v).toLocaleString('en-GB');

/**
 * Activity: the day's steps and calories burned, big, with where each number came from one tap
 * away. Explanations sit behind (i) buttons. In the iPhone app Apple Health fills steps and
 * calories; on the website steps are typed in (a web app cannot read the step counter).
 */
export function ActivityPage() {
  const now = useNow();
  const ctx = useFoodContext(now);
  const activity = useActivityData();
  const { date, today, go, label } = useDayParam(now);
  // `?add=walk` (from the workout check-in's Light movement) opens a walk straight away.
  const [params, setParams] = useSearchParams();
  const walk = params.get('add') === 'walk';
  const [cardio, setCardio] = useState(walk);
  const [stepsOpen, setStepsOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const toast = useToast();

  const weightKg = ctx.snapshot?.weightKg ?? null;
  const heightCm = ctx.profile?.heightCm ?? null;
  const logs = useMemo(() => activity.data ?? [], [activity.data]);
  const day = useMemo(
    () =>
      logs.filter((l) => l.date === date).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [logs, date],
  );
  const sessions = day.filter((l) => l.kind === 'cardio');
  const steps = day.find((l) => l.kind === 'steps') ?? null;
  const weights = useMemo(
    () =>
      ctx.training ? workoutKcalOn(ctx.training, date) : { kcal: 0, sessions: 0, estimated: false },
    [ctx.training, date],
  );
  const health = useHealthDay(date);
  const burn = burnView({ logs, date, training: ctx.training, health: health.day });
  const fromHealth = burn.health;
  const healthSteps = fromHealth?.steps ?? null;
  const stepCount = healthSteps ?? steps?.steps ?? null;

  const remove = async (l: ActivityLog, name: string) => {
    await deleteActivity(db, [l.id]);
    toast(`Removed ${name}`, { label: 'Undo', onSelect: () => void restoreActivity(db, [l.id]) });
  };

  const loading = ctx.status === 'loading' || activity.status === 'loading';
  return (
    <>
      <PageHeader
        title="Activity"
        subtitle="Steps and calories burned"
        actions={
          <CapsuleButton
            tone="lime"
            icon={<Plus aria-hidden />}
            onClick={() => setCardio(true)}
            aria-label="Add cardio"
            data-add-cardio
          >
            Cardio
          </CapsuleButton>
        }
      />
      {loading ? <Skeleton height={256} radius="panel" /> : null}
      {ctx.status === 'error' || activity.status === 'error' ? (
        <ErrorState
          title="Activity could not load"
          message={ctx.error?.message}
          onRetry={() => window.location.reload()}
        />
      ) : null}
      {!loading && ctx.status === 'success' ? (
        <div className="flex max-w-3xl flex-col gap-4" data-activity-page>
          <DayNav label={label} onPrev={() => go(-1)} onNext={date < today ? () => go(1) : null} />

          {/* Steps first: the number people check most. */}
          <Card as="section" aria-labelledby="steps-title" data-steps-card>
            <div className="flex items-center gap-2">
              <Footprints className="size-5 text-text-2" aria-hidden />
              <h2 id="steps-title" className="type-headline flex-1 text-text-2">
                Steps
              </h2>
              {healthSteps === null ? (
                <CapsuleButton onClick={() => setStepsOpen(true)} data-add-steps>
                  {steps ? 'Change' : 'Add'}
                </CapsuleButton>
              ) : null}
              {health.offered ? null : (
                <InfoButton title="Steps" label="About steps" data-steps-info>
                  <p className="type-body text-text-2" data-pedometer-note>
                    Macrotrophy cannot count steps by itself. A web app cannot read your
                    phone&apos;s step counter reliably, and guessing from motion would give wrong
                    numbers. Type the count from Apple Health, Google Fit or your watch.
                  </p>
                </InfoButton>
              )}
            </div>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="type-stat tabular text-text-1" data-steps-count>
                {stepCount !== null ? n(stepCount) : '0'}
              </span>
              <span className="type-meta text-text-2">
                {healthSteps !== null
                  ? `from ${healthBrand().name}`
                  : steps
                    ? `${steps.kcalSource === 'estimated' ? '~' : ''}${n(steps.kcal)} kcal · ${steps.kcalSource === 'typed' ? 'Calories typed by you' : 'Calories estimated'}`
                    : 'none yet'}
              </span>
            </p>
            {steps && healthSteps === null ? (
              <p className="sr-only">{`${n(steps.steps ?? 0)} steps`}</p>
            ) : null}
          </Card>

          <Card as="section" aria-labelledby="burn-title" data-burn-summary>
            <div className="flex items-center gap-2">
              <Flame className="size-5 text-text-2" aria-hidden />
              <h2 id="burn-title" className="type-headline flex-1 text-text-2">
                Calories burned
              </h2>
              <InfoButton title="Calories burned" label="About calories burned" data-burn-info>
                <p className="type-body text-text-2">
                  Active calories are the ones above what your body burns at rest, so they add to
                  your daily target rather than replace it.
                </p>
                <EstimateNote />
                <EvidenceLink topic="activity-energy" about="how calories burned are estimated" />
              </InfoButton>
            </div>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="type-stat tabular text-text-1" data-burn-total>
                {burn.total > 0 && burn.estimated ? '~' : ''}
                {n(burn.total)}
              </span>
              <span className="type-meta text-text-2">kcal active</span>
            </p>
            {burn.total > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {burn.parts
                  .filter((p) => p.value > 0)
                  .map((p) => (
                    <span
                      key={p.label}
                      className="type-meta tabular rounded-full bg-surface-2 px-3 py-1 text-text-2"
                    >
                      {p.label} <span className="font-semibold text-text-1">{n(p.value)}</span>
                    </span>
                  ))}
                <TextButton small onClick={() => setSourcesOpen(true)} data-burn-sources-open>
                  Where from?
                </TextButton>
              </div>
            ) : (
              <p className="type-meta mt-1 text-text-2" data-burn-empty>
                Nothing yet for this day.
              </p>
            )}
          </Card>

          <Card as="section" aria-labelledby="cardio-title" data-cardio-card>
            <h2 id="cardio-title" className="type-headline text-text-2">
              Cardio
            </h2>
            {sessions.length ? (
              <ul className="mt-1 flex flex-col">
                {sessions.map((l) => {
                  const name = l.activity ? kindOf(l.activity).label : 'Cardio';
                  return (
                    <li key={l.id}>
                      <ListRow
                        title={name}
                        subtitle={[
                          `${l.minutes} min`,
                          l.speedKmh ? `${l.speedKmh} km/h` : null,
                          l.inclinePct ? `${l.inclinePct}% incline` : null,
                          l.watts ? `${l.watts} W` : null,
                          l.distanceKm ? `${l.distanceKm} km` : null,
                          l.kcalSource === 'typed' ? 'typed by you' : 'estimated',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        value={
                          <span className="flex items-center gap-2">
                            <span className="type-headline tabular text-text-1">
                              {l.kcalSource === 'estimated' ? '~' : ''}
                              {n(l.kcal)} kcal
                            </span>
                            <button
                              type="button"
                              aria-label={`Delete ${name}`}
                              className="pressable tap-target inline-flex size-9 items-center justify-center rounded-full text-text-2"
                              onClick={(e) => {
                                e.stopPropagation();
                                void remove(l, name);
                              }}
                            >
                              <Trash2 className="size-4" aria-hidden />
                            </button>
                          </span>
                        }
                        className="px-1"
                      />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="type-meta mt-1 text-text-2">None on this day.</p>
            )}
          </Card>

          <Card as="section" aria-labelledby="weights-title" data-weights-card>
            <h2 id="weights-title" className="type-headline text-text-2">
              Weight training
            </h2>
            {weights.sessions ? (
              <ListRow
                title={`${weights.sessions} ${weights.sessions === 1 ? 'workout' : 'workouts'}`}
                subtitle="Open it in History to type your tracker's number"
                leading={<Dumbbell className="size-5 text-text-2" aria-hidden />}
                value={
                  <span className="type-headline tabular text-text-1">
                    {weights.estimated ? '~' : ''}
                    {n(weights.kcal)} kcal
                  </span>
                }
                to="/history"
                className="px-1"
              />
            ) : (
              <p className="type-meta mt-1 text-text-2">
                None on this day.{' '}
                <Link to="/workout" className="font-semibold text-text-1 underline">
                  Start a workout
                </Link>
              </p>
            )}
          </Card>

          <HealthCard state={health} />
        </div>
      ) : null}

      <BottomSheet
        open={sourcesOpen}
        onClose={() => setSourcesOpen(false)}
        title="Where these numbers come from"
      >
        {sourcesOpen ? (
          <BurnSources view={burn} workouts={weights} typedSteps={steps?.steps ?? null} />
        ) : null}
      </BottomSheet>
      <CardioSheet
        open={cardio}
        onClose={() => {
          setCardio(false);
          if (walk)
            setParams(
              (p) => {
                const next = new URLSearchParams(p);
                next.delete('add');
                return next;
              },
              { replace: true },
            );
        }}
        date={date}
        weightKg={weightKg}
        start={walk ? 'walk_outdoor' : undefined}
      />
      <StepsSheet
        open={stepsOpen}
        onClose={() => setStepsOpen(false)}
        date={date}
        weightKg={weightKg}
        heightCm={heightCm}
        current={
          steps?.steps
            ? { steps: steps.steps, kcal: steps.kcal, typed: steps.kcalSource === 'typed' }
            : null
        }
      />
    </>
  );
}
