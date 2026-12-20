-- Giọng tiếng Hàn (docs/superpowers/plans/2026-12-20-multi-language-4a-korean-voices.md): clip tiếng Hàn
-- đọc bằng bộ giọng riêng, giọng chính và hai giọng hội thoại. Chỉ thêm cột, không đổi dữ liệu cũ.

alter table public.tts_settings
  add column voice_ko text,
  add column voice_ko_dialogue_female text,
  add column voice_ko_dialogue_male text;

-- Đổi giọng tiếng Hàn cũng làm tăng version: app học viên biết cấu hình đã đổi
create or replace function public.tts_settings_touch() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if (new.provider, new.voice_zh, new.voice_dialogue_female, new.voice_dialogue_male, new.voice_vi, new.voice_ko, new.voice_ko_dialogue_female, new.voice_ko_dialogue_male, new.slow_rate, new.elevenlabs_model, new.azure_region)
     is distinct from
     (old.provider, old.voice_zh, old.voice_dialogue_female, old.voice_dialogue_male, old.voice_vi, old.voice_ko, old.voice_ko_dialogue_female, old.voice_ko_dialogue_male, old.slow_rate, old.elevenlabs_model, old.azure_region) then
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;

-- Thêm cột vào cuối view (create or replace chỉ cho thêm cột ở cuối)
create or replace view public.tts_public as
  select enabled, provider, elevenlabs_model, voice_zh, voice_dialogue_female, voice_dialogue_male, voice_vi, slow_rate, version,
         voice_ko, voice_ko_dialogue_female, voice_ko_dialogue_male
  from public.tts_settings;
grant select on public.tts_public to anon, authenticated;

-- Cách đọc do giáo viên sửa: tiếng Hàn cũng có
alter table public.tts_overrides drop constraint tts_overrides_lang_check;
alter table public.tts_overrides add constraint tts_overrides_lang_check check (lang in ('zh', 'vi', 'ko'));
