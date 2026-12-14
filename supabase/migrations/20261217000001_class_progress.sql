-- Lớp học phần 3: giáo viên xem tiến độ học viên. Chỉ trả về các khoá được gắn cho lớp,
-- không lộ phần còn lại của user_data. Mã lỗi: 42501 forbidden; PT422 not_found.

create or replace function public.class_progress(p_class uuid)
returns table (user_id uuid, email text, display_name text, synced_at timestamptz, courses jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.class_guard(p_class, false);
  return query
  select m.user_id, m.email, p.display_name, d.updated_at,
         case when d.user_id is null then null else jsonb_build_object(
           'version', d.data->'hanzivocab.courses'->'version',
           'courses', coalesce((
             select jsonb_object_agg(e.key, e.value)
             from jsonb_each(case when jsonb_typeof(d.data->'hanzivocab.courses'->'courses') = 'object'
                                then d.data->'hanzivocab.courses'->'courses' else '{}' end) e
             where e.key in (
               select c.slug from public.class_courses cc
               join public.content c on c.id = cc.content_id
               where cc.class_id = p_class)
           ), '{}')
         ) end
  from public.class_members m
  left join public.profiles p on p.id = m.user_id
  left join public.user_data d on d.user_id = m.user_id
  where m.class_id = p_class and m.status = 'member'
  order by m.email;
end;
$$;

revoke execute on function public.class_progress(uuid) from public, anon;
grant execute on function public.class_progress(uuid) to authenticated;
