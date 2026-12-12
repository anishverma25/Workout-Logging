import { useSyncExternalStore } from 'react';
import { supabase } from '@/data/sync/supabase';

/**
 * Switches the owner can flip in the SQL editor (`app_settings.flags`, migration 0028) to turn
 * something off in seconds without a deploy: `ai_chat`, `ai_food`, `ai_photo`, `payments`,
 * `groups`, `cycle_brain` (false turns it off) and `notice` (one line shown to everyone). Anything left out
 * is on, except `google_sign_in`, which stays off until it is set to true (only once Google is
 * set up as a sign-in provider in Supabase). Read on start and every 10 minutes; when the server cannot be reached, everything
 * stays on (the server still enforces its own limits).
 */
export interface AppFlags {
  ai_chat: boolean;
  ai_food: boolean;
  ai_photo: boolean;
  payments: boolean;
  groups: boolean;
  /** Her cycle profile in the Brain and targets (women 1B). False keeps only the 1A safety. */
  cycle_brain: boolean;
  /** Continue with Google on sign in and sign up. Off unless set to true. */
  google_sign_in: boolean;
  /**
   * The new onboarding for people without an account (December 2026). On unless set to false;
   * false brings back the tour, sign-up and setup, with no deploy.
   */
  onboarding_v2: boolean;
  /** The founder note test on the Pro screen: off shows everyone the note (variant B). */
  paywall_test: { on: boolean; b: number };
  /** The creator quoted on the Pro screen, by Instagram handle. */
  paywall_creator: string | null;
  /** The plan selected first on the Pro screen. */
  paywall_default_plan: 'monthly' | 'quarterly' | 'yearly';
  /** Delivery of reminders by web push and in the store apps (later releases). Off unless true. */
  push_web: boolean;
  push_native: boolean;
  notice: string | null;
}

export const ALL_ON: AppFlags = {
  ai_chat: true,
  ai_food: true,
  ai_photo: true,
  payments: true,
  groups: true,
  cycle_brain: true,
  google_sign_in: false,
  onboarding_v2: true,
  paywall_test: { on: false, b: 50 },
  paywall_creator: null,
  paywall_default_plan: 'yearly',
  push_web: false,
  push_native: false,
  notice: null,
};

/** Reads the server's answer, keeping only what it knows; pure, for tests. */
export function parseFlags(raw: unknown): AppFlags {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const on = (
    k: 'ai_chat' | 'ai_food' | 'ai_photo' | 'payments' | 'groups' | 'cycle_brain' | 'onboarding_v2',
  ) => o[k] !== false;
  const test =
    o.paywall_test && typeof o.paywall_test === 'object'
      ? (o.paywall_test as Record<string, unknown>)
      : {};
  const share =
    typeof test.b === 'number' && Number.isFinite(test.b)
      ? Math.min(100, Math.max(0, Math.round(test.b)))
      : 50;
  const plan = o.paywall_default_plan;
  const notice =
    typeof o.notice === 'string' && o.notice.trim() ? o.notice.trim().slice(0, 140) : null;
  return {
    ai_chat: on('ai_chat'),
    ai_food: on('ai_food'),
    ai_photo: on('ai_photo'),
    payments: on('payments'),
    groups: on('groups'),
    cycle_brain: on('cycle_brain'),
    google_sign_in: o.google_sign_in === true,
    onboarding_v2: on('onboarding_v2'),
    paywall_test: { on: test.on === true, b: share },
    paywall_creator:
      typeof o.paywall_creator === 'string' && /^[a-z0-9._]{1,40}$/i.test(o.paywall_creator)
        ? o.paywall_creator.toLowerCase()
        : null,
    paywall_default_plan:
      plan === 'monthly' || plan === 'quarterly' || plan === 'yearly' ? plan : 'yearly',
    push_web: o.push_web === true,
    push_native: o.push_native === true,
    notice,
  };
}

let flags: AppFlags = ALL_ON;
const listeners = new Set<() => void>();
let started = false;

async function load() {
  if (!supabase) return;
  try {
    const { data, error } = await supabase.rpc('get_app_flags');
    // A server without migration 0028 answers with an error: everything stays on.
    if (error) return;
    flags = parseFlags(data);
    listeners.forEach((l) => l());
  } catch {
    // Offline: keep the last answer.
  }
}

export function startFlags() {
  if (started || typeof window === 'undefined') return;
  started = true;
  void load();
  setInterval(() => {
    if (document.visibilityState === 'visible') void load();
  }, 10 * 60_000);
}

export const getFlags = () => flags;

export function useAppFlags(): AppFlags {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => flags,
  );
}

/** The words shown when a switched-off feature is used. */
export const PAUSED = 'This is paused for a short while. Try again later.';
