import { TRIAL_DAYS } from '@/domain/entitlement/limits';
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { AlertTriangle, Check, ChevronDown, Minus, ShieldCheck } from 'lucide-react';
import { CREATORS } from '@/app/creators';
import { useEntitlement } from '@/app/entitlement';
import { useAppFlags } from '@/app/flags';
import { recordStep } from '@/app/onboardingEvents';
import { formatRupees, savingPercent, usePlans, type BillingPlan } from '@/app/billing';
import { InlineNotice, Skeleton } from '@/components/kit';
import { useTrainingData } from '@/data/hooks';
import { activeRoutine } from '@/domain/analytics/schedule';
import { SUPPORT_EMAIL } from '@/features/legal/contact';
import { useFoodContextFrom } from '@/features/food/useFoodContext';
import { GOAL_WORDS } from '@/features/setup/stages';
import { CreatorPhoto } from '@/features/tour/Reviews';
import { cn } from '@/lib/cn';
import { ObPrimary } from '@/features/onboarding/ui';
import { SHORT_COMPARE } from '../compare';
import { CouponBox, PERIOD, PERIOD_ONCE, bestValue, useCheckout, type PayMode } from '../Plans';

const DAY_MS = 86_400_000;

// The iPhone app sells through the App Store: the same page with the store's plans. `__NATIVE__`
// itself, so the website's build leaves the store code out entirely.
const StorePaywall = __NATIVE__ ? lazy(() => import('../store/StorePaywall')) : null;
const dateOf = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/**
 * "Your personal plan is ready" (onboarding v2, screen 19): the plan they made, 14 days of Pro
 * with the real dates, one creator in their own words, a note from the founder (variant B), the
 * prices from the server with real savings, and two actions that stay on screen: Start my plan
 * with Pro (a real purchase) and Continue with Free. Experiments never change the prices, the
 * plans, what Pro includes or the payment terms.
 */
export function PlanReadyPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const e = useEntitlement();
  const plans = usePlans();
  const training = useTrainingData();
  const cycle = params.get('cycle') === '1';
  const onward = cycle ? '/cycle/setup?next=%2Fstart%2Fimport' : '/start/import';
  const profile = training.data?.profile ?? null;
  const session = profile?.onboardingId ?? null;
  const variant = profile?.paywallVariant ?? 'b';

  useEffect(() => {
    if (!session) return;
    recordStep(session, 'paywall_viewed', variant);
    recordStep(session, 'pw_plan_seen', variant);
    recordStep(session, 'pw_timeline_seen', variant);
    recordStep(session, 'pw_creator_seen', variant);
    if (variant === 'b') recordStep(session, 'pw_founder_seen', variant);
  }, [session, variant]);

  // Members who already pay (or had Pro another way) go straight on.
  if (e.plan === 'pro' || e.plan === 'founding') return <Navigate to={onward} replace />;
  const go = () => navigate(onward, { replace: true });
  if (StorePaywall) {
    const loading = (
      <div className="min-h-dvh bg-bg px-6 pt-16" aria-busy aria-label="Loading your plan">
        <Skeleton height="24rem" radius="panel" />
      </div>
    );
    if (training.status !== 'success' || e.loading) return loading;
    return (
      <Suspense fallback={loading}>
        <StorePaywall session={session} variant={variant} onFree={go} />
      </Suspense>
    );
  }
  if (training.status !== 'success' || plans === null || e.loading) {
    return (
      <div className="min-h-dvh bg-bg px-6 pt-16" aria-busy aria-label="Loading your plan">
        <Skeleton height="24rem" radius="panel" />
      </div>
    );
  }
  if (plans.length === 0) {
    return (
      <Shell footer={<ObPrimary onClick={go}>Continue with Free</ObPrimary>}>
        <h1 className="font-display text-[2rem] leading-[2.375rem] font-bold tracking-[-0.024em] text-text-1">
          Your personal plan is ready
        </h1>
        <InlineNotice icon={<ShieldCheck />} className="mt-6">
          Plans could not be loaded. You still have your 14 free days of Pro. You can choose a plan
          later from More.
        </InlineNotice>
      </Shell>
    );
  }
  return <Paywall plans={plans} session={session} variant={variant} onFree={go} />;
}

function Paywall({
  plans,
  session,
  variant,
  onFree,
}: {
  plans: BillingPlan[];
  session: string | null;
  variant: 'a' | 'b';
  onFree: () => void;
}) {
  const e = useEntitlement();
  const flags = useAppFlags();
  const checkout = useCheckout({ plans, entitlement: e, initialPlan: flags.paywall_default_plan });
  const {
    mode,
    pick,
    choice,
    setChoice,
    shown,
    plan,
    open,
    coupon,
    setCoupon,
    busy,
    error,
    failed,
    pending,
    waitedOut,
  } = checkout;
  const step = (name: string) => session && recordStep(session, name, variant);
  const periods = mode === 'once' ? PERIOD_ONCE : PERIOD;
  const amount = coupon ? Math.round(checkout.first) : plan.priceInr;

  return (
    <Shell
      footer={
        <>
          {open ? (
            <ObPrimary
              loading={busy}
              disabled={!!pending || e.unknown || !flags.payments}
              onClick={() => {
                step('pw_buy_clicked');
                step('checkout_opened');
                void checkout.buy().finally(() => step('checkout_closed'));
              }}
              data-buy-pro
            >
              Start my plan with Pro · {formatRupees(amount)}
              {mode === 'once' ? ` ${PERIOD_ONCE[plan.id]}` : ` ${PERIOD[plan.id]}`}
            </ObPrimary>
          ) : (
            // Autopay for this plan is not connected yet: one payment always works.
            <ObPrimary onClick={() => pick('once')} data-buy-pro>
              Autopay opens soon. Pay once instead
            </ObPrimary>
          )}
          <button
            type="button"
            onClick={() => {
              step('pw_free_clicked');
              onFree();
            }}
            className="pressable flex min-h-[3.25rem] w-full flex-col items-center justify-center rounded-[0.75rem] text-text-1"
            data-continue-free
          >
            <span className="text-[0.9375rem] font-semibold">Continue with Free</span>
            <span className="text-xs text-lime">14-day Pro free trial included</span>
          </button>
        </>
      }
    >
      <PlanSummary />
      <Timeline />
      <CreatorQuote />
      {variant === 'b' ? <FounderNote /> : null}

      <section aria-labelledby="price-title" className="mt-10" data-price-cards>
        <h2
          id="price-title"
          className="text-[1.375rem] leading-7 font-bold tracking-[-0.016em] text-text-1"
        >
          Keep Pro, if you love it
        </h2>
        <p className="mt-1.5 text-[0.9375rem] text-text-2">
          Enjoy your free days first. Subscribe whenever you’re ready.
        </p>
        <div className="mt-5">
          <ModeSwitch
            value={mode}
            onChange={(m) => {
              pick(m);
              step(m === 'once' ? 'pw_mode:once' : 'pw_mode:autopay');
            }}
          />
        </div>
        <PriceCards
          plans={shown}
          value={choice}
          periods={periods}
          onChange={(id) => {
            setChoice(id);
            step(`pw_plan_selected:${id}`);
          }}
        />
        <CouponBox coupon={coupon} onChange={setCoupon} />
        {failed ? (
          <InlineNotice tone="warning" icon={<AlertTriangle />} className="mt-4">
            <span data-payment-failed>
              Payment didn’t go through. You still have your 14 free days. Razorpay says: {failed}
            </span>
          </InlineNotice>
        ) : null}
        {error ? (
          <InlineNotice tone="warning" className="mt-4">
            {error} You still have your 14 free days.
          </InlineNotice>
        ) : null}
        {pending ? (
          <InlineNotice icon={<ShieldCheck />} className="mt-4">
            <span data-payment-pending>
              {waitedOut
                ? `Your payment is safe. Pro will start within a few minutes. If it has not by then, write to ${SUPPORT_EMAIL} with this id: ${pending.paymentId}`
                : 'Payment received. Turning Pro on...'}
            </span>
          </InlineNotice>
        ) : null}
        {!flags.payments ? (
          <p className="type-meta mt-3 text-text-2" data-payments-paused>
            Payments are paused for a short while. Try again later.
          </p>
        ) : null}
        <Terms mode={mode} plan={plan} amount={amount} hasCoupon={!!coupon} />
      </section>

      <Compare onOpen={() => step('pw_compare_opened')} />
      <p className="mt-8 text-[0.9375rem] leading-[1.375rem] text-text-2">
        <span className="font-semibold text-text-1">Your data stays yours.</span> Everything you log
        stays in your account, whether or not you choose Pro.
      </p>
    </Shell>
  );
}

export function Shell({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg pt-safe" data-plan-ready>
      <main className="ob-in mx-auto w-full max-w-[34rem] flex-1 px-[max(1.25rem,env(safe-area-inset-left))] pt-8 pb-8 min-[375px]:px-6">
        {children}
      </main>
      <div className="sticky bottom-0 z-10 bg-bg pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div
          className="pointer-events-none absolute inset-x-0 -top-10 h-10 bg-gradient-to-t from-bg to-transparent"
          aria-hidden
        />
        <div
          className="mx-auto flex w-full max-w-[34rem] flex-col gap-1.5 px-[max(1.25rem,env(safe-area-inset-left))] pt-3 min-[375px]:px-6"
          data-paywall-actions
        >
          {footer}
        </div>
      </div>
    </div>
  );
}

export function PlanSummary() {
  const training = useTrainingData();
  const now = useMemo(() => new Date(), []);
  const food = useFoodContextFrom(now, training);
  const data = training.data;
  const profile = data?.profile ?? null;
  const routine = data ? activeRoutine(data.routines) : null;
  const t = food.status === 'success' ? food.targets : null;
  const macros =
    t && t.kcal !== null
      ? [
          `${t.kcal.toLocaleString('en-GB')} kcal`,
          t.proteinG !== null ? `${t.proteinG} g protein` : null,
          t.carbsG !== null ? `${t.carbsG} g carbs` : null,
          t.fatG !== null ? `${t.fatG} g fat` : null,
        ].filter(Boolean)
      : null;
  return (
    <section aria-labelledby="ready-title">
      <h1
        id="ready-title"
        className="font-display text-[2rem] leading-[2.375rem] font-bold tracking-[-0.024em] text-text-1 [text-wrap:balance]"
      >
        Your personal plan is ready
      </h1>
      <dl
        className="mt-5 divide-y divide-divider rounded-[0.875rem] bg-surface px-4"
        data-ready-summary
      >
        {profile ? (
          <Row
            label="Goal"
            value={GOAL_WORDS[profile.goal][0]!.toUpperCase() + GOAL_WORDS[profile.goal].slice(1)}
          />
        ) : null}
        {macros ? <Row label="Each day" value={macros.join(' · ')} /> : null}
        {routine ? (
          <Row
            label="Routine"
            value={`${routine.name}${profile?.trainingDays ? ` · ${profile.trainingDays} days a week` : ''}`}
          />
        ) : null}
      </dl>
      <p className="type-meta mt-3 text-text-2">
        With Pro, your plan adjusts every week to how you actually trained and ate.
      </p>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt className="type-meta shrink-0 text-text-2">{label}</dt>
      <dd className="text-right text-[0.9375rem] font-medium text-text-1">{value}</dd>
    </div>
  );
}

/** Today, day 12, day 14, with the real dates from the server's trial end. */
export function Timeline() {
  const e = useEntitlement();
  const ends = e.plan === 'trial' && e.trialEndsAt ? new Date(e.trialEndsAt) : null;
  const reminder = ends ? new Date(ends.getTime() - 2 * DAY_MS) : null;
  const steps = [
    { when: 'Today', text: 'Everything unlocked. No payment details.' },
    {
      when: reminder ? `Day 12 · ${dateOf(reminder)}` : 'Day 12',
      text: 'Home shows when your Pro days are ending.',
    },
    {
      when: ends ? `Day 14 · ${dateOf(ends)}` : 'Day 14',
      text: 'Your choice: keep Macrotrophy free, or go Pro.',
    },
  ];
  return (
    <section aria-labelledby="trial-title" className="mt-10" data-trial-timeline>
      <h2
        id="trial-title"
        className="font-display text-[1.75rem] leading-8 font-bold tracking-[-0.02em] text-lime"
      >
        {TRIAL_DAYS} days of Pro. <span className="text-text-1">On us.</span>
      </h2>
      <ol className="mt-5 flex flex-col">
        {steps.map((s, i) => (
          <li key={s.when} className="relative flex gap-4 pb-5 last:pb-0">
            {i < steps.length - 1 ? (
              <span
                className="absolute top-6 bottom-0 left-[0.6875rem] w-px bg-divider"
                aria-hidden
              />
            ) : null}
            <span
              className={cn(
                'relative z-[1] mt-0.5 flex size-[1.375rem] shrink-0 items-center justify-center rounded-full',
                i === 0
                  ? 'bg-lime text-on-lime'
                  : 'bg-surface ring-[1.5px] ring-text-3/60 ring-inset',
              )}
              aria-hidden
            >
              {i === 0 ? <Check className="size-3.5" strokeWidth={3} /> : null}
            </span>
            <div className="min-w-0">
              <p className="text-[0.9375rem] font-semibold text-text-1">{s.when}</p>
              <p className="mt-0.5 text-sm text-text-2">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <ul className="mt-6 flex flex-col gap-2.5">
        {[
          'No payment details required',
          'No automatic charges',
          'Keep using Macrotrophy for free after your trial',
        ].map((line) => (
          <li key={line} className="flex items-center gap-2.5 text-[0.9375rem] text-text-1">
            <Check className="size-4 shrink-0 text-lime" strokeWidth={3} aria-hidden />
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The first one or two sentences of a creator's own words, with Read more for the rest. */
export function firstSentences(text: string, max = 2): { lead: string; rest: boolean } {
  const parts = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text];
  const lead = parts.slice(0, max).join('').trim();
  return { lead, rest: lead.length < text.trim().length };
}

export function CreatorQuote() {
  const flags = useAppFlags();
  const person = CREATORS.find((c) => c.ig === flags.paywall_creator) ?? CREATORS[0]!;
  const [full, setFull] = useState(false);
  const { lead, rest } = firstSentences(person.q);
  return (
    <figure className="mt-10" data-creator-quote={person.ig}>
      <blockquote className="text-[1.0625rem] leading-[1.625rem] text-text-1">
        “{full ? person.q : lead}”
        {rest && !full ? (
          <button
            type="button"
            onClick={() => setFull(true)}
            className="pressable ml-1.5 text-[0.9375rem] font-medium text-lime"
          >
            Read more
          </button>
        ) : null}
      </blockquote>
      <figcaption className="mt-4 flex items-center gap-3">
        <CreatorPhoto person={person} size={40} />
        <span className="min-w-0">
          <span className="block text-[0.9375rem] font-semibold text-text-1">{person.name}</span>
          {person.ig ? (
            <a
              href={`https://www.instagram.com/${person.ig}/`}
              target="_blank"
              rel="noopener noreferrer"
              className="type-meta text-text-2 underline-offset-2 hover:underline"
            >
              @{person.ig}
            </a>
          ) : null}
        </span>
      </figcaption>
    </figure>
  );
}

export function FounderNote() {
  return (
    <section aria-labelledby="founder-title" className="mt-10" data-founder-note>
      <h2 id="founder-title" className="text-[0.9375rem] font-semibold text-text-1">
        A note from our founder
      </h2>
      <p className="mt-2 text-[0.9375rem] leading-[1.5rem] text-text-2">
        We’re building Macrotrophy to make intelligent fitness accessible to everyone in India.
        Running our AI, keeping our Indian food database accurate and improving your training every
        week costs money. Pro pays for that, and keeps the essential tools free for everyone. Thank
        you for supporting what we’re building.
      </p>
      <p className="mt-3 text-[0.9375rem] font-medium text-text-1">Anish, founder of Macrotrophy</p>
    </section>
  );
}

function ModeSwitch({ value, onChange }: { value: PayMode; onChange: (m: PayMode) => void }) {
  const options: { id: PayMode; title: string; note: string }[] = [
    { id: 'subscribe', title: 'Autopay', note: 'Renews until cancelled' },
    { id: 'once', title: 'Pay once', note: 'No automatic renewal' },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="How to pay"
      className="grid grid-cols-2 gap-1 rounded-[0.75rem] bg-surface p-1"
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.id)}
            className={cn(
              'pressable rounded-[0.5625rem] px-3 py-2 text-left transition-colors',
              on ? 'bg-surface-2 text-text-1' : 'text-text-2',
            )}
            data-pay-mode={o.id}
          >
            <span className="block text-[0.9375rem] font-semibold">{o.title}</span>
            <span className="block text-xs">{o.note}</span>
          </button>
        );
      })}
    </div>
  );
}

const MONTHS_WORD: Record<BillingPlan['id'], string> = {
  monthly: 'Monthly',
  quarterly: '3 months',
  yearly: 'Yearly',
};

function PriceCards({
  plans,
  value,
  onChange,
  periods,
}: {
  plans: BillingPlan[];
  value: BillingPlan['id'];
  onChange: (id: BillingPlan['id']) => void;
  periods: Record<BillingPlan['id'], string>;
}) {
  const best = bestValue(plans);
  return (
    <div role="radiogroup" aria-label="Pro plans" className="mt-3 flex flex-col gap-2">
      {plans.map((p) => {
        const on = p.id === value;
        const saving = savingPercent(p, plans);
        const month = p.months > 1 ? Math.round(p.priceInr / p.months) : null;
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(p.id)}
            className={cn(
              'pressable flex w-full items-center gap-3.5 rounded-[0.75rem] border bg-surface px-4 py-3.5 text-left transition-colors',
              on ? 'border-lime' : 'border-divider',
            )}
            data-price-card={p.id}
          >
            <span
              className={cn(
                'flex size-5 shrink-0 items-center justify-center rounded-full',
                on ? 'bg-lime' : 'ring-[1.5px] ring-text-3/70 ring-inset',
              )}
              aria-hidden
            >
              {on ? <span className="size-2 rounded-full bg-on-lime" /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold text-text-1">{MONTHS_WORD[p.id]}</span>
                {p.id === best ? (
                  <span className="rounded-full bg-lime px-2 py-0.5 text-[0.6875rem] font-semibold text-on-lime">
                    Best value
                  </span>
                ) : null}
                {saving ? (
                  <span className="text-xs font-medium text-lime">Save {saving}%</span>
                ) : null}
              </span>
              {month ? (
                <span className="type-meta mt-0.5 block text-text-2">
                  {formatRupees(month)} a month, billed{' '}
                  {p.id === 'yearly' ? 'yearly' : 'every 3 months'}
                </span>
              ) : null}
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-xl font-bold text-text-1 tabular">
                {formatRupees(p.priceInr)}
              </span>
              <span className="type-meta block text-text-2">{periods[p.id]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** What paying means, always visible before buying (decision 1: Pro starts the day they pay). */
function Terms({
  mode,
  plan,
  amount,
  hasCoupon,
}: {
  mode: PayMode;
  plan: BillingPlan;
  amount: number;
  hasCoupon: boolean;
}) {
  const lines =
    mode === 'once'
      ? [
          `Charged once today, ${formatRupees(amount)}. No mandate, no automatic charge.`,
          `Pro starts today and runs ${PERIOD_ONCE[plan.id]}, then stops by itself. Your remaining free days end when you pay.`,
        ]
      : [
          hasCoupon
            ? `${formatRupees(amount)} today, then ${formatRupees(plan.priceInr)} ${PERIOD[plan.id]} until you cancel.`
            : `Charged ${formatRupees(plan.priceInr)} today, then ${PERIOD[plan.id]} until you cancel.`,
          'Pro starts today. Your remaining free days end when you pay.',
          'Cancel any time from the Pro page. Pro stays on until the end of what you paid for.',
        ];
  return (
    <ul className="mt-5 flex flex-col gap-2" data-pay-terms>
      {[...lines, 'Payments by Razorpay. Macrotrophy never sees your card or UPI PIN.'].map((l) => (
        <li key={l} className="flex gap-2.5 text-[0.8125rem] leading-[1.125rem] text-text-2">
          <ShieldCheck className="mt-px size-3.5 shrink-0 text-text-2" aria-hidden />
          {l}
        </li>
      ))}
    </ul>
  );
}

export function Compare({ onOpen }: { onOpen: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-10 border-t border-divider pt-2" data-compare>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          if (!open) onOpen();
          setOpen((v) => !v);
        }}
        className="pressable flex min-h-12 w-full items-center justify-between text-left text-[1.0625rem] font-semibold text-text-1"
      >
        Free vs Pro
        <ChevronDown
          className={cn(
            'size-5 text-text-2 transition-transform duration-200',
            open && 'rotate-180',
          )}
          aria-hidden
        />
      </button>
      {open ? (
        <table className="mt-2 w-full border-collapse">
          <caption className="sr-only">What the free plan and Pro include</caption>
          <thead>
            <tr className="text-xs text-text-2">
              <th scope="col" className="py-2 text-left font-medium">
                Feature
              </th>
              <th scope="col" className="w-16 py-2 text-center font-medium">
                Free
              </th>
              <th scope="col" className="w-16 py-2 text-center font-medium text-lime">
                Pro
              </th>
            </tr>
          </thead>
          <tbody>
            {SHORT_COMPARE.map((row) => (
              <tr key={row.label} className="border-t border-divider">
                <th scope="row" className="py-3 pr-2 text-left text-sm font-normal text-text-1">
                  {row.label}
                </th>
                <td className="text-center">
                  {typeof row.free === 'string' ? (
                    <span className="text-xs text-text-2">{row.free}</span>
                  ) : row.free ? (
                    <span role="img" aria-label="Included">
                      <Check className="mx-auto size-4 text-text-1" aria-hidden />
                    </span>
                  ) : (
                    <span role="img" aria-label="Not included">
                      <Minus className="mx-auto size-4 text-text-3" aria-hidden />
                    </span>
                  )}
                </td>
                <td className="text-center">
                  <span role="img" aria-label="Included">
                    <Check className="mx-auto size-4 text-lime" aria-hidden />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
