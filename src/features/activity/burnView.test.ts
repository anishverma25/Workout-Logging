import { describe, expect, it } from 'vitest';
import type { ActivityLog } from '@/domain/models/schemas';
import { burnView } from './burnView';

const DATE = '2026-12-15';
const logs = [
  {
    id: 'c',
    date: DATE,
    kind: 'cardio',
    kcal: 150,
    kcalSource: 'typed',
    deletedAt: null,
    steps: null,
  },
  {
    id: 's',
    date: DATE,
    kind: 'steps',
    kcal: 200,
    kcalSource: 'estimated',
    deletedAt: null,
    steps: 6000,
  },
] as unknown as ActivityLog[];

describe('the day burned, as shown on Home and Activity', () => {
  it('without Apple Health: weights, cardio and steps from Macrotrophy', () => {
    const v = burnView({ logs, date: DATE, training: null, health: null });
    expect(v.health).toBeNull();
    expect(v.parts.map((p) => [p.label, p.value])).toEqual([
      ['Weights', 0],
      ['Cardio', 150],
      ['Steps', 200],
    ]);
    expect(v.total).toBe(350);
    expect(v.estimated).toBe(true);
  });

  it('with Apple Health: Health plus Macrotrophy workouts, typed movement left out', () => {
    const v = burnView({
      logs,
      date: DATE,
      training: null,
      health: { date: DATE, steps: 9100, activeKcal: 420, workouts: [] },
    });
    expect(v.parts.map((p) => [p.label, p.value])).toEqual([
      ['Apple Health', 420],
      ['Weights', 0],
    ]);
    expect(v.total).toBe(420);
    expect(v.health?.leftOutKcal).toBe(350);
    expect(v.health?.steps).toBe(9100);
  });

  it('an empty Health day falls back to Macrotrophy alone', () => {
    const v = burnView({
      logs,
      date: DATE,
      training: null,
      health: { date: DATE, steps: 0, activeKcal: 0, workouts: [] },
    });
    expect(v.health).toBeNull();
    expect(v.total).toBe(350);
  });
});
