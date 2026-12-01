import { describe, expect, it } from 'vitest';
import type { Cause, Change } from './engine';
import { explainChange } from './why';

const base = (cause: Cause) => ({
  id: 'x',
  title: { en: 'Title', hi: 'Title' },
  reason: {
    en: 'Your 7-day average fell 0.9 kg a week.',
    hi: 'Aapka 7 din ka average 0.9 kg gira.',
  },
  cause,
  topic: 'adaptive-plan',
  until: null,
});

const CAUSES: Cause[] = [
  'pace',
  'floor',
  'protein',
  'progress',
  'recovery',
  'personal',
  'stall',
  'deload',
  'event',
  'pain',
  'restore',
];

const CHANGES = (cause: Cause): Change[] => [
  { ...base(cause), kind: 'calories', from: 2200, to: 2400 },
  { ...base(cause), kind: 'calories', from: 2400, to: 2150 },
  { ...base(cause), kind: 'protein', from: 110, to: 140 },
  { ...base(cause), kind: 'sets', muscle: 'chest', from: 10, to: 12 },
  { ...base(cause), kind: 'sets', muscle: 'quads', from: 14, to: 11 },
  { ...base(cause), kind: 'deload', share: 0.4 },
  { ...base(cause), kind: 'swap', fromExerciseId: 'a', toExerciseId: 'b' },
  { ...base(cause), kind: 'session', minutes: 45 },
  { ...base(cause), kind: 'restore', temporaryId: 't' },
];

describe('Why a change is proposed', () => {
  it('shows the engine reason unchanged as what it saw, for every kind and cause', () => {
    for (const cause of CAUSES)
      for (const c of CHANGES(cause)) {
        const w = explainChange(c);
        expect(w.saw).toBe(c.reason);
        expect(w.does.en.length).toBeGreaterThan(20);
        expect(w.does.hi.length).toBeGreaterThan(20);
        expect(w.steps.length).toBeGreaterThan(0);
        for (const s of [w.does, ...w.steps]) {
          expect(s.en).not.toMatch(/—/);
          expect(s.hi).not.toMatch(/—/);
        }
      }
  });

  it('states the change with its own numbers, in the right direction', () => {
    const [up, down, protein, more, fewer, deload, , session] = CHANGES('pace');
    expect(explainChange(up!).does.en).toBe(
      'Your daily calorie target goes up by 200 kcal, from 2,200 to 2,400.',
    );
    expect(explainChange(down!).does.en).toBe(
      'Your daily calorie target goes down by 250 kcal, from 2,400 to 2,150.',
    );
    expect(explainChange(protein!).does.en).toContain('110 g to 140 g');
    expect(explainChange(more!).does.en).toMatch(/^Chest gets 2 more hard sets/);
    expect(explainChange(fewer!).does.en).toMatch(/gets 3 fewer hard sets/);
    expect(explainChange(deload!).does.en).toContain('40% fewer sets');
    expect(explainChange(session!).does.en).toContain('45 minutes');
  });

  it('never invents a number in the steps: only the change and its reason carry numbers', () => {
    for (const cause of CAUSES) {
      const w = explainChange(CHANGES(cause)[0]!);
      for (const s of w.steps) expect(s.en).not.toMatch(/\d+ ?kcal|\d+ ?kg/);
    }
  });

  it('sends pain beyond a week to a professional', () => {
    const w = explainChange(CHANGES('pain')[6]!);
    expect(w.steps.map((s) => s.en).join(' ')).toMatch(/doctor or physiotherapist/);
  });
});
