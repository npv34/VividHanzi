-- Classes and enrolment (spec: docs/superpowers/specs/2026-12-11-classes-1-enrolment-design.md).
-- Clients never write these tables directly: every change goes through the
-- security definer RPCs below. Emails are compared lower-cased, and only a
-- confirmed email (auth.users.email_confirmed_at) can claim an invitation.

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  teacher_id uuid not null references auth.users on delete restrict,
  join_code text unique,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index classes_teacher_idx on public.classes (teacher_id);

create table public.class_members (
  class_id uuid not null references public.classes on delete cascade,
  user_id uuid references auth.users on delete cascade,
  email text not null,
  status text not null check (status in ('invited', 'requested', 'member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (class_id, email),
  check (status = 'invited' or user_id is not null)
);
create index class_members_user_idx on public.class_members (user_id);

alter table public.classes enable row level security;
alter table public.class_members enable row level security;

-- The caller's email, lower-cased, or null when not signed in or not confirmed.
create or replace function public.my_confirmed_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(email) from auth.users
  where id = (select auth.uid()) and email_confirmed_at is not null;
$$;

-- Teacher of the class (still holding the role) or admin.
create or replace function public.can_manage_class(p_class uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or (public.is_teacher_or_admin() and exists (
    select 1 from public.classes where id = p_class and teacher_id = (select auth.uid())));
$$;

create policy classes_select on public.classes for select
  using (public.can_manage_class(id));

create policy class_members_select on public.class_members for select
  using (
    public.can_manage_class(class_id)
    or user_id = (select auth.uid())
    or (user_id is null and email = (select public.my_confirmed_email())));

-- Internal: raise unless the caller manages the class; p_open also refuses archived classes.
create or replace function public.class_guard(p_class uuid, p_open boolean)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_archived timestamptz;
begin
  if not public.can_manage_class(p_class) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select archived_at into v_archived from public.classes where id = p_class;
  if not found then
    raise exception 'not_found' using errcode = 'PT422';
  end if;
  if p_open and v_archived is not null then
    raise exception 'class_archived' using errcode = 'PT422';
  end if;
end;
$$;

create or replace function public.class_valid_name(p_name text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_name is null or length(trim(p_name)) not between 1 and 80 then
    raise exception 'invalid_name' using errcode = 'PT422';
  end if;
  return trim(p_name);
end;
$$;

create or replace function public.class_create(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_teacher_or_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.classes (name, teacher_id)
  values (public.class_valid_name(p_name), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.class_rename(p_class uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.class_guard(p_class, false);
  update public.classes set name = public.class_valid_name(p_name) where id = p_class;
end;
$$;

create or replace function public.class_set_archived(p_class uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.class_guard(p_class, false);
  if p_archived is null then
    raise exception 'invalid_argument' using errcode = 'PT422';
  end if;
  update public.classes
  set archived_at = case when p_archived then coalesce(archived_at, now()) end
  where id = p_class;
end;
$$;

create or replace function public.class_set_code(p_class uuid, p_enabled boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- No 0, O, 1, I. 32 symbols, so byte % 32 is unbiased.
  v_alpha constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
begin
  perform public.class_guard(p_class, true);
  if p_enabled is null then
    raise exception 'invalid_argument' using errcode = 'PT422';
  end if;
  if not p_enabled then
    update public.classes set join_code = null where id = p_class;
    return null;
  end if;
  loop
    v_bytes := extensions.gen_random_bytes(8);
    v_code := '';
    for i in 0..7 loop
      v_code := v_code || substr(v_alpha, get_byte(v_bytes, i) % 32 + 1, 1);
      if i = 3 then v_code := v_code || '-'; end if;
    end loop;
    begin
      update public.classes set join_code = v_code where id = p_class;
      return v_code;
    exception when unique_violation then
      -- collision with another class's code: draw again
    end;
  end loop;
end;
$$;

create or replace function public.teacher_classes(p_include_archived boolean default false)
returns table (
  id uuid, name text, teacher_id uuid, teacher_email text, join_code text,
  archived_at timestamptz, member_count int, pending_count int, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_teacher_or_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, c.teacher_id, u.email::text, c.join_code, c.archived_at,
         (select count(*)::int from public.class_members m where m.class_id = c.id and m.status = 'member'),
         (select count(*)::int from public.class_members m where m.class_id = c.id and m.status = 'requested'),
         c.created_at
  from public.classes c
  join auth.users u on u.id = c.teacher_id
  where (public.is_admin() or c.teacher_id = (select auth.uid()))
    and (p_include_archived or c.archived_at is null)
  order by c.created_at desc;
end;
$$;

create or replace function public.class_roster(p_class uuid)
returns table (email text, user_id uuid, display_name text, status text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.class_guard(p_class, false);
  return query
  -- invitees stay anonymous until they accept: no account probing by email
  select m.email,
    case when m.status = 'invited' then null else m.user_id end,
    case when m.status = 'invited' then null else p.display_name end,
    m.status, m.created_at
  from public.class_members m
  left join public.profiles p on p.id = m.user_id
  where m.class_id = p_class
  order by m.status, m.created_at;
end;
$$;

create or replace function public.class_invite(p_class uuid, p_emails text[])
returns table (email text, result text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_teacher_email text;
begin
  perform public.class_guard(p_class, true);
  if coalesce(cardinality(p_emails), 0) > 50 then
    raise exception 'too_many' using errcode = 'PT422';
  end if;
  select lower(u.email) into v_teacher_email
  from public.classes c join auth.users u on u.id = c.teacher_id where c.id = p_class;
  for email in
    select e from (
      select lower(trim(x)) as e, min(ord) as first
      from unnest(p_emails) with ordinality as t(x, ord)
      where coalesce(trim(x), '') <> ''
      group by 1) d
    order by first
  loop
    if email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
       or email = v_teacher_email then
      result := 'invalid';
    else
      -- Link an existing account only when its email is confirmed.
      insert into public.class_members (class_id, user_id, email, status)
      values (p_class,
        (select u.id from auth.users u
         where lower(u.email) = class_invite.email and u.email_confirmed_at is not null
         limit 1),
        class_invite.email, 'invited')
      on conflict on constraint class_members_pkey do nothing;
      if found then
        result := 'invited';
      else
        select m.status into v_status from public.class_members m
        where m.class_id = p_class and m.email = class_invite.email;
        if v_status = 'requested' then
          update public.class_members m set status = 'member', updated_at = now()
          where m.class_id = p_class and m.email = class_invite.email and m.status = 'requested';
          result := 'joined';
        elsif v_status = 'invited' then
          result := 'already_invited';
        else
          result := 'already_member';
        end if;
      end if;
    end if;
    return next;
  end loop;
end;
$$;

create or replace function public.class_decide(p_class uuid, p_email text, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.class_guard(p_class, true);
  if p_approve then
    update public.class_members set status = 'member', updated_at = now()
    where class_id = p_class and email = lower(trim(p_email)) and status = 'requested';
  else
    delete from public.class_members
    where class_id = p_class and email = lower(trim(p_email)) and status = 'requested';
  end if;
  if not found then
    raise exception 'not_found' using errcode = 'PT422';
  end if;
end;
$$;

create or replace function public.class_remove(p_class uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.class_guard(p_class, false);
  delete from public.class_members where class_id = p_class and email = lower(trim(p_email));
  if not found then
    raise exception 'not_found' using errcode = 'PT422';
  end if;
end;
$$;

create or replace function public.class_join_by_code(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := public.my_confirmed_email();
  v_class public.classes;
  v_status text;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_email is null then
    raise exception 'email_unconfirmed' using errcode = 'PT422';
  end if;
  -- Wrong, disabled and archived codes give the same error, so codes cannot be probed.
  select * into v_class from public.classes
  where join_code = upper(trim(p_code)) and archived_at is null;
  if not found then
    raise exception 'invalid_code' using errcode = 'PT422';
  end if;
  if v_class.teacher_id = v_uid then
    raise exception 'own_class' using errcode = 'PT422';
  end if;
  select status into v_status from public.class_members
  where class_id = v_class.id and (user_id = v_uid or (user_id is null and email = v_email))
  order by status = 'invited'
  limit 1;
  if v_status in ('member', 'requested') then
    return 'already';
  elsif v_status = 'invited' then
    update public.class_members set status = 'member', user_id = v_uid, updated_at = now()
    where class_id = v_class.id and status = 'invited'
      and (user_id = v_uid or (user_id is null and email = v_email));
    return 'member';
  end if;
  insert into public.class_members (class_id, user_id, email, status)
  values (v_class.id, v_uid, v_email, 'requested')
  on conflict on constraint class_members_pkey do nothing;
  if found then
    return 'requested';
  end if;
  -- A row with this email appeared concurrently, or belongs to another account
  -- whose old email this was: claim it only if it is an unlinked invite.
  update public.class_members set status = 'member', user_id = v_uid, updated_at = now()
  where class_id = v_class.id and email = v_email and status = 'invited' and user_id is null;
  return case when found then 'member' else 'already' end;
end;
$$;

create or replace function public.class_accept_invite(p_class uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := public.my_confirmed_email();
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_email is null then
    raise exception 'email_unconfirmed' using errcode = 'PT422';
  end if;
  update public.class_members m set status = 'member', user_id = v_uid, updated_at = now()
  from public.classes c
  where c.id = m.class_id and m.class_id = p_class and m.status = 'invited'
    and c.archived_at is null and c.teacher_id <> v_uid
    and (m.user_id = v_uid or (m.user_id is null and m.email = v_email));
  if not found then
    raise exception 'not_found' using errcode = 'PT422';
  end if;
end;
$$;

create or replace function public.class_leave(p_class uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := public.my_confirmed_email();
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.class_members
  where class_id = p_class and (user_id = v_uid or (user_id is null and email = v_email));
end;
$$;

create or replace function public.my_classes()
returns table (class_id uuid, name text, teacher_name text, status text, archived boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := public.my_confirmed_email();
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, coalesce(nullif(trim(p.display_name), ''), u.email::text),
         m.status, c.archived_at is not null
  from public.class_members m
  join public.classes c on c.id = m.class_id
  join auth.users u on u.id = c.teacher_id
  left join public.profiles p on p.id = c.teacher_id
  where m.user_id = v_uid or (m.user_id is null and m.email = v_email)
  order by m.created_at desc;
end;
$$;

-- Defence in depth: no direct writes, no anon access.
revoke all on public.classes, public.class_members from anon;
revoke insert, update, delete, truncate on public.classes, public.class_members from authenticated;

revoke execute on function
  public.class_guard(uuid, boolean),
  public.class_valid_name(text)
from public, anon, authenticated;

revoke execute on function
  public.my_confirmed_email(),
  public.can_manage_class(uuid),
  public.class_create(text),
  public.class_rename(uuid, text),
  public.class_set_archived(uuid, boolean),
  public.class_set_code(uuid, boolean),
  public.teacher_classes(boolean),
  public.class_roster(uuid),
  public.class_invite(uuid, text[]),
  public.class_decide(uuid, text, boolean),
  public.class_remove(uuid, text),
  public.class_join_by_code(text),
  public.class_accept_invite(uuid),
  public.class_leave(uuid),
  public.my_classes()
from public, anon;

grant execute on function
  public.my_confirmed_email(),
  public.can_manage_class(uuid),
  public.class_create(text),
  public.class_rename(uuid, text),
  public.class_set_archived(uuid, boolean),
  public.class_set_code(uuid, boolean),
  public.teacher_classes(boolean),
  public.class_roster(uuid),
  public.class_invite(uuid, text[]),
  public.class_decide(uuid, text, boolean),
  public.class_remove(uuid, text),
  public.class_join_by_code(text),
  public.class_accept_invite(uuid),
  public.class_leave(uuid),
  public.my_classes()
to authenticated;
