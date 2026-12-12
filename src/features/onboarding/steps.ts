import type { OnboardingAnswers } from '@/app/onboardingDraft';
import { ageFromBirthDate } from '@/lib/dates';
import type { Section } from './ui';

/** Every onboarding screen before the account, in order (design: one decision per screen). */
export const STEPS = [
  'welcome',
  'goal',
  'why',
  'obstacles',
  'help',
  'about',
  'experience',
  'schedule',
  'equipment',
  'body',
  'day_food',
  'cycle',
  'building',
  'plan',
  'commit',
  'creators',
  'stake',
] as const;
export type Step = (typeof STEPS)[number];

export const isStep = (s: string | null): s is Step =>
  !!s && (STEPS as readonly string[]).includes(s);

/** The cycle question is only for women 18 and over. */
export function asksCycle(a: OnboardingAnswers): boolean {
  if (a.sex !== 'female' || !a.birthDate) return false;
  const age = ageFromBirthDate(a.birthDate);
  return age !== null && age >= 18;
}

/** The screens this person sees, in order. */
export function stepsFor(a: OnboardingAnswers): Step[] {
  return STEPS.filter((s) => s !== 'cycle' || asksCycle(a));
}

/** Whether the answers a screen needs before it are all there. */
export function answered(step: Step, a: OnboardingAnswers): boolean {
  switch (step) {
    case 'goal':
      return a.goal !== null;
    case 'about': {
      if (!a.name.trim() || !a.sex || !a.birthDate) return false;
      const age = ageFromBirthDate(a.birthDate);
      return age !== null && age >= 13;
    }
    case 'experience':
      return a.experience !== null;
    case 'schedule':
      return a.trainingDays !== null;
    case 'equipment':
      return a.equipment !== null;
    case 'body':
      return a.heightCm !== null && a.weight !== null;
    case 'day_food':
      return a.dailyActivity !== null && a.dietType !== null;
    case 'cycle':
      return a.cycleIntent !== null;
    case 'commit':
      return a.committedAt !== null;
    default:
      return true;
  }
}

/** The first screen whose answers are missing, so a refresh never shows a plan with gaps. */
export function firstGap(a: OnboardingAnswers, upTo: Step): Step | null {
  const list = stepsFor(a);
  const end = list.indexOf(upTo);
  for (const s of list.slice(0, end < 0 ? list.length : end)) if (!answered(s, a)) return s;
  return null;
}

export function sectionOf(step: Step): Section {
  if (step === 'commit' || step === 'creators' || step === 'stake') return 'Commit';
  if (step === 'goal' || step === 'why' || step === 'obstacles' || step === 'help') return 'You';
  return 'Your plan';
}

/** How far along its section a screen is, 0 to 1, for the progress bar. */
export function shareOf(step: Step, a: OnboardingAnswers): number {
  const section = sectionOf(step);
  const list = stepsFor(a).filter((s) => s !== 'welcome' && sectionOf(s) === section);
  const at = list.indexOf(step);
  return list.length ? (at + 1) / list.length : 1;
}
