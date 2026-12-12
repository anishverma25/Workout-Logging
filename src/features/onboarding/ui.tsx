import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { Check, ChevronDown, ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Spinner } from '@/components/kit/actions';

/**
 * The onboarding design system (design audit, December 2026): black canvas, champagne gold used
 * only where it means something, one decision per screen, flat rows instead of cards, the main
 * button in a safe-area footer, and a cue whenever content is hidden under it. Scoped to
 * onboarding, so no screen elsewhere changes.
 */

export const SECTIONS = ['You', 'Your plan', 'Commit', 'Save'] as const;
export type Section = (typeof SECTIONS)[number];

/** A slim gold bar in four parts; the current part fills by how far along it is. */
export function OnboardingProgress({ section, share }: { section: Section; share: number }) {
  const at = SECTIONS.indexOf(section);
  return (
    <div
      className="flex gap-1.5"
      role="progressbar"
      aria-label={`${section}, step ${at + 1} of ${SECTIONS.length}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(((at + share) / SECTIONS.length) * 100)}
      data-ob-progress={section}
    >
      {SECTIONS.map((s, i) => (
        <span key={s} className="h-[3px] flex-1 overflow-hidden rounded-full bg-track">
          <span
            className="block h-full rounded-full bg-lime transition-[width] duration-300 ease-out"
            style={{ width: `${i < at ? 100 : i === at ? Math.max(8, share * 100) : 0}%` }}
          />
        </span>
      ))}
    </div>
  );
}

/**
 * One onboarding screen: Back and the progress at the top, the content, and a footer with the
 * actions that stays above the safe area. When content runs under the footer, "More below"
 * shows until the end is in view, so a visible button never pretends the questions are over.
 */
export function ObScreen({
  onBack,
  progress,
  aside,
  footer,
  children,
  wide,
}: {
  onBack?: () => void;
  progress?: { section: Section; share: number };
  /** Something small at the top right (Sign in, Skip). */
  aside?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** A little wider on desktop, for the plan and the Pro screen. */
  wide?: boolean;
}) {
  const end = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = end.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setMore(!e!.isIntersecting), {
      rootMargin: '0px 0px -8px 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="flex min-h-dvh flex-col bg-bg pt-safe" data-ob-screen>
      <div
        className={cn(
          'mx-auto flex w-full flex-1 flex-col px-[max(1.25rem,env(safe-area-inset-left))] min-[375px]:px-6',
          wide ? 'max-w-[34rem]' : 'max-w-[30rem]',
        )}
      >
        <header className="flex h-14 shrink-0 items-center justify-between gap-3">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="pressable tap-target -ml-2 inline-flex h-11 items-center gap-0.5 rounded-field pr-2 text-[0.9375rem] font-medium text-text-1"
              data-ob-back
            >
              <ChevronLeft className="size-[1.375rem]" strokeWidth={1.75} aria-hidden />
              Back
            </button>
          ) : (
            <span />
          )}
          {aside ?? null}
        </header>
        {progress ? <OnboardingProgress {...progress} /> : null}
        <main className="ob-in flex flex-1 flex-col pt-7 pb-4">
          {children}
          <div ref={end} aria-hidden className="h-px" />
        </main>
      </div>
      {footer ? (
        <div
          className="sticky bottom-0 z-10 bg-bg pb-[max(1rem,env(safe-area-inset-bottom))]"
          data-ob-footer
        >
          {more ? (
            <div
              className="pointer-events-none absolute inset-x-0 -top-16 flex h-16 items-end justify-center bg-gradient-to-t from-bg via-bg/85 to-transparent pb-1.5"
              data-more-below
            >
              <span className="type-meta inline-flex items-center gap-1 text-text-2">
                More below
                <ChevronDown className="size-4" aria-hidden />
              </span>
            </div>
          ) : null}
          <div
            className={cn(
              'mx-auto flex w-full flex-col gap-2.5 px-[max(1.25rem,env(safe-area-inset-left))] pt-3 min-[375px]:px-6',
              wide ? 'max-w-[34rem]' : 'max-w-[30rem]',
            )}
          >
            {footer}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The screen's question: 32 to 34 bold, then one short line. Focused when the screen opens. */
export function ObTitle({ title, sub }: { title: ReactNode; sub?: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="mb-6">
      <h1
        ref={ref}
        id="ob-title"
        tabIndex={-1}
        className="font-display text-[2rem] leading-[2.375rem] font-bold tracking-[-0.024em] text-text-1 outline-none [text-wrap:balance]"
      >
        {title}
      </h1>
      {sub ? (
        <p className="mt-3 text-[0.9375rem] leading-[1.375rem] text-text-2 [text-wrap:pretty]">
          {sub}
        </p>
      ) : null}
    </div>
  );
}

/** The gold action: 52 high, 12 radius, 16 semibold, the same size while it works. */
export function ObPrimary({
  children,
  loading,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'pressable chrome inline-flex h-[3.25rem] w-full items-center justify-center gap-2 rounded-[0.75rem] px-5 text-base font-semibold',
        props.disabled && !loading ? 'bg-surface-2 text-text-3' : 'bg-lime text-on-lime',
        className,
      )}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}

/** A quiet action under the main one: text only, with a full-width touch area. */
export function ObSecondary({
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'pressable inline-flex min-h-11 w-full items-center justify-center rounded-[0.75rem] px-4 text-[0.9375rem] font-medium text-text-1 disabled:text-text-3',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** An outlined action, for a real second choice (the email code on Sign in). */
export function ObOutline({
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'pressable chrome inline-flex h-[3.25rem] w-full items-center justify-center rounded-[0.75rem] px-5 text-[0.9375rem] font-semibold text-text-1 ring-1 ring-border-strong ring-inset disabled:text-text-3',
        className,
      )}
    >
      {children}
    </button>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  detail?: string;
  /** Shown under the row while it is selected (an event date). */
  extra?: ReactNode;
}

/**
 * Flat selection rows: 52 high, a hairline between rows, the selected row tinted gold with a
 * gold check, the whole row tappable. One choice (`multiple` false) or any number.
 */
export function ChoiceList<T extends string>({
  label,
  choices,
  value,
  onChange,
  multiple,
}: {
  label: string;
  choices: Choice<T>[];
  value: T | T[] | null;
  onChange: (value: T) => void;
  multiple?: boolean;
}) {
  const picked = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <div
      role={multiple ? 'group' : 'radiogroup'}
      aria-label={label}
      className="flex flex-col"
      data-choice-list
    >
      {choices.map((c, i) => {
        const on = picked(c.value);
        return (
          <div
            key={c.value}
            className={cn(
              i > 0 && !on && !picked(choices[i - 1]!.value) && 'border-t border-divider',
            )}
          >
            <button
              type="button"
              role={multiple ? 'checkbox' : 'radio'}
              aria-checked={on}
              onClick={() => onChange(c.value)}
              className={cn(
                'pressable flex min-h-[3.25rem] w-full items-center gap-3 rounded-[0.75rem] px-3.5 py-2.5 text-left transition-colors duration-150',
                on ? 'bg-lime-dim' : 'bg-transparent',
              )}
              data-choice={c.value}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-base leading-[1.375rem] font-medium text-text-1">
                  {c.label}
                </span>
                {c.detail ? (
                  <span className="type-meta mt-0.5 block text-text-2">{c.detail}</span>
                ) : null}
              </span>
              <span
                className={cn(
                  'flex size-[1.375rem] shrink-0 items-center justify-center transition-colors duration-150',
                  multiple ? 'rounded-[0.375rem]' : 'rounded-full',
                  on ? 'bg-lime text-on-lime' : 'ring-[1.5px] ring-text-3/70 ring-inset',
                )}
                aria-hidden
              >
                {on ? <Check className="size-3.5" strokeWidth={3.25} /> : null}
              </span>
            </button>
            {on && c.extra ? <div className="px-3.5 pt-2 pb-3">{c.extra}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

/** A compact segmented control (units, how they eat). */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'md',
  columns,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  /** Column widths when labels differ in length ("1fr 1fr 1.7fr"). */
  columns?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        'grid gap-1 rounded-[0.625rem] bg-surface-2 p-1',
        size === 'sm' ? 'h-8' : 'h-11',
      )}
      style={{ gridTemplateColumns: columns ?? `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'pressable min-w-0 truncate rounded-[0.4375rem] px-2 font-medium whitespace-nowrap transition-colors duration-150',
              size === 'sm' ? 'text-[0.8125rem]' : 'text-[0.9375rem]',
              on ? 'bg-surface-3 text-text-1' : 'text-text-2',
            )}
            data-segment={o.value}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** A field label (14 medium) with an optional note on the right. */
export function FieldLabel({
  htmlFor,
  children,
  aside,
}: {
  htmlFor?: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-2 flex min-h-5 items-center justify-between gap-2">
      <label htmlFor={htmlFor} className="text-sm leading-5 font-medium text-text-1/80">
        {children}
      </label>
      {aside}
    </div>
  );
}

/** The input look shared by onboarding and the sign-in screens: dark surface, hairline, gold focus. */
export const inputShell =
  'flex items-center gap-2 rounded-[0.75rem] border border-border-strong bg-surface px-4 transition-colors duration-150 focus-within:border-lime';
export const inputText =
  'w-full min-w-0 bg-transparent text-base text-text-1 outline-none placeholder:text-text-3';

/** A number box with its unit inside, 48 high (compact forms). Empty means not answered. */
export function NumberBox({
  label,
  hideLabel,
  value,
  onChange,
  unit,
  min,
  max,
  decimals = true,
  aside,
  ...rest
}: {
  label: string;
  hideLabel?: boolean;
  value: number | null;
  onChange: (value: number | null) => void;
  unit?: string;
  min: number;
  max: number;
  decimals?: boolean;
  aside?: ReactNode;
} & { [key: `data-${string}`]: string | boolean | undefined }) {
  const id = useId();
  const [text, setText] = useState(() => (value === null ? '' : String(value)));
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState(false);
  const shown = focused ? text : value === null ? '' : String(value);
  return (
    <div className="min-w-0">
      {hideLabel ? (
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
      ) : (
        <FieldLabel htmlFor={id} aside={aside}>
          {label}
        </FieldLabel>
      )}
      <div className={cn(inputShell, 'h-12', error && 'border-danger-text')}>
        <input
          id={id}
          type="text"
          inputMode={decimals ? 'decimal' : 'numeric'}
          autoComplete="off"
          enterKeyHint="next"
          value={shown}
          aria-invalid={error || undefined}
          onFocus={(e) => {
            setText(value === null ? '' : String(value));
            setFocused(true);
            e.currentTarget.select();
          }}
          onChange={(e) => {
            const raw = e.target.value.replace(',', '.');
            if (!(decimals ? /^\d{0,4}(\.\d{0,1})?$/ : /^\d{0,4}$/).test(raw)) return;
            setText(raw);
            setError(false);
            const n = raw === '' ? null : Number(raw);
            onChange(n !== null && n >= min && n <= max ? n : null);
          }}
          onBlur={() => {
            setFocused(false);
            const n = text === '' ? null : Number(text);
            const ok = n === null || (n >= min && n <= max);
            setError(!ok);
            onChange(ok ? n : null);
          }}
          className={cn(inputText, 'tabular')}
          {...rest}
        />
        {unit ? <span className="shrink-0 text-[0.9375rem] text-text-2">{unit}</span> : null}
      </div>
      {error ? (
        <p className="type-meta mt-1.5 text-danger-text" role="alert">
          Enter {min} to {max}
          {unit ? ` ${unit}` : ''}.
        </p>
      ) : null}
    </div>
  );
}
