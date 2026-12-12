import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';
import { haptic } from '@/lib/haptics';
import { stagesDone } from './stagesDone';

const reduceMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** About 40 ms a percent: the whole screen takes the same 4 seconds or so as before. */
const MS_PER_PERCENT = 40;
/** How long "Your plan is ready" shows before the plan itself. */
const READY_MS = 900;

const R = 84;
const STROKE = 7.5;
const CIRC = 2 * Math.PI * R;

export interface BuildStage {
  title: string;
  /** Their own value for this stage ("Goal: lose fat"); shown once the stage is done. */
  detail?: string | null;
}

/**
 * "Building your plan" (design audit, December 2026). The plan is already worked out before
 * this screen starts (it is quick and done on the phone), so nothing here pretends to compute:
 * the number counts 0, 1, 2 ... 100 with the ring in step, each stage ticks as the count passes
 * its share and shows the person's real value, and 100% appears only once everything shows.
 * With reduced motion it is all shown at once and moves on after a short pause.
 */
export function BuildingPlan({
  name,
  stages,
  onDone,
}: {
  name: string;
  stages: BuildStage[];
  onDone: () => void;
}) {
  const still = reduceMotion();
  const [percent, setPercent] = useState(() => (still ? 100 : 0));
  const finished = percent >= 100;
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  // One animation frame loop: the count only goes up, one whole number at a time.
  useEffect(() => {
    if (still) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const next = Math.min(100, Math.floor((now - start) / MS_PER_PERCENT));
      setPercent((p) => (next > p ? next : p));
      if (next < 100) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [still]);

  useEffect(() => {
    if (!finished) return;
    haptic('medium');
    const t = window.setTimeout(() => doneRef.current(), still ? 1200 : READY_MS);
    return () => window.clearTimeout(t);
  }, [finished, still]);

  const done = stagesDone(percent, stages.length);
  const first = name.trim().split(/\s+/)[0] ?? '';

  return (
    <section
      className="flex flex-1 flex-col items-center py-6 text-center"
      aria-labelledby="setup-question"
      data-building-plan={finished ? 'done' : 'working'}
    >
      <div className="relative size-[11.25rem]">
        <svg viewBox="0 0 180 180" className="size-full -rotate-90" aria-hidden>
          <circle
            cx="90"
            cy="90"
            r={R}
            fill="none"
            strokeWidth={STROKE}
            className="build-ring-track"
          />
          <circle
            cx="90"
            cy="90"
            r={R}
            fill="none"
            strokeWidth={STROKE}
            strokeLinecap="round"
            className="build-ring-fill"
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - percent / 100)}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span
            className="font-display text-[2.875rem] leading-none font-semibold tracking-[-0.03em] text-text-1 tabular"
            data-build-percent={percent}
          >
            {percent}
            <span className="ml-0.5 text-[1.3125rem] font-semibold text-text-2">%</span>
          </span>
        </div>
      </div>

      <h1
        id="setup-question"
        tabIndex={-1}
        className="mt-7 font-display text-[1.875rem] leading-[2.25rem] font-bold tracking-[-0.022em] text-text-1 outline-none [text-wrap:balance]"
      >
        {finished ? 'Your plan is ready' : 'Building your plan'}
      </h1>
      <p className="type-body mt-2 max-w-[21rem] text-text-2 [text-wrap:balance]">
        {first
          ? `${first}, tailored to your goals, routine and lifestyle.`
          : 'Tailored to your goals, routine and lifestyle.'}
      </p>

      <ol className="mt-7 flex w-full max-w-[22rem] flex-col gap-4 text-left" aria-live="polite">
        {stages.map((stage, i) => {
          const ticked = i < done;
          const active = i === done && !finished;
          return (
            <li
              key={stage.title}
              className="flex items-start gap-3"
              data-build-stage={ticked ? 'done' : active ? 'active' : 'waiting'}
            >
              <span
                className={cn(
                  'mt-px flex size-[1.375rem] shrink-0 items-center justify-center rounded-full transition-colors duration-300',
                  ticked
                    ? 'bg-lime text-on-lime'
                    : active
                      ? 'ring-[1.5px] ring-lime ring-inset'
                      : 'ring-[1.5px] ring-text-3/60 ring-inset',
                )}
                aria-hidden
              >
                {ticked ? (
                  <Check className="size-3.5" strokeWidth={3.25} />
                ) : active ? (
                  <span className="size-1.5 rounded-full bg-lime" />
                ) : null}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    'block text-[0.9375rem] leading-[1.375rem] font-medium',
                    ticked ? 'text-text-1' : active ? 'text-lime' : 'text-text-3',
                  )}
                >
                  {stage.title}
                  {ticked ? <span className="sr-only">, done</span> : null}
                </span>
                {/* The line is always reserved, so details appearing never move the list. */}
                <span
                  className={cn(
                    'type-meta block min-h-[1.125rem] text-text-2 transition-opacity duration-300',
                    ticked && stage.detail ? 'opacity-100' : 'opacity-0',
                  )}
                  aria-hidden={!ticked || !stage.detail}
                >
                  {stage.detail ?? ''}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
