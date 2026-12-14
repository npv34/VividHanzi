begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

select tests.create_user('ta@x.vn', 'teacher') as ta \gset
select tests.create_user('tb@x.vn', 'teacher') as tb \gset
select tests.create_user('ad@x.vn', 'admin') as ad \gset
select tests.create_user('u@x.vn') as u \gset

-- Giáo viên / admin bị khoá mất quyền ngay
update auth.users set banned_until = now() + interval '1 day' where id in (:'ta', :'ad');
select tests.authenticate_as(:'ta');
select is(public.is_teacher_or_admin(), false, 'giáo viên bị khoá: is_teacher_or_admin = false');
select tests.authenticate_as(:'ad');
select is(public.is_admin(), false, 'admin bị khoá: is_admin = false');
select is(public.is_teacher_or_admin(), false, 'admin bị khoá: is_teacher_or_admin = false');
select tests.clear_authentication();
update auth.users set banned_until = now() - interval '1 minute' where id in (:'ta', :'ad');
select tests.authenticate_as(:'ta');
select is(public.is_teacher_or_admin(), true, 'hết hạn khoá: giáo viên có quyền lại');
select tests.authenticate_as(:'ad');
select is(public.is_admin(), true, 'hết hạn khoá: admin có quyền lại');

-- Giáo viên chỉ lưu / gửi duyệt bản nháp của mình
select tests.authenticate_as(:'ta');
select id as c1, updated_at as t1 from public.create_content('topic_set', 'bm-1', '{"name":{"vi":"Một"},"description":{"vi":"Mô tả"}}') \gset
select id as c2, updated_at as t2 from public.create_content('topic_set', 'bm-2', '{"name":{"vi":"Hai"},"description":{"vi":"Mô tả"}}') \gset
select tests.authenticate_as(:'tb');
select throws_ok(format($$select public.save_content(%L, '{"name":{"vi":"X"},"description":{"vi":"X"}}', 'GT', true, %L)$$, :'c1', :'t1'),
  '42501', 'forbidden', 'B lưu bản nháp của A -> forbidden');
select throws_ok(format($$select public.submit_content(%L, %L)$$, :'c1', :'t1'), '42501', 'forbidden', 'B gửi duyệt bản của A -> forbidden');
select tests.authenticate_as(:'ta');
select updated_at as t1s from public.save_content(:'c1', '{"name":{"vi":"Một"},"description":{"vi":"Mô tả"}}', 'Giáo trình', true, :'t1') \gset
select ok(:'t1s'::timestamptz > :'t1'::timestamptz, 'A lưu bản của mình');
select is((select status from public.submit_content(:'c1', :'t1s')), 'in_review', 'A gửi duyệt bản của mình');
select tests.authenticate_as(:'ad');
select updated_at as t2s from public.save_content(:'c2', '{"name":{"vi":"Hai"},"description":{"vi":"Mô tả"}}', 'Giáo trình', true, :'t2') \gset
select ok(:'t2s'::timestamptz > :'t2'::timestamptz, 'admin lưu bản của A');
select is((select status from public.submit_content(:'c2', :'t2s')), 'in_review', 'admin gửi duyệt bản của A');

-- Không đọc thẳng bảng lớp; RPC vẫn chạy
select tests.authenticate_as(:'ta');
select public.class_create('Lớp A') as c \gset
select public.class_invite(:'c', array['u@x.vn']);
select throws_ok($$select * from public.class_members$$, '42501', null, 'giáo viên không đọc thẳng class_members');
select throws_ok($$select * from public.classes$$, '42501', null, 'giáo viên không đọc thẳng classes');
select throws_ok($$select * from public.class_courses$$, '42501', null, 'giáo viên không đọc thẳng class_courses');
select is((select status from public.class_roster(:'c') where email = 'u@x.vn'), 'invited', 'class_roster vẫn chạy');
select lives_ok(format($$select * from public.class_progress(%L)$$, :'c'), 'class_progress vẫn chạy');
select tests.authenticate_as(:'u');
select throws_ok($$select * from public.class_members$$, '42501', null, 'học viên không đọc thẳng class_members');
select is((select status from public.my_classes() where class_id = :'c'), 'invited', 'my_classes vẫn chạy');

-- Bộ đếm lượt nhận xét AI
select tests.clear_authentication();
select is(public.record_insight_attempt(:'u', '2026-12-14'), 1, 'lượt 1');
select is(public.record_insight_attempt(:'u', '2026-12-14'), 2, 'lượt 2');
select is(public.record_insight_attempt(:'u', '2026-12-14'), 3, 'lượt 3');
select is(public.record_insight_attempt(:'u', '2026-12-21'), 1, 'tuần mới: lượt 1');
select tests.authenticate_as(:'u');
select throws_ok(format($$select public.record_insight_attempt(%L, '2026-12-14')$$, :'u'), '42501', null, 'authenticated không gọi được');
select throws_ok($$select * from public.learner_insight_attempts$$, '42501', null, 'authenticated không đọc bảng đếm');

-- Hàm seed
select tests.authenticate_anon();
select throws_ok($$select tests.create_user('evil@x.vn', 'admin')$$, '42501', null, 'anon không gọi được tests.create_user');

select * from finish();
rollback;
