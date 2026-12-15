import { AiIcon } from '@/components/ui/BrandIcons';
import { Link } from 'react-router';
import { leftLine, useAiLimits } from '@/app/aiLimits';

/**
 * "2 of 4 photos left today", from the server (migration 0048). Nothing while unknown, offline or
 * for free members (AI is Pro for them).
 */
export function AiLeftLine({
  kind,
  className,
}: {
  kind: 'chat' | 'food' | 'photo';
  className?: string;
}) {
  const limits = useAiLimits();
  const line = leftLine(limits, kind);
  if (!line) return null;
  return (
    <p className={className ?? 'type-caption tabular text-text-3'} data-ai-left={kind}>
      {line}
    </p>
  );
}

/** Under a trial member's limit message: Pro gives higher limits, one tap away. */
export function AiUpgradeLink() {
  return (
    <Link
      to="/pro"
      className="pressable chrome type-subhead mt-2 inline-flex h-10 items-center gap-2 rounded-full bg-lime px-4 font-semibold text-on-lime"
      data-ai-upgrade
    >
      <AiIcon className="size-4" aria-hidden />
      See Pro limits
    </Link>
  );
}

/**
 * Trial and Pro Macrotrophy AI limits a day, read from the server (never typed into the page),
 * so the numbers are always the ones enforced. Hidden while unknown.
 */
export function AiLimitsCompare({ className }: { className?: string }) {
  const v = useAiLimits();
  if (!v) return null;
  const rows: { label: string; trial: string; paid: string }[] = [
    {
      label: 'Plate, label and menu photos',
      trial: String(v.trial.photo),
      paid: String(v.paid.photo),
    },
    {
      label: 'On our most accurate photo model',
      trial: String(v.trial.snap),
      paid: String(v.paid.snap),
    },
    { label: 'Ask AI (typed food)', trial: String(v.trial.food), paid: String(v.paid.food) },
    { label: 'Chat and Explain', trial: String(v.trial.chat), paid: String(v.paid.chat) },
  ];
  return (
    <section className={className} aria-labelledby="ai-limits-title" data-ai-limits-compare>
      <h2 id="ai-limits-title" className="type-headline text-text-1">
        Macrotrophy AI each day
      </h2>
      <p className="type-meta mt-1 text-text-2">Paying for Pro raises your daily limits.</p>
      <div className="mt-3 overflow-hidden rounded-card bg-surface">
        <table className="w-full border-collapse">
          <caption className="sr-only">Macrotrophy AI uses a day, on the trial and on Pro</caption>
          <thead>
            <tr className="type-caption text-text-2">
              <th scope="col" className="px-4 py-3 text-left font-semibold">
                Uses a day
              </th>
              <th scope="col" className="w-16 py-3 text-center font-semibold">
                Trial
              </th>
              <th
                scope="col"
                className="w-16 bg-lime-dim py-3 text-center font-semibold text-text-1"
              >
                Pro
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t-[0.5px] border-divider">
                <th scope="row" className="type-meta px-4 py-3 text-left font-medium text-text-1">
                  {r.label}
                </th>
                <td className="type-subhead tabular text-center text-text-2">{r.trial}</td>
                <td className="type-subhead tabular bg-lime-dim text-center font-semibold text-lime">
                  {r.paid}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
