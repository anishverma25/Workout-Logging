import { describe, expect, it } from 'vitest';
import { CycleDayData } from '@/domain/models/schemas';
import { capAt, levelOf, levelsOf, overallOf, strongestOf, tapSymptom } from './levels';

describe('symptom levels', () => {
  it('a tap starts at the chosen level, the next switches, the third removes', () => {
    let l = tapSymptom({}, 'headache', 'mild');
    expect(l).toEqual({ headache: 'mild' });
    l = tapSymptom(l, 'headache', 'mild');
    expect(l).toEqual({ headache: 'strong' });
    l = tapSymptom(l, 'headache', 'mild');
    expect(l).toEqual({});
    expect(tapSymptom({}, 'cramps', 'strong')).toEqual({ cramps: 'strong' });
    expect(tapSymptom({ cramps: 'strong' }, 'cramps', 'strong')).toEqual({ cramps: 'mild' });
  });

  it('mixes mild and strong on one day and the overall is the strongest', () => {
    const l = { headache: 'mild', back_pain: 'strong' } as const;
    expect(strongestOf(l)).toBe('strong');
    expect(overallOf('mild', l)).toBe('strong');
    expect(overallOf('strong', { headache: 'mild' })).toBe('strong');
    expect(overallOf('none', l)).toBe('none');
    expect(capAt(l, 'mild')).toEqual({ headache: 'mild', back_pain: 'mild' });
  });

  it('days saved before levels take the day level', () => {
    const old = { overall: 'strong', symptoms: ['cramps'] } as CycleDayData;
    expect(levelOf(old, 'cramps')).toBe('strong');
    expect(levelOf(old, 'headache')).toBeNull();
    const mixed = {
      overall: 'strong',
      symptoms: ['cramps', 'headache'],
      symptomLevels: { headache: 'mild', cramps: 'strong' },
    } as CycleDayData;
    expect(levelsOf(mixed)).toEqual({ cramps: 'strong', headache: 'mild' });
  });

  it('a damaged levels field never breaks the day', () => {
    const r = CycleDayData.safeParse({ symptoms: ['cramps'], symptomLevels: { cramps: 'huge' } });
    expect(r.success).toBe(true);
    expect(r.data?.symptomLevels).toBeUndefined();
    const ok = CycleDayData.parse({ symptoms: ['cramps'], symptomLevels: { cramps: 'mild' } });
    expect(ok.symptomLevels).toEqual({ cramps: 'mild' });
  });
});

describe('levels in the workout options', () => {
  it('mild cramps on a day with strong back pain do not offer light movement', async () => {
    const { offersFor } = await import('./options');
    const base = { symptoms: ['cramps', 'back_pain'] as const, heavyFlow: false };
    const mixed = offersFor({
      ...base,
      symptoms: [...base.symptoms],
      level: 'strong',
      levels: { cramps: 'mild', back_pain: 'strong' },
    });
    expect(mixed.map((o) => o.option)).not.toContain('movement');
    const strong = offersFor({
      ...base,
      symptoms: [...base.symptoms],
      level: 'strong',
      levels: { cramps: 'strong', back_pain: 'mild' },
    });
    expect(strong.map((o) => o.option)).toContain('movement');
  });
});
