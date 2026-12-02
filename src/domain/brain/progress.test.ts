import { describe, expect, it } from 'vitest';
import { learningProgress, type ReadWeek } from './progress';

const week = (weekStart: string, sessions = 1, foodDays = 0): ReadWeek => ({
  weekStart,
  sessions,
  foodDays,
});
// Mondays from 2 Nov 2026.
const MONDAYS = [
  '2026-11-02',
  '2026-11-09',
  '2026-11-16',
  '2026-11-23',
  '2026-11-30',
  '2026-12-07',
  '2026-12-14',
];

describe('learning progress (the ring)', () => {
  it('fills day by day inside a logged week, not a sixth at once', () => {
    const mon = learningProgress([week(MONDAYS[0]!)], '2026-11-02');
    const thu = learningProgress([week(MONDAYS[0]!)], '2026-11-05');
    expect(mon.progress).toBeCloseTo(1 / 7 / 6);
    expect(thu.progress).toBeCloseTo(4 / 7 / 6);
    expect(thu.week).toBe(1);
    expect(thu.learned).toBe(false);
  });

  it('a week that does not count yet adds nothing', () => {
    const p = learningProgress([week(MONDAYS[0]!, 0, 2)], '2026-11-05');
    expect(p.progress).toBe(0);
    expect(p.read).toBe(0);
  });

  it('three food days count a week, like a workout', () => {
    expect(learningProgress([week(MONDAYS[0]!, 0, 3)], '2026-11-03').read).toBe(1);
  });

  it('says it knows you only when the sixth logged week has ended', () => {
    const six = MONDAYS.slice(0, 6).map((m) => week(m));
    const lastDay = learningProgress(six, '2026-12-13');
    expect(lastDay.learned).toBe(false);
    expect(lastDay.progress).toBeCloseTo(1);
    expect(lastDay.daysLeft).toBe(0);
    const after = learningProgress(six, '2026-12-14');
    expect(after.learned).toBe(true);
    expect(after.progress).toBe(1);
    expect(after.week).toBe(6);
  });

  it('skipped weeks do not count, and the days left assume every week from now is logged', () => {
    const p = learningProgress(
      [week(MONDAYS[0]!), week(MONDAYS[1]!, 0, 0), week(MONDAYS[2]!)],
      '2026-11-18',
    );
    expect(p.completed).toBe(1);
    expect(p.week).toBe(2);
    expect(p.progress).toBeCloseTo((1 + 3 / 7) / 6);
    expect(p.daysLeft).toBe(Math.round((6 - 1 - 3 / 7) * 7));
  });

  it('keeps counting weeks read after learning', () => {
    const seven = MONDAYS.map((m) => week(m));
    expect(learningProgress(seven, '2026-12-16').read).toBe(7);
  });
});
