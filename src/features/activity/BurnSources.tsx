import { healthBrand } from '@/app/healthBrand';
import { Dumbbell, Footprints, HeartPulse, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import type { BurnView } from './burnView';

const n = (v: number) => Math.round(v).toLocaleString('en-GB');

/**
 * Where the day's numbers come from, line by line: Apple Health's measured calories and steps,
 * Macrotrophy's own workouts, and anything left out so nothing is counted twice. Shared by the
 * Home card's sheet and the Activity page.
 */
export function BurnSources({
  view,
  workouts,
  typedSteps,
}: {
  view: BurnView;
  /** Macrotrophy's weight sessions on the day. */
  workouts: { sessions: number; kcal: number; estimated: boolean };
  /** Steps typed in Macrotrophy for the day, if any. */
  typedSteps: number | null;
}) {
  const h = view.health;
  const name = healthBrand().name;
  const devices = healthBrand().devices;
  const rows: { icon: ReactNode; title: string; detail: string; value: string | null }[] = [];
  if (h) {
    rows.push({
      icon: <HeartPulse className="size-5" aria-hidden />,
      title: name,
      detail: `Active calories measured by ${devices}: walking, steps and any workout they recorded.`,
      value: `${n(h.healthKcal)} kcal`,
    });
    if (h.steps !== null)
      rows.push({
        icon: <Footprints className="size-5" aria-hidden />,
        title: 'Steps',
        detail: `From ${name}. Their calories are already inside the ${name} number.`,
        value: n(h.steps),
      });
  }
  if (workouts.sessions > 0) {
    const counted = h ? h.workoutKcal : workouts.kcal;
    rows.push({
      icon: <Dumbbell className="size-5" aria-hidden />,
      title: 'Your Macrotrophy workouts',
      detail:
        h && h.coveredWorkouts > 0
          ? h.coveredWorkouts === workouts.sessions
            ? `Your watch recorded these workouts too, so they are counted once, inside ${name}.`
            : `${h.coveredWorkouts} of them your watch recorded too, so those are counted once, inside ${name}.`
          : workouts.estimated
            ? 'Estimated from your workout time, how hard your sets were and your body weight.'
            : 'The number you typed from your tracker.',
      value: `${workouts.estimated && counted > 0 ? '~' : ''}${n(counted)} kcal`,
    });
  }
  if (!h) {
    const cardio = view.parts.find((p) => p.label === 'Cardio')?.value ?? 0;
    const steps = view.parts.find((p) => p.label === 'Steps')?.value ?? 0;
    if (cardio > 0)
      rows.push({
        icon: <HeartPulse className="size-5" aria-hidden />,
        title: 'Cardio you logged',
        detail: 'Estimated from the machine, minutes and pace, or the number you typed.',
        value: `${n(cardio)} kcal`,
      });
    if (steps > 0 || typedSteps)
      rows.push({
        icon: <Footprints className="size-5" aria-hidden />,
        title: typedSteps ? `${n(typedSteps)} steps you typed` : 'Steps you typed',
        detail: 'Estimated from your steps, height and weight, or the number you typed.',
        value: `${n(steps)} kcal`,
      });
  }
  if (h && h.leftOutKcal > 0)
    rows.push({
      icon: <Info className="size-5" aria-hidden />,
      title: 'Not added',
      detail: `Cardio and steps typed in Macrotrophy (${n(h.leftOutKcal)} kcal), because ${name} already counts that movement.`,
      value: null,
    });

  return (
    <div data-burn-sources>
      <ul className="flex flex-col divide-y-[0.5px] divide-divider">
        {rows.map((r) => (
          <li key={r.title} className="flex items-start gap-3 py-3">
            <span className="mt-0.5 shrink-0 text-text-2">{r.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="type-headline block text-text-1">{r.title}</span>
              <span className="type-meta block text-text-2">{r.detail}</span>
            </span>
            {r.value ? (
              <span className="type-headline tabular shrink-0 text-text-1">{r.value}</span>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="flex items-baseline justify-between border-t border-divider pt-3">
        <span className="type-headline text-text-1">Total burned</span>
        <span className="type-title tabular text-text-1" data-burn-sources-total>
          {view.estimated && view.total > 0 ? '~' : ''}
          {n(view.total)} kcal
        </span>
      </div>
    </div>
  );
}
