/**
 * Pro in the App Store and Google Play: the product ids, and how the store's own prices are
 * shown. Prices always come from the store, in the person's currency; nothing here invents one.
 * The ids must match App Store Connect and `STORE_PRODUCTS` in
 * supabase/functions/_shared/storeBilling.ts (tested).
 */

export type StorePlanId = 'monthly' | 'quarterly' | 'yearly';

export const STORE_PRODUCT_IDS: Record<StorePlanId, string> = {
  monthly: 'in.macrotrophy.app.pro.monthly',
  quarterly: 'in.macrotrophy.app.pro.quarterly',
  yearly: 'in.macrotrophy.app.pro.yearly',
};

export const STORE_PLAN_ORDER: StorePlanId[] = ['yearly', 'quarterly', 'monthly'];

export const STORE_MONTHS: Record<StorePlanId, number> = { monthly: 1, quarterly: 3, yearly: 12 };

export const STORE_LABEL: Record<StorePlanId, string> = {
  monthly: 'Monthly',
  quarterly: '3 months',
  yearly: 'Yearly',
};

export const STORE_PERIOD: Record<StorePlanId, string> = {
  monthly: 'a month',
  quarterly: 'every 3 months',
  yearly: 'a year',
};

/** What the store says about one product. */
export interface StoreProduct {
  identifier: string;
  price: number;
  priceString: string;
  currencyCode: string;
}

export interface StorePlan {
  id: StorePlanId;
  productId: string;
  label: string;
  months: number;
  /** The store's own price text, such as ₹199.00 or $4.99. */
  priceString: string;
  price: number;
  currencyCode: string;
  /** Per month in the same currency, for plans longer than a month. */
  perMonth: string | null;
  /** Percent saved per month against the monthly plan, rounded down. */
  saving: number | null;
}

const planFor = (productId: string): StorePlanId | null =>
  (Object.keys(STORE_PRODUCT_IDS) as StorePlanId[]).find(
    (k) => STORE_PRODUCT_IDS[k] === productId,
  ) ?? null;

function money(amount: number, currency: string, locale?: string): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** The plans the store returned, best value first. Unknown products are left out. */
export function storePlans(products: StoreProduct[], locale?: string): StorePlan[] {
  const rows = products
    .map((p) => ({ p, id: planFor(p.identifier) }))
    .filter((r): r is { p: StoreProduct; id: StorePlanId } => r.id !== null && r.p.price > 0);
  const monthly = rows.find((r) => r.id === 'monthly');
  return STORE_PLAN_ORDER.flatMap((id) => {
    const row = rows.find((r) => r.id === id);
    if (!row) return [];
    const months = STORE_MONTHS[id];
    const per = row.p.price / months;
    const sameCurrency = monthly && monthly.p.currencyCode === row.p.currencyCode;
    const pct =
      id !== 'monthly' && sameCurrency ? Math.floor((1 - per / monthly.p.price) * 100) : null;
    return [
      {
        id,
        productId: row.p.identifier,
        label: STORE_LABEL[id],
        months,
        priceString: row.p.priceString,
        price: row.p.price,
        currencyCode: row.p.currencyCode,
        perMonth:
          months > 1 ? money(Math.floor(per * 100) / 100, row.p.currencyCode, locale) : null,
        saving: pct !== null && pct > 0 ? pct : null,
      },
    ];
  });
}

/**
 * Apple's required words next to a subscription (Schedule 2, 3.8(b)): what it is, its length,
 * its price, and how renewal and cancelling work.
 */
export function storeTerms(plan: StorePlan, store: 'app_store' | 'play'): string {
  const account = store === 'app_store' ? 'Apple ID' : 'Google Play account';
  const where =
    store === 'app_store'
      ? 'in Settings, your name, Subscriptions'
      : 'in Google Play, Payments and subscriptions';
  return (
    `Macrotrophy Pro, ${plan.priceString} ${STORE_PERIOD[plan.id]}. ` +
    `Payment is charged to your ${account} when you confirm. ` +
    `It renews automatically at the same price unless you turn off auto-renew at least 24 hours before the end of the period. ` +
    `You can manage or cancel it any time ${where}.`
  );
}
