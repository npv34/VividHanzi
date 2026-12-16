begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

create temp table b as select '{
  "title":{"vi":"Khoá"},
  "chapters":[{"id":"c1","title":{"vi":"Chương"},"lessons":[{
    "id":"l1","title":{"vi":"Bài"},
    "sentences":[{"translation":{"vi":"câu"}}],
    "dialogue":{"title":{"translation":{"vi":"Hội thoại"}},"paragraphs":[{"sentences":[{"translation":{"vi":"a"}}]}]},
    "questions":[{"prompt":{"vi":"hỏi"},"options":[{"vi":"A"},{"vi":"B"}]}]
  }]}]}'::jsonb as d;

select lives_ok($$insert into public.content (kind, slug, draft) values ('course', 'khoa-1', '{}')$$, 'tạo được nội dung course');
select throws_ok($$insert into public.content (kind, slug, draft) values ('nope', 'x', '{}')$$, '23514', null, 'kind lạ vẫn bị chặn');

select is(public.content_missing_vi('course', (select d from b)), false, 'course đủ');
select is(public.content_missing_vi('course', (select d #- '{chapters,0,lessons,0,dialogue}' from b)), false, 'dialogue vắng');
select is(public.content_missing_vi('course', (select jsonb_set(d, '{chapters,0,lessons,0,dialogue}', 'null') from b)), false, 'dialogue null');
select is(public.content_missing_vi('course', (select d #- '{title,vi}' from b)), true, 'thiếu tên khoá');
select is(public.content_missing_vi('course', (select d #- '{chapters,0,title,vi}' from b)), true, 'thiếu tên chương');
select is(public.content_missing_vi('course', (select d #- '{chapters,0,lessons,0,title,vi}' from b)), true, 'thiếu tên bài');
select is(public.content_missing_vi('course', (select jsonb_set(d, '{chapters,0,lessons,0,sentences,0,translation,vi}', '" "') from b)), true, 'câu mẫu thiếu dịch');
select is(public.content_missing_vi('course', (select d #- '{chapters,0,lessons,0,questions,0,prompt,vi}' from b)), true, 'câu hỏi thiếu prompt');
select is(public.content_missing_vi('course', (select d #- '{chapters,0,lessons,0,questions,0,options,1,vi}' from b)), true, 'một phương án thiếu vi');
select is(public.content_missing_vi('course', (select d #- '{chapters,0,lessons,0,dialogue,title,translation,vi}' from b)), true, 'hội thoại thiếu tên');

select is(public.content_missing_vi('course', (select jsonb_set(d, '{chapters,0,lessons,0}', '{"id":"l2","title":{"vi":"Giảng"},"words":[],"lecture":[{"type":"say","text":{"vi":"Lời"},"examples":[]},{"type":"ask","question":{"prompt":{"vi":"hỏi"},"options":[{"vi":"A"},{"vi":"B"}],"answer":0}}]}') from b)), false, 'bài chỉ có bài giảng');
select is(public.content_missing_vi('course', (select jsonb_set(d, '{chapters,0,lessons,0,lecture}', '[{"type":"say","text":{"vi":" "},"examples":[]}]') from b)), true, 'say thiếu vi');
select is(public.content_missing_vi('course', (select jsonb_set(d, '{chapters,0,lessons,0,lecture}', '[{"type":"ask","question":{"prompt":{"vi":""},"options":[{"vi":"A"},{"vi":"B"}],"answer":0}}]') from b)), true, 'ask thiếu đề');
select is(public.content_missing_vi('course', (select jsonb_set(d, '{chapters,0,lessons,0,lecture}', '[{"type":"ask","question":{"prompt":{"vi":"h"},"options":[{"vi":"A"},{"vi":""}],"answer":0}}]') from b)), true, 'ask thiếu phương án');
select is(public.content_missing_vi('course', (select d #- '{chapters,0,lessons,0,dialogue,paragraphs,0,sentences,0,translation,vi}' from b)), true, 'hội thoại thiếu dịch câu');
select is(public.content_missing_vi('course', (select jsonb_set(d, '{chapters,0}', '5') from b)), true, 'chương sai kiểu');
select is(public.content_missing_vi('course', (select jsonb_set(d, '{chapters,0,lessons,0,sentences}', '[3]') from b)), true, 'câu sai kiểu');
select is(public.content_missing_vi('course', (select jsonb_set(d, '{chapters}', '"x"') from b)), false, 'chapters không phải mảng');

-- kind cũ không đổi
select is(public.content_missing_vi('topic_set', '{"name":{"vi":"a"},"description":{"vi":"b"}}'), false, 'topic_set đủ');
select is(public.content_missing_vi('topic_set', '{"name":{"vi":"a"}}'), true, 'topic_set thiếu');
select is(public.content_missing_vi('grammar', '{"title":{"vi":"t"},"explanation":{"vi":"e"},"examples":[{"translation":{}}]}'), true, 'grammar thiếu');
select is(public.content_missing_vi('reading', '{"title":{"translation":{"vi":"T"}},"paragraphs":[{"sentences":[{"translation":{"vi":"a"}}]}]}'), false, 'reading đủ');
select is(public.content_missing_vi('reading', '{"title":{"translation":{}}}'), true, 'reading thiếu');
select is(public.content_missing_vi('other', '{}'), false, 'kind lạ');

select * from finish();
rollback;
