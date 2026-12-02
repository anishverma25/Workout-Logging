import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { supabase } from '@/data/sync/supabase';
import type { WorkoutDatabase } from '@/data/db';
import { newRecordMeta, putRecords } from '@/data/repositories/write';
import {
  Equipment,
  LoadMode,
  MuscleGroup,
  TrackingType,
  type Exercise,
} from '@/domain/models/schemas';
import { isExerciseGroup } from '@/domain/muscles/custom';
import { shareGroups } from '@/domain/exercises/sharing';
import { stableId } from '@/lib/ids';
import { getAccountState } from './account';

/**
 * Exercises members added to the library for everyone (December 2026, migration 0044). Visible to
 * every member at once: the list is fetched when the exercise picker opens (at most every few
 * minutes) and kept on the phone. Using one makes it the person's own exercise, with an id unique
 * to their account, so it syncs and is tracked like any other. The owner hides or edits rows with
 * SQL (docs/admin-shared-exercises.md).
 */

const CACHE_KEY = 'overload.sharedExercises';
const REFRESH_MS = 5 * 60 * 1000;

const SharedRow = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(80),
  primaryGroup: z.string().refine(isExerciseGroup),
  primaryMuscle: MuscleGroup,
  secondaryGroups: z
    .array(z.string())
    .max(12)
    .transform((g) => g.filter(isExerciseGroup)),
  secondaryMuscles: z
    .array(z.string())
    .max(12)
    .transform((m) => m.filter((x): x is MuscleGroup => MuscleGroup.safeParse(x).success)),
  equipment: Equipment,
  category: z.enum(['compound', 'isolation']),
  trackingType: TrackingType,
  loadMode: LoadMode,
  instructions: z.string().max(1000).nullable(),
});
export type SharedExercise = z.infer<typeof SharedRow>;

/** Rows from the server that are complete and known to this version; the rest are left out. */
export function readSharedRows(rows: unknown): SharedExercise[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((r) => {
    const parsed = SharedRow.safeParse(r);
    return parsed.success ? [parsed.data] : [];
  });
}

const EMPTY: SharedExercise[] = [];
let state: SharedExercise[] | null = null;
let fetchedAt = 0;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function current(): SharedExercise[] {
  if (state === null) {
    try {
      const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as {
        at?: number;
        rows?: unknown;
      } | null;
      const rows = readSharedRows(parsed?.rows);
      state = rows.length ? rows : EMPTY;
      fetchedAt = typeof parsed?.at === 'number' ? parsed.at : 0;
    } catch {
      state = EMPTY;
    }
  }
  return state;
}

export const sharedExercisesStore = {
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  get: current,
};

export const useSharedExercises = () =>
  useSyncExternalStore(sharedExercisesStore.subscribe, sharedExercisesStore.get);

/** Whether an exercise on this account is a copy taken from the library for everyone. */
export function adoptedFrom(shared: readonly SharedExercise[], accountId: string) {
  const ids = new Set(shared.map((s) => adoptedId(s.id, accountId)));
  return (id: string) => ids.has(id);
}

/** Fetches the list when the copy on the phone is old (or `force`). Never throws. */
export function loadSharedExercises(force = false, now: number = Date.now()): Promise<void> {
  current();
  if (!supabase || getAccountState().status !== 'signedIn') return Promise.resolve();
  if (!force && now - fetchedAt < REFRESH_MS) return Promise.resolve();
  if (loading) return loading;
  const client = supabase;
  loading = (async () => {
    try {
      const { data, error } = await client.rpc('get_shared_exercises');
      // A server without migration 0044, or no signal: keep what the phone has.
      if (error) return;
      const rows = readSharedRows(data);
      fetchedAt = now;
      state = rows.length ? rows : EMPTY;
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ at: now, rows: data }));
      } catch {
        // Storage full or blocked: the list still works for this visit.
      }
      listeners.forEach((l) => l());
    } catch {
      // Offline.
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** The id a shared exercise gets on this account: the same on every device, never another's. */
export const adoptedId = (sharedId: string, accountId: string) =>
  stableId(`shared-exercise:${accountId}:${sharedId}`);

/** A shared exercise shown in the picker before it is used. */
export function sharedAsExercise(s: SharedExercise, accountId: string): Exercise {
  const at = new Date(0).toISOString();
  return {
    id: adoptedId(s.id, accountId),
    name: s.name,
    primaryMuscle: s.primaryMuscle,
    secondaryMuscles: s.secondaryMuscles,
    primaryGroup: s.primaryGroup,
    secondaryGroups: s.secondaryGroups,
    equipment: s.equipment,
    category: s.category,
    trackingType: s.trackingType,
    loadMode: s.loadMode,
    instructions: s.instructions,
    isCustom: true,
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
    origin: 'user',
  };
}

/**
 * Makes the shared exercises behind these ids the person's own before they are used. An id that
 * is already an exercise on the phone is left alone. A shared exercise named like one of the
 * person's own becomes that one instead of a duplicate. Returns the ids to use, in order.
 */
export async function adoptSharedExercises(
  db: WorkoutDatabase,
  ids: string[],
  shared: SharedExercise[],
  accountId: string,
): Promise<string[]> {
  const byId = new Map(shared.map((s) => [adoptedId(s.id, accountId), s]));
  if (!ids.some((id) => byId.has(id))) return ids;
  return db.transaction('rw', [db.exercises, db.outbox], async () => {
    const all = await db.exercises.toArray();
    const alive = all.filter((e) => e.deletedAt === null);
    const out: string[] = [];
    for (const id of ids) {
      const s = byId.get(id);
      if (!s || alive.some((e) => e.id === id)) {
        out.push(id);
        continue;
      }
      const same = alive.find((e) => e.name.trim().toLowerCase() === s.name.toLowerCase());
      if (same) {
        out.push(same.id);
        continue;
      }
      const deleted = all.find((e) => e.id === id);
      const record: Exercise = {
        ...sharedAsExercise(s, accountId),
        ...(deleted
          ? { createdAt: deleted.createdAt, updatedAt: deleted.updatedAt }
          : newRecordMeta('user')),
        id,
        deletedAt: null,
        origin: 'user',
      };
      await putRecords(db, 'exercises', [record]);
      alive.push(record);
      out.push(id);
    }
    return out;
  });
}

export class ShareExerciseError extends Error {}

/** Adds the person's own exercise to the library for everyone. Returns whether it was there. */
export async function shareExercise(e: Exercise): Promise<{ existing: boolean }> {
  if (!supabase || getAccountState().status !== 'signedIn')
    throw new ShareExerciseError('Sign in to add exercises for everyone.');
  // Exercises made before December have no detailed groups: the nearest ones are sent.
  const groups = shareGroups(e);
  const { data, error } = await supabase.rpc('share_exercise', {
    p_exercise: {
      name: e.name.trim(),
      primaryGroup: groups.primaryGroup,
      primaryMuscle: e.primaryMuscle,
      secondaryGroups: groups.secondaryGroups,
      secondaryMuscles: e.secondaryMuscles,
      equipment: e.equipment,
      category: e.category,
      trackingType: e.trackingType,
      loadMode: e.loadMode,
      instructions: e.instructions,
    },
  });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883')
      throw new ShareExerciseError('Adding for everyone is not ready yet. Try again later.');
    if (error.code === '54000' || error.code === '22023' || error.code === '42501')
      throw new ShareExerciseError(error.message);
    throw new ShareExerciseError('It could not be added for everyone right now. Try again later.');
  }
  void loadSharedExercises(true);
  return { existing: (data as { existing?: boolean } | null)?.existing === true };
}
