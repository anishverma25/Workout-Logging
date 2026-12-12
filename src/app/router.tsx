import { createBrowserRouter, Navigate } from 'react-router';
import { MethodologyRedirect } from './layout/MethodologyRedirect';
import { AppShell } from './layout/AppShell';
import { AuthScreen } from './layout/AuthScreen';
import { RequireAccount } from './layout/RequireAccount';
import { GUIDES } from './marketing';
import { RouteError } from './layout/RouteError';
import { HomePage } from '@/features/home/HomePage';
import { SummaryPage } from '@/features/workout/SummaryPage';
import { WorkoutPage } from '@/features/workout/WorkoutPage';

/**
 * Home, the workout logger and its summary load with the app: logging and finishing a workout
 * must work even before the service worker has cached anything. Every other
 * screen is its own chunk, fetched on first visit (and precached by the service worker, so it
 * still opens offline).
 */
const page =
  <M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M & string) =>
  async () => ({ Component: (await load())[name] as React.ComponentType });

export const router = createBrowserRouter([
  // Full screen, without the navigation: the preview tour and first-time setup.
  {
    path: 'welcome',
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/tour/TourPage'), 'TourPage'),
  },
  // Public pages, readable without an account: the science behind every number, guides for
  // what people search for, and the legal pages Razorpay and users look for.
  {
    path: 'science',
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/science/SciencePage'), 'SciencePage'),
  },
  ...GUIDES.map((g) => ({
    path: g.path.slice(1),
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/public/GuidePage'), 'GuidePage'),
  })),
  {
    path: 'terms',
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/legal/LegalPage'), 'TermsPage'),
  },
  {
    path: 'privacy',
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/legal/LegalPage'), 'PrivacyPage'),
  },
  {
    path: 'refunds',
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/legal/LegalPage'), 'RefundsPage'),
  },
  {
    path: 'contact',
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/legal/LegalPage'), 'ContactPage'),
  },
  // How to delete an account, readable without one (Google Play, December 2026).
  {
    path: 'delete-account',
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/legal/LegalPage'), 'DeleteAccountPage'),
  },
  // A routine someone sent as a link: readable without an account, added with one.
  {
    path: 'r',
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/routines/SharedRoutinePage'), 'SharedRoutinePage'),
  },
  // The new onboarding (December 2026): the plan first, without an account, then saving it.
  {
    path: 'start',
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/onboarding/OnboardingPage'), 'OnboardingPage'),
  },
  {
    path: 'start/save',
    errorElement: <RouteError />,
    lazy: page(() => import('@/features/onboarding/SavePlanPage'), 'SavePlanPage'),
  },
  // Getting into an account, reachable without one.
  {
    element: <AuthScreen />,
    errorElement: <RouteError />,
    children: [
      { path: 'sign-in', lazy: page(() => import('@/features/account/AuthPages'), 'SignInPage') },
      { path: 'sign-up', lazy: page(() => import('@/features/account/AuthPages'), 'SignUpPage') },
      {
        path: 'forgot-password',
        lazy: page(() => import('@/features/account/AuthPages'), 'ForgotPasswordPage'),
      },
      {
        path: 'reset-password',
        lazy: page(() => import('@/features/account/AuthPages'), 'NewPasswordPage'),
      },
    ],
  },
  // The app itself: an account is required, so every screen has a backup and a sync target.
  {
    element: <RequireAccount />,
    errorElement: <RouteError />,
    children: [
      // Development and e2e only (gone from production builds): a screen that throws while
      // drawing, to test the crash screen and error reports.
      ...(import.meta.env.DEV
        ? [
            {
              path: '__crash',
              Component: function Crash(): never {
                throw new Error('Test crash for error reports');
              },
            },
          ]
        : []),
      {
        path: 'setup',
        lazy: page(() => import('@/features/setup/SetupPage'), 'SetupPage'),
      },
      // Once, right after setup on a new account: the trial is on, and what it includes.
      {
        path: 'trial',
        lazy: page(() => import('@/features/pro/TrialWelcome'), 'TrialWelcomePage'),
      },
      // Setting up cycle and health: right after account setup (with the invitation) or from
      // the page in More.
      {
        path: 'cycle/setup',
        lazy: page(() => import('@/features/cycle/CycleSetupPage'), 'CycleSetupPage'),
      },
      // Onboarding, once the account exists: the plan moves in, the Pro screen, the import question.
      {
        path: 'start/finish',
        lazy: page(() => import('@/features/onboarding/FinishPage'), 'FinishPage'),
      },
      {
        path: 'plan-ready',
        lazy: page(() => import('@/features/pro/paywall/PlanReadyPage'), 'PlanReadyPage'),
      },
      {
        path: 'start/import',
        lazy: page(() => import('@/features/onboarding/ImportQuestionPage'), 'ImportQuestionPage'),
      },
      // Bringing history over from any other app: setup's first step, More and Settings.
      {
        path: 'import',
        lazy: page(() => import('@/features/import/ImportPage'), 'ImportPage'),
      },
      {
        element: <AppShell />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'workout', element: <WorkoutPage /> },
          { path: 'workouts/:workoutId/summary', element: <SummaryPage /> },
          {
            path: 'routines',
            lazy: page(() => import('@/features/routines/RoutinesPage'), 'RoutinesPage'),
          },
          {
            path: 'routines/:routineId',
            lazy: page(() => import('@/features/routines/RoutineEditorPage'), 'RoutineEditorPage'),
          },
          { path: 'food', lazy: page(() => import('@/features/food/FoodPage'), 'FoodPage') },
          {
            path: 'food/plan',
            lazy: page(() => import('@/features/food/MealPlanPage'), 'MealPlanPage'),
          },
          {
            path: 'food/recipe/:id',
            lazy: page(
              () => import('@/features/food/recipe/RecipeBuilderPage'),
              'RecipeBuilderPage',
            ),
          },
          { path: 'water', element: <Navigate to="/food#water" replace /> },
          {
            path: 'activity',
            lazy: page(() => import('@/features/activity/ActivityPage'), 'ActivityPage'),
          },
          {
            path: 'progress',
            lazy: page(() => import('@/features/progress/ProgressPage'), 'ProgressPage'),
          },
          // The old address of the methodology page, kept for bookmarks and installed shortcuts.
          { path: 'progress/methodology', Component: MethodologyRedirect },
          {
            path: 'history',
            lazy: page(() => import('@/features/history/HistoryPage'), 'HistoryPage'),
          },
          {
            path: 'history/:workoutId',
            lazy: page(() => import('@/features/history/WorkoutDetailPage'), 'WorkoutDetailPage'),
          },
          {
            path: 'records',
            lazy: page(() => import('@/features/records/RecordsPage'), 'RecordsPage'),
          },
          {
            path: 'exercises',
            lazy: page(() => import('@/features/exercises/ExercisesPage'), 'ExercisesPage'),
          },
          { path: 'body', lazy: page(() => import('@/features/body/BodyPage'), 'BodyPage') },
          {
            path: 'brain',
            lazy: page(() => import('@/features/brain/BrainPage'), 'BrainPage'),
          },
          {
            path: 'report',
            lazy: page(() => import('@/features/report/ReportPage'), 'ReportPage'),
          },
          {
            path: 'badges',
            lazy: page(() => import('@/features/medals/BadgesPage'), 'BadgesPage'),
          },
          {
            path: 'journey',
            lazy: page(() => import('@/features/journey/JourneyPage'), 'JourneyPage'),
          },
          {
            path: 'profile',
            lazy: page(() => import('@/features/profile/ProfilePage'), 'ProfilePage'),
          },
          {
            path: 'profile/edit',
            lazy: page(() => import('@/features/profile/EditProfilePage'), 'EditProfilePage'),
          },
          {
            path: 'settings',
            lazy: page(() => import('@/features/settings/SettingsPage'), 'SettingsPage'),
          },
          {
            path: 'settings/memory',
            lazy: page(() => import('@/features/settings/MemoryPage'), 'MemoryPage'),
          },
          { path: 'pro', lazy: page(() => import('@/features/pro/ProPage'), 'ProPage') },
          {
            path: 'whats-new',
            lazy: page(() => import('@/features/more/WhatsNewPage'), 'WhatsNewPage'),
          },
          {
            path: 'wrapped',
            lazy: page(() => import('@/features/wrapped/WrappedPage'), 'WrappedPage'),
          },
          {
            path: 'community',
            lazy: page(() => import('@/features/community/CommunityPage'), 'CommunityPage'),
          },
          {
            path: 'community/new',
            lazy: page(() => import('@/features/community/ComposePage'), 'ComposePage'),
          },
          {
            path: 'community/p/:postId',
            lazy: page(() => import('@/features/community/PostPage'), 'PostPage'),
          },
          {
            path: 'community/activity',
            lazy: page(() => import('@/features/community/pages'), 'ActivityPage'),
          },
          {
            path: 'community/mine',
            lazy: page(() => import('@/features/community/pages'), 'MinePage'),
          },
          {
            path: 'community/karma',
            lazy: page(() => import('@/features/community/pages'), 'KarmaPage'),
          },
          {
            path: 'community/u/:username',
            lazy: page(() => import('@/features/community/pages'), 'ProfilePage'),
          },
          {
            path: 'groups',
            lazy: page(() => import('@/features/groups/GroupsPage'), 'GroupsPage'),
          },
          {
            path: 'groups/global',
            lazy: page(() => import('@/features/groups/GlobalPage'), 'GlobalPage'),
          },
          {
            path: 'groups/:groupId',
            lazy: page(() => import('@/features/groups/GroupPage'), 'GroupPage'),
          },
          // 1:1 coaching ended in December 2026: old links open Pro.
          { path: 'coaching', element: <Navigate to="/pro" replace /> },
          {
            path: 'cycle',
            lazy: page(() => import('@/features/cycle/CyclePage'), 'CyclePage'),
          },
          { path: 'more', lazy: page(() => import('@/features/more/MorePage'), 'MorePage') },
          {
            path: 'coach',
            lazy: page(() => import('@/features/coach/CoachPage'), 'CoachPage'),
          },
          {
            path: 'feedback',
            lazy: page(() => import('@/features/feedback/FeedbackPage'), 'FeedbackPage'),
          },
          {
            path: 'account',
            lazy: page(() => import('@/features/account/AccountPage'), 'AccountPage'),
          },
          { path: '*', lazy: page(() => import('@/features/pages'), 'NotFoundPage') },
        ],
      },
    ],
  },
]);
