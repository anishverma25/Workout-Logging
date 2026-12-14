import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ChevronLeft, Mail } from 'lucide-react';
import {
  AccountError,
  AccountExistsError,
  MIN_PASSWORD_LENGTH,
  signUp,
  useAccount,
  verifyEmailCode,
} from '@/app/account';
import { markSignedUp } from '@/app/acquisitionSync';
import { reportStep } from '@/app/errorReport';
import { useAppFlags } from '@/app/flags';
import { markReleaseSeen } from '@/app/layout/whatsNewStore';
import { APP_NAME } from '@/app/navigation';
import { loadDraft } from '@/app/onboardingDraft';
import { recordStep } from '@/app/onboardingEvents';
import { markTourSeen } from '@/app/seenTour';
import { usePageMeta } from '@/app/usePageMeta';
import { InlineNotice, PasswordField, TextField } from '@/components/kit';
import { LegalLine, TrialRow } from '@/features/account/AuthPages';
import {
  CodeEntry,
  ContinueWithApple,
  ContinueWithGoogle,
  useAppleAvailable,
  useGoogleAvailable,
} from '@/features/account/EmailCode';
import { firstGap } from './steps';
import { ObPrimary } from './ui';

export const FINISH = '/start/finish';

/**
 * "Save your personal plan" (screen 18): the account is made here, at the end, as the way to
 * keep the plan. A failed sign-up or code never touches the plan on the phone, and the typed
 * email stays. Then the email code when confirmation applies, then /start/finish.
 */
export function SavePlanPage() {
  usePageMeta('/start');
  const account = useAccount();
  const flags = useAppFlags();
  const navigate = useNavigate();
  const google = useGoogleAvailable();
  const apple = useAppleAvailable();
  const [draft] = useState(() => loadDraft());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exists, setExists] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  // Apple, Google and email as three equal buttons; the email form opens on its own button.
  const [emailOpen, setEmailOpen] = useState(false);
  const showEmail = emailOpen || !(google || apple);
  useEffect(() => {
    if (draft) recordStep(draft.id, 'save_viewed', draft.variant ?? '');
  }, [draft]);

  if (account.status === 'signedIn' && !busy && !sentTo) return <Navigate to={FINISH} replace />;
  if (!flags.onboarding_v2) return <Navigate to="/sign-up" replace />;
  // No plan on this phone, or one with gaps: back to the questions.
  if (!draft || firstGap(draft.answers, 'stake')) return <Navigate to="/start" replace />;

  const signedUp = () => {
    reportStep('signed_up');
    markSignedUp();
    markTourSeen();
    markReleaseSeen();
    recordStep(draft.id, 'account_created', draft.variant ?? '');
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setExists(false);
    recordStep(draft!.id, 'save_email', draft!.variant ?? '');
    try {
      const result = await signUp(email.trim(), password);
      signedUp();
      if (result === 'confirm') {
        recordStep(draft!.id, 'save_code_sent', draft!.variant ?? '');
        setSentTo(email.trim());
        setBusy(false);
      } else navigate(FINISH, { replace: true });
    } catch (err) {
      recordStep(draft!.id, 'save_failed', draft!.variant ?? '');
      if (err instanceof AccountExistsError) setExists(true);
      setError(
        err instanceof AccountError
          ? err.message
          : 'Something went wrong. Check your connection and try again.',
      );
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <Frame onBack={() => setSentTo(null)}>
        <CodeEntry
          email={sentTo}
          kind="signup"
          onChangeEmail={() => setSentTo(null)}
          onVerify={async (code) => {
            await verifyEmailCode(sentTo, code, 'signup');
            navigate(FINISH, { replace: true });
          }}
        />
      </Frame>
    );
  }

  return (
    <Frame onBack={() => navigate('/start?s=stake')}>
      <h1 className="font-display text-[2rem] leading-[2.375rem] font-bold tracking-[-0.024em] text-text-1 [text-wrap:balance]">
        Save your personal plan
      </h1>
      <div className="mt-6">
        <TrialRow />
      </div>
      {apple ? (
        <div className="mb-3">
          <ContinueWithApple next={FINISH} />
        </div>
      ) : null}
      {google ? (
        <div
          className="mb-3"
          onClickCapture={() => recordStep(draft.id, 'save_google', draft.variant ?? '')}
        >
          <ContinueWithGoogle next={FINISH} />
        </div>
      ) : null}
      {showEmail ? null : (
        <button
          type="button"
          onClick={() => setEmailOpen(true)}
          className="pressable chrome type-headline flex h-[3.375rem] w-full items-center justify-center gap-3 rounded-full bg-surface-2 font-semibold text-text-1 ring-1 ring-divider ring-inset"
          data-continue-email
        >
          <Mail className="size-5" aria-hidden />
          Continue with email
        </button>
      )}
      {showEmail && (google || apple) ? (
        <div className="mt-3 mb-6 flex items-center gap-3" aria-hidden>
          <span className="h-px flex-1 bg-divider" />
          <span className="type-meta text-text-2">or with email</span>
          <span className="h-px flex-1 bg-divider" />
        </div>
      ) : null}
      {showEmail ? (
        <form className="flex flex-col" onSubmit={submit} data-save-plan>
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
          {error ? (
            <div className="mt-4 flex flex-col gap-3">
              <InlineNotice tone="warning">
                {exists ? 'This email already has an account. Sign in to save this plan.' : error}
              </InlineNotice>
              {exists ? (
                <Link
                  to={`/sign-in?next=${encodeURIComponent(FINISH)}&email=${encodeURIComponent(email.trim())}`}
                  className="pressable chrome inline-flex h-13 w-full items-center justify-center rounded-[0.75rem] text-[0.9375rem] font-semibold text-text-1 ring-1 ring-border-strong ring-inset"
                  data-save-sign-in
                >
                  Sign in to save this plan
                </Link>
              ) : null}
            </div>
          ) : null}
          <ObPrimary type="submit" loading={busy} className="mt-6" data-save-submit>
            {busy ? 'Saving your plan...' : 'Save my plan'}
          </ObPrimary>
          <LegalLine action="saving your plan" />
        </form>
      ) : (
        <LegalLine action="saving your plan" />
      )}
      <p className="mt-6 text-center text-[0.9375rem] text-text-2">
        Already have an account?{' '}
        <Link
          to={`/sign-in?next=${encodeURIComponent(FINISH)}`}
          className="font-semibold text-text-1 underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </Frame>
  );
}

function Frame({ onBack, children }: { onBack: () => void; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg pt-safe pb-safe">
      <div className="mx-auto flex w-full max-w-[26rem] flex-col px-[max(1.25rem,env(safe-area-inset-left))] pt-2 pb-10 min-[375px]:px-6">
        <button
          type="button"
          onClick={onBack}
          className="pressable tap-target -ml-2 inline-flex h-11 items-center gap-0.5 self-start pr-2 text-[0.9375rem] font-medium text-text-1"
          data-ob-back
        >
          <ChevronLeft className="size-[1.375rem]" strokeWidth={1.75} aria-hidden />
          Back
        </button>
        <p className="mt-5 text-xl font-semibold text-text-1">{APP_NAME}</p>
        <div className="mt-7">{children}</div>
      </div>
    </div>
  );
}
