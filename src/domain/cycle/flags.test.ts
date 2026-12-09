import { describe, expect, it } from 'vitest';
import type { CycleDayData, HealthContextData } from '@/domain/models/schemas';
import { addDaysKey, type FlowTotals, type Period } from './cycles';
import {
  cycleState,
  missedPeriod,
  underfueling,
  urgentToday,
  worthChecking,
  type FlagInput,
} from './flags';

const period = (start: string, days = 5, endGuessed = false): Period => ({
  start,
  end: addDaysKey(start, days - 1),
  endGuessed,
  days,
});
const quiet: FlowTotals = { pbac: 40, cupMl: null, maxChanges: null, signs: [] };

function input(
  over: Partial<FlagInput> & { context?: HealthContextData['context'] } = {},
): FlagInput {
  const { context = 'regular', ...rest } = over;
  return {
    today: '2026-12-09',
    ctx: { context },
    days: new Map(),
    periods: [period('2026-10-01'), period('2026-10-29'), period('2026-11-26')],
    totals: [quiet, quiet, quiet],
    deficitGoal: false,
    weeklyChange: null,
    recentKcal: [],
    ...rest,
  };
}

describe('urgent (8.7)', () => {
  it('heavy flow with dizziness or breathlessness, not either alone', () => {
    expect(urgentToday({ flow: 'heavy', symptoms: ['dizziness'] })).toBe(true);
    expect(urgentToday({ flowSigns: ['soaking_hourly'], symptoms: ['breathlessness'] })).toBe(true);
    expect(urgentToday({ flow: 'heavy', symptoms: ['cramps'] })).toBe(false);
    expect(urgentToday({ flow: 'light', symptoms: ['dizziness'] })).toBe(false);
  });
  it('an urgent day hides the quieter notes', () => {
    const days = new Map<string, CycleDayData>([
      ['2026-12-09', { flow: 'very_heavy', symptoms: ['dizziness'] }],
    ]);
    const s = cycleState(
      input({ days, totals: [{ ...quiet, pbac: 150 }, { ...quiet, pbac: 120 }, quiet] }),
    );
    expect(s.urgent).toBe(true);
    expect(s.flags).toEqual([]);
  });
});

describe('worth checking (8.7)', () => {
  it('two periods over 100 on the bleeding chart', () => {
    const f = worthChecking(
      input({ totals: [quiet, { ...quiet, pbac: 130 }, { ...quiet, pbac: 110 }] }),
    );
    expect(f[0]).toMatchObject({
      id: 'heavy',
      reason: 'Your last 2 periods scored over 100 on the bleeding chart.',
    });
  });
  it('one heavy period is not enough', () => {
    expect(worthChecking(input({ totals: [quiet, quiet, { ...quiet, pbac: 150 }] }))).toEqual([]);
  });
  it('the copper coil note goes with heavy flow', () => {
    const f = worthChecking(
      input({
        context: 'copper_coil',
        totals: [quiet, { ...quiet, signs: ['doubling_up'] }, { ...quiet, pbac: 120 }],
      }),
    );
    expect(f[0]!.who).toMatch(/copper coil/);
  });
  it('a period over 7 days, but not a guessed end', () => {
    expect(worthChecking(input({ periods: [period('2026-11-26', 9)] })).map((f) => f.id)).toEqual([
      'long_period',
    ]);
    expect(worthChecking(input({ periods: [period('2026-11-26', 8, true)] }))).toEqual([]);
  });
  it('cycles under 21 days twice in a row', () => {
    const f = worthChecking(
      input({ periods: [period('2026-11-01'), period('2026-11-19'), period('2026-12-08')] }),
    );
    expect(f.map((x) => x.id)).toContain('short_cycles');
    expect(f.find((x) => x.id === 'short_cycles')!.reason).toBe(
      'Your last 2 cycles were 18 and 19 days.',
    );
  });
  it('strong cramps on most period days for 3 periods', () => {
    const periods = [period('2026-10-01'), period('2026-10-29'), period('2026-11-26')];
    const days = new Map<string, CycleDayData>();
    for (const p of periods)
      for (let i = 0; i < 5; i++)
        days.set(
          addDaysKey(p.start, i),
          i < 3 ? { overall: 'strong', symptoms: ['cramps'] } : { overall: 'mild' },
        );
    expect(worthChecking(input({ periods, days })).map((f) => f.id)).toContain('strong_cramps');
  });
});

describe('missed periods by method (8.5)', () => {
  const old = [period('2026-08-01')];
  it('after 3 months when regular, 6 when irregular, never on hormonal methods', () => {
    expect(missedPeriod(input({ periods: old }))).not.toBeNull();
    expect(missedPeriod(input({ periods: old, context: 'irregular' }))).toBeNull();
    expect(
      missedPeriod(input({ periods: [period('2026-05-01')], context: 'irregular' })),
    ).not.toBeNull();
    for (const context of [
      'pill',
      'hormonal_coil',
      'implant_injection',
      'pregnant',
      'no_periods',
    ] as const)
      expect(missedPeriod(input({ periods: [period('2026-01-01')], context }))).toBeNull();
  });
  it('the note never assumes pregnancy', () => {
    const f = worthChecking(input({ periods: old })).find((x) => x.id === 'missed')!;
    expect(f.who).toMatch(/many reasons/);
    expect(f.who).not.toMatch(/Are you pregnant/);
  });
});

describe('under-fueling (8.7)', () => {
  it('turns on after 2 months without a period following regular cycles, with its signals', () => {
    const periods = [period('2026-08-12'), period('2026-09-09'), period('2026-10-07')];
    const u = underfueling(
      input({ periods, deficitGoal: true, weeklyChange: -0.01, recentKcal: Array(12).fill(1300) }),
    );
    expect(u.on).toBe(true);
    expect(u.signals).toHaveLength(3);
    expect(cycleState(input({ periods })).noCut).toBe('underfueling');
  });
  it('stays off with recent periods, other methods, or after "I\'ve talked to a doctor"', () => {
    expect(underfueling(input()).on).toBe(false);
    const periods = [period('2026-08-12'), period('2026-09-09'), period('2026-10-07')];
    expect(underfueling(input({ periods, context: 'pill' })).on).toBe(false);
    const acked = input({ periods });
    acked.ctx = { context: 'regular', doctorAck: '2026-12-01' } as HealthContextData;
    expect(underfueling(acked).on).toBe(false);
  });
  it('pregnancy wins over under-fueling (section 10)', () => {
    const periods = [period('2026-08-12'), period('2026-09-09'), period('2026-10-07')];
    expect(cycleState(input({ periods, context: 'pregnant' })).noCut).toBe('pregnant');
  });
});
