import { addDays, toDateKey } from '@/lib/dates';

/**
 * Weeks whose "Your weekly report is ready" banner is gone on this phone: hidden with its cross
 * or seen by opening the report page (owner, 3 Dec 2026: once viewed, the banner must not come
 * back). Kept per account; weeks older than four weeks are dropped as new ones are added.
 */
const KEY = (account: string) => `overload.reportBannerHidden.${account}`;

export function readHiddenWeeks(account: string | null): string[] {
  if (!account) return [];
  try {
    const v = JSON.parse(localStorage.getItem(KEY(account)) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Adds the week (its Monday as a date key) and returns the new list. */
export function hideReportBanner(account: string | null, weekStart: Date): string[] {
  const week = toDateKey(weekStart);
  const oldest = toDateKey(addDays(weekStart, -28));
  const prev = readHiddenWeeks(account);
  const next = prev.includes(week) ? prev : [...prev.filter((w) => w >= oldest), week];
  if (account && next !== prev)
    try {
      localStorage.setItem(KEY(account), JSON.stringify(next));
    } catch {
      // Private mode: the banner comes back after a reload, nothing else breaks.
    }
  return next;
}
