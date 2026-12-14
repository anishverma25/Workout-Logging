import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  appleToken,
  handleAppleNotification,
  handleStoreVerify,
  jwsPayload,
  type AppleConfig,
  type StoreDeps,
} from '../../../supabase/functions/_shared/storeBilling';
import { createTestServer, type TestServer } from '@/test/server';

/**
 * App Store purchases against real Postgres with the migrations and a stand-in for Apple's App
 * Store Server API. Covers: Pro only from what Apple says, never from the phone; the purchase
 * belongs to the account that bought it; refunds take back only the store's Pro; Razorpay Pro is
 * never shortened; notifications are looked up again; the functions are closed to the app.
 */
let server: TestServer;
let apple: AppleConfig;
let publicKey: CryptoKey;
const DAY = 86_400_000;

const b64u = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Apple's signed data, as the API returns it (the signature is not read; it came from Apple). */
const jws = (payload: unknown) => `${b64u('{"alg":"ES256"}')}.${b64u(JSON.stringify(payload))}.sig`;

interface FakeTxn {
  transactionId: string;
  originalTransactionId: string;
  productId: string;
  expiresDate: number;
  appAccountToken?: string;
  bundleId?: string;
  revocationDate?: number;
  env: 'production' | 'sandbox';
  status: number;
  autoRenewStatus: number;
  gracePeriodExpiresDate?: number;
}
const apple_db = new Map<string, FakeTxn>();
const calls: { env: string; path: string; token: string }[] = [];
let counter = 1000;

function buy(user: string, opts: Partial<FakeTxn> = {}): FakeTxn {
  const id = String(++counter);
  const t: FakeTxn = {
    transactionId: id,
    originalTransactionId: id,
    productId: 'in.macrotrophy.app.pro.monthly',
    expiresDate: Date.now() + 30 * DAY,
    appAccountToken: user,
    env: 'sandbox',
    status: 1,
    autoRenewStatus: 1,
    ...opts,
  };
  apple_db.set(t.transactionId, t);
  return t;
}

function deps(withApple = true): StoreDeps {
  return {
    apple: withApple ? apple : null,
    async appleGet(env, path, token) {
      calls.push({ env, path, token });
      const id = decodeURIComponent(/\/inApps\/v1\/subscriptions\/(.+)$/.exec(path)?.[1] ?? '');
      const t =
        apple_db.get(id) ?? [...apple_db.values()].find((x) => x.originalTransactionId === id);
      if (!t || t.env !== env) return { status: 404, body: { errorCode: 4040010 } };
      return {
        status: 200,
        body: {
          bundleId: t.bundleId ?? apple.bundleId,
          data: [
            {
              subscriptionGroupIdentifier: '1',
              lastTransactions: [
                {
                  originalTransactionId: t.originalTransactionId,
                  status: t.status,
                  signedTransactionInfo: jws({
                    transactionId: t.transactionId,
                    originalTransactionId: t.originalTransactionId,
                    bundleId: t.bundleId ?? apple.bundleId,
                    productId: t.productId,
                    expiresDate: t.expiresDate,
                    revocationDate: t.revocationDate,
                    appAccountToken: t.appAccountToken,
                    environment: t.env === 'sandbox' ? 'Sandbox' : 'Production',
                    type: 'Auto-Renewable Subscription',
                  }),
                  signedRenewalInfo: jws({
                    autoRenewStatus: t.autoRenewStatus,
                    gracePeriodExpiresDate: t.gracePeriodExpiresDate,
                  }),
                },
              ],
            },
          ],
        },
      };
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
  };
}

const mine = async (userId: string) =>
  (
    await server.asUser(userId, (tx) =>
      tx.query<{ s: Record<string, unknown> }>('select public.get_my_subscription() as s'),
    )
  ).rows[0]!.s;

const notify = (t: FakeTxn, type = 'DID_RENEW') =>
  handleAppleNotification(
    deps(),
    JSON.stringify({
      signedPayload: jws({
        notificationType: type,
        data: {
          bundleId: apple.bundleId,
          environment: t.env === 'sandbox' ? 'Sandbox' : 'Production',
          signedTransactionInfo: jws({
            transactionId: t.transactionId,
            originalTransactionId: t.originalTransactionId,
          }),
        },
      }),
    }),
  );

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
  const body = btoa(bin).replace(/.{64}/g, '$&\n');
  apple = {
    keyId: 'KEY123',
    issuerId: '57246542-96fe-1a63-e053-0824d011072a',
    privateKey: `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`,
    bundleId: 'in.macrotrophy.app',
  };
});
afterAll(() => server.close());

describe('App Store server token', () => {
  it('is an ES256 JWT Apple accepts: our key id, issuer, audience and bundle', async () => {
    const now = new Date('2026-12-14T10:00:00Z');
    const token = await appleToken(apple, now);
    const [h, p, s] = token.split('.');
    expect(JSON.parse(atob(h!.replace(/-/g, '+').replace(/_/g, '/')))).toEqual({
      alg: 'ES256',
      kid: 'KEY123',
      typ: 'JWT',
    });
    const payload = jwsPayload(token)!;
    expect(payload).toMatchObject({
      iss: apple.issuerId,
      aud: 'appstoreconnect-v1',
      bid: 'in.macrotrophy.app',
      iat: now.getTime() / 1000,
    });
    expect((payload.exp as number) - (payload.iat as number)).toBeLessThanOrEqual(3600);
    const sig = Uint8Array.from(
      atob(s!.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s!.length % 4)) % 4)),
      (c) => c.charCodeAt(0),
    );
    expect(sig.length).toBe(64);
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      sig,
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(valid).toBe(true);
  });

  it('reads a key pasted with literal \\n, as some secret stores keep it', async () => {
    const flat = { ...apple, privateKey: apple.privateKey.replace(/\n/g, '\\n') };
    await expect(appleToken(flat, new Date())).resolves.toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
  });
});

describe('store purchases', () => {
  it('a sandbox purchase gives Pro to the date Apple says, and the snapshot shows the store', async () => {
    const user = await server.createUser('ios-buyer@example.com');
    const t = buy(user);
    const res = await handleStoreVerify(deps(), user, {
      store: 'app_store',
      transactionId: t.transactionId,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ active: true, environment: 'sandbox' });
    // Production first, then the sandbox.
    expect(calls.slice(-2).map((c) => c.env)).toEqual(['production', 'sandbox']);
    const s = await mine(user);
    expect(s.status).toBe('active');
    expect(new Date(s.pro_expires_at as string).getTime()).toBe(t.expiresDate);
    expect(s.store).toBe('app_store');
    expect(s.store_product).toBe('in.macrotrophy.app.pro.monthly');
    expect(s.store_will_renew).toBe(true);
    // Server-side Pro checks agree.
    const paid = await server.pg.query<{ p: boolean }>('select public.community_is_paid($1) as p', [
      user,
    ]);
    expect(paid.rows[0]!.p).toBe(true);
  });

  it('never believes the phone: an unknown id, another app or another account gives nothing', async () => {
    const user = await server.createUser('ios-careful@example.com');
    const other = await server.createUser('ios-other@example.com');
    expect(
      (await handleStoreVerify(deps(), user, { store: 'app_store', transactionId: '999999' }))
        .status,
    ).toBe(404);
    expect(
      (await handleStoreVerify(deps(), user, { store: 'app_store', transactionId: 'abc' })).status,
    ).toBe(400);
    expect(
      (await handleStoreVerify(deps(), user, { store: 'razorpay', transactionId: '1' })).status,
    ).toBe(400);
    const wrongApp = buy(user, { bundleId: 'com.someone.else' });
    expect(
      (
        await handleStoreVerify(deps(), user, {
          store: 'app_store',
          transactionId: wrongApp.transactionId,
        })
      ).status,
    ).toBe(400);
    const wrongProduct = buy(user, { productId: 'in.macrotrophy.app.coins' });
    expect(
      (
        await handleStoreVerify(deps(), user, {
          store: 'app_store',
          transactionId: wrongProduct.transactionId,
        })
      ).status,
    ).toBe(400);
    const theirs = buy(other);
    const res = await handleStoreVerify(deps(), user, {
      store: 'app_store',
      transactionId: theirs.transactionId,
    });
    expect(res.status).toBe(409);
    const s = await mine(user);
    expect(s.store).toBeNull();
    expect(s.pro_expires_at).toBeNull();
  });

  it('one Apple subscription stays with the account that bought it', async () => {
    const a = await server.createUser('ios-owner@example.com');
    const b = await server.createUser('ios-second@example.com');
    const t = buy(a);
    expect(
      (await handleStoreVerify(deps(), a, { store: 'app_store', transactionId: t.transactionId }))
        .status,
    ).toBe(200);
    // Even if Apple's token were to name b, the stored owner wins.
    const res = await deps().rpc('billing_store_apply', {
      p_user: b,
      p_store: 'app_store',
      p_original: t.originalTransactionId,
      p_product: t.productId,
      p_plan: 'monthly',
      p_environment: 'sandbox',
      p_expires_at: new Date(t.expiresDate).toISOString(),
      p_will_renew: true,
      p_revoked: false,
    });
    expect(res).toMatchObject({ ok: false, reason: 'other_account' });
    expect((await mine(b)).pro_expires_at).toBeNull();
  });

  it('never shortens Pro paid on the website, and a refund takes back only the store Pro', async () => {
    const user = await server.createUser('ios-both@example.com');
    const web = new Date(Date.now() + 200 * DAY);
    await server.pg.query(
      `update public.subscriptions set status = 'active', pro_started_at = now(), pro_expires_at = $2 where user_id = $1`,
      [user, web.toISOString()],
    );
    const t = buy(user);
    await handleStoreVerify(deps(), user, { store: 'app_store', transactionId: t.transactionId });
    expect(new Date((await mine(user)).pro_expires_at as string).getTime()).toBe(web.getTime());
    // Refunded: website Pro stays.
    t.status = 5;
    t.revocationDate = Date.now();
    expect((await notify(t, 'REFUND')).status).toBe(200);
    const s = await mine(user);
    expect(new Date(s.pro_expires_at as string).getTime()).toBe(web.getTime());
    expect(s.store_will_renew).toBe(false);

    // Store only: a refund ends Pro now.
    const solo = await server.createUser('ios-refund@example.com');
    const t2 = buy(solo);
    await handleStoreVerify(deps(), solo, { store: 'app_store', transactionId: t2.transactionId });
    t2.status = 5;
    t2.revocationDate = Date.now();
    await notify(t2, 'REFUND');
    const after = await mine(solo);
    expect(new Date(after.pro_expires_at as string).getTime()).toBeLessThanOrEqual(Date.now());
    const paid = await server.pg.query<{ p: boolean }>(
      `select (s.pro_expires_at > now()) as p from public.subscriptions s where s.user_id = $1`,
      [solo],
    );
    expect(paid.rows[0]!.p).toBe(false);
  });

  it('renewals, grace periods and turning off renew arrive by notification, looked up again', async () => {
    const user = await server.createUser('ios-renew@example.com');
    const t = buy(user);
    await handleStoreVerify(deps(), user, { store: 'app_store', transactionId: t.transactionId });
    // Apple renews: a new transaction id, same original.
    const next = { ...t, transactionId: String(++counter), expiresDate: t.expiresDate + 30 * DAY };
    apple_db.set(next.transactionId, next);
    apple_db.delete(t.transactionId);
    const before = calls.length;
    expect((await notify(next)).body).toMatchObject({ applied: true });
    expect(calls.length).toBeGreaterThan(before);
    expect(new Date((await mine(user)).pro_expires_at as string).getTime()).toBe(next.expiresDate);

    // A billing problem with grace: Pro runs to the grace date.
    next.status = 4;
    next.gracePeriodExpiresDate = next.expiresDate + 16 * DAY;
    await notify(next, 'DID_FAIL_TO_RENEW');
    expect(new Date((await mine(user)).pro_expires_at as string).getTime()).toBe(
      next.gracePeriodExpiresDate,
    );

    // Renew turned off: Pro kept to the end, will_renew false.
    next.status = 1;
    next.autoRenewStatus = 0;
    await notify(next, 'DID_CHANGE_RENEWAL_STATUS');
    expect((await mine(user)).store_will_renew).toBe(false);
  });

  it('a notification cannot grant Pro on its own say-so', async () => {
    const user = await server.createUser('ios-forged@example.com');
    // Claims a transaction Apple does not know.
    const forged = await handleAppleNotification(
      deps(),
      JSON.stringify({
        signedPayload: jws({
          notificationType: 'SUBSCRIBED',
          data: {
            bundleId: apple.bundleId,
            signedTransactionInfo: jws({
              transactionId: '424242',
              originalTransactionId: '424242',
              appAccountToken: user,
              expiresDate: Date.now() + 365 * DAY,
            }),
          },
        }),
      }),
    );
    expect(forged.status).toBe(200);
    expect(forged.body).toMatchObject({ ignored: 'not_found' });
    expect((await mine(user)).pro_expires_at).toBeNull();
    expect((await handleAppleNotification(deps(), 'not json')).status).toBe(400);
    const test = await handleAppleNotification(
      deps(),
      JSON.stringify({ signedPayload: jws({ notificationType: 'TEST' }) }),
    );
    expect(test.body).toMatchObject({ ignored: 'test' });
  });

  it('a first notification for a purchase finds its account by the app account token', async () => {
    const user = await server.createUser('ios-notify-first@example.com');
    const t = buy(user);
    expect((await notify(t, 'SUBSCRIBED')).body).toMatchObject({ applied: true });
    expect((await mine(user)).store).toBe('app_store');
    // A token naming nobody is ignored without an error, so Apple does not retry forever.
    const ghost = buy('8c8f3c1e-1111-4222-8333-944455556666');
    const res = await notify(ghost, 'SUBSCRIBED');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ applied: false, reason: 'no_account' });
  });

  it('says plainly when purchases are not set up', async () => {
    const user = await server.createUser('ios-early@example.com');
    const res = await handleStoreVerify(deps(false), user, {
      store: 'app_store',
      transactionId: '1001',
    });
    expect(res.status).toBe(503);
  });

  it('keeps the store functions and table closed to the app', async () => {
    const user = await server.createUser('ios-sneaky@example.com');
    for (const sql of [
      `select * from public.store_subscriptions`,
      `insert into public.store_subscriptions (original_transaction_id, user_id, store, product_id, plan, environment) values ('1', '${user}', 'app_store', 'x', 'monthly', 'sandbox')`,
      `select public.billing_store_apply('${user}', 'app_store', '77', 'in.macrotrophy.app.pro.yearly', 'yearly', 'production', now() + interval '1 year', true, false)`,
      `select public.billing_store_owner('77')`,
      `update public.subscriptions set store_expires_at = now() + interval '1 year', pro_expires_at = now() + interval '1 year'`,
    ]) {
      await expect(
        server.asUser(user, (tx) => tx.query(sql)),
        sql,
      ).rejects.toThrow();
    }
    expect((await mine(user)).pro_expires_at).toBeNull();
  });
});
