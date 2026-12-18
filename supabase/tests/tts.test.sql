begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

select tests.create_user('ad@x.vn', 'admin') as ad \gset
select tests.create_user('te@x.vn', 'teacher') as te \gset
select tests.create_user('u@x.vn') as u \gset

-- A known start, whatever the database already holds (two steps: a voice change bumps the version)
update public.tts_settings set voice_zh = null, enabled = false;
update public.tts_settings set version = 1;
delete from public.tts_usage;

-- Admin: settings, key in the Vault, never the key back
select tests.authenticate_as(:'ad');
update public.tts_settings set voice_zh = 'zh-CN-XiaoxiaoNeural', monthly_char_limit = 100;
select is((select version from public.tts_settings), 2, 'đổi giọng thì tăng version');
update public.tts_settings set enabled = true;
select is((select version from public.tts_settings), 2, 'bật/tắt không tăng version');
select lives_ok($$select public.set_tts_key('azure', 'abcd1234WXYZ')$$, 'admin đặt khoá Azure');
select results_eq($$select provider, last4 from public.tts_key_status() where provider = 'azure'$$, $$values ('azure'::text, 'WXYZ'::text)$$, 'trạng thái chỉ có 4 ký tự cuối');
select lives_ok($$select public.set_tts_key('azure', 'newkey9876')$$, 'admin thay khoá');
select results_eq($$select last4 from public.tts_key_status() where provider = 'azure'$$, $$values ('9876'::text)$$, 'khoá mới thay khoá cũ');
select throws_ok($$select public.set_tts_key('azure', 'có dấu cách')$$, 'PT422', 'bad_key', 'khoá có khoảng trắng bị từ chối');
select throws_ok($$select public.set_tts_key('google', 'x')$$, 'PT400', 'bad_request', 'nhà cung cấp lạ bị từ chối');
select throws_ok($$select public.tts_key('azure')$$, '42501', null, 'admin không đọc được khoá');
select throws_ok($$insert into public.tts_settings (id) values (true)$$, '42501', null, 'không thêm dòng cấu hình');

-- Files: listed by admins only, written by nobody but the service role
reset role;
insert into storage.objects (bucket_id, name) values ('tts-audio', 'pgtap-test.mp3');
select tests.authenticate_as(:'ad');
select is((select count(*) from storage.objects where bucket_id = 'tts-audio' and name = 'pgtap-test.mp3'), 1::bigint, 'admin liệt kê được file âm thanh');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('tts-audio', 'x.mp3')$$, '42501', null, 'admin không tự ghi file');

-- Teacher and learner
select tests.authenticate_as(:'te');
select is((select count(*) from storage.objects where bucket_id = 'tts-audio'), 0::bigint, 'giáo viên không liệt kê được');
select throws_ok($$select public.set_tts_key('azure', 'x')$$, '42501', 'forbidden', 'giáo viên không đặt được khoá');
select is((select count(*) from public.tts_settings), 0::bigint, 'giáo viên không thấy cấu hình');
select tests.authenticate_anon();
select results_eq($$select enabled, voice_zh from public.tts_public$$, $$values (true, 'zh-CN-XiaoxiaoNeural'::text)$$, 'ai cũng đọc được phần công khai');

-- The server function (service role): the key, and a limit two tabs can't pass
reset role;
set local role service_role;
select is(public.tts_key('azure'), 'newkey9876', 'hàm máy chủ đọc được khoá');
select is(public.reserve_tts_chars(80), 80, 'giữ chỗ trong giới hạn');
select is(public.reserve_tts_chars(30), null, 'vượt giới hạn thì không giữ gì');

select * from finish();
rollback;
