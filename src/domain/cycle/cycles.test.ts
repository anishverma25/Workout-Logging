import { describe, expect, it } from 'vitest';
import { energyPlan } from '../analytics/body';
import { targetPlan, unsafeTarget } from '../analytics/goalPlan';
import { decideWeek, type DecideInput } from '../brain/engine';
import { responseModel } from '../brain/response';
import { mondayKey, week } from '../brain/sim';
import type { WeekFacts } from '../brain/facts';
import type { CycleDayData, CycleEntry, HealthContext, HealthContextData } from '../models/schemas';
import { CycleEntry as CycleEntrySchema, HealthContext as ContextSchema } from '../models/schemas';
import { audienceFor, contextOn, isOn, latestContext, METHOD_RULES, noCutReason } from './context';
import {
  addDaysKey,
  currentPeriod,
  cycleLengths,
  flowTotals,
  mayBeSpotting,
  periodDay,
  periodsFrom,
  predictNext,
} from './cycles';
import { cycleSafety } from './safety';

let n = 0;
const at = '2026-12-01T10:00:00.000Z';
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const day = (date: string, data: CycleDayData, updatedAt = at): CycleEntry => ({
  id: id(),
  date,
  data,
  createdAt: at,
  updatedAt,
  deletedAt: null,
  origin: 'user',
});
const ctxRow = (data: HealthContextData, from = '2026-01-01', createdAt = at): HealthContext => ({
  id: id(),
  effectiveFrom: from,
  data,
  createdAt,
  updatedAt: createdAt,
  deletedAt: null,
  origin: 'user',
});
const regular: HealthContextData = { context: 'regular', statedLength: '26_30' };

/** Starts every `length` days from `first`, each 5 days long with its end logged. */
function cycles(first: string, lengths: number[], endLogged = true): CycleEntry[] {
  const out: CycleEntry[] = [];
  let start = first;
  for (const len of [...lengths, 0]) {
    out.push(day(start, { periodStart: true, flow: 'medium' }));
    if (endLogged) out.push(day(addDaysKey(start, 4), { periodEnd: true }));
    start = addDaysKey(start, len);
  }
  return out;
}

describe('records', () => {
  it('a day and her settings pass the stored-record schema, and keep fields from a newer app', () => {
    expect(
      CycleEntrySchema.parse(day('2026-12-01', { periodStart: true, future: 1 } as never)).data,
    ).toMatchObject({ periodStart: true, future: 1 });
    expect(
      ContextSchema.parse(ctxRow({ context: 'copper_coil', discreet: true })).data.context,
    ).toBe('copper_coil');
  });
});

describe('periods and cycles', () => {
  it('reads starts and ends, and cycle lengths start to start', () => {
    const p = periodsFrom(cycles('2026-09-01', [28, 30, 29]), '2026-12-20');
    expect(p.map((x) => x.start)).toEqual(['2026-09-01', '2026-09-29', '2026-10-29', '2026-11-27']);
    expect(p[0]).toMatchObject({ end: '2026-09-05', days: 5, endGuessed: false });
    expect(cycleLengths(p)).toEqual([28, 30, 29]);
  });

  it('closes a period with no end after 8 days, as a guess, and keeps one still going open', () => {
    const entries = [
      day('2026-11-01', { periodStart: true }),
      day('2026-12-10', { periodStart: true }),
    ];
    const p = periodsFrom(entries, '2026-12-12');
    expect(p[0]).toMatchObject({ end: '2026-11-08', endGuessed: true, days: 8 });
    expect(p[1]).toMatchObject({ end: null, days: null });
    expect(currentPeriod(p, '2026-12-12')?.start).toBe('2026-12-10');
    expect(periodDay(p, '2026-12-12')).toBe(3);
    expect(periodDay(p, '2026-11-20')).toBeNull();
  });

  it('spotting never starts a cycle; a start within 10 days asks first', () => {
    const p = periodsFrom(
      [day('2026-11-01', { periodStart: true }), day('2026-11-05', { flow: 'spotting' })],
      '2026-12-01',
    );
    expect(p).toHaveLength(1);
    expect(mayBeSpotting(p, '2026-11-09')).toBe(true);
    expect(mayBeSpotting(p, '2026-11-20')).toBe(false);
  });

  it('a day logged twice counts once, the newer change winning; deleted days are ignored', () => {
    const old = day('2026-11-01', { periodStart: true }, '2026-11-01T08:00:00.000Z');
    const newer = day('2026-11-01', {}, '2026-11-01T09:00:00.000Z');
    expect(periodsFrom([old, newer], '2026-12-01')).toHaveLength(0);
    expect(periodsFrom([{ ...old, deletedAt: at }], '2026-12-01')).toHaveLength(0);
  });
});

describe('prediction', () => {
  it('uses her last cycles, shortest to longest, once 3 are logged', () => {
    const p = periodsFrom(cycles('2026-09-01', [28, 30, 29]), '2026-12-10');
    expect(predictNext(p, regular, '2026-12-10')).toEqual({
      kind: 'window',
      from: '2026-12-25',
      to: '2026-12-27',
      source: 'logs',
      cycles: 3,
      passed: false,
    });
  });

  it('before 3 cycles, uses what she told us, from her last start', () => {
    const p = periodsFrom(cycles('2026-11-10', []), '2026-11-20');
    expect(predictNext(p, regular, '2026-11-20')).toMatchObject({
      kind: 'window',
      from: '2026-12-06',
      to: '2026-12-10',
      source: 'stated',
    });
  });

  it('a start remembered in setup rolls forward to today; her own logged start never does', () => {
    const ctx = { ...regular, lastStart: '2026-08-01' };
    const w = predictNext([], ctx, '2026-12-01');
    expect(w.kind).toBe('window');
    if (w.kind === 'window') expect(w.to >= '2026-12-01').toBe(true);
    const logged = periodsFrom(cycles('2026-10-01', []), '2026-12-01');
    expect(predictNext(logged, regular, '2026-12-01')).toMatchObject({ passed: true });
  });

  it('no window when cycles vary by more than 10 days, or one was over 45', () => {
    const wide = periodsFrom(cycles('2026-06-01', [24, 36, 28]), '2026-12-01');
    expect(predictNext(wide, regular, '2026-12-01')).toEqual({ kind: 'none', reason: 'varies' });
    const long = periodsFrom(cycles('2026-05-01', [46, 44, 45]), '2026-12-01');
    expect(predictNext(long, regular, '2026-12-01')).toEqual({ kind: 'none', reason: 'varies' });
  });

  it('never for hormonal methods, irregular cycles, pregnancy or prefer not to say; off when she says', () => {
    const p = periodsFrom(cycles('2026-09-01', [28, 28, 28]), '2026-12-10');
    for (const context of [
      'pill',
      'hormonal_coil',
      'implant_injection',
      'irregular',
      'pregnant',
      'not_say',
      'no_periods',
    ] as const)
      expect(predictNext(p, { context }, '2026-12-10')).toEqual({ kind: 'none', reason: 'method' });
    expect(predictNext(p, { context: 'copper_coil' }, '2026-12-10').kind).toBe('window');
    expect(predictNext(p, { ...regular, predictionOn: false }, '2026-12-10')).toEqual({
      kind: 'none',
      reason: 'off',
    });
    expect(predictNext(p, { context: 'regular', statedLength: 'varies' }, '2026-12-10').kind).toBe(
      'window',
    );
    expect(predictNext([], { context: 'regular', statedLength: 'varies' }, '2026-12-10').kind).toBe(
      'none',
    );
  });

  it('no window while a period is going on', () => {
    const p = periodsFrom([day('2026-12-09', { periodStart: true })], '2026-12-10');
    expect(predictNext(p, regular, '2026-12-10')).toEqual({ kind: 'none', reason: 'period_now' });
  });
});

describe('bleeding chart', () => {
  it('scores pads 1, 5, 20 and tampons 1, 5, 10, plus clots and flooding', () => {
    const entries = [
      day('2026-11-01', { periodStart: true, pads: { light: 1, half: 2, full: 1 } }),
      day('2026-11-02', {
        tampons: { light: 0, half: 1, full: 3 },
        clotsSmall: 2,
        clotsLarge: 1,
        flooding: 1,
      }),
      day('2026-11-03', { periodEnd: true, flowSigns: ['under_2_hours'] }),
    ];
    const [p] = periodsFrom(entries, '2026-12-01');
    // pads 1 + 10 + 20, tampons 5 + 30, clots 2 + 5, flooding 5
    expect(flowTotals(entries, p!, '2026-12-01')).toEqual({
      pbac: 78,
      cupMl: null,
      maxChanges: null,
      signs: ['under_2_hours'],
    });
  });

  it('no score without pad or tampon counts; cups in ml and cloth as changes instead', () => {
    const entries = [
      day('2026-11-01', { periodStart: true, cupMl: 20, clotsLarge: 1 }),
      day('2026-11-02', { cupMl: 15, changes: 4 }),
    ];
    const [p] = periodsFrom(entries, '2026-12-01');
    expect(flowTotals(entries, p!, '2026-12-01')).toMatchObject({
      pbac: null,
      cupMl: 35,
      maxChanges: 4,
    });
  });
});

describe('context', () => {
  it('her method on a day is the latest change on or before it; settings live on the newest row', () => {
    const rows = [
      ctxRow({ context: 'pill' }, '2026-01-01'),
      ctxRow({ context: 'copper_coil', discreet: true }, '2026-06-01'),
    ];
    expect(contextOn(rows, '2026-03-01')?.data.context).toBe('pill');
    expect(contextOn(rows, '2026-07-01')?.data.context).toBe('copper_coil');
    expect(latestContext(rows)?.data.discreet).toBe(true);
  });

  it('every method has a rule, and only regular and copper coil predict', () => {
    expect(
      Object.entries(METHOD_RULES)
        .filter(([, r]) => r.predicts)
        .map(([k]) => k),
    ).toEqual(['regular', 'copper_coil']);
  });

  it('who sees it: women invited, men not, under 18 education only, no birth date asks once', () => {
    expect(audienceFor({ sex: 'female', birthDate: '1999-01-01' }, 27, false)).toBe('invite');
    expect(audienceFor({ sex: 'unspecified', birthDate: null }, null, true)).toBe('available');
    expect(audienceFor({ sex: 'male', birthDate: null }, 30, false)).toBe('hidden');
    expect(audienceFor({ sex: 'female', birthDate: '2010-01-01' }, 16, false)).toBe('under_18');
    expect(audienceFor({ sex: 'female', birthDate: null }, null, false)).toBe('ask_age');
  });

  it('turned off, nothing acts', () => {
    expect(isOn({ context: 'pregnant', off: true })).toBe(false);
    expect(noCutReason({ context: 'pregnant', off: true })).toBeNull();
    expect(noCutReason({ context: 'pregnant' })).toBe('pregnant');
    expect(noCutReason({ context: 'regular' })).toBeNull();
  });
});

describe('pregnancy stops every cut', () => {
  const female = {
    sex: 'female' as const,
    age: 29,
    heightCm: 160,
    weightKg: 62,
    bodyFatPct: null,
    goal: 'fat_loss' as const,
    dailyActivity: 'sitting' as const,
    plannedDays: 4,
    loggedDaysPerWeek: null,
  };

  it('the energy target has no deficit', () => {
    const cut = energyPlan(female)!;
    const held = energyPlan({ ...female, noDeficit: true })!;
    expect(cut.targetKcal).toBeLessThan(cut.tdee);
    expect(held.targetKcal).toBeGreaterThanOrEqual(held.tdee - 50);
  });

  it('the setup plan holds her weight and says why', () => {
    const base = {
      weightKg: 62,
      targetKg: 56,
      goal: 'fat_loss' as const,
      experience: 'beginner' as const,
      maintenanceKcal: 2000,
      bmrKcal: 1350,
      today: '2026-12-07',
      heightCm: 160,
      age: 29,
    };
    expect(unsafeTarget({ ...base, pregnant: true })).toBe('pregnant');
    const plan = targetPlan({ ...base, pregnant: true });
    expect(plan.direction).toBe('hold');
    expect(plan.kcal).toBe(2000);
    expect(plan.outcome.status).toBe('pregnant');
    expect(targetPlan(base).kcal).toBeLessThan(2000);
  });
});

const brainInput = (weeks: WeekFacts[], over: Partial<DecideInput> = {}): DecideInput => ({
  nextWeekStart: mondayKey(weeks.length),
  weeks,
  model: responseModel({ weeks, recovery: [], researchMaintenance: 2100 }),
  person: {
    goal: 'fat_loss',
    experience: 'intermediate',
    weightKg: 62,
    bmrKcal: 1350,
    targetKg: null,
    ownProtein: false,
  },
  plan: { kcal: 1700, proteinG: 120, muscleSets: {}, exerciseIds: [], sessionMinutes: 60 },
  events: [],
  pains: [],
  stalls: [],
  temporaries: [],
  lastDeload: null,
  exercise: { name: (x) => x, keyOf: (x) => x, idOf: (x) => x },
  ...over,
});
/** Cutting on 1,700 kcal with her weight barely moving: the Brain would cut. */
const slowCut = Array.from({ length: 6 }, (_, w) =>
  week(w, { meanKcal: 1700, meanWeightKg: 62 - 0.02 * w }),
);
const calories = (d: ReturnType<typeof decideWeek>) => d.changes.find((c) => c.kind === 'calories');

describe('the Brain', () => {
  it('without her cycle settings, it cuts a slow cut (the case the rules protect)', () => {
    expect(calories(decideWeek(brainInput(slowCut)))).toMatchObject({ cause: 'pace', to: 1550 });
  });

  it('pregnant or breastfeeding: no cut, and a target under maintenance goes up to it', () => {
    const d = decideWeek(brainInput(slowCut, { cycle: { noCut: 'pregnant', periodNear: false } }));
    const c = calories(d);
    expect(c).toMatchObject({ cause: 'health', from: 1700 });
    if (c?.kind === 'calories') expect(c.to).toBeGreaterThan(1700);
    expect(
      d.changes.every((x) => x.kind !== 'calories' || (x.kind === 'calories' && x.to >= x.from)),
    ).toBe(true);
  });

  it('a period near the weigh-ins: the cut waits a week and says why; a raise still happens', () => {
    const d = decideWeek(brainInput(slowCut, { cycle: { noCut: null, periodNear: true } }));
    expect(calories(d)).toBeUndefined();
    expect(d.holds.find((h) => h.kind === 'calories')!.reason.en).toContain(
      'your period may be moving your weight',
    );
    const fast = Array.from({ length: 6 }, (_, w) =>
      week(w, { meanKcal: 1700, meanWeightKg: 62 - 0.9 * w }),
    );
    expect(
      calories(decideWeek(brainInput(fast, { cycle: { noCut: null, periodNear: true } }))),
    ).toMatchObject({
      cause: 'pace',
    });
  });
});

describe('cycle safety for a week', () => {
  const next = '2026-12-14';
  const ctx = [ctxRow(regular)];

  it('a period logged as starting in the week read (or 3 days before it) holds a cut', () => {
    expect(cycleSafety([day('2026-12-09', { periodStart: true })], ctx, next).periodNear).toBe(
      true,
    );
    expect(cycleSafety([day('2026-12-04', { periodStart: true })], ctx, next).periodNear).toBe(
      true,
    );
    expect(
      cycleSafety(
        [day('2026-11-20', { periodStart: true }), day('2026-11-24', { periodEnd: true })],
        [ctxRow({ context: 'regular' })],
        next,
      ).periodNear,
    ).toBe(false);
  });

  it('a period expected in the 7 days after it holds a cut too', () => {
    const entries = cycles('2026-08-26', [28, 28, 28]); // next window 2026-12-16
    expect(cycleSafety(entries, ctx, next).periodNear).toBe(true);
  });

  it('nothing when she has not set it up or turned it off; pregnancy only while on', () => {
    const start = [day('2026-12-09', { periodStart: true })];
    expect(cycleSafety(start, [], next)).toEqual({ noCut: null, periodNear: false });
    expect(cycleSafety(start, [ctxRow({ ...regular, off: true })], next).periodNear).toBe(false);
    expect(cycleSafety([], [ctxRow({ context: 'pregnant' })], next).noCut).toBe('pregnant');
  });
});
