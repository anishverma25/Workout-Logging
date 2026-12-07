import { useMemo } from 'react';
import { db } from '@/data/db';
import { useHealthData, useLiveData, useProfile } from '@/data/hooks';
import { getMeta, setMeta } from '@/data/repositories/meta';
import { audienceFor, isOn, latestContext, type Audience } from '@/domain/cycle/context';
import {
  currentPeriod,
  periodDay,
  periodsFrom,
  predictNext,
  type Period,
  type Prediction,
} from '@/domain/cycle/cycles';
import type { CycleEntry, HealthContext, HealthContextData } from '@/domain/models/schemas';
import { ageFromBirthDate, toDateKey } from '@/lib/dates';
import { useNow } from '@/lib/useNow';

/** Per-phone notes about the invitation (never synced, never about her body). */
export const CYCLE_META = {
  /** "Not now" on the invitation: final, the entry stays in More. */
  declined: 'cycle.invite.declined',
  /** She answered "Are you 18 or over?" with yes. */
  adult: 'cycle.adult',
  /** The Home card for existing members was seen and closed. */
  homeCardClosed: 'cycle.homeCard.closed',
} as const;

export const declineInvite = () => setMeta(db, CYCLE_META.declined, true);
export const confirmAdult = () => setMeta(db, CYCLE_META.adult, true);
export const closeHomeCard = () => setMeta(db, CYCLE_META.homeCardClosed, true);

export interface CycleState {
  loading: boolean;
  today: string;
  audience: Audience;
  /** Profile sex is female. */
  female: boolean;
  /** Her current settings and method (the newest row), or null before set-up. */
  context: HealthContextData | null;
  contextRow: HealthContext | null;
  /** Set up and switched on. */
  on: boolean;
  discreet: boolean;
  entries: CycleEntry[];
  periods: Period[];
  current: Period | null;
  day: number | null;
  prediction: Prediction;
  declined: boolean;
  homeCardClosed: boolean;
}

/** Everything the cycle screens need, from her own logs, recomputed when they change. */
export function useCycle(): CycleState {
  const health = useHealthData();
  const profile = useProfile();
  const flags = useLiveData(async () => ({
    declined: (await getMeta<boolean>(db, CYCLE_META.declined)) === true,
    adult: (await getMeta<boolean>(db, CYCLE_META.adult)) === true,
    homeCardClosed: (await getMeta<boolean>(db, CYCLE_META.homeCardClosed)) === true,
  }));
  const now = useNow();
  const today = toDateKey(now);
  return useMemo(() => {
    const p = profile.data ?? null;
    const age = p?.birthDate ? ageFromBirthDate(p.birthDate) : null;
    const row = latestContext(health.data?.contexts ?? []);
    const ctx = row?.data ?? null;
    const entries = health.data?.entries ?? [];
    const periods = periodsFrom(entries, today);
    return {
      loading:
        health.status === 'loading' || profile.status === 'loading' || flags.status === 'loading',
      today,
      audience: audienceFor(p, age, flags.data?.adult ?? false),
      female: p?.sex === 'female',
      context: ctx,
      contextRow: row,
      on: isOn(ctx),
      discreet: isOn(ctx) && ctx.discreet === true,
      entries,
      periods,
      current: currentPeriod(periods, today),
      day: periodDay(periods, today),
      prediction: predictNext(periods, ctx, today),
      declined: flags.data?.declined ?? false,
      homeCardClosed: flags.data?.homeCardClosed ?? false,
    };
  }, [health.status, health.data, profile.status, profile.data, flags.status, flags.data, today]);
}
