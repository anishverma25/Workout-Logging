import type { Exercise } from '@/domain/models/schemas';
import { GROUP_FOR_LEGACY, isExerciseGroup } from '@/domain/muscles/custom';

/**
 * Which of the person's own exercises can still go to the library for everyone (December 2026).
 * Exercises made before release 3 have no detailed groups; they are shared with the group nearest
 * their stored muscles, exactly as the app already shows them.
 */

/** Lower-case letters and digits, as the server compares names (`shared_exercise_key`). */
export const exerciseNameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The detailed groups to send for an exercise, from its own or its stored muscles. */
export function shareGroups(e: Exercise): { primaryGroup: string; secondaryGroups: string[] } {
  const primaryGroup =
    e.primaryGroup && isExerciseGroup(e.primaryGroup)
      ? e.primaryGroup
      : GROUP_FOR_LEGACY[e.primaryMuscle];
  const secondary = e.secondaryGroups?.length
    ? e.secondaryGroups.filter(isExerciseGroup)
    : e.secondaryMuscles.map((m) => GROUP_FOR_LEGACY[m]);
  return {
    primaryGroup,
    secondaryGroups: [...new Set(secondary)].filter((g) => g !== primaryGroup && g !== 'cardio'),
  };
}

/**
 * The person's own exercises the library for everyone does not have yet: made by them (not
 * taken from the library), not deleted, and no shared exercise with the same name.
 */
export function shareableExercises(
  exercises: readonly Exercise[],
  sharedNames: readonly string[],
  isAdopted: (id: string) => boolean,
): Exercise[] {
  const taken = new Set(sharedNames.map(exerciseNameKey));
  return exercises
    .filter(
      (e) =>
        e.isCustom &&
        e.deletedAt === null &&
        !isAdopted(e.id) &&
        exerciseNameKey(e.name).length >= 2 &&
        !taken.has(exerciseNameKey(e.name)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}
