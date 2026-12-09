import { useEffect, useState } from 'react';
import { supabase } from '@/data/sync/supabase';

/**
 * Today's Macrotrophy AI uses and limits for the signed-in member (`get_my_ai_limits`, migration
 * 0048), for the "left today" lines and the Pro comparison. The server decides the tier and
 * enforces the limits; this only shows them. Null while loading, offline, or before the
 * migration runs: screens then show nothing rather than a guess.
 */
export type AiTierName = 'paid' | 'trial' | 'free';
export type AiCountName = 'chat' | 'food' | 'photo' | 'snap' | 'search';
export type TierLimits = Record<AiCountName, number>;

export interface AiLimitsView {
  tier: AiTierName;
  trial: TierLimits;
  paid: TierLimits;
  used: Partial<Record<AiCountName, number>>;
}

const KINDS: AiCountName[] = ['chat', 'food', 'photo', 'snap', 'search'];

function readTier(raw: unknown): TierLimits | null {
  if (!raw || typeof raw !== 'object') return null;
  const out = {} as TierLimits;
  for (const k of KINDS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return null;
    out[k] = v;
  }
  return out;
}

/** The server's answer, checked; null when anything is missing. */
export function parseAiLimits(raw: unknown): AiLimitsView | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const tier = r.tier === 'paid' || r.tier === 'trial' || r.tier === 'free' ? r.tier : null;
  const limits = (r.limits ?? {}) as Record<string, unknown>;
  const trial = readTier(limits.trial);
  const paid = readTier(limits.paid);
  if (!tier || !trial || !paid) return null;
  const used: AiLimitsView['used'] = {};
  const u = (r.used ?? {}) as Record<string, unknown>;
  for (const k of KINDS) if (typeof u[k] === 'number') used[k] = u[k] as number;
  return { tier, trial, paid, used };
}

/** What is left today of a kind, or null when the member has no AI (free) or it is unknown. */
export function leftToday(v: AiLimitsView | null, kind: 'chat' | 'food' | 'photo') {
  if (!v || v.tier === 'free') return null;
  const cap = v[v.tier][kind];
  return { left: Math.max(0, cap - (v.used[kind] ?? 0)), cap };
}

/** "2 of 4 photos left today". */
export function leftLine(v: AiLimitsView | null, kind: 'chat' | 'food' | 'photo'): string | null {
  const l = leftToday(v, kind);
  if (!l) return null;
  const noun = kind === 'photo' ? 'photos' : kind === 'food' ? 'Ask AI answers' : 'AI answers';
  return `${l.left} of ${l.cap} ${noun} left today`;
}

let cache: { at: number; value: AiLimitsView | null } | null = null;
const listeners = new Set<() => void>();

async function load(): Promise<AiLimitsView | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc('get_my_ai_limits');
    if (error) return null;
    return parseAiLimits(data);
  } catch {
    return null;
  }
}

/** Ask again after an AI request, so the line counts it. */
export function refreshAiLimits() {
  cache = null;
  for (const l of listeners) l();
}

export function useAiLimits(): AiLimitsView | null {
  const [value, setValue] = useState<AiLimitsView | null>(cache?.value ?? null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const on = () => setVersion((v) => v + 1);
    listeners.add(on);
    return () => {
      listeners.delete(on);
    };
  }, []);
  useEffect(() => {
    let live = true;
    if (cache && Date.now() - cache.at < 30_000) return;
    void load().then((v) => {
      cache = { at: Date.now(), value: v };
      if (live) setValue(v);
    });
    return () => {
      live = false;
    };
  }, [version]);
  return value;
}
