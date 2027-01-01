begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- 12:00 UTC = 19:00 ở Việt Nam, 21:00 ở Seoul
\set now '''2027-01-05 12:03:00+00'''
\set fcm '''https://fcm.googleapis.com/fcm/send/'''

set local role anon;
select lives_ok($$select public.save_study_reminder('https://fcm.googleapis.com/fcm/send/a', 19, 'Asia/Ho_Chi_Minh', '2027-01-04')$$, 'chưa đăng nhập vẫn bật được');
select throws_ok($$select * from public.study_reminders$$, '42501', null, 'không ai đọc được bảng');
select throws_ok($$insert into public.study_reminders (endpoint, hour, timezone) values ('https://fcm.googleapis.com/fcm/send/x', 1, 'UTC')$$, '42501', null, 'không thêm thẳng vào bảng');
select throws_ok($$select public.save_study_reminder('https://evil.example.com/a', 19, 'UTC', null)$$, '22023', null, 'chỉ máy chủ thông báo của trình duyệt');
select throws_ok($$select public.save_study_reminder('https://fcm.googleapis.com.evil.com/a', 19, 'UTC', null)$$, '22023', null, 'không lừa được bằng tên gần giống');
select throws_ok($$select public.save_study_reminder('http://fcm.googleapis.com/a', 19, 'UTC', null)$$, '22023', null, 'chỉ https');
select throws_ok($$select public.save_study_reminder('https://fcm.googleapis.com/a', 24, 'UTC', null)$$, '22023', null, 'giờ từ 0 đến 23');
select throws_ok($$select public.save_study_reminder('https://fcm.googleapis.com/a', 19, 'Mars/Base', null)$$, '22023', null, 'múi giờ phải có thật');
select throws_ok($$select * from public.claim_study_reminders()$$, '42501', null, 'học viên không lấy được danh sách cần gửi');
select lives_ok($$
  select public.save_study_reminder('https://web.push.apple.com/b', 21, 'Asia/Seoul', null);
  select public.save_study_reminder('https://updates.push.services.mozilla.com/wpush/v2/c', 19, 'Asia/Ho_Chi_Minh', '2027-01-05');
  select public.save_study_reminder('https://fcm.googleapis.com/fcm/send/d', 20, 'Asia/Ho_Chi_Minh', '2027-01-04');
  select public.save_study_reminder('https://wns2-sg2p.notify.windows.com/w/e', 19, 'Asia/Ho_Chi_Minh', '2026-12-01');
$$, 'các trình duyệt khác');
reset role;
-- Ngày cố định, không phụ thuộc hôm nay là ngày nào
update public.study_reminders set created_at = '2027-01-04 00:00+00';
update public.study_reminders set last_studied_on = '2027-01-04' where endpoint like '%/a' or endpoint like '%/d';
update public.study_reminders set last_studied_on = '2027-01-05' where endpoint like '%/c';
-- Bật từ lâu, bỏ học từ lâu
update public.study_reminders set last_studied_on = '2026-12-01', created_at = '2026-12-01 00:00+00' where endpoint like '%/e';
-- Bỏ học lâu, hôm qua quay lại bật nhắc
insert into public.study_reminders (endpoint, hour, timezone, last_studied_on, created_at) values ('https://fcm.googleapis.com/fcm/send/f', 19, 'Asia/Ho_Chi_Minh', '2026-12-01', '2027-01-04 00:00+00');

set local role service_role;
select results_eq(
  $$select endpoint from public.claim_study_reminders('2027-01-05 12:03:00+00') order by 1$$,
  $$values ('https://fcm.googleapis.com/fcm/send/a'), ('https://fcm.googleapis.com/fcm/send/f'), ('https://web.push.apple.com/b')$$,
  'đúng giờ ở nơi học viên, chưa học hôm nay, và mới học hoặc mới bật trong 14 ngày qua'
);
select is_empty($$select * from public.claim_study_reminders('2027-01-05 12:40:00+00')$$, 'mỗi ngày nhiều nhất một lần');
select results_eq($$select endpoint from public.claim_study_reminders('2027-01-06 12:03:00+00') order by 1$$,
  $$values ('https://fcm.googleapis.com/fcm/send/a'), ('https://fcm.googleapis.com/fcm/send/f'), ('https://updates.push.services.mozilla.com/wpush/v2/c'), ('https://web.push.apple.com/b')$$, 'hôm sau lại nhắc, kể cả người hôm trước đã học');
reset role;

set local role anon;
select lives_ok($$select public.save_study_reminder('https://fcm.googleapis.com/fcm/send/a', 7, 'Asia/Ho_Chi_Minh', '2027-01-02')$$, 'đổi giờ');
reset role;
select results_eq($$select hour::int, last_studied_on from public.study_reminders where endpoint like '%/a'$$, $$values (7, '2027-01-04'::date)$$, 'đổi giờ được, ngày học gần nhất không lùi lại');
set local role anon;
select lives_ok($$select public.delete_study_reminder('https://fcm.googleapis.com/fcm/send/a')$$, 'tắt');
reset role;
select is((select count(*) from public.study_reminders where endpoint like '%/a'), 0::bigint, 'tắt là xoá hẳn');

-- Ngày học ở tương lai (đồng hồ sai) bị kéo về nhiều nhất là ngày mai
set local role anon;
select lives_ok($$select public.save_study_reminder('https://fcm.googleapis.com/fcm/send/clock', 7, 'UTC', 'infinity')$$, 'đồng hồ sai vẫn lưu được');
select throws_ok($$select public.settle_study_reminders('{}', '{}', array['https://web.push.apple.com/b'])$$, '42501', null, 'học viên không xoá được máy khác qua hàm của máy chủ');
reset role;
select ok((select last_studied_on <= (now() at time zone 'UTC')::date + 1 from public.study_reminders where endpoint like '%/clock'), 'không xa hơn ngày mai');

-- Gửi hỏng: 5 lần liền thì xoá, gửi được một lần thì đếm lại
set local role service_role;
select public.settle_study_reminders('{}', array['https://web.push.apple.com/b', 'https://fcm.googleapis.com/fcm/send/f'], '{}') from generate_series(1, 4);
select public.settle_study_reminders(array['https://fcm.googleapis.com/fcm/send/f'], array['https://web.push.apple.com/b'], array['https://fcm.googleapis.com/fcm/send/d']);
reset role;
select results_eq($$select endpoint, failures::int from public.study_reminders where endpoint ~ '/(b|d|f)$'$$, $$values ('https://fcm.googleapis.com/fcm/send/f', 0)$$, 'xoá địa chỉ hỏng và máy đã tắt');

-- Bảng đầy: không thêm được nữa, học viên cũ vẫn đổi được và được gửi trước
insert into public.study_reminders (endpoint, hour, timezone, last_studied_on, created_at) select 'https://fcm.googleapis.com/0' || n, 19, 'Asia/Ho_Chi_Minh', '2027-01-09', '2027-01-09' from generate_series(1, 20000) n;
set local role anon;
select throws_ok($$select public.save_study_reminder('https://fcm.googleapis.com/fcm/send/new', 7, 'UTC', null)$$, '53400', null, 'có giới hạn số máy');
reset role;
select is((select count(*) from public.claim_study_reminders('2027-01-10 12:03:00+00', 2) where endpoint like 'https://fcm.googleapis.com/0%'), 0::bigint, 'người bật trước được gửi trước');

select * from finish();
rollback;
