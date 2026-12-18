-- Lượt AI của giáo viên/admin chia theo việc, để trang Lượt dùng cho biết dùng cho việc gì.
-- ai_usage vẫn là tổng dùng để chặn giới hạn; bảng này chỉ để xem.
create table public.ai_usage_kinds (
  user_id uuid references public.profiles on delete cascade,
  day date,
  kind text not null,
  calls int not null default 0 check (calls >= 0),
  primary key (user_id, day, kind)
);
alter table public.ai_usage_kinds enable row level security; -- không policy: chỉ service role
revoke all on public.ai_usage_kinds from anon, authenticated;

-- Bản có việc; bản một tham số vẫn giữ để hàm ai-fill cũ chạy được tới khi deploy lại.
create function public.record_ai_call(p_user uuid, p_kind text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.ai_usage_kinds (user_id, day, kind, calls)
  values (p_user, (now() at time zone 'utc')::date, p_kind, 1)
  on conflict (user_id, day, kind) do update set calls = public.ai_usage_kinds.calls + 1;
  return public.record_ai_call(p_user);
end;
$$;

create function public.refund_ai_call(p_user uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ai_usage_kinds set calls = greatest(calls - 1, 0)
  where user_id = p_user and day = (now() at time zone 'utc')::date and kind = p_kind;
  perform public.refund_ai_call(p_user);
end;
$$;
revoke execute on function public.record_ai_call(uuid, text), public.refund_ai_call(uuid, text)
  from public, anon, authenticated;
grant execute on function public.record_ai_call(uuid, text), public.refund_ai_call(uuid, text) to service_role;

-- Trang Lượt dùng: lượt hôm nay của từng người, theo việc. kind null = lượt ghi trước khi có bảng này.
create function public.ai_usage_today()
returns table (user_id uuid, display_name text, email text, kind text, calls int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select k.user_id, p.display_name, p.email, k.kind, k.calls
    from public.ai_usage_kinds k join public.profiles p on p.id = k.user_id
    where k.day = today and k.calls > 0
    union all
    select u.user_id, p.display_name, p.email, null::text, u.calls - s.known
    from public.ai_usage u
    join public.profiles p on p.id = u.user_id
    cross join lateral (
      select coalesce(sum(k.calls), 0)::int as known from public.ai_usage_kinds k where k.user_id = u.user_id and k.day = u.day
    ) s
    where u.day = today and u.calls > s.known;
end;
$$;

-- Số câu học viên đã hỏi giảng viên AI hôm nay, cả app (ngày theo giờ Việt Nam, như hàm lecture-ask).
create function public.lecture_ask_today()
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((select sum(count) from public.lecture_ask_usage
    where day = (now() at time zone 'Asia/Ho_Chi_Minh')::date), 0)::int;
end;
$$;
revoke execute on function public.ai_usage_today(), public.lecture_ask_today() from public, anon;
grant execute on function public.ai_usage_today(), public.lecture_ask_today() to authenticated;
