import { AiIcon } from '@/components/ui/BrandIcons';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Dumbbell, ListChecks, MessagesSquare, Salad, Trophy, AtSign, type LucideIcon } from 'lucide-react';
import { getMyUsername } from '@/app/community';
import { getKarma } from '@/app/forum';
import { db } from '@/data/db';
import { saveOnboardingFields } from '@/data/repositories/profile';
import { UsernameForm } from '@/features/groups/parts';
import { haptic } from '@/lib/haptics';
import { cn } from '@/lib/cn';
import { clearGuide, guideStep, saveGuideStep } from './guideState';

/**
 * The app guide (December 2026): a few quick stops for an account made through the new
 * onboarding, shown once and never again on any phone (`profiles.guide_done_at`). Each stop
 * opens its page, rings the button it is about and explains it in two lines. Community also
 * asks for a username and says how karma earns Pro for free. No replay link, by the owner's
 * choice.
 */

type StopId = 'workout' | 'routines' | 'food' | 'community' | 'username' | 'leaderboards' | 'ai';

interface Stop {
  id: StopId;
  path: string;
  /** The element to ring, or null for the page as a whole. */
  target: string | null;
  icon: LucideIcon;
  title: string;
  text: string;
}

const STOPS: Stop[] = [
  {
    id: 'workout',
    path: '/workout',
    target: '[data-tab="/workout"]',
    icon: Dumbbell,
    title: 'Log your workouts',
    text: 'Start today’s workout here and tick each set as you lift. Last time shows beside every set, so you always know what to beat.',
  },
  {
    id: 'routines',
    path: '/workout',
    target: '[data-routines-button]',
    icon: ListChecks,
    title: 'Your routine',
    text: 'The plan you just made is saved in Routines. Open a day to add or swap exercises, or build a new routine.',
  },
  {
    id: 'food',
    path: '/food',
    target: '[data-tab="/food"]',
    icon: Salad,
    title: 'Log your food',
    text: 'Search Indian food by the katori, roti or plate. Calories, protein, carbs and fat add up for every meal and the day.',
  },
  {
    id: 'community',
    path: '/community',
    target: null,
    icon: MessagesSquare,
    title: 'Community',
    text: 'Ask questions, share your journey and help other lifters. Helpful replies and best answers earn you karma.',
  },
  {
    id: 'username',
    path: '/community',
    target: null,
    icon: AtSign,
    title: 'Pick your username',
    text: 'This is how people see you in Community and on leaderboards.',
  },
  {
    id: 'leaderboards',
    path: '/groups/global',
    target: null,
    icon: Trophy,
    title: 'Leaderboards',
    text: 'Workouts, hard sets and new records score points every week. Climb the board with everyone on Macrotrophy, or start a group with friends.',
  },
  {
    id: 'ai',
    path: '/',
    target: '[data-coach-launcher]',
    icon: AiIcon,
    title: 'Macrotrophy AI',
    text: 'Tap the aperture at the top of any tab to ask about your training and food, in English or Hinglish. Answers use your own numbers.',
  },
];

export default function Guide({ userId, onClose }: { userId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [at, setAt] = useState(() => Math.min(guideStep(userId), STOPS.length - 1));
  const [hasName, setHasName] = useState<boolean | null>(null);
  const [rules, setRules] = useState<{ karma: number; days: number } | null>(null);
  const stop = STOPS[at]!;
  const rect = useTargetRect(stop.target, pathname === stop.path);

  // Someone who already has a username skips that stop; the karma rules come from the server.
  useEffect(() => {
    let live = true;
    getMyUsername().then(
      (n) => live && setHasName(!!n),
      () => live && setHasName(false),
    );
    getKarma().then(
      (k) => {
        if (live && k.rules?.karma > 0 && k.rules?.reward_days > 0)
          setRules({ karma: k.rules.karma, days: k.rules.reward_days });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (pathname !== stop.path) navigate(stop.path);
  }, [stop.path, pathname, navigate]);

  const stops = useMemo(
    () => STOPS.filter((s) => s.id !== 'username' || hasName !== true),
    [hasName],
  );
  const index = Math.max(0, stops.indexOf(stop));

  const finish = () => {
    clearGuide(userId);
    void saveOnboardingFields(db, { guideDoneAt: new Date().toISOString() });
    onClose();
    if (pathname !== '/') navigate('/');
  };

  const next = () => {
    haptic('light');
    let n = at + 1;
    while (n < STOPS.length && STOPS[n]!.id === 'username' && hasName === true) n++;
    if (n >= STOPS.length) return finish();
    saveGuideStep(userId, n);
    setAt(n);
  };

  const Icon = stop.icon;
  const last = index === stops.length - 1;

  return (
    <div className="fixed inset-0 z-[70]" data-app-guide={stop.id}>
      {/* The page behind stays visible; a ring shows what the stop is about. */}
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-[14px] border-2 border-lime transition-all duration-300 ease-out"
          style={{
            left: rect.left - 6,
            top: rect.top - 6,
            width: rect.width + 12,
            height: rect.height + 12,
            boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.62)',
          }}
          data-guide-ring
        />
      ) : (
        <div aria-hidden className="absolute inset-0" style={{ background: 'rgb(0 0 0 / 0.62)' }} />
      )}
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        className={cn(
          'ob-in absolute inset-x-0 mx-auto w-[calc(100%-2rem)] max-w-md rounded-[22px] bg-surface p-5 shadow-[0_18px_50px_rgb(0_0_0/0.55)] ring-1 ring-border',
          // Under a ring near the top, above the tab bar otherwise.
          rect && rect.top < 160
            ? 'top-[calc(env(safe-area-inset-top,0px)+7rem)]'
            : 'bottom-[calc(var(--tabbar-h,0px)+env(safe-area-inset-bottom,0px)+1rem)]',
        )}
        key={stop.id}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex size-10 items-center justify-center rounded-full bg-lime-dim text-lime">
            <Icon className="size-5" aria-hidden />
          </span>
          <Dots count={stops.length} at={index} />
        </div>
        <h2 id="guide-title" className="type-title mt-3 text-text-1">
          {stop.title}
        </h2>
        <p className="type-body mt-1.5 text-text-2">{stop.text}</p>

        {stop.id === 'community' ? <KarmaNote rules={rules} /> : null}

        {stop.id === 'username' ? (
          <div className="mt-4">
            <UsernameForm submitLabel="Save and continue" onSaved={() => next()} />
            <button
              type="button"
              onClick={next}
              className="pressable type-subhead mt-2 w-full py-2 text-center font-medium text-text-2"
              data-guide-later
            >
              Later
            </button>
          </div>
        ) : (
          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              onClick={finish}
              className="pressable type-subhead tap-target px-1 font-medium text-text-2"
              data-guide-skip
            >
              Skip
            </button>
            <button
              type="button"
              onClick={next}
              className="pressable type-headline ml-auto inline-flex h-12 min-w-[8.5rem] items-center justify-center rounded-full bg-lime px-6 text-on-lime"
              data-guide-next
              autoFocus
            >
              {last ? 'Start using the app' : 'Next'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function KarmaNote({ rules }: { rules: { karma: number; days: number } | null }) {
  return (
    <div className="mt-4 flex gap-3 rounded-[14px] bg-lime-dim px-4 py-3" data-guide-karma>
      <Trophy className="mt-0.5 size-4 shrink-0 text-lime" aria-hidden />
      <p className="type-subhead text-text-1">
        <span className="font-semibold text-lime">Help others, get Pro free. </span>
        {rules
          ? `Reach ${rules.karma.toLocaleString('en-IN')} karma with a few helpful answers and you can claim ${rules.days} days of Pro, on us.`
          : 'Earn enough karma with a few helpful answers and you can claim Pro, on us.'}
      </p>
    </div>
  );
}

function Dots({ count, at }: { count: number; at: number }): ReactNode {
  return (
    <span
      className="flex items-center gap-1.5"
      aria-label={`Step ${at + 1} of ${count}`}
      role="img"
    >
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn(
            'h-1.5 rounded-full transition-all duration-300',
            i === at ? 'w-5 bg-lime' : i < at ? 'w-1.5 bg-lime/60' : 'w-1.5 bg-track',
          )}
        />
      ))}
    </span>
  );
}

/** Where the target sits on screen, followed while the page loads, scrolls or resizes. */
function useTargetRect(selector: string | null, onPage: boolean) {
  const key = selector && onPage ? selector : '';
  const [found, setFound] = useState<{ key: string; rect: DOMRect | null }>({
    key: '',
    rect: null,
  });
  const last = useRef('');
  useEffect(() => {
    if (!key) return;
    last.current = '';
    const measure = () => {
      const el = [...document.querySelectorAll<HTMLElement>(key)].find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const r = el?.getBoundingClientRect() ?? null;
      const sig = r ? `${r.left}|${r.top}|${r.width}|${r.height}` : 'none';
      if (sig !== last.current) {
        last.current = sig;
        setFound({ key, rect: r });
      }
    };
    measure();
    const id = window.setInterval(measure, 200);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [key]);
  return key && found.key === key ? found.rect : null;
}
