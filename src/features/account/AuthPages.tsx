import { reportStep } from '@/app/errorReport';
import { markSignedUp } from '@/app/acquisitionSync';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { ChevronLeft, CloudOff, Crown, MailCheck } from 'lucide-react';
import {
  AccountError,
  AccountExistsError,
  EmailNotConfirmedError,
  isBrandNew,
  MIN_PASSWORD_LENGTH,
  requestPasswordReset,
  resendSignupCode,
  sendSignInCode,
  signIn,
  signUp,
  updatePassword,
  useAccount,
  verifyEmailCode,
} from '@/app/account';
import { APP_NAME } from '@/app/navigation';
import { markTourSeen } from '@/app/seenTour';
import { markReleaseSeen } from '@/app/layout/whatsNewStore';
import {
  IconTile,
  InlineNotice,
  PasswordField,
  PrimaryButton,
  SecondaryButton,
  TextField,
  TextLink,
} from '@/components/kit';
import { buttonClasses } from '@/components/ui/buttonStyles';
import { useToast } from '@/components/ui/Toast';
import { TRIAL_HOURS } from '@/domain/entitlement/entitlement';
import { usePageMeta } from '@/app/usePageMeta';
import { useAppFlags } from '@/app/flags';
import { safeNext } from './next';
import { AuthWelcome } from './AuthWelcome';
import { CodeEntry } from './EmailCode';

const TRIAL_DAYS = Math.round(TRIAL_HOURS / 24);

/**
 * Centred column, max width 400: the app name in Title, the screen title in Display and one
 * Body --text-2 line under it. Secondary actions sit below as text links.
 */
function AuthLayout({
  title,
  intro,
  children,
  footer,
  onBack,
}: {
  /** Omitted when the content shows its own heading (the email sent state). */
  title?: string;
  intro?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Back to the welcome screen (the email step of sign up and sign in). */
  onBack?: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-100 flex-col px-1 pt-4 pb-8 min-[375px]:px-2 lg:pt-16">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          className="pressable type-body tap-target -ml-1 inline-flex items-center gap-0.5 self-start font-medium text-text-1"
          data-auth-back
        >
          <ChevronLeft className="size-5" aria-hidden />
          Back
        </button>
      ) : null}
      <p
        className={
          onBack
            ? 'mt-6 text-xl font-semibold text-text-1'
            : 'mt-4 text-xl font-semibold text-text-1'
        }
      >
        {APP_NAME}
      </p>
      {title ? (
        <h1 className="mt-7 font-display text-[2rem] leading-[2.375rem] font-bold tracking-[-0.024em] text-text-1 [text-wrap:balance]">
          {title}
        </h1>
      ) : null}
      {intro ? (
        <p className="mt-3 text-[0.9375rem] leading-[1.375rem] text-text-2 [text-wrap:balance]">
          {intro}
        </p>
      ) : null}
      <div className={title ? 'mt-7' : 'mt-6'}>{children}</div>
      {footer ? <div className="mt-6 flex flex-col items-center gap-1">{footer}</div> : null}
    </div>
  );
}

/**
 * Sign up and sign in open on the welcome screen; the email form is a step of its own
 * (`#email`), so the phone's back gesture returns to the welcome screen. A link that already
 * names the email (from "Sign in with this email") opens the form straight away.
 */
function useEmailStep(prefilled: boolean) {
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const onEmail = hash === '#email' || prefilled;
  return {
    onEmail,
    open: () => navigate({ search, hash: 'email' }),
    back: () => {
      if (hash === '#email' && window.history.length > 1) navigate(-1);
      else
        navigate(
          { search: search.replace(/([?&])email=[^&]*&?/, '$1').replace(/[?&]$/, ''), hash: '' },
          { replace: true },
        );
    },
  };
}

/** A full-width link drawn as a button, for the one action on a state screen. */
function BlockLink({
  to,
  children,
  variant = 'secondary',
}: {
  to: string;
  children: ReactNode;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <Link to={to} className={buttonClasses({ variant, size: 'lg', block: true })}>
      {children}
    </Link>
  );
}

/** Email sent: mail icon tile, Headline, Meta --text-2 with the address. */
function EmailSent({ children, action }: { children: ReactNode; action: ReactNode }) {
  return (
    <AuthLayout>
      <div className="flex flex-col items-start gap-4">
        <IconTile icon={<MailCheck />} />
        <div>
          <h1 className="type-headline text-text-1">Check your email</h1>
          <p className="type-meta mt-1 text-text-2 [text-wrap:balance]">{children}</p>
        </div>
      </div>
      <div className="mt-8">{action}</div>
    </AuthLayout>
  );
}

export function AccountsUnavailable() {
  return (
    <AuthLayout title="Accounts">
      <InlineNotice icon={<CloudOff />}>
        Accounts are not set up in this version of the app. Everything you log is saved on this
        device.
      </InlineNotice>
    </AuthLayout>
  );
}

function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(
        err instanceof AccountError
          ? err.message
          : 'Something went wrong. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, onSubmit };
}

/** Server errors: one form-level notice, read out as an alert. */
function FormError({ error }: { error: string | null }) {
  return error ? <InlineNotice tone="warning">{error}</InlineNotice> : null;
}

/** "New here? Create an account": Body --text-2 lead-in with a neutral text link. */
function FooterLine({ lead, children }: { lead?: string; children: ReactNode }) {
  return (
    <p className="type-body text-center text-text-2">
      {lead ? <>{lead} </> : null}
      {children}
    </p>
  );
}

/** After signing in there is always somewhere to go: the app needs an account to open at all. */
const HOME = '/';

export function SignInPage() {
  usePageMeta('/sign-in');
  const account = useAccount();
  const v2 = useAppFlags().onboarding_v2;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'), HOME);
  const fromGoogle = params.get('via') === 'google';
  const [email, setEmail] = useState(() => params.get('email') ?? '');
  const [password, setPassword] = useState('');
  /** Password, or an emailed code; `codeFor` is set once a code has been sent. */
  const [mode, setMode] = useState<'password' | 'code'>('password');
  const [codeFor, setCodeFor] = useState<{ email: string; kind: 'signup' | 'signin' } | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const step = useEmailStep(params.has('email'));
  const { busy, error, onSubmit } = useSubmit(async () => {
    setUnconfirmed(false);
    if (mode === 'code') {
      await sendSignInCode(email.trim());
      setCodeFor({ email: email.trim(), kind: 'signin' });
      return;
    }
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      if (err instanceof EmailNotConfirmedError) setUnconfirmed(true);
      throw err;
    }
    markTourSeen();
    navigate(next, { replace: true });
  });
  const confirmNow = useSubmit(async () => {
    await resendSignupCode(email.trim());
    setCodeFor({ email: email.trim(), kind: 'signup' });
  });

  // Back from Google: a brand new account counts as a sign-up (and goes to setup by itself).
  const signedIn = account.status === 'signedIn';
  const createdAt = account.user?.createdAt;
  useEffect(() => {
    if (!signedIn || !fromGoogle) return;
    markTourSeen();
    if (isBrandNew(createdAt)) {
      reportStep('signed_up');
      markSignedUp();
      markReleaseSeen();
      // Saving a plan from onboarding: the plan is already made, so no setup.
      if (next.startsWith('/start/finish')) navigate(next, { replace: true });
      else navigate(`/setup?next=${encodeURIComponent(next)}`, { replace: true });
    } else navigate(next, { replace: true });
  }, [signedIn, fromGoogle, createdAt, navigate, next]);

  if (account.status === 'unavailable') return <AccountsUnavailable />;
  if (signedIn && fromGoogle) return null;
  if (signedIn && !busy && !codeFor) return <Navigate to={next} replace />;

  if (codeFor) {
    return (
      <AuthLayout>
        <CodeEntry
          email={codeFor.email}
          kind={codeFor.kind}
          onChangeEmail={() => setCodeFor(null)}
          onVerify={async (code) => {
            await verifyEmailCode(codeFor.email, code, codeFor.kind);
            markTourSeen();
            navigate(next, { replace: true });
          }}
        />
      </AuthLayout>
    );
  }

  if (!step.onEmail) return <AuthWelcome kind="signin" next={next} onEmail={step.open} />;

  const newHere = v2 ? '/start' : `/sign-up?next=${encodeURIComponent(next)}`;
  return (
    <AuthLayout
      onBack={step.back}
      title="Sign in"
      intro="Welcome back. Pick up where you left off."
      footer={
        <FooterLine lead="New here?">
          <TextLink to={newHere}>Create an account</TextLink>
        </FooterLine>
      }
    >
      <form className="flex flex-col" onSubmit={onSubmit} noValidate={false}>
        <TextField
          look="auth"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="name@example.com"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {mode === 'password' ? (
          <>
            <PasswordField
              look="auth"
              label="Password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-5"
            />
            <Link
              to="/forgot-password"
              className="mt-2 self-end py-1 text-sm font-medium text-lime"
              data-forgot-password
            >
              Forgot your password?
            </Link>
          </>
        ) : (
          <p className="mt-4 text-[0.8125rem] text-text-2">
            We email you a 6-digit code. No password needed.
          </p>
        )}
        <div className="mt-4 flex flex-col gap-4 empty:hidden">
          <FormError error={error ?? confirmNow.error} />
          {unconfirmed && mode === 'password' ? (
            <SecondaryButton
              type="button"
              block
              loading={confirmNow.busy}
              onClick={(e) => void confirmNow.onSubmit(e)}
            >
              Send me a code to confirm
            </SecondaryButton>
          ) : null}
        </div>
        <PrimaryButton
          type="submit"
          block
          disabled={busy}
          className="mt-2 rounded-[0.75rem] text-base"
        >
          {mode === 'code'
            ? busy
              ? 'Sending code...'
              : 'Email me a code'
            : busy
              ? 'Signing in...'
              : 'Sign in'}
        </PrimaryButton>
        <button
          type="button"
          className="pressable chrome mt-3 inline-flex h-13 w-full items-center justify-center rounded-[0.75rem] text-[0.9375rem] font-semibold text-text-1 ring-1 ring-border-strong ring-inset"
          onClick={() => {
            setMode(mode === 'password' ? 'code' : 'password');
            setUnconfirmed(false);
          }}
          data-code-mode
        >
          {mode === 'password' ? 'Sign in with an email code' : 'Sign in with my password'}
        </button>
      </form>
    </AuthLayout>
  );
}

export function SignUpPage() {
  usePageMeta('/sign-up');
  const account = useAccount();
  const v2 = useAppFlags().onboarding_v2;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'), HOME);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [exists, setExists] = useState(false);
  const step = useEmailStep(false);
  const { busy, error, onSubmit } = useSubmit(async () => {
    setExists(false);
    let result: Awaited<ReturnType<typeof signUp>>;
    try {
      result = await signUp(email.trim(), password);
    } catch (err) {
      if (err instanceof AccountExistsError) setExists(true);
      throw err;
    }
    reportStep('signed_up');
    markSignedUp();
    markTourSeen();
    // A new account has never used the old app: no notes on what changed in it.
    markReleaseSeen();
    if (result === 'confirm') setSentTo(email.trim());
    // A new account always goes through setup first; where they were headed comes after it.
    else navigate(`/setup?next=${encodeURIComponent(next)}`, { replace: true });
  });

  if (account.status === 'unavailable') return <AccountsUnavailable />;
  // The landing page's "Get started" (a bare /sign-up, or its Pro button) opens the new
  // onboarding: the plan comes first and the account at the end (December 2026). Links that
  // name where to go after sign-up keep this page.
  const fromLanding = !params.has('next') || params.get('next') === '/pro';
  if (v2 && fromLanding && account.status !== 'signedIn') return <Navigate to="/start" replace />;
  // Once a code confirms the account, onVerify itself goes to setup.
  if (account.status === 'signedIn' && !busy && !sentTo) return <Navigate to={next} replace />;

  if (sentTo) {
    return (
      <AuthLayout>
        <CodeEntry
          email={sentTo}
          kind="signup"
          onChangeEmail={() => setSentTo(null)}
          onVerify={async (code) => {
            await verifyEmailCode(sentTo, code, 'signup');
            // Confirmed and signed in: a new account always goes through setup first.
            navigate(`/setup?next=${encodeURIComponent(next)}`, { replace: true });
          }}
        />
      </AuthLayout>
    );
  }

  if (!step.onEmail) return <AuthWelcome kind="signup" next={next} onEmail={step.open} />;

  return (
    <AuthLayout
      onBack={step.back}
      title="Create account"
      footer={
        <FooterLine lead="Already have an account?">
          <TextLink to={`/sign-in?next=${encodeURIComponent(next)}`}>Sign in</TextLink>
        </FooterLine>
      }
    >
      <TrialRow />
      <form className="flex flex-col" onSubmit={onSubmit}>
        <TextField
          look="auth"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="name@example.com"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <PasswordField
          look="auth"
          label="Password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-5"
        />
        <div className="mt-4 flex flex-col gap-3 empty:hidden">
          <FormError error={error} />
          {exists && error ? (
            <BlockLink
              to={`/sign-in?next=${encodeURIComponent(next)}&email=${encodeURIComponent(email.trim())}`}
            >
              Sign in with this email
            </BlockLink>
          ) : null}
        </div>
        <PrimaryButton
          type="submit"
          block
          disabled={busy}
          className="mt-2 rounded-[0.75rem] text-base"
        >
          {busy ? 'Creating account...' : 'Create account'}
        </PrimaryButton>
        <LegalLine action="creating an account" />
      </form>
    </AuthLayout>
  );
}

/** "14 days of Pro, free": an unboxed row with the gold crown (design audit, December 2026). */
export function TrialRow() {
  return (
    <div className="mb-6 flex items-start gap-3" data-trial-row>
      <Crown className="mt-0.5 size-[1.125rem] shrink-0 text-lime" aria-hidden />
      <div>
        <p className="text-sm font-medium text-lime">{TRIAL_DAYS} days of Pro, free</p>
        <p className="mt-0.5 text-[0.8125rem] leading-[1.125rem] text-text-2">
          Full access to analysis features. No payment details required.
        </p>
      </div>
    </div>
  );
}

/** The legal line right under the main button: readable, with both links distinct. */
export function LegalLine({ action }: { action: string }) {
  return (
    <p className="mt-4 text-[0.8125rem] leading-[1.25rem] text-text-2">
      By {action} you agree to the{' '}
      <Link to="/terms" className="font-medium text-text-1 underline underline-offset-2">
        Terms
      </Link>{' '}
      and the{' '}
      <Link to="/privacy" className="font-medium text-text-1 underline underline-offset-2">
        Privacy policy
      </Link>
      .
    </p>
  );
}

export function ForgotPasswordPage() {
  const account = useAccount();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, error, onSubmit } = useSubmit(async () => {
    await requestPasswordReset(email.trim());
    setSent(true);
  });

  if (account.status === 'unavailable') return <AccountsUnavailable />;

  if (sent) {
    return (
      <EmailSent action={<BlockLink to="/sign-in">Back to sign in</BlockLink>}>
        If there is an account for that email, a link to choose a new password is on its way. It can
        take a minute to arrive.
      </EmailSent>
    );
  }

  return (
    <AuthLayout
      title="Reset password"
      intro="Enter the email you signed up with and we will send you a link to choose a new password."
      footer={
        <FooterLine>
          <TextLink to="/sign-in">Back to sign in</TextLink>
        </FooterLine>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <FormError error={error} />
        <PrimaryButton type="submit" block disabled={busy} className="mt-2">
          {busy ? 'Sending...' : 'Send reset link'}
        </PrimaryButton>
      </form>
    </AuthLayout>
  );
}

/** Reached from the reset email (a recovery session) or from Account to change the password. */
export function NewPasswordPage() {
  const account = useAccount();
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const { busy, error, onSubmit } = useSubmit(async () => {
    await updatePassword(password);
    toast('Password updated');
    navigate('/account', { replace: true });
  });

  if (account.status === 'unavailable') return <AccountsUnavailable />;
  if (account.status === 'loading') return null;
  if (account.status !== 'signedIn') {
    return (
      <AuthLayout
        title="Link expired"
        intro="This reset link has expired or was already used. Request a new one to choose a new password."
      >
        <BlockLink to="/forgot-password" variant="primary">
          Request a new link
        </BlockLink>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="New password"
      intro={account.user?.email ? `For ${account.user.email}.` : undefined}
    >
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        <PasswordField
          label="New password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <FormError error={error} />
        <PrimaryButton type="submit" block disabled={busy} className="mt-2">
          {busy ? 'Saving...' : 'Save new password'}
        </PrimaryButton>
      </form>
    </AuthLayout>
  );
}
