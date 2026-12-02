import type { Exercise } from '@/domain/models/schemas';
import { exerciseNameKey, shareGroups, shareableExercises } from './sharing';

const ex = (over: Partial<Exercise>): Exercise => ({
  id: over.id ?? 'x',
  name: 'Zercher carry',
  primaryMuscle: 'back',
  secondaryMuscles: ['biceps'],
  equipment: 'barbell',
  category: 'compound',
  trackingType: 'weight_reps',
  loadMode: 'total',
  instructions: null,
  isCustom: true,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  deletedAt: null,
  origin: 'user',
  ...over,
});

describe('sharing existing own exercises', () => {
  it('compares names the way the server does', () => {
    expect(exerciseNameKey('Cable Y-Raise')).toBe(exerciseNameKey('cable y raise'));
  });

  it('an exercise made before December gets the groups the app already shows', () => {
    expect(
      shareGroups(ex({ primaryMuscle: 'chest', secondaryMuscles: ['triceps', 'chest'] })),
    ).toEqual({
      primaryGroup: 'pecs',
      secondaryGroups: ['triceps'],
    });
  });

  it('an exercise with detailed groups keeps them', () => {
    expect(
      shareGroups(ex({ primaryGroup: 'traps', secondaryGroups: ['forearms', 'traps', 'cardio'] })),
    ).toEqual({ primaryGroup: 'traps', secondaryGroups: ['forearms'] });
  });

  it('lists only own exercises the library does not have, by name', () => {
    const list = shareableExercises(
      [
        ex({ id: 'a', name: 'Zercher carry' }),
        ex({ id: 'b', name: 'Cable Y-Raise' }),
        ex({ id: 'c', name: 'Old one', deletedAt: '2026-11-01T00:00:00.000Z' }),
        ex({ id: 'd', name: 'Taken from the library' }),
        ex({ id: 'e', name: 'Bench press', isCustom: false, origin: 'system' }),
        ex({ id: 'f', name: 'Arm circles' }),
      ],
      ['cable y raise'],
      (id) => id === 'd',
    );
    expect(list.map((e) => e.id)).toEqual(['f', 'a']);
  });
});
