begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

select tests.create_user('a@x.vn') as a \gset
select tests.create_user('b@x.vn') as b \gset
select tests.create_user('c@x.vn') as c \gset

select is((select lecture_ask from public.ai_settings), false, 'lecture_ask mặc định tắt');

-- Edge Function gọi bằng service_role
set local role service_role;
select results_eq(
  format($$select public.take_lecture_ask(%L, '2000-01-01', 10, 500) from generate_series(1, 10)$$, :'a'),
  $$select generate_series(9, 0, -1)$$, '10 lượt đầu còn lại 9…0');
select is(public.take_lecture_ask(:'a', '2000-01-01', 10, 500), -1, 'lượt 11: hết lượt của học viên');
select is((select count from public.lecture_ask_usage where user_id = :'a' and day = '2000-01-01'), 10, 'lượt bị từ chối không tăng số đếm');
select is(public.take_lecture_ask(:'a', '2000-01-02', 10, 500), 9, 'ngày mới đếm lại từ đầu');
select is(public.take_lecture_ask(:'b', '2000-01-01', 10, 500), 9, 'học viên khác có lượt riêng');

-- Giới hạn cả app: ngày 2000-01-01 đã dùng 11
select is(public.take_lecture_ask(:'b', '2000-01-01', 10, 13), 1, 'số còn lại không quá số lượt app còn');
select is(public.take_lecture_ask(:'b', '2000-01-01', 10, 13), 0, 'lượt cuối của app');
select is(public.take_lecture_ask(:'b', '2000-01-01', 10, 13), -2, 'hết lượt của app');
select is(public.take_lecture_ask(:'c', '2000-01-01', 10, 13), -2, 'học viên chưa hỏi cũng bị chặn');
select is((select sum(count) from public.lecture_ask_usage where day = '2000-01-01'), 13::bigint, 'tổng không vượt giới hạn');

-- Trả lại lượt
select lives_ok(format($$select public.refund_lecture_ask(%L, '2000-01-01')$$, :'a'), 'trả lại được');
select is((select count from public.lecture_ask_usage where user_id = :'a' and day = '2000-01-01'), 9, 'trả lại đúng một lượt');
select is((select count from public.lecture_ask_usage where user_id = :'a' and day = '2000-01-02'), 1, 'không đụng ngày khác');
select is(public.take_lecture_ask(:'a', '2000-01-01', 10, 500), 0, 'lượt trả lại dùng được');
select public.refund_lecture_ask(:'a', '2000-01-02') from generate_series(1, 3);
select is((select count from public.lecture_ask_usage where user_id = :'a' and day = '2000-01-02'), 0, 'trả lại dừng ở 0');
select lives_ok(format($$select public.refund_lecture_ask(%L, '2000-01-01')$$, :'c'), 'chưa hỏi mà trả lại thì không sao');
select is((select count(*) from public.lecture_ask_usage where user_id = :'c'), 0::bigint, 'và không tạo dòng nào');

reset role; -- service_role không gọi được hàm của schema tests
select tests.authenticate_as(:'a');
select throws_ok($$select * from public.lecture_ask_usage$$, '42501', null, 'authenticated không đọc bảng đếm');
select throws_ok(format($$select public.take_lecture_ask(%L, '2000-01-01', 10, 500)$$, :'a'), '42501', null, 'authenticated không lấy lượt được');
select throws_ok(format($$select public.refund_lecture_ask(%L, '2000-01-01')$$, :'a'), '42501', null, 'authenticated không tự trả lượt được');

select tests.authenticate_anon();
select throws_ok($$select * from public.lecture_ask_usage$$, '42501', null, 'anon không đọc bảng đếm');
select throws_ok(format($$select public.take_lecture_ask(%L, '2000-01-01', 10, 500)$$, :'a'), '42501', null, 'anon không lấy lượt được');
select throws_ok(format($$select public.refund_lecture_ask(%L, '2000-01-01')$$, :'a'), '42501', null, 'anon không trả lượt được');

select * from finish();
rollback;
