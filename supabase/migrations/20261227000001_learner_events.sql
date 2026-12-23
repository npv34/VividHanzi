-- Thống kê ẩn danh cách học viên dùng app: mở bài, xong bài, bỏ dở, mở các buổi luyện.
-- Chỉ có mã ngẫu nhiên của máy (không có tài khoản, email hay câu trả lời); học viên tắt được trong Cài đặt.
-- Ai cũng thêm được (học viên không cần đăng nhập), chỉ giáo viên và admin đọc được.
create table public.learner_events (
  id bigint generated always as identity primary key,
  device_id uuid not null,
  event text not null check (event in ('lesson_open', 'lesson_finish', 'lesson_exit', 'practice_open')),
  language text not null check (language in ('zh', 'ko')),
  course text check (char_length(course) <= 200),
  lesson text check (char_length(lesson) <= 200),
  detail text check (char_length(detail) <= 40),
  score real check (score >= 0 and score <= 1),
  at timestamptz not null default now()
);
create index learner_events_at on public.learner_events (at);

alter table public.learner_events enable row level security;
create policy "Anyone adds an event" on public.learner_events for insert to anon, authenticated with check (true);
create policy "Staff read events" on public.learner_events for select to authenticated using ((select public.is_teacher_or_admin()));

revoke all on public.learner_events from anon, authenticated;
-- Chỉ những cột này: id và thời điểm do database đặt
grant insert (device_id, event, language, course, lesson, detail, score) on public.learner_events to anon, authenticated;
grant select on public.learner_events to authenticated;

-- Tổng hợp theo bài trong `p_days` ngày gần nhất, cho trang thống kê của admin
create or replace function public.learner_lesson_stats(p_days int default 30)
returns table (course text, lesson text, opens bigint, finishes bigint, exits bigint, devices bigint, avg_score real)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.course, e.lesson,
    count(*) filter (where e.event = 'lesson_open'),
    count(*) filter (where e.event = 'lesson_finish'),
    count(*) filter (where e.event = 'lesson_exit'),
    count(distinct e.device_id),
    avg(e.score) filter (where e.event = 'lesson_finish')::real
  from public.learner_events e
  where e.course is not null and e.at > now() - make_interval(days => greatest(1, least(p_days, 365)))
  group by e.course, e.lesson
  order by count(*) filter (where e.event = 'lesson_open') desc;
$$;

-- Số máy dùng app mỗi ngày và số lần mở từng buổi luyện, cùng khoảng ngày
create or replace function public.learner_activity_stats(p_days int default 30)
returns table (day date, devices bigint, practice jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.day, d.devices, coalesce(p.practice, '{}'::jsonb)
  from (
    select (e.at at time zone 'Asia/Ho_Chi_Minh')::date as day, count(distinct e.device_id) as devices
    from public.learner_events e
    where e.at > now() - make_interval(days => greatest(1, least(p_days, 365)))
    group by 1
  ) d
  left join (
    select x.day, jsonb_object_agg(x.detail, x.n) as practice
    from (
      select (e.at at time zone 'Asia/Ho_Chi_Minh')::date as day, e.detail, count(*) as n
      from public.learner_events e
      where e.event = 'practice_open' and e.detail is not null and e.at > now() - make_interval(days => greatest(1, least(p_days, 365)))
      group by 1, 2
    ) x
    group by x.day
  ) p on p.day = d.day
  order by d.day desc;
$$;

revoke execute on function public.learner_lesson_stats(int), public.learner_activity_stats(int) from public, anon;
grant execute on function public.learner_lesson_stats(int), public.learner_activity_stats(int) to authenticated;
