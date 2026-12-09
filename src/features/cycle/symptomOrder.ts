import { daysByDate, type Period } from '@/domain/cycle/cycles';
import { chipOrder, symptomMap } from '@/domain/cycle/profile';
import {
  CYCLE_SYMPTOMS,
  type CycleEntry,
  type CycleSymptom,
  type HealthContextData,
} from '@/domain/models/schemas';

/** Symptom chips with her usual ones first (her map, else her setup answers), and how many. */
export function symptomOrder(
  entries: CycleEntry[],
  periods: Period[],
  ctx: HealthContextData | null,
): { order: CycleSymptom[]; usual: number } {
  const map = symptomMap(daysByDate(entries), periods, ctx);
  const order = chipOrder(map, ctx, CYCLE_SYMPTOMS);
  const usual = new Set<string>([
    ...map.patterns.map((p) => p.symptom),
    ...(ctx?.usualSymptoms ?? []),
  ]);
  return { order, usual: order.filter((s) => usual.has(s)).length };
}
