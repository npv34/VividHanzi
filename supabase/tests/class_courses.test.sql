begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

select tests.create_user('t@x.vn', 'teacher') as t \gset
select tests.create_user('t2@x.vn', 'teacher') as t2 \gset
select tests.create_user('ad@x.vn', 'admin') as ad \gset
select tests.create_user('u@x.vn') as u \gset
select tests.create_user('w@x.vn') as w \gset
select tests.create_user('v@x.vn') as v \gset

-- Nội dung: course đã xuất bản, course chưa xuất bản, grammar đã xuất bản
insert into public.content (kind, slug, draft) values ('course', 'k1', '{"title":{"vi":"Nháp K1"}}') returning id as k1 \gset
insert into public.content (kind, slug, draft) values ('course', 'k2', '{"title":{"vi":"K2"}}') returning id as k2 \gset
insert into public.content (kind, slug, draft) values ('course', 'k3', '{"title":{"vi":"K3"}}') returning id as k3 \gset
insert into public.content (kind, slug, draft) values ('grammar', 'g1', '{}') returning id as g1 \gset
insert into public.content_published (content_id, kind, slug, data, version, published_at) values
  (:'k1', 'course', 'k1', '{"title":{"vi":"Khoá 1"}}', 1, now()),
  (:'k3', 'course', 'k3', '{"title":{"vi":"Khoá 3"}}', 1, now()),
  (:'g1', 'grammar', 'g1', '{}', 1, now());

-- Lớp: U member, W requested, V invited
select tests.authenticate_as(:'t');
select public.class_create('Lớp A') as c \gset
select public.class_set_code(:'c', true) as code \gset
select tests.authenticate_as(:'u');
select public.class_join_by_code(:'code');
select tests.authenticate_as(:'w');
select public.class_join_by_code(:'code');
select tests.authenticate_as(:'t');
select public.class_decide(:'c', 'u@x.vn', true);
select * from public.class_invite(:'c', array['v@x.vn']);

-- Gắn khoá
select lives_ok(format($$select public.class_add_course(%L, %L)$$, :'c', :'k1'), 'T gắn khoá đã xuất bản');
select lives_ok(format($$select public.class_add_course(%L, %L)$$, :'c', :'k1'), 'gắn lần hai không lỗi');
select is((select count(*) from public.class_courses_of(:'c')), 1::bigint, 'vẫn chỉ một dòng');
select throws_ok(format($$select public.class_add_course(%L, %L)$$, :'c', :'k2'), 'PT422', 'course_not_published', 'khoá chưa xuất bản bị từ chối');
select throws_ok(format($$select public.class_add_course(%L, %L)$$, :'c', :'g1'), 'PT422', 'course_not_published', 'grammar bị từ chối');
select throws_ok(format($$select public.class_add_course(%L, %L)$$, :'c', gen_random_uuid()), 'PT422', 'course_not_published', 'id lạ bị từ chối');

select is((select title->>'vi' from public.class_courses_of(:'c')), 'Khoá 1', 'tên lấy từ bản xuất bản');
select is((select slug from public.class_courses_of(:'c')), 'k1', 'có slug');
select is((select published from public.class_courses_of(:'c')), true, 'published = true');

-- Giáo viên khác
select tests.authenticate_as(:'t2');
select throws_ok(format($$select public.class_add_course(%L, %L)$$, :'c', :'k3'), '42501', 'forbidden', 'T2 không gắn được');
select throws_ok(format($$select public.class_remove_course(%L, %L)$$, :'c', :'k1'), '42501', 'forbidden', 'T2 không gỡ được');
select throws_ok(format($$select * from public.class_courses_of(%L)$$, :'c'), '42501', 'forbidden', 'T2 không xem được');

select tests.authenticate_as(:'ad');
select lives_ok(format($$select public.class_add_course(%L, %L)$$, :'c', :'k3'), 'admin gắn được vào lớp của T');

-- Học viên
select tests.authenticate_as(:'u');
select is((select course_ids from public.my_classes() where class_id = :'c'), array[:'k1', :'k3']::uuid[], 'member thấy khoá theo thứ tự gắn');
select throws_ok($$select * from public.class_courses$$, '42501', null, 'học viên không đọc thẳng class_courses');
select throws_ok(format($$insert into public.class_courses (class_id, content_id) values (%L, %L)$$, :'c', :'k2'), '42501', null, 'không ghi thẳng được');
select tests.authenticate_as(:'w');
select is((select course_ids from public.my_classes() where class_id = :'c'), '{}'::uuid[], 'requested không thấy khoá');
select tests.authenticate_as(:'v');
select is((select course_ids from public.my_classes() where class_id = :'c'), '{}'::uuid[], 'invited không thấy khoá');
select tests.authenticate_anon();
select throws_ok($$select * from public.class_courses$$, '42501', null, 'anon không đọc class_courses');

-- Ngừng xuất bản
select tests.clear_authentication();
delete from public.content_published where content_id = :'k3';
select tests.authenticate_as(:'t');
select is((select published from public.class_courses_of(:'c') where content_id = :'k3'), false, 'khoá ngừng xuất bản: published = false');
select is((select title->>'vi' from public.class_courses_of(:'c') where content_id = :'k3'), 'K3', 'tên lấy từ bản nháp khi ngừng xuất bản');

-- Lưu trữ
select public.class_set_archived(:'c', true);
select throws_ok(format($$select public.class_add_course(%L, %L)$$, :'c', :'k1'), 'PT422', 'class_archived', 'lớp lưu trữ không gắn được');
select throws_ok(format($$select public.class_remove_course(%L, %L)$$, :'c', :'k1'), 'PT422', 'class_archived', 'lớp lưu trữ không gỡ được');
select is((select count(*) from public.class_courses_of(:'c')), 2::bigint, 'lớp lưu trữ vẫn xem được');
select tests.authenticate_as(:'u');
select ok((select :'k1'::uuid = any(course_ids) from public.my_classes() where class_id = :'c'), 'lớp lưu trữ: học viên vẫn thấy khoá');

-- Gỡ
select tests.authenticate_as(:'t');
select public.class_set_archived(:'c', false);
select public.class_remove_course(:'c', :'k1');
select public.class_remove_course(:'c', :'k3');
select tests.authenticate_as(:'u');
select is((select course_ids from public.my_classes() where class_id = :'c'), '{}'::uuid[], 'gỡ hết thì course_ids rỗng');

select * from finish();
rollback;
