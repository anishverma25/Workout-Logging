import { safeNext } from '@/features/account/next';
import { reportStep } from '@/app/errorReport';
import { SYSTEM_EXERCISES, SYSTEM_EXERCISE_KEYS } from '@/data/library/exercises';
import { shortDayName } from '@/lib/format/dates';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import {
  Armchair,
  Briefcase,
  ChevronLeft,
  Drumstick,
  Dumbbell,
  Egg,
  Footprints,
  Hammer,
  Home,
  Leaf,
  Sprout,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import { useAccount } from '@/app/account';
import { markSetupAsked } from '@/app/layout/SetupGate';
import { addMeasurement } from '@/data/repositories/measurements';
import { DIET_LABEL } from '@/features/food/foodText';
import { BuildingPlan } from './BuildingPlan';
import { ImportOffer } from './ImportOffer';
import { APP_NAME } from '@/app/navigation';
import { useEntitlement } from '@/app/entitlement';
import {
  NumberField,
  OptionCard,
  PrimaryButton,
  SecondaryButton,
  SegmentedControl,
  StatTile,
  TextField,
  TextLink,
} from '@/components/kit';
// The kit control gives no tab stop while nothing is selected, and sex starts unanswered.
import { SegmentedControl as OptionalSegmentedControl } from '@/components/ui/SegmentedControl';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { useHealthData, usePreferences, useTrainingData } from '@/data/hooks';
import { latestContext, noCutReason } from '@/domain/cycle/context';
import { useCycle } from '@/features/cycle/useCycle';
import { activeRoutine } from '@/domain/analytics/schedule';
import { recommendProgram, personalizeTemplate } from '@/data/library/programs';
import { addBodyWeight } from '@/data/repositories/bodyweight';
import { ProfileError, saveProfile, saveTargetSettings } from '@/data/repositories/profile';
import {
  createBlankRoutine,
  createRoutineFromTemplate,
  setActiveRoutine,
} from '@/data/repositories/routines';
import { energyPlan } from '@/domain/analytics/body';
import { intakeOutcome, targetPlan, type TargetInput } from '@/domain/analytics/goalPlan';
import { addGoal } from '@/data/repositories/goals';
import { GoalTargets } from './GoalTargets';
import { PictureOptions, RoadmapTimeline } from './Roadmap';
import { milestonesFor } from './roadmapPlan';
import { GoalArt, LevelArt } from './SetupArt';
import { EXPERIENCE_LABEL, GOAL_DETAIL, GOAL_LABEL } from '@/domain/models/labels';
import type {
  DailyActivity,
  Experience,
  Goal,
  GymAccess,
  Profile,
  Routine,
  Sex,
} from '@/domain/models/schemas';
import { cn } from '@/lib/cn';
import { BirthDateField } from '@/components/ui/BirthDateField';
import { WheelPicker } from '@/components/ui/WheelPicker';
import { DEFAULT_SESSION, SESSION_MINUTES } from '@/domain/models/labels';
import { ageFromBirthDate, toDateKey } from '@/lib/dates';
import { fromDisplayWeight } from '@/lib/units';
import { CM_PER_INCH } from '@/data/repositories/measurements';

interface Draft {
  name: string;
  goal: Goal | null;
  experience: Experience | null;
  trainingDays: number | null;
  sessionMinutes: number | null;
  equipment: GymAccess | null;
  sex: Sex | null;
  birthDate: string;
  heightCm: number | null;
  weight: number | null;
  /** The body weight they want to reach, in their unit. */
  targetWeight: number | null;
  dailyActivity: DailyActivity | null;
  /** What they eat: shapes food suggestions and the meal plan. */
  dietType: DietType | null;
  /** Optional, from a tape: waist in cm. */
  waistCm: number | null;
  /** Optional, from a scan or a smart scale. */
  bodyFatPct: number | null;
}

type DietType = NonNullable<Profile['dietType']>;

const STEPS = [
  'history',
  'name',
  'goal',
  'experience',
  'schedule',
  'equipment',
  'body',
  'activity',
  'food',
  'building',
  'plan',
] as const;
type Step = (typeof STEPS)[number];

const GOAL_ORDER: Goal[] = [
  'hypertrophy',
  'strength',
  'strength_hypertrophy',
  'fat_loss',
  'recomposition',
  'general_fitness',
];

const EXPERIENCE_DETAIL: Record<Experience, string> = {
  beginner: 'Less than a year of regular lifting.',
  intermediate: 'One to three years. Progress now takes weeks, not sessions.',
  advanced: 'Three years or more. Progress takes planning.',
};

const EQUIPMENT: { value: GymAccess; label: string; detail: string; icon: LucideIcon }[] = [
  {
    value: 'full_gym',
    label: 'Full gym',
    detail: 'Barbells, machines, cables and dumbbells.',
    icon: Warehouse,
  },
  {
    value: 'dumbbells',
    label: 'Dumbbells and a bench',
    detail: 'A home setup or the free-weight corner of a gym.',
    icon: Dumbbell,
  },
  {
    value: 'home',
    label: 'Body weight at home',
    detail: 'No weights. A pull-up bar helps if you have one.',
    icon: Home,
  },
];

/** The goal as people say it, for the building screen. */
const GOAL_WORDS: Record<Goal, string> = {
  hypertrophy: 'build muscle',
  strength: 'get stronger',
  strength_hypertrophy: 'stronger and bigger',
  fat_loss: 'lose fat',
  recomposition: 'lose fat, keep muscle',
  general_fitness: 'get fit',
};

const DIETS: { value: DietType; label: string; detail: string; icon: LucideIcon }[] = [
  { value: 'veg', label: DIET_LABEL.veg.title, detail: DIET_LABEL.veg.description, icon: Leaf },
  { value: 'egg', label: DIET_LABEL.egg.title, detail: DIET_LABEL.egg.description, icon: Egg },
  {
    value: 'nonveg',
    label: DIET_LABEL.nonveg.title,
    detail: 'Chicken, fish, eggs and everything else',
    icon: Drumstick,
  },
  {
    value: 'jain',
    label: DIET_LABEL.jain.title,
    detail: DIET_LABEL.jain.description,
    icon: Sprout,
  },
];

const ACTIVITY: { value: DailyActivity; label: string; detail: string; icon: LucideIcon }[] = [
  {
    value: 'sitting',
    label: 'Mostly sitting',
    detail: 'Desk work or study, little walking.',
    icon: Armchair,
  },
  {
    value: 'mixed',
    label: 'Some walking',
    detail: 'A mix of sitting and moving around.',
    icon: Briefcase,
  },
  {
    value: 'on_feet',
    label: 'On my feet',
    detail: 'Standing or walking most of the day.',
    icon: Footprints,
  },
  {
    value: 'physical',
    label: 'Physical work',
    detail: 'Lifting, carrying or labour most of the day.',
    icon: Hammer,
  },
];

/** Why each question is asked, shown under it. */
const USED_FOR: Record<Step, string> = {
  history:
    'Bring your workouts, records and body weight with you. Macrotrophy carries on from your last session.',
  name: 'Used to greet you. Nothing else.',
  goal: 'Sets your rep ranges, rest times and daily calories.',
  experience: 'Sets how many sets you do and how you add weight.',
  schedule: 'Picks your split and sizes each session to fit.',
  equipment: 'Swaps exercises for ones you can do with what you have.',
  body: 'Used by the energy, BMI and strength formulas. Optional: skip anything you prefer not to share.',
  activity: 'Sets the activity factor in your daily energy.',
  food: 'Shapes what to eat next, the meal plan and food suggestions. Change it any time on Food.',
  building: '',
  plan: '',
};

/**
 * First-time setup: one question per screen, each one skippable except the name. Saves
 * everything at the end, so leaving halfway changes nothing.
 */
export function SetupPage() {
  const training = useTrainingData();
  if (training.status !== 'success') return <div className="min-h-dvh bg-bg" aria-busy="true" />;
  const own = training.data.profile?.origin === 'user' ? training.data.profile : null;
  const latestKg = training.data.bodyWeights
    .filter((b) => b.origin === 'user')
    .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0]?.weightKg;
  // A routine brought over from Hevy or Strong is already the plan: setup does not offer
  // another one on top of it.
  const current = activeRoutine(training.data.routines);
  const imported = current && current.description?.startsWith('Imported from') ? current : null;
  return <SetupFlow own={own} latestKg={latestKg ?? null} imported={imported} />;
}

function SetupFlow({
  own,
  latestKg,
  imported,
}: {
  own: Profile | null;
  latestKg: number | null;
  imported: Routine | null;
}) {
  const rawNavigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'), '/');
  const entitlement = useEntitlement();
  const account = useAccount();
  // A first setup ends on one page about Pro (what it does, the prices), then the app. Members
  // who already pay never see it.
  const firstSetup = !own && entitlement.plan !== 'pro' && entitlement.plan !== 'founding';
  const navigate = (to: string, opts?: { replace?: boolean }) =>
    firstSetup ? rawNavigate(`/trial?next=${encodeURIComponent(to)}`, opts) : rawNavigate(to, opts);
  // Being here counts as being asked, so the new-account gate never sends them back.
  useEffect(() => {
    if (account.user) markSetupAsked(account.user.id);
  }, [account.user]);
  const toast = useToast();
  const prefs = usePreferences();
  const healthData = useHealthData();
  const cycleState = useCycle();
  // A new account starts by being offered its history from another app (owner, 3 Dec 2026).
  // Coming back from the import page, editing a profile or with a routine already imported, the
  // questions start at the name.
  const offerImport = !own && !imported && params.get('from') !== 'import';
  const first = offerImport ? 0 : 1;
  const [index, setIndex] = useState(first);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ft'>('cm');
  const [feet, setFeet] = useState<number | null>(null);
  const [inches, setInches] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>(() => ({
    name: own?.displayName ?? '',
    goal: own?.goal ?? null,
    experience: own?.experience ?? null,
    trainingDays: own?.trainingDays ?? null,
    sessionMinutes: own?.sessionMinutes ?? DEFAULT_SESSION,
    equipment: own?.equipment ?? null,
    sex: own?.sex ?? null,
    birthDate: own?.birthDate ?? '',
    heightCm: own?.heightCm ?? null,
    weight: null,
    targetWeight: null,
    dailyActivity: own?.dailyActivity ?? null,
    dietType: own?.dietType ?? null,
    waistCm: null,
    bodyFatPct: null,
  }));
  // Their own calories and protein for the target, null while they keep the suggestion.
  const [ownTargets, setOwnTargets] = useState<{ kcal: number | null; proteinG: number | null }>({
    kcal: null,
    proteinG: null,
  });
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const step = STEPS[index]!;
  useEffect(() => {
    document.getElementById('setup-question')?.focus();
  }, [index]);

  const weightKg =
    draft.weight !== null ? fromDisplayWeight(draft.weight, prefs.weightUnit) : latestKg;
  const goal = draft.goal ?? 'strength_hypertrophy';
  const experience = draft.experience ?? 'beginner';

  // Everyone gets a recommended plan for their days. Beginners take it; intermediate and
  // advanced lifters choose between it and building their own split.
  const canBuildOwn = experience !== 'beginner';
  const [mode, setMode] = useState<'recommended' | 'own'>('recommended');
  const guided = !canBuildOwn || mode === 'recommended';
  const recommendation = useMemo(
    () =>
      draft.trainingDays
        ? recommendProgram({ trainingDays: draft.trainingDays, experience, goal })
        : null,
    [draft.trainingDays, experience, goal],
  );
  const templateKey = recommendation?.template.key ?? null;

  const pregnant = !!noCutReason(latestContext(healthData.data?.contexts ?? [])?.data);
  const energy = energyPlan({
    noDeficit: pregnant,
    sex: draft.sex,
    age: draft.birthDate ? ageFromBirthDate(draft.birthDate) : null,
    heightCm: draft.heightCm,
    weightKg,
    bodyFatPct: draft.bodyFatPct,
    goal,
    dailyActivity: draft.dailyActivity,
    plannedDays: draft.trainingDays,
    loggedDaysPerWeek: null,
    sessionMinutes: draft.sessionMinutes,
  });

  const targetKg =
    draft.targetWeight !== null ? fromDisplayWeight(draft.targetWeight, prefs.weightUnit) : null;
  const targetInput: TargetInput | null =
    energy && weightKg && targetKg
      ? {
          weightKg,
          targetKg,
          goal,
          experience,
          maintenanceKcal: energy.tdee,
          bmrKcal: energy.bmr,
          today: toDateKey(new Date()),
          heightCm: draft.heightCm,
          age: draft.birthDate ? ageFromBirthDate(draft.birthDate) : null,
          pregnant,
        }
      : null;
  const goalPlan = targetInput ? targetPlan(targetInput) : null;

  const canContinue = step !== 'name' || draft.name.trim().length > 0;

  // Each line is a real step with their answers; the numbers are the ones the plan will show.
  const planKcal = goalPlan ? (ownTargets.kcal ?? goalPlan.kcal) : (energy?.targetKcal ?? null);
  const planProtein = goalPlan
    ? (ownTargets.proteinG ?? goalPlan.proteinG)
    : energy
      ? Math.round((energy.proteinG[0] + energy.proteinG[1]) / 2)
      : null;
  const buildingLines = [
    `Reading your goal: ${GOAL_WORDS[goal]}`,
    draft.trainingDays
      ? `Fitting ${draft.trainingDays} days a week, ${draft.sessionMinutes ?? DEFAULT_SESSION} minutes each`
      : 'Fitting your week',
    imported
      ? `Keeping your ${imported.name} routine`
      : draft.equipment
        ? `Choosing exercises for ${EQUIPMENT.find((e) => e.value === draft.equipment)!.label.toLowerCase()}`
        : 'Choosing your exercises',
    planKcal !== null && planProtein !== null
      ? `Setting ${planKcal.toLocaleString('en-GB')} kcal and ${planProtein} g protein a day`
      : weightKg
        ? 'Calories wait for your birth date and height'
        : 'Calories wait for your weight',
    draft.dietType
      ? `Matching foods to a ${DIET_LABEL[draft.dietType].title.toLowerCase()} diet`
      : 'Matching foods to Indian meals',
    'Mapping your first weeks',
  ];
  const go = (delta: 1 | -1) => {
    setError(null);
    setIndex((i) => {
      let to = Math.min(Math.max(i + delta, first), STEPS.length - 1);
      // Going back from the plan skips the building screen: it only plays on the way in.
      if (delta === -1 && STEPS[to] === 'building') to -= 1;
      return to;
    });
  };

  // Women 18 and over (or with no birth date) are invited once to cycle and health, after the
  // Pro page and before the app (plan "Macrotrophy for women", section 6.1).
  const cycleAge = draft.birthDate ? ageFromBirthDate(draft.birthDate) : null;
  const inviteCycle =
    draft.sex === 'female' &&
    (cycleAge === null || cycleAge >= 18) &&
    !cycleState.context &&
    !cycleState.declined;
  const withCycle = (to: string) =>
    inviteCycle ? `/cycle/setup?intro=1&next=${encodeURIComponent(to)}` : to;

  async function finish(createRoutine: boolean | 'blank') {
    setBusy(true);
    setError(null);
    try {
      await saveProfile(db, {
        displayName: draft.name,
        birthDate: draft.birthDate || null,
        goal,
        experience,
        sex: draft.sex,
        heightCm: draft.heightCm,
        trainingDays: draft.trainingDays,
        sessionMinutes: draft.sessionMinutes,
        equipment: draft.equipment,
        dailyActivity: draft.dailyActivity,
        ...(draft.dietType ? { dietType: draft.dietType } : {}),
      });
      reportStep('setup_done');
      if (draft.waistCm !== null || draft.bodyFatPct !== null) {
        await addMeasurement(db, {
          date: toDateKey(new Date()),
          unit: 'cm',
          values: { waistCm: draft.waistCm },
          bodyFatPct: draft.bodyFatPct,
          note: null,
        }).catch(() => undefined);
      }
      if (targetInput && goalPlan) {
        const kcal = ownTargets.kcal ?? goalPlan.kcal;
        const proteinG = ownTargets.proteinG ?? goalPlan.proteinG;
        // Their targets follow the plan for the target weight, not the general goal estimate.
        await saveTargetSettings(db, {
          targetMode: 'own',
          calorieTarget: kcal,
          proteinTargetG: proteinG,
        });
        if (goalPlan.direction !== 'hold') {
          const outcome = intakeOutcome({ ...targetInput, kcal, proteinG });
          await addGoal(db, {
            kind: 'body_weight',
            exerciseId: null,
            targetValue: targetInput.targetKg,
            startValue: targetInput.weightKg,
            targetDate: outcome.date,
          }).catch(() => undefined);
        }
      }
      if (draft.weight !== null) {
        await addBodyWeight(db, {
          weight: draft.weight,
          unit: prefs.weightUnit,
          date: toDateKey(new Date()),
          note: null,
        });
      }
      if (createRoutine === 'blank') {
        const routine = await createBlankRoutine(db, draft.trainingDays ?? 3);
        await setActiveRoutine(db, routine.id);
        toast('Add your exercises to each day');
        navigate(withCycle(`/routines/${routine.id}`), { replace: true });
        return;
      }
      if (createRoutine && templateKey) {
        const routine = await createRoutineFromTemplate(db, templateKey, undefined, {
          goal,
          experience,
          equipment: draft.equipment,
          sessionMinutes: draft.sessionMinutes,
        });
        await setActiveRoutine(db, routine.id);
        toast('Your plan is ready');
        navigate(withCycle(`/routines/${routine.id}`), { replace: true });
        return;
      }
      toast(imported ? 'You are all set' : 'Profile saved');
      navigate(withCycle(next), { replace: true });
    } catch (err) {
      setError(err instanceof ProfileError ? err.message : 'Could not save. Try again.');
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg pt-safe">
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-safe">
        <header
          className={cn(
            'chrome flex h-14 items-center justify-between gap-3',
            step === 'building' && 'invisible',
          )}
        >
          {index > first ? (
            <button
              type="button"
              onClick={() => go(-1)}
              className="pressable tap-target type-body -ml-2 inline-flex h-11 items-center gap-0.5 rounded-field pr-2 font-medium text-text-1"
            >
              <ChevronLeft className="size-6" strokeWidth={1.75} aria-hidden />
              Back
            </button>
          ) : (
            <span className="type-headline text-text-1">{APP_NAME}</span>
          )}
          {step !== 'plan' && step !== 'name' && step !== 'history' ? (
            <TextLink onClick={() => go(1)} className="px-2">
              Skip
            </TextLink>
          ) : (
            <TextLink onClick={() => rawNavigate(next, { replace: true })} className="px-2">
              {own ? 'Cancel' : 'Not now'}
            </TextLink>
          )}
        </header>

        <div
          className="mt-1 flex gap-1"
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={1}
          aria-valuemax={STEPS.length - first}
          aria-valuenow={index + 1 - first}
        >
          {STEPS.slice(first).map((s, j) => (
            <span
              key={s}
              className={cn(
                'h-1 flex-1 rounded-full transition-colors duration-[var(--dur-move)]',
                j + first <= index ? 'bg-lime' : 'bg-track',
              )}
            />
          ))}
        </div>

        <main key={step} className="rise-in mt-8 flex flex-1 flex-col">
          {step === 'history' ? (
            <Question title="Used another app before?" usedFor={USED_FOR.history}>
              <ImportOffer
                back={`/setup?${new URLSearchParams({ next, from: 'import' }).toString()}`}
              />
            </Question>
          ) : null}

          {step === 'name' ? (
            <Question title="What should we call you?" usedFor={USED_FOR.name}>
              <TextField
                label="Your name"
                hideLabel
                autoComplete="given-name"
                placeholder="Your name"
                maxLength={60}
                value={draft.name}
                onChange={(e) => set('name', e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canContinue) go(1);
                }}
              />
            </Question>
          ) : null}

          {step === 'goal' ? (
            <Question title="What is your main goal?" usedFor={USED_FOR.goal}>
              <PictureOptions
                label="Goal"
                value={draft.goal}
                onChange={(v) => set('goal', v)}
                options={GOAL_ORDER.map((g) => ({
                  value: g,
                  label: GOAL_LABEL[g],
                  detail: GOAL_DETAIL[g],
                  art: <GoalArt goal={g} />,
                }))}
              />
            </Question>
          ) : null}

          {step === 'experience' ? (
            <Question title="How long have you been lifting?" usedFor={USED_FOR.experience}>
              <PictureOptions
                label="Experience"
                columns={1}
                value={draft.experience}
                onChange={(v) => set('experience', v)}
                options={(['beginner', 'intermediate', 'advanced'] as const).map((e) => ({
                  value: e,
                  label: EXPERIENCE_LABEL[e],
                  detail: EXPERIENCE_DETAIL[e],
                  art: <LevelArt level={e} />,
                }))}
              />
            </Question>
          ) : null}

          {step === 'schedule' ? (
            <Question title="How often can you train?" usedFor={USED_FOR.schedule}>
              <p className="type-meta mb-2 text-text-2">Days a week</p>
              <NumberPicker
                label="Days a week"
                values={[2, 3, 4, 5, 6, 7]}
                value={draft.trainingDays}
                onChange={(v) => set('trainingDays', v)}
              />
              <p className="type-meta mt-8 mb-2 text-text-2">Time per session</p>
              <WheelPicker
                label="Minutes per session"
                values={SESSION_MINUTES}
                value={draft.sessionMinutes ?? DEFAULT_SESSION}
                onChange={(v) => set('sessionMinutes', v)}
                unit="min"
              />
              <p className="type-meta mt-2 text-center text-text-2">
                Scroll to choose, in 5 minute steps. Include warm-up and rests.
              </p>
            </Question>
          ) : null}

          {step === 'equipment' ? (
            <Question title="Where do you train?" usedFor={USED_FOR.equipment}>
              <Options
                label="Equipment"
                value={draft.equipment}
                onChange={(v) => set('equipment', v)}
                options={EQUIPMENT}
              />
            </Question>
          ) : null}

          {step === 'body' ? (
            <Question title="A little about you" usedFor={USED_FOR.body}>
              <div className="flex flex-col gap-6">
                <div>
                  <p className="type-meta mb-2 text-text-2">Sex</p>
                  <OptionalSegmentedControl<Sex>
                    label="Sex"
                    value={draft.sex ?? ('' as Sex)}
                    onChange={(v) => set('sex', v)}
                    options={[
                      { value: 'male', label: 'Male' },
                      { value: 'female', label: 'Female' },
                      { value: 'unspecified', label: 'Prefer not to say' },
                    ]}
                  />
                  {draft.sex === 'female' && (cycleAge === null || cycleAge >= 18) ? (
                    <p className="type-meta mt-2 text-text-2" data-cycle-hint>
                      Want the app to work around your cycle too? You can set it up after this, or
                      skip.
                    </p>
                  ) : null}
                </div>
                <BirthDateField value={draft.birthDate} onChange={(v) => set('birthDate', v)} />
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="type-meta text-text-2">Height</p>
                    <SegmentedControl
                      label="Height unit"
                      value={heightUnit}
                      onChange={(u) => setHeightUnit(u)}
                      options={[
                        { value: 'cm', label: 'cm' },
                        { value: 'ft', label: 'ft, in' },
                      ]}
                    />
                  </div>
                  {heightUnit === 'cm' ? (
                    <NumberField
                      label="Height in centimetres"
                      hideLabel
                      unit="cm"
                      value={draft.heightCm}
                      min={100}
                      max={250}
                      onValueChange={(v) => set('heightCm', v)}
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <NumberField
                        label="Feet"
                        hideLabel
                        unit="ft"
                        allowDecimal={false}
                        value={feet}
                        min={3}
                        max={8}
                        onValueChange={(v) => {
                          setFeet(v);
                          set('heightCm', toCm(v, inches));
                        }}
                      />
                      <NumberField
                        label="Inches"
                        hideLabel
                        unit="in"
                        value={inches}
                        min={0}
                        max={11.9}
                        onValueChange={(v) => {
                          setInches(v);
                          set('heightCm', toCm(feet, v));
                        }}
                      />
                    </div>
                  )}
                </div>
                <NumberField
                  label={latestKg ? 'Weight today (optional)' : 'Weight'}
                  unit={prefs.weightUnit}
                  value={draft.weight}
                  min={prefs.weightUnit === 'kg' ? 20 : 44}
                  max={prefs.weightUnit === 'kg' ? 400 : 880}
                  onValueChange={(v) => set('weight', v)}
                />
                <div>
                  <NumberField
                    label="Target weight (optional)"
                    unit={prefs.weightUnit}
                    value={draft.targetWeight}
                    min={prefs.weightUnit === 'kg' ? 30 : 66}
                    max={prefs.weightUnit === 'kg' ? 300 : 660}
                    onValueChange={(v) => {
                      set('targetWeight', v);
                      setOwnTargets({ kcal: null, proteinG: null });
                    }}
                    data-target-weight
                  />
                  <p className="type-caption mt-1.5 text-text-2">
                    The weight you want to reach. You get daily calories, protein and a date for it.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <NumberField
                    label="Waist (optional)"
                    unit="cm"
                    value={draft.waistCm}
                    min={40}
                    max={200}
                    onValueChange={(v) => set('waistCm', v)}
                    data-waist
                  />
                  <NumberField
                    label="Body fat (optional)"
                    unit="%"
                    value={draft.bodyFatPct}
                    min={3}
                    max={60}
                    onValueChange={(v) => set('bodyFatPct', v)}
                    data-body-fat
                  />
                </div>
                <p className="type-caption -mt-3 text-text-2">
                  Waist at the navel, relaxed. Body fat only if you know it from a scan or a smart
                  scale: it makes your calories more exact. Both start your body progress.
                </p>
              </div>
            </Question>
          ) : null}

          {step === 'activity' ? (
            <Question title="Outside the gym, your day is" usedFor={USED_FOR.activity}>
              <Options
                label="Daily activity"
                value={draft.dailyActivity}
                onChange={(v) => set('dailyActivity', v)}
                options={ACTIVITY}
              />
            </Question>
          ) : null}

          {step === 'food' ? (
            <Question title="How do you eat?" usedFor={USED_FOR.food}>
              <Options
                label="Diet"
                value={draft.dietType}
                onChange={(v) => set('dietType', v)}
                options={DIETS}
              />
            </Question>
          ) : null}

          {step === 'building' ? (
            <BuildingPlan
              name={draft.name.trim()}
              lines={buildingLines}
              onDone={() => setIndex(STEPS.indexOf('plan'))}
            />
          ) : null}

          {step === 'plan' ? (
            <PlanSummary
              roadmap={
                <RoadmapTimeline
                  milestones={milestonesFor({
                    days: draft.trainingDays,
                    programme: imported ? imported.name : (recommendation?.template.name ?? null),
                    kcal: goalPlan
                      ? (ownTargets.kcal ?? goalPlan.kcal)
                      : (energy?.targetKcal ?? null),
                    proteinG: goalPlan
                      ? (ownTargets.proteinG ?? goalPlan.proteinG)
                      : energy
                        ? Math.round((energy.proteinG[0] + energy.proteinG[1]) / 2)
                        : null,
                    target:
                      goalPlan && targetKg !== null
                        ? {
                            kg: targetKg,
                            date: intakeOutcome({
                              ...targetInput!,
                              kcal: ownTargets.kcal ?? goalPlan.kcal,
                              proteinG: ownTargets.proteinG ?? goalPlan.proteinG,
                            }).date,
                            direction: goalPlan.direction,
                          }
                        : null,
                    unit: prefs.weightUnit,
                  })}
                />
              }
              name={draft.name.trim()}
              goal={goal}
              experience={experience}
              energy={energy}
              targets={
                targetInput && goalPlan ? (
                  <GoalTargets
                    input={targetInput}
                    plan={goalPlan}
                    kcal={ownTargets.kcal}
                    proteinG={ownTargets.proteinG}
                    unit={prefs.weightUnit}
                    onChange={setOwnTargets}
                  />
                ) : null
              }
              recommendation={recommendation}
              imported={imported}
              templateKey={templateKey}
              canBuildOwn={canBuildOwn}
              mode={guided ? 'recommended' : 'own'}
              onMode={setMode}
              planOptions={{
                goal,
                experience,
                equipment: draft.equipment,
                sessionMinutes: draft.sessionMinutes,
              }}
            />
          ) : null}

          {error ? (
            <p role="alert" className="type-meta mt-4 text-danger-text">
              {error}
            </p>
          ) : null}

          <div
            className={cn(
              'sticky bottom-0 z-10 mt-auto flex flex-col gap-2 bg-bg pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]',
              step === 'building' && 'hidden',
            )}
          >
            {step === 'plan' && imported ? (
              <PrimaryButton block disabled={busy} onClick={() => void finish(false)}>
                {busy ? 'Saving...' : 'Save and start training'}
              </PrimaryButton>
            ) : step === 'plan' && !guided ? (
              <>
                <PrimaryButton block disabled={busy} onClick={() => void finish('blank')}>
                  {busy ? 'Saving...' : 'Build my routine'}
                </PrimaryButton>
                <SecondaryButton block disabled={busy} onClick={() => void finish(false)}>
                  Save, I will set it up later
                </SecondaryButton>
              </>
            ) : step === 'plan' ? (
              <>
                {templateKey ? (
                  <PrimaryButton block disabled={busy} onClick={() => void finish(true)}>
                    {busy ? 'Saving...' : 'Create my routine'}
                  </PrimaryButton>
                ) : null}
                {templateKey ? (
                  <SecondaryButton block disabled={busy} onClick={() => void finish(false)}>
                    Save, I will pick a routine later
                  </SecondaryButton>
                ) : (
                  <PrimaryButton block disabled={busy} onClick={() => void finish(false)}>
                    Save and finish
                  </PrimaryButton>
                )}
              </>
            ) : step === 'history' ? (
              <SecondaryButton block onClick={() => go(1)} data-import-skip>
                I am new, continue without importing
              </SecondaryButton>
            ) : (
              <PrimaryButton block disabled={!canContinue} onClick={() => go(1)}>
                Continue
              </PrimaryButton>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

const EXERCISE_NAME = new Map(SYSTEM_EXERCISE_KEYS.map((k, i) => [k, SYSTEM_EXERCISES[i]!.name]));

const toCm = (feet: number | null, inches: number | null) =>
  feet === null ? null : Math.round((feet * 12 + (inches ?? 0)) * CM_PER_INCH * 10) / 10;

function Question({
  title,
  usedFor,
  children,
}: {
  title: string;
  usedFor: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby="setup-question">
      <h1 id="setup-question" tabIndex={-1} className="type-display text-text-1 outline-none">
        {title}
      </h1>
      <p className="type-body mt-2 mb-8 text-text-2 [text-wrap:balance]">{usedFor}</p>
      {children}
    </section>
  );
}

interface Option<T extends string> {
  value: T;
  label: string;
  detail?: string;
  icon?: LucideIcon;
}

/** Big tappable cards, one choice. Tapping the selected one again keeps it selected. */
function Options<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T | null;
  onChange: (value: T) => void;
  options: Option<T>[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-2">
      {options.map((o) => {
        const Icon = o.icon;
        return (
          <OptionCard
            key={o.value}
            title={o.label}
            description={o.detail}
            icon={Icon ? <Icon /> : undefined}
            selected={value === o.value}
            onSelect={() => onChange(o.value)}
          />
        );
      })}
    </div>
  );
}

function NumberPicker({
  label,
  values,
  value,
  onChange,
  suffix,
}: {
  label: string;
  values: number[];
  value: number | null;
  onChange: (v: number) => void;
  suffix?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-6 gap-2">
      {values.map((v) => {
        const selected = value === v;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={suffix ? `${v} ${suffix === 'min' ? 'minutes' : suffix}` : String(v)}
            onClick={() => onChange(v)}
            className={cn(
              'pressable chrome flex min-h-14 flex-col items-center justify-center rounded-nested',
              selected ? 'bg-text-1 text-bg' : 'bg-surface-2 text-text-1',
            )}
          >
            <span className="type-title tabular">{v}</span>
            {suffix ? (
              <span className={cn('type-caption', selected ? 'text-bg/75' : 'text-text-2')}>
                {suffix}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function PlanSummary({
  roadmap,
  name,
  goal,
  experience,
  energy,
  targets,
  recommendation,
  imported,
  templateKey,
  canBuildOwn,
  mode,
  onMode,
  planOptions,
}: {
  /** The personalising checklist and the first weeks, shown under the title. */
  roadmap?: ReactNode;
  name: string;
  goal: Goal;
  experience: Experience;
  energy: ReturnType<typeof energyPlan>;
  /** Calories, protein and a date for the target weight, when one was given. */
  targets: ReactNode;
  recommendation: ReturnType<typeof recommendProgram>;
  imported: Routine | null;
  templateKey: string | null;
  canBuildOwn: boolean;
  mode: 'recommended' | 'own';
  onMode: (mode: 'recommended' | 'own') => void;
  planOptions: Parameters<typeof personalizeTemplate>[1];
}) {
  const options = recommendation ? [recommendation.template, ...recommendation.alternatives] : [];
  const picked = options.find((t) => t.key === templateKey) ?? null;
  const preview = picked ? personalizeTemplate(picked, planOptions) : null;
  return (
    <section aria-labelledby="setup-question">
      <h1 id="setup-question" tabIndex={-1} className="type-display text-text-1 outline-none">
        {name ? `${name.split(/\s+/)[0]}, here is your plan` : 'Here is your plan'}
      </h1>
      <p className="type-body mt-2 text-text-2 [text-wrap:balance]">
        {GOAL_LABEL[goal]}, {EXPERIENCE_LABEL[experience].toLowerCase()}. Change any of it later in
        your profile.
      </p>
      {roadmap ? <div className="mt-6">{roadmap}</div> : null}

      {targets ? (
        targets
      ) : energy ? (
        <div className="mt-6 grid grid-cols-2 gap-3">
          <StatTile
            label="Daily calories"
            value={energy.targetKcal.toLocaleString('en-GB')}
            unit="kcal"
            caption={
              energy.adjustment === 0
                ? 'Your maintenance'
                : `Formula estimate ${energy.tdee.toLocaleString('en-GB')}, ${energy.adjustment > 0 ? '+' : '−'}${Math.round(Math.abs(energy.adjustment) * 100)}% for your goal`
            }
          />
          <StatTile
            label="Protein"
            value={`${energy.proteinG[0].toFixed(1)} to ${energy.proteinG[1].toFixed(1)}`}
            unit="g"
            caption="A day, spread over meals"
          />
        </div>
      ) : (
        <p className="type-meta mt-6 rounded-nested bg-surface-2 px-4 py-3 text-text-2">
          Add your sex, birth date, height and weight in your profile to see daily calories and
          protein worked out for you.
        </p>
      )}

      {imported ? (
        <div className="mt-6 rounded-panel border border-border bg-surface p-5">
          <p className="type-meta text-text-2">Your routine</p>
          <h2 className="type-title mt-0.5 break-words text-text-1">{imported.name}</h2>
          <p className="type-body mt-2 text-text-2">
            {imported.description}, with your days, exercises and sets as you left them. Your next
            workout starts from it, with last time&rsquo;s numbers ready. Change it any time under
            Routines.
          </p>
        </div>
      ) : recommendation ? (
        <div className="mt-6">
          <h2 className="type-title mb-3 text-text-1">Your routine</h2>
          {canBuildOwn ? (
            <div role="radiogroup" aria-label="Routine" className="mb-3 flex flex-col gap-2">
              <OptionCard
                title="Use the recommended routine"
                description={`${recommendation.template.name}. ${recommendation.reason}`}
                selected={mode === 'recommended'}
                onSelect={() => onMode('recommended')}
              />
              <OptionCard
                title="Build my own"
                description={`Set up the split you already follow, day by day. Every session after that opens with last time\u2019s numbers ready.`}
                selected={mode === 'own'}
                onSelect={() => onMode('own')}
              />
            </div>
          ) : (
            <div className="mb-3 rounded-panel border border-border bg-surface p-4">
              <p className="type-headline text-text-1">{recommendation.template.name}</p>
              <p className="type-body mt-1 text-text-2">{recommendation.reason}</p>
            </div>
          )}
          {mode === 'recommended' && preview ? (
            <ul className="flex flex-col gap-2" aria-label="Days in this routine">
              {preview.days.map((d) => (
                <li key={d.name} className="rounded-nested bg-surface-2 px-4 py-3">
                  <p className="type-headline text-text-1">
                    {d.name}
                    <span className="type-meta text-text-2">
                      {' '}
                      · {d.weekdays.map((w) => shortDayName(w)).join(', ')}
                    </span>
                  </p>
                  <p className="type-meta mt-0.5 text-text-2">
                    {d.exercises.map((e) => EXERCISE_NAME.get(e.key) ?? e.key).join(', ')}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="type-meta mt-3 text-text-2">
            Every muscle is trained at least twice a week. Change days, exercises and sets any time
            under Routines.
          </p>
        </div>
      ) : (
        <p className="type-meta mt-6 rounded-nested bg-surface-2 px-4 py-3 text-text-2">
          Tell us how many days you can train to get a routine recommendation.
        </p>
      )}
    </section>
  );
}
