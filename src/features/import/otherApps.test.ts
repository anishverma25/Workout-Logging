import { IMPORT_APPS, importAppFromParam, importLink } from './otherApps';

describe('the apps we import from', () => {
  it('lists Hevy and Strong first, then the others, each once', () => {
    const keys = IMPORT_APPS.map((a) => a.key);
    expect(keys.slice(0, 2)).toEqual(['hevy', 'strong']);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain('lyfta');
    expect(keys.at(-1)).toBe('other');
  });

  it('reads the app from a link, and ignores anything else', () => {
    expect(importAppFromParam('hevy')).toEqual({ source: 'hevy' });
    expect(importAppFromParam('fitnotes')).toEqual({ source: 'other', otherApp: 'fitnotes' });
    expect(importAppFromParam('sheet')).toEqual({ source: 'other', otherApp: 'sheet' });
    expect(importAppFromParam('myspace')).toBeNull();
    expect(importAppFromParam(null)).toBeNull();
  });

  it('builds a link that keeps where to go next', () => {
    const link = importLink('/setup?next=%2F', { app: 'jefit', welcome: true });
    const q = new URL(link, 'https://x.test').searchParams;
    expect(q.get('app')).toBe('jefit');
    expect(q.get('welcome')).toBe('1');
    expect(q.get('next')).toBe('/setup?next=%2F');
  });
});
