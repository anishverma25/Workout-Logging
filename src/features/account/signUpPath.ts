import { useAppFlags } from '@/app/flags';

/**
 * Where "Create an account" goes (December 2026): the onboarding's Welcome while
 * `onboarding_v2` is on, so a new account always answers the questions first; the classic
 * sign-up (then setup) only when the switch is off. Links that must return somewhere after
 * sign-up (a shared routine) keep `/sign-up?next=`.
 */
export function useSignUpPath(next: string): string {
  const v2 = useAppFlags().onboarding_v2;
  return v2 ? '/start' : `/sign-up?next=${encodeURIComponent(next)}`;
}
