// Account actions that need the server's Apple key. Deployed as a Supabase Edge Function (Deno):
//   supabase functions deploy account --no-verify-jwt
// Routes (signed-in person, checked here with their access token):
//   POST /account/apple-link  { code }  after Sign in with Apple in the iPhone app
//   POST /account/delete                deletes the account, then ends its Apple sign-in link
// Secrets: APPLE_SIWA_KEY_ID, APPLE_SIWA_PRIVATE_KEY (the .p8 text), optionally APPLE_TEAM_ID
// (288632Y6V5) and APPLE_SIWA_CLIENT_ID (in.macrotrophy.app). Without them, delete still works
// and link answers 503. SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are
// provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import {
  APPLE_ID_HOST,
  handleAppleLink,
  handleDeleteAccount,
  type AccountDeps,
  type AccountResponse,
} from '../_shared/appleAccount.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const apple =
  env('APPLE_SIWA_KEY_ID') && env('APPLE_SIWA_PRIVATE_KEY')
    ? {
        teamId: env('APPLE_TEAM_ID') || '288632Y6V5',
        keyId: env('APPLE_SIWA_KEY_ID'),
        privateKey: env('APPLE_SIWA_PRIVATE_KEY'),
        clientId: env('APPLE_SIWA_CLIENT_ID') || 'in.macrotrophy.app',
      }
    : null;

const DEFAULT_ORIGINS = [
  'https://macrotrophy.in',
  'https://www.macrotrophy.in',
  'https://overloadgym.in',
  'https://overload-gym.pages.dev',
];
const configuredOrigins = env('APP_ORIGIN')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
// The store apps (Capacitor) send these origins; access still needs the person's own token.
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

function reply(result: AccountResponse, origin: string | null): Response {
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
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user)
      return reply({ status: 401, body: { error: 'Sign in first.' } }, origin);
    const user = data.user;
    const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { authorization: `Bearer ${token}` } },
    });
    const deps: AccountDeps = {
      apple,
      async applePost(path, form) {
        const res = await fetch(`${APPLE_ID_HOST}${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams(form),
        });
        const text = await res.text();
        let body: unknown;
        try {
          body = text ? JSON.parse(text) : null;
        } catch {
          body = null;
        }
        return { status: res.status, body };
      },
      async rpc(fn, args) {
        const { data: out, error: err } = await admin.rpc(fn, args);
        if (err) throw new Error(`${fn}: ${err.message}`);
        return out;
      },
      async appleSubs() {
        return (user.identities ?? [])
          .filter((i) => i.provider === 'apple')
          .map((i) => String((i.identity_data as { sub?: unknown } | undefined)?.sub ?? i.id));
      },
      async deleteAsUser() {
        const { error: err } = await asUser.rpc('delete_my_account');
        return err ? err.message : null;
      },
    };
    if (route === 'apple-link') {
      const body = await req.json().catch(() => ({}));
      return reply(await handleAppleLink(deps, user.id, body), origin);
    }
    if (route === 'delete') return reply(await handleDeleteAccount(deps, user.id), origin);
    return reply({ status: 404, body: { error: 'Not found' } }, origin);
  } catch (err) {
    console.error(err);
    return reply({ status: 500, body: { error: 'Something went wrong. Try again.' } }, origin);
  }
});
