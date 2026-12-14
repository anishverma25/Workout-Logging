import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Macs (and Windows) do not tell `Name.tsx` from `name.ts`: an import of `./Name` can open the
 * wrong one, and the build breaks there while it passes on Linux (December 2026: proFindings.ts
 * beside ProFindings.tsx, templateCover.ts beside TemplateCover.tsx). No two files may share a
 * name that differs only by letter case, or by case and a code extension.
 */
const ROOT = new URL('..', import.meta.url).pathname;
const DIRS = ['src', 'tests', 'scripts', 'build', 'supabase', 'functions', 'public'];
const CODE = /\.(tsx?|jsx?|mjs|cjs)$/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [relative(ROOT, path)];
  });
}

describe('file names', () => {
  it('never differ only by letter case', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const dir of DIRS)
      for (const file of walk(join(ROOT, dir))) {
        const key = file.toLowerCase().replace(CODE, '');
        const other = seen.get(key);
        if (other && other !== file) clashes.push(`${other} and ${file}`);
        seen.set(key, file);
      }
    expect(clashes).toEqual([]);
  });
});
