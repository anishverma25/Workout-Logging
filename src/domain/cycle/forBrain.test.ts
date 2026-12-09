import { describe, expect, it } from 'vitest';
import type { CycleDayData, CycleEntry, HealthContext, HealthContextData } from '../models/schemas';
import { addDaysKey } from './cycles';
import { cycleForBrain } from './forBrain';

let n = 0;
const at = '2026-01-01T10:00:00.000Z';
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const day = (date: string, data: CycleDayData): CycleEntry => ({
  id: id(),
  date,
  data,
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
  origin: 'user',
});
const ctxRow = (data: HealthContextData): HealthContext => ({
  id: id(),
  effectiveFrom: '2025-01-01',
  data,
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
  origin: 'user',
});
const regular: HealthContextData = { context: 'regular', statedLength: '26_30' };
const FIRST = '2026-01-10';
const twoPeriods = [FIRST, addDaysKey(FIRST, 28)].flatMap((s) => [
  day(s, { periodStart: true }),
  day(addDaysKey(s, 4), { periodEnd: true }),
]);
const weights = [{ measuredAt: `${FIRST}T07:00:00.000Z`, weightKg: 60 }];

describe('cycleForBrain', () => {
  it('stops cuts when regular periods have stopped for 2 months', () => {
    const today = addDaysKey(FIRST, 28 + 65);
    const r = cycleForBrain({
      entries: twoPeriods,
      contexts: [ctxRow(regular)],
      weights,
      nextWeekStart: null,
      today,
      brainOn: true,
    });
    expect(r.noCut).toBe('underfueling');
  });

  it('clears once she has talked to a doctor, until a new period', () => {
    const today = addDaysKey(FIRST, 28 + 65);
    const r = cycleForBrain({
      entries: twoPeriods,
      contexts: [ctxRow({ ...regular, doctorAck: addDaysKey(today, -1) } as HealthContextData)],
      weights,
      nextWeekStart: null,
      today,
      brainOn: true,
    });
    expect(r.noCut).toBeNull();
  });

  it('the cycle_brain switch keeps only the pregnancy rule', () => {
    const today = addDaysKey(FIRST, 28 + 65);
    const base = { entries: twoPeriods, weights, nextWeekStart: null, today, brainOn: false };
    expect(cycleForBrain({ ...base, contexts: [ctxRow(regular)] }).noCut).toBeNull();
    expect(
      cycleForBrain({ ...base, contexts: [ctxRow({ context: 'pregnant' })] }).noCut,
    ).toBe('pregnant');
  });

  it('changes nothing for someone who never set it up', () => {
    const r = cycleForBrain({
      entries: [],
      contexts: [],
      weights,
      nextWeekStart: '2026-03-02',
      today: '2026-03-01',
      brainOn: true,
    });
    expect(r).toEqual({ noCut: null, periodNear: false, weights, left: [] });
  });
});
