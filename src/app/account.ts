import { useSyncExternalStore } from 'react';
import Dexie from 'dexie';
import type { Session } from '@supabase/supabase-js';
import { accountDbName, db, GUEST_DB_NAME, switchDatabase } from '@/data/db';
import { autoloadDemoIfFirstRun } from '@/data/demo/service';
import { ensureSystemExercises } from '@/data/repositories/training';
import { syncController, type SyncState } from '@/data/sync/controller';
import { cloudEnabled, supabase, SupabaseRemote } from '@/data/sync/supabase';
import { markStage, startupFailed, withTimeout } from './startup';
import { publicOrigin } from './platform';

/**
 * Who is using the app, and which local database is open.
 *
 * - Signed in: a database for that account, synced to the server. It starts empty unless the
 *   person chooses to bring data already on this device in.
 * - Signed out: the device database stays open, but the app itself is behind the account gate
 *   (`RequireAccount`), so only the welcome tour and the sign-in screens are reachable. Data
 *   logged on this device before accounts were required is still here, and can be imported.
 */

export interface AccountUser {
  id: string;
  email: string | null;
  /** When the account was made (from the server), so new accounts can be told apart. */
  createdAt?: string | null;
  /** How the person can sign in: email (with a password or code), apple, google. */
  providers?: string[];
}

export interface AccountState {
  status: 'unavailable' | 'loading' | 'signedOut' | 'signedIn';
  user: AccountUser | null;
  /** Signed in through a password reset link: the person should choose a new password. */
  recovery: boolean;
}

/** The demo athlete can be loaded in development and in end-to-end builds, never in production. */
export const DEMO_AUTOLOAD = import.meta.env.DEV || import.meta.env.VITE_DEMO_AUTOLOAD === 'true';

/**
 * `pnpm dev` opens a new account with the demo athlete already in it, so there is something to
 * look at. End-to-end tests load it themselves when a test needs it, so they can also check
 * that a new account really does start empty.
 */
const AUTOLOAD_ON_FIRST_OPEN = DEMO_AUTOLOAD && import.meta.env.MODE !== 'e2e';

let state: AccountState = {
  status: cloudEnabled ? 'loading' : 'unavailable',
  user: null,
  recovery: false,
};
const listeners = new Set<() => void>();

function setState(patch: Partial<AccountState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const getAccountState = () => state;
export const subscribeAccount = subscribe;

export function useAccount(): AccountState {
  return useSyncExternalStore(subscribe, () => state);
}

export function useSyncStatus(): SyncState {
  return useSyncExternalStore(syncController.subscribe, syncController.getState);
}

function providersOf(user: Session['user']): string[] {
  const listed = (user.app_metadata as { providers?: unknown } | undefined)?.providers;
  if (Array.isArray(listed)) return listed.filter((p): p is string => typeof p === 'string');
  const one = (user.app_metadata as { provider?: unknown } | undefined)?.provider;
  return typeof one === 'string' ? [one] : [];
}

const userOf = (session: Session): AccountUser => ({
  id: session.user.id,
  email: session.user.email ?? null,
  createdAt: session.user.created_at ?? null,
  providers: providersOf(session.user),
});

/**
 * Opening the on-phone database normally takes milliseconds. Past this, something is wrong
 * (storage blocked or full), and start-up says so instead of waiting on a black screen.
 */
export const DB_OPEN_LIMIT_MS = 10_000;

async function openDatabase() {
  markStage('opening your data on this phone');
  await withTimeout(db.open(), DB_OPEN_LIMIT_MS, 'opening your data on this phone');
  markStage('loading the exercise library');
}

async function openGuestSpace() {
  syncController.stop();
  syncingFor = null;
  switchDatabase(GUEST_DB_NAME);
  await openDatabase();
  await ensureSystemExercises(db);
}

async function openAccountSpace(user: AccountUser, sync = true) {
  switchDatabase(accountDbName(user.id), { syncEnabled: true });
  await openDatabase();
  // The built-in library is local reference data. Demo data is loaded only in development and
  // in end-to-end tests; it stays on the device either way, because only `origin: 'user'`
  // records are ever sent to the server.
  await autoloadDemoIfFirstRun(db, AUTOLOAD_ON_FIRST_OPEN);
  await ensureSystemExercises(db);
  if (sync) startSync(user);
}

/** The account sync is running for, so a confirmed session never starts it twice. */
let syncingFor: string | null = null;

function startSync(user: AccountUser) {
  if (!supabase || syncingFor === user.id) return;
  syncingFor = user.id;
  void syncController.start(db, new SupabaseRemote(supabase), user.id);
}

let applying: Promise<void> = Promise.resolve();

/** Opens the right database for a session change. Changes are applied one at a time. */
function applySession(session: Session | null) {
  return applyUser(session ? userOf(session) : null);
}

/**
 * `sync: false` opens the person's data without syncing yet: used while their saved session is
 * still being confirmed, so nothing is sent or pulled before the server accepts it.
 */
function applyUser(user: AccountUser | null, { sync = true } = {}) {
  // One failed change must never block every later one (the chain would stay rejected and the
  // app would wait on its opening screen for good), so each change starts after the last one
  // settles, whether it worked or not. The caller still gets this change's own error.
  const next = applying
    .catch(() => undefined)
    .then(async () => {
      if (user && state.user?.id !== user.id) await openAccountSpace(user, sync);
      // The same person, now confirmed (a refresh that finished late, or came back online).
      else if (user && sync) startSync(user);
      if (!user && (state.user || db.name !== GUEST_DB_NAME)) await openGuestSpace();
      setState({ status: user ? 'signedIn' : 'signedOut', user });
    });
  applying = next;
  return next;
}

/**
 * How long opening the app waits for the saved session to be confirmed. Confirming can mean
 * refreshing it over the network, which on a slow connection took seconds of black screen.
 */
export const SESSION_WAIT_MS = 800;

/**
 * With no saved session, restoring is a storage read and takes no time. If it still has not
 * answered by now, the app opens signed out rather than waiting; a session that turns up later
 * signs the person in through the auth listener.
 */
export const SESSION_LIMIT_MS = 5_000;

/** The person whose session is saved on this device, read straight from storage. */
export function storedUser(
  storage: Pick<Storage, 'length' | 'key' | 'getItem'>,
): AccountUser | null {
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i) ?? '';
      if (!/^sb-.+-auth-token$/.test(key)) continue;
      const saved = JSON.parse(storage.getItem(key) ?? 'null') as {
        user?: { id?: unknown; email?: unknown; created_at?: unknown };
      } | null;
      const id = saved?.user?.id;
      if (typeof id === 'string' && id)
        return {
          id,
          email: typeof saved?.user?.email === 'string' ? saved.user.email : null,
          createdAt:
            typeof saved?.user?.created_at === 'string' ? saved.user.created_at : undefined,
        };
    }
  } catch {
    // Storage blocked or unreadable: wait for the session as before.
  }
  return null;
}

/** Restores a saved session before the first render, so the right data shows immediately. */
export async function initAccount(): Promise<void> {
  if (!supabase) {
    await openGuestSpace();
    return;
  }
  // Listening first, so sign-in changes are still followed if opening the data below fails.
  supabase.auth.onAuthStateChange((event, next) => {
    if (event === 'PASSWORD_RECOVERY') setState({ recovery: true });
    // Supabase advises against awaiting its own calls inside this callback.
    setTimeout(() => void applySession(next).catch(startupFailed), 0);
  });
  const restored = supabase.auth.getSession().then(
    (r) => r.data.session,
    (err: unknown) => {
      console.error('Could not restore the session', err);
      return null;
    },
  );
  let saved: AccountUser | null = null;
  try {
    saved = storedUser(window.localStorage);
  } catch {
    // No storage: wait for the session.
  }
  markStage('restoring your sign-in');
  const session = await Promise.race([
    restored,
    new Promise<undefined | null>((r) =>
      setTimeout(() => r(saved ? undefined : null), saved ? SESSION_WAIT_MS : SESSION_LIMIT_MS),
    ),
  ]);
  if (session === undefined && saved) {
    // Still confirming the saved session (a slow network): open this person's data now. The
    // refresh finishes in the background; if the session turns out to be gone, the sign-out
    // event below takes them to sign in.
    await applyUser(saved, { sync: false });
    void restored.then((s) => {
      if (!s) return;
      if (s.user.id === saved.id) {
        // Confirmed: the data already open is theirs, so syncing can start.
        void applying.catch(() => undefined).then(() => startSync(userOf(s)));
      } else void applySession(s).catch(startupFailed);
    });
  } else {
    if (!session) await openGuestSpace();
    await applySession(session ?? null);
  }
}

export class AccountError extends Error {}

function requireClient() {
  if (!supabase) throw new AccountError('Accounts are not available in this version of the app.');
  return supabase;
}

/** Plain-language messages for the errors people actually hit. */
function friendly(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'That email and password do not match.';
  if (/email not confirmed/i.test(message))
    return 'Confirm your email first. We can send you a new code.';
  if (/token has expired|invalid|otp_expired/i.test(message) && /token|otp|code/i.test(message))
    return 'That code is wrong or has expired. Check the latest email, or send a new code.';
  if (/signups not allowed|otp_disabled|user not found/i.test(message))
    return 'There is no account with this email yet. Create one instead.';
  if (/already registered|already been registered|already exists/i.test(message))
    return 'There is already an account with this email. Sign in instead.';
  if (/rate limit|too many/i.test(message))
    return 'Too many attempts. Wait a minute and try again.';
  if (/failed to fetch|network/i.test(message))
    return 'Could not reach the server. Check your connection.';
  if (/password should be|weak password/i.test(message))
    return 'Choose a longer password: at least 8 characters.';
  return message;
}

export const MIN_PASSWORD_LENGTH = 8;

/** Signing in with a password before the email was confirmed: the app offers a new code. */
export class EmailNotConfirmedError extends AccountError {}

export async function signIn(email: string, password: string): Promise<void> {
  const { data, error } = await requireClient().auth.signInWithPassword({ email, password });
  if (error && /email not confirmed/i.test(error.message))
    throw new EmailNotConfirmedError(friendly(error.message));
  if (error) throw new AccountError(friendly(error.message));
  await applySession(data.session);
}

// ---------------------------------------------------------------------------------------------
// Email codes (November 2026): the confirmation and sign-in emails carry a 6-digit code typed
// into the app, so no link has to be opened (links are what spam filters distrust most, and a
// link opens in the browser, not the installed app). The email templates still carry the link
// too, so an email sent to an older version of the app keeps working.
// ---------------------------------------------------------------------------------------------

/** Supabase sends 6 digits by default; the project can be set to up to 10. */
export const CODE_MIN = 6;
export const CODE_MAX = 10;

/** Digits only, at most CODE_MAX of them: pasted "123 456" or "Code: 123456" both work. */
export function cleanCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, CODE_MAX);
}

/**
 * Where the link in an email lands, for anyone who opens it instead of typing the code: the
 * same address confirmation links have always used, so the project's allowed redirect list
 * needs nothing new for it.
 */
const linkTarget = () => `${publicOrigin()}/account`;

/**
 * Checks a code from the email and signs in. `signup` confirms a new account; `signin` is the
 * sign-in code, which for an account never confirmed arrives as a confirmation code instead,
 * so that is tried second.
 */
export async function verifyEmailCode(
  email: string,
  code: string,
  kind: 'signup' | 'signin',
): Promise<void> {
  const token = cleanCode(code);
  if (token.length < CODE_MIN) throw new AccountError('Enter the code from the email.');
  const client = requireClient();
  const types = kind === 'signup' ? (['signup'] as const) : (['email', 'signup'] as const);
  let last: string | null = null;
  for (const type of types) {
    const { data, error } = await client.auth.verifyOtp({ email, token, type });
    if (!error && data.session) {
      await applySession(data.session);
      return;
    }
    last = error?.message ?? 'Token has expired or is invalid';
    // Only a wrong or expired code is worth the second try; anything else is reported now.
    if (!/expired|invalid|not found/i.test(last)) break;
  }
  throw new AccountError(friendly(last ?? 'Token has expired or is invalid'));
}

/** Emails a sign-in code to an existing account (never creates one). */
export async function sendSignInCode(email: string): Promise<void> {
  const { error } = await requireClient().auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: linkTarget() },
  });
  if (error) throw new AccountError(friendly(error.message));
}

/** Sends a new confirmation code to an account that has not confirmed its email yet. */
export async function resendSignupCode(email: string): Promise<void> {
  const { error } = await requireClient().auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: linkTarget() },
  });
  if (error) throw new AccountError(friendly(error.message));
}

// ---------------------------------------------------------------------------------------------
// Continue with Google
// ---------------------------------------------------------------------------------------------

/**
 * An app added to the home screen on iPhone. Google's page opens in a separate browser sheet
 * there, and the sign-in would stay in that sheet instead of reaching the app, so the button is
 * not offered in it (email code and password work everywhere).
 */
export function isIosHomeScreenApp(nav: Navigator | undefined = globalThis.navigator): boolean {
  return !!nav && (nav as Navigator & { standalone?: boolean }).standalone === true;
}

/** The query that marks a return from Google, so the sign-in page can finish what sign-up does. */
export const GOOGLE_RETURN = 'via=google';

/** Leaves for Google's sign-in page; the app opens again at sign-in, already signed in. */
export async function signInWithGoogle(next: string): Promise<void> {
  const { error } = await requireClient().auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/sign-in?${GOOGLE_RETURN}&next=${encodeURIComponent(next)}`,
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) throw new AccountError(friendly(error.message));
}

// ---------------------------------------------------------------------------------------------
// Store apps (docs/store-apps.md): Sign in with Apple and Google, finished here with Supabase.
// The native parts live in nativeSignIn.ts, loaded only in the store build.
// ---------------------------------------------------------------------------------------------

/**
 * Signs in with a token from the phone's own sign-in (Apple). `nonce` is the original one; the
 * token carries its SHA-256, which Supabase checks.
 */
export async function signInWithIdToken(
  provider: 'apple' | 'google',
  token: string,
  nonce: string,
): Promise<void> {
  const { data, error } = await requireClient().auth.signInWithIdToken({ provider, token, nonce });
  if (error) throw new AccountError(friendly(error.message));
  await applySession(data.session);
}

/** The Google sign-in page (through Supabase) that returns to `redirectTo` in the app. */
export async function googleSignInUrl(redirectTo: string): Promise<string> {
  const { data, error } = await requireClient().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error || !data.url)
    throw new AccountError(friendly(error?.message ?? 'Could not open Google.'));
  return data.url;
}

export type AuthRedirect =
  | { kind: 'tokens'; accessToken: string; refreshToken: string }
  | { kind: 'code'; code: string }
  | { kind: 'error'; message: string };

/** What a sign-in page sent back: tokens (in the hash), a code (in the query) or an error. */
export function parseAuthRedirect(url: string): AuthRedirect {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: 'error', message: 'Sign-in did not finish. Try again.' };
  }
  const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
  const query = parsed.searchParams;
  const read = (key: string) => hash.get(key) ?? query.get(key);
  const failure = read('error_description') ?? read('error');
  if (failure) return { kind: 'error', message: failure.replace(/\+/g, ' ') };
  const accessToken = read('access_token');
  const refreshToken = read('refresh_token');
  if (accessToken && refreshToken) return { kind: 'tokens', accessToken, refreshToken };
  const code = query.get('code');
  if (code) return { kind: 'code', code };
  return { kind: 'error', message: 'Sign-in did not finish. Try again.' };
}

/** Finishes a sign-in from the address the sign-in page returned to. */
export async function finishAuthRedirect(url: string): Promise<void> {
  const back = parseAuthRedirect(url);
  const auth = requireClient().auth;
  if (back.kind === 'error') throw new AccountError(friendly(back.message));
  const { data, error } =
    back.kind === 'tokens'
      ? await auth.setSession({ access_token: back.accessToken, refresh_token: back.refreshToken })
      : await auth.exchangeCodeForSession(back.code);
  if (error) throw new AccountError(friendly(error.message));
  await applySession(data.session);
}

/** An account made in the last few minutes: someone who just signed up through Google. */
export function isBrandNew(createdAt: string | null | undefined, now = Date.now()): boolean {
  if (!createdAt) return false;
  const made = Date.parse(createdAt);
  return Number.isFinite(made) && now - made >= -60_000 && now - made < 10 * 60_000;
}

/** Returns 'confirm' when the project requires email confirmation before the first sign-in. */
export async function signUp(email: string, password: string): Promise<'signedIn' | 'confirm'> {
  if (password.length < MIN_PASSWORD_LENGTH)
    throw new AccountError('Choose a longer password: at least 8 characters.');
  const { data, error } = await requireClient().auth.signUp({
    email,
    password,
    options: { emailRedirectTo: linkTarget() },
  });
  if (error && /already registered|already been registered|already exists/i.test(error.message))
    throw new AccountExistsError();
  if (error) throw new AccountError(friendly(error.message));
  if (data.session) {
    await applySession(data.session);
    return 'signedIn';
  }
  if (isExistingAccount(data.user)) throw new AccountExistsError();
  return 'confirm';
}

/** Signing up with an email that already has an account. */
export class AccountExistsError extends AccountError {
  constructor() {
    super('There is already an account with this email. Sign in instead.');
  }
}

/**
 * With email confirmation on, Supabase does not say an email is taken (so addresses cannot be
 * probed by the error). It answers with a stand-in user that has no sign-in identities and no
 * session. A real new account always has its email identity.
 */
export function isExistingAccount(user: { identities?: unknown[] | null } | null): boolean {
  return !!user && Array.isArray(user.identities) && user.identities.length === 0;
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await requireClient().auth.resetPasswordForEmail(email, {
    redirectTo: `${publicOrigin()}/reset-password`,
  });
  // Rate limits are worth reporting; "no such user" is not, so accounts cannot be probed.
  if (error && /rate limit|too many|failed to fetch|network/i.test(error.message))
    throw new AccountError(friendly(error.message));
}

export async function updatePassword(password: string): Promise<void> {
  if (password.length < MIN_PASSWORD_LENGTH)
    throw new AccountError('Choose a longer password: at least 8 characters.');
  const { error } = await requireClient().auth.updateUser({ password });
  if (error) throw new AccountError(friendly(error.message));
  setState({ recovery: false });
}

/**
 * Signs out. The account's local copy is removed only when every change has reached the
 * server; otherwise it stays on the device so nothing unsynced is lost, and syncs at the
 * next sign-in.
 */
export async function signOut(): Promise<{ removedLocalCopy: boolean }> {
  const client = requireClient();
  const user = state.user;
  // The real number of changes still waiting, counted now, never the last sync's figure (which
  // is 0 before the first count and would delete unsynced work). Unknown counts as waiting.
  const pending = user ? await unsyncedChanges(user.id) : 0;
  // Store apps: this phone stops getting the account's pushes (needs the session, so first).
  if (__NATIVE__) {
    await import('./push')
      .then((m) => m.forgetPushDevice())
      .catch((err: unknown) => console.error('Push device not removed', err));
  }
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) throw new AccountError(friendly(error.message));
  await applySession(null);
  if (user && pending === 0) {
    await Dexie.delete(accountDbName(user.id));
    return { removedLocalCopy: true };
  }
  return { removedLocalCopy: false };
}

/** Changes on this phone not yet on the server for this account, or -1 when it cannot tell. */
export async function unsyncedChanges(userId: string): Promise<number> {
  try {
    if (db.name !== accountDbName(userId)) return -1;
    return await db.outbox.count();
  } catch {
    return -1;
  }
}

/** Removes what this phone kept for one account outside its database (chat, reports, badges). */
function forgetDeviceKeys(userId: string) {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('overload.') && k.includes(userId)) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
  } catch {
    // Nothing more to remove.
  }
}

/**
 * Deletes through the `account` function, which also ends a Sign in with Apple link (Apple's
 * rule). Where that function is not deployed yet (404) it falls back to the database call, which
 * deletes the same way, without the Apple step. Any other failure is reported, never retried
 * another way, so an account is never deleted twice or half-way.
 */
async function deleteOnServer(
  client: ReturnType<typeof requireClient>,
): Promise<{ error: { message: string } | null }> {
  const { error } = await client.functions.invoke('account/delete', { body: {} });
  if (!error) return { error: null };
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.status === 'number') {
    if (ctx.status === 404) return client.rpc('delete_my_account');
    let message = 'Something went wrong. Try again.';
    try {
      const json = (await ctx.json()) as { error?: string };
      if (json?.error) message = json.error;
    } catch {
      // Keep the general message.
    }
    return { error: { message } };
  }
  return { error: { message: 'Could not reach the server. Check your connection and try again.' } };
}

/**
 * Deletes the account on the server (every row it owns goes with it) and then this device's
 * copy. Autopay is stopped at Razorpay first: the server refuses to delete an account that can
 * still be charged, so a deleted account never keeps paying. Photos and guest data on the
 * device are not touched. Cannot be undone.
 */
export async function deleteAccount(): Promise<void> {
  const client = requireClient();
  const user = state.user;
  if (!user) throw new AccountError('Sign in first.');
  let { error } = await deleteOnServer(client);
  if (error && /cancel_autopay_first/.test(error.message)) {
    try {
      const { cancelPlan } = await import('./billing');
      await cancelPlan();
    } catch {
      throw new AccountError(
        'Your autopay could not be stopped, so your account was not deleted. Check your connection and try again.',
      );
    }
    ({ error } = await deleteOnServer(client));
  }
  if (error)
    throw new AccountError(
      /cancel_autopay_first/.test(error.message)
        ? 'Your autopay is still on, so your account was not deleted. Turn renewal off on the Pro page, then try again.'
        : friendly(error.message),
    );
  syncController.stop();
  await client.auth.signOut({ scope: 'local' });
  await applySession(null);
  await Dexie.delete(accountDbName(user.id));
  forgetDeviceKeys(user.id);
}
