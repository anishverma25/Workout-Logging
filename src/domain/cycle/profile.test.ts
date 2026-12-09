import { describe, expect, it } from 'vitest';
import type { CycleDayData, HealthContextData } from '@/domain/models/schemas';
import { addDaysKey, type Period, type Prediction } from './cycles';
import {
  appetiteWindow,
  chipOrder,
  dayLabel,
  headsUp,
  isPrePeriodDay,
  pastChoice,
  pastChoiceLine,
  patternLine,
  periodStrength,
  protectWeights,
  sessionRecords,
  strengthLine,
  symptomMap,
  weightLine,
  weightWindow,
  type LiftSession,
  type WeighIn,
} from './profile';
import { CYCLE_SYMPTOMS } from '@/domain/models/schemas';

/** A generated woman: periods every `length` days from a start, 5 days each. */
function periodsOf(first: string, count: number, length = 28): Period[] {
  return Array.from({ length: count }, (_, i) => {
    const start = addDaysKey(first, i * length);
    return { start, end: addDaysKey(start, 4), endGuessed: false, days: 5 };
  });
}

const ctx = (extra: Partial<HealthContextData> = {}): HealthContextData => ({
  context: 'regular',
  ...extra,
});

describe('her symptom map (9.1)', () => {
  it('waits for 3 cycles and uses her setup answer until then', () => {
    const periods = periodsOf('2026-06-01', 2);
    const days = new Map<string, CycleDayData>();
    for (const p of periods) days.set(p.start, { overall: 'strong', symptoms: ['cramps'] });
    const m = symptomMap(days, periods, ctx({ hardDays: ['day2'] }));
    expect(m.established).toBe(false);
    expect(m.hardDay).toBe(1);
  });

  it('finds her cramps on day 1 and 2 and tiredness the day before', () => {
    const periods = periodsOf('2026-06-01', 3);
    const days = new Map<string, CycleDayData>();
    for (const p of periods) {
      days.set(addDaysKey(p.start, -1), { overall: 'mild', symptoms: ['tiredness'] });
      days.set(p.start, { overall: 'strong', symptoms: ['cramps'] });
      days.set(addDaysKey(p.start, 1), { overall: 'strong', symptoms: ['cramps'] });
    }
    const m = symptomMap(days, periods, ctx());
    expect(m.established).toBe(true);
    const cramps = m.patterns.find((p) => p.symptom === 'cramps')!;
    expect(cramps.days).toEqual([0, 1]);
    expect(patternLine(cramps)).toBe('Cramps: usually on day 1 and 2 (3 of 3 cycles).');
    const tired = m.patterns.find((p) => p.symptom === 'tiredness')!;
    expect(patternLine(tired)).toBe('Tiredness: usually the day before it starts (3 of 3 cycles).');
    expect(m.hardDay).toBe(0);
    expect(chipOrder(m, ctx(), CYCLE_SYMPTOMS).slice(0, 2).sort()).toEqual(['cramps', 'tiredness']);
  });

  it('names days in plain words', () => {
    expect(dayLabel(0)).toBe('day 1');
    expect(dayLabel(-1)).toBe('the day before it starts');
    expect(dayLabel(-3)).toBe('3 days before it starts');
  });
});

describe('her choices that worked (9.2)', () => {
  it('shows her last choice for a symptom only after she used the sheet twice for it', () => {
    const days = new Map<string, CycleDayData>([
      [
        '2026-06-01',
        {
          sessions: [
            {
              workoutId: 'w1',
              level: 'mild',
              symptoms: ['cramps'],
              options: ['shorter'],
              planned: 16,
            },
          ],
        } as CycleDayData,
      ],
    ]);
    const done = (id: string) => (id === 'w1' ? 16 : id === 'w2' ? 18 : null);
    expect(pastChoice(sessionRecords(days), ['cramps'], done)).toBeNull();
    days.set('2026-06-29', {
      sessions: [
        {
          workoutId: 'w2',
          level: 'strong',
          symptoms: ['cramps'],
          options: ['gentler', 'keep'],
          planned: 18,
        },
      ],
    } as CycleDayData);
    const p = pastChoice(sessionRecords(days), ['cramps'], done)!;
    expect(pastChoiceLine(p)).toBe(
      'Last time with cramps you chose Gentler swaps and finished all 18 sets.',
    );
    expect(pastChoiceLine({ ...p, done: 14 })).toBe(
      'Last time with cramps you chose Gentler swaps and did 14 of 18 sets.',
    );
  });
});

/** Daily weigh-ins on a flat 60 kg trend, with `bump` kg in the 4 days before each start. */
function weighIns(periods: Period[], bump: number, from: string, to: string): WeighIn[] {
  const out: WeighIn[] = [];
  for (let d = from; d <= to; d = addDaysKey(d, 1)) {
    const pre = periods.some((p) => {
      const o = Math.round((Date.parse(p.start) - Date.parse(d)) / 86_400_000);
      return o >= 1 && o <= 4;
    });
    // A little day-to-day noise that is not in the window.
    const noise = ((d.charCodeAt(9) % 3) - 1) * 0.1;
    out.push({ date: d, kg: 60 + noise + (pre ? bump : 0) });
  }
  return out;
}

describe('her weight window and the Brain protection (9.3)', () => {
  const periods = periodsOf('2026-04-01', 6);
  it('finds her pre-period bump after 3 cycles and leaves those weigh-ins out', () => {
    const w = weightWindow(periods, weighIns(periods, 1, '2026-03-01', '2026-09-01'));
    expect(w.established).toBe(true);
    expect(w.from).toBe(-4);
    expect(w.to).toBe(-1);
    expect(w.gapKg).toBeGreaterThanOrEqual(0.8);
    expect(weightLine(w)).toMatch(
      /^You usually read about 1\.\d kg above your trend in the 4 days before your period \(\d of \d cycles\)/,
    );
    const all = weighIns(periods, 1, '2026-03-01', '2026-09-01');
    const { kept, left } = protectWeights(all, (x) => x.date, periods, w);
    expect(left.length).toBe(periods.length * 4);
    expect(kept.every((x) => x.kg < 60.5)).toBe(true);
  });

  it('never leaves anything out before it is established, or with no bump', () => {
    const flat = weightWindow(periods, weighIns(periods, 0, '2026-03-01', '2026-09-01'));
    expect(flat.established).toBe(false);
    const two = periodsOf('2026-04-01', 2);
    const early = weightWindow(two, weighIns(two, 1, '2026-03-01', '2026-06-01'));
    expect(early.established).toBe(false);
    const all = weighIns(two, 1, '2026-03-01', '2026-06-01');
    expect(protectWeights(all, (x) => x.date, two, early).left).toEqual([]);
  });

  it('a small bump under 0.3 kg is not a window', () => {
    const w = weightWindow(periods, weighIns(periods, 0.2, '2026-03-01', '2026-09-01'));
    expect(w.established).toBe(false);
  });
});

describe('her appetite window (9.4)', () => {
  const periods = periodsOf('2026-04-01', 5);
  const kcal = (extra: number) => {
    const m = new Map<string, number>();
    for (let d = '2026-03-01'; d <= '2026-08-30'; d = addDaysKey(d, 1)) {
      const pre = periods.some((p) => {
        const o = Math.round((Date.parse(p.start) - Date.parse(d)) / 86_400_000);
        return o >= 1 && o <= 7;
      });
      m.set(d, 1800 + (pre ? extra : 0));
    }
    return m;
  };
  it('finds her usual extra and marks her pre-period days', () => {
    const a = appetiteWindow(periods, kcal(200));
    expect(a.established).toBe(true);
    expect(a.extraKcal).toBe(200);
    const none: Prediction = { kind: 'none', reason: 'no_data' };
    expect(isPrePeriodDay(addDaysKey(periods[1]!.start, -3), periods, none)).toBe(true);
    expect(isPrePeriodDay(addDaysKey(periods[1]!.start, -10), periods, none)).toBe(false);
    const pred: Prediction = {
      kind: 'window',
      from: '2026-12-10',
      to: '2026-12-14',
      source: 'logs',
      cycles: 3,
      passed: false,
    };
    expect(isPrePeriodDay('2026-12-05', [], pred)).toBe(true);
  });
  it('needs at least 100 kcal and 3 cycles', () => {
    expect(appetiteWindow(periods, kcal(60)).established).toBe(false);
    expect(appetiteWindow(periods.slice(0, 2), kcal(300)).established).toBe(false);
  });
});

describe('her strength on period days (9.5)', () => {
  const periods = periodsOf('2026-03-01', 8);
  /** Squats 3 times a week, rising slowly, `dip` lower on period days 1 to 3. */
  function lifts(dip: number): LiftSession[] {
    const out: LiftSession[] = [];
    let i = 0;
    for (let d = '2026-03-01'; d <= '2026-10-01'; d = addDaysKey(d, 2), i++) {
      const onPeriod = periods.some((p) => {
        const o = Math.round((Date.parse(d) - Date.parse(p.start)) / 86_400_000);
        return o >= 0 && o < 3;
      });
      const noise = (((i * 7) % 5) - 2) * 0.004;
      out.push({
        date: d,
        liftId: 'squat',
        e1rm: 80 * (1 + 0.002 * i) * (1 + noise) * (onPeriod ? 1 - dip : 1),
      });
    }
    return out;
  }
  it('says no clear difference when there is none', () => {
    const s = periodStrength(periods, lifts(0));
    expect(s.established).toBe(true);
    expect(s.clear).toBe(false);
    expect(strengthLine(s)).toMatch(/No clear difference\.$/);
  });
  it('names a real difference larger than her own spread', () => {
    const s = periodStrength(periods, lifts(0.06));
    expect(s.clear).toBe(true);
    expect(strengthLine(s)).toMatch(/about \d+% lower than your trend/);
  });
  it('needs 6 sessions of each kind', () => {
    expect(periodStrength(periods.slice(0, 1), lifts(0)).established).toBe(false);
  });
});

describe('the heads-up (9.6)', () => {
  const pred: Prediction = {
    kind: 'window',
    from: '2026-12-14',
    to: '2026-12-17',
    source: 'logs',
    cycles: 3,
    passed: false,
  };
  const legs = { id: 'legs', name: 'Legs' };
  const plannedOn = (d: string) =>
    d === '2026-12-14' ? legs : d === '2026-12-15' ? { id: 'up', name: 'Upper' } : null;
  it('shows 2 days and 1 day before her usual hard day when a session falls on it', () => {
    expect(headsUp({ prediction: pred, hardDay: 0, today: '2026-12-12', plannedOn })).toMatchObject(
      {
        date: '2026-12-14',
        routineDayName: 'Legs',
        moveTo: '2026-12-16',
      },
    );
    expect(
      headsUp({ prediction: pred, hardDay: 0, today: '2026-12-13', plannedOn }),
    ).not.toBeNull();
  });
  it('stays quiet on other days, with no hard day, or with nothing planned', () => {
    expect(headsUp({ prediction: pred, hardDay: 0, today: '2026-12-11', plannedOn })).toBeNull();
    expect(headsUp({ prediction: pred, hardDay: 0, today: '2026-12-14', plannedOn })).toBeNull();
    expect(headsUp({ prediction: pred, hardDay: null, today: '2026-12-12', plannedOn })).toBeNull();
    expect(headsUp({ prediction: pred, hardDay: 2, today: '2026-12-14', plannedOn })).toBeNull();
    expect(
      headsUp({
        prediction: { kind: 'none', reason: 'method' },
        hardDay: 0,
        today: '2026-12-12',
        plannedOn,
      }),
    ).toBeNull();
  });
});
