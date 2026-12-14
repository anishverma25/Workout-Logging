// Macrotrophy Pro billing with Razorpay. Deployed as a Supabase Edge Function (Deno):
//   supabase functions deploy billing --no-verify-jwt
// Routes: POST /billing/retire-legacy (owner, service role key), /billing/subscribe, /billing/order (pay once), /billing/verify, /billing/cancel (signed-in user, checked
// here with the user's access token) and POST /billing/webhook (Razorpay, checked with the
// webhook signature). Secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET.
// Store apps: POST /billing/store-verify (signed-in user) and POST /billing/apple-notify (App
// Store Server Notifications V2). Secrets: APPLE_IAP_KEY_ID, APPLE_IAP_ISSUER_ID,
// APPLE_IAP_PRIVATE_KEY (the .p8 text) and optionally APPLE_BUNDLE_ID (in.macrotrophy.app).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import {
  handleCancel,
  handleOrder,
  handleRetireLegacy,
  handleSubscribe,
  handleVerify,
  handleWebhook,
  safeEqual,
  type BillingDeps,
  type BillingResponse,
} from '../_shared/billing.ts';
import {
  appleUrl,
  handleAppleNotification,
  handleStoreVerify,
  type StoreDeps,
} from '../_shared/storeBilling.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const config = {
  keyId: env('RAZORPAY_KEY_ID'),
  keySecret: env('RAZORPAY_KEY_SECRET'),
  webhookSecret: env('RAZORPAY_WEBHOOK_SECRET'),
};

const deps: BillingDeps = {
  config,
  async razorpay(method, path, body) {
    const res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method,
      headers: {
        authorization: `Basic ${btoa(`${config.keyId}:${config.keySecret}`)}`,
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      console.error('Razorpay error', res.status, JSON.stringify(json));
      return null;
    }
    return json;
  },
  async rpc(fn, args) {
    const { data, error } = await admin.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  },
};

const appleConfig =
  env('APPLE_IAP_KEY_ID') && env('APPLE_IAP_ISSUER_ID') && env('APPLE_IAP_PRIVATE_KEY')
    ? {
        keyId: env('APPLE_IAP_KEY_ID'),
        issuerId: env('APPLE_IAP_ISSUER_ID'),
        privateKey: env('APPLE_IAP_PRIVATE_KEY'),
        bundleId: env('APPLE_BUNDLE_ID') || 'in.macrotrophy.app',
      }
    : null;

const storeDeps: StoreDeps = {
  apple: appleConfig,
  async appleGet(apiEnv, path, token) {
    const res = await fetch(appleUrl(apiEnv, path), {
      headers: { authorization: `Bearer ${token}` },
    });
    const body = await res.json().catch(() => null);
    if (!res.ok && res.status !== 404) {
      console.error('App Store Server API error', res.status, JSON.stringify(body));
    }
    return { status: res.status, body };
  },
  rpc: deps.rpc,
};

// Only the app's own origin may call the signed-in routes from a browser. Set APP_ORIGIN to
// the site's address, for example https://macrotrophy.in.
// A comma-separated list is allowed, for example during a move to a new domain:
// https://macrotrophy.in,https://overloadgym.in
// Without APP_ORIGIN set, only the app's own addresses (and a local build) are allowed, never
// any site at all.
const DEFAULT_ORIGINS = [
  'https://macrotrophy.in',
  'https://www.macrotrophy.in',
  'https://overloadgym.in',
  'https://overload-gym.pages.dev',
];
const configuredOrigins = (env('APP_ORIGIN') ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
// The App Store and Play Store apps (Capacitor) send these origins. Always allowed, whatever
// APP_ORIGIN says, so the store apps work without changing a secret. Access still needs the
// person's own sign-in token; this only lets their app read the answer.
const NATIVE_ORIGINS = ['capacitor://localhost', 'https://localhost'];
const allowedOrigins = [
  ...(configuredOrigins.length ? configuredOrigins : DEFAULT_ORIGINS),
  ...NATIVE_ORIGINS,
];
const isLocal = (origin: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

function cors(origin: string | null): Record<string, string> {
  const allow =
    origin && (allowedOrigins.includes(origin) || (!configuredOrigins.length && isLocal(origin)))
      ? origin
      : allowedOrigins[0];
  return {
    'access-control-allow-origin': allow || '*',
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'origin',
  };
}

function reply(result: BillingResponse, origin: string | null): Response {
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { ...cors(origin), 'content-type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return reply({ status: 405, body: { error: 'POST only' } }, origin);
  const route = new URL(req.url).pathname.split('/').pop();
  try {
    // Store routes work without Razorpay keys.
    if (route === 'apple-notify') {
      return reply(await handleAppleNotification(storeDeps, await req.text()), origin);
    }
    if (route === 'store-verify') {
      const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
      const { data, error } = await admin.auth.getUser(token);
      if (error || !data.user)
        return reply({ status: 401, body: { error: 'Sign in first.' } }, origin);
      const body = await req.json().catch(() => ({}));
      return reply(await handleStoreVerify(storeDeps, data.user.id, body), origin);
    }
    if (!config.keyId || !config.keySecret) {
      return reply({ status: 503, body: { error: 'Payments are not set up yet.' } }, origin);
    }
    if (route === 'webhook') {
      const raw = await req.text();
      return reply(
        await handleWebhook(
          deps,
          raw,
          req.headers.get('x-razorpay-signature'),
          req.headers.get('x-razorpay-event-id'),
        ),
        origin,
      );
    }
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    // Owner only: stops autopay left at old prices at the end of each paid period. Called with
    // the service role key, which never leaves the Supabase dashboard and the owner's terminal.
    if (route === 'retire-legacy') {
      const key = env('SUPABASE_SERVICE_ROLE_KEY');
      if (!key || !safeEqual(token, key))
        return reply({ status: 401, body: { error: 'Not allowed' } }, origin);
      return reply(await handleRetireLegacy(deps), origin);
    }
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user)
      return reply({ status: 401, body: { error: 'Sign in first.' } }, origin);
    const userId = data.user.id;
    const body = await req.json().catch(() => ({}));
    if (route === 'subscribe') return reply(await handleSubscribe(deps, userId, body), origin);
    if (route === 'order') return reply(await handleOrder(deps, userId, body), origin);
    if (route === 'verify') return reply(await handleVerify(deps, userId, body), origin);
    if (route === 'cancel') return reply(await handleCancel(deps, userId), origin);
    return reply({ status: 404, body: { error: 'Not found' } }, origin);
  } catch (err) {
    console.error(err);
    return reply({ status: 500, body: { error: 'Something went wrong. Try again.' } }, origin);
  }
});
