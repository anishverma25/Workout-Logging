-- December release 3: your own exercises can target any of the app's 26 muscle groups, and can
-- be added to the library for everyone.
--
-- 1. user_exercises gets primary_group and secondary_groups (the detailed groups, such as
--    "forearms", "traps", "obliques"). primary_muscle and secondary_muscles keep the nearest of
--    the 12 original groups, so app versions from before December read every exercise.
-- 2. shared_exercises: exercises members added for everyone. Visible to every signed-in member
--    at once. Members never touch the table: they call share_exercise (checked, 10 a day, one per
--    name) and get_shared_exercises. The owner edits or hides rows with SQL in the editor
--    (docs/admin-shared-exercises.md).
--
-- Safe to run more than once. Run it in the SQL editor before the app version that needs it is
-- deployed. Until it runs, own exercises still sync (the new columns are left out) and sharing
-- says it is not ready yet.

-- 1 ------------------------------------------------------------------------------------------

alter table public.user_exercises add column if not exists primary_group text;
alter table public.user_exercises add column if not exists secondary_groups jsonb;
alter table public.user_exercises drop constraint if exists user_exercises_groups_check;
alter table public.user_exercises add constraint user_exercises_groups_check check (
  (primary_group is null or char_length(primary_group) between 1 and 40)
  and (
    secondary_groups is null
    or (jsonb_typeof(secondary_groups) = 'array' and jsonb_array_length(secondary_groups) <= 12)
  )
);

-- 2 ------------------------------------------------------------------------------------------

create table if not exists public.shared_exercises (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  -- Lower-case letters and digits of the name: "Cable Y-Raise" and "cable y raise" are one.
  name_key text not null,
  primary_group text not null check (primary_group in (
    'pecs', 'lats', 'upper-back', 'traps', 'serratus', 'spinal-erectors', 'delts', 'rotator-cuff',
    'biceps', 'triceps', 'forearms', 'abs', 'obliques', 'deep-core', 'glutes', 'abductors',
    'hip-flexors', 'adductors', 'hip-rotators', 'quads', 'hamstrings', 'calves', 'shins', 'ankles',
    'neck-flexors', 'neck-extensors', 'cardio'
  )),
  primary_muscle text not null check (primary_muscle in (
    'chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes',
    'adductors', 'calves', 'abs', 'cardio'
  )),
  secondary_groups jsonb not null default '[]'::jsonb check (
    jsonb_typeof(secondary_groups) = 'array' and jsonb_array_length(secondary_groups) <= 12
  ),
  secondary_muscles jsonb not null default '[]'::jsonb check (
    jsonb_typeof(secondary_muscles) = 'array' and jsonb_array_length(secondary_muscles) <= 12
  ),
  equipment text not null check (equipment in (
    'barbell', 'dumbbell', 'cable', 'machine', 'bodyweight', 'kettlebell', 'band', 'other'
  )),
  category text not null check (category in ('compound', 'isolation')),
  tracking_type text not null check (tracking_type in (
    'weight_reps', 'bodyweight_reps', 'weighted_bodyweight', 'assisted_bodyweight', 'duration',
    'distance', 'cardio'
  )),
  load_mode text not null check (load_mode in ('total', 'per_hand')),
  instructions text check (instructions is null or char_length(instructions) <= 1000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The owner hides a row instead of deleting it: anyone who already uses it keeps their copy.
  hidden boolean not null default false,
  owner_note text
);

create unique index if not exists shared_exercises_name_key on public.shared_exercises (name_key)
  where not hidden;
create index if not exists shared_exercises_by_creator on public.shared_exercises (created_by, created_at);

alter table public.shared_exercises enable row level security;
revoke all on public.shared_exercises from public, anon, authenticated;

create or replace function public.shared_exercise_key(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]', '', 'g');
$$;
revoke all on function public.shared_exercise_key(text) from public, anon, authenticated;

-- Adds an exercise for everyone, or returns the one already there with the same name.
-- Returns { id, existing }.
create or replace function public.share_exercise(p_exercise jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := btrim(coalesce(p_exercise ->> 'name', ''));
  v_key text := public.shared_exercise_key(p_exercise ->> 'name');
  v_instructions text := nullif(btrim(coalesce(p_exercise ->> 'instructions', '')), '');
  v_secondary_groups jsonb := coalesce(p_exercise -> 'secondaryGroups', '[]'::jsonb);
  v_secondary_muscles jsonb := coalesce(p_exercise -> 'secondaryMuscles', '[]'::jsonb);
  v_existing uuid;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Sign in to add exercises for everyone' using errcode = '42501';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 or char_length(v_key) < 2 then
    raise exception 'Give it a name of 2 to 80 letters' using errcode = '22023';
  end if;
  if public.community_blocked(v_name) or public.community_blocked(v_instructions) then
    raise exception 'Choose a different name or description' using errcode = '22023';
  end if;
  if jsonb_typeof(v_secondary_groups) <> 'array' or jsonb_typeof(v_secondary_muscles) <> 'array' then
    raise exception 'Muscles are not readable' using errcode = '22023';
  end if;

  select id into v_existing from public.shared_exercises where name_key = v_key and not hidden;
  if v_existing is not null then
    return jsonb_build_object('id', v_existing, 'existing', true);
  end if;

  if (
    select count(*) from public.shared_exercises
     where created_by = v_user and created_at > now() - interval '1 day'
  ) >= 10 then
    raise exception 'You can add 10 exercises for everyone a day. Try again tomorrow.'
      using errcode = '54000';
  end if;

  insert into public.shared_exercises (
    name, name_key, primary_group, primary_muscle, secondary_groups, secondary_muscles,
    equipment, category, tracking_type, load_mode, instructions, created_by
  ) values (
    v_name,
    v_key,
    p_exercise ->> 'primaryGroup',
    p_exercise ->> 'primaryMuscle',
    v_secondary_groups,
    v_secondary_muscles,
    p_exercise ->> 'equipment',
    p_exercise ->> 'category',
    p_exercise ->> 'trackingType',
    p_exercise ->> 'loadMode',
    v_instructions,
    v_user
  )
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'existing', false);
exception
  -- Two people adding the same name at the same moment: the second gets the first one's.
  when unique_violation then
    select id into v_existing from public.shared_exercises where name_key = v_key and not hidden;
    return jsonb_build_object('id', v_existing, 'existing', true);
end;
$$;
revoke all on function public.share_exercise(jsonb) from public, anon;
grant execute on function public.share_exercise(jsonb) to authenticated;

-- Every visible shared exercise, without who added it.
create or replace function public.get_shared_exercises()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'name', name,
    'primaryGroup', primary_group,
    'primaryMuscle', primary_muscle,
    'secondaryGroups', secondary_groups,
    'secondaryMuscles', secondary_muscles,
    'equipment', equipment,
    'category', category,
    'trackingType', tracking_type,
    'loadMode', load_mode,
    'instructions', instructions,
    'updatedAt', updated_at
  ) order by name), '[]'::jsonb)
  from (
    select * from public.shared_exercises where not hidden order by name limit 3000
  ) s
  where auth.uid() is not null;
$$;
revoke all on function public.get_shared_exercises() from public, anon;
grant execute on function public.get_shared_exercises() to authenticated;

-- The owner's edits keep updated_at current, so phones see the change on their next fetch.
create or replace function public.shared_exercises_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.name_key := public.shared_exercise_key(new.name);
  return new;
end;
$$;
drop trigger if exists shared_exercises_touch on public.shared_exercises;
create trigger shared_exercises_touch before insert or update on public.shared_exercises
  for each row execute function public.shared_exercises_touch();
