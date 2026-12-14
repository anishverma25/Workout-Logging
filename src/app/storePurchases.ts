import { NativePurchases, PURCHASE_TYPE, type Transaction } from '@capgo/native-purchases';
import { supabase } from '@/data/sync/supabase';
import {
  STORE_PRODUCT_IDS,
  storePlans,
  type StorePlan,
  type StorePlanId,
} from '@/domain/entitlement/storePlans';
import { getAccountState, subscribeAccount } from './account';
import { refreshEntitlement } from './entitlement';
import { nativePlatform } from './platform';

/**
 * Pro in the App Store (store apps only; the website never loads this file). The phone only
 * buys; our server asks Apple what was bought and turns Pro on. A transaction is finished on the
 * phone only after the server has recorded it, so a purchase interrupted by a closed app or a lost
 * connection is offered again on the next launch, never lost.
 */

export class StoreError extends Error {
  constructor(
    message: string,
    readonly reason: string = 'failed',
  ) {
    super(message);
  }
}

export type StoreResult =
  { result: 'active'; until: string | null } | { result: 'cancelled' } | { result: 'pending' };

const STORE = 'app_store' as const;

export const storeName = () => (nativePlatform() === 'android' ? 'Google Play' : 'the App Store');

let products: StorePlan[] | null = null;

export async function loadStorePlans(): Promise<StorePlan[]> {
  if (products) return products;
  const { products: found } = await NativePurchases.getProducts({
    productIdentifiers: Object.values(STORE_PRODUCT_IDS),
    productType: PURCHASE_TYPE.SUBS,
  });
  products = storePlans(found);
  return products;
}

async function verify(
  transactionId: string,
): Promise<{ active: boolean; pro_expires_at: string | null }> {
  if (!supabase) throw new StoreError('Accounts are not set up in this version of the app.');
  const { data, error } = await supabase.functions.invoke('billing/store-verify', {
    body: { store: STORE, transactionId },
  });
  if (error) {
    let message = 'Could not confirm the purchase. Try again.';
    let reason = 'failed';
    try {
      const ctx = (error as { context?: Response }).context;
      const json = ctx ? ((await ctx.json()) as { error?: string; reason?: string }) : null;
      if (json?.error) message = json.error;
      if (json?.reason) reason = json.reason;
    } catch {
      // Keep the general message.
    }
    throw new StoreError(message, reason);
  }
  return data as { active: boolean; pro_expires_at: string | null };
}

/** Answers that mean the server has it on record, so the phone can let go of it. */
const SETTLED = new Set(['other_account', 'wrong_app', 'unknown_product']);

async function settle(t: Transaction): Promise<{ active: boolean; pro_expires_at: string | null }> {
  try {
    const out = await verify(t.transactionId);
    await NativePurchases.finishTransaction({ transactionId: t.transactionId }).catch(() => {});
    return out;
  } catch (err) {
    if (err instanceof StoreError && SETTLED.has(err.reason)) {
      await NativePurchases.finishTransaction({ transactionId: t.transactionId }).catch(() => {});
    }
    throw err;
  }
}

const cancelledByPerson = (err: unknown) => {
  const text =
    `${(err as { code?: unknown })?.code ?? ''} ${(err as Error)?.message ?? ''}`.toLowerCase();
  return /cancel/.test(text);
};

export async function buyStorePlan(plan: StorePlanId): Promise<StoreResult> {
  const account = getAccountState();
  const userId = account.status === 'signedIn' ? account.user?.id : null;
  if (!userId) throw new StoreError('Sign in first.', 'signed_out');
  let t: Transaction;
  try {
    t = await NativePurchases.purchaseProduct({
      productIdentifier: STORE_PRODUCT_IDS[plan],
      productType: PURCHASE_TYPE.SUBS,
      appAccountToken: userId,
      autoAcknowledgePurchases: false,
    });
  } catch (err) {
    if (cancelledByPerson(err)) return { result: 'cancelled' };
    const text = (err as Error)?.message ?? '';
    if (/pending|deferred|ask to buy/i.test(text)) return { result: 'pending' };
    throw new StoreError(
      text ? `${storeName()} says: ${text}` : 'The purchase did not go through.',
    );
  }
  try {
    const out = await settle(t);
    await refreshEntitlement();
    return { result: 'active', until: out.pro_expires_at };
  } catch (err) {
    if (err instanceof StoreError && err.reason === 'other_account') throw err;
    // Paid, but not confirmed yet: the next launch (or the listener) confirms it.
    return { result: 'pending' };
  }
}

/**
 * Restore: asks the store for this Apple ID's purchases and confirms each with the server.
 * Returns whether Pro is on afterwards.
 */
export async function restoreStorePurchases(): Promise<{
  restored: boolean;
  otherAccount: boolean;
}> {
  await NativePurchases.restorePurchases().catch(() => {});
  const { purchases } = await NativePurchases.getPurchases({
    productType: PURCHASE_TYPE.SUBS,
    onlyCurrentEntitlements: true,
  });
  let restored = false;
  let otherAccount = false;
  for (const t of purchases) {
    try {
      const out = await settle(t);
      restored ||= out.active;
    } catch (err) {
      if (err instanceof StoreError && err.reason === 'other_account') otherAccount = true;
    }
  }
  await refreshEntitlement();
  return { restored, otherAccount };
}

export const manageStoreSubscription = () => NativePurchases.manageSubscriptions();

export const redeemOfferCode = () => NativePurchases.presentOfferCodeRedeemSheet();

let started = false;

/**
 * At launch: purchases that were paid but not confirmed (the app closed, no connection) and
 * renewals or Ask to Buy approvals that arrive while the app is open are confirmed with the
 * server, once someone is signed in.
 */
export function startStorePurchases() {
  if (started) return;
  started = true;
  const busy = new Set<string>();
  const handle = (t: Transaction) => {
    const account = getAccountState();
    if (account.status !== 'signedIn' || busy.has(t.transactionId)) return;
    busy.add(t.transactionId);
    void settle(t)
      .then(() => refreshEntitlement())
      .catch(() => {})
      .finally(() => busy.delete(t.transactionId));
  };
  const sweep = () => {
    if (getAccountState().status !== 'signedIn') return;
    void NativePurchases.getUnfinishedTransactions()
      .then(({ transactions }) => transactions.forEach(handle))
      .catch(() => {});
  };
  void NativePurchases.configure({ autoFinishTransactions: false })
    .catch(() => {})
    .then(() => NativePurchases.addListener('transactionUpdated', handle))
    .catch(() => {})
    .then(sweep);
  let last: string | null = null;
  subscribeAccount(() => {
    const s = getAccountState();
    const id = s.status === 'signedIn' ? (s.user?.id ?? null) : null;
    if (id && id !== last) sweep();
    last = id;
  });
}
