import { useState } from 'react';
import { Bell, X } from 'lucide-react';
import { useAccount } from '@/app/account';
import { askReminderPermission } from '@/app/reminders';
import { CapsuleButton } from '@/components/kit';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { useProfile } from '@/data/hooks';
import { saveOnboardingFields } from '@/data/repositories/profile';
import { DEFAULT_REMINDER_TIME, reminderPrefsFrom } from '@/features/onboarding/apply';
import { anyGuidePending } from '@/features/onboarding/guideState';
import { useHealthDay } from '@/features/activity/useHealthDay';
import { healthCardDismissed } from '@/features/home/healthCardState';
import { clockLabel, TIME_PATTERN } from './clock';

const key = (userId: string) => `overload.reminders.card.dismissed.${userId}`;

function dismissed(userId: string): boolean {
  try {
    return localStorage.getItem(key(userId)) === '1';
  } catch {
    return false;
  }
}

/**
 * Store apps: a one-time Home card for members who never chose reminders (they joined before
 * the app was in the store; new members choose on the commitment screen). Waits until the Apple
 * Health card is gone, so Home never shows two of these at once. Closed with the X or by turning
 * reminders on; never shown again for that account on this phone.
 */
export default function RemindersHomeCard({ today }: { today: string }) {
  const account = useAccount();
  const profile = useProfile();
  const health = useHealthDay(today);
  const toast = useToast();
  const userId = account.user?.id ?? null;
  const [closed, setClosed] = useState(() => (userId ? dismissed(userId) : true));
  const [time, setTime] = useState(DEFAULT_REMINDER_TIME);
  const [busy, setBusy] = useState(false);
  if (!userId || closed || !profile.data || profile.data.reminderPrefs) return null;
  if (anyGuidePending() || health.loading) return null;
  if (health.offered && !health.connected && !healthCardDismissed(userId)) return null;

  const close = () => {
    try {
      localStorage.setItem(key(userId), '1');
    } catch {
      // Hidden for this visit only.
    }
    setClosed(true);
  };
  const turnOn = async () => {
    setBusy(true);
    try {
      await saveOnboardingFields(db, { reminderPrefs: reminderPrefsFrom(time) });
      const permission = await askReminderPermission();
      toast(
        permission === 'granted'
          ? `Reminders on, ${clockLabel(time)} on your training days`
          : 'Saved. Turn on notifications in iPhone Settings to get them.',
      );
      close();
    } catch {
      toast('Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby="reminders-home-title"
      className="relative mb-6 flex items-start gap-3 rounded-card bg-surface p-4"
      data-reminders-home-card
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-lime/15 text-lime">
        <Bell className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 pr-6">
        <h2 id="reminders-home-title" className="type-headline text-text-1">
          Want a nudge on training days?
        </h2>
        <p className="type-meta text-text-2">
          Written from your own lifts and plan, at the time you pick.
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <input
            type="time"
            aria-label="Reminder time"
            value={time}
            onChange={(e) => TIME_PATTERN.test(e.target.value) && setTime(e.target.value)}
            className="tabular h-8 rounded-full bg-surface-2 px-3 text-[0.9375rem] text-text-1"
            data-reminders-home-time
          />
          <CapsuleButton
            tone="lime"
            onClick={() => void turnOn()}
            disabled={busy}
            data-reminders-home-on
          >
            {busy ? 'Saving...' : 'Turn on'}
          </CapsuleButton>
        </div>
      </div>
      <button
        type="button"
        onClick={close}
        aria-label="Close"
        className="pressable chrome tap-target absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-full text-text-2"
        data-reminders-home-close
      >
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}
