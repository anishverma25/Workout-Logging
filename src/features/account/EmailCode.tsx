import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import type * as NativeSignInModule from '@/app/nativeSignIn';
import {
  AccountError,
  GOOGLE_RETURN,
  CODE_MAX,
  CODE_MIN,
  cleanCode,
  isIosHomeScreenApp,
  resendSignupCode,
  sendSignInCode,
  signInWithGoogle,
} from '@/app/account';
import { useAppFlags } from '@/app/flags';
import { IS_NATIVE, nativePlatform } from '@/app/platform';
import { InlineNotice, PrimaryButton, TextField } from '@/components/kit';

/**
 * Sign-in emails (November 2026): a 6-digit code typed into the app, a plain hint about spam
 * folders, and a resend that waits as long as Supabase does between emails.
 */

/** The address sign-up and sign-in emails come from (Supabase SMTP settings, through Brevo). */
export const AUTH_SENDER = 'no-reply@macrotrophy.in';

/** Supabase sends one email a minute to the same address. */
export const RESEND_WAIT_S = 60;

/** Seconds left before another email can be asked for; ticks down to 0. */
function useCountdown(from: number): [number, () => void] {
  const [left, setLeft] = useState(from);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, () => setLeft(RESEND_WAIT_S)];
}

/**
 * Not in the inbox (design audit, December 2026): two short lines, no box. The sender's address
 * stays in a smaller line, since mail apps find it by name.
 */
export function SpamHint() {
  return (
    <div data-spam-hint>
      <p className="text-sm font-medium text-text-1">Didn’t receive a code?</p>
      <p className="mt-1 text-[0.8125rem] leading-[1.125rem] text-text-2">
        Check Spam, Junk or Promotions. Delivery may take a minute. It comes from{' '}
        <span className="text-text-1">{AUTH_SENDER}</span>.
      </p>
    </div>
  );
}

/**
 * Typing the code from the email (design audit, December 2026): the address on its own line
 * with Change email under it, one code field with the digits centred, Verify email, then the
 * resend and the troubleshooting lines. `signup` confirms a new account; `signin` signs in to an
 * existing one. `onVerify` checks the code and signs in; it throws AccountError with words.
 */
export function CodeEntry({
  email,
  kind,
  onVerify,
  onChangeEmail,
}: {
  email: string;
  kind: 'signup' | 'signin';
  onVerify: (code: string) => Promise<void>;
  onChangeEmail: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wait, restart] = useCountdown(RESEND_WAIT_S);
  const [sending, setSending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await onVerify(code);
    } catch (err) {
      setError(
        err instanceof AccountError
          ? err.message
          : 'Something went wrong. Check your connection and try again.',
      );
      setBusy(false);
    }
  }

  async function resend() {
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      if (kind === 'signup') await resendSignupCode(email);
      else await sendSignInCode(email);
      setCode('');
      setNotice('A new code is on its way. Use the newest email: older codes stop working.');
      restart();
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'Could not send it. Try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col" data-code-entry={kind}>
      <h1 className="font-display text-[2rem] leading-[2.375rem] font-bold tracking-[-0.024em] text-text-1">
        Check your email
      </h1>
      <p className="mt-3 text-[0.9375rem] leading-[1.375rem] text-text-2">
        Enter the {CODE_MIN}-digit code sent to
      </p>
      <p
        className="mt-1 text-[0.9375rem] leading-[1.375rem] font-medium [overflow-wrap:anywhere] text-text-1"
        data-code-email
      >
        {email}
      </p>
      <button
        type="button"
        onClick={onChangeEmail}
        className="pressable mt-2 self-start text-sm font-medium text-lime"
        data-change-email
      >
        Change email
      </button>
      <form className="mt-7 flex flex-col" onSubmit={submit}>
        <TextField
          look="auth"
          label="Verification code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern={`[0-9]{${CODE_MIN},${CODE_MAX}}`}
          maxLength={CODE_MAX + 4}
          placeholder="000000"
          autoFocus
          required
          value={code}
          onChange={(e) => setCode(cleanCode(e.target.value))}
          className="[&_input]:text-center [&_input]:text-2xl [&_input]:font-medium [&_input]:tracking-[0.375em] [&_input]:tabular-nums [&>div]:h-14"
        />
        {error ? (
          <div className="mt-4">
            <InlineNotice tone="warning">{error}</InlineNotice>
          </div>
        ) : null}
        {notice ? (
          <div className="mt-4">
            <InlineNotice>{notice}</InlineNotice>
          </div>
        ) : null}
        <PrimaryButton
          type="submit"
          block
          loading={busy}
          disabled={code.length < CODE_MIN}
          className="mt-6 rounded-[0.75rem] text-base"
        >
          {kind === 'signup' ? 'Verify email' : 'Sign in'}
        </PrimaryButton>
      </form>
      <button
        type="button"
        className="pressable mt-4 min-h-11 self-center text-sm font-medium text-lime disabled:text-text-2"
        disabled={wait > 0 || sending}
        onClick={() => void resend()}
        data-resend-code
      >
        {wait > 0 ? `Resend code in ${wait}s` : sending ? 'Sending...' : 'Resend code'}
      </button>
      <div className="mt-6">
        <SpamHint />
      </div>
      <p className="mt-4 text-[0.8125rem] leading-[1.125rem] text-text-2">
        Received a link instead? Open it on this device.
      </p>
    </div>
  );
}

/** Google's mark in its own colours (Google's sign-in branding rules ask for it unchanged). */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden>
      <path
        style={{ fill: 'var(--google-red)' }}
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        style={{ fill: 'var(--google-blue)' }}
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        style={{ fill: 'var(--google-yellow)' }}
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        style={{ fill: 'var(--google-green)' }}
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/**
 * Whether Continue with Google can be offered here: the owner's switch, never in an iPhone
 * home-screen app (Google's page would keep the sign-in). In the store apps only on iPhone so
 * far, where it opens in the phone's secure sign-in browser (Android follows with its own step).
 */
export function useGoogleAvailable(): boolean {
  const flags = useAppFlags();
  if (!flags.google_sign_in) return false;
  if (IS_NATIVE) return nativePlatform() === 'ios';
  return !isIosHomeScreenApp();
}

/** Sign in with Apple: in the iPhone app only (Apple's rule 4.8, beside Google). */
export function useAppleAvailable(): boolean {
  return nativePlatform() === 'ios';
}

/**
 * After a native sign-in the app goes through the same page a return from Google on the website
 * reaches, so a brand new account counts as a sign-up and goes on to setup (AuthPages).
 */
function afterNativeSignIn(next: string) {
  return `/sign-in?${GOOGLE_RETURN}&next=${encodeURIComponent(next)}`;
}

type NativeSignIn = typeof NativeSignInModule;

/** The store build's sign-in code, loaded on the first tap (never part of the website). */
function loadNativeSignIn(): Promise<NativeSignIn> {
  if (!__NATIVE__) return Promise.reject(new Error('Not in the store app'));
  return import('@/app/nativeSignIn');
}

/** The phone's own reason (code and words), so a failed sign-in can be told apart. */
function nativeReason(err: unknown): string {
  const e = (err ?? {}) as { code?: unknown; message?: unknown };
  const code = typeof e.code === 'string' && e.code ? e.code : null;
  const message = typeof e.message === 'string' ? e.message.slice(0, 160) : String(err);
  return code ? `(${code}: ${message})` : `(${message})`;
}

function useNativeButton(next: string, run: (m: NativeSignIn) => Promise<void>, failed: string) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    setBusy(true);
    setError(null);
    let native: NativeSignIn | null = null;
    loadNativeSignIn()
      .then((m) => {
        native = m;
        return run(m);
      })
      .then(() => navigate(afterNativeSignIn(next), { replace: true }))
      .catch((err: unknown) => {
        setBusy(false);
        if (native?.isCancelled(err)) return;
        const cap = (
          window as {
            Capacitor?: { PluginHeaders?: { name: string }[]; getPlatform?: () => string };
          }
        ).Capacitor;
        console.error('Native sign-in failed', err, {
          platform: cap?.getPlatform?.(),
          plugins: cap?.PluginHeaders?.map((h) => h.name),
        });
        setError(err instanceof AccountError ? err.message : `${failed} ${nativeReason(err)}`);
      });
  };
  return { busy, error, start };
}

/**
 * Continue with Google as the first, white button on the welcome screen (December 2026).
 * Google's mark stays in its own colours.
 */
export function ContinueWithGoogle({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const native = useNativeButton(
    next,
    (m) => m.signInWithGoogleNative(),
    'Could not sign in with Google. Try again.',
  );
  const shownBusy = IS_NATIVE ? native.busy : busy;
  const shownError = IS_NATIVE ? native.error : error;
  return (
    <div className="flex flex-col gap-3" data-google-sign-in>
      <button
        type="button"
        className="pressable chrome type-headline flex h-[3.375rem] w-full items-center justify-center gap-3 rounded-full bg-text-1 font-semibold text-bg disabled:opacity-60"
        disabled={shownBusy}
        onClick={() => {
          if (IS_NATIVE) {
            native.start();
            return;
          }
          setBusy(true);
          setError(null);
          signInWithGoogle(next).catch((err: unknown) => {
            setError(
              err instanceof AccountError ? err.message : 'Could not open Google. Try again.',
            );
            setBusy(false);
          });
        }}
      >
        <GoogleMark />
        {shownBusy ? 'Opening Google...' : 'Continue with Google'}
      </button>
      {shownError ? <InlineNotice tone="warning">{shownError}</InlineNotice> : null}
    </div>
  );
}

/**
 * Apple's logo for its sign-in button, as Apple's guidelines ask: the system font's own Apple
 * character (U+F8FF), drawn by iOS itself. The button only shows in the iPhone app, where that
 * character always is the logo.
 */
function AppleMark() {
  return (
    <span
      aria-hidden
      className="text-[1.375rem] leading-none"
      style={{ fontFamily: '-apple-system' }}
    >
      {'\uF8FF'}
    </span>
  );
}

/** Continue with Apple (iPhone app): Apple's white button style, first in the list. */
export function ContinueWithApple({ next }: { next: string }) {
  const { busy, error, start } = useNativeButton(
    next,
    (m) => m.signInWithApple(),
    'Could not sign in with Apple. Try again.',
  );
  return (
    <div className="flex flex-col gap-3" data-apple-sign-in>
      <button
        type="button"
        className="pressable chrome type-headline flex h-[3.375rem] w-full items-center justify-center gap-3 rounded-full bg-text-1 font-semibold text-bg disabled:opacity-60"
        disabled={busy}
        onClick={start}
      >
        <AppleMark />
        {busy ? 'Opening Apple...' : 'Continue with Apple'}
      </button>
      {error ? <InlineNotice tone="warning">{error}</InlineNotice> : null}
    </div>
  );
}
