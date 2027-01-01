begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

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
-- Mới bật, chưa học ngày nào: tính từ ngày bật
update public.study_reminders set created_at = '2027-01-04 00:00+00';

set local role service_role;
select results_eq(
  $$select endpoint from public.claim_study_reminders('2027-01-05 12:03:00+00') order by 1$$,
  $$values ('https://fcm.googleapis.com/fcm/send/a'), ('https://web.push.apple.com/b')$$,
  'đúng giờ ở nơi học viên, chưa học hôm nay, và còn học trong 14 ngày qua'
);
select is_empty($$select * from public.claim_study_reminders('2027-01-05 12:40:00+00')$$, 'mỗi ngày nhiều nhất một lần');
select results_eq($$select endpoint from public.claim_study_reminders('2027-01-06 12:03:00+00') order by 1$$,
  $$values ('https://fcm.googleapis.com/fcm/send/a'), ('https://updates.push.services.mozilla.com/wpush/v2/c'), ('https://web.push.apple.com/b')$$, 'hôm sau lại nhắc, kể cả người hôm trước đã học');
reset role;

set local role anon;
select lives_ok($$select public.save_study_reminder('https://fcm.googleapis.com/fcm/send/a', 7, 'Asia/Ho_Chi_Minh', '2027-01-02')$$, 'đổi giờ');
reset role;
select results_eq($$select hour::int, last_studied_on from public.study_reminders where endpoint like '%/a'$$, $$values (7, '2027-01-04'::date)$$, 'đổi giờ được, ngày học gần nhất không lùi lại');
set local role anon;
select lives_ok($$select public.delete_study_reminder('https://fcm.googleapis.com/fcm/send/a')$$, 'tắt');
reset role;
select is((select count(*) from public.study_reminders where endpoint like '%/a'), 0::bigint, 'tắt là xoá hẳn');

select * from finish();
rollback;
