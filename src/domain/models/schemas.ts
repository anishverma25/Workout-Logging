import { z } from 'zod';

/**
 * Every persisted record carries:
 * - a client-generated UUID (stable across devices, safe for idempotent sync)
 * - created/updated/deleted timestamps (soft delete, sync friendly)
 * - an origin, so demo data can be removed without touching real data
 */
export const RecordOrigin = z.enum(['system', 'demo', 'user']);
export type RecordOrigin = z.infer<typeof RecordOrigin>;

const isoDateTime = z.string().datetime({ offset: true });

const baseRecord = {
  id: z.string().uuid(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  deletedAt: isoDateTime.nullable(),
  origin: RecordOrigin,
};

export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'adductors',
  'calves',
  'abs',
  'cardio',
] as const;
export const MuscleGroup = z.enum(MUSCLE_GROUPS);
export type MuscleGroup = z.infer<typeof MuscleGroup>;
/** Muscle groups that strength analytics count (cardio is a category, not a muscle). */
export const STRENGTH_MUSCLES = MUSCLE_GROUPS.filter((m) => m !== 'cardio') as Exclude<
  MuscleGroup,
  'cardio'
>[];

export const Equipment = z.enum([
  'barbell',
  'dumbbell',
  'cable',
  'machine',
  'bodyweight',
  'kettlebell',
  'band',
  'other',
]);
export type Equipment = z.infer<typeof Equipment>;

/** Decides which metrics apply to an exercise. Only weight_reps feeds volume load and e1RM. */
export const TrackingType = z.enum([
  'weight_reps',
  'bodyweight_reps',
  'weighted_bodyweight',
  'assisted_bodyweight',
  'duration',
  'distance',
  /** Time and distance together (runs, rides, rows). */
  'cardio',
]);
export type TrackingType = z.infer<typeof TrackingType>;

/** per_hand: the logged load is one dumbbell or one side; volume counts both sides. */
export const LoadMode = z.enum(['total', 'per_hand']);
export type LoadMode = z.infer<typeof LoadMode>;

export const SetType = z.enum(['warmup', 'working', 'backoff', 'drop']);
export type SetType = z.infer<typeof SetType>;

export const Exercise = z.object({
  ...baseRecord,
  name: z.string().min(1).max(80),
  primaryMuscle: MuscleGroup,
  secondaryMuscles: z.array(MuscleGroup),
  equipment: Equipment,
  category: z.enum(['compound', 'isolation']),
  trackingType: TrackingType,
  loadMode: LoadMode,
  instructions: z.string().nullable(),
  isCustom: z.boolean(),
  /**
   * Own exercises only (December 2026): the detailed muscle groups chosen ("forearms", "traps",
   * "obliques"; `domain/muscles/custom.ts`). primaryMuscle and secondaryMuscles keep the nearest
   * of the 12 stored groups, which older app versions read.
   */
  primaryGroup: z.string().min(1).max(40).nullish(),
  secondaryGroups: z.array(z.string().min(1).max(40)).max(12).nullish(),
});
export type Exercise = z.infer<typeof Exercise>;

/** Weekday numbers follow Date#getDay(): 0 = Sunday ... 6 = Saturday. */
export const Weekday = z.number().int().min(0).max(6);

export const Routine = z.object({
  ...baseRecord,
  name: z.string().min(1).max(60),
  description: z.string().nullable(),
  isActive: z.boolean(),
});
export type Routine = z.infer<typeof Routine>;

export const RoutineDay = z.object({
  ...baseRecord,
  routineId: z.string().uuid(),
  name: z.string().min(1).max(40),
  order: z.number().int().min(0),
  /** Planned weekdays for this day. Drives adherence. */
  weekdays: z.array(Weekday),
});
export type RoutineDay = z.infer<typeof RoutineDay>;

export const RoutineExercise = z.object({
  ...baseRecord,
  routineDayId: z.string().uuid(),
  exerciseId: z.string().uuid(),
  order: z.number().int().min(0),
  targetSets: z.number().int().min(1).max(20),
  // Up to 600 for timed exercises (seconds, batch 11); reps stay at 100 (`updateTargets`).
  repMin: z.number().int().min(1).max(600),
  repMax: z.number().int().min(1).max(600),
  targetRir: z.number().min(0).max(10).nullable(),
  restSeconds: z.number().int().min(0).max(900),
  notes: z.string().nullable(),
  /** Exercises of one day that share a number are done as a superset (no rest between). */
  supersetGroup: z.number().int().min(1).max(50).nullish(),
  /** Bench angle in degrees: positive for incline, negative for decline. */
  angleDeg: z.number().int().min(-45).max(90).nullish(),
  /** Reps logged for the left and right side apart. Null: the exercise's own default. */
  bySide: z.boolean().nullish(),
});
export type RoutineExercise = z.infer<typeof RoutineExercise>;

export const WorkoutStatus = z.enum(['in_progress', 'completed', 'cancelled']);
export type WorkoutStatus = z.infer<typeof WorkoutStatus>;

/** A workout is a historical record. It never changes when its routine changes. */
export const Workout = z.object({
  ...baseRecord,
  name: z.string().min(1).max(60),
  routineId: z.string().uuid().nullable(),
  routineDayId: z.string().uuid().nullable(),
  status: WorkoutStatus,
  startedAt: isoDateTime,
  endedAt: isoDateTime.nullable(),
  /** Set while paused. Paused time is excluded from the workout duration. */
  pausedAt: isoDateTime.nullable(),
  /** Total paused milliseconds from completed pauses. */
  pausedMs: z.number().int().min(0),
  notes: z.string().nullable(),
  timeZone: z.string(),
  /** How the person felt before training (1 to 5 each). Optional. */
  readiness: z
    .object({
      sleep: z.number().int().min(1).max(5),
      energy: z.number().int().min(1).max(5),
      soreness: z.number().int().min(1).max(5),
    })
    .nullish(),
  /** Whole-session effort, 1 to 10 (Foster's session RPE), asked when finishing. */
  sessionRpe: z.number().min(1).max(10).nullish(),
  /** Active calories the person typed from a watch or tracker; null uses our estimate. */
  kcalBurned: z.number().int().min(0).max(10000).nullish(),
  /**
   * An easier session on a hard day (women 1B): she chose Shorter, Lighter or Gentler swaps in
   * the check-in. Private; Progress counts it as a full session, stalls treat it like a lighter
   * week. Late column `workouts.easy_day` (migration 0047).
   */
  easyDay: z.boolean().nullish(),
});
export type Workout = z.infer<typeof Workout>;
export type Readiness = NonNullable<Workout['readiness']>;

export const TargetSnapshot = z.object({
  sets: z.number().int(),
  repMin: z.number().int(),
  repMax: z.number().int(),
  rir: z.number().nullable(),
  /** Planned rest in seconds. Missing on workouts logged before it was recorded. */
  rest: z.number().int().min(0).max(900).nullable().optional(),
});
export type TargetSnapshot = z.infer<typeof TargetSnapshot>;

export const WorkoutExercise = z.object({
  ...baseRecord,
  workoutId: z.string().uuid(),
  exerciseId: z.string().uuid(),
  /** Snapshot of the name at logging time, so renames never rewrite history. */
  exerciseName: z.string(),
  order: z.number().int().min(0),
  notes: z.string().nullable(),
  /** Snapshot of the routine targets at logging time. */
  target: TargetSnapshot.nullable(),
  supersetGroup: z.number().int().min(1).max(50).nullish(),
  /** Bench angle in degrees: positive for incline, negative for decline. */
  angleDeg: z.number().int().min(-45).max(90).nullish(),
  /** Reps logged for the left and right side apart. Null: the exercise's own default. */
  bySide: z.boolean().nullish(),
});
export type WorkoutExercise = z.infer<typeof WorkoutExercise>;

export const WorkoutSet = z.object({
  ...baseRecord,
  workoutId: z.string().uuid(),
  workoutExerciseId: z.string().uuid(),
  exerciseId: z.string().uuid(),
  order: z.number().int().min(0),
  setType: SetType,
  weightKg: z.number().min(0).max(1000).nullable(),
  /**
   * Reps. For a set logged per side, the weaker side: strength numbers (e1RM, records,
   * suggestions) use what both sides managed.
   */
  reps: z.number().int().min(0).max(1000).nullable(),
  /** Reps with the left and right side, for one-arm and one-leg sets; volume counts both. */
  repsLeft: z.number().int().min(0).max(1000).nullish(),
  repsRight: z.number().int().min(0).max(1000).nullish(),
  rir: z.number().min(0).max(10).nullable(),
  rpe: z.number().min(1).max(10).nullable(),
  durationSec: z.number().int().min(0).nullable(),
  distanceM: z.number().min(0).nullable(),
  /** Null until the set is marked complete. Only completed sets count in analytics. */
  completedAt: isoDateTime.nullable(),
  notes: z.string().nullable(),
});
export type WorkoutSet = z.infer<typeof WorkoutSet>;

export const BodyWeightEntry = z.object({
  ...baseRecord,
  measuredAt: isoDateTime,
  weightKg: z.number().min(20).max(400),
  enteredUnit: z.enum(['kg', 'lb']),
  note: z.string().nullable(),
});
export type BodyWeightEntry = z.infer<typeof BodyWeightEntry>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const Goal = z.enum([
  'hypertrophy',
  'strength',
  'strength_hypertrophy',
  'fat_loss',
  'recomposition',
  'general_fitness',
]);
export type Goal = z.infer<typeof Goal>;
export const Experience = z.enum(['beginner', 'intermediate', 'advanced']);
export type Experience = z.infer<typeof Experience>;
/** Sex as used by the energy and strength-standard formulas. Unspecified hides those numbers. */
export const Sex = z.enum(['male', 'female', 'unspecified']);
export type Sex = z.infer<typeof Sex>;
export const GymAccess = z.enum(['full_gym', 'dumbbells', 'home']);
export type GymAccess = z.infer<typeof GymAccess>;
/** How active the day is outside training: sets the activity factor for daily energy. */
export const DailyActivity = z.enum(['sitting', 'mixed', 'on_feet', 'physical']);
export type DailyActivity = z.infer<typeof DailyActivity>;

/** Longest profile photo data URL accepted (the server allows 80,000). */
export const AVATAR_MAX_CHARS = 70_000;

export const Profile = z.object({
  ...baseRecord,
  displayName: z.string().min(1).max(60),
  birthDate: isoDate.nullable(),
  goal: Goal,
  experience: Experience,
  sex: Sex.nullish(),
  heightCm: z.number().min(100).max(250).nullish(),
  /** Training days per week the person plans for. */
  trainingDays: z.number().int().min(1).max(7).nullish(),
  sessionMinutes: z.number().int().min(15).max(240).nullish(),
  equipment: GymAccess.nullish(),
  dailyActivity: DailyActivity.nullish(),
  /** Daily targets the person set themselves; null uses the calculated ones. */
  calorieTarget: z.number().int().min(800).max(8000).nullish(),
  proteinTargetG: z.number().int().min(20).max(500).nullish(),
  /** What the person eats, for food suggestions: Jain is vegetarian without onion, garlic, roots. */
  dietType: z.enum(['veg', 'egg', 'nonveg', 'jain']).nullish(),
  /** The size of their own katori in ml, set once; portions use it instead of the standard. */
  katoriMl: z.number().int().min(80).max(500).nullish(),
  /** How food targets are set: worked out from the body and goal, or the person's own numbers. */
  targetMode: z.enum(['calculated', 'own']).nullish(),
  carbsTargetG: z.number().int().min(0).max(1500).nullish(),
  fatTargetG: z.number().int().min(10).max(500).nullish(),
  fibreTargetG: z.number().int().min(0).max(150).nullish(),
  /** Water in ml a day, and the size of the person's own glass in ml. */
  waterTargetMl: z.number().int().min(500).max(8000).nullish(),
  waterGlassMl: z.number().int().min(100).max(1000).nullish(),
  /**
   * Profile photo (October 2026): a square JPEG made on the phone, 256 px, as a data URL so it
   * syncs with the profile row. Capped well under the server's check.
   */
  avatar: z
    .string()
    .max(AVATAR_MAX_CHARS)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
    .nullish(),
  /** Onboarding v2 (December 2026, migration 0049): why they train, in fixed keys. */
  motivation: z
    .array(z.string().regex(/^[a-z_]+$/))
    .max(8)
    .nullish(),
  /** What got in the way before, in fixed keys. */
  obstacles: z
    .array(z.string().regex(/^[a-z_]+$/))
    .max(8)
    .nullish(),
  /** An event they are training for, yyyy-mm-dd. */
  eventDate: isoDate.nullish(),
  /** When they committed to their first 4 weeks. */
  committedAt: isoDateTime.nullish(),
  /** What they want reminders for (preferences only; delivery is per device). */
  reminderPrefs: z
    .object({
      trainingTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      workout: z.boolean(),
      meals: z.boolean(),
      weekly: z.boolean(),
      trialEnd: z.boolean(),
      timezone: z.string().max(64),
    })
    .nullish(),
  /** The random id made on the phone during onboarding (links the funnel and the variant). */
  onboardingId: z.string().uuid().nullish(),
  /** The Pro screen they saw. */
  paywallVariant: z.enum(['a', 'b']).nullish(),
  /** When the app guide was finished or skipped (shown once per account). */
  guideDoneAt: isoDateTime.nullish(),
});
export type Profile = z.infer<typeof Profile>;
export type ReminderPrefs = NonNullable<Profile['reminderPrefs']>;

/** Tape measurements (cm) and an optional body-fat reading from a scale or scan. */
export const BodyMeasurement = z.object({
  ...baseRecord,
  measuredAt: isoDateTime,
  waistCm: z.number().min(30).max(250).nullable(),
  neckCm: z.number().min(15).max(80).nullable(),
  hipCm: z.number().min(40).max(250).nullable(),
  chestCm: z.number().min(40).max(250).nullable(),
  armCm: z.number().min(10).max(80).nullable(),
  thighCm: z.number().min(20).max(120).nullable(),
  calfCm: z.number().min(15).max(80).nullable(),
  bodyFatPct: z.number().min(2).max(70).nullable(),
  note: z.string().max(500).nullable(),
});
export type BodyMeasurement = z.infer<typeof BodyMeasurement>;
export const MEASUREMENT_FIELDS = [
  'waistCm',
  'neckCm',
  'hipCm',
  'chestCm',
  'armCm',
  'thighCm',
  'calfCm',
] as const;
export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number];

export const GoalKind = z.enum(['exercise_e1rm', 'exercise_load', 'body_weight']);
export type GoalKind = z.infer<typeof GoalKind>;

export const MealSlot = z.enum(['breakfast', 'lunch', 'snacks', 'dinner']);
export const FoodUnit = z.enum([
  'katori',
  'ladle',
  'glass',
  'cup',
  'tbsp',
  'tsp',
  'piece',
  'serving',
  'share',
  'g',
  'plate',
  'bowl',
  'ml',
]);
const grams = z.number().min(0).max(1000);

/**
 * One food eaten. The numbers are a snapshot taken when it was logged, the way workouts keep
 * exercise names: improving the food library later never rewrites someone's history.
 */
export const FoodLog = z.object({
  ...baseRecord,
  /** Local calendar day it was eaten, yyyy-mm-dd. */
  date: isoDate,
  meal: MealSlot,
  /** A built-in food id ("dal-tadka") or the id of the person's own food. */
  foodId: z.string().min(1).max(80),
  foodName: z.string().min(1).max(80),
  amount: z.number().positive().max(5000),
  unit: FoodUnit,
  size: z.enum(['small', 'medium', 'large']).nullable(),
  grams: z.number().positive().max(5000),
  oilLevel: z.enum(['light', 'normal', 'rich']).nullable(),
  kcal: z.number().min(0).max(10000),
  proteinG: grams,
  carbsG: grams,
  fatG: grams,
  fibreG: grams,
  /** Library version the numbers came from; null for the person's own foods. */
  libraryVersion: z.number().int().nullable(),
});
export type FoodLog = z.infer<typeof FoodLog>;

/** One drink of water: the amount in ml, on the day it was drunk. */
export const WaterLog = z.object({
  ...baseRecord,
  date: isoDate,
  ml: z.number().int().min(50).max(5000),
});
export type WaterLog = z.infer<typeof WaterLog>;

export const CARDIO_ACTIVITIES = [
  'treadmill_walk',
  'treadmill_run',
  'stair_machine',
  'cycle_indoor',
  'elliptical',
  'rowing_machine',
  'walk_outdoor',
  'run_outdoor',
  'cycle_outdoor',
  'swimming',
  'hiit',
  'other',
] as const;
export const CardioActivity = z.enum(CARDIO_ACTIVITIES);
export type CardioActivity = z.infer<typeof CardioActivity>;

/**
 * Movement outside the weights: a cardio session, or a day's steps (one record a day). The
 * calories are what the person counts: an estimate worked out when it was saved, or a number
 * they typed from a watch or a machine. Estimates are kept so history never shifts.
 */
export const ActivityLog = z.object({
  ...baseRecord,
  date: isoDate,
  kind: z.enum(['cardio', 'steps']),
  activity: CardioActivity.nullable(),
  minutes: z.number().int().min(1).max(1000).nullable(),
  distanceKm: z.number().min(0).max(500).nullable(),
  speedKmh: z.number().min(0.5).max(30).nullable(),
  inclinePct: z.number().min(0).max(40).nullable(),
  watts: z.number().int().min(10).max(1000).nullable(),
  effort: z.enum(['light', 'moderate', 'hard']).nullable(),
  steps: z.number().int().min(1).max(200000).nullable(),
  /** Active calories: above what the body burns at rest. */
  kcal: z.number().int().min(0).max(10000),
  kcalSource: z.enum(['estimated', 'typed']),
});
export type ActivityLog = z.infer<typeof ActivityLog>;

/**
 * One thing the adaptive plan remembers (November 2026): something coming up, something that
 * hurts, a week's decision and its answer, a temporary change with how to put it back, a fact
 * Macrotrophy AI may use, or a week of planned meals. One table for all of them: each is small,
 * dated and owned by the person, and they sync like every other log.
 */
export const PLAN_ITEM_KINDS = [
  'event',
  'pain',
  'decision',
  'temporary',
  'memory',
  'meal_plan',
] as const;
export const PlanItem = z.object({
  ...baseRecord,
  kind: z.enum(PLAN_ITEM_KINDS),
  /** First and last day it is about, when it has dates. */
  startDate: isoDate.nullable(),
  endDate: isoDate.nullable(),
  /** done: acted on, ended or put back. */
  status: z.enum(['active', 'done']),
  /** What it holds, by kind (see `data/repositories/plan.ts`). */
  data: z.record(z.string(), z.unknown()),
});
export type PlanItem = z.infer<typeof PlanItem>;

/*
 * Cycle and health (December 2026, plan "Macrotrophy for women", pass 1A). Private to the person:
 * never in Community, groups, boards, share cards, the weekly report or the AI brief (tested).
 * The details live in `data` so a later app version can add fields without a migration; unknown
 * fields from a newer version are kept (`passthrough`), never stripped.
 */
export const FLOW_LEVELS = ['spotting', 'light', 'medium', 'heavy', 'very_heavy'] as const;
export const SOAK_LEVELS = ['light', 'half', 'full'] as const;
export const CYCLE_SYMPTOMS = [
  'cramps',
  'tiredness',
  'headache',
  'bloating',
  'back_pain',
  'breast_tenderness',
  'low_mood',
  'poor_sleep',
  'dizziness',
  'breathlessness',
] as const;
export type CycleSymptom = (typeof CYCLE_SYMPTOMS)[number];
export const FLOW_SIGNS = [
  'under_2_hours',
  'soaking_hourly',
  'doubling_up',
  'changing_at_night',
  'large_clots',
] as const;
const count = z.number().int().min(0).max(200);
const soak = z.object({ light: count, half: count, full: count });
export const CycleDayData = z
  .object({
    /** The first day of a period (spotting never starts one). */
    periodStart: z.boolean().optional(),
    /** The last day of a period. */
    periodEnd: z.boolean().optional(),
    flow: z.enum(FLOW_LEVELS).nullable().optional(),
    /** Pad and tampon changes by how soaked they were (the PBAC chart). */
    pads: soak.optional(),
    tampons: soak.optional(),
    clotsSmall: count.optional(),
    clotsLarge: count.optional(),
    flooding: count.optional(),
    /** Menstrual cup: ml summed over the day's empties. */
    cupMl: z.number().min(0).max(1000).optional(),
    /** Cloth pads or period underwear: changes only (no score for these). */
    changes: count.optional(),
    flowSigns: z.array(z.enum(FLOW_SIGNS)).max(10).optional(),
    overall: z.enum(['none', 'mild', 'strong']).nullable().optional(),
    symptoms: z.array(z.enum(CYCLE_SYMPTOMS)).max(12).optional(),
    /** Each symptom's own level (December 2026); older days use `overall` for all. */
    symptomLevels: z
      .partialRecord(z.enum(CYCLE_SYMPTOMS), z.enum(['mild', 'strong']))
      .optional()
      .catch(undefined),
    note: z.string().max(200).optional(),
  })
  .passthrough();
export type CycleDayData = z.infer<typeof CycleDayData>;

export const CycleEntry = z.object({
  ...baseRecord,
  date: isoDate,
  data: CycleDayData,
});
export type CycleEntry = z.infer<typeof CycleEntry>;

export const CYCLE_CONTEXTS = [
  'regular',
  'irregular',
  'pill',
  'hormonal_coil',
  'implant_injection',
  'copper_coil',
  'no_periods',
  'pregnant',
  'not_say',
] as const;
export type CycleContext = (typeof CYCLE_CONTEXTS)[number];
export const STATED_LENGTHS = ['21_25', '26_30', '31_35', 'varies', 'unknown'] as const;
export const HARD_DAYS = ['before', 'day1', 'day2', 'day3', 'later', 'none'] as const;
export const PERIOD_PRODUCTS = ['pads', 'cloth', 'tampons', 'cup', 'underwear'] as const;
export const HEALTH_MODULES = [
  'tracking',
  'hard_days',
  'weight',
  'heavy',
  'nutrients',
  'pcos',
  'pelvic',
] as const;
export const HealthContextData = z
  .object({
    context: z.enum(CYCLE_CONTEXTS),
    statedLength: z.enum(STATED_LENGTHS).nullable().optional(),
    /** The last period start she remembered in setup, until her logs take over. */
    lastStart: isoDate.nullable().optional(),
    hardDays: z.array(z.enum(HARD_DAYS)).max(6).optional(),
    usualSymptoms: z.array(z.string().max(30)).max(12).optional(),
    products: z.array(z.enum(PERIOD_PRODUCTS)).max(5).optional(),
    modules: z.array(z.enum(HEALTH_MODULES)).max(10).optional(),
    predictionOn: z.boolean().optional(),
    discreet: z.boolean().optional(),
    aiConsent: z.boolean().optional(),
    shading: z.boolean().optional(),
    /** Turned off: nothing shows or acts until she turns it on again. Data is kept. */
    off: z.boolean().optional(),
    consentVersion: z.number().int().min(1).max(100).optional(),
    consentedAt: isoDateTime.optional(),
  })
  .passthrough();
export type HealthContextData = z.infer<typeof HealthContextData>;

export const HealthContext = z.object({
  ...baseRecord,
  /** The day this method or situation started (a change of method starts a new row). */
  effectiveFrom: isoDate,
  data: HealthContextData,
});
export type HealthContext = z.infer<typeof HealthContext>;

/** A blood test result typed from her report (pass 2). */
export const HealthLab = z.object({
  ...baseRecord,
  date: isoDate,
  kind: z.enum(['haemoglobin', 'ferritin']),
  value: z.number().min(0).max(100000),
  unit: z.string().min(1).max(12),
});
export type HealthLab = z.infer<typeof HealthLab>;

/** A private tag on an exercise in a workout, such as "leaked on this" (pass 2). */
export const ExerciseTag = z.object({
  ...baseRecord,
  workoutId: z.string().uuid().nullable(),
  exerciseId: z.string().min(1).max(80),
  date: isoDate,
  kind: z.enum(['leak', 'pressure']),
});
export type ExerciseTag = z.infer<typeof ExerciseTag>;

const per100Record = z.object({
  kcal: z.number().min(0).max(900),
  proteinG: z.number().min(0).max(100),
  carbsG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
  fibreG: z.number().min(0).max(100),
});

/** One ingredient of a recipe made in the recipe builder (see `domain/nutrition/recipe.ts`). */
export const RecipeLineRecord = z.object({
  ref: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(60),
  amount: z.number().positive().max(100_000),
  unit: z.enum([
    'katori',
    'ladle',
    'glass',
    'cup',
    'tbsp',
    'tsp',
    'piece',
    'serving',
    'share',
    'g',
    'plate',
    'bowl',
    'ml',
  ]),
  grams: z.number().positive().max(10_000),
  per100: per100Record,
  diet: z.enum(['veg', 'egg', 'nonveg']),
  source: z.string().min(1).max(20),
});
export type RecipeLineRecord = z.infer<typeof RecipeLineRecord>;

/**
 * A food the person added: from a label (per 100 g) or their own recipe, such as the family
 * pot. Recipes keep their ingredients so they can be edited; the per 100 g values are worked
 * out from them when saved.
 */
export const CustomFood = z.object({
  ...baseRecord,
  name: z.string().trim().min(1).max(60),
  kind: z.enum(['food', 'recipe']),
  kcal: z.number().min(0).max(900),
  proteinG: z.number().min(0).max(100),
  carbsG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
  fibreG: z.number().min(0).max(100),
  /** Weight of one piece, when it comes in pieces. */
  pieceG: z.number().positive().max(2000).nullable(),
  /** People a recipe feeds; one share is the pot divided by this. */
  servings: z.number().int().min(1).max(50).nullable(),
  cookedG: z.number().positive().max(20000).nullable(),
  ingredients: z
    .array(z.object({ id: z.string().min(1).max(40), grams: z.number().positive().max(10000) }))
    .max(40)
    .nullable(),
  diet: z.enum(['veg', 'egg', 'nonveg']),
  /**
   * The recipe builder's ingredients (December 2026): any food, each with its own numbers kept,
   * so the recipe never changes when the library does. Missing on older records and on label
   * foods. Older app versions ignore it (they read `ingredients`, filled only when every line
   * is one of the basic recipe ingredients).
   */
  recipeLines: z.array(RecipeLineRecord).max(40).nullish(),
});
export type CustomFood = z.infer<typeof CustomFood>;

/** A target the person set: a lift or a body weight, optionally by a date. */
export const TrainingGoal = z.object({
  ...baseRecord,
  kind: GoalKind,
  exerciseId: z.string().uuid().nullable(),
  /** In kg. */
  targetValue: z.number().min(1).max(1000),
  /** The value when the goal was set, in kg. Null if there was none yet. */
  startValue: z.number().min(0).max(1000).nullable(),
  targetDate: isoDate.nullable(),
  achievedAt: isoDateTime.nullable(),
});
export type TrainingGoal = z.infer<typeof TrainingGoal>;

export const Preferences = z.object({
  weightUnit: z.enum(['kg', 'lb']),
  effortMetric: z.enum(['rir', 'rpe']),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]),
  defaultRestSeconds: z.number().int().min(15).max(900),
  /** Start the rest timer automatically when a set is marked done. */
  autoStartRest: z.boolean(),
  lengthUnit: z.enum(['cm', 'in']).default('cm'),
  /** Rest when moving on to the next exercise; null uses each exercise's own rest. */
  exerciseChangeRestSeconds: z.number().int().min(0).max(900).nullable().default(null),
});
export type Preferences = z.infer<typeof Preferences>;

/** Routine targets for one exercise, as edited in the routine builder. */
export const RoutineTargets = z
  .object({
    targetSets: z.number().int().min(1).max(20),
    repMin: z.number().int().min(1).max(600),
    repMax: z.number().int().min(1).max(600),
    targetRir: z.number().min(0).max(10).nullable(),
    restSeconds: z.number().int().min(0).max(900),
    notes: z.string().max(500).nullable(),
  })
  .refine((t) => t.repMin <= t.repMax, {
    message: 'Lowest reps must not be above highest reps',
    path: ['repMax'],
  });
export type RoutineTargets = z.infer<typeof RoutineTargets>;

export const CustomExerciseInput = z.object({
  name: z.string().trim().min(2, 'Give it a name of at least 2 characters').max(80),
  primaryMuscle: MuscleGroup,
  secondaryMuscles: z.array(MuscleGroup),
  equipment: Equipment,
  category: z.enum(['compound', 'isolation']),
  trackingType: TrackingType,
  loadMode: LoadMode,
  instructions: z.string().trim().max(1000).nullable(),
  /** The detailed groups (December 2026); when set, the 12-group fields follow from them. */
  primaryGroup: z.string().min(1).max(40).nullish(),
  secondaryGroups: z.array(z.string().min(1).max(40)).max(12).nullish(),
});
export type CustomExerciseInput = z.infer<typeof CustomExerciseInput>;

export const DEFAULT_PREFERENCES: Preferences = {
  weightUnit: 'kg',
  effortMetric: 'rir',
  weekStartsOn: 1,
  defaultRestSeconds: 120,
  autoStartRest: true,
  lengthUnit: 'cm',
  exerciseChangeRestSeconds: null,
};
