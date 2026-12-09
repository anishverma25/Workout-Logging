import { describe, expect, it } from 'vitest';
import type { Decision } from '@/domain/brain/engine';
import { responseModel } from '@/domain/brain/response';
import { week } from '@/domain/brain/sim';
import type { Brain } from '../brain/useBrain';
import { planLines } from './planBrief';

const weeks = Array.from({ length: 6 }, (_, w) => week(w));
const model = responseModel({ weeks, recovery: [], researchMaintenance: 2300 });
const text = (en: string) => ({ en, hi: en });

function brainWith(decision: Decision): Brain {
  return { model, decision, record: null } as unknown as Brain;
}

const decision: Decision = {
  weekStart: '2026-12-14',
  stage: model.stage,
  maintenance: model.maintenance,
  changes: [
    {
      id: 'calories',
      kind: 'calories',
      from: 1600,
      to: 2100,
      cause: 'health',
      topic: 'cycle-health',
      until: null,
      title: text('Calories 1,600 to 2,100'),
      reason: text('PRIVATE CHANGE'),
    },
    {
      id: 'protein',
      kind: 'protein',
      from: 100,
      to: 120,
      cause: 'pace',
      topic: 'adaptive-plan',
      until: null,
      title: text('Protein 100 to 120 g'),
      reason: text('ordinary change'),
    },
  ],
  holds: [
    { kind: 'calories', reason: text('PRIVATE HOLD'), health: true },
    { kind: 'volume', reason: text('ordinary hold') },
  ],
  warnings: [],
  notes: [text('PRIVATE NOTE')],
};

describe('plan lines for the AI', () => {
  it('never carry a change, hold or note from her health or cycle settings', () => {
    const lines = planLines(brainWith(decision), (id) => id).join('\n');
    expect(lines).not.toMatch(/PRIVATE/);
    expect(lines).toContain('ordinary change');
    expect(lines).toContain('ordinary hold');
  });

  it('say no changes when the only change was a private one', () => {
    const only = { ...decision, changes: decision.changes.slice(0, 1) };
    const lines = planLines(brainWith(only), (id) => id).join('\n');
    expect(lines).toContain('No changes proposed');
    expect(lines).not.toMatch(/PRIVATE/);
  });
});
