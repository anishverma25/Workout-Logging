// Community moderation email. Deployed as a Supabase Edge Function (Deno):
//   supabase functions deploy moderation --no-verify-jwt
// POST /moderation, signed in (checked here with the user's access token). The app calls it
// after a report or a post with photos; it emails open reports and photos from new accounts
// waiting for review, each once, and does nothing when nothing is waiting.
// Secrets: BREVO_API_KEY (brevo.com, free plan, a verified sender), MODERATION_EMAIL_TO
// (default team@macrotrophy.in), MODERATION_EMAIL_FROM (a sender verified in Brevo, default
// team@macrotrophy.in). Without BREVO_API_KEY it does nothing.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { runModeration } from '../_shared/moderation.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const DEFAULT_ORIGINS = [
  'https://macrotrophy.in',
  'https://www.macrotrophy.in',
  'https://overloadgym.in',
  'https://overload-gym.pages.dev',
];
const configured = env('APP_ORIGIN')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
// The App Store and Play Store apps (Capacitor) send these origins. Always allowed, whatever
// APP_ORIGIN says, so the store apps work without changing a secret. Access still needs the
// person's own sign-in token; this only lets their app read the answer.
const NATIVE_ORIGINS = ['capacitor://localhost', 'https://localhost'];
const allowed = [...(configured.length ? configured : DEFAULT_ORIGINS), ...NATIVE_ORIGINS];

function cors(origin: string | null): Record<string, string> {
  return {
    'access-control-allow-origin': origin && allowed.includes(origin) ? origin : allowed[0]!,
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'origin',
  };
}

const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), 'content-type': 'application/json' },
  });

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405, origin);
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: user } = await admin.auth.getUser(token);
  if (!user?.user) return json({ error: 'Sign in first.' }, 401, origin);
  try {
    const result = await runModeration({
      apiKey: env('BREVO_API_KEY'),
      to: env('MODERATION_EMAIL_TO') || 'team@macrotrophy.in',
      from: env('MODERATION_EMAIL_FROM') || 'team@macrotrophy.in',
      async rpc(fn, args) {
        const { data, error } = await admin.rpc(fn, args ?? {});
        if (error) throw new Error(`${fn}: ${error.message}`);
        return data;
      },
      async send(email) {
        const res = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { 'api-key': env('BREVO_API_KEY'), 'content-type': 'application/json' },
          body: JSON.stringify({
            sender: { email: email.from, name: 'Macrotrophy Community' },
            to: [{ email: email.to }],
            subject: email.subject,
            textContent: email.text,
          }),
        });
        if (!res.ok) console.error('Brevo error', res.status, await res.text().catch(() => ''));
        return res.ok;
      },
    });
    return json(result, 200, origin);
  } catch (e) {
    console.error('moderation', e);
    return json({ sent: false, count: 0 }, 200, origin);
  }
});
