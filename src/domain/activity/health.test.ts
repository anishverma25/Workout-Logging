import { describe, expect, it } from 'vitest';
import type { ActivityLog, BodyWeightEntry } from '@/domain/models/schemas';
import {
  HEALTH_WEIGHT_NOTE,
  healthBurn,
  healthHasDay,
  healthWeightsToAdd,
  overlapShare,
  type HealthDay,
  type OwnWorkout,
} from './health';

const DATE = '2026-12-15';
const at = (h: number, m = 0) => new Date(2026, 11, 15, h, m).toISOString();

const own = (id: string, from: number, to: number, kcal: number, estimated = true): OwnWorkout => ({
  id,
  startedAt: at(from),
  endedAt: at(to),
  kcal,
  estimated,
});

const log = (kind: 'cardio' | 'steps', kcal: number, extra: Partial<ActivityLog> = {}) =>
  ({
    id: `${kind}-${kcal}`,
    date: DATE,
    kind,
    kcal,
    kcalSource: 'estimated',
    deletedAt: null,
    steps: kind === 'steps' ? 5000 : null,
    ...extra,
  }) as unknown as ActivityLog;

const day = (activeKcal: number | null, workouts: HealthDay['workouts'] = [], steps = 8214) => ({
  date: DATE,
  steps,
  activeKcal,
  workouts,
});

describe('calories with Apple Health', () => {
  it('adds our workout to Health when no watch recorded it', () => {
    const b = healthBurn({ logs: [], date: DATE, own: [own('w', 18, 19, 220)], health: day(410) });
    expect(b).toMatchObject({ healthKcal: 410, workoutKcal: 220, coveredWorkouts: 0, total: 630 });
    expect(b.estimated).toBe(true);
    expect(b.steps).toBe(8214);
  });

  it('counts a workout once when the watch recorded the same session', () => {
    const watch = {
      start: at(18, 5),
      end: at(19, 10),
      kcal: 300,
      type: 'traditionalStrengthTraining',
    };
    const b = healthBurn({
      logs: [],
      date: DATE,
      own: [own('w', 18, 19, 220), own('w2', 7, 8, 150)],
      health: day(700, [watch]),
    });
    expect(b.coveredWorkouts).toBe(1);
    expect(b.workoutKcal).toBe(150);
    expect(b.total).toBe(850);
  });

  it('a short overlap is not the same session', () => {
    const walk = { start: at(18, 50), end: at(19, 30), kcal: 90, type: 'walking' };
    expect(overlapShare({ startedAt: at(18), endedAt: at(19) }, walk)).toBeCloseTo(10 / 60);
    const b = healthBurn({
      logs: [],
      date: DATE,
      own: [own('w', 18, 19, 220)],
      health: day(500, [walk]),
    });
    expect(b.coveredWorkouts).toBe(0);
    expect(b.total).toBe(720);
  });

  it('leaves typed cardio and steps out, and says how much', () => {
    const b = healthBurn({
      logs: [
        log('cardio', 180),
        log('steps', 200),
        log('steps', 999, { deletedAt: 'x', id: 'gone' } as Partial<ActivityLog>),
        log('cardio', 50, { date: '2026-12-14' } as Partial<ActivityLog>),
      ],
      date: DATE,
      own: [],
      health: day(400),
    });
    expect(b.leftOutKcal).toBe(380);
    expect(b.total).toBe(400);
    expect(b.estimated).toBe(false);
  });

  it('only uses Health for a day it actually has', () => {
    expect(healthHasDay(null)).toBe(false);
    expect(healthHasDay({ date: DATE, steps: 0, activeKcal: 0, workouts: [] })).toBe(false);
    expect(healthHasDay({ date: DATE, steps: null, activeKcal: 12, workouts: [] })).toBe(true);
    expect(healthHasDay({ date: DATE, steps: 300, activeKcal: null, workouts: [] })).toBe(true);
  });
});

describe('weight from Apple Health', () => {
  const now = new Date(2026, 11, 15, 12);
  const weigh = (id: string, date: string, kg: number, deleted = false): BodyWeightEntry =>
    ({
      id,
      measuredAt: new Date(`${date}T08:00:00`).toISOString(),
      weightKg: kg,
      enteredUnit: 'kg',
      note: null,
      deletedAt: deleted ? 'x' : null,
    }) as unknown as BodyWeightEntry;
  const sample = (id: string, date: string, hour: number, kg: number) => ({
    id,
    kg,
    at: new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`).toISOString(),
  });
  const idFor = (s: { id: string }) => `id-${s.id}`;

  it('fills only days with no weigh-in, one a day (the latest), within 30 days', () => {
    const add = healthWeightsToAdd({
      samples: [
        sample('a', '2026-12-14', 7, 80.4),
        sample('b', '2026-12-14', 21, 81.0),
        sample('c', '2026-12-13', 7, 80.1),
        sample('old', '2026-10-01', 7, 85),
        sample('silly', '2026-12-12', 7, 4),
      ],
      existing: [weigh('typed', '2026-12-13', 79.9)],
      importedIds: new Set(),
      idFor,
      now,
    });
    expect(add.map((a) => [a.date, a.sample.kg])).toEqual([['2026-12-14', 81.0]]);
  });

  it('never adds one twice, even after the person deleted it', () => {
    const add = healthWeightsToAdd({
      samples: [sample('a', '2026-12-14', 7, 80.4)],
      existing: [weigh('id-a', '2026-12-14', 80.4, true)],
      importedIds: new Set(['id-a']),
      idFor,
      now,
    });
    expect(add).toEqual([]);
  });

  it('marks imports so they can be told apart', () => {
    expect(HEALTH_WEIGHT_NOTE).toBe('From Apple Health');
  });
});
