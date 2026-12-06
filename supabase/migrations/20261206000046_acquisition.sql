-- Where new people come from (December 2026). First-party, no cookies, no third-party analytics.
--
-- The app keeps a visitor's first touch on their phone (src/app/acquisition.ts): a category
-- (organic, ai, social, referral, email, paid, campaign, unattributed), the source, the
-- referring site's domain only, utm_source, utm_medium, utm_campaign, the first page (path only)
-- and the day. It is sent once, with a new account (set_my_acquisition). Visits are counted
-- only as daily totals per source and page (record_visit): no person, address, device, IP or
-- browser is stored for a visit.
--
-- - "unattributed" means no referrer and no campaign tag. It is never called direct: a typed
--   address, a bookmark and an app that hides its referrer look the same.
-- - Nothing here is readable from the app: RLS forced, no policies, no grants on the tables.
--   The owner reads it with acquisition_report() in the SQL editor (docs/admin-acquisition.md).
-- - Kept 400 days, then deleted by the functions themselves.
-- - Safe to run before the app that uses it, and safe to run twice. An app that does not find
--   the functions keeps the first touch for a later try and shows nothing.

create table if not exists public.acquisition_visits (
  day date not null default (now() at time zone 'utc')::date,
  category text not null,
  source text not null default '',
  medium text not null default '',
  campaign text not null default '',
  referrer text not null default '',
  landing text not null,
  visits integer not null default 1,
  primary key (day, category, source, medium, campaign, referrer, landing)
);

create table if not exists public.acquisition (
  user_id uuid primary key references auth.users (id) on delete cascade,
  category text not null,
  source text not null default '',
  medium text not null default '',
  campaign text not null default '',
  referrer text not null default '',
  landing text not null default '',
  first_day date not null,
  signed_up_at timestamptz not null default now()
);
create index if not exists acquisition_signed_up on public.acquisition (signed_up_at desc);

alter table public.acquisition_visits enable row level security;
alter table public.acquisition_visits force row level security;
revoke all on public.acquisition_visits from anon, authenticated;
alter table public.acquisition enable row level security;
alter table public.acquisition force row level security;
revoke all on public.acquisition from anon, authenticated;

-- The same rules as the app's cleaning: anything else is refused, never stored.
create or replace function public.acquisition_value_ok(
  p_category text, p_source text, p_medium text, p_campaign text, p_referrer text, p_landing text
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_category in (
      'organic', 'ai', 'social', 'referral', 'email', 'paid', 'campaign', 'unattributed'
    ), false)
    and coalesce(p_source, '') ~ '^[a-z0-9._-]{0,80}$'
    and coalesce(p_medium, '') ~ '^[a-z0-9._-]{0,40}$'
    and coalesce(p_campaign, '') ~ '^[a-z0-9._-]{0,40}$'
    and coalesce(p_referrer, '') ~ '^[a-z0-9._-]{0,80}$'
    and coalesce(p_landing, '') ~ '^(/[a-z0-9:/-]{0,59})?$';
$$;
revoke all on function public.acquisition_value_ok(text, text, text, text, text, text)
  from public, anon, authenticated;

-- One visit, added to that day's total. Anyone may call it (visitors are not signed in).
create or replace function public.record_visit(
  p_category text, p_source text, p_medium text, p_campaign text, p_referrer text, p_landing text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
begin
  if not public.acquisition_value_ok(p_category, p_source, p_medium, p_campaign, p_referrer, p_landing)
     or coalesce(p_landing, '') = '' then
    return false;
  end if;
  update public.acquisition_visits v
     set visits = v.visits + 1
   where v.day = today and v.category = p_category and v.source = coalesce(p_source, '')
     and v.medium = coalesce(p_medium, '') and v.campaign = coalesce(p_campaign, '')
     and v.referrer = coalesce(p_referrer, '') and v.landing = p_landing;
  if found then
    return true;
  end if;
  -- Made-up values cannot fill the table: at most 2,000 different rows a day.
  if (select count(*) from public.acquisition_visits v where v.day = today) >= 2000 then
    return false;
  end if;
  delete from public.acquisition_visits v where v.day < today - 400;
  insert into public.acquisition_visits (day, category, source, medium, campaign, referrer, landing)
  values (today, p_category, coalesce(p_source, ''), coalesce(p_medium, ''),
          coalesce(p_campaign, ''), coalesce(p_referrer, ''), p_landing)
  on conflict (day, category, source, medium, campaign, referrer, landing)
  do update set visits = public.acquisition_visits.visits + 1;
  return true;
end;
$$;
revoke all on function public.record_visit(text, text, text, text, text, text) from public;
grant execute on function public.record_visit(text, text, text, text, text, text)
  to anon, authenticated;

-- A new account's first touch. The first one sent wins; accounts older than 14 days are ignored.
create or replace function public.set_my_acquisition(
  p_category text, p_source text, p_medium text, p_campaign text, p_referrer text,
  p_landing text, p_first_day date
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  created timestamptz;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select u.created_at into created from auth.users u where u.id = uid;
  if created is null or created < now() - interval '14 days' then
    return false;
  end if;
  if not public.acquisition_value_ok(p_category, p_source, p_medium, p_campaign, p_referrer, p_landing) then
    return false;
  end if;
  delete from public.acquisition a where a.signed_up_at < now() - interval '400 days';
  insert into public.acquisition (
    user_id, category, source, medium, campaign, referrer, landing, first_day
  )
  values (
    uid, p_category, coalesce(p_source, ''), coalesce(p_medium, ''), coalesce(p_campaign, ''),
    coalesce(p_referrer, ''), coalesce(p_landing, ''),
    -- A first visit cannot be in the future or long before the account.
    least(greatest(coalesce(p_first_day, created::date), created::date - 400), created::date)
  )
  on conflict (user_id) do nothing;
  return true;
end;
$$;
revoke all on function public.set_my_acquisition(text, text, text, text, text, text, date)
  from public, anon;
grant execute on function public.set_my_acquisition(text, text, text, text, text, text, date)
  to authenticated;

-- The owner's report (SQL editor only). One row per category, source and first page over the
-- last p_days: visits, sign-ups, activated sign-ups (a finished workout or a logged food) and
-- paid sign-ups (a paid order, or an autopay that took a payment), with the rates. Visits are
-- browser sessions, so visitor to sign-up is an estimate; the sign-up rates are exact.
create or replace function public.acquisition_report(p_days integer default 30)
returns table (
  category text,
  source text,
  landing text,
  visits bigint,
  signups bigint,
  activated bigint,
  paid bigint,
  visit_to_signup_pct numeric,
  signup_to_activated_pct numeric,
  signup_to_paid_pct numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with since as (
    select (now() at time zone 'utc')::date - greatest(coalesce(p_days, 30), 1) as day
  ),
  v as (
    select v.category, v.source, v.landing, sum(v.visits)::bigint as visits
    from public.acquisition_visits v, since
    where v.day > since.day
    group by 1, 2, 3
  ),
  s as (
    select a.category, a.source, a.landing,
      count(*)::bigint as signups,
      count(*) filter (where
        exists (select 1 from public.workouts w
                where w.user_id = a.user_id and w.status = 'completed' and w.deleted_at is null)
        or exists (select 1 from public.food_logs f
                   where f.user_id = a.user_id and f.deleted_at is null)
      )::bigint as activated,
      count(*) filter (where
        exists (select 1 from public.billing_orders o
                where o.user_id = a.user_id and o.status = 'paid')
        or exists (select 1 from public.subscriptions x
                   where x.user_id = a.user_id and x.razorpay_subscription_id is not null
                     and x.razorpay_status in ('active', 'authenticated', 'pending', 'halted', 'completed'))
      )::bigint as paid
    from public.acquisition a, since
    where a.signed_up_at::date > since.day
    group by 1, 2, 3
  )
  select
    coalesce(v.category, s.category),
    coalesce(v.source, s.source),
    coalesce(v.landing, s.landing),
    coalesce(v.visits, 0),
    coalesce(s.signups, 0),
    coalesce(s.activated, 0),
    coalesce(s.paid, 0),
    case when coalesce(v.visits, 0) > 0 then round(100.0 * coalesce(s.signups, 0) / v.visits, 1) end,
    case when coalesce(s.signups, 0) > 0 then round(100.0 * s.activated / s.signups, 1) end,
    case when coalesce(s.signups, 0) > 0 then round(100.0 * s.paid / s.signups, 1) end
  from v
  full join s on s.category = v.category and s.source = v.source and s.landing = v.landing
  order by coalesce(s.signups, 0) desc, coalesce(v.visits, 0) desc;
$$;
revoke all on function public.acquisition_report(integer) from public, anon, authenticated;
