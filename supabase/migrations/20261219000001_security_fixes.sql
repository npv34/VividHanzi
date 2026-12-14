-- Sửa lỗi bảo mật (kiểm tra 2026-12-14):
-- 1. Giáo viên / admin bị khoá (auth.users.banned_until) mất quyền ngay, dù token còn hạn.
-- 2. Giáo viên chỉ lưu / gửi duyệt bản nháp của mình; admin thì mọi bản.
-- 3. Không đọc thẳng bảng lớp (tránh dò email); app chỉ dùng RPC security definer.
-- 4. Bộ đếm lượt nhận xét AI theo tuần, tăng nguyên tử; chỉ Edge Function (service role) gọi.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role = 'admin' from public.profiles p join auth.users u on u.id = p.id
     where p.id = (select auth.uid()) and (u.banned_until is null or u.banned_until <= now())),
    false);
$$;

create or replace function public.is_teacher_or_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role in ('teacher', 'admin') from public.profiles p join auth.users u on u.id = p.id
     where p.id = (select auth.uid()) and (u.banned_until is null or u.banned_until <= now())),
    false);
$$;

create or replace function public.save_content(
  p_id uuid, p_draft jsonb, p_source text, p_source_confirmed boolean,
  p_expected_updated_at timestamptz)
returns public.content
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.content;
begin
  if not public.is_teacher_or_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into r from public.content where id = p_id for update;
  if not found then
    raise exception 'invalid_status' using errcode = 'PT422';
  end if;
  if not public.is_admin() and r.author_id is distinct from (select auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if r.updated_at is distinct from p_expected_updated_at then
    raise exception 'conflict' using errcode = 'PT409';
  end if;
  update public.content
  set draft = p_draft,
      source = coalesce(p_source, ''),
      source_confirmed = coalesce(p_source_confirmed, false),
      status = 'draft',
      updated_at = clock_timestamp(),
      updated_by = (select auth.uid())
  where id = p_id
  returning * into r;
  return r;
end;
$$;

create or replace function public.submit_content(p_id uuid, p_expected_updated_at timestamptz)
returns public.content
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.content;
begin
  if not public.is_teacher_or_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into r from public.content where id = p_id for update;
  if not found then
    raise exception 'invalid_status' using errcode = 'PT422';
  end if;
  if not public.is_admin() and r.author_id is distinct from (select auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if r.updated_at is distinct from p_expected_updated_at then
    raise exception 'conflict' using errcode = 'PT409';
  end if;
  if r.status not in ('draft', 'changes_requested') then
    raise exception 'invalid_status' using errcode = 'PT422';
  end if;
  if not r.source_confirmed or btrim(r.source) = '' then
    raise exception 'source_not_confirmed' using errcode = 'PT422';
  end if;
  if public.content_missing_vi(r.kind, r.draft) then
    raise exception 'missing_vi' using errcode = 'PT422';
  end if;
  update public.content
  set status = 'in_review',
      review_note = null,
      updated_at = clock_timestamp(),
      updated_by = (select auth.uid())
  where id = p_id
  returning * into r;
  return r;
end;
$$;

revoke execute on function
  public.save_content(uuid, jsonb, text, boolean, timestamptz),
  public.submit_content(uuid, timestamptz)
from public, anon;
grant execute on function
  public.save_content(uuid, jsonb, text, boolean, timestamptz),
  public.submit_content(uuid, timestamptz)
to authenticated;

revoke select on public.classes, public.class_members, public.class_courses from authenticated, anon;

create table public.learner_insight_attempts (
  user_id uuid references auth.users on delete cascade,
  week date,
  attempts int not null default 0,
  primary key (user_id, week)
);
alter table public.learner_insight_attempts enable row level security; -- không policy: chỉ service role
revoke all on public.learner_insight_attempts from anon, authenticated;

create function public.record_insight_attempt(p_user uuid, p_week date)
returns int
language sql
security definer
set search_path = ''
as $$
  insert into public.learner_insight_attempts (user_id, week, attempts)
  values (p_user, p_week, 1)
  on conflict (user_id, week) do update set attempts = public.learner_insight_attempts.attempts + 1
  returning attempts;
$$;
revoke execute on function public.record_insight_attempt(uuid, date) from public, anon, authenticated;
grant execute on function public.record_insight_attempt(uuid, date) to service_role;
