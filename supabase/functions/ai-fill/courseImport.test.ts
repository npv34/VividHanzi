import { describe, expect, it } from 'vitest'
import { buildLessonRequest, buildOutlineRequest, parseCourseLessonRequest, parseCourseOutlineRequest, parseLessonReply, parseOutlineReply } from './courseImport'

const wrap = (content: string) => ({ choices: [{ message: { content } }] })
const reply = (o: unknown) => wrap(JSON.stringify(o))

describe('parseCourseOutlineRequest', () => {
  const ok = { kind: 'course_outline', digest: '[p1] abc', pageCount: 146 }
  it('accepts a valid body', () => {
    expect(parseCourseOutlineRequest(ok)).toEqual({ ok: true, kind: 'course_outline', digest: '[p1] abc', pageCount: 146 })
  })
  it.each([
    ['empty digest', { ...ok, digest: '' }],
    ['digest too long', { ...ok, digest: 'a'.repeat(40001) }],
    ['non-integer pageCount', { ...ok, pageCount: 1.5 }],
    ['string pageCount', { ...ok, pageCount: '5' }],
    ['pageCount 0', { ...ok, pageCount: 0 }],
    ['pageCount 2001', { ...ok, pageCount: 2001 }],
    ['null', null],
  ])('rejects %s', (_n, body) => {
    expect(parseCourseOutlineRequest(body)).toEqual({ ok: false, status: 400, error: 'bad_request' })
  })
  it('accepts the 40000 and 2000 limits', () => {
    expect(parseCourseOutlineRequest({ ...ok, digest: 'a'.repeat(40000), pageCount: 2000 }).ok).toBe(true)
  })
})

describe('buildOutlineRequest', () => {
  it('uses max_tokens 8000, json mode by default, digest and page count in the user message', () => {
    const r = buildOutlineRequest('[p1] hello', 146, 'm')
    expect(r.max_tokens).toBe(8000)
    expect(r.response_format).toEqual({ type: 'json_object' })
    const user = r.messages[1].content
    expect(user).toContain('[p1] hello')
    expect(user).toContain('146')
  })
  it('omits response_format with jsonMode false', () => {
    expect('response_format' in buildOutlineRequest('x', 1, 'm', { jsonMode: false })).toBe(false)
  })
})

describe('parseOutlineReply', () => {
  const good = {
    chapters: [{ title: '  Chào hỏi  ', lessons: [{ title: ' Bài 1 ', from: 3, to: 10 }, { title: 'Bài 2', from: 11, to: 146 }] }],
    skipped: [{ title: 'Lời nói đầu', from: 1, to: 2 }],
  }
  it('reads a valid reply and trims names', () => {
    expect(parseOutlineReply(reply(good), 146)).toEqual({
      chapters: [{ title: 'Chào hỏi', lessons: [{ title: 'Bài 1', from: 3, to: 10 }, { title: 'Bài 2', from: 11, to: 146 }] }],
      skipped: [{ title: 'Lời nói đầu', from: 1, to: 2 }],
    })
  })
  it('caps names at 200 characters', () => {
    const out = parseOutlineReply(reply({ chapters: [{ title: 'c'.repeat(300), lessons: [{ title: 'l'.repeat(300), from: 1, to: 2 }] }] }), 146)
    expect(out?.chapters[0].title).toHaveLength(200)
    expect(out?.chapters[0].lessons[0].title).toHaveLength(200)
  })
  it('drops broken lessons and chapters left empty', () => {
    const out = parseOutlineReply(
      reply({
        chapters: [
          {
            title: 'A',
            lessons: [
              { title: 'ok', from: 1, to: 5 },
              { title: 'zero', from: 0, to: 5 },
              { title: 'big', from: 1, to: 200 },
              { title: 'rev', from: 9, to: 3 },
              { title: 'frac', from: 1.5, to: 3 },
              { title: 'str', from: '1', to: 3 },
              { title: '   ', from: 1, to: 3 },
            ],
          },
          { title: 'B', lessons: [{ title: 'bad', from: 0, to: 1 }] },
        ],
      }),
      146,
    )
    expect(out).toEqual({ chapters: [{ title: 'A', lessons: [{ title: 'ok', from: 1, to: 5 }] }], skipped: [] })
  })
  it('returns null when no chapter survives', () => {
    expect(parseOutlineReply(reply({ chapters: [{ title: 'B', lessons: [{ title: 'x', from: 0, to: 1 }] }] }), 146)).toBeNull()
    expect(parseOutlineReply(reply({ chapters: [] }), 146)).toBeNull()
  })
  it('reads fenced JSON and rejects non-JSON', () => {
    expect(parseOutlineReply(wrap('```json\n' + JSON.stringify(good) + '\n```'), 146)?.chapters).toHaveLength(1)
    expect(parseOutlineReply(wrap('sorry, no'), 146)).toBeNull()
    expect(parseOutlineReply({}, 146)).toBeNull()
  })
})

describe('parseCourseLessonRequest', () => {
  const ok = { kind: 'course_lesson', text: '[p1] 你好', title: 'Bài 1', grammar: [{ slug: 'ba-sentence', title: 'Câu 把' }] }
  const bad = { ok: false, status: 400, error: 'bad_request' }
  it('accepts a valid body', () => {
    expect(parseCourseLessonRequest(ok)).toEqual({ ok: true, kind: 'course_lesson', text: ok.text, title: 'Bài 1', grammar: ok.grammar })
  })
  it.each([
    ['empty text', { ...ok, text: '  ' }],
    ['text plus grammar over 40000', { ...ok, text: 'a'.repeat(40000) }],
    ['grammar not an array', { ...ok, grammar: 'x' }],
    ['grammar entry without title', { ...ok, grammar: [{ slug: 'a' }] }],
    ['bad slug', { ...ok, grammar: [{ slug: 'Bad Slug', title: 't' }] }],
    ['null', null],
  ])('rejects %s', (_n, body) => {
    expect(parseCourseLessonRequest(body)).toEqual(bad)
  })
})

describe('buildLessonRequest', () => {
  it('uses max_tokens 8000 and puts text, title and every slug in the user message', () => {
    const r = buildLessonRequest({ text: '[p3] 你好', title: 'Bài 3', grammar: [{ slug: 'a-b', title: 'A' }, { slug: 'c', title: 'C' }] }, 'm')
    expect(r.max_tokens).toBe(8000)
    const user = r.messages[1].content
    for (const part of ['[p3] 你好', 'Bài 3', 'a-b', 'c']) expect(user).toContain(part)
  })
})

describe('parseLessonReply', () => {
  const allowed = new Set(['ba-sentence'])
  const full = {
    title: { vi: ' Chào hỏi ', en: 'Greetings' },
    dialogueTitle: '你好',
    vocabulary: [{ zh: '你', vi: 'bạn' }],
    dialogue: [{ speaker: 'A', zh: '你好', vi: 'Xin chào' }],
    sentences: [{ zh: '你好吗', vi: 'Bạn khoẻ không' }],
    grammar: ['ba-sentence', 'unknown'],
    grammarUnmatched: ['điểm lạ'],
    questions: [{ prompt: 'Ai chào?', options: ['A', 'B'], answer: 1 }],
    problems: [],
  }
  it('returns the cleaned fields and drops unknown slugs', () => {
    expect(parseLessonReply(reply(full), allowed)).toEqual({ ...full, title: { vi: 'Chào hỏi', en: 'Greetings' }, grammar: ['ba-sentence'] })
  })
  it.each([
    ['duplicate options', [' A', 'A ']],
    ['options differing only by case', ['A', 'a']],
    ['one option', ['A']],
  ])('drops a question with %s', (_n, options) => {
    expect(parseLessonReply(reply({ ...full, questions: [{ prompt: 'q', options, answer: 0 }] }), allowed)?.questions).toEqual([])
  })
  it('drops a question whose answer is out of range', () => {
    expect(parseLessonReply(reply({ ...full, questions: [{ prompt: 'q', options: ['A', 'B'], answer: 5 }] }), allowed)?.questions).toEqual([])
  })
  it('drops entries whose zh has no Han characters', () => {
    expect(parseLessonReply(reply({ ...full, vocabulary: [{ zh: 'hello', vi: 'x' }, { zh: '你', vi: 'bạn' }] }), allowed)?.vocabulary).toEqual([{ zh: '你', vi: 'bạn' }])
  })
  it('caps vocabulary at 80', () => {
    const vocabulary = Array.from({ length: 100 }, () => ({ zh: '你', vi: 'bạn' }))
    expect(parseLessonReply(reply({ ...full, vocabulary }), allowed)?.vocabulary).toHaveLength(80)
  })
  it('returns null when nothing is usable', () => {
    expect(parseLessonReply(reply({ title: { vi: '' }, vocabulary: [], dialogue: [], sentences: [] }), allowed)).toBeNull()
    expect(parseLessonReply(wrap('not json'), allowed)).toBeNull()
  })
  it('reads a reply wrapped in a json fence', () => {
    expect(parseLessonReply(wrap('```json\n' + JSON.stringify(full) + '\n```'), allowed)?.title.vi).toBe('Chào hỏi')
  })

describe('Korean textbooks', () => {
  const reply = (body: object) => ({ choices: [{ message: { content: JSON.stringify(body) } }] })
  it('outline and lesson asked in Korean terms; as before without a language', () => {
    const outline = parseCourseOutlineRequest({ digest: '[p1] 제1과', pageCount: 3, language: 'ko' })
    expect(outline).toMatchObject({ ok: true, language: 'ko' })
    expect(buildOutlineRequest('d', 3, 'm', {}, 'ko').messages[0].content).toContain('giáo trình tiếng Hàn')
    expect(buildOutlineRequest('d', 3, 'm').messages[0].content).toContain('giáo trình tiếng Trung')
    const lesson = parseCourseLessonRequest({ text: '[p1] 사과', title: 'Bài', grammar: [], language: 'ko' })
    expect(lesson).toMatchObject({ ok: true, language: 'ko' })
    const prompt = buildLessonRequest({ text: 't', title: 'B', grammar: [], language: 'ko' }, 'm').messages[0].content
    expect(prompt).toContain('bài học tiếng Hàn')
    // A grammar book has no word list: the AI picks the new words from the examples, and says so
    expect(prompt).toContain('Nếu bài không có bảng từ vựng')
    expect(prompt).toContain('5 đến 10 từ mới')
    expect(prompt).toContain('Sách không có bảng từ vựng cho bài này: từ mới do AI chọn từ câu ví dụ')
    // A scanned book comes as recognised text, in two readings
    expect(prompt).toContain('=== Chỉ chữ Hàn (nhận dạng lượt 2) ===')
    expect(prompt).not.toContain('giản thể')
    expect(buildLessonRequest({ text: 't', title: 'B', grammar: [] }, 'm').messages[0].content).toContain('bài học tiếng Trung')
    expect(parseCourseLessonRequest({ text: 't', title: 'B', grammar: [], language: 'ja' })).toMatchObject({ ok: false })
  })
  it('keeps the Hangul lines of a Korean lesson', () => {
    const body = reply({ title: { vi: 'Chào hỏi' }, dialogueTitle: '인사', vocabulary: [{ zh: '사과', vi: 'quả táo' }, { zh: '你好', vi: 'x' }], dialogue: [{ speaker: '민수', zh: '안녕하세요.', vi: 'Xin chào.' }], sentences: [{ zh: '사과를 먹어요.', vi: 'Ăn táo.' }], grammar: [], grammarUnmatched: [], questions: [], problems: [] })
    const lesson = parseLessonReply(body, new Set(), 'ko')!
    expect(lesson.vocabulary).toEqual([{ zh: '사과', vi: 'quả táo' }])
    expect(lesson.dialogue).toEqual([{ speaker: '민수', zh: '안녕하세요.', vi: 'Xin chào.' }])
    expect(lesson.sentences).toEqual([{ zh: '사과를 먹어요.', vi: 'Ăn táo.' }])
    expect(lesson.dialogueTitle).toBe('인사')
  })
})
})

describe('course_lesson in compose mode', () => {
  it('keeps compose only when it is true', () => {
    expect(parseCourseLessonRequest({ text: 't', title: 'B', grammar: [], compose: true })).toMatchObject({ ok: true, compose: true })
    expect(parseCourseLessonRequest({ text: 't', title: 'B', grammar: [], compose: 'yes' })).not.toHaveProperty('compose')
  })

  it('asks the AI to write the missing parts from what the lesson has, in Chinese and in Korean', () => {
    for (const language of ['zh', 'ko'] as const) {
      const r = buildLessonRequest({ text: 'Cần soạn: hội thoại', title: 'B', grammar: [], language, compose: true }, 'm')
      expect(r.messages[0].content).toContain('tự soạn')
      expect(r.messages[1].content).toContain('Những gì bài đã có:\nCần soạn: hội thoại')
    }
  })
})
