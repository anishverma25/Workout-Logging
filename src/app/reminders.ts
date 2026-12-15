import { LocalNotifications } from '@capacitor/local-notifications';
import { ALL_REMINDER_IDS, type PlannedReminder } from '@/domain/notifications/plan';

/**
 * Reminders in the iPhone and Android apps (store build only; the website never loads this
 * file). The phone schedules them itself from `planReminders`, so nothing leaves the phone and
 * they arrive offline. Every new plan clears the old one first.
 *
 * The plugin asks for permission by itself when `schedule` runs without it, so this file only
 * schedules once permission is granted. The one place that asks is `askReminderPermission`,
 * called from a tap (the commitment screen or Settings).
 */

export type ReminderPermission = 'granted' | 'denied' | 'prompt';

export async function reminderPermission(): Promise<ReminderPermission> {
  try {
    const { display } = await LocalNotifications.checkPermissions();
    return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}

/** Shows the system's permission prompt (once per install; after that iOS only reports). */
/** Fired when notifications were just allowed, so pushes register and reminders schedule now. */
export const ALLOWED_EVENT = 'overload:notifications-allowed';

export async function askReminderPermission(): Promise<ReminderPermission> {
  try {
    const { display } = await LocalNotifications.requestPermissions();
    if (display === 'granted') window.dispatchEvent(new Event(ALLOWED_EVENT));
    return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}

let last = '';

/** Replaces every reminder this app scheduled with the new plan. */
export async function scheduleReminders(plan: PlannedReminder[]): Promise<void> {
  if ((await reminderPermission()) !== 'granted') return;
  // iOS refuses the whole batch if one time has already passed (the plan can be minutes old).
  const soonest = Date.now() + 60_000;
  const list = plan.filter((r) => r.at.getTime() > soonest);
  // Same plan as last time: nothing to do (screens re-plan often).
  const key = JSON.stringify(list.map((r) => [r.id, r.at.getTime(), r.title, r.body]));
  if (key === last) return;
  await clearReminders();
  if (list.length) {
    await LocalNotifications.schedule({
      notifications: list.map((r) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        schedule: { at: r.at, allowWhileIdle: true },
        // Android: an exact alarm would open the system "Alarms & reminders" screen to ask;
        // a reminder a few minutes late is fine.
        isExactNotification: false,
        extra: { route: r.route, kind: r.kind },
      })),
    });
  }
  last = key;
}

export async function clearReminders(): Promise<void> {
  last = '';
  try {
    await LocalNotifications.cancel({ notifications: ALL_REMINDER_IDS.map((id) => ({ id })) });
  } catch {
    // Nothing was scheduled.
  }
}

/** Calls back with the screen to open when a reminder is tapped. */
export function onReminderTap(open: (route: string) => void): () => void {
  let handle: Promise<{ remove: () => Promise<void> } | null>;
  try {
    handle = LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
      const route = (action.notification.extra as { route?: unknown } | undefined)?.route;
      if (typeof route === 'string' && /^\/[a-z0-9/-]*$/i.test(route)) open(route);
    }).catch(() => null);
  } catch {
    handle = Promise.resolve(null);
  }
  return () => {
    void handle.then((h) => h?.remove()).catch(() => undefined);
  };
}
