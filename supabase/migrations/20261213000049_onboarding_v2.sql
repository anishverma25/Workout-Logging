-- Onboarding v2, store-review moderation and planned food (December 2026).
--
-- 1. Profile columns kept from the new onboarding: why they train, what got in the way, an event
--    date, when they committed, reminder choices, the onboarding id and the Pro screen variant,
--    and when the app guide was finished. Late columns: apps that do not know them keep syncing.
-- 2. onboarding_events: the steps of onboarding (names only, never answers), sent before an
--    account exists with a random id made on the phone, linked to the account once it is made.
--    Read only by the owner (onboarding_report, paywall_report). Kept 90 days.
-- 3. Leaderboards: a day with food logged before it began counts for protein points only once
--    that day has ended (food can now be logged for tomorrow).
-- 4. Community, for App Store and Play Store review: photos from accounts younger than 7 days
--    wait for the owner (community_owner_pending_photos), anonymous posts and replies need an
--    account 7 days old, and reports and held photos are marked once the owner is emailed.
--
-- Safe to run before the app that uses it, and safe to run twice. Run it before merging.

-- ---------------------------------------------------------------------------------------------
-- 1. Profile columns
-- ---------------------------------------------------------------------------------------------

alter table public.profiles add column if not exists motivation text[];
alter table public.profiles add column if not exists obstacles text[];
alter table public.profiles add column if not exists event_date date;
alter table public.profiles add column if not exists committed_at timestamptz;
alter table public.profiles add column if not exists reminder_prefs jsonb;
alter table public.profiles add column if not exists onboarding_id uuid;
alter table public.profiles add column if not exists paywall_variant text;
alter table public.profiles add column if not exists guide_done_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_onboarding_checks') then
    alter table public.profiles add constraint profiles_onboarding_checks check (
      (motivation is null or (cardinality(motivation) <= 8
        and array_to_string(motivation, ',') ~ '^[a-z_,]*$'))
      and (obstacles is null or (cardinality(obstacles) <= 8
        and array_to_string(obstacles, ',') ~ '^[a-z_,]*$'))
      and (reminder_prefs is null or (jsonb_typeof(reminder_prefs) = 'object'
        and pg_column_size(reminder_prefs) <= 2000))
      and (paywall_variant is null or paywall_variant in ('a', 'b'))
    );
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 2. Onboarding steps
-- ---------------------------------------------------------------------------------------------

create table if not exists public.onboarding_events (
  id bigint generated always as identity primary key,
  session_id uuid not null,
  step text not null,
  variant text not null default '',
  platform text not null default '',
  app_version text not null default '',
  user_id uuid references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists onboarding_events_session on public.onboarding_events (session_id);
create index if not exists onboarding_events_at on public.onboarding_events (at);
create index if not exists onboarding_events_user on public.onboarding_events (user_id);
alter table public.onboarding_events enable row level security;
alter table public.onboarding_events force row level security;
revoke all on public.onboarding_events from anon, authenticated;

-- The steps the app may send. Anything else is refused, never stored.
create or replace function public.onboarding_step_ok(p_step text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_step in (
    'welcome_new', 'welcome_signin', 'welcome_resume',
    'ob_goal', 'ob_why', 'ob_obstacles', 'ob_help', 'ob_about', 'ob_experience', 'ob_schedule',
    'ob_equipment', 'ob_body', 'ob_day_food', 'ob_cycle', 'ob_building', 'ob_plan', 'ob_commit',
    'ob_reminders', 'ob_creators', 'ob_stake',
    'save_viewed', 'save_google', 'save_email', 'save_code_sent', 'save_failed', 'account_created',
    'paywall_viewed', 'variant_assigned', 'pw_plan_seen', 'pw_timeline_seen', 'pw_creator_seen',
    'pw_founder_seen', 'pw_compare_opened', 'pw_plan_selected:monthly',
    'pw_plan_selected:quarterly', 'pw_plan_selected:yearly', 'pw_mode:autopay', 'pw_mode:once',
    'pw_buy_clicked', 'checkout_opened', 'checkout_closed', 'pw_free_clicked',
    'cycle_details_done', 'cycle_details_skipped',
    'guide_step:1', 'guide_step:2', 'guide_step:3', 'guide_step:4', 'guide_step:5',
    'guide_step:6', 'guide_done', 'guide_skipped', 'username_set',
    'import_card_open', 'import_card_dismiss'
  ), false);
$$;
revoke all on function public.onboarding_step_ok(text) from public, anon, authenticated;

-- One step. Anyone may call it (people are not signed in yet). Capped per session and per day,
-- and it takes no answers: only the step's name.
create or replace function public.record_onboarding_event(
  p_session uuid, p_step text, p_variant text, p_platform text, p_version text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_session is null or not public.onboarding_step_ok(p_step)
     or coalesce(p_variant, '') !~ '^[ab]?$'
     or coalesce(p_platform, '') !~ '^[a-z]{0,12}$'
     or coalesce(p_version, '') !~ '^[a-z0-9._-]{0,24}$' then
    return false;
  end if;
  if (select count(*) from public.onboarding_events e where e.session_id = p_session) >= 120 then
    return false;
  end if;
  if (select count(*) from public.onboarding_events e where e.at > now() - interval '1 day')
     >= 200000 then
    return false;
  end if;
  delete from public.onboarding_events e where e.at < now() - interval '90 days';
  insert into public.onboarding_events (session_id, step, variant, platform, app_version, user_id)
  values (p_session, p_step, coalesce(p_variant, ''), coalesce(p_platform, ''),
          coalesce(p_version, ''), auth.uid());
  return true;
end;
$$;
revoke all on function public.record_onboarding_event(uuid, text, text, text, text) from public;
grant execute on function public.record_onboarding_event(uuid, text, text, text, text)
  to anon, authenticated;

-- Links a session's steps to the signed-in account, once: steps already linked to someone
-- else are never taken over. Only for accounts made in the last 14 days.
create or replace function public.link_onboarding_session(p_session uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  created timestamptz;
  n integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select u.created_at into created from auth.users u where u.id = uid;
  if created is null or created < now() - interval '14 days' or p_session is null then
    return 0;
  end if;
  update public.onboarding_events e set user_id = uid
   where e.session_id = p_session and e.user_id is null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.link_onboarding_session(uuid) from public, anon;
grant execute on function public.link_onboarding_session(uuid) to authenticated;

-- The owner's funnel (SQL editor only): sessions that reached each step in the last p_days,
-- and the share of sessions that tapped "I'm new".
create or replace function public.onboarding_report(p_days integer default 30)
returns table (step text, sessions bigint, pct_of_new numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with recent as (
    select e.session_id, e.step from public.onboarding_events e
    where e.at > now() - make_interval(days => greatest(coalesce(p_days, 30), 1))
  ),
  base as (select count(distinct r.session_id) as n from recent r where r.step = 'welcome_new')
  select r.step, count(distinct r.session_id)::bigint,
    case when b.n > 0 then round(100.0 * count(distinct r.session_id) / b.n, 1) else null end
  from recent r cross join base b
  group by r.step, b.n
  order by 2 desc, 1;
$$;
revoke all on function public.onboarding_report(integer) from public, anon, authenticated;

-- The owner's Pro screen report (SQL editor only), by variant, for accounts made through the new
-- onboarding in the last p_days. Paid means a paid order, or an autopay that took a payment.
-- first_payments_inr is the pay-once amounts plus each autopay's plan price (Razorpay keeps the
-- exact charges); refunds are those recorded by the webhook.
create or replace function public.paywall_report(p_days integer default 30)
returns table (
  variant text,
  accounts bigint,
  bought_from_screen bigint,
  paid_day_1 bigint,
  paid_day_14 bigint,
  paid_day_14_pct numeric,
  free_clicked bigint,
  active_48h bigint,
  active_day_7 bigint,
  active_day_14 bigint,
  active_day_30 bigint,
  first_payments_inr numeric,
  refunds bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with acc as (
    select distinct on (p.user_id) p.user_id, p.paywall_variant as variant, p.onboarding_id,
      u.created_at
    from public.profiles p
    join auth.users u on u.id = p.user_id
    where p.onboarding_id is not null and p.deleted_at is null
      and u.created_at > now() - make_interval(days => greatest(coalesce(p_days, 30), 1))
    order by p.user_id, p.updated_at desc
  ),
  paid as (
    select a.user_id,
      least(
        (select min(o.paid_at) from public.billing_orders o
          where o.user_id = a.user_id and o.status = 'paid'),
        (select min(s.updated_at) from public.subscriptions s
          where s.user_id = a.user_id and s.razorpay_subscription_id is not null
            and s.razorpay_status in ('active', 'completed'))
      ) as first_paid,
      coalesce((select sum(o.amount_inr) from public.billing_orders o
                where o.user_id = a.user_id and o.status = 'paid'), 0)
      + coalesce((select bp.price_inr from public.subscriptions s
                  join public.billing_plans bp on bp.id = s.billing_plan
                  where s.user_id = a.user_id and s.razorpay_subscription_id is not null
                    and s.razorpay_status in ('active', 'completed')
                  limit 1), 0) as amount
    from acc a
  ),
  active as (
    select a.user_id, d.day
    from acc a
    cross join (values (2), (7), (14), (30)) as d (day)
    where exists (select 1 from public.workouts w
                  where w.user_id = a.user_id and w.deleted_at is null and w.status = 'completed'
                    and w.updated_at >= a.created_at + make_interval(days => case when d.day = 2 then 0 else d.day end)
                    and (d.day <> 2 or w.updated_at < a.created_at + interval '48 hours'))
       or exists (select 1 from public.food_logs f
                  where f.user_id = a.user_id and f.deleted_at is null
                    and f.created_at >= a.created_at + make_interval(days => case when d.day = 2 then 0 else d.day end)
                    and (d.day <> 2 or f.created_at < a.created_at + interval '48 hours'))
  )
  select coalesce(a.variant, '?'),
    count(*)::bigint,
    count(*) filter (where exists (select 1 from public.onboarding_events e
      where e.session_id = a.onboarding_id and e.step = 'pw_buy_clicked'))::bigint,
    count(*) filter (where pd.first_paid < a.created_at + interval '1 day')::bigint,
    count(*) filter (where pd.first_paid < a.created_at + interval '14 days')::bigint,
    round(100.0 * count(*) filter (where pd.first_paid < a.created_at + interval '14 days')
      / nullif(count(*), 0), 1),
    count(*) filter (where exists (select 1 from public.onboarding_events e
      where e.session_id = a.onboarding_id and e.step = 'pw_free_clicked'))::bigint,
    count(*) filter (where exists (select 1 from active x where x.user_id = a.user_id and x.day = 2))::bigint,
    count(*) filter (where exists (select 1 from active x where x.user_id = a.user_id and x.day = 7))::bigint,
    count(*) filter (where exists (select 1 from active x where x.user_id = a.user_id and x.day = 14))::bigint,
    count(*) filter (where exists (select 1 from active x where x.user_id = a.user_id and x.day = 30))::bigint,
    coalesce(sum(pd.amount), 0),
    count(*) filter (where exists (select 1 from public.billing_orphans b
      where b.user_id = a.user_id and b.kind = 'refund'))::bigint
  from acc a
  join paid pd on pd.user_id = a.user_id
  group by coalesce(a.variant, '?')
  order by 1;
$$;
revoke all on function public.paywall_report(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. Leaderboards: planned food counts once its day has ended
-- ---------------------------------------------------------------------------------------------

create or replace function public.community_scores(
  p_users uuid[],
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  user_id uuid,
  workouts integer,
  hard_sets integer,
  records integer,
  protein_days integer,
  has_protein_target boolean,
  active_days integer,
  volume_kg numeric,
  progress_pct numeric,
  score integer,
  last_at timestamptz,
  consistency_weeks integer,
  progress_points integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with
  k as (
    select greatest(1, round(extract(epoch from (p_to - p_from)) / 86400.0))::numeric / 7 as f
  ),
  caps as (
    select ceil(6 * f)::int as w, ceil(25 * f)::int as h, ceil(5 * f)::int as r from k
  ),
  -- Workouts that count: completed in the period, 10+ minutes, 3+ working sets done, and
  -- logged live (created within two days of starting, so imports and back-filling never count).
  valid_w as (
    select w.user_id, w.id, w.started_at, w.ended_at,
      (w.ended_at at time zone 'Asia/Kolkata')::date as day
    from public.workouts w
    where w.user_id = any (p_users)
      and w.deleted_at is null
      and w.status = 'completed'
      and w.ended_at >= p_from and w.ended_at < p_to
      -- Paused time does not count toward the 10 minutes (batch 20), as in the app.
      and w.ended_at - w.started_at - make_interval(secs => coalesce(w.paused_ms, 0) / 1000.0)
        >= interval '10 minutes'
      and w.created_at <= w.started_at + interval '48 hours'
      and (
        select count(*) from public.sets s
        where s.user_id = w.user_id and s.workout_id = w.id and s.deleted_at is null
          and s.completed_at is not null and s.set_type <> 'warmup'
      ) >= 3
      -- Sets ticked as they were done: the working sets span 2 minutes or more. Ticking a whole
      -- workout in one go at the end does not count.
      and (
        select max(s.completed_at) - min(s.completed_at) from public.sets s
        where s.user_id = w.user_id and s.workout_id = w.id and s.deleted_at is null
          and s.completed_at is not null and s.set_type <> 'warmup'
      ) >= interval '2 minutes'
  ),
  -- One a day: a second session the same day adds hard sets, not another workout.
  counted_w as (
    select v.* from (
      select vw.*, row_number() over (partition by vw.user_id, vw.day order by vw.ended_at) as rn
      from valid_w vw
    ) v
    where v.rn <= 1
  ),
  -- Hard sets come from every valid session of the day, not only the first.
  set_w as (
    select vw.* from valid_w vw
  ),
  -- Consistency: each Monday-to-Sunday week (India time) in the period with 3+ training days.
  consistency as (
    select d.user_id, count(*)::int as weeks
    from (
      select cw.user_id, date_trunc('week', cw.day::timestamp) as wk, count(distinct cw.day) as days
      from counted_w cw group by cw.user_id, date_trunc('week', cw.day::timestamp)
    ) d
    where d.days >= 3
    group by d.user_id
  ),
  w_agg as (
    select cw.user_id, count(*)::int as n, count(distinct cw.day)::int as days,
      max(cw.ended_at) as last_at
    from counted_w cw group by cw.user_id
  ),
  work_sets as (
    select s.user_id, s.workout_id, s.exercise_id, s.set_type, s.weight_kg, s.reps, s.rir,
      s.rpe, s.reps_left, s.reps_right, s.duration_sec, s.distance_m, cw.started_at,
      coalesce(e.load_mode, ue.load_mode, 'total') as load_mode,
      coalesce(e.category, ue.category) = 'compound'
        and coalesce(e.tracking_type, ue.tracking_type) = 'weight_reps' as e1rm_lift
    from public.sets s
    join set_w cw on cw.id = s.workout_id and cw.user_id = s.user_id
    left join public.exercises e on e.id = s.exercise_id
    left join public.user_exercises ue on ue.id = s.exercise_id and ue.user_id = s.user_id
    where s.deleted_at is null and s.completed_at is not null and s.set_type <> 'warmup'
      and (coalesce(s.reps, 0) > 0 or coalesce(s.duration_sec, 0) > 0
        or coalesce(s.distance_m, 0) > 0)
  ),
  hard as (
    select ws.user_id, count(*)::int as n
    from work_sets ws
    where coalesce(ws.rir <= 4, ws.rpe >= 6, true)
    group by ws.user_id
  ),
  volume as (
    select ws.user_id,
      sum(ws.weight_kg * coalesce(ws.reps_left + ws.reps_right, ws.reps)
        * case when ws.load_mode = 'per_hand' then 2 else 1 end) as kg
    from work_sets ws
    where ws.weight_kg > 0 and coalesce(ws.reps, 0) > 0
    group by ws.user_id
  ),
  -- Each workout's best estimated 1RM per exercise, by the app's rule (batch 15): compound
  -- weight and reps lifts only, Epley for 2 to 10 reps, a single equals its weight.
  best_in_workout as (
    select ws.user_id, ws.workout_id, ws.exercise_id, ws.started_at,
      max(public.community_e1rm(ws.weight_kg, ws.reps)) as e1rm
    from work_sets ws
    where ws.weight_kg > 0 and ws.reps between 1 and 10 and ws.set_type in ('working', 'backoff')
      and ws.e1rm_lift
    group by ws.user_id, ws.workout_id, ws.exercise_id, ws.started_at
  ),
  history as (
    select b.*,
      (
        select count(distinct pw.id) from public.workouts pw
        join public.sets ps on ps.workout_id = pw.id and ps.user_id = pw.user_id
        where pw.user_id = b.user_id and pw.deleted_at is null and pw.status = 'completed'
          and pw.started_at < b.started_at and ps.exercise_id = b.exercise_id
          and ps.deleted_at is null and ps.completed_at is not null and ps.set_type <> 'warmup'
      ) as sessions,
      (
        select max(public.community_e1rm(ps.weight_kg, ps.reps)) from public.sets ps
        join public.workouts pw on pw.id = ps.workout_id and pw.user_id = ps.user_id
        where ps.user_id = b.user_id and ps.exercise_id = b.exercise_id
          and pw.deleted_at is null and pw.status = 'completed' and pw.started_at < b.started_at
          and ps.deleted_at is null and ps.completed_at is not null
          and ps.set_type in ('working', 'backoff') and ps.weight_kg > 0
          and ps.reps between 1 and 10
      ) as best_before,
      (
        select max(public.community_e1rm(ps.weight_kg, ps.reps)) from public.sets ps
        join public.workouts pw on pw.id = ps.workout_id and pw.user_id = ps.user_id
        where ps.user_id = b.user_id and ps.exercise_id = b.exercise_id
          and pw.deleted_at is null and pw.status = 'completed'
          and pw.started_at >= p_from - interval '28 days' and pw.started_at < p_from
          and ps.deleted_at is null and ps.completed_at is not null
          and ps.set_type in ('working', 'backoff') and ps.weight_kg > 0
          and ps.reps between 1 and 10
      ) as best_last_4_weeks
    from best_in_workout b
  ),
  records as (
    select h.user_id, count(*)::int as n
    from history h
    where h.sessions >= 2 and h.best_before is not null
      and h.e1rm > h.best_before and h.e1rm <= h.best_before * 1.4
    group by h.user_id
  ),
  -- Progress: average change in best estimated 1RM per exercise against the 4 weeks before,
  -- each exercise held between -50% and +40% so one odd entry cannot decide it.
  progress as (
    select x.user_id, round(avg(greatest(-0.5, least(0.4, x.e1rm / x.base - 1))) * 100, 1) as pct,
      count(*)::int as compared
    from (
      select h.user_id, h.exercise_id, max(h.e1rm) as e1rm, max(h.best_last_4_weeks) as base
      from history h
      group by h.user_id, h.exercise_id
    ) x
    where x.base is not null and x.base > 0
    group by x.user_id
  ),
  target as (
    select distinct on (p.user_id) p.user_id, p.protein_target_g
    from public.profiles p
    where p.user_id = any (p_users) and p.deleted_at is null
    order by p.user_id, p.updated_at desc
  ),
  -- Protein per day in India time, counting what was logged by the end of the next day, on
  -- days with food logged at two or more meals (one big typed entry is not a day of eating).
  -- A day with food logged before it began (planned in advance, December 2026) counts only once
  -- that day has ended, so points never arrive for food not yet eaten.
  food_days as (
    select fl.user_id, fl.date, sum(fl.protein_g) as protein, count(distinct fl.meal) as meals,
      bool_or(fl.created_at < (fl.date::timestamp at time zone 'Asia/Kolkata')) as planned
    from public.food_logs fl
    where fl.user_id = any (p_users) and fl.deleted_at is null
      and fl.date >= (p_from at time zone 'Asia/Kolkata')::date
      and fl.date < (p_to at time zone 'Asia/Kolkata')::date
      and fl.created_at < ((fl.date + 2)::timestamp at time zone 'Asia/Kolkata')
    group by fl.user_id, fl.date
  ),
  protein as (
    select fd.user_id, count(*)::int as n
    from food_days fd join target t on t.user_id = fd.user_id
    where t.protein_target_g is not null and fd.protein >= 0.9 * t.protein_target_g
      and fd.meals >= 2
      and (not fd.planned or fd.date < (now() at time zone 'Asia/Kolkata')::date)
    group by fd.user_id
  ),
  combined as (
    select u.uid,
      least(coalesce(wa.n, 0), caps.w) as workouts,
      least(coalesce(h.n, 0), caps.h) as hard_sets,
      least(coalesce(r.n, 0), caps.r) as records,
      coalesce(pr.n, 0) as protein_days,
      coalesce(t.protein_target_g is not null, false) as has_protein_target,
      coalesce(wa.days, 0) as active_days,
      round(coalesce(v.kg, 0)) as volume_kg,
      pg.pct as progress_pct,
      wa.last_at,
      coalesce(cs.weeks, 0) as consistency_weeks,
      -- 1 point per 1% stronger on average than the 4 weeks before, from 3+ lifts, up to 10.
      case when coalesce(pg.compared, 0) >= 3
        then least(10, greatest(0, floor(pg.pct)))::int else 0 end as progress_points
    from unnest(p_users) as u (uid)
    cross join caps
    left join w_agg wa on wa.user_id = u.uid
    left join hard h on h.user_id = u.uid
    left join records r on r.user_id = u.uid
    left join protein pr on pr.user_id = u.uid
    left join target t on t.user_id = u.uid
    left join volume v on v.user_id = u.uid
    left join progress pg on pg.user_id = u.uid
    left join consistency cs on cs.user_id = u.uid
  )
  select c.uid, c.workouts, c.hard_sets, c.records, c.protein_days, c.has_protein_target,
    c.active_days, c.volume_kg, c.progress_pct,
    10 * c.workouts + c.hard_sets + 5 * c.records + 3 * c.protein_days
      + 10 * c.consistency_weeks + c.progress_points,
    c.last_at, c.consistency_weeks, c.progress_points
  from combined c;
$$;

revoke all on function public.community_scores(uuid[], timestamptz, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Community moderation for store review
-- ---------------------------------------------------------------------------------------------

-- New accounts (under 7 days, not Macrotrophy Verified) are still learning the rules.
create or replace function public.forum_is_new_account(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select u.created_at > now() - interval '7 days'
                   from auth.users u where u.id = p_user), true)
    and not public.forum_is_verified(p_user);
$$;
revoke all on function public.forum_is_new_account(uuid) from public, anon, authenticated;

-- Photos from new accounts wait for the owner before anyone else sees them. Their author still
-- sees them, marked as waiting (the app already shows held photos that way).
create or replace function public.forum_hold_new_photos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'visible' and public.forum_is_new_account(new.owner) then
    new.status := 'held';
    new.held_new := true;
  end if;
  return new;
end;
$$;
revoke all on function public.forum_hold_new_photos() from public, anon, authenticated;

alter table public.forum_media add column if not exists held_new boolean not null default false;
alter table public.forum_media add column if not exists notified_at timestamptz;
alter table public.forum_reports add column if not exists notified_at timestamptz;

drop trigger if exists forum_media_hold_new on public.forum_media;
create trigger forum_media_hold_new
  before insert on public.forum_media
  for each row execute function public.forum_hold_new_photos();

-- Anonymous posts and replies need an account at least 7 days old (or Verified).
create or replace function public.forum_anonymous_age()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.anonymous, false) and public.forum_is_new_account(new.author) then
    raise exception 'Community: anonymous new' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.forum_anonymous_age() from public, anon, authenticated;

drop trigger if exists forum_posts_anonymous_age on public.forum_posts;
create trigger forum_posts_anonymous_age
  before insert on public.forum_posts
  for each row execute function public.forum_anonymous_age();
drop trigger if exists forum_replies_anonymous_age on public.forum_replies;
create trigger forum_replies_anonymous_age
  before insert on public.forum_replies
  for each row execute function public.forum_anonymous_age();

-- Photos waiting for the owner. Approve one with
--   select public.community_owner_restore_content('media', '<photo_id>', 'approved');
-- or hide it with community_owner_hide_content('media', '<photo_id>', '<reason>').
create or replace view public.community_owner_pending_photos
with (security_invoker = true) as
  select m.id as photo_id, m.post_id, m.created_at,
    '@' || coalesce((select u.username from public.usernames u where u.user_id = m.owner), '?')
      as author,
    (select left(p.title, 120) from public.forum_posts p where p.id = m.post_id) as post_title
  from public.forum_media m
  where m.status = 'held' and m.held_new
  order by m.created_at;
revoke all on public.community_owner_pending_photos from public, anon, authenticated, service_role;

-- What the moderation email lists: open reports and photos waiting, not yet emailed. Read by
-- the `moderation` Edge Function with the service role, which marks them emailed only after the
-- email was sent (moderation_mark_notified), so a failed email is tried again next time.
create or replace function public.moderation_unnotified()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.target_kind, 'reason', x.reason,
        'priority', x.priority, 'at', x.created_at) order by x.id)
      from (select * from public.forum_reports r
             where r.status = 'open' and r.notified_at is null order by r.id limit 50) x
    ), '[]'::jsonb),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'post', m.post_id, 'at', m.created_at)
        order by m.created_at)
      from (select * from public.forum_media f
             where f.status = 'held' and f.held_new and f.notified_at is null
             order by f.created_at limit 50) m
    ), '[]'::jsonb));
$$;
revoke all on function public.moderation_unnotified() from public, anon, authenticated;
grant execute on function public.moderation_unnotified() to service_role;

create or replace function public.moderation_mark_notified(p_reports bigint[], p_photos uuid[])
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.forum_reports set notified_at = now()
   where id = any(coalesce(p_reports, '{}')) and notified_at is null;
  update public.forum_media set notified_at = now()
   where id = any(coalesce(p_photos, '{}')) and notified_at is null;
$$;
revoke all on function public.moderation_mark_notified(bigint[], uuid[]) from public, anon, authenticated;
grant execute on function public.moderation_mark_notified(bigint[], uuid[]) to service_role;
