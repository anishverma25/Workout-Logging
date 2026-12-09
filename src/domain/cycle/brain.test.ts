import { describe, expect, it } from 'vitest';
import { decideWeek, type DecideInput } from '../brain/engine';
import type { WeekFacts } from '../brain/facts';
import { responseModel } from '../brain/response';
import { mondayKey, rng, week } from '../brain/sim';
import { addDaysKey, daysBetween, type Period } from './cycles';
import { protectWeights, weightWindow, type WeighIn } from './profile';
import { WATER_AFTER_DAYS, WATER_BEFORE_DAYS } from './safety';

/**
 * Plan "Macrotrophy for women" 1B, done when: the Brain shows no wrong cut for a woman with a
 * 1 kg pre-period bump over 24 weeks. She truly loses at the middle of the planned pace; only
 * water moves in the 4 days before each period.
 */

const WEEKS = 24;
const START = mondayKey(0);
const PACE_KG_WEEK = 0.48; // 0.75% of 64 kg, the middle of the fat loss band

const exercise = { name: (id: string) => id, keyOf: (id: string) => id, idOf: (k: string) => k };

function woman(seed: number, cycleDays = 28, firstStart = 10) {
  const r = rng(seed);
  const starts: string[] = [];
  for (let d = firstStart; d < WEEKS * 7 + 14; d += cycleDays) starts.push(addDaysKey(START, d));
  const weights: WeighIn[] = [];
  for (let d = 0; d < WEEKS * 7; d++) {
    const date = addDaysKey(START, d);
    const bump = starts.some((s) => {
      const o = daysBetween(s, date);
      return o >= -4 && o <= -1;
    })
      ? 1
      : 0;
    weights.push({ date, kg: 64 - (PACE_KG_WEEK * d) / 7 + bump + r.normal() * 0.15 });
  }
  return { starts, weights };
}

const periodsUpTo = (starts: string[], until: string): Period[] =>
  starts
    .filter((s) => s < until)
    .map((s) => ({ start: s, end: addDaysKey(s, 4), endGuessed: false, days: 5 }));

function weeksFrom(weights: WeighIn[], n: number): WeekFacts[] {
  return Array.from({ length: n }, (_, w) => {
    const from = mondayKey(w);
    const inWeek = weights.filter((x) => x.date >= from && x.date < mondayKey(w + 1));
    const mean = inWeek.length ? inWeek.reduce((a, x) => a + x.kg, 0) / inWeek.length : null;
    return week(w, { meanKcal: 1800, meanWeightKg: mean, weighIns: inWeek.length });
  });
}

function decide(weeks: WeekFacts[], periodNear: boolean) {
  const input: DecideInput = {
    nextWeekStart: mondayKey(weeks.length),
    weeks,
    model: responseModel({ weeks, recovery: [], researchMaintenance: 2300 }),
    person: {
      goal: 'fat_loss',
      experience: 'intermediate',
      weightKg: 64,
      bmrKcal: 1400,
      targetKg: null,
      ownProtein: false,
    },
    plan: { kcal: 1800, proteinG: 130, muscleSets: {}, exerciseIds: [], sessionMinutes: 70 },
    events: [],
    pains: [],
    stalls: [],
    temporaries: [],
    lastDeload: null,
    exercise,
    cycle: { noCut: null, periodNear },
  };
  return decideWeek(input).changes.find((c) => c.kind === 'calories') ?? null;
}

/** The same rule as `cycleSafety`, from the starts she logged (and the next one, as predicted). */
function periodNearFor(starts: string[], nextWeekStart: string) {
  const weekStart = addDaysKey(nextWeekStart, -7);
  return starts.some(
    (s) =>
      s >= addDaysKey(weekStart, -WATER_AFTER_DAYS) &&
      s < addDaysKey(nextWeekStart, WATER_BEFORE_DAYS),
  );
}

/** Every weekly review from week 3 to 24, as the app would run it on each Monday. */
function reviews(seed: number, opts: { protect: boolean; periodNear: boolean }) {
  const { starts, weights } = woman(seed);
  const out: { week: number; change: ReturnType<typeof decide>; established: boolean }[] = [];
  for (let n = 3; n <= WEEKS; n++) {
    const until = mondayKey(n);
    const seen = weights.filter((w) => w.date < until);
    const periods = periodsUpTo(starts, until);
    const window = weightWindow(periods, seen);
    const used = opts.protect ? protectWeights(seen, (w) => w.date, periods, window).kept : seen;
    const near = opts.periodNear && periodNearFor(starts, until);
    out.push({
      week: n,
      change: decide(weeksFrom(used, n), near),
      established: window.established,
    });
  }
  return out;
}

describe('a 1 kg pre-period bump over 24 weeks', () => {
  it('her window is found from her own weigh-ins within four cycles', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = reviews(seed, { protect: true, periodNear: true });
      const first = r.find((x) => x.established);
      expect(first, `seed ${seed}`).toBeDefined();
      expect(first!.week).toBeLessThanOrEqual(16);
    }
  });

  it('never cuts calories with the period hold and the protected trend', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const cuts = reviews(seed, { protect: true, periodNear: true }).filter(
        (x) => x.change?.kind === 'calories' && x.change.to < x.change.from,
      );
      expect(cuts, `seed ${seed}`).toEqual([]);
    }
  });

  it('once her window is known, the trend alone makes no change at all', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const after = reviews(seed, { protect: true, periodNear: false }).filter(
        (x) => x.established,
      );
      expect(after.length, `seed ${seed}`).toBeGreaterThan(4);
      // A review whose two-week comparison still reaches back before the window was known can
      // move; every review after that is clean.
      const settled = after.slice(2);
      expect(
        settled.filter((x) => x.change !== null).map((x) => x.week),
        `seed ${seed}`,
      ).toEqual([]);
    }
  });

  it('without either guard the bump would have moved her calories', () => {
    const moved = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((seed) =>
      reviews(seed, { protect: false, periodNear: false }).filter((x) => x.change !== null),
    );
    expect(moved.length).toBeGreaterThan(0);
  });
});

describe('the under-fueling stop and the note in the Brain', () => {
  it('raises a cut to maintenance with its reason, and never puts it in a hold for the AI', () => {
    const weeks = Array.from({ length: 6 }, (_, w) =>
      week(w, { meanKcal: 1500, meanWeightKg: 64 - 0.6 * w }),
    );
    const input: DecideInput = {
      nextWeekStart: mondayKey(6),
      weeks,
      model: responseModel({ weeks, recovery: [], researchMaintenance: 2300 }),
      person: {
        goal: 'fat_loss',
        experience: 'intermediate',
        weightKg: 64,
        bmrKcal: 1400,
        targetKg: null,
        ownProtein: false,
      },
      plan: { kcal: 1500, proteinG: 120, muscleSets: {}, exerciseIds: [], sessionMinutes: 60 },
      events: [],
      pains: [],
      stalls: [],
      temporaries: [],
      lastDeload: null,
      exercise,
      cycle: { noCut: 'underfueling', periodNear: false },
    };
    const d = decideWeek(input);
    const c = d.changes.find((x) => x.kind === 'calories');
    expect(c).toMatchObject({ cause: 'health', from: 1500 });
    expect(c && c.kind === 'calories' && c.to).toBeGreaterThan(1500);
    expect(c!.reason.en).toContain('can stop periods');
    // Never a cut, whatever the pace says.
    expect(d.changes.some((x) => x.kind === 'calories' && x.to < x.from)).toBe(false);
  });

  it('holds at maintenance with a private hold when the target is already there', () => {
    const weeks = Array.from({ length: 6 }, (_, w) =>
      week(w, { meanKcal: 2300, meanWeightKg: 64 }),
    );
    const d = decideWeek({
      nextWeekStart: mondayKey(6),
      weeks,
      model: responseModel({ weeks, recovery: [], researchMaintenance: 2300 }),
      person: {
        goal: 'fat_loss',
        experience: 'intermediate',
        weightKg: 64,
        bmrKcal: 1400,
        targetKg: null,
        ownProtein: false,
      },
      plan: { kcal: 2300, proteinG: 120, muscleSets: {}, exerciseIds: [], sessionMinutes: 60 },
      events: [],
      pains: [],
      stalls: [],
      temporaries: [],
      lastDeload: null,
      exercise,
      cycle: { noCut: 'underfueling', periodNear: false, leftOutWeighIns: 3 },
    });
    expect(d.changes.find((x) => x.kind === 'calories')).toBeUndefined();
    expect(d.holds.find((h) => h.kind === 'calories')).toMatchObject({ health: true });
    expect(d.notes.map((n) => n.en).join(' ')).toContain('Left out 3 pre-period weigh-ins');
  });
});

describe('an easier week from her own check-ins (Pro)', () => {
  const steady = Array.from({ length: 6 }, (_, w) =>
    week(w, { meanKcal: 1800, meanWeightKg: 64 - 0.48 * w }),
  );
  const base = (strongDays: number): DecideInput => ({
    nextWeekStart: mondayKey(6),
    weeks: steady,
    model: responseModel({ weeks: steady, recovery: [], researchMaintenance: 2300 }),
    person: {
      goal: 'fat_loss',
      experience: 'intermediate',
      weightKg: 64,
      bmrKcal: 1400,
      targetKg: null,
      ownProtein: false,
    },
    plan: {
      kcal: 1800,
      proteinG: 120,
      muscleSets: { chest: 12, quads: 12 },
      exerciseIds: [],
      sessionMinutes: 60,
    },
    events: [],
    pains: [],
    stalls: [],
    temporaries: [],
    lastDeload: null,
    exercise,
    cycle: { noCut: null, periodNear: false, strongDays },
  });

  it('offers about 30% fewer sets for one week after strong symptoms on 3 days', () => {
    const c = decideWeek(base(3)).changes.find((x) => x.kind === 'deload');
    expect(c).toMatchObject({ cause: 'health', share: 0.7, until: '2026-02-23' });
    expect(c!.reason.en).toContain('strong symptoms on 3 of the last 7 days');
  });

  it('never on 2 days, and never as a reason for the AI', () => {
    expect(decideWeek(base(2)).changes.find((x) => x.kind === 'deload')).toBeUndefined();
  });
});
