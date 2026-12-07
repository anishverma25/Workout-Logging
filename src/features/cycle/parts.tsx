import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { BookOpen } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Under 18: education only, for now (plan section 11.4). Tracking is for 18 and over until the
 * question is reviewed with a lawyer before India's data rules apply in full.
 */
export function Under18Notice() {
  return (
    <section className="flex flex-col gap-5" data-cycle-under-18>
      <h1 className="type-display text-text-1 [text-wrap:balance]">Training and your period</h1>
      <p className="type-body text-text-2">
        Period tracking in Macrotrophy is for people 18 and over for now. Here is what we can tell
        you today.
      </p>
      <ul className="flex flex-col gap-3">
        <Fact>
          You can train through your period. Strength usually stays about the same across the month,
          so there is no need to plan around a calendar.
        </Fact>
        <Fact>
          On a hard day, a shorter or lighter session is fine, and light movement such as a walk can
          ease cramps for some people.
        </Fact>
        <Fact>
          Talk to a doctor if bleeding soaks through a pad every hour, lasts more than 7 days, or
          comes with dizziness.
        </Fact>
      </ul>
      <Link
        to="/science#cycle-health"
        className="type-subhead inline-flex items-center gap-2 font-semibold text-lime"
      >
        <BookOpen className="size-4" aria-hidden />
        Read the science
      </Link>
    </section>
  );
}

function Fact({ children }: { children: ReactNode }) {
  return (
    <li className="type-body flex items-start gap-3 text-text-1">
      <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-lime" />
      <span>{children}</span>
    </li>
  );
}

/** A small rounded tile with a label over a value, for the page's summary rows. */
export function MiniStat({
  label,
  value,
  sub,
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0 rounded-card bg-surface px-4 py-3.5', className)}>
      <p className="type-meta text-text-2">{label}</p>
      <p className="type-title tabular mt-1 break-words text-text-1">{value}</p>
      {sub ? <p className="type-meta mt-0.5 text-text-3">{sub}</p> : null}
    </div>
  );
}
