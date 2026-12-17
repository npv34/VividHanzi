begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

select tests.create_user('ad@x.vn', 'admin') as ad \gset
select tests.create_user('te@x.vn', 'teacher') as te \gset

select tests.authenticate_as(:'ad');
select lives_ok($$insert into public.tts_overrides (lang, text, say) values ('zh', '长', 'zhǎng')$$, 'admin sửa cách đọc');
select throws_ok($$insert into public.tts_overrides (lang, text, say) values ('zh', '行', ' ')$$, '23514', null, 'cách đọc không được trống');

select tests.authenticate_as(:'te');
select throws_ok($$insert into public.tts_overrides (lang, text, say) values ('zh', '行', 'háng')$$, '42501', null, 'giáo viên không sửa được');

select tests.authenticate_anon();
select results_eq($$select text, say from public.tts_overrides$$, $$values ('长'::text, 'zhǎng'::text)$$, 'ai cũng đọc được');
delete from public.tts_overrides;
select is((select count(*) from public.tts_overrides), 1::bigint, 'người ngoài không xoá được (RLS lọc hết)');

select * from finish();
rollback;
