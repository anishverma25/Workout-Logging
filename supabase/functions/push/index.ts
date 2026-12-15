// Sends the push outbox to iPhones (migration 0052). Deployed as a Supabase Edge Function (Deno):
//   supabase functions deploy push --no-verify-jwt
// Called by pg_cron through pg_net, never by the app:
//   POST /push         every minute: sends what is waiting
//   POST /push/sweep   every hour: settles last week's duels and freezes weekly group results
//                      (which queues their pushes), and clears messages older than 30 days
// Every call must carry the header x-push-secret with the PUSH_SECRET secret.
// Secrets: PUSH_SECRET, APPLE_PUSH_KEY_ID, APPLE_PUSH_PRIVATE_KEY (the .p8 text), optionally
// APPLE_TEAM_ID (288632Y6V5) and APPLE_PUSH_TOPIC (in.macrotrophy.app). SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { sendMessage, type PushMessage } from '../_shared/push.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Compares without leaking how much of the secret matched. */
function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (!sameSecret(req.headers.get('x-push-secret') ?? '', env('PUSH_SECRET')))
    return json(401, { error: 'Not allowed' });

  if (new URL(req.url).pathname.endsWith('/sweep')) {
    const swept = await admin.rpc('push_sweep');
    const cleaned = await admin.rpc('push_clean');
    return json(200, { sweep: swept.error?.message ?? 'ok', clean: cleaned.error?.message ?? 'ok' });
  }

  if (!env('APPLE_PUSH_KEY_ID') || !env('APPLE_PUSH_PRIVATE_KEY'))
    return json(503, { error: 'Apple push key not set' });
  const config = {
    teamId: env('APPLE_TEAM_ID') || '288632Y6V5',
    keyId: env('APPLE_PUSH_KEY_ID'),
    privateKey: env('APPLE_PUSH_PRIVATE_KEY'),
    topic: env('APPLE_PUSH_TOPIC') || 'in.macrotrophy.app',
  };

  const { data, error } = await admin.rpc('push_pending', { p_limit: 200 });
  if (error) return json(500, { error: error.message });
  const messages = (data ?? []) as PushMessage[];
  let sent = 0;
  let failed = 0;
  for (const m of messages) {
    const problem = await sendMessage(m, {
      fetch,
      now: () => new Date(),
      config,
      updateDevice: async (token, environment) => {
        await admin.rpc('push_device_update', { p_token: token, p_environment: environment });
      },
    });
    await admin.rpc('push_done', { p_id: m.id, p_error: problem });
    if (problem) failed += 1;
    else sent += 1;
  }
  return json(200, { sent, failed });
});
