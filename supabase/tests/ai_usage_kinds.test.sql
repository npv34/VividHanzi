begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

select tests.create_user('u@x.vn', 'teacher') as u \gset
select tests.create_user('ad@x.vn', 'admin') as ad \gset

set local role service_role;
select public.record_ai_call(:'u'); -- a call from before the kinds: shown as unknown
select public.record_ai_call(:'u', 'pinyin');
select is(public.record_ai_call(:'u', 'pinyin'), 3, 'đếm chung vẫn là tổng mọi việc');
select public.record_ai_call(:'u', 'course_lecture');
select public.refund_ai_call(:'u', 'course_lecture');
select is(public.ai_calls_today(:'u'), 3, 'refund theo việc trả lại cả tổng');
reset role;

select tests.authenticate_as(:'ad');
select is((select calls from public.ai_usage_today() where kind = 'pinyin'), 2, 'admin thấy lượt theo việc');
select is((select calls from public.ai_usage_today() where kind is null), 1, 'lượt cũ hiện là không rõ');
select is((select count(*) from public.ai_usage_today() where kind = 'course_lecture'), 0::bigint, 'việc đã trả lại hết không hiện');
select is(public.lecture_ask_today(), 0, 'chưa ai hỏi giảng viên');

select tests.authenticate_as(:'u');
select throws_ok($$select * from public.ai_usage_today()$$, '42501', 'forbidden', 'giáo viên không xem được');
select throws_ok($$select public.record_ai_call(gen_random_uuid(), 'pinyin')$$, '42501', null, 'authenticated không gọi record_ai_call');
select throws_ok($$select * from public.ai_usage_kinds$$, '42501', null, 'authenticated không đọc ai_usage_kinds');

select * from finish();
rollback;
