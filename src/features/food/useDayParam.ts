import { useSearchParams } from 'react-router';
import { addDays, formatRelativeDay, toDateKey } from '@/lib/dates';

/** The day being looked at, from `?date=`; today when missing, at most tomorrow. */
export function useDayParam(now: Date, { ahead = 0 }: { ahead?: 0 | 1 } = {}) {
  const [params, setParams] = useSearchParams();
  const today = toDateKey(now);
  // Food can be planned for tomorrow (December 2026, `ahead: 1`); other pages stop at today.
  const tomorrow = toDateKey(addDays(now, 1));
  const last = ahead ? tomorrow : today;
  const requested = params.get('date');
  const date =
    requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested <= last ? requested : today;
  const go = (days: number) => {
    const next = toDateKey(addDays(new Date(`${date}T12:00:00`), days));
    setParams(next === today ? {} : { date: next }, { replace: true });
  };
  const label =
    date === today
      ? 'Today'
      : date === tomorrow
        ? 'Tomorrow'
        : formatRelativeDay(new Date(`${date}T12:00:00`), now);
  return { date, today, last, go, label, planned: date > today };
}
