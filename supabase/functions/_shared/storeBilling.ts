// Store purchases for the iPhone app (App Store), shared by the `billing` Edge Function and the
// tests. Pure apart from the deps: no Deno or Node APIs beyond WebCrypto, atob and btoa.
//
// Trust: the app sends only a transaction id. Everything that grants Pro is read back from
// Apple's App Store Server API with our own signed token, over HTTPS, so nothing the phone says
// is believed. Server notifications are treated the same way: their contents only say which
// transaction to look up again.

export interface AppleConfig {
  keyId: string;
  issuerId: string;
  /** The In-App Purchase key (.p8, PEM text). */
  privateKey: string;
  bundleId: string;
}

export type AppleEnvironment = 'production' | 'sandbox';

export interface StoreDeps {
  apple: AppleConfig | null;
  /** GET a path on the App Store Server API. Returns the status and parsed JSON (or null). */
  appleGet(
    env: AppleEnvironment,
    path: string,
    token: string,
  ): Promise<{ status: number; body: unknown }>;
  rpc(fn: string, args: Record<string, unknown>): Promise<unknown>;
  now?: () => Date;
}

export interface StoreResponse {
  status: number;
  body: Record<string, unknown>;
}

/** Product ids in App Store Connect, and the plan each one is. */
export const STORE_PRODUCTS: Record<string, 'monthly' | 'quarterly' | 'yearly'> = {
  'in.macrotrophy.app.pro.monthly': 'monthly',
  'in.macrotrophy.app.pro.quarterly': 'quarterly',
  'in.macrotrophy.app.pro.yearly': 'yearly',
};

const APPLE_HOSTS: Record<AppleEnvironment, string> = {
  production: 'https://api.storekit.itunes.apple.com',
  sandbox: 'https://api.storekit-sandbox.itunes.apple.com',
};
export const appleUrl = (env: AppleEnvironment, path: string) => `${APPLE_HOSTS[env]}${path}`;

const ok = (body: Record<string, unknown>): StoreResponse => ({ status: 200, body });
const fail = (
  status: number,
  error: string,
  extra: Record<string, unknown> = {},
): StoreResponse => ({
  status,
  body: { error, ...extra },
});

// ---------------------------------------------------------------------------------------------
// Base64url and the App Store Server API token (ES256 JWT)
// ---------------------------------------------------------------------------------------------

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const utf8 = (s: string) => new TextEncoder().encode(s);

/** The DER bytes of a PEM private key ("-----BEGIN PRIVATE KEY-----" ... ). */
export function pemBody(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN [^-]+-----/, '')
    .replace(/-----END [^-]+-----/, '')
    .replace(/\s+/g, '');
  if (!body) throw new Error('Empty private key');
  return fromBase64url(body.replace(/\+/g, '-').replace(/\//g, '_'));
}

/** A JWT signed with an Apple .p8 key (ES256), as Apple's APIs ask for. */
export async function signEs256Jwt(
  privateKeyPem: string,
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemBody(privateKeyPem),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const input = `${base64url(utf8(JSON.stringify(header)))}.${base64url(utf8(JSON.stringify(payload)))}`;
  // WebCrypto returns r || s (64 bytes), which is exactly what ES256 in a JWS uses.
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(input)),
  );
  return `${input}.${base64url(sig)}`;
}

export async function appleToken(config: AppleConfig, now: Date): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return signEs256Jwt(
    config.privateKey,
    { alg: 'ES256', kid: config.keyId, typ: 'JWT' },
    {
      iss: config.issuerId,
      iat,
      exp: iat + 15 * 60,
      aud: 'appstoreconnect-v1',
      bid: config.bundleId,
    },
  );
}

/** The payload of a JWS (Apple's signed data). Only used on data fetched from Apple itself. */
export function jwsPayload<T = Record<string, unknown>>(jws: unknown): T | null {
  if (typeof jws !== 'string') return null;
  const part = jws.split('.')[1];
  if (!part) return null;
  try {
    return JSON.parse(new TextDecoder().decode(fromBase64url(part))) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Reading a subscription from Apple
// ---------------------------------------------------------------------------------------------

export interface AppleTransaction {
  transactionId?: string;
  originalTransactionId?: string;
  bundleId?: string;
  productId?: string;
  expiresDate?: number;
  revocationDate?: number;
  appAccountToken?: string;
  environment?: string;
  type?: string;
}

interface AppleRenewal {
  autoRenewStatus?: number;
  gracePeriodExpiresDate?: number;
}

export interface StoreState {
  environment: AppleEnvironment;
  transaction: AppleTransaction;
  /** Apple's status: 1 active, 2 expired, 3 billing retry, 4 grace period, 5 revoked. */
  status: number;
  willRenew: boolean;
  /** When Pro should end: the paid period, or the grace period while Apple retries. */
  expiresAt: Date | null;
  revoked: boolean;
}

const notFound = (res: { status: number; body: unknown }) => res.status === 404;

/**
 * The latest state of the subscription a transaction belongs to. Tries the given environment
 * first, then the other one (TestFlight and Xcode builds buy in the sandbox).
 */
export async function readAppleSubscription(
  deps: StoreDeps,
  transactionId: string,
  first: AppleEnvironment = 'production',
): Promise<StoreState | null> {
  const config = deps.apple!;
  const token = await appleToken(config, deps.now?.() ?? new Date());
  const order: AppleEnvironment[] =
    first === 'production' ? ['production', 'sandbox'] : ['sandbox', 'production'];
  for (const env of order) {
    const res = await deps.appleGet(
      env,
      `/inApps/v1/subscriptions/${encodeURIComponent(transactionId)}`,
      token,
    );
    if (notFound(res)) continue;
    if (res.status === 401) throw new Error('App Store Server API refused our key (401)');
    if (res.status !== 200) throw new Error(`App Store Server API answered ${res.status}`);
    const body = res.body as {
      bundleId?: string;
      data?: {
        lastTransactions?: {
          originalTransactionId?: string;
          status?: number;
          signedTransactionInfo?: string;
          signedRenewalInfo?: string;
        }[];
      }[];
    };
    const last = (body.data ?? []).flatMap((g) => g.lastTransactions ?? []);
    if (!last.length) return null;
    // The group can hold one subscription per original transaction; take the one asked about,
    // else the latest ending one.
    const decoded = last.map((l) => ({
      status: l.status ?? 0,
      transaction: jwsPayload<AppleTransaction>(l.signedTransactionInfo) ?? {},
      renewal: jwsPayload<AppleRenewal>(l.signedRenewalInfo) ?? {},
    }));
    const wanted =
      decoded.find(
        (d) =>
          d.transaction.transactionId === transactionId ||
          d.transaction.originalTransactionId === transactionId,
      ) ??
      decoded.sort(
        (a, b) => (b.transaction.expiresDate ?? 0) - (a.transaction.expiresDate ?? 0),
      )[0]!;
    const revoked = wanted.status === 5 || Boolean(wanted.transaction.revocationDate);
    const paidEnd = wanted.transaction.expiresDate ?? null;
    const grace = wanted.status === 4 ? (wanted.renewal.gracePeriodExpiresDate ?? null) : null;
    const end = Math.max(paidEnd ?? 0, grace ?? 0);
    return {
      environment: env,
      transaction: {
        ...wanted.transaction,
        bundleId: wanted.transaction.bundleId ?? body.bundleId,
      },
      status: wanted.status,
      willRenew: wanted.renewal.autoRenewStatus === 1,
      expiresAt: end ? new Date(end) : null,
      revoked,
    };
  }
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function apply(deps: StoreDeps, userId: string, state: StoreState) {
  const product = state.transaction.productId ?? '';
  return (await deps.rpc('billing_store_apply', {
    p_user: userId,
    p_store: 'app_store',
    p_original: state.transaction.originalTransactionId,
    p_product: product,
    p_plan: STORE_PRODUCTS[product],
    p_environment: state.environment,
    p_expires_at: state.expiresAt ? state.expiresAt.toISOString() : null,
    p_will_renew: state.willRenew,
    p_revoked: state.revoked,
  })) as { ok: boolean; reason?: string; pro_expires_at?: string | null } | null;
}

/** Problems with what Apple returned, or null when the purchase belongs to this app and person. */
function mismatch(deps: StoreDeps, state: StoreState, userId: string | null): string | null {
  const t = state.transaction;
  if (t.bundleId !== deps.apple!.bundleId) return 'wrong_app';
  if (!t.productId || !STORE_PRODUCTS[t.productId]) return 'unknown_product';
  if (!t.originalTransactionId) return 'no_transaction';
  if (userId && (t.appAccountToken ?? '').toLowerCase() !== userId.toLowerCase())
    return 'other_account';
  return null;
}

/**
 * POST /billing/store-verify from the app, after a purchase, a restore or a renewal seen on the
 * phone. Body: { store: 'app_store', transactionId }.
 */
export async function handleStoreVerify(
  deps: StoreDeps,
  userId: string,
  body: { store?: unknown; transactionId?: unknown },
): Promise<StoreResponse> {
  if (body.store !== 'app_store') return fail(400, 'Unknown store.');
  const id = typeof body.transactionId === 'string' ? body.transactionId.trim() : '';
  if (!/^\d{1,30}$/.test(id)) return fail(400, 'Missing purchase.');
  if (!deps.apple) return fail(503, 'Purchases are not set up yet.', { reason: 'not_ready' });
  const state = await readAppleSubscription(deps, id);
  if (!state) return fail(404, 'Apple has no record of this purchase.', { reason: 'not_found' });
  const problem = mismatch(deps, state, userId);
  if (problem === 'other_account')
    return fail(409, 'This purchase belongs to another Macrotrophy account.', { reason: problem });
  if (problem) return fail(400, 'This purchase is not for Macrotrophy Pro.', { reason: problem });
  const done = await apply(deps, userId, state);
  if (!done?.ok) {
    return done?.reason === 'other_account'
      ? fail(409, 'This purchase belongs to another Macrotrophy account.', {
          reason: 'other_account',
        })
      : fail(400, 'Could not apply this purchase.', { reason: done?.reason ?? 'failed' });
  }
  const now = deps.now?.() ?? new Date();
  return ok({
    active: !state.revoked && Boolean(state.expiresAt && state.expiresAt > now),
    pro_expires_at: done.pro_expires_at ?? null,
    environment: state.environment,
  });
}

/**
 * POST /billing/apple-notify: App Store Server Notifications V2. Returns 200 once handled or
 * when there is nothing to do, and 500 on a passing failure so Apple sends it again.
 */
export async function handleAppleNotification(
  deps: StoreDeps,
  raw: string,
): Promise<StoreResponse> {
  if (!deps.apple) return fail(503, 'Purchases are not set up yet.');
  let signed: unknown;
  try {
    signed = (JSON.parse(raw) as { signedPayload?: unknown }).signedPayload;
  } catch {
    return fail(400, 'Bad body');
  }
  const note = jwsPayload<{
    notificationType?: string;
    data?: { bundleId?: string; environment?: string; signedTransactionInfo?: string };
  }>(signed);
  if (!note) return fail(400, 'Bad payload');
  if (note.notificationType === 'TEST') return ok({ ignored: 'test' });
  if (note.data?.bundleId && note.data.bundleId !== deps.apple.bundleId)
    return ok({ ignored: 'other_app' });
  const hint = jwsPayload<AppleTransaction>(note.data?.signedTransactionInfo);
  const id = hint?.transactionId ?? hint?.originalTransactionId;
  if (!id) return ok({ ignored: 'no_transaction' });

  // Look the transaction up again with our own key; only that answer counts.
  const first: AppleEnvironment = note.data?.environment === 'Sandbox' ? 'sandbox' : 'production';
  const state = await readAppleSubscription(deps, id, first);
  if (!state) return ok({ ignored: 'not_found' });
  const problem = mismatch(deps, state, null);
  if (problem) return ok({ ignored: problem });

  const owner =
    ((await deps.rpc('billing_store_owner', {
      p_original: state.transaction.originalTransactionId,
    })) as string | null) ??
    (UUID.test(state.transaction.appAccountToken ?? '')
      ? state.transaction.appAccountToken!
      : null);
  if (!owner) return ok({ ignored: 'no_owner' });
  const done = await apply(deps, owner, state);
  return ok({ applied: Boolean(done?.ok), reason: done?.reason ?? null });
}
