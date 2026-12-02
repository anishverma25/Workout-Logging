import { vi } from 'vitest';
import { hideReportBanner, readHiddenWeeks } from './reportBannerSeen';

describe('the weekly report banner, once seen', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      clear: () => store.clear(),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('stays hidden for that week on this account', () => {
    const monday = new Date(2026, 10, 23);
    expect(hideReportBanner('a', monday)).toEqual(['2026-11-23']);
    expect(readHiddenWeeks('a')).toEqual(['2026-11-23']);
    expect(readHiddenWeeks('b')).toEqual([]);
  });

  it('adds a week once and forgets weeks older than four weeks', () => {
    hideReportBanner('a', new Date(2026, 9, 5));
    hideReportBanner('a', new Date(2026, 10, 23));
    hideReportBanner('a', new Date(2026, 10, 23));
    expect(readHiddenWeeks('a')).toEqual(['2026-11-23']);
  });

  it('reads nothing without an account or with a broken value', () => {
    expect(hideReportBanner(null, new Date(2026, 10, 23))).toEqual(['2026-11-23']);
    expect(readHiddenWeeks(null)).toEqual([]);
    localStorage.setItem('overload.reportBannerHidden.a', '{oops');
    expect(readHiddenWeeks('a')).toEqual([]);
  });
});
