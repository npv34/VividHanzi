-- Giọng đọc tạo sẵn (docs/superpowers/specs/2026-12-17-tts-audio-design.md).
-- Cấu hình một dòng do admin sửa; khoá của nhà cung cấp nằm trong Vault, chỉ ghi được;
-- học viên chỉ đọc phần công khai qua tts_public; file âm thanh nằm trong bucket công khai tts-audio.

create table public.tts_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  provider text not null default 'azure' check (provider in ('azure', 'elevenlabs')),
  azure_region text not null default 'southeastasia' check (azure_region ~ '^[a-z0-9]+$'),
  elevenlabs_model text not null default 'eleven_multilingual_v2' check (elevenlabs_model ~ '^[a-z0-9_]+$'),
  voice_zh text,
  voice_dialogue_female text,
  voice_dialogue_male text,
  voice_vi text,
  slow_rate numeric(3, 2) not null default 0.7 check (slow_rate between 0.5 and 1),
  monthly_char_limit int not null default 450000 check (monthly_char_limit between 0 and 10000000),
  -- Tăng khi đổi nhà cung cấp, giọng hoặc tốc độ: app biết cấu hình đã đổi
  version int not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.tts_settings enable row level security;
create policy tts_settings_admin on public.tts_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.tts_settings from anon;
-- Chỉ sửa được dòng có sẵn: không thêm, không xoá
revoke insert, delete, truncate on public.tts_settings from authenticated;

create function public.tts_settings_touch() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if (new.provider, new.voice_zh, new.voice_dialogue_female, new.voice_dialogue_male, new.voice_vi, new.slow_rate, new.elevenlabs_model, new.azure_region)
     is distinct from
     (old.provider, old.voice_zh, old.voice_dialogue_female, old.voice_dialogue_male, old.voice_vi, old.slow_rate, old.elevenlabs_model, old.azure_region) then
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;
create trigger tts_settings_touch before update on public.tts_settings
  for each row execute function public.tts_settings_touch();

insert into public.tts_settings (id) values (true);

-- Phần học viên cần để tìm file: không có region, không có giới hạn, không có khoá
create view public.tts_public as
  select enabled, provider, elevenlabs_model, voice_zh, voice_dialogue_female, voice_dialogue_male, voice_vi, slow_rate, version
  from public.tts_settings;
grant select on public.tts_public to anon, authenticated;

-- Ký tự đã gửi cho nhà cung cấp, theo tháng (tính như nhà cung cấp tính tiền). Chỉ service role ghi;
-- admin đọc để xem trên trang Giọng đọc.
create table public.tts_usage (
  month date primary key,
  chars int not null default 0 check (chars >= 0)
);
alter table public.tts_usage enable row level security;
create policy tts_usage_admin_read on public.tts_usage for select to authenticated using (public.is_admin());
revoke insert, update, delete, truncate on public.tts_usage from anon, authenticated;

-- Giữ chỗ trước khi gọi nhà cung cấp, trong một lệnh: hai tab cùng lúc không vượt được giới hạn.
-- Trả về số ký tự đã dùng sau khi giữ chỗ, null khi vượt giới hạn (không giữ gì).
create function public.reserve_tts_chars(p_chars int)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  m date := date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')::date;
  cap int;
  used int;
begin
  if p_chars <= 0 then
    raise exception 'bad_request' using errcode = 'PT400';
  end if;
  select monthly_char_limit into cap from public.tts_settings;
  insert into public.tts_usage (month, chars) values (m, 0) on conflict (month) do nothing;
  update public.tts_usage set chars = chars + p_chars
  where month = m and chars + p_chars <= cap
  returning chars into used;
  return used;
end;
$$;

-- Trả lại phần đã giữ chỗ khi lời gọi thất bại
create function public.release_tts_chars(p_chars int)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.tts_usage set chars = greatest(0, chars - p_chars)
  where month = date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

revoke execute on function public.reserve_tts_chars(int) from public, anon, authenticated;
revoke execute on function public.release_tts_chars(int) from public, anon, authenticated;
grant execute on function public.reserve_tts_chars(int) to service_role;
grant execute on function public.release_tts_chars(int) to service_role;

-- Khoá của nhà cung cấp, trong Vault (đã mã hoá). Admin chỉ ghi được: không hàm nào trả khoá cho admin.
create function public.set_tts_key(p_provider text, p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret_name text := 'tts_' || p_provider || '_key';
  existing uuid;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_provider not in ('azure', 'elevenlabs') then
    raise exception 'bad_request' using errcode = 'PT400';
  end if;
  select id into existing from vault.secrets where name = secret_name;
  if p_key is null then
    delete from vault.secrets where id = existing;
    return;
  end if;
  if btrim(p_key) = '' or length(p_key) > 500 or p_key ~ '\s' then
    raise exception 'bad_key' using errcode = 'PT422';
  end if;
  if existing is null then
    perform vault.create_secret(p_key, secret_name, 'Khoá giọng đọc ' || p_provider);
  else
    perform vault.update_secret(existing, p_key);
  end if;
end;
$$;
revoke execute on function public.set_tts_key(text, text) from public, anon;
grant execute on function public.set_tts_key(text, text) to authenticated;

-- Cho trang Giọng đọc: có khoá hay chưa, 4 ký tự cuối, khi nào đặt. Không bao giờ trả khoá.
create function public.tts_key_status()
returns table (provider text, last4 text, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select substring(s.name from 5 for length(s.name) - 8), right(s.decrypted_secret, 4), s.updated_at
    from vault.decrypted_secrets s
    where s.name in ('tts_azure_key', 'tts_elevenlabs_key');
end;
$$;
revoke execute on function public.tts_key_status() from public, anon;
grant execute on function public.tts_key_status() to authenticated;

-- Chỉ hàm máy chủ tts (service role) đọc được khoá
create function public.tts_key(p_provider text)
returns text
language sql
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'tts_' || p_provider || '_key';
$$;
revoke execute on function public.tts_key(text) from public, anon, authenticated;
grant execute on function public.tts_key(text) to service_role;

-- File âm thanh và mốc thời gian: ai cũng đọc qua đường dẫn public; chỉ service role ghi (không policy ghi).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tts-audio', 'tts-audio', true, 2097152, array['audio/mpeg', 'application/json']);
