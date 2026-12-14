-- Local only: helpers for pgTAP tests.
create schema if not exists tests;
grant usage on schema tests to anon, authenticated;

create or replace function tests.create_user(p_email text, p_role text default 'user', p_confirmed boolean default true)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (
    id, instance_id, aud, role, email, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email,
    case when p_confirmed then now() end,
    '{"provider":"email","providers":["email"]}', '{}', now(), now()
  );
  if to_regclass('public.profiles') is not null then
    execute 'update public.profiles set role = $1 where id = $2' using p_role, v_id;
  end if;
  return v_id;
end;
$$;

create or replace function tests.authenticate_as(p_user uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

create or replace function tests.authenticate_anon()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end;
$$;

create or replace function tests.clear_authentication()
returns void
language plpgsql
as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- create_user is security definer: only postgres (the test runner) may call it.
revoke execute on all functions in schema tests from public, anon, authenticated;
grant execute on function tests.authenticate_as(uuid), tests.authenticate_anon(), tests.clear_authentication()
  to anon, authenticated;
