import { describe, expect, it } from 'vitest';
import { STORE_PRODUCTS } from '../../../supabase/functions/_shared/storeBilling';
import { resolveEntitlement, SubscriptionSnapshot } from './entitlement';
import { STORE_PRODUCT_IDS, storePlans, storeTerms } from './storePlans';

const INDIA = [
  {
    identifier: 'in.macrotrophy.app.pro.monthly',
    price: 199,
    priceString: '₹199.00',
    currencyCode: 'INR',
  },
  {
    identifier: 'in.macrotrophy.app.pro.quarterly',
    price: 499,
    priceString: '₹499.00',
    currencyCode: 'INR',
  },
  {
    identifier: 'in.macrotrophy.app.pro.yearly',
    price: 1799,
    priceString: '₹1,799.00',
    currencyCode: 'INR',
  },
];

describe('store plans', () => {
  it('uses the same product ids as the server, which match App Store Connect', () => {
    expect(
      Object.fromEntries(Object.entries(STORE_PRODUCT_IDS).map(([plan, id]) => [id, plan])),
    ).toEqual(STORE_PRODUCTS);
  });

  it('shows the store prices as the store wrote them, best value first, with honest savings', () => {
    const plans = storePlans(INDIA, 'en-IN');
    expect(plans.map((p) => [p.id, p.priceString])).toEqual([
      ['yearly', '₹1,799.00'],
      ['quarterly', '₹499.00'],
      ['monthly', '₹199.00'],
    ]);
    // 1,799 / 12 = 149.91 a month against 199: 24% less. 499 / 3 = 166.33: 16% less.
    expect(plans.map((p) => p.saving)).toEqual([24, 16, null]);
    expect(plans[0]!.perMonth).toBe('₹149.91');
    expect(plans[2]!.perMonth).toBeNull();
  });

  it('works in other currencies and leaves out what it does not know', () => {
    const plans = storePlans(
      [
        {
          identifier: 'in.macrotrophy.app.pro.monthly',
          price: 4.99,
          priceString: '$4.99',
          currencyCode: 'USD',
        },
        {
          identifier: 'in.macrotrophy.app.pro.yearly',
          price: 44.99,
          priceString: '$44.99',
          currencyCode: 'USD',
        },
        {
          identifier: 'in.macrotrophy.app.coins',
          price: 1,
          priceString: '$1',
          currencyCode: 'USD',
        },
        {
          identifier: 'in.macrotrophy.app.pro.quarterly',
          price: 0,
          priceString: '',
          currencyCode: 'USD',
        },
      ],
      'en-US',
    );
    expect(plans.map((p) => p.id)).toEqual(['yearly', 'monthly']);
    expect(plans[0]!.perMonth).toBe('$3.74');
    expect(plans[0]!.saving).toBe(24);
    expect(storePlans([])).toEqual([]);
  });

  it('says what Apple asks next to the button: price, length, renewal and how to cancel', () => {
    const yearly = storePlans(INDIA, 'en-IN')[0]!;
    const text = storeTerms(yearly, 'app_store');
    expect(text).toContain('₹1,799.00 a year');
    expect(text).toContain('Apple ID');
    expect(text).toContain('renews automatically');
    expect(text).toContain('24 hours before the end of the period');
    expect(text).toContain('Settings');
    expect(text).not.toMatch(/—/);
  });
});

describe('entitlement from a store purchase', () => {
  const now = new Date('2026-12-20T10:00:00Z');
  const base = {
    status: 'active',
    trial_started_at: '2026-12-01T00:00:00Z',
    trial_expires_at: '2026-12-15T00:00:00Z',
    pro_started_at: '2026-12-15T00:00:00Z',
    pro_expires_at: '2027-01-15T00:00:00Z',
    payment_reference: null,
    payment_submitted_at: null,
    updated_at: '2026-12-15T00:00:00Z',
    server_now: '2026-12-20T10:00:00Z',
  };

  it('older servers send no store fields, and nothing changes', () => {
    const e = resolveEntitlement(SubscriptionSnapshot.parse(base), now);
    expect(e.plan).toBe('pro');
    expect(e.store).toBeNull();
    expect(e.storeRenews).toBe(false);
  });

  it('names the store while its period is the one running', () => {
    const snap = SubscriptionSnapshot.parse({
      ...base,
      store: 'app_store',
      store_product: 'in.macrotrophy.app.pro.monthly',
      store_expires_at: '2027-01-15T00:00:00Z',
      store_will_renew: true,
    });
    const e = resolveEntitlement(snap, now);
    expect(e.store).toBe('app_store');
    expect(e.storeRenews).toBe(true);
    expect(e.renews).toBe(false);
    const after = resolveEntitlement(
      SubscriptionSnapshot.parse({
        ...base,
        pro_expires_at: '2027-06-01T00:00:00Z',
        store: 'app_store',
        store_expires_at: '2026-12-18T00:00:00Z',
        store_will_renew: false,
      }),
      now,
    );
    expect(after.plan).toBe('pro');
    expect(after.store).toBeNull();
  });
});
