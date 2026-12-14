-- Sign in with Apple: deleting an account also ends the person's Apple sign-in link (Apple's
-- rule for apps that offer Sign in with Apple, guideline 5.1.1(v)).
--
-- When someone signs in with Apple in the iPhone app, the `account` Edge Function trades the
-- one-time code Apple gave the phone for a refresh token and keeps it here. Deleting the account
-- through that function revokes the token with Apple. The token is useless without our own Apple
-- key, which only the Edge Function has. Service role only; nothing here is visible to the app.

create table if not exists public.apple_sign_in_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  refresh_token text not null,
  client_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.apple_sign_in_tokens enable row level security;
revoke all on public.apple_sign_in_tokens from public, anon, authenticated;

create or replace function public.apple_token_save(p_user uuid, p_token text, p_client text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null or coalesce(p_token, '') = '' or coalesce(p_client, '') = '' then
    raise exception 'Missing user or token' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then
    return false;
  end if;
  insert into public.apple_sign_in_tokens as t (user_id, refresh_token, client_id)
  values (p_user, p_token, p_client)
  on conflict (user_id) do update
  set refresh_token = excluded.refresh_token,
      client_id = excluded.client_id,
      updated_at = now();
  return true;
end;
$$;
revoke all on function public.apple_token_save(uuid, text, text) from public, anon, authenticated;
grant execute on function public.apple_token_save(uuid, text, text) to service_role;

create or replace function public.apple_token_get(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('token', t.refresh_token, 'client', t.client_id)
  from public.apple_sign_in_tokens t
  where t.user_id = p_user;
$$;
revoke all on function public.apple_token_get(uuid) from public, anon, authenticated;
grant execute on function public.apple_token_get(uuid) to service_role;
