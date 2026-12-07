-- December 2026, release "women 1A" and community mentions. Safe to run more than once.
--
-- 1. Cycle and health (plan "Macrotrophy for women", version 3, pass 1A). Four private tables,
--    all created now so later passes need no SQL: cycle_entries (one row per day with something
--    logged), health_context (one row per change of method or settings), health_labs (blood
--    tests, pass 2) and exercise_tags (private tags such as "leaked on this", pass 2). Same rules
--    as every user table: client ids, user_id from auth.uid(), row level security on every
--    operation, newer change wins. Nothing here is visible to anyone but the owner of the row:
--    no views, no joins in any community, group or leaderboard function.
-- 2. workouts.easy_day: a late column used from pass 1B (an easier session on a hard day).
-- 3. 1:1 coaching ends: the coaching plan is no longer offered (members keep what they paid for).
-- 4. Community mentions: "@username" in a post or reply tells that person in their Activity.

-- 1. Cycle and health ----------------------------------------------------------------------

create table if not exists public.cycle_entries (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 20000),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.health_context (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  effective_from date not null,
  data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 20000),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.health_labs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('haemoglobin', 'ferritin')),
  value numeric not null check (value >= 0 and value <= 100000),
  unit text not null check (char_length(unit) between 1 and 12),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.exercise_tags (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id uuid,
  exercise_id text not null check (char_length(exercise_id) between 1 and 80),
  date date not null,
  kind text not null check (kind in ('leak', 'pressure')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default clock_timestamp()
);

do $$
declare
  t text;
begin
  foreach t in array array['cycle_entries', 'health_context', 'health_labs', 'exercise_tags'] loop
    execute format('drop trigger if exists %1$s_stamp on public.%1$I', t);
    execute format(
      'create trigger %1$s_stamp before insert or update on public.%1$I
         for each row execute function public.sync_stamp()', t);
    execute format('drop trigger if exists %1$s_keep_newer on public.%1$I', t);
    execute format(
      'create trigger %1$s_keep_newer before update on public.%1$I
         for each row execute function public.keep_newer()', t);
    execute format(
      'create index if not exists %1$s_pull_idx on public.%1$I (user_id, server_updated_at)', t);

    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('drop policy if exists %1$s_select_own on public.%1$I', t);
    execute format(
      'create policy %1$s_select_own on public.%1$I for select to authenticated
         using (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists %1$s_insert_own on public.%1$I', t);
    execute format(
      'create policy %1$s_insert_own on public.%1$I for insert to authenticated
         with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists %1$s_update_own on public.%1$I', t);
    execute format(
      'create policy %1$s_update_own on public.%1$I for update to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('drop policy if exists %1$s_delete_own on public.%1$I', t);
    execute format(
      'create policy %1$s_delete_own on public.%1$I for delete to authenticated
         using (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- 2. An easier session (pass 1B). Older apps never send it.
alter table public.workouts add column if not exists easy_day boolean;

-- 3. 1:1 coaching is no longer offered. get_billing_plans lists active plans only, so every app
--    version stops showing it. Members who paid keep their time (coaching_expires_at).
update public.billing_plans set active = false where id = 'coach_monthly';

-- 4. Community mentions ------------------------------------------------------------------

do $$
declare
  c text;
begin
  for c in
    select con.conname from pg_catalog.pg_constraint con
    where con.conrelid = 'public.forum_activity'::regclass and con.contype = 'c'
      and pg_catalog.pg_get_constraintdef(con.oid) like '%kind%'
  loop
    execute format('alter table public.forum_activity drop constraint %I', c);
  end loop;
end $$;
alter table public.forum_activity add constraint forum_activity_kind_check check (kind in (
  'reply', 'followed_reply', 'best_answer', 'karma_milestone', 'reward', 'moderation', 'mention'));

-- The usernames written as "@name" in a text, lower case, each once, at most 5.
create or replace function public.forum_mentions_in(p_text text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(u.name order by u.first_at), '{}')
  from (
    select lower(x.m[1]) as name, min(x.o) as first_at
    from regexp_matches(coalesce(p_text, ''),
           '(?:^|[^a-zA-Z0-9._@])@([a-zA-Z0-9][a-zA-Z0-9._]{1,18}[a-zA-Z0-9])', 'g')
      with ordinality as x(m, o)
    group by lower(x.m[1])
    having lower(x.m[1]) !~ '[._]{2}'
    order by min(x.o)
    limit 5
  ) u;
$$;
revoke all on function public.forum_mentions_in(text) from public, anon, authenticated;

-- Tells each person named in a visible post or reply, once per item. Never the author, never
-- someone who blocked the author, never for held or hidden content (notified when it is shown).
create or replace function public.forum_notify_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post uuid;
  v_reply uuid;
  v_text text;
  v_label text;
  v_detail text;
  r record;
begin
  if new.status <> 'visible' then
    return null;
  end if;
  if tg_table_name = 'forum_posts' then
    v_post := new.id;
    v_reply := null;
    v_text := new.title || ' ' || new.body;
    v_detail := left(new.title, 120);
  else
    v_post := new.post_id;
    v_reply := new.id;
    v_text := new.body;
    v_detail := left(new.body, 120);
  end if;
  v_label := case when new.anonymous then public.forum_anon_label(v_post, new.author)
                  else '@' || coalesce(public.forum_username(new.author), 'member') end;
  for r in
    select u.user_id from public.usernames u
    where u.username = any (public.forum_mentions_in(v_text)) and u.user_id <> new.author
  loop
    continue when not public.forum_can_see(r.user_id, new.author, new.anonymous);
    perform public.forum_notify(r.user_id, 'mention', v_post, v_reply, v_label, v_detail,
                                'mention:' || coalesce(v_reply, v_post)::text);
  end loop;
  return null;
end;
$$;
revoke all on function public.forum_notify_mentions() from public, anon, authenticated;

drop trigger if exists forum_posts_mentions on public.forum_posts;
create trigger forum_posts_mentions after insert or update of title, body, status on public.forum_posts
  for each row execute function public.forum_notify_mentions();
drop trigger if exists forum_replies_mentions on public.forum_replies;
create trigger forum_replies_mentions after insert or update of body, status on public.forum_replies
  for each row execute function public.forum_notify_mentions();

-- Usernames that start with what is typed after "@", for the composer. Signed-in members only,
-- at most 6, never people who blocked the caller or whom the caller blocked.
create or replace function public.forum_mention_suggest(p_prefix text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v text := lower(btrim(coalesce(p_prefix, '')));
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if v !~ '^[a-z0-9._]{1,20}$' then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'username', s.username,
      'verified', public.forum_is_verified(s.user_id)) order by s.exact desc, s.username)
    from (
      select u.username, u.user_id, (u.username = v) as exact
      from public.usernames u
      where u.username like replace(v, '_', '\_') || '%' escape '\'
        and u.user_id <> uid
        and not exists (select 1 from public.forum_blocks b
                        where (b.blocker = u.user_id and b.blocked = uid)
                           or (b.blocker = uid and b.blocked = u.user_id))
      order by (u.username = v) desc, u.username
      limit 6
    ) s
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.forum_mention_suggest(text) from public, anon;
grant execute on function public.forum_mention_suggest(text) to authenticated;
