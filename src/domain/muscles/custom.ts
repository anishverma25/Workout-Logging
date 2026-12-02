import type { MuscleGroup } from '@/domain/models/schemas';
import { MUSCLES } from './taxonomy';

/**
 * Muscle groups for a person's own exercises (December 2026): any of the 26 groups of the
 * taxonomy (forearms, traps, lats, lower back, obliques...), plus cardio. Each also maps to the
 * nearest of the 12 stored groups, which is what app versions from before December read, so an
 * exercise made here never breaks an older phone signed in to the same account.
 */

export type ExerciseGroupId = string;

export interface ExerciseGroupOption {
  id: ExerciseGroupId;
  /** What people call it in the gym ("Lower back"). */
  label: string;
  /** The body region it sits in, for grouping the choices ("Back", "Arms"). */
  region: string;
}

/** Groups the taxonomy keeps outside the 12, stored under the nearest one (as the library does). */
const NEAREST: Record<string, MuscleGroup> = {
  forearms: 'biceps',
  'neck-flexors': 'back',
  'neck-extensors': 'back',
  'hip-flexors': 'abs',
};

const regionName = (id: string) => MUSCLES.find((m) => m.id === id)?.gym ?? id;

export const EXERCISE_GROUPS: ExerciseGroupOption[] = [
  ...MUSCLES.filter((m) => m.level === 2).map((m) => ({
    id: m.id,
    label: m.gym,
    region: regionName(m.parent ?? ''),
  })),
  { id: 'cardio', label: 'Cardio', region: 'Cardio' },
];

const GROUP_IDS = new Set(EXERCISE_GROUPS.map((g) => g.id));
export const isExerciseGroup = (id: string) => GROUP_IDS.has(id);

/** The stored group an exercise group counts toward. */
export function legacyOf(group: ExerciseGroupId): MuscleGroup {
  if (group === 'cardio') return 'cardio';
  const node = MUSCLES.find((m) => m.id === group && m.level === 2);
  if (!node) throw new Error(`Unknown muscle group ${group}`);
  return node.legacy ?? NEAREST[group] ?? 'back';
}

/** The 12-group fields older versions read, from the groups chosen. */
export function legacyMuscles(
  primaryGroup: ExerciseGroupId,
  secondaryGroups: ExerciseGroupId[],
): { primaryMuscle: MuscleGroup; secondaryMuscles: MuscleGroup[] } {
  const primaryMuscle = legacyOf(primaryGroup);
  const secondaryMuscles = [
    ...new Set(secondaryGroups.map(legacyOf).filter((m) => m !== primaryMuscle && m !== 'cardio')),
  ];
  return { primaryMuscle, secondaryMuscles };
}

/** The group shown for an exercise saved before December, from its stored group. */
export const GROUP_FOR_LEGACY: Record<MuscleGroup, ExerciseGroupId> = {
  chest: 'pecs',
  back: 'lats',
  shoulders: 'delts',
  biceps: 'biceps',
  triceps: 'triceps',
  quads: 'quads',
  hamstrings: 'hamstrings',
  glutes: 'glutes',
  adductors: 'adductors',
  calves: 'calves',
  abs: 'abs',
  cardio: 'cardio',
};

export const groupLabel = (id: ExerciseGroupId) =>
  EXERCISE_GROUPS.find((g) => g.id === id)?.label ?? id;
