import { useEffect, useRef, useState } from 'react';
import { Quote } from 'lucide-react';
import { CREATORS, creatorPhoto, type Person } from '@/app/creators';
import { cn } from '@/lib/cn';

/*
 * What fitness creators say about Macrotrophy (owner request, December 2026): their photos,
 * names and handles and their own words, in the home page's priority order. No stars and no
 * rating: just what they said, never edited.
 */

const reduceMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Long enough to read each quote: about 18 characters a second, from 5 to 22 seconds. */
const readMs = (q: string) => Math.min(22_000, Math.max(5_000, 2_000 + q.length * 55));

/** Shorter quotes are set larger; long ones smaller, so every one fits without a cut. */
function quoteSize(q: string): 'lg' | 'md' | 'sm' {
  return q.length <= 220 ? 'lg' : q.length <= 360 ? 'md' : 'sm';
}
const SIZE_CLS = {
  lg: 'font-display text-[1.3125rem] leading-[1.32] font-semibold tracking-[-0.015em]',
  md: 'font-display text-[1.0625rem] leading-[1.42] font-semibold tracking-[-0.01em]',
  sm: 'text-[0.96875rem] leading-[1.5] font-medium',
} as const;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

/** A creator's round photo; their initials when it cannot load (offline, say). */
export function CreatorPhoto({ person, size }: { person: Person; size: number }) {
  const src = creatorPhoto(person);
  const [failed, setFailed] = useState(false);
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-2 font-semibold text-text-1"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        initials(person.name)
      )}
    </span>
  );
}

/**
 * One creator at a time: photo, name and handle, then their words. It moves on by itself with a
 * story-style bar per creator (each stays as long as its quote takes to read), a tap or a swipe
 * moves on or back, and the faces below jump straight to anyone. Every quote sits in the same
 * grid cell, so the card keeps the height of the longest and never jumps.
 */
export function CreatorReviews({
  active = true,
  people = CREATORS,
}: {
  active?: boolean;
  people?: Person[];
}) {
  const [at, setAt] = useState(0);
  const still = reduceMotion();
  const start = useRef<{ x: number; y: number } | null>(null);
  const n = people.length;
  const current = people[at];
  useEffect(() => {
    if (!active || still || n < 2 || !current) return;
    const t = window.setTimeout(() => setAt((i) => (i + 1) % n), readMs(current.q));
    return () => window.clearTimeout(t);
  }, [active, at, still, n, current]);
  if (!current) return null;
  const go = (step: number) => setAt((i) => (i + step + n) % n);

  return (
    <figure
      className="quote-spot relative isolate overflow-hidden rounded-panel px-5 pt-5 pb-5"
      data-creator-reviews
    >
      <div className="flex gap-1.5" aria-hidden>
        {people.map((p, i) => (
          <span key={p.name} className="h-[3px] flex-1 overflow-hidden rounded-full bg-text-1/15">
            <span
              key={i === at ? `run-${at}` : 'idle'}
              className={cn(
                'block h-full rounded-full bg-text-1',
                i < at && 'w-full',
                i > at && 'w-0',
                i === at && (active && !still ? 'quote-run' : 'w-full'),
              )}
              style={i === at ? { animationDuration: `${readMs(p.q)}ms` } : undefined}
            />
          </span>
        ))}
      </div>

      <button
        type="button"
        onClick={() => go(1)}
        onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const s = start.current;
          start.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          // A sideways swipe goes back or on; the click that follows it is then ignored.
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - s.y)) {
            e.preventDefault();
            go(dx < 0 ? 1 : -1);
            start.current = { x: Number.NaN, y: 0 };
          }
        }}
        onClickCapture={(e) => {
          if (start.current && Number.isNaN(start.current.x)) {
            e.preventDefault();
            e.stopPropagation();
            start.current = null;
          }
        }}
        className="mt-5 grid w-full touch-pan-y text-left outline-none"
        aria-label={`Show another creator's review, ${at + 1} of ${n}`}
      >
        {people.map((p, i) => (
          <span
            key={p.name}
            aria-hidden={i !== at}
            className={cn(
              'col-start-1 row-start-1 block min-w-0 transition-opacity duration-300',
              i === at ? 'quote-in opacity-100' : 'pointer-events-none opacity-0',
            )}
            data-creator={i === at ? p.ig : undefined}
          >
            <span className="flex items-center gap-3">
              <span className="rounded-full p-[2px] [background:conic-gradient(from_200deg,var(--lime),var(--gold),var(--lime))]">
                <span className="block rounded-full bg-surface p-[2px]">
                  <CreatorPhoto person={p} size={52} />
                </span>
              </span>
              <span className="min-w-0">
                <span className="type-headline block truncate text-text-1">{p.name}</span>
                <span className="type-meta block truncate text-text-2">
                  @{p.ig} · {p.note}
                </span>
              </span>
            </span>
            <Quote
              aria-hidden
              className="mt-4 size-6 rotate-180 fill-lime text-lime opacity-80"
              strokeWidth={0}
            />
            <blockquote
              className={cn('mt-1.5 text-text-1 [text-wrap:pretty]', SIZE_CLS[quoteSize(p.q)])}
            >
              {p.q}
            </blockquote>
          </span>
        ))}
      </button>

      <div className="mt-5 flex items-center justify-between gap-3">
        <div className="flex -space-x-2" role="group" aria-label="Creators">
          {people.map((p, i) => (
            <button
              key={p.name}
              type="button"
              onClick={() => setAt(i)}
              aria-label={`Show ${p.name}'s review`}
              aria-current={i === at ? 'true' : undefined}
              className={cn(
                'pressable relative rounded-full ring-2 ring-surface transition-transform duration-200',
                i === at ? 'z-10 -translate-y-1 ring-lime' : 'opacity-70',
              )}
            >
              <CreatorPhoto person={p} size={28} />
            </button>
          ))}
        </div>
        <span className="type-caption tabular shrink-0 text-text-3">
          {at + 1} of {n}
        </span>
      </div>
    </figure>
  );
}

/** The tour's reviews page: fitness creators in their own words. */
export function ReviewsShowcase({ active }: { active: boolean }) {
  return (
    <div className="flex flex-1 flex-col gap-4" data-tour-reviews>
      <CreatorReviews active={active} />
      <p className="type-caption mt-auto text-center text-text-3">
        Fitness creators who train with Macrotrophy, in their own words.
      </p>
    </div>
  );
}
