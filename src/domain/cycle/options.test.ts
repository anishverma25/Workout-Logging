import { describe, expect, it } from 'vitest';
import {
  changesFor,
  isUrgent,
  offersFor,
  plannedWorkingSets,
  swapTable,
  type PlanExercise,
  type SwapTarget,
} from './options';

const ids = (o: { option: string }[]) => o.map((x) => x.option);

describe('the options she is offered (8.2)', () => {
  it('matches what she ticked, with Keep my plan always there', () => {
    expect(ids(offersFor({ level: 'mild', symptoms: ['tiredness'], heavyFlow: false }))).toEqual([
      'shorter',
      'keep',
    ]);
    expect(ids(offersFor({ level: 'mild', symptoms: ['headache'], heavyFlow: false }))).toEqual([
      'lighter',
      'keep',
    ]);
    expect(ids(offersFor({ level: 'mild', symptoms: ['cramps'], heavyFlow: false }))).toEqual([
      'gentler',
      'keep',
    ]);
    expect(ids(offersFor({ level: 'strong', symptoms: ['cramps'], heavyFlow: false }))).toEqual([
      'gentler',
      'movement',
      'keep',
    ]);
    // Bloating and heavy flow put Keep my plan first.
    expect(ids(offersFor({ level: 'mild', symptoms: ['bloating'], heavyFlow: false }))[0]).toBe(
      'keep',
    );
    expect(ids(offersFor({ level: 'mild', symptoms: [], heavyFlow: true }))).toEqual([
      'keep',
      'shorter',
    ]);
    // Nothing specific: the two gentlest choices and keep.
    expect(ids(offersFor({ level: 'mild', symptoms: [], heavyFlow: false }))).toEqual([
      'shorter',
      'lighter',
      'keep',
    ]);
  });

  it('puts her past choice first', () => {
    const o = offersFor({ level: 'strong', symptoms: ['cramps'], heavyFlow: false }, 'movement');
    expect(ids(o)[0]).toBe('movement');
    expect(ids(o)).toContain('keep');
  });

  it('heavy flow with dizziness or breathlessness offers nothing: it is urgent', () => {
    expect(isUrgent({ symptoms: ['dizziness'], heavyFlow: true })).toBe(true);
    expect(isUrgent({ symptoms: ['dizziness'], heavyFlow: false })).toBe(false);
    expect(offersFor({ level: 'strong', symptoms: ['breathlessness'], heavyFlow: true })).toEqual(
      [],
    );
  });

  it('every option says why, without promising a treatment', () => {
    for (const o of offersFor({
      level: 'strong',
      symptoms: ['cramps', 'tiredness', 'headache', 'bloating'],
      heavyFlow: true,
    }))
      expect(o.why).not.toMatch(/cure|treat|heal|hormon/i);
  });
});

/** A workout: squat (2 done of 4), bench, rows (not started), curls (3 open). */
const workout: PlanExercise[] = [
  {
    workoutExerciseId: 'we1',
    exerciseId: 'ex-squat',
    key: 'back-squat',
    name: 'Back squat',
    order: 0,
    rir: 2,
    sets: [
      { id: 's1', order: 0, done: true, working: true },
      { id: 's2', order: 1, done: true, working: true },
      { id: 's3', order: 2, done: false, working: true },
      { id: 's4', order: 3, done: false, working: true },
    ],
  },
  {
    workoutExerciseId: 'we2',
    exerciseId: 'ex-bench',
    key: 'barbell-bench-press',
    name: 'Bench press',
    order: 1,
    rir: null,
    sets: [
      { id: 'b1', order: 0, done: false, working: false },
      { id: 'b2', order: 1, done: false, working: true },
      { id: 'b3', order: 2, done: false, working: true },
    ],
  },
  {
    workoutExerciseId: 'we3',
    exerciseId: 'ex-row',
    key: 'barbell-row',
    name: 'Barbell row',
    order: 2,
    rir: 1,
    sets: [
      { id: 'r1', order: 0, done: false, working: true },
      { id: 'r2', order: 1, done: false, working: true },
      { id: 'r3', order: 2, done: false, working: true },
    ],
  },
  {
    workoutExerciseId: 'we4',
    exerciseId: 'ex-curl',
    key: 'barbell-curl',
    name: 'Barbell curl',
    order: 3,
    rir: 5,
    sets: [
      { id: 'c1', order: 0, done: true, working: true },
      { id: 'c2', order: 1, done: false, working: true },
    ],
  },
];

const lib: Record<string, SwapTarget> = {
  'chest-supported-row': {
    key: 'chest-supported-row',
    exerciseId: 'ex-csr',
    name: 'Chest-supported row',
    fits: true,
  },
  'leg-press': { key: 'leg-press', exerciseId: 'ex-lp', name: 'Leg press', fits: true },
  'seated-cable-row': {
    key: 'seated-cable-row',
    exerciseId: 'ex-scr',
    name: 'Seated cable row',
    fits: false,
  },
};
const targets = (k: string) => lib[k] ?? null;

describe('exactly what each option changes', () => {
  it('Shorter drops the last open set of each accessory, never the main two lifts or the last set', () => {
    const c = changesFor(['shorter'], workout, [], targets);
    expect(c.removeSets.map((r) => r.setId)).toEqual(['r3', 'c2']);
    expect(plannedWorkingSets(workout, c)).toBe(4 + 2 + 3 + 2 - 2);
  });

  it('Shorter never removes an exercise down to nothing', () => {
    const one: PlanExercise[] = [
      workout[0]!,
      workout[1]!,
      { ...workout[2]!, sets: [{ id: 'x', order: 0, done: false, working: true }] },
    ];
    expect(changesFor(['shorter'], one, [], targets).removeSets).toEqual([]);
  });

  it('Lighter adds one rep in reserve to every exercise with sets left, up to 5', () => {
    const c = changesFor(['lighter'], workout, [], targets);
    expect(c.rir).toEqual([
      { workoutExerciseId: 'we1', name: 'Back squat', from: 2, to: 3 },
      { workoutExerciseId: 'we2', name: 'Bench press', from: null, to: 3 },
      { workoutExerciseId: 'we3', name: 'Barbell row', from: 1, to: 2 },
    ]);
  });

  it('Gentler swaps only exercises not started, to a version that fits her equipment', () => {
    const c = changesFor(['gentler'], workout, ['cramps'], targets);
    // The squat has sets done, so it stays; the row is swapped.
    expect(c.swaps).toEqual([
      {
        workoutExerciseId: 'we3',
        fromExerciseId: 'ex-row',
        fromName: 'Barbell row',
        toExerciseId: 'ex-csr',
        toName: 'Chest-supported row',
      },
    ]);
    // For bloating the row goes to a seated cable row, which does not fit her equipment here.
    expect(changesFor(['gentler'], workout, ['bloating'], targets).swaps).toEqual([]);
  });

  it('never swaps to an exercise already in the workout', () => {
    const withCsr = [
      ...workout,
      {
        ...workout[2]!,
        workoutExerciseId: 'we5',
        exerciseId: 'ex-csr',
        key: 'chest-supported-row',
        order: 4,
      },
    ];
    expect(changesFor(['gentler'], withCsr, ['back_pain'], targets).swaps).toEqual([]);
  });

  it('Keep my plan changes nothing; options combine', () => {
    const keep = changesFor(['keep'], workout, ['cramps'], targets);
    expect(keep).toEqual({ removeSets: [], rir: [], swaps: [] });
    const both = changesFor(['shorter', 'lighter'], workout, [], targets);
    expect(both.removeSets.length).toBe(2);
    expect(both.rir.length).toBe(3);
  });

  it('the swap tables follow what she ticked', () => {
    expect(swapTable(['cramps'])['deadlift']).toBe('hip-thrust');
    expect(swapTable(['bloating'])['lying-leg-curl']).toBe('seated-leg-curl');
    expect(swapTable(['headache'])).toEqual({});
  });
});
