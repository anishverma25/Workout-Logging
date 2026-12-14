// Macrotrophy AI coach. Deployed as a Supabase Edge Function (Deno):
//   supabase functions deploy coach --no-verify-jwt
// POST /coach with { topic, question, brief, history }, { kind: 'food', text } or
// { kind: 'food_photo', image, note }, signed in (checked here with the user's
// access token). Pro is checked from the account's subscription row; nothing is stored.
// Secrets: ANTHROPIC_API_KEY (Claude Console, tried first), GEMINI_API_KEY (Google AI Studio)
// and GROQ_API_KEY (console.groq.com); any of them may be missing. Optional:
// ANTHROPIC_CHAT_MODEL, ANTHROPIC_FOOD_MODEL, ANTHROPIC_LABEL_MODEL, ANTHROPIC_PHOTO_MODEL,
// ANTHROPIC_MENU_MODEL, GEMINI_MODEL, GROQ_MODEL, GROQ_VISION_MODEL to change models,
// APP_ORIGIN as for billing.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import {
  claudeProvider,
  DEFAULT_MODELS,
  geminiProvider,
  groqProvider,
  handleCoach,
  isWarmUp,
  type CoachProvider,
  type CoachResponse,
} from '../_shared/coach.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Claude first (November 2026), then Gemini, then Groq when the one before fails or is over
// its limit. Each feature picks its own Claude model from the ANTHROPIC_*_MODEL secrets.
const providers: CoachProvider[] = [];
if (env('ANTHROPIC_API_KEY')) {
  const label = env('ANTHROPIC_LABEL_MODEL') || DEFAULT_MODELS.claude.label;
  providers.push(
    claudeProvider(env('ANTHROPIC_API_KEY'), {
      chat: env('ANTHROPIC_CHAT_MODEL') || DEFAULT_MODELS.claude.chat,
      food: env('ANTHROPIC_FOOD_MODEL') || DEFAULT_MODELS.claude.food,
      photo: env('ANTHROPIC_PHOTO_MODEL') || DEFAULT_MODELS.claude.photo,
      // Plate photos after the day's most accurate ones (migration 0048).
      photo_lite: env('ANTHROPIC_PHOTO_LITE_MODEL') || DEFAULT_MODELS.claude.photo_lite,
      label,
      // Menus are read like labels: printed words only.
      menu: env('ANTHROPIC_MENU_MODEL') || label,
    }),
  );
}
if (env('GEMINI_API_KEY'))
  providers.push(
    geminiProvider(env('GEMINI_API_KEY'), env('GEMINI_MODEL') || DEFAULT_MODELS.gemini),
  );
if (env('GROQ_API_KEY'))
  providers.push(
    groqProvider(
      env('GROQ_API_KEY'),
      env('GROQ_MODEL') || DEFAULT_MODELS.groq,
      fetch,
      env('GROQ_VISION_MODEL') || DEFAULT_MODELS.groqVision,
    ),
  );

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

function reply(result: CoachResponse, origin: string | null): Response {
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { ...cors(origin), 'content-type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return reply({ status: 405, body: { error: 'POST only' } }, origin);
  try {
    const body = await req.json().catch(() => null);
    // Opening Macrotrophy AI or AI food logging starts the function early, so the real request
    // does not wait for a cold start. Nothing is read or sent to an AI.
    if (isWarmUp(body)) return reply({ status: 200, body: { ok: true } }, origin);
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    // Read the subscription as the person themselves, through the same function the app uses.
    const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { authorization: `Bearer ${token}` } },
    });
    // Asked at the same time as the user check, to save a round trip. Row level security
    // means it returns nothing useful for a bad token, and it is only used after the check.
    const subscription = (async () => {
      const { data: sub, error: subError } = await asUser.rpc('get_my_subscription');
      if (subError) throw new Error(subError.message);
      return sub;
    })();
    subscription.catch(() => undefined);
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user)
      return reply({ status: 401, body: { error: 'Sign in first.', code: 'signed_out' } }, origin);
    const result = await handleCoach(
      {
        providers,
        subscription: () => subscription,
        // Today's AI uses for this person (migration 0028), claimed as the service role for the
        // user checked above, so nobody can call the counter directly.
        // Answers are signed with a key only the server knows (A5).
        signingKey: env('COACH_SIGNING_KEY') || env('SUPABASE_SERVICE_ROLE_KEY'),
        quota: {
          async claim(kind, tier) {
            const { data: left, error: claimError } = await admin.rpc('ai_claim', {
              p_user: data.user.id,
              p_kind: kind,
              p_tier: tier,
            });
            if (!claimError) return typeof left === 'number' ? left : -1;
            // Before migration 0048 runs there is only the two-argument claim, for the three
            // main kinds; the extra counts (snap, search) are simply not limited then.
            if (kind === 'snap' || kind === 'search') return 0;
            const old = await admin.rpc('ai_claim', { p_user: data.user.id, p_kind: kind });
            if (old.error) throw new Error(old.error.message);
            return typeof old.data === 'number' ? old.data : -1;
          },
          async release(kind) {
            await admin.rpc('ai_release', { p_user: data.user.id, p_kind: kind });
          },
        },
        // The limits the owner set (app_settings.ai_limits), for the numbers in limit messages.
        limits: async () => {
          const { data: row } = await admin
            .from('app_settings')
            .select('ai_limits')
            .eq('id', true)
            .maybeSingle();
          return (row as { ai_limits?: unknown } | null)?.ai_limits ?? null;
        },
        // Checked numbers for packs and chains a search found (never who asked).
        cache: {
          async get(key) {
            const { data: row } = await admin
              .from('food_search_cache')
              .select('items, checked_at')
              .eq('product_key', key)
              .maybeSingle();
            const r = row as { items: unknown; checked_at: string } | null;
            return r ? { items: r.items, checkedAt: r.checked_at } : null;
          },
          async put(key, items) {
            await admin
              .from('food_search_cache')
              .upsert({ product_key: key, items, checked_at: new Date().toISOString() });
          },
        },
      },
      body,
    );
    return reply(result, origin);
  } catch (err) {
    console.error(err);
    return reply({ status: 500, body: { error: 'Something went wrong. Try again.' } }, origin);
  }
});
