-- Storage API xoá file bằng delete ... returning: thiếu quyền select thì xoá "thành công" mà
-- không xoá gì (file cũ bị bỏ lại). Chỉ admin thấy file trong bucket; học viên đọc qua đường dẫn public.
create policy app_sounds_files_select on storage.objects
  for select to authenticated using (bucket_id = 'app-sounds' and public.is_admin());
