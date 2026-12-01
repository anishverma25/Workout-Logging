import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Mail, Star } from 'lucide-react';
import { averageRating } from '@/app/marketing';
import { APP_NAME } from '@/app/navigation';
import { BrandMark } from '@/app/layout/BrandMark';
import { ContinueWithGoogle, useGoogleAvailable } from './EmailCode';

/** Real screens from the app (the same ones as the home page), fanned out behind the buttons. */
const SCREENS = [
  { key: 'logger', src: '/landing/screen-logger', place: 'auth-phone-left' },
  { key: 'food', src: '/landing/screen-food', place: 'auth-phone-right' },
  { key: 'home', src: '/landing/screen-home', place: 'auth-phone-center' },
] as const;

/**
 * The first screen of sign up and sign in (December 2026): the app itself as the background
 * (three real screens in a lime light, fading into black), the mark and one line, then
 * Continue with Google, Continue with email, and the policies. The email form is one tap away.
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
  const signup = kind === 'signup';
  return (
    <div className="auth-welcome relative isolate" data-auth-welcome={kind}>
      <Backdrop />
      <div
        className="relative z-10 mx-auto flex w-full max-w-[26rem] flex-col justify-end pt-6 pb-6 lg:justify-center lg:pb-12"
        style={{
          minHeight:
            'calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="auth-welcome-in flex flex-col items-center text-center">
          <span className="flex items-center gap-2.5">
            <BrandMark className="size-9" />
            <span className="type-title text-text-1">{APP_NAME}</span>
          </span>
          <h1 className="type-display mt-5 text-text-1 [text-wrap:balance]">
            {signup ? 'Lift. Eat. Progress.' : 'Welcome back'}
          </h1>
          <p className="type-body mt-2 max-w-[22rem] text-text-2 [text-wrap:balance]">
            {signup
              ? 'Your workouts, your food and a plan that learns how your body responds.'
              : 'Everything you logged is waiting for you.'}
          </p>
        </div>

        <div className="auth-welcome-in auth-welcome-in-2 mt-8 flex flex-col gap-3">
          {google ? <ContinueWithGoogle next={next} /> : null}
          <button
            type="button"
            onClick={onEmail}
            className="pressable chrome type-headline flex h-[3.375rem] w-full items-center justify-center gap-3 rounded-full bg-surface-2 font-semibold text-text-1 ring-1 ring-divider"
            data-continue-email
          >
            <Mail className="size-5" aria-hidden />
            Continue with email
          </button>
        </div>

        <div className="auth-welcome-in auth-welcome-in-3 mt-6 flex flex-col items-center gap-4">
          <p className="type-body text-text-2">
            {signup ? 'Already have an account? ' : 'New here? '}
            <Link
              to={`${signup ? '/sign-in' : '/sign-up'}?next=${encodeURIComponent(next)}`}
              className="font-semibold text-text-1 underline-offset-4 hover:underline"
            >
              {signup ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
          <nav aria-label="Policies" className="flex items-center gap-5">
            <PolicyLink to="/privacy">Privacy policy</PolicyLink>
            <PolicyLink to="/terms">Terms of service</PolicyLink>
          </nav>
        </div>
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

/** Decorative: hidden from assistive technology, still with reduced motion. */
function Backdrop() {
  return (
    <div
      aria-hidden
      className="auth-backdrop pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div className="auth-art-glow absolute inset-0" />
      <div className="auth-art-grid absolute inset-0" />
      <div className="auth-stage absolute inset-x-0 top-0">
        {SCREENS.map((s) => (
          <div key={s.key} className={`auth-phone ${s.place}`}>
            <img
              src={`${s.src}-390.webp`}
              srcSet={`${s.src}-390.webp 390w, ${s.src}-780.webp 780w`}
              sizes="(min-width: 64rem) 300px, 45vw"
              width={390}
              height={794}
              alt=""
              decoding="async"
              fetchPriority="high"
              className="block h-full w-full object-cover object-top"
            />
          </div>
        ))}
        <span className="auth-art-chip auth-backdrop-chip type-caption absolute flex items-center gap-1.5 rounded-full bg-surface-2/90 px-3 py-1.5 font-semibold text-text-1 backdrop-blur">
          <Star className="size-3.5 fill-gold text-gold" strokeWidth={0} />
          {averageRating()} from members
        </span>
      </div>
      <div className="auth-backdrop-shade absolute inset-0" />
    </div>
  );
}
