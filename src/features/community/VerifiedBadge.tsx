import { useId, useState } from 'react';
import { BottomSheet } from '@/components/kit';
import { cn } from '@/lib/cn';

/** A 12-point seal, the outline of the Macrotrophy Verified badge. */
const SEAL = (() => {
  const points = 12;
  const outer = 11.6;
  const inner = 10.1;
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push(`${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join(' L')} Z`;
})();

/**
 * Macrotrophy Verified: a lime seal with a check. Means "officially recognised by Macrotrophy",
 * never a certificate of expertise. Never drawn on anonymous content.
 */
export function VerifiedBadge({
  size = 16,
  className,
  interactive = true,
}: {
  size?: number;
  className?: string;
  interactive?: boolean;
}) {
  const id = useId().replace(/:/g, '');
  const [open, setOpen] = useState(false);
  const svg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden
      className="block shrink-0 drop-shadow-[0_0_6px_var(--lime-dim)]"
    >
      <defs>
        <linearGradient
          id={`vb-${id}`}
          x1="3"
          y1="2"
          x2="21"
          y2="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--lime) 70%, white)' }} />
          <stop offset="0.55" style={{ stopColor: 'var(--lime)' }} />
          <stop
            offset="1"
            style={{ stopColor: 'color-mix(in srgb, var(--lime) 72%, var(--gold))' }}
          />
        </linearGradient>
      </defs>
      <path d={SEAL} fill={`url(#vb-${id})`} strokeLinejoin="round" />
      <path
        d="M7.6 12.3l3 3 5.9-6.3"
        fill="none"
        stroke="var(--on-lime)"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
  if (!interactive)
    return (
      <span
        role="img"
        aria-label="Macrotrophy Verified"
        className={cn('inline-flex', className)}
        data-verified
      >
        {svg}
      </span>
    );
  return (
    <>
      <button
        type="button"
        aria-label="Macrotrophy Verified"
        className={cn('inline-flex shrink-0 items-center justify-center p-0.5 -m-0.5', className)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        data-verified
      >
        {svg}
      </button>
      {open ? <VerifiedSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function VerifiedSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet open onClose={onClose} title="Macrotrophy Verified">
      <div className="flex flex-col items-center gap-3 pb-2 text-center" data-verified-sheet>
        <VerifiedBadge size={64} interactive={false} />
        <p className="type-body text-text-1">
          This account is officially recognised by Macrotrophy, for example a creator we work with.
        </p>
        <p className="type-subhead text-text-2">
          It is not a certificate of scientific or medical expertise. Judge advice on its evidence,
          whoever gives it.
        </p>
      </div>
    </BottomSheet>
  );
}
