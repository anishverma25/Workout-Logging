import { FREE_PROGRESS_DAYS, FREE_ROUTINES } from '@/domain/entitlement/limits';

/**
 * The short Free and Pro list (the trial page and the Pro screen after onboarding). A string in
 * Free means a smaller amount. Macros are free for everyone from December 2026; the analysis of
 * the day stays Pro.
 */
export const SHORT_COMPARE: { label: string; free: boolean | string }[] = [
  { label: 'Workout logging and full history', free: true },
  { label: 'Indian food logging with calories', free: true },
  { label: 'Protein, carbs, fat and fibre for meals and the day', free: true },
  { label: 'Routines', free: String(FREE_ROUTINES) },
  { label: 'Progress', free: `${FREE_PROGRESS_DAYS} days` },
  { label: 'Daily food analysis and Eat next', free: false },
  { label: 'Plan that adapts every week', free: false },
  { label: 'Macrotrophy AI', free: false },
  { label: 'Meal plan and weekly report', free: false },
];
