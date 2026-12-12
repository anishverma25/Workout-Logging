import type { Motivation, Obstacle, OnboardingAnswers } from '@/app/onboardingDraft';
import type { DailyActivity, Experience, Goal, GymAccess } from '@/domain/models/schemas';
import type { Choice } from './ui';

/** The six goals in plain words, one for each goal the app plans for. */
export const GOAL_CHOICES: Choice<Goal>[] = [
  { value: 'hypertrophy', label: 'Build muscle' },
  { value: 'strength', label: 'Get stronger' },
  { value: 'strength_hypertrophy', label: 'Get stronger and bigger' },
  { value: 'fat_loss', label: 'Lose fat' },
  { value: 'recomposition', label: 'Lose fat and build muscle' },
  { value: 'general_fitness', label: 'Get fit and healthy' },
];

export const MOTIVATION_CHOICES: Choice<Motivation>[] = [
  { value: 'confidence', label: 'Feel confident in how I look' },
  { value: 'health', label: 'Be healthier' },
  { value: 'event', label: 'An event is coming up' },
  { value: 'sport', label: 'Get better at a sport' },
  { value: 'consistency', label: 'Finally stay consistent' },
  { value: 'strength_daily', label: 'Feel strong in daily life' },
];

export const OBSTACLE_CHOICES: Choice<Obstacle>[] = [
  { value: 'gym_unsure', label: 'I didn’t know what to do in the gym' },
  { value: 'no_progress', label: 'I didn’t see progress' },
  { value: 'food_hard', label: 'Tracking Indian food was too hard' },
  { value: 'motivation', label: 'I lost motivation' },
  { value: 'injury', label: 'Injuries or pain' },
];

export const EXPERIENCE_CHOICES: Choice<Experience>[] = [
  {
    value: 'beginner',
    label: 'Less than a year',
    detail: 'New to lifting, or back after a long break',
  },
  {
    value: 'intermediate',
    label: 'One to three years',
    detail: 'Progress now takes weeks, not sessions',
  },
  { value: 'advanced', label: 'Three years or more', detail: 'Progress takes planning' },
];

export const EQUIPMENT_CHOICES: Choice<GymAccess>[] = [
  { value: 'full_gym', label: 'Full gym', detail: 'Barbells, machines, cables and dumbbells' },
  {
    value: 'dumbbells',
    label: 'Dumbbells and a bench',
    detail: 'A home setup or the free-weight corner',
  },
  { value: 'home', label: 'Body weight at home', detail: 'No weights. A pull-up bar helps' },
];

export const ACTIVITY_CHOICES: Choice<DailyActivity>[] = [
  { value: 'sitting', label: 'Mostly sitting', detail: 'Desk work or study' },
  { value: 'mixed', label: 'Some walking', detail: 'A mix of sitting and moving' },
  { value: 'on_feet', label: 'On my feet', detail: 'Standing or walking most of the day' },
  { value: 'physical', label: 'Physical work', detail: 'Lifting or carrying most of the day' },
];

/**
 * "Here's how we'll get you there": up to three lines, each a promise the app keeps with a real
 * feature, picked from what they said. Never more than three, never a made-up result.
 */
export function helpLines(a: OnboardingAnswers): string[] {
  const lines: string[] = [];
  const add = (line: string) => {
    if (!lines.includes(line) && lines.length < 3) lines.push(line);
  };
  for (const o of a.obstacles) {
    if (o === 'gym_unsure') add('A routine built for your days, with every exercise explained');
    if (o === 'no_progress') add('Last time’s numbers on every set, so you know what to beat');
    if (o === 'food_hard') add('Indian food logging in katoris, rotis and plates');
    if (o === 'motivation') add('Weekly rings, streaks and a leaderboard to keep you showing up');
    if (o === 'injury') add('Swap any exercise for one that suits you, in one tap');
  }
  if (a.goal === 'fat_loss' || a.goal === 'recomposition')
    add('Calories and protein set for your goal, adjusted as you go');
  if (a.goal === 'hypertrophy' || a.goal === 'strength_hypertrophy')
    add('Sets and reps for muscle, with progress tracked on every lift');
  if (a.goal === 'strength') add('Your strength tracked on every lift, with what to lift next');
  if (a.goal === 'general_fitness') add('A simple plan for training and food, in one app');
  if (a.motivation.includes('consistency'))
    add('Weekly rings, streaks and a leaderboard to keep you showing up');
  add('A plan that learns from how you actually train and eat');
  add('Indian food logging in katoris, rotis and plates');
  return lines;
}
