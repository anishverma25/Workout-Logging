import { X } from 'lucide-react';
import { db } from '@/data/db';
import { useLiveData } from '@/data/hooks';
import { getMeta, setMeta } from '@/data/repositories/meta';
import { addDaysKey, daysBetween } from '@/domain/cycle/cycles';
import { weightLine, WINDOW_AFTER, WINDOW_BEFORE } from '@/domain/cycle/profile';
import { useCycleProfile } from './useCycleProfile';

const KEY = 'cycle.bodyNote.closed';

/**
 * Body (plan section 8.3): around her period, one line about weight. Her own number once her
 * window is known, else the general line. Once per period; hidden in discreet mode.
 */
export function BodyCycleNote() {
  const profile = useCycleProfile();
  const closed = useLiveData(() => getMeta<string>(db, KEY));
  if (!profile || profile.cycle.discreet || closed.status !== 'success') return null;
  const { cycle, weight } = profile;
  const today = cycle.today;
  const near = (start: string) => {
    const o = daysBetween(start, today);
    return o >= -WINDOW_BEFORE && o <= WINDOW_AFTER;
  };
  const p = cycle.prediction;
  const start =
    [...cycle.periods].reverse().find((x) => near(x.start))?.start ??
    (p.kind === 'window' && !p.passed && near(p.from) ? p.from : null);
  if (!start) return null;
  // Closed for this period (a predicted start a day or two off still counts as the same one).
  if (closed.data && Math.abs(daysBetween(closed.data, start)) <= 10) return null;
  const text = weight.established
    ? weightLine(weight)
    : 'Weight can move a little around your period. Your 7-day trend smooths this.';
  return (
    <div
      className="mb-4 flex items-start gap-3 rounded-card bg-surface py-3 pr-2 pl-4"
      data-body-cycle-note
    >
      <p className="type-subhead min-w-0 flex-1 pt-1 text-text-1">{text}</p>
      <button
        type="button"
        aria-label="Close"
        onClick={() => void setMeta(db, KEY, addDaysKey(start, 0))}
        className="pressable inline-flex size-9 shrink-0 items-center justify-center rounded-full text-text-3"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
