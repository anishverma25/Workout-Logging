import { Health, type HealthDataType } from '@capgo/capacitor-health';
import { db } from '@/data/db';
import { importHealthWeights } from '@/data/repositories/healthImport';
import type { HealthDay, HealthWeightSample } from '@/domain/activity/health';
import { HEALTH_WEIGHT_DAYS } from '@/domain/activity/health';
import { healthBrand } from './healthBrand';

/**
 * Apple Health in the iPhone app and Health Connect in the Android app (store build only; the
 * website never loads this file).
 * Read only: steps, active calories, workouts and weight. Daily totals are read from the phone
 * when a screen needs them and are not stored; Health weigh-ins become ordinary weigh-ins in the
 * person's account (one a day, only on days with none typed). Nothing is written to Health.
 *
 * Apple never tells an app whether reading was refused (privacy), so on iPhone "connected" means
 * the person tapped Connect on this phone; if they refused, the numbers come back empty. Health
 * Connect does say, so on Android it is connected only when at least one type was allowed.
 */

export const HEALTH_READ: HealthDataType[] = ['steps', 'calories', 'workouts', 'weight'];

const KEY = 'overload.health.connected';

const listeners = new Set<() => void>();

export function healthConnected(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function onHealthChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setConnected(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // The setting stays off.
  }
  listeners.forEach((l) => l());
}

export async function healthAvailable(): Promise<boolean> {
  try {
    return (await Health.isAvailable()).available;
  } catch {
    return false;
  }
}

/** Health Connect's page in the Play Store, to install or update it (Android only). */
export const HEALTH_CONNECT_STORE =
  'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';

export type ConnectResult = 'connected' | 'unavailable' | 'denied';

/**
 * Shows the phone's permission sheet. On Android, when Health Connect is missing or too old,
 * opens its Play Store page instead and says so.
 */
export async function connectHealth(): Promise<ConnectResult> {
  const android = healthBrand().android;
  if (!(await healthAvailable())) {
    if (android) {
      try {
        window.open(HEALTH_CONNECT_STORE, '_system');
      } catch {
        // The message alone tells them what to do.
      }
    }
    return 'unavailable';
  }
  const status = await Health.requestAuthorization({ read: HEALTH_READ, write: [] });
  if (android && !(status.readAuthorized ?? []).length) return 'denied';
  setConnected(true);
  return 'connected';
}

/** Stops reading on this phone. The phone's own permission stays where the person set it. */
export function disconnectHealth() {
  setConnected(false);
}

function dayRange(date: string, now: Date): { start: Date; end: Date } {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const start = new Date(y, m - 1, d, 0, 0, 0, 0);
  const next = new Date(y, m - 1, d + 1, 0, 0, 0, 0);
  return { start, end: next.getTime() > now.getTime() ? now : next };
}

async function total(dataType: HealthDataType, start: Date, end: Date): Promise<number | null> {
  const { samples } = await Health.queryAggregated({
    dataType,
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    bucket: 'day',
    aggregation: 'sum',
  });
  if (!samples.length) return null;
  return samples.reduce((t, s) => t + (s.values.sum ?? s.value ?? 0), 0);
}

/** The day's totals from Health, or null when not connected or Health cannot be read. */
export async function readHealthDay(
  date: string,
  now: Date = new Date(),
): Promise<HealthDay | null> {
  if (!healthConnected()) return null;
  const { start, end } = dayRange(date, now);
  if (end.getTime() <= start.getTime()) return null;
  try {
    const [steps, activeKcal, workouts] = await Promise.all([
      total('steps', start, end).catch(() => null),
      total('calories', start, end).catch(() => null),
      Health.queryWorkouts({
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        limit: 50,
        ascending: true,
      }).catch(() => ({ workouts: [] })),
    ]);
    return {
      date,
      steps,
      activeKcal,
      workouts: workouts.workouts.map((w) => ({
        start: w.startDate,
        end: w.endDate,
        kcal: w.totalEnergyBurned ?? null,
        type: w.workoutType,
        source: w.sourceName ?? null,
      })),
    };
  } catch {
    return null;
  }
}

/** Adds the last 30 days of Health weigh-ins to the account (see `healthWeightsToAdd`). */
export async function syncHealthWeights(userId: string, now: Date = new Date()): Promise<number> {
  if (!healthConnected()) return 0;
  const start = new Date(now.getTime() - HEALTH_WEIGHT_DAYS * 86_400_000);
  let samples: HealthWeightSample[];
  try {
    const out = await Health.readSamples({
      dataType: 'weight',
      startDate: start.toISOString(),
      endDate: now.toISOString(),
      limit: 500,
      ascending: false,
    });
    samples = out.samples
      .filter((s) => s.unit === 'kilogram' || s.unit === 'gram')
      .map((s) => ({
        id: s.platformId ?? `${s.startDate}:${s.value}`,
        kg: s.unit === 'gram' ? s.value / 1000 : s.value,
        at: s.startDate,
        source: s.sourceName ?? null,
      }));
  } catch {
    return 0;
  }
  return importHealthWeights(db, { userId, samples, now, note: healthBrand().weightNote });
}

const SYNC_EVERY_MS = 60 * 60_000;
let started = false;

/**
 * Keeps Health weigh-ins coming in: when someone signs in, when the app comes back to the front
 * (at most once an hour). Connecting imports straight away from the Activity page.
 */
export function startHealthSync(account: {
  get: () => { status: string; user?: { id: string } | null };
  subscribe: (listener: () => void) => () => void;
}) {
  if (started) return;
  started = true;
  let last = 0;
  let running = false;
  const run = () => {
    const s = account.get();
    const userId = s.status === 'signedIn' ? s.user?.id : null;
    if (!userId || running || !healthConnected()) return;
    if (Date.now() - last < SYNC_EVERY_MS) return;
    running = true;
    last = Date.now();
    void syncHealthWeights(userId)
      .catch(() => 0)
      .finally(() => {
        running = false;
      });
  };
  // Connecting runs its own import (HealthCard), so it can say how many were added.
  account.subscribe(() => run());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') run();
  });
  run();
}
