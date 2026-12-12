import {
  clearDraft,
  DRAFT_KEY,
  hasDraftToResume,
  loadDraft,
  newDraft,
  parseDraft,
  saveDraft,
} from './onboardingDraft';
import { assignVariant, bucket } from './onboardingEvents';

/** A small in-memory localStorage (the tests run in Node). */
class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}
const storage = new MemoryStorage();
globalThis.localStorage = storage as unknown as Storage;

beforeEach(() => storage.clear());

describe('onboarding draft', () => {
  it('saves and loads the answers, and resumes only once past Welcome', () => {
    const d = newDraft();
    saveDraft(d);
    expect(hasDraftToResume()).toBe(false);
    d.step = 'body';
    d.answers.goal = 'fat_loss';
    d.answers.motivation = ['event'];
    d.answers.eventDate = '2027-03-14';
    saveDraft(d);
    const back = loadDraft()!;
    expect(back.id).toBe(d.id);
    expect(back.step).toBe('body');
    expect(back.answers.goal).toBe('fat_loss');
    expect(back.answers.motivation).toEqual(['event']);
    expect(hasDraftToResume()).toBe(true);
  });

  it('starts over after 14 days, and removes the old one', () => {
    const d = newDraft(new Date('2026-12-01T10:00:00Z'));
    d.step = 'goal';
    saveDraft(d);
    expect(loadDraft(new Date('2026-12-14T10:00:00Z'))).not.toBeNull();
    expect(loadDraft(new Date('2026-12-16T10:00:00Z'))).toBeNull();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('ignores broken or foreign data, and repairs wrong types', () => {
    expect(parseDraft('not json')).toBeNull();
    expect(parseDraft(JSON.stringify({ v: 2 }))).toBeNull();
    expect(
      parseDraft(JSON.stringify({ v: 1, id: 'x', createdAt: new Date().toISOString() })),
    ).toBeNull();
    const d = newDraft();
    const raw = JSON.parse(JSON.stringify(d));
    raw.answers.trainingDays = 'lots';
    raw.answers.motivation = [1, 2];
    raw.answers.name = 'Asha';
    raw.answers.goal = 'drop table';
    raw.answers.obstacles = ['injury', 'evil'];
    raw.step = '<script>';
    raw.variant = 'c';
    const fixed = parseDraft(JSON.stringify(raw))!;
    expect(fixed.answers.trainingDays).toBeNull();
    expect(fixed.answers.motivation).toEqual([]);
    expect(fixed.answers.name).toBe('Asha');
    expect(fixed.answers.goal).toBeNull();
    expect(fixed.answers.obstacles).toEqual(['injury']);
    expect(fixed.step).toBe('welcome');
    expect(fixed.variant).toBeNull();
  });

  it('never holds cycle details, an email or a password', () => {
    const d = newDraft();
    const keys = Object.keys(d.answers);
    for (const k of ['email', 'password', 'cycleMethod', 'lastPeriod', 'symptoms'])
      expect(keys).not.toContain(k);
    expect(keys).toContain('cycleIntent');
  });

  it('keeps working in memory when storage is blocked', () => {
    const get = vi.spyOn(storage, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const d = newDraft();
    d.step = 'goal';
    saveDraft(d);
    expect(loadDraft()?.id).toBe(d.id);
    clearDraft();
    get.mockRestore();
    set.mockRestore();
  });
});

describe('Pro screen variant', () => {
  it('is B for everyone while the test is off', () => {
    expect(assignVariant(newDraft().id, { on: false, b: 0 })).toBe('b');
  });

  it('is stable for one id and splits by the share when on', () => {
    const ids = Array.from({ length: 2000 }, () => newDraft().id);
    for (const id of ids.slice(0, 20))
      expect(assignVariant(id, { on: true, b: 50 })).toBe(assignVariant(id, { on: true, b: 50 }));
    const b = ids.filter((id) => assignVariant(id, { on: true, b: 50 }) === 'b').length;
    expect(b).toBeGreaterThan(850);
    expect(b).toBeLessThan(1150);
    expect(ids.every((id) => assignVariant(id, { on: true, b: 100 }) === 'b')).toBe(true);
    expect(ids.every((id) => assignVariant(id, { on: true, b: 0 }) === 'a')).toBe(true);
    expect(bucket('same')).toBe(bucket('same'));
  });
});
