// Sending push notifications through Apple's push service (APNs), shared by the `push` Edge
// Function and its tests. The outbox and the devices live in Postgres (migration 0052); this
// file only turns each message into an APNs request and reads Apple's answer.
import { signEs256Jwt } from './storeBilling.ts';

export interface PushConfig {
  teamId: string;
  keyId: string;
  privateKey: string;
  /** The app's bundle id, which APNs calls the topic. */
  topic: string;
}

export interface PushDevice {
  token: string;
  platform: 'ios' | 'android';
  environment: 'production' | 'sandbox';
}

export interface PushMessage {
  id: number;
  title: string;
  body: string;
  route: string;
  devices: PushDevice[];
}

export const APNS_HOST = {
  production: 'https://api.push.apple.com',
  sandbox: 'https://api.sandbox.push.apple.com',
} as const;

/** Apple's provider token: valid an hour, reused for 40 minutes so Apple does not throttle. */
let cached: { token: string; at: number; keyId: string } | null = null;
export async function providerToken(config: PushConfig, now: Date): Promise<string> {
  if (cached && cached.keyId === config.keyId && now.getTime() - cached.at < 40 * 60_000)
    return cached.token;
  const iat = Math.floor(now.getTime() / 1000);
  const token = await signEs256Jwt(
    config.privateKey,
    { alg: 'ES256', kid: config.keyId },
    { iss: config.teamId, iat },
  );
  cached = { token, at: now.getTime(), keyId: config.keyId };
  return token;
}

/** The notification as Apple wants it: an alert, the default sound, and where a tap opens. */
export function apnsPayload(m: Pick<PushMessage, 'title' | 'body' | 'route'>) {
  return {
    aps: {
      alert: { title: m.title, ...(m.body ? { body: m.body } : {}) },
      sound: 'default',
      'thread-id': m.route,
    },
    route: m.route,
  };
}

export type SendOutcome = 'sent' | 'gone' | 'other-environment' | 'failed';

/** What Apple's answer means for this device. */
export function readOutcome(status: number, reason: string | undefined): SendOutcome {
  if (status === 200) return 'sent';
  if (status === 410 || reason === 'Unregistered') return 'gone';
  // A token from the other service (an Xcode build talks to sandbox, the App Store to production).
  if (reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic') return 'other-environment';
  return 'failed';
}

export interface SendDeps {
  fetch: typeof fetch;
  now: () => Date;
  config: PushConfig;
  /** Remembers the other environment, or forgets the token when `environment` is null. */
  updateDevice: (token: string, environment: 'production' | 'sandbox' | null) => Promise<void>;
}

async function sendTo(
  device: PushDevice,
  environment: PushDevice['environment'],
  m: PushMessage,
  deps: SendDeps,
): Promise<SendOutcome> {
  const res = await deps.fetch(`${APNS_HOST[environment]}/3/device/${device.token}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await providerToken(deps.config, deps.now())}`,
      'apns-topic': deps.config.topic,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-collapse-id': String(m.id).slice(0, 64),
      'content-type': 'application/json',
    },
    body: JSON.stringify(apnsPayload(m)),
  });
  let reason: string | undefined;
  if (res.status !== 200) {
    try {
      reason = ((await res.json()) as { reason?: string }).reason;
    } catch {
      reason = undefined;
    }
  }
  return readOutcome(res.status, reason);
}

/**
 * Sends one message to every iPhone of its recipient. A token from the other environment is
 * tried there once and remembered; a token Apple no longer knows is removed. Returns null when
 * at least one phone got it (or there was nothing left to send to), else the reason.
 */
export async function sendMessage(m: PushMessage, deps: SendDeps): Promise<string | null> {
  const phones = m.devices.filter((d) => d.platform === 'ios');
  if (!phones.length) return null;
  let delivered = false;
  let lastError: string | null = null;
  for (const d of phones) {
    try {
      let outcome = await sendTo(d, d.environment, m, deps);
      if (outcome === 'other-environment') {
        const other = d.environment === 'production' ? 'sandbox' : 'production';
        outcome = await sendTo(d, other, m, deps);
        if (outcome === 'sent') await deps.updateDevice(d.token, other);
      }
      if (outcome === 'sent') delivered = true;
      else if (outcome === 'gone' || outcome === 'other-environment')
        await deps.updateDevice(d.token, null);
      else lastError = 'APNs refused the message';
    } catch (e) {
      lastError = e instanceof Error ? e.message.slice(0, 200) : 'send failed';
    }
  }
  return delivered ? null : lastError;
}
