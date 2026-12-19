import {
  HEALTH_WEIGHT_NOTE,
  healthWeightsToAdd,
  type HealthWeightSample,
} from '@/domain/activity/health';
import { BodyWeightEntry } from '@/domain/models/schemas';
import { stableId } from '@/lib/ids';
import type { WorkoutDatabase } from '../db';
import { newRecordMeta, putRecords } from './write';

/** The record id of a Health weigh-in: the same sample always gets the same id. */
export const healthWeightId = (userId: string, sample: HealthWeightSample) =>
  stableId(`${userId}:apple-health:weight:${sample.id}`);

/**
 * Saves Health weigh-ins as ordinary weigh-ins (synced like any other), marked "From Apple
 * Health" (or "From Health Connect" on Android). One transaction; an id seen before (even deleted by the person) is never added again,
 * and a day with any weigh-in keeps it. Returns how many were added.
 */
export async function importHealthWeights(
  db: WorkoutDatabase,
  input: { userId: string; samples: HealthWeightSample[]; now: Date; note?: string },
): Promise<number> {
  if (!input.samples.length) return 0;
  return db.transaction('rw', [db.bodyWeights, db.outbox], async () => {
    const all = await db.bodyWeights.toArray();
    const add = healthWeightsToAdd({
      samples: input.samples,
      existing: all,
      importedIds: new Set(all.map((e) => e.id)),
      idFor: (s) => healthWeightId(input.userId, s),
      now: input.now,
    });
    if (!add.length) return 0;
    const at = input.now.toISOString();
    const entries = add.map(({ sample, id }) =>
      BodyWeightEntry.parse({
        ...newRecordMeta('user', at),
        id,
        measuredAt: new Date(sample.at).toISOString(),
        weightKg: Math.round(sample.kg * 100) / 100,
        enteredUnit: 'kg',
        note: input.note ?? HEALTH_WEIGHT_NOTE,
      }),
    );
    await putRecords(db, 'bodyWeights', entries);
    return entries.length;
  });
}
