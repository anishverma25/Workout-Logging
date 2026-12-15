import type { OnboardingAnswers, OnboardingDraft } from '@/app/onboardingDraft';
import type { PlanStep, PlanToSave } from '@/data/repositories/onboarding';
import { buildPlan, type Plan } from '@/features/setup/plan';
import { toDateKey } from '@/lib/dates';
import { fromDisplayWeight } from '@/lib/units';

/** The plan for the answers given so far: the same maths as setup (buildPlan). */
export function planFromAnswers(a: OnboardingAnswers, today = toDateKey(new Date())): Plan {
  return buildPlan({
    goal: a.goal,
    experience: a.experience,
    trainingDays: a.trainingDays,
    sessionMinutes: a.sessionMinutes,
    equipment: a.equipment,
    sex: a.sex,
    birthDate: a.birthDate,
    heightCm: a.heightCm,
    weightKg: a.weight !== null ? fromDisplayWeight(a.weight, a.weightUnit) : null,
    targetKg: a.targetWeight !== null ? fromDisplayWeight(a.targetWeight, a.weightUnit) : null,
    dailyActivity: a.dailyActivity,
    bodyFatPct: a.bodyFatPct,
    // Nothing about pregnancy is asked before an account; cycle setup afterwards keeps her safe.
    pregnant: false,
    today,
  });
}

/** What the draft writes into the new account, through the same save as setup. */
export function planToSave(draft: OnboardingDraft): PlanToSave {
  const a = draft.answers;
  return {
    profile: {
      displayName: a.name.trim(),
      birthDate: a.birthDate,
      sex: a.sex,
      heightCm: a.heightCm,
      trainingDays: a.trainingDays,
      sessionMinutes: a.sessionMinutes,
      equipment: a.equipment,
      dailyActivity: a.dailyActivity,
      dietType: a.dietType,
    },
    plan: planFromAnswers(a),
    own: { kcal: null, proteinG: null },
    weight: a.weight,
    weightUnit: a.weightUnit,
    waistCm: a.waistCm,
    bodyFatPct: a.bodyFatPct,
    routine: a.routine,
    extra: {
      motivation: a.motivation.length ? a.motivation : null,
      obstacles: a.obstacles.length ? a.obstacles : null,
      eventDate: a.motivation.includes('event') ? a.eventDate : null,
      committedAt: a.committedAt,
      ...(a.reminderTime !== null ? { reminderPrefs: reminderPrefsFrom(a.reminderTime) } : {}),
      onboardingId: draft.id,
      paywallVariant: draft.variant,
    },
  };
}

/**
 * Which parts of a draft are already in which account, kept on the phone so a reload halfway
 * carries on without writing anything twice (`applyPlan` with `done`).
 */
const appliedKey = (userId: string) => `overload.onboarding.applied.${userId}`;

export interface Applied {
  id: string;
  steps: PlanStep[];
  complete: boolean;
}

export function readApplied(userId: string): Applied | null {
  try {
    const raw = localStorage.getItem(appliedKey(userId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Applied;
    return typeof v.id === 'string' && Array.isArray(v.steps) ? v : null;
  } catch {
    return null;
  }
}

export function writeApplied(userId: string, value: Applied): void {
  try {
    localStorage.setItem(appliedKey(userId), JSON.stringify(value));
  } catch {
    // Without storage the profile on the server still says it was applied (onboarding_id).
  }
}

/**
 * The reminders chosen on the commitment screen (store apps). A time turns on the workout
 * reminder at that time with meals, the weekly report and the trial note; "off" keeps every one
 * off, so Settings shows them off rather than unset. Never asked: nothing is written.
 */
export function reminderPrefsFrom(time: string) {
  const on = time !== 'off';
  let timezone = 'UTC';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    // UTC stays.
  }
  return {
    trainingTime: on ? time : DEFAULT_REMINDER_TIME,
    workout: on,
    meals: on,
    weekly: on,
    trialEnd: on,
    timezone: timezone.slice(0, 64),
  };
}

export const DEFAULT_REMINDER_TIME = '18:30';
