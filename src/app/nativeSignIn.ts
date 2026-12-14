import { registerPlugin } from '@capacitor/core';
import { randomNonce, sha256Hex } from '@/lib/sha256';
import { supabase } from '@/data/sync/supabase';
import { finishAuthRedirect, googleSignInUrl, signInWithIdToken } from './account';

/**
 * Sign-in inside the store apps (docs/store-apps.md). Loaded only in the store build, behind
 * `__NATIVE__`. The native side is `ios/App/App/NativeAuthPlugin.swift`, registered by
 * MainViewController: no third-party sign-in SDK is in the app.
 *
 * - Apple: the system Sign in with Apple sheet returns Apple's token, carrying the SHA-256 of a
 *   nonce made here; Supabase checks it against the original (`signInWithIdToken`).
 * - Google: Google refuses sign-in inside an app's web view, so the same Supabase Google page
 *   the website uses opens in the phone's secure sign-in browser (ASWebAuthenticationSession)
 *   and returns to `in.macrotrophy.app://auth`, which must be in Supabase's redirect list.
 */

interface NativeAuthPlugin {
  appleSignIn(options: {
    nonce: string;
  }): Promise<{ identityToken: string; authorizationCode?: string }>;
  webAuth(options: { url: string; scheme: string }): Promise<{ url: string }>;
}

const NativeAuth = registerPlugin<NativeAuthPlugin>('NativeAuth');

/** The app's own address for sign-in returns (its bundle ID). */
export const APP_SCHEME = 'in.macrotrophy.app';
export const AUTH_RETURN = `${APP_SCHEME}://auth`;

/** True when the person closed the sign-in sheet: not an error worth showing. */
export function isCancelled(err: unknown): boolean {
  return (
    typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'CANCELLED'
  );
}

export async function signInWithApple(): Promise<void> {
  const nonce = randomNonce();
  const { identityToken, authorizationCode } = await NativeAuth.appleSignIn({
    nonce: sha256Hex(nonce),
  });
  await signInWithIdToken('apple', identityToken, nonce);
  // So deleting the account can end the Apple sign-in link (Apple's rule). Never holds up
  // signing in: if it fails, the next Apple sign-in tries again.
  if (authorizationCode) void linkAppleAccount(authorizationCode);
}

async function linkAppleAccount(code: string): Promise<void> {
  try {
    await supabase?.functions.invoke('account/apple-link', { body: { code } });
  } catch {
    // Tried again at the next Apple sign-in.
  }
}

export async function signInWithGoogleNative(): Promise<void> {
  const url = await googleSignInUrl(AUTH_RETURN);
  const back = await NativeAuth.webAuth({ url, scheme: APP_SCHEME });
  await finishAuthRedirect(back.url);
}
