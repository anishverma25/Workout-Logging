import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDaysKey, daysByDate, type Period, type Prediction } from '@/domain/cycle/cycles';
import type { CycleEntry } from '@/domain/models/schemas';
import { cn } from '@/lib/cn';

const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const WEEKDAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const monthKey = (key: string) => key.slice(0, 7);
const firstOf = (month: string) => `${month}-01`;
function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * A month of her cycle: period days filled, the predicted window outlined (never one exact
 * date), days with symptoms marked with a dot, today ringed. Tapping a day up to today opens it.
 */
export function CalendarCard({
  entries,
  periods,
  prediction,
  today,
  onPick,
}: {
  entries: CycleEntry[];
  periods: Period[];
  prediction: Prediction;
  today: string;
  onPick: (date: string) => void;
}) {
  const [month, setMonth] = useState(monthKey(today));
  const days = useMemo(() => daysByDate(entries), [entries]);
  const inPeriod = (key: string) =>
    periods.some((p) => p.start <= key && (p.end ?? today) >= key && key <= today);
  const predicted = (key: string) =>
    prediction.kind === 'window' &&
    !prediction.passed &&
    key >= prediction.from &&
    key <= prediction.to;

  // Monday-first grid with leading blanks.
  const first = firstOf(month);
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let k = first; monthKey(k) === month; k = addDaysKey(k, 1)) cells.push(k);

  return (
    <div className="rounded-card bg-surface px-3 pt-3 pb-4" data-cycle-calendar={month}>
      <div className="mb-2 flex items-center justify-between px-1">
        <button
          type="button"
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
          className="pressable tap-target inline-flex size-10 items-center justify-center rounded-full text-text-1"
          aria-label="Previous month"
        >
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <p className="type-headline text-text-1" aria-live="polite">
          {MONTH.format(new Date(`${first}T12:00:00Z`))}
        </p>
        <button
          type="button"
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
          className="pressable tap-target inline-flex size-10 items-center justify-center rounded-full text-text-1"
          aria-label="Next month"
        >
          <ChevronRight className="size-5" aria-hidden />
        </button>
      </div>
      <div
        className="grid grid-cols-7 gap-y-1 text-center"
        role="group"
        aria-label="Cycle calendar"
      >
        {WEEKDAY.map((w, i) => (
          <span key={i} className="type-caption py-1 text-text-3" aria-hidden>
            {w}
          </span>
        ))}
        {cells.map((key, i) => {
          if (!key) return <span key={`b${i}`} />;
          const d = days.get(key);
          const period = inPeriod(key);
          const window = !period && predicted(key);
          const symptom = !!d && (d.overall === 'mild' || d.overall === 'strong');
          const future = key > today;
          const isToday = key === today;
          const label = [
            key,
            period ? 'period day' : null,
            window ? 'in the predicted window' : null,
            symptom ? 'symptoms logged' : null,
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <span key={key} className="flex justify-center">
              <button
                type="button"
                disabled={future}
                onClick={() => onPick(key)}
                aria-label={label}
                data-day={key}
                data-period={period || undefined}
                data-window={window || undefined}
                className={cn(
                  'relative flex size-10 items-center justify-center rounded-full tabular transition-colors',
                  'type-subhead',
                  period && 'bg-lime font-semibold text-on-lime',
                  window && 'border-[1.5px] border-dashed border-lime text-text-1',
                  !period && !window && 'text-text-1',
                  future && !window && 'text-text-3',
                  isToday && !period && 'ring-[1.5px] ring-text-1',
                  !future && 'pressable',
                )}
              >
                {Number(key.slice(8))}
                {symptom ? (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute bottom-1 size-1 rounded-full',
                      period ? 'bg-on-lime' : 'bg-lime',
                    )}
                  />
                ) : null}
              </button>
            </span>
          );
        })}
      </div>
      <div className="type-caption mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-text-2">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-full bg-lime" /> Period
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-3 rounded-full border-[1.5px] border-dashed border-lime"
          />{' '}
          Predicted
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-1.5 rounded-full bg-lime" /> Symptoms
        </span>
      </div>
    </div>
  );
}
