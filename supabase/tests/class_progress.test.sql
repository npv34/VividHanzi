begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

select tests.create_user('t@x.vn', 'teacher') as t \gset
select tests.create_user('t2@x.vn', 'teacher') as t2 \gset
select tests.create_user('ad@x.vn', 'admin') as ad \gset
select tests.create_user('u@x.vn') as u \gset
select tests.create_user('x@x.vn') as x \gset
select tests.create_user('w@x.vn') as w \gset
select tests.create_user('v@x.vn') as v \gset
select tests.create_user('y@x.vn') as y \gset
select tests.create_user('z@x.vn') as z \gset
select tests.create_user('p@x.vn') as p \gset
select tests.create_user('q@x.vn') as q \gset

insert into public.content (kind, slug, draft) values ('course', 'k1', '{}') returning id as k1 \gset
insert into public.content (kind, slug, draft) values ('course', 'k2', '{}') returning id as k2 \gset
insert into public.content_published (content_id, kind, slug, data, version, published_at) values
  (:'k1', 'course', 'k1', '{}', 1, now()),
  (:'k2', 'course', 'k2', '{}', 1, now());

-- Lớp A (gắn k1): U, X là member; W requested; V invited
select tests.authenticate_as(:'t');
select public.class_create('Lớp A') as c \gset
select public.class_create('Lớp B') as c2 \gset
select public.class_set_code(:'c', true) as code \gset
select public.class_set_code(:'c2', true) as code2 \gset
select public.class_add_course(:'c', :'k1');
select tests.authenticate_as(:'u');
select public.class_join_by_code(:'code');
select public.class_join_by_code(:'code2');
select tests.authenticate_as(:'x');
select public.class_join_by_code(:'code');
select tests.authenticate_as(:'w');
select public.class_join_by_code(:'code');
select tests.authenticate_as(:'t');
select public.class_decide(:'c', 'u@x.vn', true);
select public.class_decide(:'c', 'x@x.vn', true);
select public.class_decide(:'c2', 'u@x.vn', true);
select * from public.class_invite(:'c', array['v@x.vn']);

-- Lớp C: U (hợp lệ) cùng Y, Z có dữ liệu hỏng
select public.class_create('Lớp C') as c3 \gset
select public.class_set_code(:'c3', true) as code3 \gset
select public.class_add_course(:'c3', :'k1');
select tests.authenticate_as(:'u');
select public.class_join_by_code(:'code3');
select tests.authenticate_as(:'y');
select public.class_join_by_code(:'code3');
select tests.authenticate_as(:'z');
select public.class_join_by_code(:'code3');
select tests.authenticate_as(:'t');
select public.class_decide(:'c3', 'u@x.vn', true);
select public.class_decide(:'c3', 'y@x.vn', true);
select public.class_decide(:'c3', 'z@x.vn', true);

-- Dữ liệu của U: k1, k2 và tiến độ chung; X chưa đồng bộ
select tests.clear_authentication();
insert into public.user_data (user_id, data) values (:'u', '{
  "hanzivocab.courses": {"version": 1, "courses": {"k1": {"lessons": {"l1": true}}, "k2": {"lessons": {}}}},
  "hanzivocab.progress": {"secret": true}
}');
insert into public.user_data (user_id, data) values
  (:'y', '{"hanzivocab.courses": {"version": 1, "courses": null}}'),
  (:'z', '{"hanzivocab.courses": {"version": 1, "courses": [1]}}');

select tests.authenticate_as(:'t');
select is((select count(*) from public.class_progress(:'c')), 2::bigint, 'chỉ member: 2 dòng');
select is((select array_agg(email order by email) from public.class_progress(:'c')), array['u@x.vn', 'x@x.vn'], 'sắp xếp theo email');
select ok((select courses->'courses' ? 'k1' from public.class_progress(:'c') where email = 'u@x.vn'), 'U có k1');
select ok(not (select courses->'courses' ? 'k2' from public.class_progress(:'c') where email = 'u@x.vn'), 'U không lộ k2 (ngoài lớp)');
select is((select array_agg(k order by k) from public.class_progress(:'c') p, jsonb_object_keys(p.courses) k where p.email = 'u@x.vn'), array['courses', 'version'], 'chỉ có version và courses');
select is((select courses->'version' from public.class_progress(:'c') where email = 'u@x.vn'), '1'::jsonb, 'version = 1');
select is((select synced_at from public.class_progress(:'c') where email = 'x@x.vn'), null, 'X chưa đồng bộ: synced_at null');
select is((select courses from public.class_progress(:'c') where email = 'x@x.vn'), null, 'X chưa đồng bộ: courses null');
select is((select courses->'courses' from public.class_progress(:'c2') where email = 'u@x.vn'), '{}'::jsonb, 'lớp chưa gắn khoá: courses = {}');

select tests.authenticate_as(:'t2');
select throws_ok(format($$select * from public.class_progress(%L)$$, :'c'), '42501', 'forbidden', 'T2 không xem được');
select tests.authenticate_as(:'u');
select throws_ok(format($$select * from public.class_progress(%L)$$, :'c'), '42501', 'forbidden', 'member không xem được');

select tests.authenticate_as(:'ad');
select is((select count(*) from public.class_progress(:'c')), 2::bigint, 'admin xem được');
select throws_ok(format($$select * from public.class_progress(%L)$$, gen_random_uuid()), 'PT422', 'not_found', 'id lạ: not_found');

select tests.authenticate_as(:'t');
select public.class_set_archived(:'c', true);
select is((select count(*) from public.class_progress(:'c')), 2::bigint, 'lớp lưu trữ vẫn xem được');

-- Dữ liệu hỏng của một học viên không làm hỏng cả bảng
select tests.authenticate_as(:'t');
select lives_ok(format($$select * from public.class_progress(%L)$$, :'c3'), 'dữ liệu hỏng không làm lỗi cả lớp');
select is((select count(*) from public.class_progress(:'c3')), 3::bigint, 'đủ 3 dòng');
select ok((select courses->'courses' ? 'k1' from public.class_progress(:'c3') where email = 'u@x.vn'), 'dòng của U vẫn nguyên');
select is((select array_agg(courses->'courses') from public.class_progress(:'c3') where email in ('y@x.vn', 'z@x.vn')), array['{}', '{}']::jsonb[], 'courses hỏng -> {}');

-- Nhận xét AI: lấy dòng mới nhất, bỏ dòng viết trước khi vào lớp
select tests.clear_authentication();
insert into public.learner_insights (user_id, week, text, actions, created_at) values
  (:'u', '2026-12-07', 'tuần trước', '{}', now() + interval '1 minute'),
  (:'u', '2026-12-14', 'tuần này', '{}', now() + interval '2 minutes'),
  (:'x', '2026-12-14', 'viết trước khi vào lớp', '{}', now() - interval '1 day');
select tests.authenticate_as(:'t');
select is((select insight_text from public.class_progress(:'c') where email = 'u@x.vn'), 'tuần này', 'nhận xét mới nhất của U');
select is((select insight_week from public.class_progress(:'c') where email = 'u@x.vn'), '2026-12-14'::date, 'tuần của nhận xét');
select is((select insight_text from public.class_progress(:'c') where email = 'x@x.vn'), null, 'nhận xét trước khi vào lớp: null');

-- Nhận xét viết khi còn chờ duyệt / mới được mời: sau khi vào lớp giáo viên không thấy
select tests.authenticate_as(:'t');
select public.class_create('Lớp D') as c4 \gset
select public.class_set_code(:'c4', true) as code4 \gset
select tests.authenticate_as(:'p');
select public.class_join_by_code(:'code4');
select tests.authenticate_as(:'t');
select * from public.class_invite(:'c4', array['q@x.vn']);
select tests.clear_authentication();
insert into public.learner_insights (user_id, week, text, actions, created_at) values
  (:'p', '2026-12-07', 'p khi chờ duyệt', '{}', now() + interval '1 minute'),
  (:'q', '2026-12-07', 'q khi mới được mời', '{}', now() + interval '1 minute');
select tests.authenticate_as(:'t');
select public.class_decide(:'c4', 'p@x.vn', true);
select tests.authenticate_as(:'q');
select public.class_accept_invite(:'c4');
-- mọi giao dịch cùng một now(): đẩy thời điểm vào lớp lên để mô phỏng thời gian trôi
select tests.clear_authentication();
update public.class_members set updated_at = now() + interval '5 minutes' where class_id = :'c4';
select tests.authenticate_as(:'t');
select is((select insight_text from public.class_progress(:'c4') where email = 'p@x.vn'), null, 'viết khi chờ duyệt: null sau khi duyệt');
select is((select insight_text from public.class_progress(:'c4') where email = 'q@x.vn'), null, 'viết khi mới được mời: null sau khi nhận lời');
select tests.clear_authentication();
insert into public.learner_insights (user_id, week, text, actions, created_at) values
  (:'p', '2026-12-14', 'p sau khi vào lớp', '{}', now() + interval '10 minutes'),
  (:'q', '2026-12-14', 'q sau khi vào lớp', '{}', now() + interval '10 minutes');
select tests.authenticate_as(:'t');
select is((select insight_text from public.class_progress(:'c4') where email = 'p@x.vn'), 'p sau khi vào lớp', 'viết sau khi được duyệt: hiện');
select is((select insight_text from public.class_progress(:'c4') where email = 'q@x.vn'), 'q sau khi vào lớp', 'viết sau khi nhận lời: hiện');

select tests.clear_authentication();
update public.profiles set role = 'user' where id = :'t';
select tests.authenticate_as(:'t');
select throws_ok(format($$select * from public.class_progress(%L)$$, :'c'), '42501', 'forbidden', 'T bị hạ quyền: không xem được');

select * from finish();
rollback;
