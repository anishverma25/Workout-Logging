import { recordStep } from '@/app/onboardingEvents';
import { useEntitlement } from '@/app/entitlement';
import { useAppFlags } from '@/app/flags';
import { InlineNotice } from '@/components/kit';
import { STORE_PERIOD } from '@/domain/entitlement/storePlans';
import { ObPrimary } from '@/features/onboarding/ui';
import { ShieldCheck } from 'lucide-react';
import {
  Compare,
  CreatorQuote,
  FounderNote,
  PlanSummary,
  Shell,
  Timeline,
} from '../paywall/PlanReadyPage';
import { StoreFinePrint, StoreMessage, StorePlanList, useStoreCheckout } from './StorePlans';

/**
 * "Your personal plan is ready" in the iPhone app: the same plan, trial dates, creator and
 * founder note as the website, with the App Store's plans and prices and Apple's terms.
 */
export default function StorePaywall({
  session,
  variant,
  onFree,
}: {
  session: string | null;
  variant: 'a' | 'b';
  onFree: () => void;
}) {
  const e = useEntitlement();
  const flags = useAppFlags();
  const checkout = useStoreCheckout(flags.paywall_default_plan);
  const { plans, loadFailed, plan, choice, setChoice, busy } = checkout;
  const step = (name: string) => session && recordStep(session, name, variant);

  return (
    <Shell
      footer={
        <>
          {plan && !loadFailed ? (
            <ObPrimary
              loading={busy}
              disabled={e.unknown || !flags.payments}
              onClick={() => {
                step('pw_buy_clicked');
                step('checkout_opened');
                void checkout.buy().finally(() => step('checkout_closed'));
              }}
              data-buy-pro
            >
              Start my plan with Pro · {plan.priceString} {STORE_PERIOD[plan.id]}
            </ObPrimary>
          ) : null}
          <button
            type="button"
            onClick={() => {
              step('pw_free_clicked');
              onFree();
            }}
            className="pressable flex min-h-[3.25rem] w-full flex-col items-center justify-center rounded-[0.75rem] text-text-1"
            data-continue-free
          >
            <span className="text-[0.9375rem] font-semibold">Continue with Free</span>
            <span className="text-xs text-lime">14-day Pro free trial included</span>
          </button>
        </>
      }
    >
      <PlanSummary />
      <Timeline />
      <CreatorQuote />
      {variant === 'b' ? <FounderNote /> : null}

      <section aria-labelledby="price-title" className="mt-10" data-price-cards>
        <h2
          id="price-title"
          className="text-[1.375rem] leading-7 font-bold tracking-[-0.016em] text-text-1"
        >
          Keep Pro, if you love it
        </h2>
        <p className="mt-1.5 mb-5 text-[0.9375rem] text-text-2">
          Enjoy your free days first. Subscribe whenever you’re ready.
        </p>
        {plans === null ? null : loadFailed || !plan ? (
          <InlineNotice icon={<ShieldCheck />}>
            Plans could not be loaded from the App Store. You still have your 14 free days of Pro,
            and you can choose a plan later from More.
          </InlineNotice>
        ) : (
          <StorePlanList
            plans={plans}
            value={choice}
            onChange={(id) => {
              setChoice(id);
              step(`pw_plan_selected:${id}`);
            }}
          />
        )}
        <StoreMessage checkout={checkout} />
        {!flags.payments ? (
          <p className="type-meta mt-3 text-text-2" data-payments-paused>
            Purchases are paused for a short while. Try again later.
          </p>
        ) : null}
        <StoreFinePrint checkout={checkout} />
      </section>

      <Compare onOpen={() => step('pw_compare_opened')} />
      <p className="mt-8 text-[0.9375rem] leading-[1.375rem] text-text-2">
        <span className="font-semibold text-text-1">Your data stays yours.</span> Everything you log
        stays in your account, whether or not you choose Pro.
      </p>
    </Shell>
  );
}
