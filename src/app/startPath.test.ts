import { afterEach, describe, expect, it } from 'vitest';
import { startsLight } from './startPath';

const shown = { hasAttribute: (name: string) => name === 'data-landing' };
const hidden = { hasAttribute: () => false };
const at = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

describe('which start a page gets', () => {
  const original = globalThis.localStorage;
  afterEach(() => {
    globalThis.localStorage = original;
  });

  it('a first-time visitor on the home page gets the light start', () => {
    expect(startsLight(at('/'), shown)).toBe(true);
    // Campaign links and in-page anchors keep it.
    expect(startsLight(at('/', '?utm_source=instagram&utm_medium=bio'), shown)).toBe(true);
    expect(startsLight(at('/', '', '#faq'), shown)).toBe(true);
  });

  it('anything the app must read starts the whole app', () => {
    expect(startsLight(at('/', '', '#access_token=a&refresh_token=b&type=signup'), shown)).toBe(
      false,
    );
    expect(startsLight(at('/', '', '#error=access_denied&error_code=otp_expired'), shown)).toBe(
      false,
    );
    expect(startsLight(at('/', '?code=abc'), shown)).toBe(false);
    expect(startsLight(at('/', '?token_hash=x&type=email'), shown)).toBe(false);
    expect(startsLight(at('/', '?error=server_error'), shown)).toBe(false);
  });

  it('the home page not shown, or another page, starts the whole app', () => {
    expect(startsLight(at('/'), hidden)).toBe(false);
    expect(startsLight(at('/welcome'), shown)).toBe(false);
    expect(startsLight(at('/history'), hidden)).toBe(false);
  });

  it('a signed-in or returning person starts the whole app even if the page says otherwise', () => {
    const storage = (entries: Record<string, string>) => {
      const keys = Object.keys(entries);
      return {
        get length() {
          return keys.length;
        },
        key: (i: number) => keys[i] ?? null,
        getItem: (k: string) => entries[k] ?? null,
      } as unknown as Storage;
    };
    globalThis.localStorage = storage({ 'sb-abc-auth-token': '{}' });
    expect(startsLight(at('/'), shown)).toBe(false);
    globalThis.localStorage = storage({ 'overload.seenTour': '1' });
    expect(startsLight(at('/'), shown)).toBe(false);
  });
});
