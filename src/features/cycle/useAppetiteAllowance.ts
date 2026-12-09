import { isPrePeriodDay } from '@/domain/cycle/profile';
import { useCycleProfile } from './useCycleProfile';

/**
 * Her usual pre-period extra for a day (plan 9.4), or 0: only on her own pre-period days, once
 * her appetite window is established, and never while the under-fueling flag is on.
 */
export function useAppetiteAllowance(date: string): { extra: number; discreet: boolean } {
  const profile = useCycleProfile();
  if (!profile || !profile.appetite.established || profile.rules.underfueling.on)
    return { extra: 0, discreet: false };
  const { cycle } = profile;
  if (!isPrePeriodDay(date, cycle.periods, cycle.prediction))
    return { extra: 0, discreet: cycle.discreet };
  return { extra: profile.appetite.extraKcal, discreet: cycle.discreet };
}
