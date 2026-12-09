import { describe, expect, it } from 'vitest';
import type { CycleDayData } from '../models/schemas';
import { answerFor, headsUpAnswers, headsUpToday } from './headsUp';

const a = (choice: string, extra: object = {}) =>
  ({
    headsUp: {
      date: '2026-12-14',
      choice,
      routineDayId: 'r1',
      routineDayName: 'Legs',
      moveTo: '2026-12-16',
      ...extra,
    },
  }) as unknown as CycleDayData;

describe('heads-up answers', () => {
  it('read only well-formed answers', () => {
    const days = new Map<string, CycleDayData>([
      ['2026-12-12', a('move')],
      ['2026-12-11', { headsUp: { date: 1 } } as unknown as CycleDayData],
      ['2026-12-10', { overall: 'mild' }],
    ]);
    expect(headsUpAnswers(days)).toHaveLength(1);
    expect(
      answerFor(headsUpAnswers(days), {
        date: '2026-12-14',
        hardDay: 0,
        routineDayId: 'r1',
        routineDayName: 'Legs',
        moveTo: null,
      }),
    ).toMatchObject({ choice: 'move' });
  });

  it('a move shows on both days; lighter shows on the day; keep shows nothing', () => {
    const move = headsUpAnswers(new Map([['x', a('move')]]));
    expect(headsUpToday(move, '2026-12-14')).toEqual({
      kind: 'moved_away',
      name: 'Legs',
      to: '2026-12-16',
    });
    expect(headsUpToday(move, '2026-12-16')).toEqual({
      kind: 'moved_here',
      name: 'Legs',
      routineDayId: 'r1',
    });
    expect(headsUpToday(move, '2026-12-15')).toBeNull();
    const lighter = headsUpAnswers(new Map([['x', a('lighter')]]));
    expect(headsUpToday(lighter, '2026-12-14')).toEqual({ kind: 'lighter', name: 'Legs' });
    expect(headsUpToday(headsUpAnswers(new Map([['x', a('keep')]])), '2026-12-14')).toBeNull();
  });
});
