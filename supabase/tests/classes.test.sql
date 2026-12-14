begin;
create extension if not exists pgtap with schema extensions;
select plan(58);

select tests.create_user('t@x.vn', 'teacher') as t \gset
select tests.create_user('t2@x.vn', 'teacher') as t2 \gset
select tests.create_user('ad@x.vn', 'admin') as ad \gset
select tests.create_user('u@x.vn') as u \gset
select tests.create_user('w@x.vn') as w \gset
select tests.create_user('v@x.vn') as v \gset
update public.profiles set display_name = 'Vân Thật' where id = :'v';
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
select throws_ok(format($$select public.class_decide(%L, 'u@x.vn', true)$$, :'c'), '42501', 'forbidden', 'T2 không duyệt được');
select throws_ok(format($$select public.class_remove(%L, 'u@x.vn')$$, :'c'), '42501', 'forbidden', 'T2 không xoá được');
select throws_ok(format($$select public.class_set_archived(%L, true)$$, :'c'), '42501', 'forbidden', 'T2 không lưu trữ được');
select is((select count(*) from public.teacher_classes()), 0::bigint, 'T2 không thấy lớp của T');
select throws_ok($$select * from public.classes$$, '42501', null, 'T2 không đọc thẳng bảng classes');

select tests.authenticate_as(:'ad');
select is((select teacher_email from public.teacher_classes() where id = :'c'), 't@x.vn', 'admin thấy lớp của T');

-- Mã lớp và xin vào
select tests.authenticate_as(:'t');
select throws_ok(format($$select public.class_set_archived(%L, null)$$, :'c'), 'PT422', 'invalid_argument', 'archived null bị từ chối');
select throws_ok(format($$select public.class_set_code(%L, null)$$, :'c'), 'PT422', 'invalid_argument', 'code null bị từ chối');
select is((select result from public.class_invite(:'c', array['T@x.vn'])), 'invalid', 'không mời chính giáo viên');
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
select throws_ok(format($$select * from public.class_invite(%L, array['a@x.vn'])$$, :'c'), 'PT422', 'class_archived', 'lớp lưu trữ không mời được');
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
select tests.clear_authentication();
select is((select status || ':' || user_id from public.class_members where class_id = :'c' and email = 'new@x.vn'), 'member:' || :'nw'::text, 'nhận lời thành member, gán user_id');

-- Email chưa xác nhận
select tests.authenticate_as(:'t');
select * from public.class_invite(:'c', array['new2@x.vn']);
select tests.authenticate_as(:'n2');
select throws_ok(format($$select public.class_accept_invite(%L)$$, :'c'), 'PT422', 'email_unconfirmed', 'chưa xác nhận không nhận lời được');
select throws_ok(format($$select public.class_join_by_code(%L)$$, :'code3'), 'PT422', 'email_unconfirmed', 'chưa xác nhận không nhập mã được');
select is((select count(*) from public.my_classes()), 0::bigint, 'chưa xác nhận không thấy lời mời');
select throws_ok($$select * from public.class_members$$, '42501', null, 'chưa xác nhận không đọc thẳng class_members');

-- Đã xin vào rồi được mời
select tests.authenticate_as(:'w');
select is(public.class_join_by_code(:'code3'), 'requested', 'W xin vào');
select tests.authenticate_as(:'t');
select is((select result from public.class_invite(:'c', array['w@x.vn'])), 'joined', 'mời người đã xin vào thì joined');

-- Tên thật chỉ lộ sau khi người được mời nhận lời
select tests.authenticate_as(:'t');
select public.class_invite(:'c', array['v@x.vn']);
select is((select display_name from public.class_roster(:'c') where email = 'v@x.vn'), null, 'roster không lộ tên người mới được mời');
select is((select user_id from public.class_roster(:'c') where email = 'v@x.vn'), null, 'roster không lộ email đó có tài khoản hay không');
select tests.authenticate_as(:'v');
select public.class_accept_invite(:'c');
select tests.authenticate_as(:'t');
select is((select display_name from public.class_roster(:'c') where email = 'v@x.vn'), 'Vân Thật', 'nhận lời xong thì roster thấy tên');

-- RLS
select tests.authenticate_as(:'u');
select throws_ok($$select * from public.class_members$$, '42501', null, 'U không đọc thẳng class_members');
select throws_ok($$select * from public.classes$$, '42501', null, 'U không đọc thẳng classes');
select throws_ok(format($$insert into public.class_members (class_id, user_id, email, status) values (%L, %L, 'u2@x.vn', 'member')$$, :'c', :'u'),
  '42501', null, 'U không tự chèn dòng');

select tests.authenticate_anon();
select throws_ok($$select * from public.class_members$$, '42501', null, 'anon không đọc class_members');
select throws_ok($$select * from public.classes$$, '42501', null, 'anon không đọc classes');

-- Email cũ: A vào lớp với stale@x.vn rồi đổi email, B đăng ký stale@x.vn
select tests.clear_authentication();
select tests.create_user('stale@x.vn') as sa \gset
select tests.authenticate_as(:'sa');
select public.class_join_by_code(:'code3');
select tests.authenticate_as(:'t');
select public.class_decide(:'c', 'stale@x.vn', true);
select tests.clear_authentication();
update auth.users set email = 'moved@x.vn' where id = :'sa';
select tests.create_user('stale@x.vn') as sb \gset
select tests.authenticate_as(:'sb');
select lives_ok(format($$select public.class_join_by_code(%L)$$, :'code3'), 'B nhập mã khi email trùng dòng cũ không lỗi 23505');
select is(public.class_join_by_code(:'code3'), 'already', 'B nhận already');
select tests.authenticate_as(:'t');
select is((select result from public.class_invite(:'c', array['stale@x.vn'])), 'already_member', 'mời email trùng dòng của A thì already_member');
select tests.clear_authentication();
select is((select user_id || ':' || status from public.class_members where class_id = :'c' and email = 'stale@x.vn'),
  :'sa'::text || ':member', 'dòng của A giữ nguyên');

-- Rời lớp
select tests.authenticate_as(:'u');
select public.class_leave(:'c');
select tests.clear_authentication();
select is((select count(*) from public.class_members where class_id = :'c' and email = 'u@x.vn'), 0::bigint, 'U rời lớp thì mất dòng');

select * from finish();
rollback;
