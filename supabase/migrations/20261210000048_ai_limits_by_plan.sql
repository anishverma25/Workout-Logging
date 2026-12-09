-- Macrotrophy AI limits by plan (December 2026, Project doc claude/ai-limits-plan.md).
--
-- 1. The daily limits per plan live in one setting, app_settings.ai_limits, changed with one SQL
--    update and no release:
--      update public.app_settings set ai_limits = jsonb_set(ai_limits, '{trial,photo}', '5') where id;
-- 2. Two more counted kinds: 'snap' (plate photos on the most accurate model) and 'search'
--    (Ask AI requests that searched the web). Neither blocks a request: past the limit the
--    answer comes from the lighter model, or without a search.
-- 3. ai_claim(user, kind, tier) reads the cap for the tier. The old ai_claim(user, kind) stays
--    and now means the paid limits, so the coach function deployed before this file keeps working.
-- 4. food_search_cache: checked numbers for packs and chain foods found by a web search, kept 30
--    days under the product name. Never who asked. Service role only.
-- 5. get_my_ai_limits(): today's uses and limits for the signed-in member, for the app screens.
--
-- Safe to run more than once. Run before deploying the coach function that sends a tier.

-- ---------------------------------------------------------------------------------------------
-- 1. Limits per plan
-- ---------------------------------------------------------------------------------------------

alter table public.app_settings add column if not exists ai_limits jsonb not null default
  '{"trial": {"chat": 20, "food": 8, "search": 2, "photo": 4, "snap": 1},
    "paid":  {"chat": 60, "food": 25, "search": 5, "photo": 10, "snap": 3}}'::jsonb;

-- ---------------------------------------------------------------------------------------------
-- 2. Counted kinds
-- ---------------------------------------------------------------------------------------------

alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage
  add constraint ai_usage_kind_check check (kind in ('photo', 'chat', 'food', 'snap', 'search'));

-- ---------------------------------------------------------------------------------------------
-- 3. Claims by tier
-- ---------------------------------------------------------------------------------------------

-- The cap for a tier and kind from ai_limits; the paid numbers if the setting lacks one.
create or replace function public.ai_cap(p_tier text, p_kind text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select (s.ai_limits -> p_tier ->> p_kind)::integer from public.app_settings s where s.id),
    (select (s.ai_limits -> 'paid' ->> p_kind)::integer from public.app_settings s where s.id),
    case p_kind when 'chat' then 60 when 'food' then 25 when 'photo' then 10
      when 'snap' then 3 when 'search' then 5 end
  );
$$;

-- Takes one use of a kind for today and returns how many are left, -1 when this account's limit
-- for the kind is reached, or -2 when the whole app's budget for today is used up. Only chat,
-- food and photo count towards the app's budget ('snap' and 'search' are parts of those).
create or replace function public.ai_claim(p_user uuid, p_kind text, p_tier text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  cap integer;
  budget integer;
  total integer;
  n integer;
begin
  if p_user is null then
    raise exception 'No account' using errcode = '22023';
  end if;
  if p_kind not in ('chat', 'food', 'photo', 'snap', 'search') then
    raise exception 'Unknown kind.' using errcode = '22023';
  end if;
  if p_tier not in ('trial', 'paid') then
    raise exception 'Unknown tier.' using errcode = '22023';
  end if;
  cap := public.ai_cap(p_tier, p_kind);
  if p_kind in ('chat', 'food', 'photo') then
    select s.ai_daily_budget into budget from public.app_settings s where s.id;
    select coalesce(sum(u.used), 0) into total from public.ai_usage u
      where u.day = today and u.kind in ('chat', 'food', 'photo');
    if budget is not null and total >= budget then
      return -2;
    end if;
  end if;
  insert into public.ai_usage as u (user_id, day, kind, used)
  values (p_user, today, p_kind, 1)
  on conflict (user_id, day, kind) do update
    set used = u.used + 1
    where u.used < cap
  returning used into n;
  if n is null or n > cap then
    if n is not null then
      update public.ai_usage set used = used - 1
        where user_id = p_user and day = today and kind = p_kind;
    end if;
    return -1;
  end if;
  return cap - n;
end;
$$;

-- The old two-argument claim (the coach function deployed before this file): the paid limits.
create or replace function public.ai_claim(p_user uuid, p_kind text)
returns integer
language sql
security definer
set search_path = ''
as $$
  select public.ai_claim(p_user, p_kind, 'paid');
$$;

revoke all on function public.ai_cap(text, text) from public, anon, authenticated;
revoke all on function public.ai_claim(uuid, text, text) from public, anon, authenticated;
revoke all on function public.ai_claim(uuid, text) from public, anon, authenticated;
grant execute on function public.ai_claim(uuid, text, text) to service_role;
grant execute on function public.ai_claim(uuid, text) to service_role;
grant execute on function public.ai_cap(text, text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- 4. Search answers for packs and chains
-- ---------------------------------------------------------------------------------------------

create table if not exists public.food_search_cache (
  product_key text primary key check (char_length(product_key) between 3 and 120),
  items jsonb not null,
  checked_at timestamptz not null default now()
);
alter table public.food_search_cache enable row level security;
alter table public.food_search_cache force row level security;
revoke all on public.food_search_cache from anon, authenticated;
grant select, insert, update, delete on public.food_search_cache to service_role;

-- ---------------------------------------------------------------------------------------------
-- 5. The member's own uses and limits today
-- ---------------------------------------------------------------------------------------------

-- The tier the server gives this member: 'paid' for any Pro end date in the future (payments,
-- gifts, the Community reward, coaching, paid during the trial) or early access, 'trial' for a
-- running trial only, else 'free'. The coach function judges the same rule (aiTier).
create or replace function public.get_my_ai_limits()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Asia/Kolkata')::date;
  ended timestamptz := (select a.early_access_ended_at from public.app_settings a where a.id);
  s public.subscriptions;
  tier text := 'free';
  limits jsonb;
  used jsonb;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select * into s from public.subscriptions where user_id = uid;
  if found then
    if s.status is distinct from 'revoked' and (
         (ended is null or now() < ended)
      or (s.pro_expires_at is not null and s.pro_expires_at > now())
      or (s.coaching_expires_at is not null and s.coaching_expires_at > now())
    ) then
      tier := 'paid';
    elsif s.trial_expires_at is not null and s.trial_expires_at > now() then
      tier := 'trial';
    end if;
  elsif ended is null or now() < ended then
    tier := 'paid';
  end if;
  select s2.ai_limits into limits from public.app_settings s2 where s2.id;
  select coalesce(jsonb_object_agg(u.kind, u.used), '{}'::jsonb) into used
    from public.ai_usage u where u.user_id = uid and u.day = today;
  return jsonb_build_object(
    'tier', tier,
    'limits', limits,
    'used', used,
    'day', today
  );
end;
$$;

revoke all on function public.get_my_ai_limits() from public, anon;
grant execute on function public.get_my_ai_limits() to authenticated;
