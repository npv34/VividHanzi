begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

select tests.create_user('t@x.vn', 'teacher') as t \gset
select tests.create_user('t2@x.vn', 'teacher') as t2 \gset
select tests.create_user('ad@x.vn', 'admin') as ad \gset
select tests.create_user('u@x.vn') as u \gset
select tests.create_user('w@x.vn') as w \gset
select tests.create_user('new2@x.vn', p_confirmed => false) as n2 \gset

-- Quyền giáo viên
select tests.authenticate_as(:'u');
select throws_ok($$select public.class_create('Lớp A')$$, '42501', 'forbidden', 'user không tạo được lớp');

select tests.authenticate_as(:'t');
select public.class_create('  Lớp A  ') as c \gset
select throws_ok($$select public.class_create('   ')$$, 'PT422', 'invalid_name', 'tên rỗng bị từ chối');
select is((select name from public.teacher_classes() where id = :'c'), 'Lớp A', 'tên được trim');

select tests.authenticate_as(:'t2');
select throws_ok(format($$select public.class_rename(%L, 'x')$$, :'c'), '42501', 'forbidden', 'T2 không đổi tên được');
select throws_ok(format($$select * from public.class_roster(%L)$$, :'c'), '42501', 'forbidden', 'T2 không xem roster');
select throws_ok(format($$select * from public.class_invite(%L, array['a@x.vn'])$$, :'c'), '42501', 'forbidden', 'T2 không mời được');
select throws_ok(format($$select public.class_set_code(%L, true)$$, :'c'), '42501', 'forbidden', 'T2 không bật mã được');
select is((select count(*) from public.teacher_classes()), 0::bigint, 'T2 không thấy lớp của T');
select is((select count(*) from public.classes), 0::bigint, 'T2 không đọc bảng classes của T');

select tests.authenticate_as(:'ad');
select is((select teacher_email from public.teacher_classes() where id = :'c'), 't@x.vn', 'admin thấy lớp của T');

-- Mã lớp và xin vào
select tests.authenticate_as(:'t');
select public.class_set_code(:'c', true) as code1 \gset
select matches(:'code1'::text, '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$', 'mã đúng dạng');
select throws_ok(format($$select public.class_join_by_code(%L)$$, :'code1'), 'PT422', 'own_class', 'giáo viên không vào lớp mình');

select tests.authenticate_as(:'u');
select is(public.class_join_by_code(lower(:'code1')), 'requested', 'U xin vào bằng mã');
select is(public.class_join_by_code(:'code1'), 'already', 'xin lần hai thì already');
select is((select status from public.my_classes() where class_id = :'c'), 'requested', 'my_classes thấy requested');

select tests.authenticate_as(:'t');
select is((select status from public.class_roster(:'c') where email = 'u@x.vn'), 'requested', 'roster thấy U requested');
select is((select pending_count from public.teacher_classes() where id = :'c'), 1, 'pending_count = 1');
select public.class_decide(:'c', 'U@x.vn', true);
select is((select status from public.class_roster(:'c') where email = 'u@x.vn'), 'member', 'duyệt thì U thành member');
select throws_ok(format($$select public.class_decide(%L, 'u@x.vn', true)$$, :'c'), 'PT422', 'not_found', 'decide dòng không requested');

-- Đổi, tắt mã, lưu trữ
select public.class_set_code(:'c', true) as code2 \gset
select tests.authenticate_as(:'w');
select throws_ok(format($$select public.class_join_by_code(%L)$$, :'code1'), 'PT422', 'invalid_code', 'mã cũ không dùng được');
select tests.authenticate_as(:'t');
select is(public.class_set_code(:'c', false), null::text, 'tắt mã trả null');
select tests.authenticate_as(:'w');
select throws_ok(format($$select public.class_join_by_code(%L)$$, :'code2'), 'PT422', 'invalid_code', 'mã đã tắt');
select tests.authenticate_as(:'t');
select public.class_set_code(:'c', true) as code3 \gset
select public.class_set_archived(:'c', true);
select tests.authenticate_as(:'w');
select throws_ok(format($$select public.class_join_by_code(%L)$$, :'code3'), 'PT422', 'invalid_code', 'lớp lưu trữ, mã vẫn đúng');
select tests.authenticate_as(:'t');
select throws_ok(format($$select * from public.class_invite(%L, array['a@x.vn'])$$, :'c'), 'PT422', 'archived', 'lớp lưu trữ không mời được');
select is((select count(*) from public.teacher_classes() where id = :'c'), 0::bigint, 'lớp lưu trữ ẩn mặc định');
select public.class_set_archived(:'c', false);

-- Mời email chưa có tài khoản
select is((select result from public.class_invite(:'c', array['New@x.vn']) where email = 'new@x.vn'), 'invited', 'mời email chưa có tài khoản');
select is((select result from public.class_invite(:'c', array['new@x.vn']) where email = 'new@x.vn'), 'already_invited', 'mời lại');
select is((select result from public.class_invite(:'c', array['u@x.vn'])), 'already_member', 'mời thành viên');
select is((select result from public.class_invite(:'c', array['abc'])), 'invalid', 'email không hợp lệ');
select throws_ok(
  format($$select * from public.class_invite(%L, (select array_agg('e' || i || '@x.vn') from generate_series(1, 51) i))$$, :'c'),
  'PT422', 'too_many', 'quá 50 email');

select tests.clear_authentication();
select tests.create_user('new@x.vn') as nw \gset
select tests.authenticate_as(:'nw');
select is((select status from public.my_classes() where class_id = :'c'), 'invited', 'người mới thấy lời mời');
select is((select teacher_name from public.my_classes() where class_id = :'c'), 't@x.vn', 'teacher_name rơi về email');
select public.class_accept_invite(:'c');
select is((select status || ':' || user_id from public.class_members where class_id = :'c'), 'member:' || :'nw'::text, 'nhận lời thành member, gán user_id');

-- Email chưa xác nhận
select tests.authenticate_as(:'t');
select * from public.class_invite(:'c', array['new2@x.vn']);
select tests.authenticate_as(:'n2');
select throws_ok(format($$select public.class_accept_invite(%L)$$, :'c'), 'PT422', 'email_unconfirmed', 'chưa xác nhận không nhận lời được');
select throws_ok(format($$select public.class_join_by_code(%L)$$, :'code3'), 'PT422', 'email_unconfirmed', 'chưa xác nhận không nhập mã được');
select is((select count(*) from public.my_classes()), 0::bigint, 'chưa xác nhận không thấy lời mời');

-- Đã xin vào rồi được mời
select tests.authenticate_as(:'w');
select is(public.class_join_by_code(:'code3'), 'requested', 'W xin vào');
select tests.authenticate_as(:'t');
select is((select result from public.class_invite(:'c', array['w@x.vn'])), 'joined', 'mời người đã xin vào thì joined');

-- RLS
select tests.authenticate_as(:'u');
select results_eq($$select email from public.class_members$$, $$values ('u@x.vn'::text)$$, 'U chỉ thấy dòng của mình');
select is((select count(*) from public.classes), 0::bigint, 'U không đọc thẳng classes');
select throws_ok(format($$insert into public.class_members (class_id, user_id, email, status) values (%L, %L, 'u2@x.vn', 'member')$$, :'c', :'u'),
  '42501', null, 'U không tự chèn dòng');

-- Rời lớp
select public.class_leave(:'c');
select tests.clear_authentication();
select is((select count(*) from public.class_members where class_id = :'c' and email = 'u@x.vn'), 0::bigint, 'U rời lớp thì mất dòng');

select * from finish();
rollback;
