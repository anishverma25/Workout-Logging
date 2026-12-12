import type { ZodType } from 'zod';
import {
  ActivityLog,
  PlanItem,
  CycleEntry,
  HealthContext,
  HealthLab,
  ExerciseTag,
  WaterLog,
  BodyMeasurement,
  BodyWeightEntry,
  CustomFood,
  Exercise,
  FoodLog,
  Preferences,
  Profile,
  Routine,
  RoutineDay,
  RoutineExercise,
  TrainingGoal,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '@/domain/models/schemas';
import type { DomainTable } from '../db';

/**
 * How local records (camelCase, Dexie) map to server rows (snake_case, Postgres).
 * Server rows never carry `origin`: only records the person created ever leave the device,
 * so everything that comes back from the server is origin 'user'.
 */

export type ServerTable =
  | 'profiles'
  | 'user_exercises'
  | 'routines'
  | 'routine_days'
  | 'routine_exercises'
  | 'workouts'
  | 'workout_exercises'
  | 'sets'
  | 'body_weight'
  | 'body_measurements'
  | 'goals'
  | 'food_logs'
  | 'custom_foods'
  | 'water_logs'
  | 'activity_logs'
  | 'plan_items'
  | 'cycle_entries'
  | 'health_context'
  | 'health_labs'
  | 'exercise_tags';

export type ServerRow = Record<string, unknown>;

interface TableSpec {
  local: DomainTable;
  server: ServerTable;
  /** Local field names besides the shared id and timestamps. */
  fields: string[];
  schema: ZodType;
  /** Extra local fields that are implied for records coming from the server. */
  implied?: Record<string, unknown>;
  /**
   * Fields added after release. If the server does not have their columns yet (its migration
   * has not been run), rows that leave them empty still sync without them (`SupabaseRemote`).
   */
  optional?: string[];
  /**
   * Late fields a row can go without while the server lacks their column: the profile photo
   * must not hold back a new calorie target. They reach the server with the row's next change.
   */
  dropWhenMissing?: string[];
  /**
   * A table added after release. If the server does not have it yet (its migration has not
   * been run), its rows wait on the phone and every other table keeps syncing.
   */
  late?: boolean;
}

/** Parents before children, so foreign keys hold when pushing and pulling. */
export const TABLE_SPECS: TableSpec[] = [
  {
    local: 'profiles',
    server: 'profiles',
    fields: [
      'displayName',
      'birthDate',
      'goal',
      'experience',
      'sex',
      'heightCm',
      'trainingDays',
      'sessionMinutes',
      'equipment',
      'dailyActivity',
      'calorieTarget',
      'proteinTargetG',
      'dietType',
      'katoriMl',
      'targetMode',
      'carbsTargetG',
      'fatTargetG',
      'fibreTargetG',
      'waterTargetMl',
      'waterGlassMl',
      'avatar',
      // Onboarding v2 (migration 0049).
      'motivation',
      'obstacles',
      'eventDate',
      'committedAt',
      'reminderPrefs',
      'onboardingId',
      'paywallVariant',
      'guideDoneAt',
    ],
    schema: Profile,
    optional: [
      'avatar',
      'motivation',
      'obstacles',
      'eventDate',
      'committedAt',
      'reminderPrefs',
      'onboardingId',
      'paywallVariant',
      'guideDoneAt',
    ],
    dropWhenMissing: [
      'avatar',
      'motivation',
      'obstacles',
      'eventDate',
      'committedAt',
      'reminderPrefs',
      'onboardingId',
      'paywallVariant',
      'guideDoneAt',
    ],
  },
  {
    local: 'exercises',
    server: 'user_exercises',
    fields: [
      'name',
      'primaryMuscle',
      'secondaryMuscles',
      'equipment',
      'category',
      'trackingType',
      'loadMode',
      'instructions',
      'primaryGroup',
      'secondaryGroups',
    ],
    schema: Exercise,
    implied: { isCustom: true },
    // Migration 0044 (December 2026). Until it runs, the exercise syncs with its 12-group fields.
    optional: ['primaryGroup', 'secondaryGroups'],
    dropWhenMissing: ['primaryGroup', 'secondaryGroups'],
  },
  {
    local: 'routines',
    server: 'routines',
    fields: ['name', 'description', 'isActive'],
    schema: Routine,
  },
  {
    local: 'routineDays',
    server: 'routine_days',
    fields: ['routineId', 'name', 'order', 'weekdays'],
    schema: RoutineDay,
  },
  {
    local: 'routineExercises',
    server: 'routine_exercises',
    fields: [
      'routineDayId',
      'exerciseId',
      'order',
      'targetSets',
      'repMin',
      'repMax',
      'targetRir',
      'restSeconds',
      'notes',
      'supersetGroup',
      'angleDeg',
      'bySide',
    ],
    optional: ['bySide'],
    schema: RoutineExercise,
  },
  {
    local: 'workouts',
    server: 'workouts',
    fields: [
      'name',
      'routineId',
      'routineDayId',
      'status',
      'startedAt',
      'endedAt',
      'pausedAt',
      'pausedMs',
      'notes',
      'timeZone',
      'readiness',
      'sessionRpe',
      'kcalBurned',
      'easyDay',
    ],
    optional: ['easyDay'],
    schema: Workout,
  },
  {
    local: 'workoutExercises',
    server: 'workout_exercises',
    fields: [
      'workoutId',
      'exerciseId',
      'exerciseName',
      'order',
      'notes',
      'target',
      'supersetGroup',
      'angleDeg',
      'bySide',
    ],
    optional: ['bySide'],
    schema: WorkoutExercise,
  },
  {
    local: 'sets',
    server: 'sets',
    fields: [
      'workoutId',
      'workoutExerciseId',
      'exerciseId',
      'order',
      'setType',
      'weightKg',
      'reps',
      'rir',
      'rpe',
      'durationSec',
      'distanceM',
      'completedAt',
      'notes',
      'repsLeft',
      'repsRight',
    ],
    optional: ['repsLeft', 'repsRight'],
    schema: WorkoutSet,
  },
  {
    local: 'bodyWeights',
    server: 'body_weight',
    fields: ['measuredAt', 'weightKg', 'enteredUnit', 'note'],
    schema: BodyWeightEntry,
  },
  {
    local: 'bodyMeasurements',
    server: 'body_measurements',
    fields: [
      'measuredAt',
      'waistCm',
      'neckCm',
      'hipCm',
      'chestCm',
      'armCm',
      'thighCm',
      'calfCm',
      'bodyFatPct',
      'note',
    ],
    schema: BodyMeasurement,
  },
  {
    local: 'goals',
    server: 'goals',
    fields: ['kind', 'exerciseId', 'targetValue', 'startValue', 'targetDate', 'achievedAt'],
    schema: TrainingGoal,
  },
  {
    local: 'customFoods',
    server: 'custom_foods',
    fields: [
      'name',
      'kind',
      'kcal',
      'proteinG',
      'carbsG',
      'fatG',
      'fibreG',
      'pieceG',
      'servings',
      'cookedG',
      'ingredients',
      'diet',
      'recipeLines',
    ],
    schema: CustomFood,
    // Migration 0043 (December 2026). Until it runs, a recipe still syncs its name and numbers.
    optional: ['recipeLines'],
    dropWhenMissing: ['recipeLines'],
  },
  {
    local: 'foodLogs',
    server: 'food_logs',
    fields: [
      'date',
      'meal',
      'foodId',
      'foodName',
      'amount',
      'unit',
      'size',
      'grams',
      'oilLevel',
      'kcal',
      'proteinG',
      'carbsG',
      'fatG',
      'fibreG',
      'libraryVersion',
    ],
    schema: FoodLog,
  },
  {
    local: 'waterLogs',
    server: 'water_logs',
    fields: ['date', 'ml'],
    schema: WaterLog,
  },
  {
    local: 'activityLogs',
    server: 'activity_logs',
    fields: [
      'date',
      'kind',
      'activity',
      'minutes',
      'distanceKm',
      'speedKmh',
      'inclinePct',
      'watts',
      'effort',
      'steps',
      'kcal',
      'kcalSource',
    ],
    schema: ActivityLog,
  },
  {
    local: 'planItems',
    server: 'plan_items',
    fields: ['kind', 'startDate', 'endDate', 'status', 'data'],
    schema: PlanItem,
    late: true,
  },
  // Cycle and health (December 2026): private, owner-only rows (migration 0047).
  {
    local: 'cycleEntries',
    server: 'cycle_entries',
    fields: ['date', 'data'],
    schema: CycleEntry,
    late: true,
  },
  {
    local: 'healthContext',
    server: 'health_context',
    fields: ['effectiveFrom', 'data'],
    schema: HealthContext,
    late: true,
  },
  {
    local: 'healthLabs',
    server: 'health_labs',
    fields: ['date', 'kind', 'value', 'unit'],
    schema: HealthLab,
    late: true,
  },
  {
    local: 'exerciseTags',
    server: 'exercise_tags',
    fields: ['workoutId', 'exerciseId', 'date', 'kind'],
    schema: ExerciseTag,
    late: true,
  },
];

/** Server tables added after release (see `TableSpec.late`). */
export const LATE_TABLES: ReadonlySet<string> = new Set(
  TABLE_SPECS.filter((s) => s.late).map((s) => s.server),
);

export const specFor = (table: DomainTable) => TABLE_SPECS.find((s) => s.local === table);

/** Server columns added after release, by table (see `TableSpec.optional`). */
export const LATE_COLUMNS: Partial<Record<ServerTable, string[]>> = Object.fromEntries(
  TABLE_SPECS.filter((s) => s.optional?.length).map((s) => [
    s.server,
    s.optional!.map((f) => toSnake(f)),
  ]),
);

/** Late columns a row may be sent without (see `TableSpec.dropWhenMissing`). */
export const DROPPABLE_COLUMNS: Partial<Record<ServerTable, string[]>> = Object.fromEntries(
  TABLE_SPECS.filter((s) => s.dropWhenMissing?.length).map((s) => [
    s.server,
    s.dropWhenMissing!.map((f) => toSnake(f)),
  ]),
);

const BASE_FIELDS = ['id', 'createdAt', 'updatedAt', 'deletedAt'];
/** Postgres numeric comes back as a number or a string depending on the client. */
const NUMERIC_FIELDS = new Set([
  'weightKg',
  'rir',
  'rpe',
  'distanceM',
  'targetRir',
  'pausedMs',
  'heightCm',
  'trainingDays',
  'sessionMinutes',
  'calorieTarget',
  'proteinTargetG',
  'sessionRpe',
  'kcalBurned',
  'supersetGroup',
  'angleDeg',
  'exerciseChangeRestSeconds',
  'waistCm',
  'neckCm',
  'hipCm',
  'chestCm',
  'armCm',
  'thighCm',
  'calfCm',
  'bodyFatPct',
  'targetValue',
  'startValue',
  'katoriMl',
  'kcal',
  'proteinG',
  'carbsG',
  'fatG',
  'fibreG',
  'pieceG',
  'cookedG',
  'amount',
  'grams',
  'ml',
  'distanceKm',
  'speedKmh',
  'inclinePct',
  'watts',
  'steps',
  'minutes',
  'carbsTargetG',
  'fatTargetG',
  'fibreTargetG',
  'waterTargetMl',
  'waterGlassMl',
]);

export function toSnake(field: string): string {
  if (field === 'order') return 'order_index';
  return field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

/** Timestamps are compared as strings for "newer wins", so they must share one format. */
export function normalizeTimestamp(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function toServerRow(spec: TableSpec, record: object, userId: string): ServerRow {
  const r = record as Record<string, unknown>;
  const row: ServerRow = { user_id: userId };
  for (const f of [...BASE_FIELDS, ...spec.fields]) row[toSnake(f)] = r[f] ?? null;
  return row;
}

/**
 * Converts and validates a server row. Returns null for rows that do not pass the local
 * schema, so a bad row can never break the screens that read it.
 */
export function fromServerRow(spec: TableSpec, row: ServerRow): Record<string, unknown> | null {
  const record: Record<string, unknown> = { origin: 'user', ...spec.implied };
  for (const f of [...BASE_FIELDS, ...spec.fields]) {
    let value = row[toSnake(f)] ?? null;
    if (value !== null && f.endsWith('At')) value = normalizeTimestamp(value);
    // `date` columns stay plain YYYY-MM-DD strings.
    if (
      typeof value === 'string' &&
      (f === 'birthDate' ||
        f === 'targetDate' ||
        f === 'date' ||
        f === 'startDate' ||
        f === 'endDate')
    )
      value = value.slice(0, 10);
    if (value !== null && NUMERIC_FIELDS.has(f)) value = Number(value);
    record[f] = value;
  }
  const parsed = spec.schema.safeParse(record);
  return parsed.success ? (parsed.data as Record<string, unknown>) : null;
}

// Preferences live in the meta table locally and in user_preferences on the server.

export function preferencesToRow(prefs: Preferences, updatedAt: string, userId: string): ServerRow {
  return {
    user_id: userId,
    weight_unit: prefs.weightUnit,
    effort_metric: prefs.effortMetric,
    week_starts_on: prefs.weekStartsOn,
    default_rest_seconds: prefs.defaultRestSeconds,
    auto_start_rest: prefs.autoStartRest,
    length_unit: prefs.lengthUnit,
    exercise_change_rest_seconds: prefs.exerciseChangeRestSeconds,
    updated_at: updatedAt,
  };
}

export function preferencesFromRow(
  row: ServerRow,
): { prefs: Preferences; updatedAt: string } | null {
  const parsed = Preferences.safeParse({
    weightUnit: row.weight_unit,
    effortMetric: row.effort_metric,
    weekStartsOn: Number(row.week_starts_on),
    defaultRestSeconds: Number(row.default_rest_seconds),
    autoStartRest: row.auto_start_rest,
    lengthUnit: row.length_unit ?? 'cm',
    exerciseChangeRestSeconds:
      row.exercise_change_rest_seconds == null ? null : Number(row.exercise_change_rest_seconds),
  });
  const updatedAt = normalizeTimestamp(row.updated_at);
  return parsed.success && updatedAt ? { prefs: parsed.data, updatedAt } : null;
}
