import { ProIcon } from '@/components/ui/BrandIcons';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { formatRupees, usePlans } from '@/app/billing';
import { useEntitlement } from '@/app/entitlement';
import { IS_NATIVE } from '@/app/platform';
import { CapsuleButton } from '@/components/kit';
import { cn } from '@/lib/cn';

const DAY_MS = 86_400_000;

/**
 * Pro near the top of More and Profile (owner request, UI v3 A2), so buying it is one tap from
 * anywhere in the app. It says the real price first, worked out from the plans the server sent,
 * and never claims anything that is not true for this account: a trial row only during a trial,
 * a member row for members, and no price at all until the plans have loaded.
 */
export function ProRow({ className }: { className?: string }) {
  const e = useEntitlement();
  const plans = usePlans();
  if (e.loading || e.plan === 'guest') return null;

  // The real monthly price, as the Pro page shows it.
  // The store apps show prices only from the store, on the Pro page.
  const monthly = IS_NATIVE ? null : (plans?.find((p) => p.id === 'monthly')?.priceInr ?? null);
  const price = monthly !== null ? `${formatRupees(monthly)} a month` : null;

  const member = e.pro && e.plan !== 'trial';
  const trialDays =
    e.plan === 'trial' && e.remainingMs !== null
      ? Math.max(1, Math.ceil(e.remainingMs / DAY_MS))
      : null;

  const title = member
    ? 'Macrotrophy Pro'
    : trialDays !== null
      ? `Pro trial · ${trialDays} ${trialDays === 1 ? 'day' : 'days'} left`
      : 'Get Macrotrophy Pro';
  const detail = member
    ? e.renews
      ? 'Active. Manage your plan'
      : 'Active. Extend or manage your plan'
    : [price, 'cancel any time'].filter(Boolean).join(' · ') ||
      'Progress analysis, food insights and Macrotrophy AI';

  const body = (
    <>
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-lime-dim text-lime"
      >
        <ProIcon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="type-headline block text-text-1">{title}</span>
        <span className="type-subhead block text-text-2">{detail}</span>
      </span>
    </>
  );

  if (member) {
    return (
      <Link
        to="/pro"
        data-pro-row
        className={cn(
          'pressable chrome flex items-center gap-3 rounded-card bg-surface p-4',
          className,
        )}
      >
        {body}
        <ChevronRight className="size-5 shrink-0 text-text-3" aria-hidden />
      </Link>
    );
  }
  return (
    <div
      data-pro-row
      className={cn('flex items-center gap-3 rounded-card bg-surface p-4', className)}
    >
      <Link to="/pro" className="pressable chrome flex min-w-0 flex-1 items-center gap-3">
        {body}
      </Link>
      <CapsuleButton to="/pro" tone="lime" aria-label={trialDays !== null ? 'Keep Pro' : 'Get Pro'}>
        {trialDays !== null ? 'Keep Pro' : 'Get Pro'}
      </CapsuleButton>
    </div>
  );
}
