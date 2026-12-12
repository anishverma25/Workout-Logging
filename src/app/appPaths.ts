/**
 * Every address the app answers, for the server's 404 (functions/_middleware.ts). A path that
 * is neither one of these nor a public page gets status 404 with the normal page body, so a
 * person still sees the app's own "not found" screen and search engines drop the address.
 *
 * The installed app never sees this status: its offline copy answers every in-app address
 * itself (build/sw-template.js). `appPaths.test.ts` reads src/app/router.tsx and fails when a
 * route is added there and not here, so a real screen can never get a 404.
 */
export const APP_PATHS = [
  '',
  'account',
  'activity',
  'badges',
  'body',
  'brain',
  'coach',
  'coaching',
  'community',
  'community/activity',
  'community/karma',
  'community/mine',
  'community/new',
  'community/p/:postId',
  'community/u/:username',
  'contact',
  'delete-account',
  'cycle',
  'cycle/setup',
  'exercises',
  'feedback',
  'food',
  'food/plan',
  'food/recipe/:id',
  'forgot-password',
  'groups',
  'groups/:groupId',
  'groups/global',
  'history',
  'history/:workoutId',
  'import',
  'journey',
  'more',
  'plan-ready',
  'privacy',
  'pro',
  'profile',
  'profile/edit',
  'progress',
  'progress/methodology',
  'r',
  'records',
  'refunds',
  'report',
  'reset-password',
  'routines',
  'routines/:routineId',
  'science',
  'settings',
  'settings/memory',
  'setup',
  'sign-in',
  'sign-up',
  'start',
  'start/finish',
  'start/import',
  'start/save',
  'terms',
  'trial',
  'water',
  'welcome',
  'whats-new',
  'workout',
  'workouts/:workoutId/summary',
  'wrapped',
];

const segments = (path: string) => path.split('/').filter(Boolean);

/** True when the app or a public page answers this address (trailing slash allowed). */
export function isKnownPath(pathname: string, publicPaths: readonly string[] = []): boolean {
  const asked = segments(pathname);
  if (publicPaths.some((p) => segments(p).join('/') === asked.join('/'))) return true;
  return APP_PATHS.some((pattern) => {
    const want = segments(pattern);
    return (
      want.length === asked.length &&
      want.every((w, i) => (w.startsWith(':') ? (asked[i] ?? '') !== '' : w === asked[i]))
    );
  });
}
