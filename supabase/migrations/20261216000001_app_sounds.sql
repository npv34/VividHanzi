-- Âm báo đúng / sai / xong bài do admin tải lên (trang Âm thanh của admin).
-- File nằm trong bucket công khai app-sounds; đường dẫn từng file nằm trong một dòng duy nhất
-- của app_sounds (null = dùng âm máy tạo của app). Ai cũng đọc được, chỉ admin ghi được.

create table public.app_sounds (
  id boolean primary key default true check (id),
  correct text,
  wrong text,
  finish text,
  updated_at timestamptz not null default now()
);

alter table public.app_sounds enable row level security;
create policy app_sounds_read on public.app_sounds
  for select to anon, authenticated using (true);
create policy app_sounds_admin on public.app_sounds
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.app_sounds to anon, authenticated;
-- Chỉ sửa được dòng có sẵn: không thêm, không xoá
revoke insert, delete, truncate on public.app_sounds from anon, authenticated;

create function public.app_sounds_touch() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger app_sounds_touch before update on public.app_sounds
  for each row execute function public.app_sounds_touch();

insert into public.app_sounds (id) values (true);

-- Bucket công khai: đọc qua đường dẫn public, không cần policy select.
-- Không nhận ogg / webm: iPhone không phát được.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'app-sounds', 'app-sounds', true, 204800,
  array['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav']
);

create policy app_sounds_files_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'app-sounds' and public.is_admin());
create policy app_sounds_files_update on storage.objects
  for update to authenticated
  using (bucket_id = 'app-sounds' and public.is_admin())
  with check (bucket_id = 'app-sounds' and public.is_admin());
create policy app_sounds_files_delete on storage.objects
  for delete to authenticated using (bucket_id = 'app-sounds' and public.is_admin());
