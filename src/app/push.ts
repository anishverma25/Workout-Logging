import { PushNotifications } from '@capacitor/push-notifications';
import { supabase } from '@/data/sync/supabase';
import { nativePlatform } from './platform';

/**
 * Push notifications in the store apps (store build only; the website never loads this file):
 * Community replies and mentions, duels and weekly group results, sent by the server
 * (migration 0052, `push` Edge Function). Uses the same permission as the reminders, and asks
 * for nothing itself: it registers only once notifications are already allowed.
 */

const TOKEN_KEY = 'overload.push.token';
let started = false;
let handles: { remove: () => Promise<void> }[] = [];

const saveToken = (token: string | null) => {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Kept for this run only.
  }
};
const savedToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

/** Registers this phone for pushes if notifications are allowed; safe to call often. */
export async function startPush(open: (route: string) => void): Promise<void> {
  // iPhone only for now: Android needs Firebase set up first, and registering without it can
  // close the app.
  if (started || !supabase || nativePlatform() !== 'ios') return;
  const { receive } = await PushNotifications.checkPermissions();
  if (receive !== 'granted') return;
  started = true;
  handles = [];
  handles.push(
    await PushNotifications.addListener('registration', (t) => {
      saveToken(t.value);
      void supabase
        ?.rpc('register_push_device', { p_token: t.value, p_platform: 'ios' })
        .then(({ error }) => {
          if (error) console.error('Push token not saved', error.message);
        });
    }),
  );
  handles.push(
    await PushNotifications.addListener('registrationError', (e) => {
      console.error('Push registration failed', e.error);
    }),
  );
  handles.push(
    await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      const route = (action.notification.data as { route?: unknown } | undefined)?.route;
      if (typeof route === 'string' && /^\/[a-z0-9/-]*$/i.test(route)) open(route);
    }),
  );
  await PushNotifications.register();
}

/** Before signing out: this phone stops getting the account's pushes. */
export async function forgetPushDevice(): Promise<void> {
  // The next account on this phone registers afresh.
  started = false;
  for (const h of handles) void h.remove().catch(() => undefined);
  handles = [];
  const token = savedToken();
  if (!token || !supabase) return;
  try {
    await supabase.rpc('unregister_push_device', { p_token: token });
  } finally {
    saveToken(null);
  }
}

export interface PushPrefs {
  community: boolean;
  duels: boolean;
  boards: boolean;
}

export async function getPushPrefs(): Promise<PushPrefs | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_push_prefs');
  if (error || !data) return null;
  const d = data as Partial<PushPrefs>;
  return { community: d.community !== false, duels: d.duels !== false, boards: d.boards !== false };
}

export async function setPushPrefs(p: PushPrefs): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc('set_push_prefs', {
    p_community: p.community,
    p_duels: p.duels,
    p_boards: p.boards,
  });
  return !error;
}
