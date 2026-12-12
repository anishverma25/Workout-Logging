import { useCallback, useState } from 'react';
import {
  loadDraft,
  newDraft,
  saveDraft,
  type OnboardingAnswers,
  type OnboardingDraft,
} from '@/app/onboardingDraft';

/** The plan being built on this phone: saved on every change, so closing the app loses nothing. */
export function useDraft() {
  const [draft, setDraft] = useState<OnboardingDraft>(() => loadDraft() ?? newDraft());
  const update = useCallback((change: (d: OnboardingDraft) => OnboardingDraft) => {
    setDraft((d) => {
      const next = change(d);
      saveDraft(next);
      return next;
    });
  }, []);
  const set = useCallback(
    <K extends keyof OnboardingAnswers>(key: K, value: OnboardingAnswers[K]) =>
      update((d) => ({ ...d, answers: { ...d.answers, [key]: value } })),
    [update],
  );
  const restart = useCallback(() => {
    const fresh = newDraft();
    saveDraft(fresh);
    setDraft(fresh);
    return fresh;
  }, []);
  return { draft, update, set, restart };
}
