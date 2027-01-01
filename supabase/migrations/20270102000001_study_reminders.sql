-- Nhắc học hằng ngày qua thông báo của trình duyệt. Mỗi máy một dòng, không gắn với tài khoản hay tên:
-- chỉ địa chỉ thông báo (do trình duyệt cấp, không đoán được, ai có nó mới đổi hoặc xoá được dòng của mình),
-- giờ nhắc, múi giờ và ngày học gần nhất.
create table public.study_reminders (
  endpoint text primary key,
  hour smallint not null check (hour between 0 and 23),
  timezone text not null,
  last_studied_on date,
  last_sent_on date,
  -- Số lần gửi hỏng liên tiếp: địa chỉ hỏng mãi thì xoá
  failures smallint not null default 0,
  created_at timestamptz not null default now()
);
create index study_reminders_hour on public.study_reminders (hour, created_at);

-- Không có policy nào: chỉ vào qua các hàm dưới đây
alter table public.study_reminders enable row level security;
revoke all on public.study_reminders from anon, authenticated;

-- Hàm máy chủ sẽ gọi tới địa chỉ này, nên chỉ nhận máy chủ thông báo của các trình duyệt
create or replace function public.is_push_endpoint(p_endpoint text)
returns boolean language sql immutable set search_path = '' as $$
  select char_length(p_endpoint) <= 1000
    and p_endpoint ~ '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'
$$;

-- Bật, đổi giờ, và báo "hôm nay đã học"
create or replace function public.save_study_reminder(p_endpoint text, p_hour int, p_timezone text, p_studied_on date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_endpoint is null or not public.is_push_endpoint(p_endpoint) then
    raise exception 'bad endpoint' using errcode = '22023';
  end if;
  if p_hour is null or p_hour not between 0 and 23 then
    raise exception 'bad hour' using errcode = '22023';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'bad timezone' using errcode = '22023';
  end if;
  -- Ai cũng gọi được hàm này: có giới hạn để không ai làm đầy bảng. Máy đã có dòng thì vẫn sửa được
  if not exists (select 1 from public.study_reminders where endpoint = p_endpoint)
    and (select count(*) from public.study_reminders) >= 20000 then
    raise exception 'too many reminders' using errcode = '53400';
  end if;
  -- Đồng hồ máy chạy sai không được tắt tiếng lời nhắc mãi mãi
  p_studied_on := least(p_studied_on, (now() at time zone p_timezone)::date + 1);
  insert into public.study_reminders as r (endpoint, hour, timezone, last_studied_on)
  values (p_endpoint, p_hour, p_timezone, p_studied_on)
  on conflict (endpoint) do update
    set hour = excluded.hour, timezone = excluded.timezone,
        last_studied_on = greatest(r.last_studied_on, excluded.last_studied_on);
end $$;

create or replace function public.delete_study_reminder(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.study_reminders where endpoint = p_endpoint
$$;

-- Những máy đến giờ nhắc, đánh dấu luôn là đã gửi hôm nay: chạy hai lần cũng không nhắc hai lần.
-- Hôm nay đã học thì thôi; quá 14 ngày từ lần học cuối (hoặc từ lúc bật) thì không làm phiền nữa, học lại là nhắc lại.
-- Máy bật trước được gửi trước: thêm nhiều dòng giả cũng không đẩy học viên cũ ra sau.
create or replace function public.claim_study_reminders(p_now timestamptz default now(), p_limit int default 500)
returns table (endpoint text) language sql security definer set search_path = '' as $$
  update public.study_reminders r set last_sent_on = (p_now at time zone r.timezone)::date
  where r.endpoint in (
    select d.endpoint from public.study_reminders d
    where d.hour = extract(hour from p_now at time zone d.timezone)
      and d.last_sent_on is distinct from (p_now at time zone d.timezone)::date
      and coalesce(d.last_studied_on, '-infinity'::date) < (p_now at time zone d.timezone)::date
      and greatest(d.last_studied_on, (d.created_at at time zone d.timezone)::date) >= (p_now at time zone d.timezone)::date - 14
    order by d.created_at limit greatest(1, least(p_limit, 1000))
    for update skip locked
  )
  returning r.endpoint
$$;

-- Sau khi gửi: xoá máy đã tắt thông báo, và địa chỉ hỏng 5 ngày liền
create or replace function public.settle_study_reminders(p_sent text[], p_failed text[], p_gone text[])
returns void language sql security definer set search_path = '' as $$
  update public.study_reminders set failures = 0 where endpoint = any(p_sent) and failures > 0;
  update public.study_reminders set failures = failures + 1 where endpoint = any(p_failed);
  delete from public.study_reminders where endpoint = any(p_gone) or failures >= 5;
$$;

revoke execute on function public.settle_study_reminders(text[], text[], text[]), public.is_push_endpoint(text), public.save_study_reminder(text, int, text, date), public.delete_study_reminder(text), public.claim_study_reminders(timestamptz, int) from public, anon, authenticated;
grant execute on function public.save_study_reminder(text, int, text, date), public.delete_study_reminder(text) to anon, authenticated;
grant execute on function public.claim_study_reminders(timestamptz, int), public.settle_study_reminders(text[], text[], text[]) to service_role;
