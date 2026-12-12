/**
 * Anonymous posts and replies open once an account is 7 days old, or at once for Macrotrophy
 * Verified members (December 2026, for the app stores). The server enforces it
 * (`forum_anonymous_age`, migration 0049); the phone only explains it before anyone tries.
 */
export const ANONYMOUS_AFTER_DAYS = 7;

export function anonymousLocked(
  createdAt: string | null | undefined,
  verified: boolean,
  now = Date.now(),
): boolean {
  if (verified || !createdAt) return false;
  const made = Date.parse(createdAt);
  if (!Number.isFinite(made)) return false;
  return now - made < ANONYMOUS_AFTER_DAYS * 86_400_000;
}

export const ANONYMOUS_LOCKED_TEXT = `Posting anonymously opens ${ANONYMOUS_AFTER_DAYS} days after you join. Post with your username for now.`;
