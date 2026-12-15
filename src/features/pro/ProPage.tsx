import { ProIcon } from '@/components/ui/BrandIcons';
import { useSignUpPath } from '@/features/account/signUpPath';
import { FREE_PROGRESS_DAYS } from '@/domain/entitlement/limits';
import { useMemo, type ReactNode } from 'react';
import { CalendarCheck, Check, ChevronDown, FlaskConical, Lock, Minus, Sparkles, Target, TrendingUp, Zap, UtensilsCrossed } from 'lucide-react';
import { useAccount } from '@/app/account';
import { useEntitlement, type EntitlementView } from '@/app/entitlement';
import { formatRupees, perMonth, usePlans, type BillingPlan } from '@/app/billing';
import { IS_NATIVE } from '@/app/platform';
import { LegalLinks } from '@/features/legal/LegalPage';
import { ProMemberSection, ProNextSteps } from './ProMember';
import { AiLimitsCompare } from './AiLimitNote';
import { PlansSection } from './Plans';
import { ButtonLink } from '@/components/ui/Button';
import {
  Badge,
  Card,
  IconTile,
  InlineNotice,
  ProgressBar,
  PushedHeader,
  Skeleton,
  TextLink,
} from '@/components/kit';
import { buttonClasses } from '@/components/ui/buttonStyles';
import { usePreferences, useTrainingData } from '@/data/hooks';
import { buildProgress } from '@/domain/analytics/progress';
import {
  formatRemaining,
  PRO_FEATURES,
  TRIAL_HOURS,
  type ProFeature,
} from '@/domain/entitlement/entitlement';
import { cn } from '@/lib/cn';
import { formatCalendarDate, formatDateInSentence, pluralize } from '@/lib/format';
import { useNow } from '@/lib/useNow';

const TRIAL_DAYS = Math.round(TRIAL_HOURS / 24);

const time = (d: Date) =>
  d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });

const endedOn = (d: Date) => {
  const t = formatDateInSentence(d);
  return t === 'today' || t === 'yesterday' ? t : `on ${t}`;
};

/**
 * The Pro page. It sells with the person's own numbers and plain facts: what Pro adds, what
 * stays free for good, and a trial with no payment details. No invented reviews, counters,
 * deadlines or prices: plans and prices arrive with automatic billing.
 */
export function ProPage() {
  const account = useAccount();
  const entitlement = useEntitlement();
  const plans = usePlans();
  const signedIn = account.status === 'signedIn';
  const unavailable = account.status === 'unavailable';
  // A trial is still a sale: the hero keeps its offer until Pro is paid for.
  const hasPro =
    signedIn && entitlement.pro && !entitlement.loading && entitlement.plan !== 'trial';
  // A member is not sold to again: they get their membership, not the pitch.
  if (hasPro) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-8 pb-8">
        <PushedHeader backLabel="More" backTo="/more" />
        <ProMemberSection entitlement={entitlement} />
        <ProNextSteps />
        <YourNumbers hasPro />
        <PlansSection entitlement={entitlement} />
        <Evidence />
        <LegalLinks className="justify-center" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 pb-8">
      <div>
        <PushedHeader backLabel="More" backTo="/more" />
        <Hero
          fromMonthly={
            // The store apps quote only the store's own prices, in the plans below.
            !IS_NATIVE && plans && plans.length > 0
              ? formatRupees(Math.round(Math.min(...plans.map(perMonth)) * 100) / 100)
              : null
          }
          hasPro={hasPro}
          signedIn={signedIn}
          unavailable={unavailable}
        />
      </div>

      {unavailable ? (
        <InlineNotice icon={<Lock />}>
          Accounts are not set up in this version of the app, so Pro is not available yet. Every
          free feature works on this device.
        </InlineNotice>
      ) : null}

      {/* Price first, then what it buys (owner request, UI v3 A4): the plans, then where this
          account stands, then their own numbers, then everything Pro includes. */}
      {!unavailable ? <PlansSection entitlement={entitlement} /> : null}
      {signedIn ? <PlanCard entitlement={entitlement} /> : null}

      <YourNumbers hasPro={hasPro} />
      <InsightPreview />
      <Pillars />
      <Compare />
      <Evidence />

      <Faq plans={IS_NATIVE ? null : plans} />
      {!unavailable && !entitlement.loading && signedIn ? (
        <a href="#get-pro" className={buttonClasses({ size: 'lg', block: true }, 'tab:w-fit')}>
          {entitlement.plan === 'trial' ? 'Keep Pro after your trial' : 'Choose a plan'}
        </a>
      ) : null}
      <LegalLinks className="justify-center" />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Hero

function Hero({
  fromMonthly,
  hasPro,
  signedIn,
  unavailable,
}: {
  fromMonthly: string | null;
  hasPro: boolean;
  signedIn: boolean;
  unavailable: boolean;
}) {
  const signUpTo = useSignUpPath('/pro');
  return (
    <section aria-labelledby="pro-hero-title" className="flex flex-col gap-5">
      <Badge tone="lime" icon={<ProIcon />} className="w-fit">
        Macrotrophy Pro
      </Badge>
      <div>
        <h1 id="pro-hero-title" className="type-display text-text-1 [text-wrap:balance]">
          {hasPro ? 'Your training, fully analysed' : 'Stop guessing. Start progressing.'}
        </h1>
        <p className="type-body mt-2 max-w-[56ch] text-text-2">
          Pro reads every set you log and tells you when to add weight, which lifts have stalled,
          and what to eat. Every number comes from your own sets and a published formula.
        </p>
        {fromMonthly && !hasPro && !unavailable ? (
          <p className="mt-3 flex flex-wrap items-baseline gap-x-2" data-pro-price>
            <span className="type-meta text-text-2">From</span>
            <span className="type-metric tabular text-text-1">{fromMonthly}</span>
            <span className="type-subhead text-text-2">a month · cancel any time</span>
          </p>
        ) : null}
      </div>

      {hasPro ? null : unavailable ? null : !signedIn ? (
        <div className="flex flex-col gap-3">
          <ButtonLink to={signUpTo} size="lg" block className="tab:w-fit">
            Try Pro free for {TRIAL_DAYS} days
          </ButtonLink>
          <p className="type-meta text-text-2">
            Free account. No payment details. The trial ends on its own.
            {fromMonthly ? ` Plans from ${fromMonthly} a month after that.` : ''}{' '}
            <TextLink to="/sign-in?next=/pro" small className="align-baseline">
              Sign in
            </TextLink>
          </p>
        </div>
      ) : null}
    </section>
  );
}

/** Three example outputs, so the page shows what Pro says rather than describing it. */
function InsightPreview() {
  const items: { icon: ReactNode; title: string; detail: string }[] = [
    {
      icon: <TrendingUp />,
      title: 'Bench press: add weight next time',
      detail: 'Top of 6 to 10 reps on every set at RIR 2',
    },
    {
      icon: <Zap />,
      title: 'Squat has stalled for 3 weeks',
      detail: 'Try a new rep range for the next block',
    },
    {
      icon: <Target />,
      title: 'Goal on course for 14 March',
      detail: 'At your current rate of progress',
    },
  ];
  return (
    <figure className="rounded-card bg-surface p-2">
      <ul className="flex flex-col gap-1.5">
        {items.map((it, i) => (
          <li
            key={it.title}
            className={cn(
              'pro-rise flex items-center gap-3 rounded-nested bg-surface-2 px-3.5 py-3',
              i === 1 && 'tab:ml-6',
              i === 2 && 'tab:ml-12',
            )}
            style={{ animationDelay: `${i * 90}ms` }}
          >
            <IconTile pro icon={it.icon} />
            <span className="min-w-0">
              <span className="type-headline block text-text-1">{it.title}</span>
              <span className="type-meta block text-text-2">{it.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <figcaption className="type-caption px-2 pt-2 text-text-2">
        Examples of what Pro tells you. Yours come from your own sets.
      </figcaption>
    </figure>
  );
}

// ---------------------------------------------------------------------------------------------
// Plan status

function PlanCard({ entitlement: e }: { entitlement: EntitlementView }) {
  if (e.loading) {
    return (
      <div aria-busy aria-label="Checking your plan">
        <Skeleton height="8.5rem" radius="panel" />
      </div>
    );
  }

  let badge: ReactNode;
  let title: string;
  let detail: string;
  let progress: number | null = null;
  if (e.unknown) {
    badge = <Badge>Offline</Badge>;
    title = 'Your plan could not be checked';
    detail =
      'Connect to the internet and your plan shows here. Nothing about it has changed, and everything you logged is safe.';
  } else if (e.plan === 'founding') {
    badge = <Badge tone="lime">Pro</Badge>;
    title = 'Pro is active';
    detail = 'Every Pro feature is on for your account.';
  } else if (e.plan === 'pro' && e.proEndsAt) {
    badge = <Badge tone="lime">Pro</Badge>;
    title = 'Pro is active';
    detail = `${formatRemaining(e.remainingMs ?? 0)} left. Active until ${formatCalendarDate(e.proEndsAt)}, ${time(e.proEndsAt)}.`;
  } else if (e.plan === 'trial' && e.trialEndsAt) {
    badge = <Badge tone="lime">Trial</Badge>;
    title = `Free trial: ${formatRemaining(e.remainingMs ?? 0)} left`;
    detail = `Every Pro feature is on until ${formatCalendarDate(e.trialEndsAt)}, ${time(e.trialEndsAt)}. After that, everything you logged stays and every free feature keeps working.`;
    progress = 1 - (e.remainingMs ?? 0) / ((e.trialHours ?? TRIAL_HOURS) * 3_600_000);
  } else if (e.proEnded && e.proEndsAt) {
    badge = <Badge>Pro ended</Badge>;
    title = 'Your Pro has ended';
    detail = `It ended ${endedOn(e.proEndsAt)}. Everything you logged is still here, and all free features keep working.`;
  } else if (e.trialEndsAt) {
    badge = <Badge>Trial ended</Badge>;
    title = 'Your free trial has ended';
    detail = `It ended ${endedOn(e.trialEndsAt)}. Everything you logged is still here, and all free features keep working.`;
  } else {
    badge = <Badge>Free</Badge>;
    title = 'Free plan';
    detail = 'Every free feature is yours to keep.';
  }

  return (
    <Card aria-labelledby="plan-title">
      {badge}
      <h2 id="plan-title" className="type-title mt-3 text-text-1">
        {title}
      </h2>
      <p className="type-meta mt-1 text-text-2">{detail}</p>
      {progress !== null ? (
        <ProgressBar value={progress} label="Trial used" className="mt-4" />
      ) : null}
      {e.offline ? (
        <p className="type-meta mt-3 text-text-2">
          Showing your plan as of the last check. It updates when you are back online.
        </p>
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The person's own numbers

/** Counts from the person's own log: what Pro has found, without the details behind the gate. */
function YourNumbers({ hasPro }: { hasPro: boolean }) {
  const training = useTrainingData();
  const prefs = usePreferences();
  const now = useNow();
  const model = useMemo(
    () =>
      training.data && training.data.workouts.length > 0
        ? buildProgress(training.data, {
            range: 'all',
            exerciseId: null,
            now,
            weekStartsOn: prefs.weekStartsOn,
            unit: prefs.weightUnit,
          })
        : null,
    [training.data, now, prefs.weekStartsOn, prefs.weightUnit],
  );
  if (!model || !model.hasAnyData) return null;

  const tiles = [
    {
      n: model.progression.length,
      label:
        model.progression.length === 1
          ? 'lift ready for more weight'
          : 'lifts ready for more weight',
    },
    {
      n: model.plateaus.length,
      label: model.plateaus.length === 1 ? 'lift has stalled' : 'lifts have stalled',
    },
    {
      n: model.strength.levels.length,
      label:
        model.strength.levels.length === 1
          ? 'lift with a strength level'
          : 'lifts with a strength level',
    },
    {
      n: model.records.length,
      label: model.records.length === 1 ? 'personal record found' : 'personal records found',
    },
  ].filter((t) => t.n > 0);
  if (tiles.length === 0) return null;

  return (
    <section aria-labelledby="your-numbers-title">
      <h2 id="your-numbers-title" className="type-section text-text-1">
        In your training right now
      </h2>
      <p className="type-meta mt-1 text-text-2">
        Worked out on this device from {pluralize(model.sessionsInWindow, 'workout')} you logged.
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-card bg-surface p-4">
            <dd className="type-stat tabular text-text-1">{t.n}</dd>
            <dt className="type-meta mt-1 text-text-2">{t.label}</dt>
          </div>
        ))}
      </dl>
      <p className="type-meta mt-3 text-text-2">
        {hasPro
          ? 'Open Progress to see each one and what to do next.'
          : 'They are in your log already. Pro shows you which ones, and exactly what to do next.'}
      </p>
      {hasPro ? (
        <TextLink to="/progress" chevron small className="mt-1">
          Open Progress
        </TextLink>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// What Pro adds

const PILLARS: { icon: ReactNode; title: string; line: string; features: ProFeature[] }[] = [
  {
    icon: <TrendingUp />,
    title: 'Know your next move',
    line: 'Walk into every session knowing what to lift.',
    features: ['progression', 'plateaus', 'weekly_checkin', 'ai_coach'],
  },
  {
    icon: <Sparkles />,
    title: 'See the whole picture',
    line: 'Months of training, not just this week.',
    features: ['long_range', 'muscle_balance', 'training_balance', 'strength_levels'],
  },
  {
    icon: <UtensilsCrossed />,
    title: 'Log food in seconds',
    line: 'Say what you ate. Macrotrophy AI finds it and does the maths.',
    features: ['ai_food', 'food_insights'],
  },
  {
    icon: <CalendarCheck />,
    title: 'Stay on course',
    line: 'A date for every goal, and a record of how you got there.',
    features: ['goal_projection', 'recaps'],
  },
];

function Pillars() {
  return (
    <section aria-labelledby="pillars-title">
      <h2 id="pillars-title" className="type-section text-text-1">
        Everything in Pro
      </h2>
      <div className="mt-4 grid gap-3 tab:grid-cols-2">
        {PILLARS.map((p) => (
          <Card key={p.title} className="flex flex-col">
            <IconTile pro icon={p.icon} />
            <h3 className="type-headline mt-3 text-text-1">{p.title}</h3>
            <p className="type-meta mt-0.5 text-text-2">{p.line}</p>
            <ul className="mt-4 flex flex-col gap-3 border-t-[0.5px] border-divider pt-4">
              {p.features.map((f) => (
                <li key={f} className="flex gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-text-1" aria-hidden />
                  <span className="min-w-0">
                    <span className="type-meta block font-semibold text-text-1">
                      {PRO_FEATURES[f].title}
                    </span>
                    <span className="type-meta block text-text-2">
                      {PRO_FEATURES[f].description}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </section>
  );
}

/** What each plan includes, as outcomes; a string in Free means a smaller amount. */
const COMPARE: { label: string; free: boolean | string }[] = [
  { label: 'Workout logging and full history', free: true },
  { label: 'Routines', free: '2' },
  { label: 'Indian food logging with calories', free: true },
  { label: 'Protein, carbs, fat and fibre for meals and the day', free: true },
  { label: 'Daily food analysis and Eat next', free: false },
  { label: PRO_FEATURES.usual_meals.title, free: false },
  { label: PRO_FEATURES.recipe_builder.title, free: false },
  { label: 'Groups', free: '1 (Pro 10)' },
  { label: 'The global leaderboard', free: true },
  { label: 'Progress', free: 'Last 7 days' },
  { label: PRO_FEATURES.gym_tools.title + ': plates, warm-ups, supersets, swaps', free: false },
  { label: 'Duels a week', free: '1 (Pro 3)' },
  { label: 'Story card designs', free: '3 of 7' },
  { label: 'Body weight, goals and progress photos', free: true },
  { label: PRO_FEATURES.body_measurements.title, free: false },
  { label: 'See routines on the boards', free: true },
  { label: PRO_FEATURES.copy_routines.title, free: false },
  { label: 'A crown next to your name on every board', free: false },
  { label: PRO_FEATURES.adaptive_plan.title, free: false },
  { label: 'Macrotrophy AI: chat, food by text, photo, label and menu', free: false },
  { label: PRO_FEATURES.meal_plan.title, free: false },
  { label: PRO_FEATURES.weekly_report.title, free: false },
  { label: PRO_FEATURES.plateaus.title + ' and progression suggestions', free: false },
  { label: 'Strength levels, balance and sets per muscle', free: false },
  { label: PRO_FEATURES.food_insights.title, free: false },
  { label: '90-day and all-time trends, goal projections', free: false },
];

function Compare() {
  return (
    <section aria-labelledby="compare-title">
      <h2 id="compare-title" className="type-section text-text-1">
        Free and Pro
      </h2>
      <p className="type-meta mt-1 text-text-2">
        Free is a complete logger. Pro thinks for you every week.
      </p>
      <Card flush className="mt-4 overflow-hidden">
        <table className="w-full border-collapse">
          <caption className="sr-only">What the free plan and Pro include</caption>
          <thead>
            <tr className="type-caption text-text-2">
              <th scope="col" className="px-4 py-3 text-left font-semibold">
                Feature
              </th>
              <th scope="col" className="w-16 py-3 text-center font-semibold">
                Free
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
            {COMPARE.map((row) => (
              <tr key={row.label} className="border-t-[0.5px] border-divider">
                <th scope="row" className="type-meta px-4 py-3 text-left font-medium text-text-1">
                  {row.label}
                </th>
                <td className="text-center">
                  {typeof row.free === 'string' ? (
                    <span className="type-caption text-text-2">{row.free}</span>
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
                <td className="bg-lime-dim text-center">
                  <span role="img" aria-label="Included">
                    <Check className="mx-auto size-4 text-lime" aria-hidden />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="type-meta mt-3 text-text-2">Your workout history always stays free.</p>
      <AiLimitsCompare className="mt-6" />
    </section>
  );
}

function Evidence() {
  return (
    <Card className="flex items-start gap-4">
      <IconTile icon={<FlaskConical />} />
      <div className="min-w-0">
        <h2 className="type-headline text-text-1">Built on research, not hype</h2>
        <p className="type-meta mt-1 text-text-2">
          Every number Pro shows uses a published method, and the app shows you the formula and the
          studies behind it. No black box, and no AI guessing at your numbers.
        </p>
        <TextLink to="/science" chevron small className="mt-1">
          How every number is calculated
        </TextLink>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// Getting Pro

// ---------------------------------------------------------------------------------------------
// Questions

function Faq({ plans }: { plans: BillingPlan[] | null }) {
  const priced = (plans ?? []).map((p) => `${p.label} ${formatRupees(p.priceInr)}`).join(', ');
  const items: [string, string][] = [
    [
      'What happens when the trial or Pro ends?',
      `Nothing you logged is lost or locked. Logging, routines, your full history, records, body metrics and the last ${FREE_PROGRESS_DAYS} days of progress keep working. Only the Pro analysis pauses, and it comes back the moment Pro is on again.`,
    ],
    [
      'Do I need to enter payment details for the trial?',
      `No. Create a free account and every Pro feature is on for ${TRIAL_DAYS} days. When the trial ends, nothing is charged unless you chose a plan.`,
    ],
    [
      'Which plans are there?',
      priced
        ? `${priced}. Longer plans cost less per month. Every plan includes every Pro feature.`
        : 'Monthly, 3 months and yearly, at the prices shown above. Every plan includes every Pro feature.',
    ],
    IS_NATIVE
      ? [
          'Does it renew? Can I cancel?',
          'Each plan renews automatically until you cancel. Cancel any time in your Apple ID subscriptions (Settings, your name, Subscriptions) at least 24 hours before it renews, and Pro stays on until the end of what you paid for.',
        ]
      : [
          'Does it renew? Can I cancel?',
          'Choose either. Auto-renew keeps Pro going so it never stops mid-training; cancel any time on this page and you are not charged again, with Pro on until the end of what you paid for. Pay once is a single payment with no mandate: Pro runs for that period and stops by itself.',
        ],
    IS_NATIVE
      ? [
          'How do I pay, and is it safe?',
          'Through the App Store, with your Apple ID. Macrotrophy never sees your card details.',
        ]
      : [
          'How do I pay, and is it safe?',
          'Through Razorpay, a regulated Indian payment gateway: UPI, UPI autopay, cards and net banking. Macrotrophy never sees your card number or UPI PIN.',
        ],
    [
      'Can I use Pro on more than one device?',
      'Yes. Pro belongs to your account, and your workouts sync to every device you sign in on.',
    ],
  ];
  return (
    <section aria-labelledby="faq-title">
      <h2 id="faq-title" className="type-section text-text-1">
        Questions
      </h2>
      <div className="mt-4 divide-y-[0.5px] divide-divider rounded-card bg-surface px-4">
        {items.map(([q, a]) => (
          <details key={q} className="group">
            <summary className="pressable chrome flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 [&::-webkit-details-marker]:hidden">
              <span className="type-headline text-text-1">{q}</span>
              <ChevronDown
                className="size-5 shrink-0 text-text-2 transition-transform group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <p className="type-meta pb-4 text-text-2">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
