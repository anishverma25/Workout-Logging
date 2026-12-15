import { Brain, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { brainSummary } from '@/domain/brain/homeEntry';
import { LEARNING_WEEKS } from '@/domain/brain/limits';
import { learningProgress } from '@/domain/brain/progress';
import { toDateKey } from '@/lib/dates';
import type { useBrain } from '../brain/useBrain';

const R = 12;
const C = 2 * Math.PI * R;

/**
 * Macrotrophy Brain on Home, for everyone: a labelled pill above the greeting with a small ring
 * that fills as it learns the person. Opens the Brain page.
 */
export function BrainButton({ brain }: { brain: ReturnType<typeof useBrain> }) {
  if (brain.status !== 'success') return null;
  // The same day-by-day count as the Brain page's ring (December 2026).
  const lp = learningProgress(brain.weeks, toDateKey(new Date()));
  const s = brainSummary({
    stage: { learning: !lp.learned, week: lp.week, of: LEARNING_WEEKS },
    changes: brain.decision ? brain.decision.changes.length : null,
    decided: brain.record?.outcome ?? null,
    pro: true,
  });
  const short = lp.learned ? 'Knows you' : `Week ${lp.week} of ${LEARNING_WEEKS}`;
  return (
    <Link
      to="/brain"
      className="pressable chrome tap-target brain-button inline-flex h-[1.875rem] max-w-full items-center gap-1.5 rounded-full py-0.5 pr-2 pl-[0.1875rem]"
      aria-label={`Macrotrophy Brain: ${s.badge}`}
      data-brain-home={s.stage}
    >
      <span className="relative grid size-6 shrink-0 place-items-center" aria-hidden>
        <svg viewBox="0 0 28 28" className="absolute inset-0 size-full -rotate-90">
          <circle cx="14" cy="14" r={R} fill="none" stroke="var(--fill)" strokeWidth="2" />
          <circle
            cx="14"
            cy="14"
            r={R}
            fill="none"
            stroke="var(--lime)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={`${lp.progress * C} ${C}`}
            className="score-arc"
          />
        </svg>
        <Brain className="size-3 text-lime" />
      </span>
      <span className="type-meta truncate font-semibold text-text-1">Macrotrophy Brain</span>
      <span className="type-caption tabular shrink-0 text-text-2">{short}</span>
      <ChevronRight className="size-3 shrink-0 text-text-3" aria-hidden />
    </Link>
  );
}
