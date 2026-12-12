/**
 * The app guide is shown once, only to an account made through the new onboarding (December
 * 2026). Onboarding marks it pending on this phone; finishing or skipping it saves
 * `profiles.guide_done_at`, so it never shows again on any phone. Existing members are never
 * marked, so they never see it.
 */
const key = (userId: string) => `overload.guide.pending.${userId}`;
const stepKey = (userId: string) => `overload.guide.step.${userId}`;

export function markGuidePending(userId: string): void {
  try {
    localStorage.setItem(key(userId), '1');
  } catch {
    // Without storage the guide is simply not shown.
  }
}

export function guidePending(userId: string): boolean {
  try {
    return localStorage.getItem(key(userId)) === '1';
  } catch {
    return false;
  }
}

export function clearGuide(userId: string): void {
  try {
    localStorage.removeItem(key(userId));
    localStorage.removeItem(stepKey(userId));
  } catch {
    // Nothing to do.
  }
}

/** The stop reached, so a reload carries on there. */
export function guideStep(userId: string): number {
  try {
    const n = Number(localStorage.getItem(stepKey(userId)));
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveGuideStep(userId: string, step: number): void {
  try {
    localStorage.setItem(stepKey(userId), String(step));
  } catch {
    // Nothing to do.
  }
}

/** True while this phone has a guide waiting or running, so pages hold their own first prompts. */
export function anyGuidePending(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++)
      if (localStorage.key(i)?.startsWith('overload.guide.pending.')) return true;
  } catch {
    // Without storage there is no guide.
  }
  return false;
}
