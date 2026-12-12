import { useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { Droplet, EyeOff, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { PrimaryButton, SecondaryButton, Switch, TextField } from '@/components/kit';
import { ChoiceList, ObPrimary, ObScreen, ObSecondary } from '@/features/onboarding/ui';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { setUpHealth } from '@/data/repositories/health';
import type {
  CycleContext,
  HARD_DAYS,
  HEALTH_MODULES,
  PERIOD_PRODUCTS,
  STATED_LENGTHS,
} from '@/domain/models/schemas';
import { safeNext } from '@/features/account/next';
import { cn } from '@/lib/cn';
import {
  CONTEXT_OPTIONS,
  HARD_DAY_LABEL,
  hasPeriods,
  LENGTH_LABEL,
  MODULE_LABEL,
  PRODUCT_LABEL,
  SYMPTOM_LABEL,
} from './copy';
import { Under18Notice } from './parts';
import { confirmAdult, declineInvite, useCycle } from './useCycle';

type Step = 'invite' | 'age' | 'young' | 'help' | 'cycle' | 'details' | 'hard' | 'privacy';
type Module = (typeof HEALTH_MODULES)[number];
type HardDay = (typeof HARD_DAYS)[number];
type Product = (typeof PERIOD_PRODUCTS)[number];
type Length = (typeof STATED_LENGTHS)[number];

/** Symptoms asked in setup ("What usually bothers you most?"), heavy flow included. */
const USUAL = ['cramps', 'tiredness', 'headache', 'back_pain', 'bloating', 'low_mood'] as const;

/** Methods with a predicted window ask for the last start and the usual length. */
const ASKS_LENGTH: CycleContext[] = ['regular', 'copper_coil'];

/**
 * Setting up cycle and health (plan "Macrotrophy for women", section 6.1): the invitation, then
 * four short screens where every question can be skipped. Nothing is saved until Start.
 * `?intro=1` shows the invitation first (right after account setup); `next` is where she goes
 * after (default the Cycle and health page).
 */
export function CycleSetupPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'), '/cycle');
  const intro = params.get('intro') === '1';
  const navigate = useNavigate();
  const toast = useToast();
  const cycle = useCycle();

  const [steps, setSteps] = useState<Step[] | null>(null);
  const [at, setAt] = useState(0);
  const [modules, setModules] = useState<Module[]>(['tracking', 'weight']);
  const [context, setContext] = useState<CycleContext | null>(null);
  const [lastStart, setLastStart] = useState('');
  const [noMemory, setNoMemory] = useState(false);
  const [length, setLength] = useState<Length | null>(null);
  const [hard, setHard] = useState<HardDay[]>([]);
  const [usual, setUsual] = useState<string[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [discreet, setDiscreet] = useState(false);
  const [busy, setBusy] = useState(false);
  const today = cycle.today;

  if (cycle.loading) return <div className="min-h-dvh bg-bg" />;
  // Already set up and on: nothing to set up again.
  if (cycle.on && !busy) return <Navigate to={next} replace />;
  if (cycle.audience === 'hidden') return <Navigate to={next} replace />;

  const plan: Step[] = steps ?? [
    ...(intro ? (['invite'] as Step[]) : []),
    ...(cycle.audience === 'under_18'
      ? (['young'] as Step[])
      : cycle.audience === 'ask_age'
        ? (['age'] as Step[])
        : (['help', 'cycle', 'hard', 'privacy'] as Step[])),
  ];
  const step = plan[Math.min(at, plan.length - 1)]!;
  const withPeriods = context ? hasPeriods(context) : true;
  const flow = (after: Step[]) => setSteps([...plan.slice(0, at + 1), ...after]);

  const forward = () => {
    // Part A (the method) leads to part B (her cycle details) whenever her method has bleeds,
    // so follow-up questions are never hidden under the button (design audit, December 2026).
    if (step === 'cycle' && context && !hasPeriods(context)) {
      setSteps([...plan.slice(0, at + 1), 'privacy']);
      setAt((i) => i + 1);
      return;
    }
    if (step === 'cycle' && context && hasPeriods(context)) {
      setSteps([...plan.slice(0, at + 1), 'details', 'hard', 'privacy']);
    }
    setAt((i) => i + 1);
  };
  const back = () => (at > 0 ? setAt((i) => i - 1) : navigate(-1));

  async function start() {
    if (!context) return;
    setBusy(true);
    try {
      await setUpHealth(
        db,
        {
          context,
          statedLength: ASKS_LENGTH.includes(context) ? length : null,
          lastStart: withPeriods && !noMemory && lastStart ? lastStart : null,
          hardDays: withPeriods ? hard : [],
          usualSymptoms: withPeriods ? usual : [],
          products: withPeriods ? products : [],
          modules,
          predictionOn: true,
          discreet,
          aiConsent: false,
          shading: false,
        },
        today,
      );
      toast('Cycle and health is set up');
      navigate(next === '/cycle' ? '/cycle' : next, { replace: true });
    } catch {
      toast('Could not save. Try again.');
      setBusy(false);
    }
  }

  const footer: ReactNode =
    step === 'invite' ? (
      <>
        <PrimaryButton block onClick={() => setAt((i) => i + 1)} data-cycle-start-setup>
          Set it up (1 minute)
        </PrimaryButton>
        <SecondaryButton
          block
          onClick={() => {
            void declineInvite();
            navigate(next, { replace: true });
          }}
          data-cycle-not-now
        >
          Not now
        </SecondaryButton>
      </>
    ) : step === 'age' ? (
      <>
        <PrimaryButton
          block
          onClick={() => {
            void confirmAdult();
            flow(['help', 'cycle', 'hard', 'privacy']);
            setAt((i) => i + 1);
          }}
          data-cycle-adult
        >
          Yes, I’m 18 or over
        </PrimaryButton>
        <SecondaryButton
          block
          onClick={() => {
            flow(['young']);
            setAt((i) => i + 1);
          }}
        >
          No, I’m under 18
        </SecondaryButton>
      </>
    ) : step === 'young' ? (
      <PrimaryButton
        block
        onClick={() => navigate(next === '/cycle' ? '/' : next, { replace: true })}
      >
        Continue
      </PrimaryButton>
    ) : step === 'privacy' ? (
      <PrimaryButton block onClick={() => void start()} loading={busy} data-cycle-finish>
        Start
      </PrimaryButton>
    ) : (
      <>
        <ObPrimary disabled={step === 'cycle' && !context} onClick={forward} data-cycle-continue>
          {step === 'cycle' && context && hasPeriods(context) ? 'Next: cycle details' : 'Continue'}
        </ObPrimary>
        {step === 'cycle' || step === 'details' ? null : (
          <ObSecondary onClick={forward}>Skip</ObSecondary>
        )}
      </>
    );

  const counted: Step = step === 'details' ? 'cycle' : step;
  return (
    <div data-cycle-setup={step}>
      <ObScreen
        onBack={step !== 'invite' ? back : undefined}
        aside={
          plan.length > 1 && step !== 'invite' && step !== 'young' && step !== 'age' ? (
            <span className="type-meta tabular text-text-2" aria-live="polite">
              {plan.filter((s): s is Step => s !== 'invite' && s !== 'details').indexOf(counted) + 1} of{' '}
              {plan.filter((s): s is Step => s !== 'invite' && s !== 'details').length}
            </span>
          ) : null
        }
        footer={footer}
      >

          {step === 'invite' ? <Invite /> : null}

          {step === 'age' ? (
            <Question title="Are you 18 or over?">
              <p className="type-body text-text-2">
                Tracking your cycle is for adults for now. We ask once.
              </p>
            </Question>
          ) : null}

          {step === 'young' ? <Under18Notice /> : null}

          {step === 'help' ? (
            <Question title="What would help?" sub="Pick any. You can change this later.">
              <ChoiceList
                label="What would help"
                multiple
                value={modules}
                onChange={(m: Module) =>
                  setModules((x) => (x.includes(m) ? x.filter((y) => y !== m) : [...x, m]))
                }
                choices={(Object.keys(MODULE_LABEL) as Module[]).map((m) => ({
                  value: m,
                  label: MODULE_LABEL[m].label,
                  detail: MODULE_LABEL[m].later ? 'Coming soon' : undefined,
                }))}
              />
              <p className="type-meta mt-4 text-text-2">
                We’ll turn the coming ones on for you when they arrive.
              </p>
            </Question>
          ) : null}

          {step === 'cycle' ? (
            <Question
              title="Your cycle right now"
              sub="Choose what best describes your current situation. No brands or doses."
            >
              <ChoiceList
                label="Your cycle right now"
                value={context}
                onChange={(v: CycleContext) => setContext(v)}
                choices={CONTEXT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              />
            </Question>
          ) : null}

          {step === 'details' && context ? (
            <Question
              title="Tell us about your cycle"
              sub="Share what you know. It’s okay if you’re unsure."
            >
              <div className="flex flex-col gap-7">
                <div>
                  <TextField
                    look="auth"
                    label={context === 'pill' ? 'Last bleed start' : 'Last period start'}
                    type="date"
                    value={noMemory ? '' : lastStart}
                    max={today}
                    disabled={noMemory}
                    onChange={(e) => setLastStart(e.target.value)}
                    className="[&_input]:[color-scheme:dark]"
                    data-last-start
                  />
                  <label className="mt-3 flex min-h-11 items-center gap-3 text-[0.9375rem] text-text-1">
                    <input
                      type="checkbox"
                      className="size-5 accent-[var(--lime)]"
                      checked={noMemory}
                      onChange={(e) => setNoMemory(e.target.checked)}
                      data-no-memory
                    />
                    I don’t remember
                  </label>
                </div>
                {ASKS_LENGTH.includes(context) ? (
                  <div>
                    <p className="mb-2 text-sm leading-5 font-medium text-text-1/80">
                      Usual cycle length
                    </p>
                    <div
                      role="radiogroup"
                      aria-label="Usual cycle length"
                      className="grid grid-cols-2 gap-2"
                    >
                      {(Object.keys(LENGTH_LABEL) as Length[]).map((v) => {
                        const on = length === v;
                        return (
                          <button
                            key={v}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => setLength(on ? null : v)}
                            className={cn(
                              'pressable min-h-12 rounded-[0.75rem] px-3 text-[0.9375rem] font-medium transition-colors',
                              v === 'unknown' && 'col-span-2',
                              on
                                ? 'bg-lime-dim text-text-1 ring-1 ring-lime ring-inset'
                                : 'bg-surface text-text-1 ring-1 ring-border-strong ring-inset',
                            )}
                            data-length={v}
                          >
                            {LENGTH_LABEL[v]}
                          </button>
                        );
                      })}
                    </div>
                    <p className="type-meta mt-2 text-text-2">
                      From the start of one period to the start of the next.
                    </p>
                  </div>
                ) : null}
              </div>
            </Question>
          ) : null}

          {step === 'hard' ? (
            <Question
              title="Your usual hard days"
              sub="So the app can help from your first week. Your own logs take over later."
            >
              <div className="flex flex-col gap-7">
                <div>
                  <p className="type-subhead mb-2 font-semibold text-text-1">
                    Which days are usually hardest?
                  </p>
                  <ChoiceRow
                    label="Hardest days"
                    options={(Object.keys(HARD_DAY_LABEL) as HardDay[]).map((v) => ({
                      value: v,
                      label: HARD_DAY_LABEL[v],
                    }))}
                    value={hard}
                    onToggle={(v) =>
                      setHard((x) =>
                        v === 'none'
                          ? x.includes('none')
                            ? []
                            : ['none']
                          : x.includes(v)
                            ? x.filter((y) => y !== v)
                            : [...x.filter((y) => y !== 'none'), v],
                      )
                    }
                  />
                </div>
                <div>
                  <p className="type-subhead mb-2 font-semibold text-text-1">
                    What usually bothers you most?
                  </p>
                  <ChoiceRow
                    label="What bothers you most"
                    options={[
                      ...USUAL.map((v) => ({ value: v as string, label: SYMPTOM_LABEL[v] })),
                      { value: 'heavy_flow', label: 'Heavy flow' },
                      { value: 'nothing', label: 'Nothing much' },
                    ]}
                    value={usual}
                    onToggle={(v) =>
                      setUsual((x) =>
                        v === 'nothing'
                          ? x.includes('nothing')
                            ? []
                            : ['nothing']
                          : x.includes(v)
                            ? x.filter((y) => y !== v)
                            : [...x.filter((y) => y !== 'nothing'), v],
                      )
                    }
                  />
                </div>
                <div>
                  <p className="type-subhead mb-2 font-semibold text-text-1">What do you use?</p>
                  <ChoiceRow
                    label="What you use"
                    options={(Object.keys(PRODUCT_LABEL) as Product[]).map((v) => ({
                      value: v,
                      label: PRODUCT_LABEL[v],
                    }))}
                    value={products}
                    onToggle={(v) =>
                      setProducts((x) => (x.includes(v) ? x.filter((y) => y !== v) : [...x, v]))
                    }
                  />
                  <p className="type-meta mt-2 text-text-3">
                    This sets how you log flow. You can change it any time.
                  </p>
                </div>
              </div>
            </Question>
          ) : null}

          {step === 'privacy' ? (
            <Question title="Private, in plain words">
              <ul className="flex flex-col gap-4">
                <Pledge icon={<Lock />} title="Only you can read it">
                  Saved to your account so it is on every device you sign in on. Nobody else can
                  read it, including other members.
                </Pledge>
                <Pledge icon={<ShieldCheck />} title="Never shared">
                  Never in Community, groups, leaderboards, share cards or your weekly report, and
                  never sent to Macrotrophy AI.
                </Pledge>
                <Pledge icon={<Sparkles />} title="Delete any time">
                  One tap on the page deletes all of it, on every device.
                </Pledge>
              </ul>
              <div className="mt-8 flex items-center gap-3 rounded-card bg-surface px-4 py-3.5">
                <EyeOff className="size-5 shrink-0 text-text-2" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span id="discreet-label" className="type-headline block text-text-1">
                    Discreet mode
                  </span>
                  <span className="type-meta block text-text-2">
                    Nothing about periods on Home, and the page is called “Health” in More.
                  </span>
                </span>
                <Switch
                  checked={discreet}
                  onChange={setDiscreet}
                  aria-labelledby="discreet-label"
                />
              </div>
            </Question>
          ) : null}

      </ObScreen>
    </div>
  );
}

/** The invitation: what it does, in her terms, and that it is private. Shown once. */
function Invite() {
  return (
    <section aria-labelledby="cycle-invite" className="flex flex-col gap-6">
      <span
        aria-hidden
        className="flex size-14 items-center justify-center rounded-[1.25rem] bg-lime-dim text-lime"
      >
        <Droplet className="size-7" />
      </span>
      <div>
        <h1 id="cycle-invite" className="type-display text-text-1 [text-wrap:balance]">
          Your training and food, read with your cycle
        </h1>
        <p className="type-body mt-3 text-text-2">
          Log your period and how you feel. The app learns your own pattern, keeps your monthly
          water weight from cutting your calories, and keeps an eye on your health. It never guesses
          what is happening inside your body from a calendar.
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {[
          'A calendar and your next window, from your own cycles',
          'A bleeding chart your gynaecologist will recognise',
          'No calorie cuts while you are pregnant or breastfeeding',
        ].map((t) => (
          <li key={t} className="type-body flex items-start gap-3 text-text-1">
            <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-lime" />
            {t}
          </li>
        ))}
      </ul>
      <p className="type-meta flex items-center gap-2 text-text-2">
        <Lock className="size-4 shrink-0" aria-hidden />
        Private. Never in Community, groups or Macrotrophy AI.
      </p>
    </section>
  );
}

function Question({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section aria-labelledby="cycle-question">
      <h1
        id="cycle-question"
        tabIndex={-1}
        className="type-display text-text-1 outline-none [text-wrap:balance]"
      >
        {title}
      </h1>
      {sub ? <p className="type-body mt-2 text-text-2 [text-wrap:balance]">{sub}</p> : null}
      <div className="mt-7">{children}</div>
    </section>
  );
}

function Pledge({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden
        className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-fill text-text-1 [&>svg]:size-[1.125rem]"
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="type-headline block text-text-1">{title}</span>
        <span className="type-meta block text-text-2">{children}</span>
      </span>
    </li>
  );
}

/** Wrapping pills for quick multi-choice answers (44 high, so a thumb hits them). */
export function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onToggle,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T[];
  onToggle: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(o.value)}
            className={cn(
              'pressable chrome type-subhead inline-flex min-h-11 items-center rounded-full px-4 font-semibold transition-colors',
              on ? 'bg-lime text-on-lime' : 'bg-surface-2 text-text-1',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
