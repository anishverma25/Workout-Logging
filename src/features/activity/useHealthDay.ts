import { useEffect, useState } from 'react';
import type { HealthDay } from '@/domain/activity/health';
import { nativePlatform } from '@/app/platform';
import type * as HealthModuleType from '@/app/health';

type HealthModule = typeof HealthModuleType;

/** The store build's Health code, loaded when first needed (never part of the website). */
export function loadHealth(): Promise<HealthModule> {
  if (!__NATIVE__) return Promise.reject(new Error('Not in the store app'));
  return import('@/app/health');
}

/** Apple Health is offered on iPhone only (Health Connect on Android comes later). */
export const healthOffered = () => __NATIVE__ && nativePlatform() === 'ios';

export interface HealthDayState {
  offered: boolean;
  connected: boolean;
  day: HealthDay | null;
  loading: boolean;
}

/** Health's totals for a day, read from the phone when the screen opens or comes back. */
export function useHealthDay(date: string): HealthDayState {
  const offered = healthOffered();
  const [state, setState] = useState<HealthDayState>({
    offered,
    connected: false,
    day: null,
    loading: offered,
  });
  useEffect(() => {
    if (!offered) return;
    let live = true;
    let mod: HealthModule | null = null;
    const read = () => {
      if (!mod) return;
      const connected = mod.healthConnected();
      if (!connected) {
        setState({ offered, connected, day: null, loading: false });
        return;
      }
      void mod.readHealthDay(date).then((day) => {
        if (live) setState({ offered, connected, day, loading: false });
      });
    };
    const visible = () => {
      if (document.visibilityState === 'visible') read();
    };
    let stop = () => {};
    loadHealth()
      .then((m) => {
        if (!live) return;
        mod = m;
        stop = m.onHealthChange(read);
        read();
      })
      .catch(() => live && setState({ offered, connected: false, day: null, loading: false }));
    document.addEventListener('visibilitychange', visible);
    return () => {
      live = false;
      stop();
      document.removeEventListener('visibilitychange', visible);
    };
  }, [offered, date]);
  return state;
}
