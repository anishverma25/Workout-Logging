import { beforeAll, describe, expect, it } from 'vitest';
import {
  apnsPayload,
  readOutcome,
  sendMessage,
  type PushConfig,
  type PushMessage,
} from '../../../supabase/functions/_shared/push';

/**
 * The `push` function's sending (supabase/functions/_shared/push.ts) against a stand-in for
 * Apple's push service: the request Apple expects, a token from the other environment tried
 * there once and remembered, a dead token removed, and a refusal reported.
 */

let config: PushConfig;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let bin = '';
  for (const b of der) bin += String.fromCharCode(b);
  const body = btoa(bin).replace(/.{64}/g, '$&\n');
  config = {
    teamId: '288632Y6V5',
    keyId: 'PUSHKEY123',
    privateKey: `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`,
    topic: 'in.macrotrophy.app',
  };
});

const message = (devices: PushMessage['devices']): PushMessage => ({
  id: 41,
  title: '@kavya.lifts replied to your post',
  body: 'Soya chunks on cut days for me.',
  route: '/community/p/0b6f',
  devices,
});

function apple(answers: Record<string, { status: number; reason?: string }>) {
  const calls: { url: string; headers: Record<string, string>; body: unknown }[] = [];
  const fetchFake = (async (url: string, init: RequestInit) => {
    calls.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(String(init.body)),
    });
    const host = url.includes('sandbox') ? 'sandbox' : 'production';
    const a = answers[host] ?? { status: 200 };
    return new Response(a.reason ? JSON.stringify({ reason: a.reason }) : null, { status: a.status });
  }) as unknown as typeof fetch;
  return { calls, fetchFake };
}

describe('sending a push', () => {
  it('sends the alert Apple expects, with where a tap opens', async () => {
    const { calls, fetchFake } = apple({});
    const updates: unknown[] = [];
    const problem = await sendMessage(
      message([{ token: 'abc123', platform: 'ios', environment: 'production' }]),
      { fetch: fetchFake, now: () => new Date(), config, updateDevice: async (...a) => void updates.push(a) },
    );
    expect(problem).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://api.push.apple.com/3/device/abc123');
    expect(calls[0]!.headers['apns-topic']).toBe('in.macrotrophy.app');
    expect(calls[0]!.headers['apns-push-type']).toBe('alert');
    expect(calls[0]!.headers.authorization).toMatch(/^bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    expect(calls[0]!.body).toEqual(apnsPayload(message([])));
    expect(calls[0]!.body).toMatchObject({
      aps: { alert: { title: '@kavya.lifts replied to your post' }, sound: 'default' },
      route: '/community/p/0b6f',
    });
    expect(updates).toEqual([]);
  });

  it('an Xcode build’s token is tried on the sandbox service and remembered', async () => {
    const { calls, fetchFake } = apple({ production: { status: 400, reason: 'BadDeviceToken' } });
    const updates: unknown[] = [];
    const problem = await sendMessage(
      message([{ token: 'dev1', platform: 'ios', environment: 'production' }]),
      { fetch: fetchFake, now: () => new Date(), config, updateDevice: async (...a) => void updates.push(a) },
    );
    expect(problem).toBeNull();
    expect(calls.map((c) => c.url)).toEqual([
      'https://api.push.apple.com/3/device/dev1',
      'https://api.sandbox.push.apple.com/3/device/dev1',
    ]);
    expect(updates).toEqual([['dev1', 'sandbox']]);
  });

  it('a phone that deleted the app is forgotten', async () => {
    const { fetchFake } = apple({ production: { status: 410, reason: 'Unregistered' } });
    const updates: unknown[] = [];
    const problem = await sendMessage(
      message([{ token: 'old', platform: 'ios', environment: 'production' }]),
      { fetch: fetchFake, now: () => new Date(), config, updateDevice: async (...a) => void updates.push(a) },
    );
    expect(problem).toBeNull();
    expect(updates).toEqual([['old', null]]);
  });

  it('a refusal is reported so the message can be tried again', async () => {
    const { fetchFake } = apple({ production: { status: 429, reason: 'TooManyRequests' } });
    const problem = await sendMessage(
      message([{ token: 'busy', platform: 'ios', environment: 'production' }]),
      { fetch: fetchFake, now: () => new Date(), config, updateDevice: async () => undefined },
    );
    expect(problem).toBe('APNs refused the message');
  });

  it('reads Apple’s answers', () => {
    expect(readOutcome(200, undefined)).toBe('sent');
    expect(readOutcome(410, 'Unregistered')).toBe('gone');
    expect(readOutcome(400, 'BadDeviceToken')).toBe('other-environment');
    expect(readOutcome(403, 'InvalidProviderToken')).toBe('failed');
  });
});
