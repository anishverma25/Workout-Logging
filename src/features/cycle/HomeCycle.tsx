import { Link, useNavigate } from 'react-router';
import { Droplet, X } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { logCycleDay } from '@/data/repositories/health';
import { methodRule } from '@/domain/cycle/context';
import { mayBeSpotting } from '@/domain/cycle/cycles';
import { bleedWord, windowText } from './copy';
import { closeHomeCard, declineInvite, useCycle } from './useCycle';

/**
 * One slim line near the top of Home (plan section 6.4): the day of her period or the next
 * window, with one tap to log a start or an end. Hidden in discreet mode and when she has not
 * set it up, and for methods with nothing to predict or log.
 */
export function HomeCycleLine() {
  const cycle = useCycle();
  const toast = useToast();
  if (cycle.loading || !cycle.on || cycle.discreet || !cycle.context) return null;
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
