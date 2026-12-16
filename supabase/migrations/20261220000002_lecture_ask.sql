-- Học viên hỏi giảng viên AI trong bài giảng: đếm lượt theo ngày (giờ Việt Nam), giới hạn từng người và cả app.
-- Chỉ Edge Function lecture-ask (service role) đọc, ghi. Câu hỏi và câu trả lời không lưu ở đâu cả.
-- Bật/tắt bằng ai_settings.lecture_ask (mặc định tắt).

create table public.lecture_ask_usage (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  count int not null default 0 check (count >= 0),
  primary key (user_id, day)
);
create index lecture_ask_usage_day on public.lecture_ask_usage (day); -- tổng của cả app được cộng ở mỗi lượt hỏi
alter table public.lecture_ask_usage enable row level security; -- không policy: chỉ service role
revoke all on public.lecture_ask_usage from anon, authenticated;
grant select on public.lecture_ask_usage to service_role;

alter table public.ai_settings add column lecture_ask boolean not null default false;

-- Trả về số lượt còn lại sau lượt này; -1: học viên hết lượt; -2: cả app hết lượt.
create function public.take_lecture_ask(p_user uuid, p_day date, p_user_limit int, p_app_limit int)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user int;
  v_app int;
begin
  -- Khoá theo ngày: các lượt gọi cùng lúc không thể cùng đọc một tổng rồi cùng vượt giới hạn
  perform pg_advisory_xact_lock(hashtext('lecture_ask:' || p_day));
  select coalesce(sum(u.count) filter (where u.user_id = p_user), 0), coalesce(sum(u.count), 0)
  into v_user, v_app
  from public.lecture_ask_usage u where u.day = p_day;
  if v_user >= p_user_limit then
    return -1;
  end if;
  if v_app >= p_app_limit then
    return -2;
  end if;
  insert into public.lecture_ask_usage as u (user_id, day, count)
  values (p_user, p_day, 1)
  on conflict (user_id, day) do update set count = u.count + 1;
  return least(p_user_limit - v_user, p_app_limit - v_app) - 1;
end;
$$;

create function public.refund_lecture_ask(p_user uuid, p_day date)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.lecture_ask_usage set count = count - 1
  where user_id = p_user and day = p_day and count > 0;
$$;

revoke execute on function
  public.take_lecture_ask(uuid, date, int, int),
  public.refund_lecture_ask(uuid, date)
from public, anon, authenticated;
grant execute on function
  public.take_lecture_ask(uuid, date, int, int),
  public.refund_lecture_ask(uuid, date)
to service_role;
