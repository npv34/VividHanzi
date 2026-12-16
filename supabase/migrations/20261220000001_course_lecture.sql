-- Course: bài giảng (lecture) cũng phải có tiếng Việt: say.text.vi, ask.question.prompt.vi và ask.question.options[*].vi.
-- Hàm không đòi bài có từ mới.

create or replace function public.content_missing_vi(p_kind text, p_data jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'topic_set' then
      not (public.content_vi_ok(p_data #> '{name,vi}')
           and public.content_vi_ok(p_data #> '{description,vi}'))
    when 'grammar' then
      not (public.content_vi_ok(p_data #> '{title,vi}')
           and public.content_vi_ok(p_data #> '{explanation,vi}'))
      or exists (
        select 1
        from jsonb_array_elements(
          case when jsonb_typeof(p_data -> 'examples') = 'array'
               then p_data -> 'examples' else '[]'::jsonb end) e
        where jsonb_typeof(e) <> 'object'
           or (not (e ? 'tatoebaId') and not public.content_vi_ok(e #> '{translation,vi}')))
    when 'reading' then
      not public.content_vi_ok(p_data #> '{title,translation,vi}')
      or exists (
        select 1
        from jsonb_array_elements(
          case when jsonb_typeof(p_data -> 'paragraphs') = 'array'
               then p_data -> 'paragraphs' else '[]'::jsonb end) p,
        jsonb_array_elements(
          case when jsonb_typeof(p -> 'sentences') = 'array'
               then p -> 'sentences' else '[]'::jsonb end) s
        where not public.content_vi_ok(s #> '{translation,vi}'))
    when 'course' then
      not public.content_vi_ok(p_data #> '{title,vi}')
      or exists (
        select 1
        from jsonb_array_elements(
          case when jsonb_typeof(p_data -> 'chapters') = 'array'
               then p_data -> 'chapters' else '[]'::jsonb end) c
        where jsonb_typeof(c) <> 'object'
           or not public.content_vi_ok(c #> '{title,vi}')
           or exists (
            select 1
            from jsonb_array_elements(
              case when jsonb_typeof(c -> 'lessons') = 'array'
                   then c -> 'lessons' else '[]'::jsonb end) l
            where jsonb_typeof(l) <> 'object'
               or not public.content_vi_ok(l #> '{title,vi}')
               or exists (
                select 1
                from jsonb_array_elements(
                  case when jsonb_typeof(l -> 'sentences') = 'array'
                       then l -> 'sentences' else '[]'::jsonb end) s
                where not public.content_vi_ok(s #> '{translation,vi}'))
               or exists (
                select 1
                from jsonb_array_elements(
                  case when jsonb_typeof(l -> 'questions') = 'array'
                       then l -> 'questions' else '[]'::jsonb end) q
                where not public.content_vi_ok(q #> '{prompt,vi}')
                   or exists (
                    select 1
                    from jsonb_array_elements(
                      case when jsonb_typeof(q -> 'options') = 'array'
                           then q -> 'options' else '[]'::jsonb end) o
                    where not public.content_vi_ok(o -> 'vi')))
               or exists (
                select 1
                from jsonb_array_elements(
                  case when jsonb_typeof(l -> 'lecture') = 'array'
                       then l -> 'lecture' else '[]'::jsonb end) b
                where jsonb_typeof(b) <> 'object'
                   or (b ->> 'type' = 'say' and not public.content_vi_ok(b #> '{text,vi}'))
                   or (b ->> 'type' = 'ask'
                       and (not public.content_vi_ok(b #> '{question,prompt,vi}')
                            or exists (
                              select 1
                              from jsonb_array_elements(
                                case when jsonb_typeof(b #> '{question,options}') = 'array'
                                     then b #> '{question,options}' else '[]'::jsonb end) bo
                              where not public.content_vi_ok(bo -> 'vi')))))
               or (jsonb_typeof(l -> 'dialogue') = 'object'
                   and (not public.content_vi_ok(l #> '{dialogue,title,translation,vi}')
                        or exists (
                          select 1
                          from jsonb_array_elements(
                            case when jsonb_typeof(l #> '{dialogue,paragraphs}') = 'array'
                                 then l #> '{dialogue,paragraphs}' else '[]'::jsonb end) p,
                          jsonb_array_elements(
                            case when jsonb_typeof(p -> 'sentences') = 'array'
                                 then p -> 'sentences' else '[]'::jsonb end) ds
                          where not public.content_vi_ok(ds #> '{translation,vi}'))))))
    else false
  end;
$$;
