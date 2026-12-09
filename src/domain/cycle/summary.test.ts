import { describe, expect, it } from 'vitest';
import type { CycleDayData, CycleEntry, HealthContext } from '../models/schemas';
import { addDaysKey, periodsFrom } from './cycles';
import { doctorSummary, summaryText } from './summary';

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
const ctx: HealthContext = {
  id: id(),
  effectiveFrom: '2026-01-01',
  data: { context: 'copper_coil' },
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
  origin: 'user',
};

describe('doctor summary', () => {
  it('lists cycles, bleeding scores, signs and symptoms, all self-reported, no name', () => {
    const starts = ['2026-01-10', '2026-02-07', '2026-03-08'];
    const entries = starts.flatMap((s) => [
      day(s, {
        periodStart: true,
        pads: { light: 0, half: 2, full: 5 },
        flowSigns: ['soaking_hourly'],
        overall: 'strong',
        symptoms: ['cramps'],
      }),
      day(addDaysKey(s, 1), {
        pads: { light: 0, half: 0, full: 2 },
        overall: 'mild',
        symptoms: ['cramps', 'tiredness'],
      }),
      day(addDaysKey(s, 5), { periodEnd: true }),
    ]);
    const today = '2026-03-20';
    const s = doctorSummary({
      entries,
      contexts: [ctx],
      periods: periodsFrom(entries, today),
      today,
    });
    const text = summaryText(s);
    expect(text).toContain('Self-reported');
    expect(text).toContain('Copper coil');
    expect(text).toContain('28, 29 days');
    // 2 half (5 each) + 5 full (20 each) on day 1 and 2 full on day 2: 10 + 100 + 40 = 150.
    expect(text).toContain('bleeding chart score 150 (100 or more)');
    expect(text).toContain('soaking through every hour');
    expect(text).toContain('Cramps: 6 days, 3 rated strong');
    expect(text).not.toMatch(/—/);
  });

  it('is short and honest with nothing logged', () => {
    const s = doctorSummary({ entries: [], contexts: [ctx], periods: [], today: '2026-03-20' });
    expect(s.sections.map((x) => x.title)).toEqual(['Method or situation']);
  });
});
