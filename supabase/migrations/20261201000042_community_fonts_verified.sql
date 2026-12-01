-- Community for every age, a font per post, and the Verified tick on the leaderboards
-- (December 2026).
--
-- 1. Every age. Until now members under 18 (by the birth date on their profile) could read but
--    not post or reply. The owner opened Community to everyone. The protections that matter for
--    younger members stay on for all: no private messages, filters on phone numbers, emails,
--    links and social handles, reports, blocks, the review of a new member's first posts and
--    the self-harm screen. forum_is_minor is kept, so every function that calls it keeps
--    working, and now answers false. To go back, run its definition from 0040 again.
--
-- 2. Fonts. A post can be set in one of five fonts (`forum_posts.font`, default 'default').
--    The app sets it right after creating the post with forum_set_post_font, so forum_create_post
--    and app versions that never send a font are unchanged; forum_post_json adds 'font', which
--    older app versions ignore.
--
-- Safe to run more than once. Run it in the SQL editor before the app version that needs it is
-- deployed (the app works without it: posts just stay in the default font).

create or replace function public.forum_is_minor(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select false;
$$;
revoke all on function public.forum_is_minor(uuid) from public, anon, authenticated;

alter table public.forum_posts add column if not exists font text not null default 'default';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'forum_posts_font_check') then
    alter table public.forum_posts add constraint forum_posts_font_check
      check (font in ('default', 'serif', 'mono', 'bold', 'marker'));
  end if;
end;
$$;

-- The author sets their post's font, at posting or later. Unknown fonts are refused.
create or replace function public.forum_set_post_font(p_id uuid, p_font text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := public.forum_require_writer();
begin
  if p_font is null or p_font not in ('default', 'serif', 'mono', 'bold', 'marker') then
    raise exception 'Community: font' using errcode = 'P0001';
  end if;
  update public.forum_posts set font = p_font
  where id = p_id and author = uid and status in ('visible', 'held');
  if not found then
    raise exception 'Community: not found' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.forum_set_post_font(uuid, text) from public, anon;
grant execute on function public.forum_set_post_font(uuid, text) to authenticated;

-- Posts as members see them, now with their font. Same as 0040 otherwise.
create or replace function public.forum_post_json(p public.forum_posts, p_viewer uuid, p_full boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'kind', p.kind,
    'topic', p.topic,
    'title', p.title,
    'body', case when p_full then p.body else left(p.body, 280) end,
    'author', public.forum_author(p.id, p.author, p.anonymous, p_viewer),
    'status', p.status,
    'card', p.card,
    'font', p.font,
    'answered', p.best_reply is not null,
    'best_reply', p.best_reply,
    'replies', p.reply_count,
    'helpful', p.helpful_count,
    'support', p.support_count,
    'created_at', p.created_at,
    'edited', p.edited_at is not null,
    'mine', p.author = p_viewer,
    'my_helpful', exists (select 1 from public.forum_reactions x where x.user_id = p_viewer
      and x.target_kind = 'post' and x.target_id = p.id and x.reaction = 'helpful'),
    'my_support', exists (select 1 from public.forum_reactions x where x.user_id = p_viewer
      and x.target_kind = 'post' and x.target_id = p.id and x.reaction = 'support'),
    'saved', exists (select 1 from public.forum_saves s where s.user_id = p_viewer and s.post_id = p.id),
    'following', exists (select 1 from public.forum_follows f where f.user_id = p_viewer and f.post_id = p.id),
    'photo_count', (select count(*) from public.forum_media m where m.post_id = p.id
      and (m.status = 'visible' or (m.status = 'held' and p.author = p_viewer))),
    'media', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'thumb', m.thumb_data, 'w', m.width, 'h', m.height, 'held', m.status = 'held')
        order by m.position)
      from public.forum_media m
      where m.post_id = p.id
        and (m.status = 'visible' or (m.status = 'held' and p.author = p_viewer))
        and (p_full or m.position = 0)
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.forum_post_json(public.forum_posts, uuid, boolean) from public, anon, authenticated;


-- ---------------------------------------------------------------------------------------------
-- 3. The Macrotrophy Verified tick on the leaderboards. The owner grants and removes it with
--    community_owner_verify / community_owner_unverify (unchanged), and it now shows on the
--    global board (only for people shown by name or username, never on initials) and on group
--    boards (always by username). Older app versions ignore the new 'verified' field.

create or replace function public.community_global_public(p_row jsonb, p_me uuid, p_photo boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with who as (
    select
      (p_row ->> 'user_id')::uuid as id,
      public.community_name_style((p_row ->> 'user_id')::uuid) as style,
      coalesce(
        (select pr.display_name from public.profiles pr
         where pr.user_id = (p_row ->> 'user_id')::uuid and pr.deleted_at is null
         order by pr.updated_at desc limit 1),
        'Macrotrophy member'
      ) as display,
      (select u.username from public.usernames u
       where u.user_id = (p_row ->> 'user_id')::uuid) as uname
  )
  select jsonb_build_object(
    'rank', (p_row ->> 'rank')::int,
    'name', case
      when who.style = 'initials' then public.community_initials(who.display)
      when who.style = 'username' and who.uname is not null then who.uname
      else who.display
    end,
    'username', case
      when who.style = 'initials' then null
      when who.style = 'username' then who.uname
      when exists (
        select 1 from public.leaderboard_prefs lp where lp.user_id = who.id and lp.show_username
      ) then who.uname
    end,
    'avatar', case when p_photo and who.style in ('name', 'username') then (
      select pr.avatar from public.profiles pr
      where pr.user_id = who.id and pr.deleted_at is null and pr.avatar is not null
      order by pr.updated_at desc limit 1
    ) end,
    'me', who.id = p_me,
    'score', (p_row ->> 'score')::int,
    'workouts', (p_row ->> 'workouts')::int,
    'hard_sets', (p_row ->> 'hard_sets')::int,
    'records', (p_row ->> 'records')::int,
    'protein_days', (p_row ->> 'protein_days')::int,
    'consistency_weeks', coalesce((p_row ->> 'consistency_weeks')::int, 0),
    'progress_points', coalesce((p_row ->> 'progress_points')::int, 0),
    'pro', coalesce((p_row ->> 'pro')::boolean, false),
    -- The Verified tick, only where the person is shown by name or username.
    'verified', who.style in ('name', 'username') and public.forum_is_verified(who.id)
  )
  from who;
$$;
revoke all on function public.community_global_public(jsonb, uuid, boolean) from public, anon, authenticated;

create or replace function public.community_public_rows(p_rows jsonb, p_me uuid, p_pro boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    (r - 'user_id' - case when p_pro then '{}'::text[]
      else array['active_days', 'volume_kg', 'progress_pct'] end)
    || jsonb_build_object(
      'me', (r ->> 'user_id')::uuid = p_me,
      'verified', coalesce(public.forum_is_verified((r ->> 'user_id')::uuid), false))
    order by (r ->> 'rank')::int
  ), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r;
$$;
revoke all on function public.community_public_rows(jsonb, uuid, boolean) from public, anon, authenticated;
