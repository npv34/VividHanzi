begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

select tests.create_user('a@x.vn') as a \gset
select tests.create_user('b@x.vn') as b \gset

insert into public.learner_insights (user_id, week, text, actions) values
  (:'a', '2026-12-14', 'của A', '{quick_review}'),
  (:'b', '2026-12-14', 'của B', '{}');

select tests.authenticate_as(:'a');
select is((select count(*) from public.learner_insights), 1::bigint, 'chỉ thấy dòng của mình');
select is((select count(*) from public.learner_insights where user_id = :'b'), 0::bigint, 'không thấy dòng của người khác');
select throws_ok(format($$insert into public.learner_insights (user_id, week, text, actions) values (%L, '2026-12-21', 'x', '{}')$$, :'a'), '42501', null, 'không tự thêm được');
select throws_ok($$update public.learner_insights set text = 'sửa'$$, '42501', null, 'không tự sửa được');

select tests.clear_authentication();
select throws_ok(format($$insert into public.learner_insights (user_id, week, text, actions) values (%L, '2026-12-21', %L, '{}')$$, :'a', repeat('x', 601)), '23514', null, 'text tối đa 600 ký tự');
select is((select learner_insights from public.ai_settings), false, 'learner_insights mặc định tắt');
select is((select studied from public.learner_insights where user_id = :'a'), 'zh', 'dòng không ghi ngôn ngữ là tiếng Trung');
select lives_ok(format($$insert into public.learner_insights (user_id, week, studied, text, actions) values (%L, '2026-12-14', 'ko', 'tiếng Hàn', '{}')$$, :'a'), 'cùng tuần thêm được nhận xét tiếng Hàn');
select throws_ok(format($$insert into public.learner_insights (user_id, week, studied, text, actions) values (%L, '2026-12-14', 'ja', 'x', '{}')$$, :'a'), '23514', null, 'chỉ zh hoặc ko');

select * from finish();
rollback;
