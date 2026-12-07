import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Plan "Macrotrophy for women", principles 3 and 6: no phases, hormone talk or fertile window in
 * any copy, and her cycle data never reaches the AI, Community, groups, boards or share cards.
 */
const root = join(__dirname, '..', '..');
const files = (dir: string) =>
  readdirSync(join(root, dir))
    .filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts'))
    .map((f) => join(root, dir, f));

const BANNED = [
  /luteal/i,
  /follicular/i,
  /ovulat/i,
  /fertil/i,
  /oestrogen|estrogen/i,
  /progesterone/i,
  /cycle sync/i,
  /—/, // no em dashes
];

describe('cycle and health copy', () => {
  it('never talks about phases, hormones or fertility, and has no em dashes', () => {
    for (const f of [...files('features/cycle'), ...files('domain/cycle')]) {
      const text = readFileSync(f, 'utf8');
      for (const word of BANNED) expect(text, `${f} ${word}`).not.toMatch(word);
    }
  });

  it('cycle data never reaches the AI brief, memory, Community, groups or share cards', () => {
    const watched = [
      ...files('features/coach'),
      ...files('features/community'),
      ...files('features/groups'),
      ...files('features/share'),
      ...files('domain/share'),
      ...files('features/report'),
      join(root, 'app', 'forum.ts'),
      join(root, 'app', 'community.ts'),
      join(root, 'app', 'errorReport.ts'),
    ];
    for (const f of watched) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(
        /cycleEntries|healthContext|healthLabs|exerciseTags|useCycle|useHealthData|domain\/cycle/,
      );
    }
  });
});
