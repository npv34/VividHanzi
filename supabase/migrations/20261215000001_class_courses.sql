-- Lớp học phần 2: khoá của lớp. Khoá vẫn công khai; lớp chỉ cho biết học viên được giao khoá nào.
-- Mã lỗi: 42501 forbidden; PT422 not_found / class_archived / course_not_published.

create table public.class_courses (
  class_id uuid not null references public.classes on delete cascade,
  content_id uuid not null references public.content on delete cascade,
  added_at timestamptz not null default clock_timestamp(),
  added_by uuid references auth.users on delete set null,
  primary key (class_id, content_id)
);
create index class_courses_content_idx on public.class_courses (content_id);

alter table public.class_courses enable row level security;

create policy class_courses_select on public.class_courses for select
  using (public.can_manage_class(class_id));

create or replace function public.class_add_course(p_class uuid, p_content uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.class_guard(p_class, true);
  if not exists (select 1 from public.content_published where content_id = p_content and kind = 'course') then
    raise exception 'course_not_published' using errcode = 'PT422';
  end if;
  insert into public.class_courses (class_id, content_id, added_by)
  values (p_class, p_content, (select auth.uid()))
  on conflict do nothing;
end;
$$;

create or replace function public.class_remove_course(p_class uuid, p_content uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.class_guard(p_class, true);
  delete from public.class_courses where class_id = p_class and content_id = p_content;
end;
$$;

create or replace function public.class_courses_of(p_class uuid)
returns table (content_id uuid, slug text, title jsonb, published boolean, added_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.class_guard(p_class, false);
  return query
  select cc.content_id, c.slug, coalesce(p.data->'title', c.draft->'title'), p.content_id is not null, cc.added_at
  from public.class_courses cc
  join public.content c on c.id = cc.content_id
  left join public.content_published p on p.content_id = cc.content_id
  where cc.class_id = p_class
  order by cc.added_at, cc.content_id;
end;
$$;

-- my_classes() thêm course_ids: đổi kiểu trả về nên phải drop rồi tạo lại.
drop function public.my_classes();
create function public.my_classes()
returns table (class_id uuid, name text, teacher_name text, status text, archived boolean, course_ids uuid[])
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
         m.status, c.archived_at is not null,
         case when m.status = 'member' then coalesce(
           (select array_agg(cc.content_id order by cc.added_at, cc.content_id)
            from public.class_courses cc where cc.class_id = c.id), '{}')
         else '{}'::uuid[] end
  from public.class_members m
  join public.classes c on c.id = m.class_id
  join auth.users u on u.id = c.teacher_id
  left join public.profiles p on p.id = c.teacher_id
  where m.user_id = v_uid or (m.user_id is null and m.email = v_email)
  order by m.created_at desc;
end;
$$;

revoke all on public.class_courses from anon;
revoke insert, update, delete, truncate on public.class_courses from authenticated;

revoke execute on function
  public.class_add_course(uuid, uuid),
  public.class_remove_course(uuid, uuid),
  public.class_courses_of(uuid),
  public.my_classes()
from public, anon;

grant execute on function
  public.class_add_course(uuid, uuid),
  public.class_remove_course(uuid, uuid),
  public.class_courses_of(uuid),
  public.my_classes()
to authenticated;
