import { useSignUpPath } from './signUpPath';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Brain, Dumbbell, Flame, Mail, Trophy, Utensils, Zap, type LucideIcon } from 'lucide-react';
import { APP_NAME } from '@/app/navigation';
import { BrandMark } from '@/app/layout/BrandMark';
import {
  ContinueWithApple,
  ContinueWithGoogle,
  useAppleAvailable,
  useGoogleAvailable,
} from './EmailCode';

/**
 * The first screen of sign up and sign in (December 2026, second version): a calm black page
 * with a faint glow behind the mark, one line, then Continue with Google, Continue with email
 * and the policies. Nothing sits behind the text, so every word and button reads at once on any
 * screen. The email form is one tap away.
 */
export function AuthWelcome({
  kind,
  next,
  onEmail,
}: {
  kind: 'signup' | 'signin';
  next: string;
  onEmail: () => void;
}) {
  const google = useGoogleAvailable();
  const apple = useAppleAvailable();
  const signup = kind === 'signup';
  const createPath = useSignUpPath(next);
  return (
    <div className="auth-welcome relative isolate" data-auth-welcome={kind}>
      <div aria-hidden className="auth-calm pointer-events-none fixed inset-0 -z-10" />
      <div
        className="relative z-10 mx-auto flex w-full max-w-[24rem] flex-col py-6"
        style={{
          minHeight:
            'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="flex flex-1 flex-col justify-center">
          <div className="auth-welcome-in flex flex-col items-center text-center">
            <Orbit />
            <p className="type-headline mt-4 font-semibold text-text-2">{APP_NAME}</p>
            <h1 className="type-display mt-2 text-text-1 [text-wrap:balance]">
              {signup ? 'Create your account' : 'Welcome back'}
            </h1>
            <p className="type-body mt-2 max-w-[20rem] text-text-2 [text-wrap:balance]">
              {signup
                ? 'Track workouts and food in one place, with a plan that learns how your body responds.'
                : 'Sign in to pick up where you left off.'}
            </p>
          </div>

          <div className="auth-welcome-in auth-welcome-in-2 mt-10 flex flex-col gap-3">
            {apple ? <ContinueWithApple next={next} /> : null}
            {google ? <ContinueWithGoogle next={next} /> : null}
            <button
              type="button"
              onClick={onEmail}
              className="pressable chrome type-headline flex h-[3.375rem] w-full items-center justify-center gap-3 rounded-full bg-surface-2 font-semibold text-text-1 ring-1 ring-divider ring-inset"
              data-continue-email
            >
              <Mail className="size-5" aria-hidden />
              Continue with email
            </button>
          </div>

          <p className="auth-welcome-in auth-welcome-in-3 type-body mt-6 text-center text-text-2">
            {signup ? 'Already have an account? ' : 'New here? '}
            <Link
              to={signup ? `/sign-in?next=${encodeURIComponent(next)}` : createPath}
              className="font-semibold text-text-1 underline-offset-4 hover:underline"
            >
              {signup ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        </div>

        <nav
          aria-label="Policies"
          className="auth-welcome-in auth-welcome-in-3 mt-8 flex items-center justify-center gap-5"
        >
          <PolicyLink to="/privacy">Privacy policy</PolicyLink>
          <PolicyLink to="/terms">Terms of service</PolicyLink>
        </nav>
      </div>
    </div>
  );
}

function PolicyLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="type-meta tap-target text-text-2 underline-offset-4 hover:text-text-1 hover:underline"
    >
      {children}
    </Link>
  );
}

/** Small tiles in the app's colours that circle the mark: training, food, the Brain, records. */
const OUTER: { icon: LucideIcon; color: string; at: number }[] = [
  { icon: Dumbbell, color: 'var(--lime)', at: 20 },
  { icon: Utensils, color: 'var(--warning)', at: 110 },
  { icon: Brain, color: 'var(--info)', at: 200 },
  { icon: Trophy, color: 'var(--gold)', at: 290 },
];
const INNER: { icon: LucideIcon; color: string; at: number }[] = [
  { icon: Flame, color: 'var(--rival)', at: 60 },
  { icon: Zap, color: 'var(--lime)', at: 240 },
];

/**
 * The mark in the middle of two faint rings, with tiles slowly orbiting it over a fine grid
 * that fades out. Decorative and above the text, never behind it; still with reduced motion.
 */
export function Orbit() {
  return (
    <div className="auth-orbit" aria-hidden data-auth-orbit>
      <div className="auth-orbit-grid" />
      <div className="auth-orbit-ring auth-orbit-ring-outer" />
      <div className="auth-orbit-ring auth-orbit-ring-inner" />
      <div className="auth-orbit-spin">
        {OUTER.map((c) => (
          <Chip key={c.at} {...c} ring="outer" />
        ))}
      </div>
      <div className="auth-orbit-spin auth-orbit-spin-reverse">
        {INNER.map((c) => (
          <Chip key={c.at} {...c} ring="inner" />
        ))}
      </div>
      <span className="auth-mark absolute top-1/2 left-1/2 flex size-[4.5rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[1.35rem]">
        <BrandMark className="size-[4.5rem] rounded-[1.35rem]" />
      </span>
    </div>
  );
}

function Chip({
  icon: Icon,
  color,
  at,
  ring,
}: {
  icon: LucideIcon;
  color: string;
  at: number;
  ring: 'outer' | 'inner';
}) {
  return (
    <span
      className={`auth-orbit-slot auth-orbit-slot-${ring}`}
      style={{ '--at': `${at}deg` } as React.CSSProperties}
    >
      <span className="auth-orbit-chip" style={{ '--chip': color } as React.CSSProperties}>
        <Icon className="size-[1.125rem]" strokeWidth={2} />
      </span>
    </span>
  );
}
