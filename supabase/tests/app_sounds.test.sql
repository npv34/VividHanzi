begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

select tests.create_user('teach@x.vn', 'teacher') as t \gset
select tests.create_user('ad@x.vn', 'admin') as ad \gset

select tests.authenticate_as(:'ad');
select is((select row(correct, wrong, finish)::text from public.app_sounds), row(null::text, null::text, null::text)::text, 'mặc định chưa có file nào');
select lives_ok($$update public.app_sounds set correct = 'correct-1.mp3'$$, 'admin đổi được');
select is((select correct from public.app_sounds), 'correct-1.mp3', 'đổi có hiệu lực');
select throws_ok($$delete from public.app_sounds$$, '42501', null, 'không xoá được dòng cấu hình');
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('app-sounds', 'correct-2.mp3')$$,
  'admin tải file vào bucket được'
);
-- Storage API xoá file bằng delete ... returning: admin phải thấy được file thì mới xoá được
select is((select count(*) from storage.objects where bucket_id = 'app-sounds' and name = 'correct-2.mp3'), 1::bigint, 'admin thấy file trong bucket (để xoá được)');

select tests.authenticate_as(:'t');
select is((select count(*) from public.app_sounds), 1::bigint, 'giáo viên đọc được');
with u as (update public.app_sounds set wrong = 'x.mp3' returning 1)
select is((select count(*) from u), 0::bigint, 'giáo viên không sửa được');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('app-sounds', 'wrong-1.mp3')$$,
  '42501', null, 'giáo viên không tải file vào bucket được'
);

select is((select count(*) from storage.objects where bucket_id = 'app-sounds'), 0::bigint, 'giáo viên không liệt kê được file');

select tests.authenticate_anon();
select is((select count(*) from public.app_sounds), 1::bigint, 'người chưa đăng nhập đọc được');

reset role;
select ok(
  (select public and file_size_limit = 204800 from storage.buckets where id = 'app-sounds'),
  'bucket app-sounds công khai, tối đa 200 KB'
);

select * from finish();
rollback;
