-- Sửa cách đọc (bước 4 của docs/superpowers/specs/2026-12-17-tts-audio-design.md): một đoạn chữ
-- được đọc thành một chữ khác (ví dụ 长 → "zhǎng"). Áp dụng cho mọi nơi có đúng đoạn chữ đó.
-- Ai cũng đọc được (app cần để tìm file); chỉ admin thêm, sửa, xoá.
create table public.tts_overrides (
  lang text not null check (lang in ('zh', 'vi')),
  text text not null check (btrim(text) <> '' and length(text) <= 300),
  say text not null check (btrim(say) <> '' and length(say) <= 300),
  updated_at timestamptz not null default now(),
  primary key (lang, text)
);

alter table public.tts_overrides enable row level security;
create policy tts_overrides_read on public.tts_overrides for select to anon, authenticated using (true);
create policy tts_overrides_admin on public.tts_overrides
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.tts_overrides to anon, authenticated;
