begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

select tests.create_user('hv@x.vn') as hv \gset
select tests.create_user('gv@x.vn') as gv \gset
update public.profiles set role = 'teacher' where id = :'gv';

-- Học viên chưa đăng nhập
set local role anon;
select lives_ok($$insert into public.learner_events (device_id, event, language, course, lesson) values ('00000000-0000-4000-8000-000000000001', 'lesson_open', 'zh', 'k', 'l1')$$, 'chưa đăng nhập vẫn thêm được');
select throws_ok($$select * from public.learner_events$$, '42501', null, 'chưa đăng nhập không đọc được');
select throws_ok($$insert into public.learner_events (device_id, event, language, at) values ('00000000-0000-4000-8000-000000000001', 'lesson_open', 'zh', '2020-01-01')$$, '42501', null, 'không tự đặt thời điểm');
reset role;

select tests.authenticate_as(:'hv');
select lives_ok($$insert into public.learner_events (device_id, event, language, course, lesson, score) values ('00000000-0000-4000-8000-000000000002', 'lesson_finish', 'zh', 'k', 'l1', 0.9)$$, 'học viên đăng nhập thêm được');
select is((select count(*) from public.learner_events), 0::bigint, 'học viên không đọc được sự kiện');
select throws_ok($$insert into public.learner_events (device_id, event, language) values ('00000000-0000-4000-8000-000000000002', 'hack', 'zh')$$, '23514', null, 'chỉ các loại sự kiện đã định');
select throws_ok($$insert into public.learner_events (device_id, event, language, score) values ('00000000-0000-4000-8000-000000000002', 'lesson_finish', 'zh', 2)$$, '23514', null, 'điểm từ 0 đến 1');
select throws_ok($$update public.learner_events set score = 0$$, '42501', null, 'không sửa được');

select tests.authenticate_as(:'gv');
select is((select count(*) from public.learner_events), 2::bigint, 'giáo viên đọc được');
select results_eq(
  $$select course, lesson, opens, finishes, exits, devices, avg_score from public.learner_lesson_stats(30)$$,
  $$values ('k'::text, 'l1'::text, 1::bigint, 1::bigint, 0::bigint, 2::bigint, 0.9::real)$$,
  'tổng hợp theo bài'
);

select * from finish();
rollback;
