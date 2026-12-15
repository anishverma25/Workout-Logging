-- Push notifications for the store apps (December 2026): Community replies and mentions, duels
-- and weekly group results. The phone registers its push token; Community activity, duels and
-- frozen weekly results put a message in an outbox; the `push` Edge Function sends the outbox
-- through Apple's push service. Workout and meal reminders are not here: the phone schedules
-- those itself. Nothing in these tables is readable by members; they use the functions below.
-- Safe to run more than once.

create table if not exists public.push_devices (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  -- Apple has two push services: production (App Store, TestFlight) and sandbox (Xcode builds).
  -- The sender tries production first and remembers sandbox when Apple says so.
  environment text not null default 'production' check (environment in ('production', 'sandbox')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_devices_user_idx on public.push_devices (user_id);

create table if not exists public.push_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  community boolean not null default true,
  duels boolean not null default true,
  boards boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.push_outbox (
  id bigint generated always as identity primary key,
  recipient uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('community', 'duel', 'board')),
  title text not null,
  body text not null default '',
  route text not null default '/',
  dedupe text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  -- When a sender took it; taken again only if that sender never reported back in 5 minutes.
  claimed_at timestamptz,
  attempts integer not null default 0,
  last_error text,
  unique (recipient, dedupe)
);
create index if not exists push_outbox_pending_idx on public.push_outbox (id) where sent_at is null;

do $$
declare
  t text;
begin
  foreach t in array array['push_devices', 'push_prefs', 'push_outbox'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end;
$$;

-- The phone's push token for the person signed in. A token that belonged to another account on
-- this phone moves to this one. At most 10 phones an account: the oldest goes.
create or replace function public.register_push_device(p_token text, p_platform text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_token is null or length(p_token) not between 20 and 400 or p_token !~ '^[A-Za-z0-9:_-]+$' then
    raise exception 'Not a push token' using errcode = '22023';
  end if;
  if p_platform not in ('ios', 'android') then
    raise exception 'Unknown platform' using errcode = '22023';
  end if;
  insert into public.push_devices (token, user_id, platform)
  values (p_token, uid, p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
  delete from public.push_devices d
  where d.user_id = uid
    and d.token not in (
      select x.token from public.push_devices x where x.user_id = uid
      order by x.updated_at desc limit 10
    );
end;
$$;
revoke all on function public.register_push_device(text, text) from public, anon;
grant execute on function public.register_push_device(text, text) to authenticated;

-- Signing out on a phone stops its pushes.
create or replace function public.unregister_push_device(p_token text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.push_devices where token = p_token and user_id = auth.uid();
$$;
revoke all on function public.unregister_push_device(text) from public, anon;
grant execute on function public.unregister_push_device(text) to authenticated;

create or replace function public.get_push_prefs()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'community', coalesce(p.community, true),
    'duels', coalesce(p.duels, true),
    'boards', coalesce(p.boards, true))
  from (select 1) one
  left join public.push_prefs p on p.user_id = auth.uid();
$$;
revoke all on function public.get_push_prefs() from public, anon;
grant execute on function public.get_push_prefs() to authenticated;

create or replace function public.set_push_prefs(p_community boolean, p_duels boolean, p_boards boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into public.push_prefs (user_id, community, duels, boards)
  values (auth.uid(), coalesce(p_community, true), coalesce(p_duels, true), coalesce(p_boards, true))
  on conflict (user_id) do update
    set community = excluded.community, duels = excluded.duels, boards = excluded.boards,
        updated_at = now();
end;
$$;
revoke all on function public.set_push_prefs(boolean, boolean, boolean) from public, anon;
grant execute on function public.set_push_prefs(boolean, boolean, boolean) to authenticated;

-- One message into the outbox, only for someone with a phone registered and that kind on.
create or replace function public.push_enqueue(
  p_recipient uuid, p_kind text, p_title text, p_body text, p_route text, p_dedupe text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  allowed boolean;
begin
  if p_recipient is null then
    return;
  end if;
  if not exists (select 1 from public.push_devices d where d.user_id = p_recipient) then
    return;
  end if;
  select case p_kind
      when 'community' then coalesce(p.community, true)
      when 'duel' then coalesce(p.duels, true)
      when 'board' then coalesce(p.boards, true)
      else false end
    into allowed
  from (select 1) one
  left join public.push_prefs p on p.user_id = p_recipient;
  if not allowed then
    return;
  end if;
  insert into public.push_outbox (recipient, kind, title, body, route, dedupe)
  values (p_recipient, p_kind, left(p_title, 120), left(coalesce(p_body, ''), 200),
          coalesce(p_route, '/'), p_dedupe)
  on conflict (recipient, dedupe) do nothing;
end;
$$;
revoke all on function public.push_enqueue(uuid, text, text, text, text, text) from public, anon, authenticated;

-- Community: every new activity row becomes a push (moderation notes stay in Activity only).
create or replace function public.push_from_forum_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  who text := nullif(new.actor, '');
  route text := case when new.post_id is not null
    then '/community/p/' || new.post_id::text else '/community/activity' end;
begin
  case new.kind
    when 'reply' then
      perform public.push_enqueue(new.recipient, 'community',
        coalesce(who, 'Someone') || ' replied to your post', new.detail, route, 'forum:' || new.id);
    when 'followed_reply' then
      perform public.push_enqueue(new.recipient, 'community',
        'New reply in a thread you follow', new.detail, route, 'forum:' || new.id);
    when 'mention' then
      perform public.push_enqueue(new.recipient, 'community',
        coalesce(who, 'Someone') || ' mentioned you', new.detail, route, 'forum:' || new.id);
    when 'best_answer' then
      perform public.push_enqueue(new.recipient, 'community',
        'Best answer. That’s yours', new.detail, route, 'forum:' || new.id);
    when 'karma_milestone' then
      perform public.push_enqueue(new.recipient, 'community',
        new.detail || '. People like what you share', 'See what your answers earned.',
        '/community/karma', 'forum:' || new.id);
    when 'reward' then
      perform public.push_enqueue(new.recipient, 'community',
        'Your answers just earned you Pro', 'Thank you for helping the Community.',
        '/community/karma', 'forum:' || new.id);
    else
      null;
  end case;
  return null;
exception when others then
  -- A push problem never blocks the reply, duel or result that caused it.
  return null;
end;
$$;
drop trigger if exists push_from_forum_activity on public.forum_activity;
create trigger push_from_forum_activity after insert on public.forum_activity
  for each row execute function public.push_from_forum_activity();

-- Duels: a challenge, an accepted challenge and the result.
create or replace function public.push_from_duel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_name text;
  o_name text;
  g_name text;
  route text := '/groups/' || new.group_id::text;
  c_score integer := coalesce(new.challenger_score, 0);
  o_score integer := coalesce(new.opponent_score, 0);
begin
  select '@' || u.username into c_name from public.usernames u where u.user_id = new.challenger;
  select '@' || u.username into o_name from public.usernames u where u.user_id = new.opponent;
  select g.name into g_name from public.groups g where g.id = new.group_id;
  c_name := coalesce(c_name, 'Someone');
  o_name := coalesce(o_name, 'Someone');
  if tg_op = 'INSERT' then
    if new.accepted_at is null then
      perform public.push_enqueue(new.opponent, 'duel', c_name || ' challenged you to a duel',
        'This week in ' || coalesce(g_name, 'your group') || '. Accept and the points start counting.',
        route, 'duel:' || new.id || ':challenge');
    end if;
    return null;
  end if;
  if old.accepted_at is null and new.accepted_at is not null then
    perform public.push_enqueue(new.challenger, 'duel', 'Game on. ' || o_name || ' accepted',
      'Every set you tick from now counts against them.', route, 'duel:' || new.id || ':accepted');
  end if;
  if old.settled_at is null and new.settled_at is not null and new.accepted_at is not null then
    if new.winner is null then
      perform public.push_enqueue(new.challenger, 'duel', 'A tie with ' || o_name,
        c_score || ' to ' || o_score || '. Rematch next week?', route, 'duel:' || new.id || ':result');
      perform public.push_enqueue(new.opponent, 'duel', 'A tie with ' || c_name,
        o_score || ' to ' || c_score || '. Rematch next week?', route, 'duel:' || new.id || ':result');
    else
      perform public.push_enqueue(new.winner, 'duel',
        'You won the duel against ' || case when new.winner = new.challenger then o_name else c_name end,
        greatest(c_score, o_score) || ' to ' || least(c_score, o_score) || '. Well earned.',
        route, 'duel:' || new.id || ':result');
      perform public.push_enqueue(
        case when new.winner = new.challenger then new.opponent else new.challenger end, 'duel',
        case when new.winner = new.challenger then c_name else o_name end || ' took this one',
        least(c_score, o_score) || ' to ' || greatest(c_score, o_score) || '. Rematch next week?',
        route, 'duel:' || new.id || ':result');
    end if;
  end if;
  return null;
exception when others then
  -- A push problem never blocks the reply, duel or result that caused it.
  return null;
end;
$$;
drop trigger if exists push_from_duel on public.group_duels;
create trigger push_from_duel after insert or update on public.group_duels
  for each row execute function public.push_from_duel();

-- Weekly group results: each member hears where they finished, once.
create or replace function public.push_from_group_result()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  g_name text;
  total integer := jsonb_array_length(new.rows);
  rk integer;
begin
  if new.period <> 'week' or total < 2 then
    return null;
  end if;
  select g.name into g_name from public.groups g where g.id = new.group_id;
  for r in select * from jsonb_array_elements(new.rows) loop
    rk := (r ->> 'rank')::integer;
    perform public.push_enqueue((r ->> 'user_id')::uuid, 'board',
      case when rk = 1 then 'You won the week in ' || coalesce(g_name, 'your group')
           else 'You finished #' || rk || ' of ' || total || ' in ' || coalesce(g_name, 'your group') end,
      coalesce(r ->> 'score', '0') || ' points this week. A new week has started.',
      '/groups/' || new.group_id::text,
      'board:' || new.group_id || ':' || new.starts_on);
  end loop;
  return null;
exception when others then
  -- A push problem never blocks the reply, duel or result that caused it.
  return null;
end;
$$;
drop trigger if exists push_from_group_result on public.group_results;
create trigger push_from_group_result after insert on public.group_results
  for each row execute function public.push_from_group_result();

-- Hourly (pg_cron): settles last week's duels and freezes last week's group results, which
-- otherwise happen only when someone opens the group. Both are no-ops once done.
create or replace function public.push_sweep()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  g record;
begin
  for g in select gr.id from public.groups gr
    where exists (select 1 from public.group_members m where m.group_id = gr.id) loop
    begin
      perform public.settle_group_duels(g.id);
      perform public.community_result(g.id, 'week', -1);
    exception when others then
      -- One group failing never stops the others.
      null;
    end;
  end loop;
end;
$$;
revoke all on function public.push_sweep() from public, anon, authenticated;
grant execute on function public.push_sweep() to service_role;

-- For the `push` Edge Function (service role only): what to send, and the outcome.
create or replace function public.push_pending(p_limit integer)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  with picked as (
    select o.id from public.push_outbox o
    where o.sent_at is null and o.attempts < 5 and o.created_at > now() - interval '2 days'
      and (o.claimed_at is null or o.claimed_at < now() - interval '5 minutes')
    order by o.id
    limit least(greatest(coalesce(p_limit, 100), 1), 500)
    for update skip locked
  ), bumped as (
    update public.push_outbox o set attempts = o.attempts + 1, claimed_at = now()
    from picked where o.id = picked.id
    returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'title', b.title, 'body', b.body, 'route', b.route,
      'devices', coalesce((
        select jsonb_agg(jsonb_build_object('token', d.token, 'platform', d.platform,
          'environment', d.environment))
        from public.push_devices d where d.user_id = b.recipient), '[]'::jsonb)
    ) order by b.id), '[]'::jsonb)
  from bumped b;
$$;
revoke all on function public.push_pending(integer) from public, anon, authenticated;
grant execute on function public.push_pending(integer) to service_role;

create or replace function public.push_done(p_id bigint, p_error text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.push_outbox
  set sent_at = case when p_error is null then now() else sent_at end,
      claimed_at = case when p_error is null then claimed_at else null end,
      last_error = p_error
  where id = p_id;
$$;
revoke all on function public.push_done(bigint, text) from public, anon, authenticated;
grant execute on function public.push_done(bigint, text) to service_role;

-- Apple said the token is gone (app deleted) or belongs to the other push service.
create or replace function public.push_device_update(p_token text, p_environment text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_environment is null then
    delete from public.push_devices where token = p_token;
  else
    update public.push_devices set environment = p_environment, updated_at = now()
    where token = p_token;
  end if;
end;
$$;
revoke all on function public.push_device_update(text, text) from public, anon, authenticated;
grant execute on function public.push_device_update(text, text) to service_role;

-- Sent messages are kept 30 days.
create or replace function public.push_clean()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.push_outbox where created_at < now() - interval '30 days';
$$;
revoke all on function public.push_clean() from public, anon, authenticated;
grant execute on function public.push_clean() to service_role;
