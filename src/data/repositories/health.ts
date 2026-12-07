import type {
  CycleContext,
  CycleDayData,
  CycleEntry,
  HealthContext,
  HealthContextData,
} from '@/domain/models/schemas';
import { latestContext } from '@/domain/cycle/context';
import { newId, stableId } from '@/lib/ids';
import type { WorkoutDatabase } from '../db';
import { newRecordMeta, nowIso, patchRecord, putRecords, softDelete } from './write';

/**
 * Cycle and health (plan "Macrotrophy for women", pass 1A). Private rows in their own tables:
 * never in the profile or `planItems`, because both feed the AI brief and memory.
 */

/** Raised when the consent text changes, so she sees and accepts the new one. */
export const HEALTH_CONSENT_VERSION = 1;

export interface HealthData {
  entries: CycleEntry[];
  contexts: HealthContext[];
}

const alive = <T extends { deletedAt: string | null }>(r: T) => r.deletedAt === null;

export async function loadHealth(db: WorkoutDatabase): Promise<HealthData> {
  const [entries, contexts] = await Promise.all([
    db.cycleEntries.toArray(),
    db.healthContext.toArray(),
  ]);
  return { entries: entries.filter(alive), contexts: contexts.filter(alive) };
}

const tables = (db: WorkoutDatabase) => [db.cycleEntries, db.healthContext, db.outbox];

/** First set-up: her answers, her privacy choices and the consent she gave. */
export async function setUpHealth(
  db: WorkoutDatabase,
  data: HealthContextData,
  today: string,
): Promise<HealthContext> {
  const at = nowIso();
  const row: HealthContext = {
    ...newRecordMeta('user', at),
    effectiveFrom: today,
    data: { ...data, off: false, consentVersion: HEALTH_CONSENT_VERSION, consentedAt: at },
  };
  await db.transaction('rw', tables(db), async () => {
    // A second set-up (after turning it off and on) keeps her old rows and adds this one.
    await putRecords(db, 'healthContext', [row]);
  });
  return row;
}

/** Settings that are not about her method (discreet mode, prediction, products...). */
export async function updateHealthSettings(
  db: WorkoutDatabase,
  patch: Partial<HealthContextData>,
): Promise<void> {
  await db.transaction('rw', tables(db), async () => {
    const latest = latestContext((await db.healthContext.toArray()).filter(alive));
    if (!latest) return;
    await patchRecord<HealthContext>(db, 'healthContext', latest.id, {
      data: { ...latest.data, ...patch },
    });
  });
}

/**
 * A new method or situation from a day she chooses. Old days keep their context, and charts
 * never compare across it. Her settings come along.
 */
export async function changeMethod(
  db: WorkoutDatabase,
  context: CycleContext,
  from: string,
): Promise<void> {
  await db.transaction('rw', tables(db), async () => {
    const all = (await db.healthContext.toArray()).filter(alive);
    const latest = latestContext(all);
    const same = all.find((r) => r.effectiveFrom === from);
    const data: HealthContextData = { ...(latest?.data ?? {}), context } as HealthContextData;
    if (same) {
      await patchRecord<HealthContext>(db, 'healthContext', same.id, { data });
      return;
    }
    await putRecords(db, 'healthContext', [{ ...newRecordMeta(), effectiveFrom: from, data }]);
  });
}

/**
 * Adds to or changes one day. One row per day: a day logged on two phones offline gets the same
 * id on both, so it never becomes two days (the newer change wins).
 */
export async function logCycleDay(
  db: WorkoutDatabase,
  date: string,
  patch: Partial<CycleDayData>,
): Promise<CycleEntry> {
  return db.transaction('rw', tables(db), async () => {
    const existing = (await db.cycleEntries.where('date').equals(date).toArray())
      .filter(alive)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    if (existing) {
      const next = await patchRecord<CycleEntry>(db, 'cycleEntries', existing.id, {
        data: clean({ ...existing.data, ...patch }),
      });
      return next!;
    }
    const id = db.syncEnabled ? stableId(`${db.name}:cycle:${date}`) : newId();
    const deleted = await db.cycleEntries.get(id);
    const row: CycleEntry = {
      ...newRecordMeta('user'),
      ...(deleted ? { createdAt: deleted.createdAt } : {}),
      id,
      date,
      data: clean(patch),
    };
    // A day deleted before keeps its id: bring it back with the new data, newer than the delete.
    if (deleted)
      row.updatedAt = new Date(
        Math.max(Date.parse(deleted.updatedAt) + 1, Date.now()),
      ).toISOString();
    await putRecords(db, 'cycleEntries', [row]);
    return row;
  });
}

/** Removes empty fields so a day holds only what she logged. */
function clean(d: Partial<CycleDayData>): CycleDayData {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined || v === null || v === false || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (typeof v === 'object' && !Array.isArray(v)) {
      const o = v as Record<string, number>;
      if (Object.values(o).every((n) => !n)) continue;
    }
    if (typeof v === 'number' && v === 0) continue;
    out[k] = v;
  }
  return out as CycleDayData;
}

/** Deletes one logged day. */
export async function deleteCycleDay(db: WorkoutDatabase, id: string): Promise<void> {
  await db.transaction('rw', tables(db), () => softDelete(db, 'cycleEntries', [id]));
}

/**
 * Deletes every cycle and health row she has: days, settings, blood tests and tags. Synced as
 * deletions; the rows are gone from every device.
 */
export async function deleteAllHealth(db: WorkoutDatabase): Promise<void> {
  await db.transaction(
    'rw',
    [db.cycleEntries, db.healthContext, db.healthLabs, db.exerciseTags, db.outbox],
    async () => {
      for (const t of ['cycleEntries', 'healthContext', 'healthLabs', 'exerciseTags'] as const) {
        const ids = (await db.table(t).toArray())
          .filter((r: { deletedAt: string | null }) => r.deletedAt === null)
          .map((r: { id: string }) => r.id);
        if (ids.length) await softDelete(db, t, ids);
      }
    },
  );
}
