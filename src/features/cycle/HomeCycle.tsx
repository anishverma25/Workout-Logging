import { Link, useNavigate } from 'react-router';
import { Droplet, X } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { logCycleDay } from '@/data/repositories/health';
import { methodRule } from '@/domain/cycle/context';
import { mayBeSpotting } from '@/domain/cycle/cycles';
import { daysByDate } from '@/domain/cycle/cycles';
import { answerFor, headsUpAnswers, headsUpToday } from '@/domain/cycle/headsUp';
import { dayLabel } from '@/domain/cycle/profile';
import { cn } from '@/lib/cn';
import { useStartWorkout } from '@/features/workout/StartWorkout';
import { bleedWord, windowText } from './copy';
import { useCycleProfile } from './useCycleProfile';
import { closeHomeCard, declineInvite, useCycle } from './useCycle';

/**
 * One slim line near the top of Home (plan section 6.4): the day of her period or the next
 * window, with one tap to log a start or an end. Hidden in discreet mode and when she has not
 * set it up, and for methods with nothing to predict or log.
 */
export function HomeCycleLine() {
  const cycle = useCycle();
  const toast = useToast();
  const profile = useCycleProfile();
  const start = useStartWorkout();
  if (cycle.loading || !cycle.on || cycle.discreet || !cycle.context) return null;
  // At most one line (plan section 8): her heads-up answer for today, else the heads-up, else
  // the usual period line.
  const answers = headsUpAnswers(daysByDate(cycle.entries));
  const todayPlan = headsUpToday(answers, cycle.today);
  if (todayPlan)
    return (
      <PlanLine
        text={
          todayPlan.kind === 'moved_here'
            ? `${todayPlan.name} is today: you moved it here`
            : todayPlan.kind === 'moved_away'
              ? `You moved ${todayPlan.name} to ${weekday(todayPlan.to)}`
              : `You planned ${todayPlan.name} lighter today`
        }
        detail={
          todayPlan.kind === 'lighter' ? 'Tap Answer in the workout to choose how.' : undefined
        }
        actions={
          todayPlan.kind === 'moved_here'
            ? [{ label: 'Start', primary: true, run: () => void start(todayPlan.routineDayId) }]
            : []
        }
      />
    );
  const heads = profile?.heads ?? null;
  if (heads && !answerFor(answers, heads)) {
    const save = async (choice: 'move' | 'lighter' | 'keep') => {
      await logCycleDay(db, cycle.today, {
        ...({
          headsUp: {
            date: heads.date,
            choice,
            routineDayId: heads.routineDayId,
            routineDayName: heads.routineDayName,
            moveTo: heads.moveTo,
          },
        } as object),
      });
      toast(
        choice === 'move'
          ? `${heads.routineDayName} moved to ${weekday(heads.moveTo!)}`
          : choice === 'lighter'
            ? 'Noted. The workout will offer the options that day.'
            : 'Keeping your plan',
      );
    };
    const hard =
      heads.hardDay >= 0
        ? `Your ${dayLabel(heads.hardDay)} is usually hard`
        : 'The day before your period is usually hard';
    return (
      <PlanLine
        text={`${hard}, and ${weekday(heads.date)} is ${heads.routineDayName}.`}
        actions={[
          ...(heads.moveTo
            ? [{ label: `Move to ${weekday(heads.moveTo)}`, run: () => void save('move') }]
            : []),
          { label: 'Lighter', run: () => void save('lighter') },
          { label: 'Keep it', run: () => void save('keep') },
        ]}
        headsUp
      />
    );
  }
  const ctx = cycle.context;
  if (methodRule(ctx.context).logs === 'symptoms') return null;
  const word = bleedWord(ctx.context);
  const p = cycle.prediction;
  const text = cycle.current
    ? `Day ${cycle.day} of your ${word.toLowerCase()}`
    : p.kind === 'window' && !p.passed
      ? `Next ${word.toLowerCase()} ${windowText(p.from, p.to)}`
      : `${word} started?`;
  const action = cycle.current
    ? (cycle.day ?? 0) >= 5
      ? { label: 'Ended today', run: { periodEnd: true } }
      : null
    : mayBeSpotting(cycle.periods, cycle.today)
      ? null
      : { label: 'Started today', run: { periodStart: true } };
  return (
    <div
      className="flex items-center gap-3 rounded-card bg-surface py-2.5 pr-2.5 pl-3"
      data-home-cycle
    >
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-lime-dim text-lime"
      >
        <Droplet className="size-4" />
      </span>
      <Link to="/cycle" className="type-subhead min-w-0 flex-1 truncate font-semibold text-text-1">
        {text}
      </Link>
      {action ? (
        <button
          type="button"
          data-home-cycle-action
          onClick={async () => {
            await logCycleDay(db, cycle.today, action.run);
            toast(`${word} ${action.run.periodStart ? 'started' : 'ended'} today`);
          }}
          className="pressable chrome type-subhead inline-flex h-8 shrink-0 items-center rounded-full bg-fill px-3 font-semibold text-text-1"
        >
          {action.label}
        </button>
      ) : null}
    </div>
  );
}

const weekday = (key: string) =>
  new Date(`${key}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'long' });

/** Her plan line: one sentence and up to three small buttons, never a second card. */
function PlanLine({
  text,
  detail,
  actions,
  headsUp = false,
}: {
  text: string;
  detail?: string;
  actions: { label: string; run: () => void; primary?: boolean }[];
  headsUp?: boolean;
}) {
  return (
    <div
      className="rounded-card bg-surface px-3 py-3"
      data-home-cycle
      data-home-heads-up={headsUp || undefined}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-symptom-strong-dim text-symptom-strong"
        >
          <Droplet className="size-4" />
        </span>
        <Link to="/cycle" className="min-w-0 flex-1 pt-1">
          <span className="type-subhead block font-semibold text-text-1">{text}</span>
          {detail ? <span className="type-meta mt-0.5 block text-text-2">{detail}</span> : null}
        </Link>
      </div>
      {actions.length ? (
        <div className="mt-2.5 flex flex-wrap gap-2 pl-11">
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={a.run}
              className={cn(
                'pressable chrome type-subhead inline-flex h-9 items-center rounded-full px-3.5 font-semibold',
                a.primary ? 'bg-lime text-on-lime' : 'bg-fill text-text-1',
              )}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * For women who joined before cycle and health existed: one card on Home, gone after "Not now"
 * or after setting it up (plan section 6.2).
 */
export function NewCycleCard() {
  const cycle = useCycle();
  const navigate = useNavigate();
  if (
    cycle.loading ||
    cycle.audience !== 'invite' ||
    cycle.context ||
    cycle.declined ||
    cycle.homeCardClosed
  )
    return null;
  return (
    <section
      className="relative overflow-hidden rounded-card bg-surface px-4 pt-4 pb-4"
      aria-labelledby="new-cycle-title"
      data-new-cycle-card
    >
      <button
        type="button"
        aria-label="Not now"
        onClick={() => {
          void closeHomeCard();
          void declineInvite();
        }}
        className="pressable absolute top-2 right-2 inline-flex size-10 items-center justify-center rounded-full text-text-2"
      >
        <X className="size-4" aria-hidden />
      </button>
      <p className="type-caption font-semibold text-lime">New</p>
      <h2 id="new-cycle-title" className="type-headline mt-0.5 pr-8 text-text-1">
        Cycle and health
      </h2>
      <p className="type-meta mt-1 text-text-2">
        Log your period privately. The app learns your own pattern and stops monthly water weight
        from cutting your calories.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => navigate('/cycle/setup?intro=1&next=/cycle')}
          className="pressable chrome type-subhead inline-flex h-9 items-center rounded-full bg-lime px-4 font-semibold text-on-lime"
          data-new-cycle-open
        >
          Have a look
        </button>
      </div>
    </section>
  );
}
