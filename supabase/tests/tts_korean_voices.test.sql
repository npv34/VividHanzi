begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

select tests.create_user('ad@x.vn', 'admin') as ad \gset

select has_column('public', 'tts_public', 'voice_ko', 'học viên thấy giọng tiếng Hàn');
select has_column('public', 'tts_public', 'voice_ko_dialogue_male', 'và giọng hội thoại tiếng Hàn');

select tests.authenticate_as(:'ad');
select (select version from public.tts_settings) as before \gset
update public.tts_settings set voice_ko = 'ko-KR-SunHiNeural';
select is((select version from public.tts_settings), :before + 1, 'đổi giọng tiếng Hàn làm tăng version');
select lives_ok($$insert into public.tts_overrides (lang, text, say) values ('ko', '사과', '사과')$$, 'sửa được cách đọc tiếng Hàn');

select tests.authenticate_anon();
select is((select voice_ko from public.tts_public), 'ko-KR-SunHiNeural', 'ai cũng đọc được giọng tiếng Hàn');

select * from finish();
rollback;
