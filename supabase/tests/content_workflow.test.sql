begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

select tests.create_user('ta@x.vn', 'teacher') as ta \gset
select tests.create_user('tb@x.vn', 'teacher') as tb \gset
select tests.create_user('ad@x.vn', 'admin') as ad \gset

select tests.authenticate_as(:'ta');
select id as cid, updated_at as ts0 from public.create_content('topic_set', 'gia-dinh', '{"name":{"vi":"Gia đình"},"description":{"vi":"Từ về gia đình"}}') \gset
select is((select status from public.content where id = :'cid'), 'draft', 'tạo -> draft');
select is((select author_id from public.content where id = :'cid'), :'ta'::uuid, 'author = A');

-- B không lưu được nội dung của A; admin thì được
select tests.authenticate_as(:'tb');
select throws_ok(format($$select public.save_content(%L, '{"name":{"vi":"x"},"description":{"vi":"y"}}', '', false, %L)$$, :'cid', :'ts0'),
  '42501', 'forbidden', 'B lưu nội dung của A -> forbidden');
select tests.authenticate_as(:'ad');
select updated_at as ts1 from public.save_content(:'cid', '{"name":{"vi":"Gia đình 2"},"description":{"vi":"Mô tả"}}', '', false, :'ts0') \gset
select is((select updated_by from public.content where id = :'cid'), :'ad'::uuid, 'updated_by = admin');
select is((select author_id from public.content where id = :'cid'), :'ta'::uuid, 'author vẫn là A');
select tests.authenticate_as(:'ta');
select throws_ok(format($$select public.save_content(%L, '{"name":{"vi":"x"},"description":{"vi":"y"}}', '', false, %L)$$, :'cid', :'ts0'),
  'PT409', 'conflict', 'lưu với updated_at cũ -> conflict');

-- submit
select throws_ok(format($$select public.submit_content(%L, %L)$$, :'cid', :'ts1'),
  'PT422', 'source_not_confirmed', 'chưa xác nhận nguồn');
select updated_at as ts2 from public.save_content(:'cid', '{"name":{"vi":"Gia đình 2"},"description":{"vi":"Mô tả"}}', 'Giáo trình HSK', true, :'ts1') \gset
select throws_ok(format($$select public.submit_content(%L, %L)$$, :'cid', :'ts1'),
  'PT409', 'conflict', 'submit với updated_at cũ -> conflict');
select updated_at as ts3 from public.save_content(:'cid', '{"name":{},"description":{"vi":"Mô tả"}}', 'Giáo trình HSK', true, :'ts2') \gset
select throws_ok(format($$select public.submit_content(%L, %L)$$, :'cid', :'ts3'),
  'PT422', 'missing_vi', 'thiếu name.vi');
select updated_at as ts4 from public.save_content(:'cid', '{"name":{"vi":"Gia đình 3"},"description":{"vi":"Mô tả"}}', 'Giáo trình HSK', true, :'ts3') \gset
select updated_at as ts5 from public.submit_content(:'cid', :'ts4') \gset
select is((select status from public.content where id = :'cid'), 'in_review', 'submit -> in_review');

-- save khi in_review -> draft
select updated_at as ts6 from public.save_content(:'cid', '{"name":{"vi":"Gia đình 4"},"description":{"vi":"Mô tả"}}', 'Giáo trình HSK', true, :'ts5') \gset
select is((select status from public.content where id = :'cid'), 'draft', 'save khi in_review -> draft');
select throws_ok(format($$select public.submit_content(%L, %L)$$, :'cid', :'ts5'),
  'PT409', 'conflict', 'conflict sau save');
select updated_at as ts7 from public.submit_content(:'cid', :'ts6') \gset

-- admin
select tests.authenticate_as(:'ad');
select public.request_changes(:'cid', 'Cần sửa');
select is((select status from public.content where id = :'cid'), 'changes_requested', 'request_changes');
select is((select review_note from public.content where id = :'cid'), 'Cần sửa', 'review_note');
select throws_ok(format($$select public.request_changes(%L, 'again')$$, :'cid'),
  'PT422', 'invalid_status', 'request_changes khi không in_review');

-- teacher gửi lại từ changes_requested
select tests.authenticate_as(:'ta');
select updated_at as ts8 from public.content where id = :'cid' \gset
select updated_at as ts9 from public.submit_content(:'cid', :'ts8') \gset
select is((select review_note from public.content where id = :'cid'), null, 'submit xoá review_note');

select tests.authenticate_as(:'ad');
select public.publish_content(:'cid', :'ts9');
select updated_at as ts9p from public.content where id = :'cid' \gset
select is((select version from public.content_published where content_id = :'cid'), 1, 'version 1');
select is((select count(*) from public.content_revisions where content_id = :'cid'), 1::bigint, '1 revision');
select is((select status from public.content where id = :'cid'), 'published', 'status published');
select throws_ok(format($$select public.publish_content(%L, %L)$$, :'cid', :'ts9p'), 'PT422', 'invalid_status', 'publish khi đã published');

-- teacher sửa bản đã publish
select tests.authenticate_as(:'ta');
select updated_at as ts10 from public.content where id = :'cid' \gset
select updated_at as ts11 from public.save_content(:'cid', '{"name":{"vi":"Mới"},"description":{"vi":"Mô tả mới"}}', 'Giáo trình HSK', true, :'ts10') \gset
select is((select status from public.content where id = :'cid'), 'draft', 'sửa bản published -> draft');
select is((select data->'name'->>'vi' from public.content_published where content_id = :'cid'), 'Gia đình 4', 'published.data không đổi');

-- publish lần hai (từ draft)
select tests.authenticate_as(:'ad');
select public.publish_content(:'cid', :'ts11');
select is((select version from public.content_published where content_id = :'cid'), 2, 'version 2');
select updated_at as ts12 from public.content where id = :'cid' \gset
select throws_ok(format($$select public.restore_revision(%L, 99, %L)$$, :'cid', :'ts12'), 'PT422', 'invalid_status', 'restore phiên bản không tồn tại');
select public.restore_revision(:'cid', 1, :'ts12');
select is((select draft->'name'->>'vi' from public.content where id = :'cid'), 'Gia đình 4', 'restore chép data bản 1');
select is((select status from public.content where id = :'cid'), 'draft', 'restore -> draft');
select throws_ok(format($$select public.restore_revision(%L, 1, %L)$$, :'cid', :'ts12'), 'PT409', 'conflict', 'restore conflict (updated_at cũ)');

select public.unpublish_content(:'cid');
select is((select count(*) from public.content_published where content_id = :'cid'), 0::bigint, 'unpublish xoá dòng published');

-- xoá tài khoản tác giả không bị chặn bởi khoá ngoại
select tests.clear_authentication();
delete from auth.users where id = :'ta';
select is((select author_id from public.content where id = :'cid'), null::uuid, 'xoá tác giả -> author_id null');

select * from finish();
rollback;
