-- Store purchases (App Store, later Google Play) for the iPhone and Android apps.
--
-- The website keeps Razorpay. In the store apps Pro is bought through the store, checked by the
-- billing Edge Function with the store's own server API, and written here by service-role
-- functions only. Pro still lives in subscriptions.pro_expires_at, because every server check
-- (AI, community, limits) reads that column.

-- One row per store subscription (Apple's original transaction id). Its owner is fixed by the
-- first account that verified it, so a second account on the same Apple ID cannot take it.
create table if not exists public.store_subscriptions (
  original_transaction_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  store text not null check (store in ('app_store', 'play')),
  product_id text not null,
  plan text not null,
  environment text not null,
  expires_at timestamptz,
  will_renew boolean,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists store_subscriptions_user on public.store_subscriptions (user_id);
alter table public.store_subscriptions enable row level security;
revoke all on public.store_subscriptions from public, anon, authenticated;

alter table public.subscriptions
  add column if not exists store text check (store is null or store in ('app_store', 'play')),
  add column if not exists store_product text,
  add column if not exists store_expires_at timestamptz,
  add column if not exists store_will_renew boolean;

-- A verified store transaction: record it, and give Pro to its end (never shortening Pro the
-- member already has). A revoked or refunded one takes away only the Pro the store gave.
create or replace function public.billing_store_apply(
  p_user uuid,
  p_store text,
  p_original text,
  p_product text,
  p_plan text,
  p_environment text,
  p_expires_at timestamptz,
  p_will_renew boolean,
  p_revoked boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
  sub public.subscriptions%rowtype;
begin
  if p_user is null or p_original is null or p_original = '' then
    raise exception 'Missing user or transaction' using errcode = '22023';
  end if;
  select st.user_id into owner
  from public.store_subscriptions st
  where st.original_transaction_id = p_original;
  if owner is not null and owner <> p_user then
    return jsonb_build_object('ok', false, 'reason', 'other_account');
  end if;

  select * into sub from public.subscriptions s where s.user_id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_account');
  end if;

  insert into public.store_subscriptions as st (
    original_transaction_id, user_id, store, product_id, plan, environment, expires_at,
    will_renew, revoked_at
  )
  values (
    p_original, p_user, p_store, p_product, p_plan, p_environment, p_expires_at, p_will_renew,
    case when p_revoked then now() end
  )
  on conflict (original_transaction_id) do update
  set product_id = excluded.product_id,
      plan = excluded.plan,
      environment = excluded.environment,
      expires_at = excluded.expires_at,
      will_renew = excluded.will_renew,
      revoked_at = case when p_revoked then coalesce(st.revoked_at, now()) else null end,
      updated_at = now();

  if p_revoked then
    -- Only the Pro this store transaction gave is taken back.
    if sub.store_expires_at is not null and sub.pro_expires_at = sub.store_expires_at then
      update public.subscriptions s
      set pro_expires_at = least(s.pro_expires_at, now()),
          store_expires_at = least(s.store_expires_at, now()),
          store_will_renew = false
      where s.user_id = p_user;
    else
      update public.subscriptions s
      set store_will_renew = false
      where s.user_id = p_user;
    end if;
  elsif p_expires_at is not null and p_expires_at > now() then
    update public.subscriptions s
    set status = 'active',
        pro_started_at = case
          when s.pro_expires_at is not null and s.pro_expires_at > now()
            then least(coalesce(s.pro_started_at, now()), now())
          else now()
        end,
        pro_expires_at = greatest(coalesce(s.pro_expires_at, now()), p_expires_at),
        store = p_store,
        store_product = p_product,
        store_expires_at = greatest(coalesce(s.store_expires_at, p_expires_at), p_expires_at),
        store_will_renew = p_will_renew
    where s.user_id = p_user;
  else
    -- Expired: nothing to give, only the renew state to keep honest.
    update public.subscriptions s
    set store_will_renew = p_will_renew
    where s.user_id = p_user and s.store = p_store;
  end if;

  select * into sub from public.subscriptions s where s.user_id = p_user;
  return jsonb_build_object(
    'ok', true,
    'pro_expires_at', sub.pro_expires_at,
    'store_expires_at', sub.store_expires_at
  );
end;
$$;
revoke all on function public.billing_store_apply(uuid, text, text, text, text, text, timestamptz, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.billing_store_apply(uuid, text, text, text, text, text, timestamptz, boolean, boolean)
  to service_role;

-- The owner of a store transaction, for server notifications that carry no account.
create or replace function public.billing_store_owner(p_original text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select st.user_id from public.store_subscriptions st where st.original_transaction_id = p_original;
$$;
revoke all on function public.billing_store_owner(text) from public, anon, authenticated;
grant execute on function public.billing_store_owner(text) to service_role;

-- The member's snapshot gains the store fields (everything else as in 0041).
create or replace function public.get_my_subscription()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  ended timestamptz := (select a.early_access_ended_at from public.app_settings a where a.id);
  result jsonb;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'status', s.status,
    'trial_started_at', s.trial_started_at,
    'trial_expires_at', s.trial_expires_at,
    'pro_started_at', s.pro_started_at,
    'pro_expires_at', s.pro_expires_at,
    'payment_reference', s.payment_reference,
    'payment_submitted_at', s.payment_submitted_at,
    'updated_at', s.updated_at,
    'server_now', now(),
    'early_access', ended is null or now() < ended,
    'founding_member', ended is null or s.created_at < ended,
    'billing_plan', s.billing_plan,
    'billing_kind', s.billing_kind,
    'billing_status', s.razorpay_status,
    'cancel_at_period_end', s.cancel_at_period_end,
    'coaching_expires_at', s.coaching_expires_at,
    'legacy_price', s.legacy_price and s.billing_kind = 'subscription',
    'store', s.store,
    'store_product', s.store_product,
    'store_expires_at', s.store_expires_at,
    'store_will_renew', s.store_will_renew,
    'early_code', case
      when s.early_member
        and not exists (
          select 1 from public.coupon_uses u join public.coupons c on c.code = u.code
          where u.user_id = uid and c.early_members_only
        )
      then (
        select c.code from public.coupons c
        where c.early_members_only and c.active
          and (c.expires_at is null or c.expires_at > now())
        order by c.created_at desc
        limit 1
      )
    end,
    'early_percent', case
      when s.early_member
        and not exists (
          select 1 from public.coupon_uses u join public.coupons c on c.code = u.code
          where u.user_id = uid and c.early_members_only
        )
      then (
        select c.percent from public.coupons c
        where c.early_members_only and c.active
          and (c.expires_at is null or c.expires_at > now())
        order by c.created_at desc
        limit 1
      )
    end
  )
  into result
  from public.subscriptions s
  where s.user_id = uid;
  return result;
end;
$$;
revoke all on function public.get_my_subscription() from public, anon;
grant execute on function public.get_my_subscription() to authenticated;
