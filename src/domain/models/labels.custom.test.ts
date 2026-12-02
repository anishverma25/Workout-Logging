import { exerciseMeta, primaryMuscleLabel, secondaryMuscleLabels } from './labels';

/** Own exercises show the muscles the person chose, not the 12-group fields older versions read. */
const base = {
  id: 'own-1',
  primaryMuscle: 'back' as const,
  secondaryMuscles: ['biceps' as const],
  equipment: 'barbell' as const,
};

describe('muscle labels for own exercises', () => {
  it('uses the chosen groups', () => {
    const e = { ...base, primaryGroup: 'traps', secondaryGroups: ['forearms', 'traps'] };
    expect(primaryMuscleLabel(e)).toBe('Traps');
    expect(secondaryMuscleLabels(e)).toEqual(['Forearms']);
    expect(exerciseMeta(e)).toBe('Traps · Barbell');
  });

  it('falls back to the stored groups for exercises made before December', () => {
    expect(primaryMuscleLabel(base)).toBe('Back');
    expect(secondaryMuscleLabels(base)).toEqual(['Biceps']);
    expect(exerciseMeta({ ...base, primaryGroup: null, secondaryGroups: null })).toBe(
      'Back · Barbell',
    );
  });

  it('ignores a group this version does not know', () => {
    expect(primaryMuscleLabel({ ...base, primaryGroup: 'wings' })).toBe('Back');
  });
});
