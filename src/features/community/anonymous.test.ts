import { describe, expect, it } from 'vitest';
import { anonymousLocked } from './anonymous';

describe('anonymous posting for new accounts', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  it('is locked for the first 7 days, open after', () => {
    expect(anonymousLocked('2026-12-10T12:00:00Z', false, now)).toBe(true);
    expect(anonymousLocked('2026-12-06T11:59:00Z', false, now)).toBe(false);
  });
  it('is open for verified members and when the date is unknown (the server decides)', () => {
    expect(anonymousLocked('2026-12-12T12:00:00Z', true, now)).toBe(false);
    expect(anonymousLocked(null, false, now)).toBe(false);
    expect(anonymousLocked('nonsense', false, now)).toBe(false);
  });
});
