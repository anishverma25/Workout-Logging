import { WhatsNew } from './WhatsNew';
import { SetupGate } from './SetupGate';
import { AppGuideGate } from '@/features/onboarding/AppGuideGate';
import { RestoreExpired } from '@/features/brain/RestoreExpired';
import { Suspense, lazy, useEffect, useRef, type MouseEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigationType } from 'react-router';
import { FlaskConical } from 'lucide-react';
import { cn } from '@/lib/cn';
import { haptic } from '@/lib/haptics';
import { useActiveWorkout, useDemoStatus, useProfile } from '@/data/hooks';
import { ProfileAvatar } from '@/features/profile/ProfileAvatar';
import {
  APP_NAME,
  BOTTOM_NAV,
  PRIMARY_NAV,
  SECONDARY_NAV,
  hidesTabBar,
  type NavItem,
} from '../navigation';
import { BrandMark } from './BrandMark';
import { AppNotices } from './AppNotices';
import { StartWorkoutProvider } from '@/features/workout/StartWorkout';
import { WorkoutDock } from '@/features/workout/WorkoutDock';
import { SyncBadge } from '@/features/account/SyncStatus';
import { TAB_ICONS } from './TabIcons';

// Store apps only: the website's build drops this import (`__NATIVE__` is a build constant).
const ReminderScheduler = __NATIVE__
  ? lazy(() => import('@/features/reminders/ReminderScheduler'))
  : null;

export function AppShell() {
  const { pathname } = useLocation();
  // index.html carries the home page's search title; inside the app the tab just says Macrotrophy.
  useEffect(() => {
    document.title = APP_NAME;
  }, []);
  usePageAnnounce(pathname);
  useTopOnNewPage(pathname);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
        className="type-headline sr-only z-50 rounded-field bg-lime px-4 py-3 text-on-lime focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="min-w-0">
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[calc(70rem+4rem)] px-[max(1rem,env(safe-area-inset-left))] pt-safe pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none tab:px-6 lg:px-8 lg:pb-16"
        >
          <AppNotices />
          <WhatsNew />
          <SetupGate />
          <RestoreExpired />
          {ReminderScheduler ? (
            <Suspense fallback={null}>
              <ReminderScheduler />
            </Suspense>
          ) : null}
          <AppGuideGate />
          <StartWorkoutProvider>
            <Suspense fallback={null}>
              <div key={pathname} className="page-in">
                <Outlet />
              </div>
            </Suspense>
            <WorkoutDock />
          </StartWorkoutProvider>
        </main>
      </div>
      <BottomNav />
    </div>
  );
}

/**
 * A new page opens at its top (Groups, a group, the leaderboard opened from far down Home used
 * to keep Home's scroll). Back and forward keep the browser's own restoring, and a link to a
 * part of a page (`#insights`) is left to go there.
 */
function useTopOnNewPage(pathname: string) {
  const type = useNavigationType();
  const { hash } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (type === 'POP' || hash) return;
    window.scrollTo({ top: 0 });
    // Pages that draw after loading their data can grow and pull the view back: once more on
    // the next frame.
    const raf = requestAnimationFrame(() => window.scrollTo({ top: 0 }));
    return () => cancelAnimationFrame(raf);
    // Only a change of page counts, not its search part.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
}

/**
 * After moving to another page (never on the first one): the tab title says the page, and focus
 * moves to its heading without scrolling, so screen readers hear where they are (X5). Focus is
 * left alone while someone is typing or a sheet is open.
 */
function usePageAnnounce(pathname: string) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let tries = 0;
    let timer = 0;
    const run = () => {
      const h1 = document.querySelector<HTMLElement>('#main h1');
      if (!h1) {
        if (++tries < 20) timer = window.setTimeout(run, 50);
        return;
      }
      const name = h1.textContent?.trim();
      // Home's heading is a greeting, so Home keeps the plain name.
      document.title =
        pathname !== '/' && name && name !== APP_NAME ? `${name} · ${APP_NAME}` : APP_NAME;
      const active = document.activeElement;
      const typing =
        active instanceof HTMLElement &&
        (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
      if (typing || document.querySelector('dialog[open]')) return;
      if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
      h1.classList.add('outline-none');
      h1.focus({ preventScroll: true });
    };
    timer = window.setTimeout(run, 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);
}

export function DemoPill({ className }: { className?: string }) {
  const demo = useDemoStatus();
  if (!demo.data?.loaded) return null;
  return (
    <Link
      to="/settings#demo-data"
      className={cn(
        'chrome tap-target type-caption inline-flex h-6 items-center gap-1 rounded-full bg-surface-2 px-2.5 font-semibold text-text-2',
        className,
      )}
      title="You are viewing fictional demo data. Manage it in Settings."
    >
      <FlaskConical className="size-3.5" aria-hidden />
      Demo data
    </Link>
  );
}

function NavIcon({ item, active }: { item: NavItem; active: boolean }) {
  const Tab = TAB_ICONS[item.to as keyof typeof TAB_ICONS];
  if (Tab) return <Tab filled={active} className="size-6 shrink-0" />;
  const Icon = item.icon;
  return <Icon className="size-6 shrink-0" strokeWidth={1.75} aria-hidden />;
}

/**
 * Tapping the tab you are on takes you back to its top, as in iOS apps: on the tab's own page
 * it scrolls up; on a page inside it (a workout in History) it goes to the tab and starts at
 * the top.
 */
function useTabTap() {
  const { pathname } = useLocation();
  return (to: string, e: MouseEvent) => {
    const home = to === '/' ? pathname === '/' : pathname === to;
    const inside = to !== '/' && pathname.startsWith(`${to}/`);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (home) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    } else if (inside) {
      requestAnimationFrame(() => window.scrollTo({ top: 0 }));
    }
  };
}

function SidebarLink({ item }: { item: NavItem }) {
  const tap = useTabTap();
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      onClick={(e) => tap(item.to, e)}
      data-tab={item.to}
      className={({ isActive }) =>
        cn(
          'pressable chrome type-body flex h-11 items-center gap-3 rounded-field px-3 font-medium',
          isActive ? 'bg-surface-2 text-text-1' : 'text-text-2 hover:text-text-1',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span className={isActive ? 'text-lime' : undefined}>
            <NavIcon item={item} active={isActive} />
          </span>
          {item.label}
        </>
      )}
    </NavLink>
  );
}

function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r-[0.5px] border-divider bg-bar px-4 py-6 lg:flex">
      <Link
        to="/"
        className="chrome mb-8 flex items-center gap-2.5 px-2"
        aria-label={`${APP_NAME} home`}
      >
        <BrandMark className="size-8" />
        <span className="type-title text-text-1">{APP_NAME}</span>
      </Link>
      <nav aria-label="Main navigation" className="flex flex-col">
        <div className="flex flex-col gap-1">
          {PRIMARY_NAV.map((item) => (
            <SidebarLink key={item.to} item={item} />
          ))}
        </div>
        <div className="mx-3 my-5 h-[0.5px] bg-divider" aria-hidden />
        <div className="flex flex-col gap-1" role="group" aria-label="More">
          {SECONDARY_NAV.map((item) => (
            <SidebarLink key={item.to} item={item} />
          ))}
        </div>
      </nav>
      <div className="mt-auto flex flex-col items-start gap-2 px-2 pt-6">
        <SidebarProfile />
        <DemoPill />
        <SyncBadge className="-mx-2 w-[calc(100%+1rem)]" />
      </div>
    </aside>
  );
}

/** The person's photo (or initials) and name on desktop, where the header has no avatar. */
function SidebarProfile() {
  const profile = useProfile().data;
  if (!profile || (!profile.avatar && !profile.displayName)) return null;
  return (
    <Link
      to="/profile"
      className="pressable chrome -mx-2 flex w-[calc(100%+1rem)] items-center gap-2.5 rounded-field px-2 py-1.5"
      data-sidebar-profile
    >
      <ProfileAvatar name={profile.displayName} avatar={profile.avatar} size={36} />
      <span className="type-subhead min-w-0 truncate text-text-1">
        {profile.displayName || 'Your profile'}
      </span>
    </Link>
  );
}

function BottomNav() {
  const { pathname } = useLocation();
  const tap = useTabTap();
  const workout = useActiveWorkout();
  const hidden = hidesTabBar(pathname, !!workout.data);
  // Everything that floats above the bar (toasts, the workout dock) reads its height.
  useEffect(() => {
    document.documentElement.style.setProperty('--tabbar-h', hidden ? '0px' : '3.0625rem');
  }, [hidden]);
  if (hidden) return null;
  return (
    <nav
      aria-label="Main navigation"
      data-bottom-bar
      className="chrome material-bar fixed inset-x-0 bottom-0 z-40 border-t-[0.5px] border-white/12 pb-safe lg:hidden"
    >
      <ul className="mx-auto grid h-[3.0625rem] max-w-lg grid-cols-5 px-0.5">
        {BOTTOM_NAV.map((item) => {
          const active = item.to === '/' ? pathname === '/' : pathname.startsWith(item.to);
          return (
            <li key={item.to} className="flex">
              <NavLink
                to={item.to}
                end={item.to === '/'}
                onClick={(e) => {
                  if (!active) haptic('light');
                  tap(item.to, e);
                }}
                aria-current={active ? 'page' : undefined}
                data-tab={item.to}
                className={cn(
                  'pressable type-caption flex flex-1 flex-col items-center justify-center gap-0.5',
                  active ? 'font-semibold text-lime' : 'text-text-2',
                )}
              >
                <span className={active ? 'text-lime' : undefined}>
                  <NavIcon item={item} active={active} />
                </span>
                <span>{item.label}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
