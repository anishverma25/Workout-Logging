import { nativePlatform } from './platform';

/**
 * The phone's health store as people know it: Apple Health on iPhone, Health Connect on
 * Android. Every screen that names it reads these words, so the two apps never mix them up.
 */
export interface HealthBrand {
  /** "Apple Health" or "Health Connect". */
  name: string;
  /** The phone, as in "Your iPhone counts them". */
  phone: string;
  /** "By your iPhone or Apple Watch" / "By your phone or watch". */
  devices: string;
  /** Where the person changes what Macrotrophy may read. */
  manage: string;
  /** The note on weigh-ins brought in from it. */
  weightNote: string;
  /** True on Android, where Health Connect may need installing or updating first. */
  android: boolean;
}

export const APPLE_HEALTH_NOTE = 'From Apple Health';
export const HEALTH_CONNECT_NOTE = 'From Health Connect';

const APPLE: HealthBrand = {
  name: 'Apple Health',
  phone: 'iPhone',
  devices: 'your iPhone or Apple Watch',
  manage: 'Settings, Health, Data Access and Devices, Macrotrophy.',
  weightNote: APPLE_HEALTH_NOTE,
  android: false,
};

const GOOGLE: HealthBrand = {
  name: 'Health Connect',
  phone: 'phone',
  devices: 'your phone or watch',
  manage: 'Health Connect, App permissions, Macrotrophy.',
  weightNote: HEALTH_CONNECT_NOTE,
  android: true,
};

export function healthBrand(): HealthBrand {
  return nativePlatform() === 'android' ? GOOGLE : APPLE;
}
