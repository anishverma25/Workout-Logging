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

/** Which picture a help card carries (OnboardingPage maps it to an icon). */
export type HelpIcon =
  | 'routine'
  | 'beat'
  | 'food'
  | 'snap'
  | 'streak'
  | 'swap'
  | 'targets'
  | 'muscle'
  | 'strength'
  | 'brain'
  | 'ai'
  | 'report'
  | 'event'
  | 'community';

export interface HelpCard {
  id: string;
  icon: HelpIcon;
  /** What they said that this answers ("You said tracking Indian food was too hard"). */
  because: string | null;
  title: string;
  detail: string;
  /** Part of Pro (free during the trial). */
  pro: boolean;
}

const OBSTACLE_SAID: Record<Obstacle, string> = {
  gym_unsure: 'You weren’t sure what to do in the gym',
  no_progress: 'You didn’t see progress',
  food_hard: 'Tracking Indian food was too hard',
  motivation: 'You lost motivation',
  injury: 'Injuries or pain got in the way',
};

const MOTIVATION_SAID: Record<Motivation, string> = {
  confidence: 'You want to feel confident in how you look',
  health: 'You want to be healthier',
  event: 'You have an event coming up',
  sport: 'You want to get better at your sport',
  consistency: 'You want to finally stay consistent',
  strength_daily: 'You want to feel strong in daily life',
};

/**
 * "Here's how we'll get you there" (owner, 15 December 2026: sell the app from their own answers,
 * with more of what it really does). Every card is a feature the app has today; the first ones
 * answer what got in their way, then their reasons and goal, then what learns them. Six at most,
 * each once.
 */
export function helpCards(a: OnboardingAnswers): HelpCard[] {
  const cards: HelpCard[] = [];
  const add = (c: HelpCard) => {
    if (cards.length < 6 && !cards.some((x) => x.id === c.id)) cards.push(c);
  };
  const said = (o: Obstacle) => OBSTACLE_SAID[o];
  const fatLoss = a.goal === 'fat_loss' || a.goal === 'recomposition';
  const muscle = a.goal === 'hypertrophy' || a.goal === 'strength_hypertrophy' || a.goal === 'recomposition';

  for (const o of a.obstacles) {
    if (o === 'gym_unsure')
      add({ id: 'routine', icon: 'routine', because: said(o), title: 'A routine made for your days', detail: 'Built for how often you can train and what you have. Over 200 exercises, each with steps and the muscles it works.', pro: false });
    if (o === 'no_progress')
      add({ id: 'beat', icon: 'beat', because: said(o), title: 'Know what to beat, every set', detail: 'Last time’s weight and reps sit beside each set, and a medal lands the moment you set a record.', pro: false });
    if (o === 'food_hard')
      add({ id: 'food', icon: 'food', because: said(o), title: 'Indian food, logged the way you eat it', detail: 'Katoris, rotis and plates, with thousands of Indian dishes to pick from.', pro: false });
    if (o === 'motivation')
      add({ id: 'streak', icon: 'streak', because: said(o), title: 'Something to show up for', detail: 'Weekly rings and streaks, leaderboards with friends, duels and a Community that cheers you on.', pro: false });
    if (o === 'injury')
      add({ id: 'swap', icon: 'swap', because: said(o), title: 'Train around what hurts', detail: 'Tell it what hurts and your plan changes for a while, then puts itself back. Swap any exercise in one tap.', pro: true });
  }
  if (a.obstacles.includes('food_hard') || fatLoss)
    add({ id: 'snap', icon: 'snap', because: null, title: 'Snap your plate', detail: 'Take a photo of your thali and Macrotrophy AI finds each food and its numbers for you to check.', pro: true });
  if (a.motivation.includes('event'))
    add({ id: 'event', icon: 'event', because: MOTIVATION_SAID.event, title: 'A plan dated to your day', detail: 'Your milestones count down to your event, so every week has a job.', pro: false });
  if (a.motivation.includes('consistency'))
    add({ id: 'streak', icon: 'streak', because: MOTIVATION_SAID.consistency, title: 'Something to show up for', detail: 'Weekly rings and streaks, leaderboards with friends, duels and a Community that cheers you on.', pro: false });
  if (fatLoss)
    add({ id: 'targets', icon: 'targets', because: null, title: 'Calories and protein set for your goal', detail: 'Worked out from your body and checked against your real weight trend, so the numbers stay right as you change.', pro: false });
  if (muscle)
    add({ id: 'muscle', icon: 'muscle', because: null, title: 'Every muscle, counted', detail: 'Hard sets for each muscle every week, shown on a body map, so nothing gets left behind.', pro: false });
  if (a.goal === 'strength' || a.goal === 'strength_hypertrophy')
    add({ id: 'strength', icon: 'strength', because: null, title: 'Your strength, lift by lift', detail: 'Estimated 1RM on every compound lift, your level for your size, and why a stalled lift stalled.', pro: true });
  add({ id: 'brain', icon: 'brain', because: null, title: 'A plan that learns you', detail: 'Macrotrophy Brain reads how your body responds and sets next week’s training and food. You approve every change.', pro: true });
  add({ id: 'ai', icon: 'ai', because: null, title: 'Ask anything about your numbers', detail: 'Macrotrophy AI answers from your own training and food, in English or Hinglish.', pro: true });
  add({ id: 'report', icon: 'report', because: null, title: 'A weekly report', detail: 'Every Monday: what moved, what didn’t, and one thing to change.', pro: true });
  if (a.obstacles.length === 0 || cards.length < 6)
    add({ id: 'food', icon: 'food', because: null, title: 'Indian food, logged the way you eat it', detail: 'Katoris, rotis and plates, with thousands of Indian dishes to pick from.', pro: false });
  return cards;
}

/** The headline for their goal. */
export function helpTitle(a: OnboardingAnswers): string {
  switch (a.goal) {
    case 'fat_loss':
      return 'Here’s how you’ll lose the fat, and keep it off';
    case 'recomposition':
      return 'Here’s how you’ll lose fat and build muscle';
    case 'hypertrophy':
      return 'Here’s how you’ll build muscle';
    case 'strength':
      return 'Here’s how you’ll get stronger';
    case 'strength_hypertrophy':
      return 'Here’s how you’ll get stronger and bigger';
    case 'general_fitness':
      return 'Here’s how you’ll get fit and stay that way';
    default:
      return 'Here’s how we’ll get you there';
  }
}

/** What they told us, as short chips. */
export function toldUs(a: OnboardingAnswers): string[] {
  const goal = GOAL_CHOICES.find((g) => g.value === a.goal)?.label;
  const reasons = a.motivation.map((m) => MOTIVATION_CHOICES.find((c) => c.value === m)?.label);
  const blocks = a.obstacles.map((o) => OBSTACLE_CHOICES.find((c) => c.value === o)?.label);
  return [goal, ...reasons, ...blocks].filter((x): x is string => !!x);
}

