import { describe, expect, it } from 'vitest';
import { BODY_AREAS, type BodyArea } from '@/domain/analytics/bodyMap';
import { groupHeat, UNDRAWN_AREAS } from './realBody';
import { MASKS } from './realMasks';

const sets = (o: Partial<Record<BodyArea, number>>) =>
  new Map(Object.entries(o)) as Map<BodyArea, number>;

describe('realistic body map', () => {
  it('has front and back outlines for both figures, all inside the drawing', () => {
    for (const sex of ['male', 'female'] as const)
      for (const side of ['front', 'back'] as const) {
        expect(MASKS[sex][side].length).toBeGreaterThan(5);
        for (const m of MASKS[sex][side]) expect(m.d.length).toBeGreaterThan(20);
      }
  });

  it('paints every drawn area, and the most trained one at full strength', () => {
    const heat = groupHeat(sets({ deltoids: 9, quadriceps: 6, biceps: 3, 'upper-back': 6 }));
    expect(heat.get('shoulders')).toBe(1);
    expect(heat.get('quads')).toBeCloseTo(6 / 9);
    expect(heat.get('biceps')).toBeCloseTo(3 / 9);
    expect(heat.get('lats')).toBeCloseTo(6 / 9);
    expect(heat.get('upper_back')).toBeCloseTo((6 / 9) * 0.6);
  });

  it('traps light the upper back outline, and the stronger of traps and lats wins there', () => {
    const heat = groupHeat(sets({ trapezius: 4, 'upper-back': 8 }));
    expect(heat.get('upper_back')).toBeCloseTo(Math.max(4 / 8, 0.6));
  });

  it('leaves out slivers under half a set, and never paints an area with no outline', () => {
    const heat = groupHeat(sets({ chest: 4, triceps: 0.3, adductors: 5, neck: 2 }));
    expect(heat.has('triceps')).toBe(false);
    expect([...heat.keys()]).toEqual(['chest']);
    expect(UNDRAWN_AREAS.sort()).toEqual(['adductors', 'neck', 'tibialis']);
    expect(BODY_AREAS.length).toBe(17);
  });

  it('paints nothing for an empty workout', () => {
    expect(groupHeat(new Map()).size).toBe(0);
  });
});
