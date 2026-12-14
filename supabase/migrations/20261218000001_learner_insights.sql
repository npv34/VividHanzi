-- Nhận xét AI hằng tuần cho học viên. Edge Function ghi bằng service role; học viên chỉ đọc dòng của mình.
-- Giáo viên lớp xem nhận xét mới nhất qua class_progress (chỉ dòng viết sau khi học viên được duyệt/nhận lời vào lớp: class_members.updated_at).
-- Bật/tắt bằng ai_settings.learner_insights (mặc định tắt).

create table public.learner_insights (
  user_id uuid not null references auth.users on delete cascade,
  week date not null,
  text text not null check (char_length(text) between 1 and 600),
  actions text[] not null default '{}' check (cardinality(actions) <= 2),
  created_at timestamptz not null default now(),
  primary key (user_id, week)
);

alter table public.learner_insights enable row level security;
create policy learner_insights_select on public.learner_insights
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.learner_insights from anon;
revoke insert, update, delete, truncate on public.learner_insights from authenticated;

alter table public.ai_settings add column learner_insights boolean not null default false;

drop function public.class_progress(uuid);
create function public.class_progress(p_class uuid)
returns table (user_id uuid, email text, display_name text, synced_at timestamptz, courses jsonb,
               insight_text text, insight_week date)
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
         ) end,
         i.text, i.week
  from public.class_members m
  left join public.profiles p on p.id = m.user_id
  left join public.user_data d on d.user_id = m.user_id
  left join lateral (
    select li.text, li.week from public.learner_insights li
    where li.user_id = m.user_id and li.created_at >= m.updated_at
    order by li.week desc limit 1
  ) i on true
  where m.class_id = p_class and m.status = 'member'
  order by m.email;
end;
$$;

revoke execute on function public.class_progress(uuid) from public, anon;
grant execute on function public.class_progress(uuid) to authenticated;
