import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import type { EntitlementView } from '@/app/entitlement';
import {
  StoreError,
  buyStorePlan,
  loadStorePlans,
  manageStoreSubscription,
  redeemOfferCode,
  restoreStorePurchases,
} from '@/app/storePurchases';
import { useAppFlags } from '@/app/flags';
import {
  Card,
  InlineNotice,
  PrimaryButton,
  SecondaryButton,
  Skeleton,
  TextButton,
} from '@/components/kit';
import { TRIAL_DAYS } from '@/domain/entitlement/limits';
import {
  STORE_PERIOD,
  storeTerms,
  type StorePlan,
  type StorePlanId,
} from '@/domain/entitlement/storePlans';
import { cn } from '@/lib/cn';
import { formatCalendarDate } from '@/lib/format';
import { markProJustStarted } from '../justPaid';

/**
 * Pro in the iPhone app: the App Store's own plans and prices, Apple's purchase sheet, Restore
 * purchases, and the renewal terms Apple asks for next to the button. Loaded only in the store
 * build. Nothing here grants Pro: the server asks Apple and turns it on.
 */

export function useStoreCheckout(initialPlan: StorePlanId = 'yearly') {
  const [plans, setPlans] = useState<StorePlan[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [choice, setChoice] = useState<StorePlanId>(initialPlan);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);
  const flags = useAppFlags();

  useEffect(() => {
    let live = true;
    loadStorePlans()
      .then((p) => {
        if (!live) return;
        setPlans(p);
        setLoadFailed(p.length === 0);
      })
      .catch(() => {
        if (!live) return;
        setPlans([]);
        setLoadFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const plan = plans?.find((p) => p.id === choice) ?? plans?.[0] ?? null;

  const done = () => {
    markProJustStarted();
    // The whole app comes back with Pro on, every gate included.
    window.location.reload();
  };

  const buy = async () => {
    if (!plan || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const out = await buyStorePlan(plan.id);
      if (out.result === 'active') done();
      else if (out.result === 'pending')
        setMessage({
          tone: 'info',
          text: 'Your purchase is with the App Store. Pro turns on as soon as it is confirmed, even if you close the app.',
        });
    } catch (err) {
      setMessage({
        tone: 'warning',
        text:
          err instanceof StoreError ? err.message : 'The purchase did not go through. Try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (restoring) return;
    setRestoring(true);
    setMessage(null);
    try {
      const out = await restoreStorePurchases();
      if (out.restored) done();
      else
        setMessage({
          tone: 'info',
          text: out.otherAccount
            ? 'This Apple ID’s Pro belongs to another Macrotrophy account. Sign in with that account to use it.'
            : 'No active Pro purchase was found for this Apple ID.',
        });
    } catch {
      setMessage({ tone: 'warning', text: 'Could not reach the App Store. Try again.' });
    } finally {
      setRestoring(false);
    }
  };

  return {
    plans,
    loadFailed,
    plan,
    choice,
    setChoice,
    busy,
    restoring,
    message,
    buy,
    restore,
    paymentsOn: flags.payments,
  };
}

export type StoreCheckout = ReturnType<typeof useStoreCheckout>;

export function StorePlanList({
  plans,
  value,
  onChange,
}: {
  plans: StorePlan[];
  value: StorePlanId;
  onChange: (id: StorePlanId) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Pro plans" className="flex flex-col gap-2" data-store-plans>
      {plans.map((p) => {
        const selected = p.id === value;
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(p.id)}
            className={cn(
              'pressable chrome flex min-h-16 w-full items-center gap-3 rounded-nested bg-surface-2 px-4 py-3 text-left text-text-1',
              selected && 'ring-2 ring-lime ring-inset',
            )}
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex flex-wrap items-center gap-2">
                <span className="type-headline">{p.label}</span>
                {p.saving ? (
                  <span className="type-caption rounded-full bg-lime px-2 py-0.5 font-semibold text-on-lime">
                    Save {p.saving}%
                  </span>
                ) : null}
              </span>
              {p.perMonth ? (
                <span className="type-meta tabular text-text-2">{p.perMonth} a month</span>
              ) : null}
            </span>
            <span className="text-right">
              <span className="type-title tabular block">{p.priceString}</span>
              <span className="type-meta block text-text-2">{STORE_PERIOD[p.id]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Apple's renewal terms, Terms and Privacy, Restore purchases and offer codes. */
export function StoreFinePrint({ checkout }: { checkout: StoreCheckout }) {
  const { plan, restore, restoring } = checkout;
  return (
    <div className="mt-3 flex flex-col items-center gap-2 text-center" data-store-terms>
      {plan ? (
        <p className="type-caption text-text-2 [text-wrap:pretty]">
          {storeTerms(plan, 'app_store')}
        </p>
      ) : null}
      <p className="type-caption flex flex-wrap justify-center gap-x-4 text-text-2">
        <Link to="/terms" className="underline">
          Terms of use
        </Link>
        <Link to="/privacy" className="underline">
          Privacy policy
        </Link>
      </p>
      <div className="flex flex-wrap justify-center gap-x-4">
        <TextButton onClick={() => void restore()} data-restore-purchases>
          {restoring ? 'Restoring...' : 'Restore purchases'}
        </TextButton>
        <TextButton onClick={() => void redeemOfferCode().catch(() => {})} data-redeem-code>
          Redeem a code
        </TextButton>
      </div>
    </div>
  );
}

export function StoreMessage({ checkout }: { checkout: StoreCheckout }) {
  const { message } = checkout;
  if (!message) return null;
  return (
    <InlineNotice
      tone={message.tone === 'warning' ? 'warning' : undefined}
      icon={message.tone === 'warning' ? <AlertTriangle /> : <ShieldCheck />}
      className="mt-4"
    >
      <span data-store-message>{message.text}</span>
    </InlineNotice>
  );
}

/** Pro is already on: say where it comes from, with no way to pay twice. */
function StoreMember({ entitlement: e }: { entitlement: EntitlementView }) {
  const until = e.proEndsAt ? formatCalendarDate(e.proEndsAt) : null;
  if (e.store === 'app_store') {
    return (
      <Card as="section" aria-labelledby="manage-title" id="get-pro" data-store-member>
        <h2 id="manage-title" className="type-title text-text-1">
          Your plan
        </h2>
        <p className="type-meta mt-1 text-text-2">
          {e.storeRenews && until
            ? `Billed by the App Store. Renews on ${until}.`
            : until
              ? `Billed by the App Store. Ends on ${until}. It will not renew.`
              : 'Billed by the App Store.'}
        </p>
        <SecondaryButton
          compact
          className="mt-4"
          onClick={() => void manageStoreSubscription().catch(() => {})}
        >
          Manage subscription
        </SecondaryButton>
      </Card>
    );
  }
  // Pro from the website or the trial of an earlier plan: nothing to buy or manage here.
  return (
    <Card as="section" aria-labelledby="manage-title" id="get-pro" data-store-member>
      <h2 id="manage-title" className="type-title text-text-1">
        Your plan
      </h2>
      <p className="type-meta mt-1 text-text-2">
        {until ? `Pro is active until ${until}.` : 'Pro is active.'}
      </p>
    </Card>
  );
}

/** The plans card for the Pro page and the trial page in the iPhone app. */
export default function StorePlansSection({ entitlement: e }: { entitlement: EntitlementView }) {
  if (e.plan === 'founding') return null;
  if (e.plan === 'pro') return <StoreMember entitlement={e} />;
  return <StoreBuy entitlement={e} />;
}

function StoreBuy({ entitlement: e }: { entitlement: EntitlementView }) {
  const checkout = useStoreCheckout();
  const { plans, loadFailed, plan, choice, setChoice, busy, buy, paymentsOn } = checkout;
  if (plans === null) {
    return (
      <div id="get-pro" aria-busy aria-label="Loading plans">
        <Skeleton height="20rem" radius="panel" />
      </div>
    );
  }
  return (
    <Card emphasis as="section" aria-labelledby="plans-title" id="get-pro" data-buy-plan>
      <h2 id="plans-title" className="type-title text-text-1">
        Pro plans
      </h2>
      <p className="type-meta mt-1 mb-4 text-text-2">
        {e.plan === 'trial' && e.trialEndsAt
          ? `Your free trial runs until ${formatCalendarDate(e.trialEndsAt)}. Subscribing now starts your plan today.`
          : `Every Pro feature, renewed automatically until you cancel. New accounts get ${TRIAL_DAYS} days free first.`}
      </p>
      {loadFailed || !plan ? (
        <InlineNotice icon={<ShieldCheck />}>
          Plans could not be loaded from the App Store. Check your connection and open this page
          again.
        </InlineNotice>
      ) : (
        <>
          <StorePlanList plans={plans} value={choice} onChange={setChoice} />
          <StoreMessage checkout={checkout} />
          {!paymentsOn ? (
            <p className="type-meta mt-3 text-text-2" data-payments-paused>
              Purchases are paused for a short while. Try again later.
            </p>
          ) : null}
          <PrimaryButton
            block
            className="mt-5"
            loading={busy}
            disabled={e.unknown || !paymentsOn}
            onClick={() => void buy()}
            data-buy-pro
          >
            {`Subscribe for ${plan.priceString} ${STORE_PERIOD[plan.id]}`}
          </PrimaryButton>
        </>
      )}
      <StoreFinePrint checkout={checkout} />
    </Card>
  );
}
