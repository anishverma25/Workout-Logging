import { useEffect, useState } from 'react';
import { getPushPrefs, setPushPrefs, type PushPrefs } from '@/app/push';
import { useEntitlement } from '@/app/entitlement';
import {
  askReminderPermission,
  reminderPermission,
  type ReminderPermission,
} from '@/app/reminders';
import { Button } from '@/components/ui/Button';
import { Panel, PanelRow, Switch } from '@/components/ui/List';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { useProfile } from '@/data/hooks';
import { saveOnboardingFields } from '@/data/repositories/profile';
import type { ReminderPrefs } from '@/domain/models/schemas';
import { DEFAULT_REMINDER_TIME, reminderPrefsFrom } from '@/features/onboarding/apply';
import { TIME_PATTERN } from './clock';

/**
 * Settings, store apps only: which reminders this account gets and when the workout one comes.
 * The choices sync with the account; the phone schedules them (`ReminderScheduler`).
 */
export default function NotificationsSection() {
  const profile = useProfile();
  const entitlement = useEntitlement();
  const toast = useToast();
  const [permission, setPermission] = useState<ReminderPermission | null>(null);
  const [push, setPush] = useState<PushPrefs | null>(null);

  useEffect(() => {
    let live = true;
    void getPushPrefs().then((p) => live && setPush(p));
    return () => {
      live = false;
    };
  }, []);

  const savePush = async (next: Partial<PushPrefs>) => {
    if (!push) return;
    const merged = { ...push, ...next };
    setPush(merged);
    if (!(await setPushPrefs(merged))) {
      setPush(push);
      toast('Could not save. Check your connection and try again.');
    }
  };

  useEffect(() => {
    const check = () => void reminderPermission().then(setPermission);
    check();
    // Coming back from iPhone Settings after turning notifications on.
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const saved = profile.data?.reminderPrefs ?? null;
  const prefs: ReminderPrefs = saved ?? { ...reminderPrefsFrom('off') };
  const anyOn =
    prefs.workout ||
    prefs.meals ||
    prefs.weekly ||
    prefs.trialEnd ||
    !!(push && (push.community || push.duels || push.boards));

  const save = async (next: Partial<ReminderPrefs>) => {
    const merged = { ...prefs, ...next };
    const turnsOn = Object.entries(next).some(([k, v]) => k !== 'trainingTime' && v === true);
    try {
      await saveOnboardingFields(db, { reminderPrefs: merged });
    } catch {
      toast('Could not save. Try again.');
      return;
    }
    if (turnsOn && permission === 'prompt') setPermission(await askReminderPermission());
  };

  if (profile.status === 'loading') return null;
  const own = !!profile.data;
  return (
    <Panel
      title="Notifications"
      footer="Reminders come only on the days they fit, never between 10 pm and 7 am, and they are worked out on this phone from your own logs."
    >
      <div data-notifications>
        {permission === 'denied' && anyOn ? (
          <PanelRow
            title="Notifications are off for Macrotrophy"
            detail="Turn them on in iPhone Settings, Notifications, Macrotrophy. Your choices below are kept."
          />
        ) : null}
        {permission === 'prompt' && anyOn ? (
          <PanelRow title="Allow notifications" detail="iPhone asks once.">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void askReminderPermission().then(setPermission)}
              data-allow-notifications
            >
              Allow
            </Button>
          </PanelRow>
        ) : null}
        {own ? (
          <>
            <PanelRow title="Workout reminders" detail="On your training days, at your time.">
              <Switch
                checked={prefs.workout}
                label="Workout reminders"
                onChange={(v) => void save({ workout: v })}
              />
            </PanelRow>
            {prefs.workout ? (
              <PanelRow title="Reminder time">
                <input
                  type="time"
                  aria-label="Reminder time"
                  value={prefs.trainingTime || DEFAULT_REMINDER_TIME}
                  onChange={(e) => {
                    if (TIME_PATTERN.test(e.target.value))
                      void save({ trainingTime: e.target.value });
                  }}
                  className="tabular h-9 rounded-xl bg-surface-2 px-3 text-[1rem] text-text-1"
                  data-reminder-time
                />
              </PanelRow>
            ) : null}
            <PanelRow
              title="Meal reminders"
              detail="Around when you usually eat, only if that meal is still empty."
            >
              <Switch
                checked={prefs.meals}
                label="Meal reminders"
                onChange={(v) => void save({ meals: v })}
              />
            </PanelRow>
            {entitlement.pro ? (
              <PanelRow title="Weekly report" detail="Monday morning, when your report is ready.">
                <Switch
                  checked={prefs.weekly}
                  label="Weekly report"
                  onChange={(v) => void save({ weekly: v })}
                />
              </PanelRow>
            ) : null}
          </>
        ) : null}
        {push ? (
          <>
            <PanelRow
              title="Community"
              detail="Replies to your posts and when someone mentions you."
            >
              <Switch
                checked={push.community}
                label="Community notifications"
                onChange={(v) => void savePush({ community: v })}
              />
            </PanelRow>
            <PanelRow title="Duels" detail="A challenge, an accepted duel and the result.">
              <Switch
                checked={push.duels}
                label="Duel notifications"
                onChange={(v) => void savePush({ duels: v })}
              />
            </PanelRow>
            <PanelRow
              title="Group results"
              detail="Where you finished in each group, every Monday."
            >
              <Switch
                checked={push.boards}
                label="Group result notifications"
                onChange={(v) => void savePush({ boards: v })}
              />
            </PanelRow>
          </>
        ) : null}
        {own && entitlement.plan === 'trial' ? (
          <PanelRow title="Trial ending" detail="One note two days before.">
            <Switch
              checked={prefs.trialEnd}
              label="Trial ending"
              onChange={(v) => void save({ trialEnd: v })}
            />
          </PanelRow>
        ) : null}
      </div>
    </Panel>
  );
}
