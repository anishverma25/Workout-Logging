import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  appleClientSecret,
  handleAppleLink,
  handleDeleteAccount,
  type AccountDeps,
  type AppleSignInConfig,
} from '../../../supabase/functions/_shared/appleAccount';
import { jwsPayload } from '../../../supabase/functions/_shared/storeBilling';
import { createTestServer, type TestServer } from '@/test/server';

/**
 * Sign in with Apple on the server, against real Postgres and a stand-in for appleid.apple.com:
 * the code is traded only for this person's own Apple account, the token is kept out of the
 * app's reach, and deleting the account revokes it, while deleting never fails on Apple.
 */
let server: TestServer;
let apple: AppleSignInConfig;
let publicKey: CryptoKey;

const b64u = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (payload: unknown) => `${b64u('{"alg":"RS256"}')}.${b64u(JSON.stringify(payload))}.sig`;

interface Calls {
  posts: { path: string; form: Record<string, string> }[];
}

function deps(
  userId: string,
  opts: {
    calls?: Calls;
    appleSub?: string | null;
    tokenFor?: string;
    appleDown?: boolean;
    withApple?: boolean;
  } = {},
): AccountDeps {
  const calls = opts.calls ?? { posts: [] };
  return {
    apple: opts.withApple === false ? null : apple,
    async applePost(path, form) {
      calls.posts.push({ path, form });
      if (opts.appleDown) throw new Error('network');
      if (path === '/auth/token') {
        if (form.code === 'bad') return { status: 400, body: { error: 'invalid_grant' } };
        return {
          status: 200,
          body: {
            refresh_token: `rt-${form.code}`,
            id_token: jwt({ sub: opts.tokenFor ?? 'apple-sub-1', aud: apple.clientId }),
          },
        };
      }
      return { status: 200, body: null };
    },
    async rpc(fn, args) {
      const keys = Object.keys(args);
      const sql = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
      return server.pg.transaction(async (tx) => {
        await tx.exec('set local role service_role');
        const res = await tx.query<{ r: unknown }>(
          sql,
          keys.map((k) => args[k]),
        );
        return res.rows[0]?.r ?? null;
      });
    },
    async appleSubs() {
      return opts.appleSub === null ? [] : [opts.appleSub ?? 'apple-sub-1'];
    },
    async deleteAsUser() {
      try {
        await server.asUser(userId, (tx) => tx.query('select public.delete_my_account()'));
        return null;
      } catch (err) {
        return (err as Error).message;
      }
    },
  };
}

const saved = async (userId: string) =>
  (
    await server.pg.query<{ refresh_token: string }>(
      'select refresh_token from public.apple_sign_in_tokens where user_id = $1',
      [userId],
    )
  ).rows[0]?.refresh_token ?? null;

const exists = async (userId: string) =>
  (await server.pg.query('select 1 from auth.users where id = $1', [userId])).rows.length === 1;

beforeAll(async () => {
  server = await createTestServer();
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  publicKey = pair.publicKey;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let bin = '';
  for (const b of der) bin += String.fromCharCode(b);
  apple = {
    teamId: '288632Y6V5',
    keyId: 'B85V25R63M',
    privateKey: `-----BEGIN PRIVATE KEY-----\n${btoa(bin)}\n-----END PRIVATE KEY-----`,
    clientId: 'in.macrotrophy.app',
  };
});
afterAll(() => server.close());

describe('Sign in with Apple on the server', () => {
  it('signs the client secret the way Apple asks: team, key, app, short-lived', async () => {
    const now = new Date('2026-12-15T10:00:00Z');
    const secret = await appleClientSecret(apple, now);
    const [h, p, s] = secret.split('.');
    expect(JSON.parse(atob(h!))).toEqual({ alg: 'ES256', kid: 'B85V25R63M' });
    expect(jwsPayload(secret)).toMatchObject({
      iss: '288632Y6V5',
      sub: 'in.macrotrophy.app',
      aud: 'https://appleid.apple.com',
    });
    const claims = jwsPayload<{ iat: number; exp: number }>(secret)!;
    expect(claims.exp - claims.iat).toBeLessThanOrEqual(15_777_000);
    const sig = Uint8Array.from(
      atob(s!.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s!.length % 4)) % 4)),
      (c) => c.charCodeAt(0),
    );
    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        publicKey,
        sig,
        new TextEncoder().encode(`${h}.${p}`),
      ),
    ).toBe(true);
  });

  it('keeps the token only for the Apple account this person signs in with', async () => {
    const user = await server.createUser('apple-link@example.com');
    expect((await handleAppleLink(deps(user), user, { code: '' })).status).toBe(400);
    expect((await handleAppleLink(deps(user), user, { code: 'bad' })).status).toBe(400);
    // A code from someone else's Apple ID.
    const stolen = await handleAppleLink(deps(user, { tokenFor: 'someone-else' }), user, {
      code: 'c1',
    });
    expect(stolen.status).toBe(403);
    expect(await saved(user)).toBeNull();
    // An account that never signed in with Apple.
    expect(
      (await handleAppleLink(deps(user, { appleSub: null }), user, { code: 'c2' })).status,
    ).toBe(403);
    // Their own: kept, and a later sign-in replaces it.
    expect((await handleAppleLink(deps(user), user, { code: 'c3' })).body).toEqual({
      linked: true,
    });
    await handleAppleLink(deps(user), user, { code: 'c4' });
    expect(await saved(user)).toBe('rt-c4');
    expect(
      (await handleAppleLink(deps(user, { withApple: false }), user, { code: 'c5' })).status,
    ).toBe(503);
  });

  it('deleting the account revokes the Apple link, after the account is gone', async () => {
    const user = await server.createUser('apple-delete@example.com');
    await handleAppleLink(deps(user), user, { code: 'del' });
    const calls: Calls = { posts: [] };
    const res = await handleDeleteAccount(deps(user, { calls }), user);
    expect(res).toEqual({ status: 200, body: { deleted: true, appleRevoked: true } });
    expect(await exists(user)).toBe(false);
    expect(await saved(user)).toBeNull();
    const revoke = calls.posts.find((c) => c.path === '/auth/revoke')!;
    expect(revoke.form).toMatchObject({
      client_id: 'in.macrotrophy.app',
      token: 'rt-del',
      token_type_hint: 'refresh_token',
    });
  });

  it('deleting never fails on Apple, and never revokes when the account stays', async () => {
    const down = await server.createUser('apple-down@example.com');
    await handleAppleLink(deps(down), down, { code: 'down' });
    const res = await handleDeleteAccount(deps(down, { appleDown: true }), down);
    expect(res.body).toEqual({ deleted: true, appleRevoked: false });
    expect(await exists(down)).toBe(false);

    // No Apple sign-in, no key: an ordinary delete.
    const plain = await server.createUser('apple-none@example.com');
    const calls: Calls = { posts: [] };
    expect(
      (await handleDeleteAccount(deps(plain, { calls, withApple: false }), plain)).body,
    ).toEqual({ deleted: true, appleRevoked: false });
    expect(calls.posts).toEqual([]);

    // Autopay still on: refused, nothing revoked, the token kept.
    const paying = await server.createUser('apple-autopay@example.com');
    await handleAppleLink(deps(paying), paying, { code: 'pay' });
    await server.pg.query(
      `update public.subscriptions set razorpay_subscription_id = 'sub_x', billing_kind = 'subscription',
         razorpay_status = 'active', cancel_at_period_end = false where user_id = $1`,
      [paying],
    );
    const held: Calls = { posts: [] };
    const refused = await handleDeleteAccount(deps(paying, { calls: held }), paying);
    expect(refused).toEqual({ status: 409, body: { error: 'cancel_autopay_first' } });
    expect(held.posts).toEqual([]);
    expect(await exists(paying)).toBe(true);
    expect(await saved(paying)).toBe('rt-pay');
  });

  it('keeps the tokens and their functions closed to the app', async () => {
    const user = await server.createUser('apple-sneaky@example.com');
    for (const sql of [
      'select * from public.apple_sign_in_tokens',
      `insert into public.apple_sign_in_tokens (user_id, refresh_token, client_id) values ('${user}', 'x', 'y')`,
      `select public.apple_token_get('${user}')`,
      `select public.apple_token_save('${user}', 'x', 'y')`,
    ]) {
      await expect(
        server.asUser(user, (tx) => tx.query(sql)),
        sql,
      ).rejects.toThrow();
    }
  });
});
