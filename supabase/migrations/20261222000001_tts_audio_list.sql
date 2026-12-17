-- Trang Giọng đọc đếm đoạn nào đã có âm thanh bằng cách liệt kê bucket tts-audio: chỉ admin.
-- Học viên vẫn đọc file qua đường dẫn public; ghi vẫn chỉ service role (không policy ghi).
create policy tts_audio_admin_list on storage.objects
  for select to authenticated using (bucket_id = 'tts-audio' and public.is_admin());
