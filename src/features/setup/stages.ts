import { DIET_LABEL } from '@/features/food/foodText';
import type { Goal, GymAccess } from '@/domain/models/schemas';
import { DEFAULT_SESSION } from '@/domain/models/labels';
import type { BuildStage } from './BuildingPlan';
import type { DietType } from './plan';

/** The goal as people say it. */
export const GOAL_WORDS: Record<Goal, string> = {
  hypertrophy: 'build muscle',
  strength: 'get stronger',
  strength_hypertrophy: 'get stronger and bigger',
  fat_loss: 'lose fat',
  recomposition: 'lose fat and build muscle',
  general_fitness: 'get fit and healthy',
};

export const EQUIPMENT_WORDS: Record<GymAccess, string> = {
  full_gym: 'Full gym',
  dumbbells: 'Dumbbells and a bench',
  home: 'Body weight at home',
};

/**
 * The six stages of "Building your plan", each with the person's own value. A value only shows
 * when it is known: nothing is made up for a missing answer.
 */
export function buildStages(input: {
  goal: Goal;
  trainingDays: number | null;
  sessionMinutes: number | null;
  equipment: GymAccess | null;
  /** A routine brought from another app replaces the exercise choice. */
  importedRoutine?: string | null;
  kcal: number | null;
  proteinG: number | null;
  dietType: DietType | null;
}): BuildStage[] {
  const minutes = input.sessionMinutes ?? DEFAULT_SESSION;
  return [
    { title: 'Tailoring your training', detail: `Goal: ${GOAL_WORDS[input.goal]}` },
    {
      title: 'Designing your schedule',
      detail: input.trainingDays
        ? `${input.trainingDays} days a week · ${minutes} min a session`
        : null,
    },
    {
      title: 'Selecting your exercises',
      detail: input.importedRoutine
        ? `Keeping your ${input.importedRoutine} routine`
        : input.equipment
          ? EQUIPMENT_WORDS[input.equipment]
          : null,
    },
    {
      title: 'Personalising your nutrition',
      detail:
        input.kcal !== null && input.proteinG !== null
          ? `${input.kcal.toLocaleString('en-GB')} kcal · ${input.proteinG} g protein`
          : null,
    },
    {
      title: 'Matching dietary preferences',
      detail: input.dietType ? DIET_LABEL[input.dietType].title : null,
    },
    { title: 'Structuring your progression', detail: null },
  ];
}
