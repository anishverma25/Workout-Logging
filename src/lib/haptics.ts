import type * as HapticsModule from '@capacitor/haptics';
import { IS_NATIVE } from '@/app/platform';

/**
 * Haptics. Light for value changes, medium for a logged set and the end of rest (D12), success
 * only for a finished workout and a new record.
 *
 * Website: the Vibration API, where it exists (Android browsers; iOS Safari ignores it).
 * Store apps: the phone's own haptics (@capacitor/haptics), so iPhones feel them too. The
 * plugin loads on the first haptic, and only in the store build.
 */
const PATTERNS = {
  light: 10,
  medium: 20,
  success: [15, 40, 15],
} as const;

export type Haptic = keyof typeof PATTERNS;

type NativeHaptics = typeof HapticsModule;
let native: Promise<NativeHaptics | null> | null = null;

function nativeHaptic(kind: Haptic): void {
  // `__NATIVE__` itself (not IS_NATIVE), so the website's build drops this import entirely.
  if (!__NATIVE__) return;
  native ??= import('@capacitor/haptics').catch(() => null);
  void native
    .then((m) => {
      if (!m) return;
      if (kind === 'success') return m.Haptics.notification({ type: m.NotificationType.Success });
      return m.Haptics.impact({
        style: kind === 'medium' ? m.ImpactStyle.Medium : m.ImpactStyle.Light,
      });
    })
    .catch(() => undefined);
}

export function haptic(kind: Haptic): void {
  if (IS_NATIVE) {
    nativeHaptic(kind);
    return;
  }
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(PATTERNS[kind] as VibratePattern);
  } catch {
    // Some browsers throw when vibration is blocked; it is only ever a nicety.
  }
}
