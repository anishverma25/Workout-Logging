import { AiIcon, ProIcon } from '@/components/ui/BrandIcons';
import { LEARNING_WEEKS } from '@/domain/brain/limits';
import { markTourSeen } from '@/app/seenTour';
import { safeNext } from '@/features/account/next';
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import {
  BicepsFlexed,
  Bell,
  Brain,
  CalendarClock,
  Camera,
  Check,
  ChevronDown,
  Dumbbell,
  FileText,
  Flame,
  Repeat2,
  Target,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Weight,
} from 'lucide-react';
import { useAccount } from '@/app/account';
import { useAppFlags } from '@/app/flags';
import { APP_NAME } from '@/app/navigation';
import { IS_NATIVE } from '@/app/platform';
import { assignVariant, recordStep } from '@/app/onboardingEvents';
import type { Motivation, Obstacle, OnboardingAnswers } from '@/app/onboardingDraft';
import { usePageMeta } from '@/app/usePageMeta';
import { BirthDateField } from '@/components/ui/BirthDateField';
import { Switch } from '@/components/ui/List';
import { clockLabel, TIME_PATTERN } from '@/features/reminders/clock';
import { WheelPicker } from '@/components/ui/WheelPicker';
import { SYSTEM_EXERCISES, SYSTEM_EXERCISE_KEYS } from '@/data/library/exercises';
import { personalizeTemplate } from '@/data/library/programs';
import { CM_PER_INCH } from '@/data/repositories/measurements';
import { FREE_ROUTINES, TRIAL_DAYS } from '@/domain/entitlement/limits';
import { DEFAULT_SESSION, SESSION_MINUTES } from '@/domain/models/labels';
import type { Sex } from '@/domain/models/schemas';
import { Orbit } from '@/features/account/AuthWelcome';
import { BuildingPlan } from '@/features/setup/BuildingPlan';
import { RoadmapTimeline } from '@/features/setup/Roadmap';
import { milestonesFor } from '@/features/setup/roadmapPlan';
import { planNumbers, targetDate } from '@/features/setup/plan';
import { buildStages, GOAL_WORDS } from '@/features/setup/stages';
import { CreatorReviews } from '@/features/tour/Reviews';
import { cn } from '@/lib/cn';
import { ageFromBirthDate, toDateKey } from '@/lib/dates';
import { haptic } from '@/lib/haptics';
import { toDisplayWeight } from '@/lib/units';
import { DEFAULT_REMINDER_TIME, planFromAnswers } from './apply';
import {
  ACTIVITY_CHOICES,
  EQUIPMENT_CHOICES,
  EXPERIENCE_CHOICES,
  GOAL_CHOICES,
  helpCards,
  helpTitle,
  toldUs,
  type HelpIcon,
  MOTIVATION_CHOICES,
  OBSTACLE_CHOICES,
} from './copy';
import { answered, firstGap, isStep, sectionOf, shareOf, stepsFor, type Step } from './steps';
import {
  ChoiceList,
  FieldLabel,
  inputShell,
  inputText,
  NumberBox,
  ObPrimary,
  ObScreen,
  ObSecondary,
  ObTitle,
  Segmented,
} from './ui';
import { useDraft } from './useDraft';

const EXERCISE_NAME = new Map(SYSTEM_EXERCISE_KEYS.map((k, i) => [k, SYSTEM_EXERCISES[i]!.name]));
const DAYS = [2, 3, 4, 5, 6, 7] as const;
const toCm = (feet: number | null, inches: number | null) =>
  feet === null ? null : Math.round((feet * 12 + (inches ?? 0)) * CM_PER_INCH * 10) / 10;
const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/**
 * Onboarding v2 (December 2026): a new person builds their plan before making an account. The
 * screen is in the address (`/start?s=goal`), so refresh and Back work, and every answer is kept
 * on the phone as it is given. Existing members never see any of it: signed in, `/start` opens
 * the app.
 */
export function OnboardingPage() {
  usePageMeta('/start');
  const account = useAccount();
  const flags = useAppFlags();
  if (account.status === 'signedIn') return <Navigate to="/" replace />;
  if (!flags.onboarding_v2) return <Navigate to="/welcome" replace />;
  return <Flow />;
}

function Flow() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const flags = useAppFlags();
  const { draft, update, set, restart } = useDraft();
  const a = draft.answers;
  const raw = params.get('s');
  // Where a signed-out visitor was going (a deep link), kept for sign in.
  const wanted = params.get('next');
  const signInTo = wanted
    ? `/sign-in?next=${encodeURIComponent(safeNext(wanted, '/'))}`
    : '/sign-in';
  const asked = isStep(raw) ? raw : 'welcome';
  const list = stepsFor(a);
  // A screen whose earlier answers are missing (a refresh, an old link) opens the first gap.
  const gap = asked === 'welcome' ? null : firstGap(a, asked);
  const step: Step = gap ?? (list.includes(asked) ? asked : 'welcome');

  useEffect(() => {
    if (step !== asked)
      navigate({ search: step === 'welcome' ? '' : `?s=${step}` }, { replace: true });
  }, [step, asked, navigate]);

  // The furthest screen reached, so Welcome can offer to carry on there.
  useEffect(() => {
    if (step === 'welcome') return;
    recordStep(draft.id, `ob_${step}`, draft.variant ?? '');
    update((d) =>
      stepsFor(d.answers).indexOf(step) > stepsFor(d.answers).indexOf(d.step as Step)
        ? { ...d, step }
        : d,
    );
  }, [step, draft.id, draft.variant, update]);

  const at = list.indexOf(step);
  const go = (to: Step | 'save') => {
    if (to === 'save') navigate('/start/save');
    else navigate({ search: `?s=${to}` });
  };
  const next = () => go(at + 1 < list.length ? list[at + 1]! : 'save');
  const back = () => {
    const prev = list[at - 1];
    // Going back past "Building" skips it: it only plays on the way in.
    const target = prev === 'building' ? list[at - 2] : prev;
    navigate({ search: target && target !== 'welcome' ? `?s=${target}` : '' }, { replace: true });
  };
  const progress = { section: sectionOf(step), share: shareOf(step, a) };

  const plan = useMemo(() => planFromAnswers(a), [a]);
  const numbers = planNumbers(plan);

  if (step === 'welcome') {
    return (
      <Welcome
        resumable={draft.step !== 'welcome'}
        onNew={() => {
          const variant = draft.variant ?? assignVariant(draft.id, flags.paywall_test);
          update((d) => ({ ...d, variant }));
          recordStep(draft.id, 'welcome_new', variant);
          recordStep(draft.id, 'variant_assigned', variant);
          go('goal');
        }}
        onResume={() => {
          recordStep(draft.id, 'welcome_resume', draft.variant ?? '');
          go(isStep(draft.step) && draft.step !== 'welcome' ? draft.step : 'goal');
        }}
        onRestart={() => {
          const fresh = restart();
          const variant = assignVariant(fresh.id, flags.paywall_test);
          update((d) => ({ ...d, variant }));
          recordStep(fresh.id, 'welcome_new', variant);
          go('goal');
        }}
        signInTo={signInTo}
        onSignIn={() => {
          recordStep(draft.id, 'welcome_signin', draft.variant ?? '');
          // Someone who signs in has an account: later visits open sign in straight away.
          markTourSeen();
        }}
      />
    );
  }

  if (step === 'building') {
    return (
      <ObScreen progress={progress}>
        <BuildingPlan
          name={a.name}
          stages={buildStages({
            goal: plan.goal,
            trainingDays: a.trainingDays,
            sessionMinutes: a.sessionMinutes,
            equipment: a.equipment,
            kcal: numbers.kcal,
            proteinG: numbers.proteinG,
            dietType: a.dietType,
          })}
          onDone={() => navigate({ search: '?s=plan' }, { replace: true })}
        />
      </ObScreen>
    );
  }

  const ok = answered(step, a);
  const continueButton = (label = 'Continue') => (
    <ObPrimary onClick={next} disabled={!ok} data-ob-continue>
      {label}
    </ObPrimary>
  );

  switch (step) {
    case 'goal':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle
            title="What do you want most right now?"
            sub="Pick one. Your plan is built around it."
          />
          <ChoiceList
            label="Goal"
            choices={GOAL_CHOICES}
            value={a.goal}
            onChange={(v) => set('goal', v)}
          />
        </ObScreen>
      );
    case 'why':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle title="Why does this matter to you?" sub="Pick any that fit." />
          <ChoiceList
            label="Why"
            multiple
            value={a.motivation}
            onChange={(v: Motivation) =>
              set(
                'motivation',
                a.motivation.includes(v)
                  ? a.motivation.filter((x) => x !== v)
                  : [...a.motivation, v],
              )
            }
            choices={MOTIVATION_CHOICES.map((c) =>
              c.value === 'event'
                ? {
                    ...c,
                    extra: <EventDate value={a.eventDate} onChange={(v) => set('eventDate', v)} />,
                  }
                : c,
            )}
          />
        </ObScreen>
      );
    case 'obstacles':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle title="What got in the way before?" sub="Optional. Pick any." />
          <ChoiceList
            label="What got in the way"
            multiple
            value={a.obstacles}
            onChange={(v: Obstacle) =>
              set(
                'obstacles',
                a.obstacles.includes(v) ? a.obstacles.filter((x) => x !== v) : [...a.obstacles, v],
              )
            }
            choices={OBSTACLE_CHOICES}
          />
        </ObScreen>
      );
    case 'help':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton('Build my plan')}>
          <ObTitle title={helpTitle(a)} sub="Built from what you just told us." />
          <HowWeHelp a={a} />
        </ObScreen>
      );
    case 'about':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle title="About you" sub="Your plan, calories and safety rules use these." />
          <About a={a} set={set} />
        </ObScreen>
      );
    case 'experience':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle
            title="How long have you been lifting?"
            sub="Sets how many sets you do and how you add weight."
          />
          <ChoiceList
            label="Experience"
            choices={EXPERIENCE_CHOICES}
            value={a.experience}
            onChange={(v) => set('experience', v)}
          />
        </ObScreen>
      );
    case 'schedule':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle
            title="How often can you train?"
            sub="Picks your split and sizes each session to fit."
          />
          <FieldLabel>Days a week</FieldLabel>
          <div role="radiogroup" aria-label="Days a week" className="grid grid-cols-6 gap-2">
            {DAYS.map((d) => {
              const on = a.trainingDays === d;
              return (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`${d} days a week`}
                  onClick={() => set('trainingDays', d)}
                  className={cn(
                    'pressable chrome h-14 rounded-[0.75rem] text-xl font-semibold tabular transition-colors',
                    on
                      ? 'bg-lime text-on-lime'
                      : 'bg-surface text-text-1 ring-1 ring-border-strong ring-inset',
                  )}
                  data-days={d}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="mt-8">
            <FieldLabel>Time per session</FieldLabel>
            <WheelPicker
              label="Minutes per session"
              values={SESSION_MINUTES}
              value={a.sessionMinutes ?? DEFAULT_SESSION}
              onChange={(v) => set('sessionMinutes', v)}
              unit="min"
            />
            <p className="type-meta mt-2 text-center text-text-2">Include warm-up and rests.</p>
          </div>
        </ObScreen>
      );
    case 'equipment':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle title="Where do you train?" sub="Exercises are picked for what you have." />
          <ChoiceList
            label="Equipment"
            choices={EQUIPMENT_CHOICES}
            value={a.equipment}
            onChange={(v) => set('equipment', v)}
          />
        </ObScreen>
      );
    case 'body':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle title="Your body" sub="Used by the energy, BMI and strength formulas." />
          <Body a={a} set={set} />
        </ObScreen>
      );
    case 'day_food':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle title="Your day and your food" />
          <FieldLabel>Outside the gym, your day is</FieldLabel>
          <ChoiceList
            label="Daily activity"
            choices={ACTIVITY_CHOICES}
            value={a.dailyActivity}
            onChange={(v) => set('dailyActivity', v)}
          />
          <div className="mt-7">
            <FieldLabel>How do you eat?</FieldLabel>
            <Segmented
              label="How do you eat"
              value={a.dietType}
              onChange={(v) => set('dietType', v)}
              options={[
                { value: 'veg', label: 'Veg' },
                { value: 'egg', label: 'Egg' },
                { value: 'nonveg', label: 'Non-veg' },
                { value: 'jain', label: 'Jain' },
              ]}
            />
          </div>
        </ObScreen>
      );
    case 'cycle':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle
            title="Should your plan work around your cycle?"
            sub="Private to you. Never shared with the AI or the community."
          />
          <ChoiceList
            label="Cycle"
            value={a.cycleIntent}
            onChange={(v) => set('cycleIntent', v)}
            choices={[
              {
                value: 'yes',
                label: 'Yes',
                detail: 'A few private questions after you save your plan',
              },
              { value: 'no', label: 'Not now' },
            ]}
          />
          <p className="type-meta mt-4 text-text-2">Cycle tracking can be set up later.</p>
        </ObScreen>
      );
    case 'plan':
      return (
        <ObScreen
          onBack={back}
          progress={progress}
          wide
          footer={
            <>
              <ObPrimary
                onClick={() => {
                  if (a.routine === 'none') set('routine', 'template');
                  next();
                }}
                data-ob-continue
              >
                This is my plan
              </ObPrimary>
              <ObSecondary
                onClick={() => {
                  set('routine', 'none');
                  next();
                }}
                data-routine-later
              >
                Choose a routine later
              </ObSecondary>
            </>
          }
        >
          <PlanReveal a={a} />
        </ObScreen>
      );
    case 'commit':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <Commit
            a={a}
            onReminder={(time) => set('reminderTime', time)}
            onCommit={() => {
              set('committedAt', new Date().toISOString());
              // Store apps: the reminder is saved with the plan, and iOS asks once, right after
              // the person committed (the moment the reminder means something to them).
              if (__NATIVE__ && IS_NATIVE) {
                const time = a.reminderTime ?? DEFAULT_REMINDER_TIME;
                if (a.reminderTime === null) set('reminderTime', time);
                if (time !== 'off') {
                  void import('@/app/reminders')
                    .then((m) => m.askReminderPermission())
                    .catch(() => undefined);
                }
              }
            }}
          />
        </ObScreen>
      );
    case 'creators':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton()}>
          <ObTitle title="The creators who train with Macrotrophy" sub="In their own words." />
          <CreatorReviews />
        </ObScreen>
      );
    case 'stake':
      return (
        <ObScreen onBack={back} progress={progress} footer={continueButton('Save my plan')}>
          <Stake a={a} />
        </ObScreen>
      );
    default:
      return null;
  }
}

function Welcome({
  resumable,
  onNew,
  onResume,
  onRestart,
  onSignIn,
  signInTo,
}: {
  resumable: boolean;
  onNew: () => void;
  onResume: () => void;
  onRestart: () => void;
  onSignIn: () => void;
  signInTo: string;
}) {
  return (
    <div className="auth-welcome relative isolate min-h-dvh bg-bg pt-safe pb-safe" data-ob-welcome>
      <div aria-hidden className="auth-calm pointer-events-none fixed inset-0 -z-10" />
      <div
        className="relative z-10 mx-auto flex w-full max-w-[24rem] flex-col px-[max(1.25rem,env(safe-area-inset-left))] py-6 min-[375px]:px-6"
        style={{
          minHeight:
            'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="flex flex-1 flex-col justify-center">
          <div className="auth-welcome-in flex flex-col items-center text-center">
            <Orbit />
            <p className="mt-4 text-xl font-semibold text-text-1">{APP_NAME}</p>
            <h1 className="mt-3 font-display text-[2rem] leading-[2.375rem] font-bold tracking-[-0.024em] text-text-1 [text-wrap:balance]">
              Your training and your food, planned for you.
            </h1>
          </div>
          <div className="auth-welcome-in auth-welcome-in-2 mt-10 flex flex-col gap-2.5">
            {resumable ? (
              <>
                <ObPrimary onClick={onResume} data-ob-resume>
                  Continue my plan
                </ObPrimary>
                <ObSecondary onClick={onRestart} data-ob-restart>
                  Start over
                </ObSecondary>
              </>
            ) : (
              <ObPrimary onClick={onNew} data-ob-new>
                I’m new, get started
              </ObPrimary>
            )}
            <Link
              to={signInTo}
              onClick={onSignIn}
              className="pressable inline-flex min-h-11 w-full items-center justify-center rounded-[0.75rem] text-[0.9375rem] font-medium text-text-1"
              data-ob-signin
            >
              {resumable ? 'I already have an account' : 'Sign in'}
            </Link>
          </div>
        </div>
        <nav
          aria-label="Policies"
          className="auth-welcome-in auth-welcome-in-3 mt-8 flex items-center justify-center gap-5"
        >
          <Link to="/privacy" className="type-meta tap-target text-text-2 hover:text-text-1">
            Privacy
          </Link>
          <Link to="/terms" className="type-meta tap-target text-text-2 hover:text-text-1">
            Terms
          </Link>
        </nav>
      </div>
    </div>
  );
}

function EventDate({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const today = toDateKey(new Date());
  return (
    <div>
      <FieldLabel
        htmlFor="event-date"
        aside={<span className="type-meta text-text-2">Optional</span>}
      >
        When is it?
      </FieldLabel>
      <div className={cn(inputShell, 'h-12')}>
        <input
          id="event-date"
          type="date"
          min={today}
          value={value ?? ''}
          onChange={(e) =>
            onChange(e.target.value && e.target.value >= today ? e.target.value : null)
          }
          className={cn(inputText, '[color-scheme:dark]')}
          data-event-date
        />
      </div>
    </div>
  );
}

type SetAnswer = <K extends keyof OnboardingAnswers>(key: K, value: OnboardingAnswers[K]) => void;

function About({ a, set }: { a: OnboardingAnswers; set: SetAnswer }) {
  const age = a.birthDate ? ageFromBirthDate(a.birthDate) : null;
  return (
    <div className="flex flex-col gap-5">
      <div>
        <FieldLabel htmlFor="ob-name">First name</FieldLabel>
        <div className={cn(inputShell, 'h-12')}>
          <input
            id="ob-name"
            autoComplete="given-name"
            maxLength={60}
            value={a.name}
            onChange={(e) => set('name', e.target.value)}
            className={inputText}
            data-ob-name
          />
        </div>
      </div>
      <div>
        <FieldLabel>Sex</FieldLabel>
        <Segmented<Sex>
          columns="minmax(0,1fr) minmax(0,1fr) minmax(0,1.75fr)"
          label="Sex"
          value={a.sex}
          onChange={(v) => set('sex', v)}
          options={[
            { value: 'male', label: 'Male' },
            { value: 'female', label: 'Female' },
            { value: 'unspecified', label: 'Prefer not to say' },
          ]}
        />
      </div>
      <BirthDateField compact value={a.birthDate} onChange={(v) => set('birthDate', v)} />
      {age !== null && age < 13 ? (
        <p className="type-meta -mt-2 text-danger-text" role="alert">
          {APP_NAME} is for people 13 and over.
        </p>
      ) : null}
    </div>
  );
}

function Body({ a, set }: { a: OnboardingAnswers; set: SetAnswer }) {
  const [feet, setFeet] = useState<number | null>(null);
  const [inches, setInches] = useState<number | null>(null);
  const kg = a.weightUnit === 'kg';
  return (
    <div className="flex flex-col gap-6">
      <div
        className={cn(
          'grid gap-3',
          a.heightUnit === 'ft' ? 'grid-cols-1 min-[375px]:grid-cols-2' : 'grid-cols-2',
        )}
      >
        <div className="min-w-0">
          <FieldLabel
            aside={
              <div className="w-[5.5rem]">
                <Segmented
                  size="sm"
                  label="Height unit"
                  value={a.heightUnit}
                  onChange={(v) => set('heightUnit', v)}
                  options={[
                    { value: 'cm', label: 'cm' },
                    { value: 'ft', label: 'ft' },
                  ]}
                />
              </div>
            }
          >
            Height
          </FieldLabel>
          {a.heightUnit === 'cm' ? (
            <NumberBox
              label="Height in centimetres"
              hideLabel
              unit="cm"
              min={100}
              max={250}
              value={a.heightCm}
              onChange={(v) => set('heightCm', v)}
              data-ob-height
            />
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <NumberBox
                label="Feet"
                hideLabel
                unit="ft"
                decimals={false}
                min={3}
                max={8}
                value={feet}
                onChange={(v) => {
                  setFeet(v);
                  set('heightCm', toCm(v, inches));
                }}
              />
              <NumberBox
                label="Inches"
                hideLabel
                unit="in"
                min={0}
                max={11.9}
                value={inches}
                onChange={(v) => {
                  setInches(v);
                  set('heightCm', toCm(feet, v));
                }}
              />
            </div>
          )}
        </div>
        <div className="min-w-0">
          <FieldLabel
            aside={
              <div className="w-[5.5rem]">
                <Segmented
                  size="sm"
                  label="Weight unit"
                  value={a.weightUnit}
                  onChange={(v) => {
                    set('weightUnit', v);
                    set('weight', null);
                    set('targetWeight', null);
                  }}
                  options={[
                    { value: 'kg', label: 'kg' },
                    { value: 'lb', label: 'lb' },
                  ]}
                />
              </div>
            }
          >
            Weight
          </FieldLabel>
          <NumberBox
            label="Weight today"
            hideLabel
            unit={a.weightUnit}
            min={kg ? 20 : 44}
            max={kg ? 400 : 880}
            value={a.weight}
            onChange={(v) => set('weight', v)}
            data-ob-weight
          />
        </div>
      </div>

      <section aria-labelledby="extra-measures">
        <div className="mb-3 flex items-baseline gap-2">
          <h2 id="extra-measures" className="text-[0.9375rem] font-semibold text-text-1">
            Additional measurements
          </h2>
          <span className="type-meta text-text-2">Optional</span>
        </div>
        <div className="grid grid-cols-3 gap-3 max-[359px]:grid-cols-2">
          <NumberBox
            label="Target weight"
            unit={a.weightUnit}
            min={kg ? 30 : 66}
            max={kg ? 300 : 660}
            value={a.targetWeight}
            onChange={(v) => set('targetWeight', v)}
            data-target-weight
          />
          <NumberBox
            label="Waist"
            unit="cm"
            min={40}
            max={200}
            value={a.waistCm}
            onChange={(v) => set('waistCm', v)}
            data-waist
          />
          <NumberBox
            label="Body fat"
            unit="%"
            min={3}
            max={60}
            value={a.bodyFatPct}
            onChange={(v) => set('bodyFatPct', v)}
            data-body-fat
          />
        </div>
        <p className="type-meta mt-3 text-text-2">
          Target weight helps personalise your nutrition goals.
        </p>
        <p className="type-meta mt-1 text-text-2">
          Measure your waist at the navel while relaxed. Enter body fat only if known.
        </p>
      </section>
    </div>
  );
}

function PlanReveal({ a }: { a: OnboardingAnswers }) {
  const plan = planFromAnswers(a);
  const numbers = planNumbers(plan);
  const date = targetDate(plan);
  const unit = a.weightUnit;
  const template = plan.recommendation?.template ?? null;
  const preview = template
    ? personalizeTemplate(template, {
        goal: plan.goal,
        experience: plan.experience,
        equipment: a.equipment,
        sessionMinutes: a.sessionMinutes,
      })
    : null;
  const first = a.name.trim().split(/\s+/)[0] ?? '';
  const targetKg = plan.targetInput?.targetKg ?? null;
  const moving = plan.goalPlan && plan.goalPlan.direction !== 'hold' && date && targetKg;
  const headline = moving
    ? `Reach ${Math.round(toDisplayWeight(targetKg, unit) * 10) / 10} ${unit} by ${longDate(date)}`
    : `Your plan to ${GOAL_WORDS[plan.goal]}`;
  const forEvent = a.motivation.includes('event') ? 'for your event' : null;
  const weekdays = new Set(preview?.days.flatMap((d) => d.weekdays) ?? []);
  const sessions = preview?.days.reduce((n, d) => n + d.weekdays.length, 0) ?? 0;
  const [roadmap, setRoadmap] = useState(false);
  return (
    <section aria-labelledby="ob-title" data-plan-reveal>
      <p className="type-meta mb-2 font-medium text-lime">
        {first ? `${first}, here is your plan` : 'Here is your plan'}
      </p>
      <ObTitle
        title={headline}
        sub={
          forEvent
            ? `Built ${forEvent}, around your days and your food.`
            : 'Built around your days, your body and your food.'
        }
      />

      <div className="grid grid-cols-2 gap-3" data-plan-numbers>
        <Figure
          label="Calories a day"
          value={numbers.kcal !== null ? numbers.kcal.toLocaleString('en-GB') : null}
          unit="kcal"
        />
        <Figure
          label="Protein a day"
          value={numbers.proteinG !== null ? String(numbers.proteinG) : null}
          unit="g"
        />
      </div>

      {preview ? (
        <div className="mt-8">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="text-[1.0625rem] font-semibold text-text-1">Your week</h2>
            <span className="type-meta text-text-2">Tap to explore</span>
          </div>
          <p className="type-meta mb-3 text-text-2" data-week-summary>
            {sessions} {sessions === 1 ? 'session' : 'sessions'} a week · {7 - weekdays.size}{' '}
            {7 - weekdays.size === 1 ? 'rest day' : 'rest days'} · {template!.name}
          </p>
          <WorkoutBlocks days={preview.days} />
        </div>
      ) : null}

      <div className="mt-6">
        <button
          type="button"
          onClick={() => setRoadmap((v) => !v)}
          aria-expanded={roadmap}
          className="pressable flex min-h-11 w-full items-center justify-between text-left text-[0.9375rem] font-medium text-text-1"
          data-roadmap-toggle
        >
          See your first weeks
          <ChevronDown
            className={cn(
              'size-5 text-text-2 transition-transform duration-200',
              roadmap && 'rotate-180',
            )}
            aria-hidden
          />
        </button>
        {roadmap ? (
          <div className="mt-2">
            <RoadmapTimeline
              milestones={milestonesFor({
                days: a.trainingDays,
                programme: template?.name ?? null,
                kcal: numbers.kcal,
                proteinG: numbers.proteinG,
                target:
                  plan.goalPlan && targetKg !== null
                    ? { kg: targetKg, date, direction: plan.goalPlan.direction }
                    : null,
                unit,
              })}
            />
          </div>
        ) : null}
      </div>

      {a.cycleIntent === 'yes' ? (
        <p className="type-meta mt-4 text-text-2" data-cycle-line>
          Your plan will work around your cycle once you set it up, right after you save your plan.
        </p>
      ) : null}
      <p className="type-meta mt-4 text-text-2">Change days, exercises and targets any time.</p>
    </section>
  );
}

function Figure({ label, value, unit }: { label: string; value: string | null; unit: string }) {
  return (
    <div className="rounded-[0.875rem] bg-surface px-4 py-3.5">
      <p className="type-meta text-text-2">{label}</p>
      {value ? (
        <p className="mt-1 flex items-baseline gap-1">
          <span className="font-display text-[1.75rem] leading-8 font-bold tracking-[-0.02em] text-text-1 tabular">
            {value}
          </span>
          <span className="type-meta text-text-2">{unit}</span>
        </p>
      ) : (
        <p className="mt-1 text-[0.9375rem] text-text-2">Add your details</p>
      )}
    </div>
  );
}

/** One workout per block; one open at a time; numbered exercises in their order (design audit). */
function WorkoutBlocks({
  days,
}: {
  days: { name: string; weekdays: number[]; exercises: { key: string }[] }[];
}) {
  const [open, setOpen] = useState<number | null>(null);
  const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return (
    <ul className="flex flex-col gap-2" aria-label="Workouts in your week" data-workout-blocks>
      {days.map((d, i) => {
        const on = open === i;
        const id = `workout-${i}`;
        return (
          <li
            key={`${d.name}-${i}`}
            className={cn(
              'overflow-hidden rounded-[0.75rem] border bg-surface transition-colors duration-200',
              on ? 'border-lime/45' : 'border-divider',
            )}
          >
            <button
              type="button"
              aria-expanded={on}
              aria-controls={id}
              onClick={() => setOpen(on ? null : i)}
              className="pressable flex min-h-16 w-full items-center gap-3.5 px-4 py-3 text-left"
              data-workout-block={i}
            >
              <span className="w-9 shrink-0 text-xs font-semibold text-lime">
                {d.weekdays.map((w) => DAY[w]).join(' ')}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base leading-5 font-semibold [overflow-wrap:anywhere] text-text-1">
                  {d.name}
                </span>
                <span className="type-meta mt-0.5 block text-text-2">
                  {d.exercises.length} {d.exercises.length === 1 ? 'exercise' : 'exercises'}
                </span>
              </span>
              <ChevronDown
                className={cn(
                  'size-5 shrink-0 text-text-2 transition-transform duration-[240ms] ease-in-out motion-reduce:transition-none',
                  on && 'rotate-180',
                )}
                aria-hidden
              />
            </button>
            <div
              id={id}
              className={cn(
                'grid transition-[grid-template-rows,opacity] ease-in-out motion-reduce:transition-none',
                on
                  ? 'grid-rows-[1fr] opacity-100 duration-[260ms]'
                  : 'grid-rows-[0fr] opacity-0 duration-200',
              )}
            >
              <div className="min-h-0 overflow-hidden" inert={!on}>
                <ol className="mx-4 flex flex-col gap-3 border-t border-divider pt-3 pb-4">
                  {d.exercises.map((e, j) => (
                    <li key={`${e.key}-${j}`} className="flex gap-3">
                      <span className="w-5 shrink-0 text-xs leading-5 text-text-3 tabular">
                        {String(j + 1).padStart(2, '0')}
                      </span>
                      <span className="min-w-0 flex-1 text-[0.9375rem] leading-5 text-text-1">
                        {EXERCISE_NAME.get(e.key) ?? e.key}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const HOLD_MS = 1000;

/** Hold to commit: a ring fills over about a second; a screen reader or keyboard gets a button. */
function Commit({
  a,
  onCommit,
  onReminder,
}: {
  a: OnboardingAnswers;
  onCommit: () => void;
  onReminder: (time: string) => void;
}) {
  const [held, setHeld] = useState(0);
  const raf = useRef(0);
  const committed = a.committedAt !== null;
  const first = a.name.trim().split(/\s+/)[0] ?? '';
  const stop = () => {
    cancelAnimationFrame(raf.current);
    if (!committed) setHeld(0);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const start = () => {
    if (committed) return;
    const t0 = performance.now();
    const tick = (now: number) => {
      const share = Math.min(1, (now - t0) / HOLD_MS);
      setHeld(share);
      if (share >= 1) {
        haptic('success');
        onCommit();
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  const share = committed ? 1 : held;
  const R = 54;
  const C = 2 * Math.PI * R;
  const goal = a.goal ? GOAL_WORDS[a.goal] : 'reach your goal';
  return (
    <div className="flex flex-1 flex-col">
      <ObTitle
        title={first ? `${first}, commit to your first 4 weeks` : 'Commit to your first 4 weeks'}
        sub={`${a.trainingDays ?? 3} workouts a week, to ${goal}. Log what you eat. We handle the rest.`}
      />
      <div className="flex flex-1 flex-col items-center justify-center py-6">
        <button
          type="button"
          onPointerDown={start}
          onPointerUp={stop}
          onPointerLeave={stop}
          onPointerCancel={stop}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !committed) {
              e.preventDefault();
              onCommit();
            }
          }}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={committed ? 'Committed' : 'Hold to commit'}
          aria-pressed={committed}
          className="relative size-36 touch-none rounded-full select-none [-webkit-touch-callout:none]"
          data-hold-commit={committed ? 'done' : 'waiting'}
        >
          <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
            <circle cx="60" cy="60" r={R} fill="none" strokeWidth="6" className="stroke-track" />
            <circle
              cx="60"
              cy="60"
              r={R}
              fill="none"
              strokeWidth="6"
              strokeLinecap="round"
              className="stroke-lime"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - share)}
            />
          </svg>
          <span
            className={cn(
              'absolute inset-3 flex items-center justify-center rounded-full transition-colors duration-200',
              committed ? 'bg-lime text-on-lime' : 'bg-surface text-text-1',
            )}
          >
            {committed ? (
              <Check className="size-10" strokeWidth={3} aria-hidden />
            ) : (
              <span className="text-[0.9375rem] font-semibold">Hold</span>
            )}
          </span>
        </button>
        <p className="type-meta mt-5 text-text-2" aria-live="polite">
          {committed ? 'Committed. Let’s go.' : 'Press and hold for a second'}
        </p>
      </div>
      {IS_NATIVE ? <ReminderPick time={a.reminderTime} onChange={onReminder} /> : null}
    </div>
  );
}

/** Store apps: the workout reminder, on at 6:30 pm unless they change it. */
function ReminderPick({ time, onChange }: { time: string | null; onChange: (t: string) => void }) {
  const on = time !== 'off';
  const [last, setLast] = useState(time && time !== 'off' ? time : DEFAULT_REMINDER_TIME);
  const value = on ? (time ?? DEFAULT_REMINDER_TIME) : last;
  return (
    <div className="rounded-card bg-surface p-4" data-ob-reminder>
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-lime/15 text-lime">
          <Bell className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="type-headline text-text-1">Remind me on training days</p>
          <p className="type-meta text-text-2" data-ob-reminder-line>
            {on ? `${clockLabel(value)}, only on the days you train` : 'No workout reminders'}
          </p>
        </div>
        <Switch
          checked={on}
          label="Workout reminders"
          onChange={(next) => onChange(next ? last : 'off')}
        />
      </div>
      {on ? (
        <label className="mt-3 flex items-center justify-between gap-3 border-t border-divider pt-3">
          <span className="type-body text-text-2">Time</span>
          <input
            type="time"
            value={value}
            onChange={(e) => {
              const t = e.target.value;
              if (!TIME_PATTERN.test(t)) return;
              setLast(t);
              onChange(t);
            }}
            className="tabular h-9 rounded-xl bg-surface-2 px-3 text-[1rem] text-text-1"
            data-ob-reminder-time
          />
        </label>
      ) : null}
    </div>
  );
}

const REASON: Record<Motivation, string> = {
  confidence: 'to feel confident in how you look',
  health: 'to be healthier',
  event: 'for your event',
  sport: 'to get better at your sport',
  consistency: 'to finally stay consistent',
  strength_daily: 'to feel strong in daily life',
};

function Stake({ a }: { a: OnboardingAnswers }) {
  const plan = planFromAnswers(a);
  const numbers = planNumbers(plan);
  const template = plan.recommendation?.template ?? null;
  const reason = a.motivation[0] ? REASON[a.motivation[0]] : null;
  const eventLine =
    a.motivation.includes('event') && a.eventDate ? `, on ${longDate(a.eventDate)}` : '';
  return (
    <div>
      <ObTitle
        title="Here’s what you’ve built"
        sub={
          reason
            ? `Your plan ${reason}${a.motivation[0] === 'event' ? eventLine : ''}.`
            : 'Your plan, made from your answers.'
        }
      />
      <dl className="divide-y divide-divider rounded-[0.875rem] bg-surface px-4" data-stake-plan>
        <Row
          label="Goal"
          value={a.goal ? GOAL_WORDS[a.goal][0]!.toUpperCase() + GOAL_WORDS[a.goal].slice(1) : '-'}
        />
        {numbers.kcal !== null ? (
          <Row
            label="Each day"
            value={`${numbers.kcal.toLocaleString('en-GB')} kcal · ${numbers.proteinG} g protein`}
          />
        ) : null}
        {template && a.routine !== 'none' ? (
          <Row label="Routine" value={`${template.name} · ${a.trainingDays} days a week`} />
        ) : null}
      </dl>
      <div className="mt-6 flex flex-col gap-4">
        <Line
          icon={<ProIcon className="size-4" aria-hidden />}
          title="With Pro"
          text="Your plan adjusts every week from how you trained and ate, with Macrotrophy AI and your full progress."
        />
        <Line
          icon={<Check className="size-4" strokeWidth={3} aria-hidden />}
          title="Free, always"
          text={`Workout logging, Indian food with calories and macros, ${FREE_ROUTINES} routines and your full history.`}
        />
      </div>
      <p className="type-meta mt-6 text-text-2">
        Save it to keep it on every device. Your first {TRIAL_DAYS} days of Pro are on us.
      </p>
    </div>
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

function Line({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-lime-dim text-lime">
        {icon}
      </span>
      <p className="text-[0.9375rem] leading-[1.375rem] text-text-2">
        <span className="font-semibold text-text-1">{title}. </span>
        {text}
      </p>
    </div>
  );
}

const HELP_ICONS: Record<HelpIcon, ComponentType<{ className?: string }>> = {
  routine: Dumbbell,
  beat: TrendingUp,
  food: UtensilsCrossed,
  snap: Camera,
  streak: Flame,
  swap: Repeat2,
  targets: Target,
  muscle: BicepsFlexed,
  strength: Weight,
  brain: Brain,
  ai: AiIcon,
  report: FileText,
  event: CalendarClock,
  community: Users,
};

/**
 * "Here's how we'll get you there" (owner, 15 December 2026): their answers back to them, then
 * the features that answer each one, then how the plan learns them, and the trial.
 */
function HowWeHelp({ a }: { a: OnboardingAnswers }) {
  const cards = helpCards(a);
  const told = toldUs(a);
  return (
    <div className="flex flex-col gap-6 pb-2" data-help>
      {told.length ? (
        <section aria-labelledby="told-us">
          <h2 id="told-us" className="type-meta mb-2 font-semibold text-text-2">
            You told us
          </h2>
          <ul className="flex flex-wrap gap-1.5" data-told-us>
            {told.map((t, i) => (
              <li
                key={t}
                className={cn(
                  'type-meta rounded-full px-3 py-1.5',
                  i === 0 ? 'bg-lime-dim font-semibold text-lime' : 'bg-surface text-text-1',
                )}
              >
                {t}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="we-do">
        <h2 id="we-do" className="type-meta mb-2 font-semibold text-text-2">
          What Macrotrophy does about it
        </h2>
        <ul className="flex flex-col gap-2.5" data-help-cards>
          {cards.map((c, i) => {
            const Icon = HELP_ICONS[c.icon];
            return (
              <li
                key={c.id}
                className="ob-in flex gap-3.5 rounded-card bg-surface p-4"
                style={{ animationDelay: `${i * 60}ms` }}
                data-help-card={c.id}
              >
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-[0.75rem] bg-lime-dim text-lime"
                  aria-hidden
                >
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  {c.because ? (
                    <p className="type-caption mb-0.5 font-medium text-lime">{c.because}</p>
                  ) : null}
                  <p className="type-headline text-text-1">
                    {c.title}
                    {c.pro ? (
                      <span className="type-caption ml-1.5 inline-flex translate-y-[-1px] items-center gap-1 rounded-full bg-fill px-1.5 py-0.5 align-middle font-semibold text-lime">
                        <ProIcon className="size-3" />
                        Pro
                      </span>
                    ) : null}
                  </p>
                  <p className="type-meta mt-0.5 text-text-2">{c.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section
        aria-labelledby="learns"
        className="rounded-card bg-surface p-4"
        data-help-learns
      >
        <h2 id="learns" className="type-headline flex items-center gap-2 text-text-1">
          <Brain className="size-5 text-lime" aria-hidden />
          It gets better every week
        </h2>
        <ol className="mt-3 grid grid-cols-3 gap-2">
          {[
            ['Week 1', 'It starts learning you'],
            [`Weeks 2 to ${LEARNING_WEEKS - 1}`, 'Your plan adjusts to you'],
            [`Week ${LEARNING_WEEKS}`, 'It knows you'],
          ].map(([when, what], i) => (
            <li key={when} className="min-w-0">
              <span
                className={cn(
                  'block h-1 rounded-full',
                  i === 2 ? 'bg-lime' : i === 1 ? 'bg-lime/60' : 'bg-lime/30',
                )}
                aria-hidden
              />
              <p className="type-caption tabular mt-2 font-semibold text-text-1">{when}</p>
              <p className="type-caption mt-0.5 text-text-2">{what}</p>
            </li>
          ))}
        </ol>
      </section>

      <p className="type-meta flex items-start gap-2 text-text-2" data-help-trial>
        <ProIcon className="mt-0.5 size-4 shrink-0 text-lime" />
        <span>
          Everything marked Pro is yours free for {TRIAL_DAYS} days. No card needed to start.
        </span>
      </p>
    </div>
  );
}

