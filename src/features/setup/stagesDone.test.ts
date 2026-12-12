import { stagesDone } from './stagesDone';
import { buildStages } from './stages';

describe('stagesDone', () => {
  it('ticks each of six stages as the count passes its share, never early', () => {
    expect(stagesDone(0, 6)).toBe(0);
    expect(stagesDone(16, 6)).toBe(0);
    expect(stagesDone(17, 6)).toBe(1);
    expect(stagesDone(50, 6)).toBe(3);
    expect(stagesDone(99, 6)).toBe(5);
    expect(stagesDone(100, 6)).toBe(6);
    expect(stagesDone(100, 0)).toBe(0);
  });
});

describe('buildStages', () => {
  it('shows only values that are known', () => {
    const stages = buildStages({
      goal: 'fat_loss',
      trainingDays: 4,
      sessionMinutes: 60,
      equipment: 'full_gym',
      kcal: 2150,
      proteinG: 140,
      dietType: 'veg',
    });
    expect(stages.map((s) => s.detail)).toEqual([
      'Goal: lose fat',
      '4 days a week · 60 min a session',
      'Full gym',
      '2,150 kcal · 140 g protein',
      'Vegetarian',
      null,
    ]);
    const unknown = buildStages({
      goal: 'strength',
      trainingDays: null,
      sessionMinutes: null,
      equipment: null,
      kcal: null,
      proteinG: null,
      dietType: null,
    });
    expect(unknown.slice(1).every((s) => s.detail === null)).toBe(true);
  });
});
