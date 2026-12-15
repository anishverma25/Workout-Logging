import { describe, expect, it } from 'vitest';
import { SYSTEM_EXERCISES, exerciseIdFor } from '@/data/library/exercises';
import { buildSessions } from '@/domain/analytics/sessions';
import type { FoodLog, ReminderPrefs, RoutineDay, RoutineExercise } from '@/domain/models/schemas';
import { buildData, type SessionSpec } from '@/test/fixtures';
import { toDateKey } from '@/lib/dates';
import {
  ALL_REMINDER_IDS,
  atTime,
  planReminders,
  usualMealTime,
  type PlannedReminder,
  type ReminderInput,
} from './plan';

const meta = { createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z', deletedAt: null, origin: 'user' as const };
let n = 0;
const id = () => `10000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

/** Tuesday 15 December 2026, 10:00 local. */
const NOW = new Date(2026, 11, 15, 10, 0);
const at = (day: number, h = 18, m = 0) => new Date(2026, 11, day, h, m).toISOString();

const PREFS: ReminderPrefs = {
  trainingTime: '18:30',
  workout: true,
  meals: true,
  weekly: true,
  trialEnd: true,
  timezone: 'Asia/Kolkata',
};

function routine(name: string, weekdays: number[], keys: string[]) {
  const day: RoutineDay = { id: id(), ...meta, routineId: id(), name, order: 0, weekdays };
  const slots: RoutineExercise[] = keys.map((k, order) => ({
    id: id(),
    ...meta,
    routineDayId: day.id,
    exerciseId: exerciseIdFor(k),
    order,
    targetSets: 3,
    repMin: 6,
    repMax: 10,
    targetRir: 2,
    restSeconds: 120,
    notes: null,
  }));
  return { days: [day], slots };
}

function food(date: string, meal: FoodLog['meal'], name: string, proteinG: number, hour = 9): FoodLog {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const created = new Date(y, mo - 1, d, hour, 0).toISOString();
  return {
    id: id(),
    ...meta,
    createdAt: created,
    updatedAt: created,
    date,
    meal,
    foodId: name.toLowerCase().replace(/\s+/g, '-'),
    foodName: name,
    amount: 1,
    unit: 'serving',
    size: null,
    grams: 200,
    oilLevel: null,
    kcal: 300,
    proteinG,
    carbsG: 30,
    fatG: 10,
    fibreG: 3,
    libraryVersion: 1,
  } as FoodLog;
}

const dayKey = (day: number) => toDateKey(new Date(2026, 11, day));

function person(over: Partial<ReminderInput> & { specs?: SessionSpec[] } = {}): ReminderInput {
  const { specs = [], ...rest } = over;
  const r = routine('Push', [1, 3, 5], ['barbell-bench-press', 'overhead-press', 'dumbbell-fly']);
  return {
    now: NOW,
    prefs: PREFS,
    name: 'Rohan Mehta',
    goal: 'hypertrophy',
    dietType: 'nonveg',
    days: r.days,
    slots: r.slots,
    exercises: SYSTEM_EXERCISES,
    sessions: buildSessions(buildData(specs)),
    unit: 'kg',
    weekTarget: 3,
    streakWeeks: 0,
    foodLogs: [],
    proteinTargetG: null,
    pro: false,
    trialEndsAt: null,
    trialStartedAt: null,
    ...rest,
  };
}

const bench = (w: number, r: number) => ({ key: 'barbell-bench-press', sets: [{ w, r }] });
const first = (list: PlannedReminder[], kind: PlannedReminder['kind']) =>
  list.find((x) => x.kind === kind)!;

describe('workout reminders', () => {
  it('a beginner hears about their first workout, on their planned day, at their time', () => {
    const list = planReminders(person());
    const w = first(list, 'workout');
    expect(w.scenario).toBe('first-workout');
    expect(toDateKey(w.at)).toBe(dayKey(16)); // Wednesday
    expect(w.at.getHours()).toBe(18);
    expect(w.at.getMinutes()).toBe(30);
    expect(`${w.title} ${w.body}`).toContain('Push');
  });

  it('a record within one rep is named with the real weight and reps', () => {
    const list = planReminders(
      person({
        specs: [
          { at: at(1), exercises: [bench(60, 8)] },
          { at: at(8), exercises: [bench(62.5, 6)] },
          { at: at(14), exercises: [bench(62.5, 8)] },
        ],
      }),
    );
    const w = first(list, 'workout');
    expect(w.scenario).toBe('record-close');
    expect(`${w.title} ${w.body}`).toMatch(/62\.5 kg/);
    expect(`${w.title} ${w.body}`).toMatch(/\b9\b|x 8/);
  });

  it('after a long break the reminder welcomes them back, never scolds', () => {
    const list = planReminders(person({ specs: [{ at: at(3), exercises: [bench(60, 8)] }] }));
    const w = first(list, 'workout');
    expect(w.scenario).toBe('comeback');
    expect(`${w.title} ${w.body}`).not.toMatch(/miss|lazy|skipp|guilt|disappoint/i);
  });

  it('the session that completes the week says so', () => {
    // Monday and Tuesday done, target 3, Wednesday is planned.
    const list = planReminders(
      person({
        specs: [
          { at: at(7), exercises: [bench(50, 8)] },
          { at: at(14), exercises: [bench(55, 8)] },
          { at: at(15, 7), exercises: [bench(50, 8)] },
        ],
      }),
    );
    const w = first(list, 'workout');
    expect(w.scenario).toBe('week-closer');
    expect(`${w.title} ${w.body}`).toMatch(/3/);
  });

  it('no reminder on a day already trained, and none in the past', () => {
    const now = new Date(2026, 11, 16, 9, 0); // Wednesday morning
    const list = planReminders(
      person({ now, specs: [{ at: new Date(2026, 11, 16, 7).toISOString(), exercises: [bench(60, 8)] }] }),
    );
    const workouts = list.filter((x) => x.kind === 'workout');
    expect(workouts.every((x) => toDateKey(x.at) !== dayKey(16))).toBe(true);
    expect(list.every((x) => x.at > now)).toBe(true);
  });

  it('never fires between 10 pm and 7 am', () => {
    expect(atTime(new Date(2026, 11, 16), '23:15').getHours()).toBe(21);
    expect(atTime(new Date(2026, 11, 16), '05:30').getHours()).toBe(7);
    const list = planReminders(person({ prefs: { ...PREFS, trainingTime: '23:30' } }));
    for (const x of list) expect(x.at.getHours() >= 7 && x.at.getHours() < 22).toBe(true);
  });
});

describe('meal reminders', () => {
  const vegBreakfast = [12, 13, 14].map((d) => food(dayKey(d), 'breakfast', 'Poha', 6, 8));

  it('a usual breakfast is named, and the nudge comes after they usually log it', () => {
    const list = planReminders(person({ dietType: 'veg', foodLogs: vegBreakfast, now: new Date(2026, 11, 15, 6, 0) }));
    const b = list.find((x) => x.kind === 'meal' && toDateKey(x.at) === dayKey(15) && x.at.getHours() < 11)!;
    expect(b.scenario).toBe('usual-meal');
    expect(b.body.toLowerCase()).toContain('poha');
    expect(b.at.getHours()).toBe(8);
    expect(b.at.getMinutes()).toBe(30);
  });

  it('dinner points at the protein still to go, from numbers logged today', () => {
    const logs = [food(dayKey(15), 'lunch', 'Dal rice', 40, 13)];
    const list = planReminders(
      person({ foodLogs: logs, proteinTargetG: 120, now: new Date(2026, 11, 15, 15, 0) }),
    );
    const dinner = list.find((x) => x.kind === 'meal' && toDateKey(x.at) === dayKey(15))!;
    expect(['protein-gap', 'food-run']).toContain(dinner.scenario);
    if (dinner.scenario === 'protein-gap') expect(dinner.body).toMatch(/80 g|40 of 120/);
  });

  it('a meal already logged today gets no nudge', () => {
    const logs = [food(dayKey(15), 'lunch', 'Dal rice', 20, 13), food(dayKey(15), 'dinner', 'Roti', 10, 12)];
    const list = planReminders(person({ foodLogs: logs, now: new Date(2026, 11, 15, 12, 30) }));
    expect(list.filter((x) => x.kind === 'meal' && toDateKey(x.at) === dayKey(15))).toHaveLength(0);
  });

  it('at most two meal nudges a day', () => {
    const list = planReminders(person({ foodLogs: vegBreakfast, now: new Date(2026, 11, 15, 6, 0) }));
    for (const d of [15, 16])
      expect(list.filter((x) => x.kind === 'meal' && toDateKey(x.at) === dayKey(d)).length).toBeLessThanOrEqual(2);
  });

  it('usual time falls back to sensible defaults without enough logs', () => {
    expect(usualMealTime([], 'dinner', NOW)).toBe('21:00');
    expect(usualMealTime(vegBreakfast, 'breakfast', NOW)).toBe('08:30');
  });
});

describe('weekly, trial and comeback', () => {
  it('the weekly report goes to Pro members only, Monday morning', () => {
    expect(planReminders(person()).some((x) => x.kind === 'weekly')).toBe(false);
    const w = first(planReminders(person({ pro: true, goal: 'fat_loss' })), 'weekly');
    expect(w.at.getDay()).toBe(1);
    expect(w.at.getHours()).toBe(9);
    expect(w.route).toBe('/report');
  });

  it('the trial note counts what they really did and is calm', () => {
    const t = first(
      planReminders(
        person({
          trialEndsAt: new Date(2026, 11, 20, 12),
          trialStartedAt: new Date(2026, 11, 6, 12),
          specs: [{ at: at(10), exercises: [bench(60, 8)] }, { at: at(14), exercises: [bench(60, 9)] }],
          foodLogs: [food(dayKey(12), 'lunch', 'Dal rice', 20, 13)],
        }),
      ),
      'trial',
    );
    expect(t.body).toContain('2 workouts and 1 meal logged so far');
    expect(t.at.getDate()).toBe(18);
    expect(`${t.title} ${t.body}`).not.toMatch(/hurry|last chance|expire|lose/i);
  });

  it('comeback notes are scheduled only for days with no workout reminder', () => {
    const list = planReminders(person());
    const workoutDays = new Set(list.filter((x) => x.kind === 'workout').map((x) => toDateKey(x.at)));
    for (const c of list.filter((x) => x.kind === 'comeback')) expect(workoutDays.has(toDateKey(c.at))).toBe(false);
  });

  it('nothing is planned without reminder preferences', () => {
    expect(planReminders(person({ prefs: null }))).toEqual([]);
  });
});

describe('every line keeps the house rules', () => {
  const personas: ReminderInput[] = [
    person(),
    person({ specs: [{ at: at(1), exercises: [bench(60, 8)] }, { at: at(8), exercises: [bench(62.5, 6)] }, { at: at(14), exercises: [bench(62.5, 8)] }], streakWeeks: 4, pro: true }),
    person({ specs: [{ at: at(2), exercises: [bench(60, 8)] }], name: null, dietType: 'jain' }),
    person({ unit: 'lb', specs: [{ at: at(13), exercises: [bench(60, 8)] }], goal: 'strength', pro: true, streakWeeks: 2 }),
    person({ dietType: 'egg', foodLogs: [11, 12, 13, 14].map((d) => food(dayKey(d), 'breakfast', 'Boiled eggs', 12, 9)), proteinTargetG: 110, now: new Date(2026, 11, 15, 7, 0) }),
    person({ trialEndsAt: new Date(2026, 11, 22), trialStartedAt: new Date(2026, 11, 8) }),
  ];
  // Every day of four weeks, so every rotation of every scenario is seen.
  const all = personas.flatMap((p) =>
    Array.from({ length: 28 }, (_, i) => planReminders({ ...p, now: new Date(p.now.getTime() + i * 86_400_000) })).flat(),
  );

  it('produces plenty to check', () => {
    expect(new Set(all.map((x) => x.scenario)).size).toBeGreaterThanOrEqual(10);
  });

  it('no em dashes, no emoji, nothing undefined or empty, short enough for a lock screen', () => {
    for (const x of all) {
      const text = `${x.title} ${x.body}`;
      expect(text).not.toMatch(/—|–/);
      expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(text).not.toMatch(/undefined|null|NaN|\{|\}/);
      expect(x.title.length).toBeGreaterThan(0);
      expect(x.title.length).toBeLessThanOrEqual(50);
      expect(x.body.length).toBeLessThanOrEqual(110);
    }
  });

  it('ids are unique per plan and all clearable', () => {
    for (const p of personas) {
      const list = planReminders(p);
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
      for (const x of list) expect(ALL_REMINDER_IDS).toContain(x.id);
      expect(list.length).toBeLessThan(64);
    }
  });

  it('no more than three on any day', () => {
    for (const p of personas) {
      const counts = new Map<string, number>();
      for (const x of planReminders(p)) counts.set(toDateKey(x.at), (counts.get(toDateKey(x.at)) ?? 0) + 1);
      for (const c of counts.values()) expect(c).toBeLessThanOrEqual(3);
    }
  });

  it.runIf(process.env.SAMPLES)('prints samples', () => {
    const seen = new Set<string>();
    for (const x of all) {
      const key = `${x.title}|${x.body}`;
      if (seen.has(key)) continue;
      seen.add(key);
      console.warn(`[${x.kind}/${x.scenario}] ${x.title} || ${x.body}`);
    }
  });
});
