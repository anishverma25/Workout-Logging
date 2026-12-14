// Sign in with Apple on the server, shared by the `account` Edge Function and the tests.
// Pure apart from the deps.
//
// - link: the iPhone app sends the one-time authorization code from Apple's sign-in sheet. We
//   trade it with Apple for a refresh token, check that the Apple account in Apple's answer is
//   the one this Macrotrophy account signs in with, and keep the token (migration 0051).
// - delete: deletes the account (as the person, so the database's own checks run), then revokes
//   the Apple token, so the Apple ID no longer lists Macrotrophy. If Apple cannot be reached the
//   account is still deleted: the person asked for that, and it must never fail on Apple.

import { jwsPayload, signEs256Jwt } from './storeBilling.ts';

export interface AppleSignInConfig {
  teamId: string;
  keyId: string;
  /** The Sign in with Apple key (.p8, PEM text). */
  privateKey: string;
  /** The app's bundle ID: what the iPhone app signs in as. */
  clientId: string;
}

export interface AccountDeps {
  apple: AppleSignInConfig | null;
  /** POST a form to appleid.apple.com (/auth/token or /auth/revoke). */
  applePost(
    path: '/auth/token' | '/auth/revoke',
    form: Record<string, string>,
  ): Promise<{ status: number; body: unknown }>;
  /** Service-role database call. */
  rpc(fn: string, args: Record<string, unknown>): Promise<unknown>;
  /** The Apple account ids (`sub`) this user signs in with, from Supabase's identities. */
  appleSubs(userId: string): Promise<string[]>;
  /** Runs delete_my_account as the signed-in person. Returns the database error, if any. */
  deleteAsUser(): Promise<string | null>;
  now?: () => Date;
}

export interface AccountResponse {
  status: number;
  body: Record<string, unknown>;
}

export const APPLE_ID_HOST = 'https://appleid.apple.com';

export async function appleClientSecret(config: AppleSignInConfig, now: Date): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return signEs256Jwt(
    config.privateKey,
    { alg: 'ES256', kid: config.keyId },
    { iss: config.teamId, iat, exp: iat + 5 * 60, aud: APPLE_ID_HOST, sub: config.clientId },
  );
}

/** POST /account/apple-link from the iPhone app right after Sign in with Apple. */
export async function handleAppleLink(
  deps: AccountDeps,
  userId: string,
  body: { code?: unknown },
): Promise<AccountResponse> {
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!code || code.length > 2000) return { status: 400, body: { error: 'Missing code.' } };
  if (!deps.apple) return { status: 503, body: { error: 'Not set up yet.', reason: 'not_ready' } };
  const secret = await appleClientSecret(deps.apple, deps.now?.() ?? new Date());
  const res = await deps.applePost('/auth/token', {
    client_id: deps.apple.clientId,
    client_secret: secret,
    code,
    grant_type: 'authorization_code',
  });
  const answer = (res.body ?? {}) as { refresh_token?: unknown; id_token?: unknown };
  if (res.status !== 200 || typeof answer.refresh_token !== 'string') {
    return { status: 400, body: { error: 'Apple did not accept the code.', reason: 'bad_code' } };
  }
  // The code must belong to this person's own Apple sign-in.
  const sub = jwsPayload<{ sub?: string; aud?: string }>(answer.id_token);
  const subs = await deps.appleSubs(userId);
  if (!sub?.sub || sub.aud !== deps.apple.clientId || !subs.includes(sub.sub)) {
    return {
      status: 403,
      body: { error: 'This Apple account is not yours.', reason: 'not_yours' },
    };
  }
  await deps.rpc('apple_token_save', {
    p_user: userId,
    p_token: answer.refresh_token,
    p_client: deps.apple.clientId,
  });
  return { status: 200, body: { linked: true } };
}

/** POST /account/delete: deletes the account, then ends its Apple sign-in link. */
export async function handleDeleteAccount(
  deps: AccountDeps,
  userId: string,
): Promise<AccountResponse> {
  // Read before deleting: the row goes with the account.
  const saved = (await deps.rpc('apple_token_get', { p_user: userId })) as {
    token?: string;
    client?: string;
  } | null;
  const error = await deps.deleteAsUser();
  if (error) {
    if (/cancel_autopay_first/.test(error))
      return { status: 409, body: { error: 'cancel_autopay_first' } };
    return { status: 400, body: { error } };
  }
  let revoked = false;
  if (saved?.token && deps.apple) {
    try {
      const secret = await appleClientSecret(
        { ...deps.apple, clientId: saved.client || deps.apple.clientId },
        deps.now?.() ?? new Date(),
      );
      const res = await deps.applePost('/auth/revoke', {
        client_id: saved.client || deps.apple.clientId,
        client_secret: secret,
        token: saved.token,
        token_type_hint: 'refresh_token',
      });
      revoked = res.status === 200;
      if (!revoked) console.error('Apple revoke answered', res.status);
    } catch (err) {
      console.error('Apple revoke failed', err);
    }
  }
  return { status: 200, body: { deleted: true, appleRevoked: revoked } };
}
