import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useEntitlement } from '@/app/entitlement';
import { ALLOWED_EVENT, onReminderTap, scheduleReminders } from '@/app/reminders';
import { startPush } from '@/app/push';
import { usePreferences, useTrainingData } from '@/data/hooks';
import { activeRoutine, daysForRoutine } from '@/domain/analytics/schedule';
import { buildSessions } from '@/domain/analytics/sessions';
import { streakTargetOf, weeklyStreak } from '@/domain/analytics/week';
import { planReminders } from '@/domain/notifications/plan';
import { useFoodContextFrom } from '@/features/food/useFoodContext';

/**
 * Keeps the phone's reminders in step with the person (store apps only, mounted by AppShell).
 * A new plan is made whenever their data changes, the app comes back to the front, or every
 * 15 minutes, so a workout logged today removes today's reminder and the "where were we" notes
 * keep moving forward while the app is used. Draws nothing.
 */
export default function ReminderScheduler() {
  const navigate = useNavigate();
  const training = useTrainingData();
  const prefs = usePreferences();
  const entitlement = useEntitlement();
  const [now, setNow] = useState(() => new Date());
  const food = useFoodContextFrom(now, training);

  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, 15 * 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(ALLOWED_EVENT, tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(ALLOWED_EVENT, tick);
    };
  }, []);

  // Community, duel and group pushes: register this phone once notifications are allowed.
  useEffect(() => {
    startPush((route) => void navigate(route)).catch((err: unknown) =>
      console.error('Push did not start', err),
    );
  }, [now, navigate]);

  useEffect(() => onReminderTap((route) => void navigate(route)), [navigate]);

  const data = training.data;
  const ready =
    training.status === 'success' &&
    food.status === 'success' &&
    !entitlement.loading &&
    !entitlement.unknown;

  const plan = useMemo(() => {
    if (!ready || !data) return null;
    const sessions = buildSessions(data);
    const target = streakTargetOf(data);
    const trial = entitlement.plan === 'trial' && entitlement.trialEndsAt ? entitlement.trialEndsAt : null;
    return planReminders({
      now,
      prefs: data.profile?.reminderPrefs ?? null,
      name: data.profile?.displayName ?? null,
      goal: data.profile?.goal ?? null,
      dietType: data.profile?.dietType ?? null,
      days: daysForRoutine(activeRoutine(data.routines), data.routineDays),
      slots: data.routineExercises,
      exercises: data.exercises,
      sessions,
      unit: prefs.weightUnit,
      weekTarget: target,
      streakWeeks: weeklyStreak(sessions, target, now, prefs.weekStartsOn).weeks,
      foodLogs: food.logs,
      proteinTargetG: food.targets.proteinG ?? null,
      pro: entitlement.pro,
      trialEndsAt: trial,
      trialStartedAt:
        trial && entitlement.trialHours ? new Date(trial.getTime() - entitlement.trialHours * 3_600_000) : null,
      weekStartsOn: prefs.weekStartsOn,
    });
  }, [ready, data, now, prefs, food.logs, food.targets.proteinG, entitlement]);

  useEffect(() => {
    if (!plan) return;
    scheduleReminders(plan).catch((err: unknown) => console.error('Reminders not scheduled', err));
  }, [plan]);

  return null;
}
