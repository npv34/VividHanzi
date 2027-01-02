import { describe, expect, it } from 'vitest'
import { IMPORT_MAX_TOKENS } from './courseImport'
import { buildContentReviewRequest, parseContentReviewRequest, parseReviewReply, type ReviewUnit } from './contentReview'

const wrap = (content: string) => ({ choices: [{ message: { content } }] })
const reply = (o: unknown) => wrap(JSON.stringify(o))
const unit = (id: string, content = 'nội dung'): ReviewUnit => ({ id, kind: 'reading', content })

describe('parseContentReviewRequest', () => {
  it('accepts 1 to 10 units of every kind', () => {
    const kinds = ['grammar', 'topic_set', 'reading', 'lesson', 'course'] as const
    expect(parseContentReviewRequest({ units: kinds.map((kind, i) => ({ id: `u${i}`, kind, content: 'x' })) })).toMatchObject({ ok: true, kind: 'content_review' })
    expect(parseContentReviewRequest({ units: Array.from({ length: 10 }, (_, i) => unit(`u${i}`, 'x')) }).ok).toBe(true)
  })

  it('rejects what is out of bounds', () => {
    const bads: unknown[] = [
      null,
      { units: [] },
      { units: Array.from({ length: 11 }, (_, i) => unit(`u${i}`)) },
      { units: [{ ...unit('a'), kind: 'video' }] },
      { units: [unit('')] },
      { units: [unit('x'.repeat(101))] },
      { units: [unit('a'), unit('a')] },
      { units: [unit('a', 'x'.repeat(6001))] },
      { units: [{ ...unit('a'), content: 5 }] },
      { units: [unit('a', 'x'.repeat(6000)), unit('b', 'x'.repeat(6000)), unit('c')] },
    ]
    for (const b of bads) expect(parseContentReviewRequest(b)).toEqual({ ok: false, status: 400, error: 'bad_request' })
  })
})

describe('a whole course in short', () => {
  const flow = (length: number) => ({ units: [{ id: 'f', kind: 'course_flow', content: 'x'.repeat(length) }] })
  it('may take a whole call, no more', () => {
    expect(parseContentReviewRequest(flow(12000)).ok).toBe(true)
    expect(parseContentReviewRequest(flow(12001)).ok).toBe(false)
  })
  it('both prompts compare the lessons, and no longer let a misspelling pass', () => {
    for (const language of [undefined, 'ko'] as const) {
      const prompt = buildContentReviewRequest([{ ...unit('a'), ...(language && { language }) }], 'm').messages[0]!.content
      for (const part of ['"course_flow"', 'lựa chọn khác cũng đúng', 'đọc giống nhau', 'đã ăn', 'Chính tả']) expect(prompt).toContain(part)
      expect(prompt).not.toContain('Lỗi chính tả nhỏ')
    }
  })
})

describe('buildContentReviewRequest', () => {
  it('names every kind, sends the units as JSON and uses the import token budget', () => {
    const units = [unit('abc')]
    const r = buildContentReviewRequest(units, 'm', { jsonMode: true })
    for (const k of ['grammar', 'topic_set', 'reading', 'lesson', 'course']) expect(r.messages[0]!.content).toContain(`"${k}"`)
    expect(r.messages[1]!.content).toBe(JSON.stringify({ units }))
    expect(r.max_tokens).toBe(IMPORT_MAX_TOKENS)
    expect('response_format' in buildContentReviewRequest(units, 'm', { jsonMode: false })).toBe(false)
  })
})

it('tells AI that the pinyin of a grammar note is toneless on purpose', () => {
  expect(buildContentReviewRequest([unit('a')], 'm').messages[0]!.content).toContain('không báo thiếu dấu thanh')
})

it('tells AI how readings and lessons write pinyin', () => {
  expect(buildContentReviewRequest([unit('a')], 'm').messages[0]!.content).toContain('"nǎ r" cho 哪儿')
  expect(buildContentReviewRequest([unit('a')], 'm').messages[0]!.content).toContain('chỉ gồm lỗi')
})

it('asks AI to check the theory, the examples and the quizzes of a lecture', () => {
  const prompt = buildContentReviewRequest([unit('a')], 'm').messages[0]!.content
  const lessonLine = prompt.split('\n').find((line) => line.startsWith('- "lesson"'))!
  for (const part of ['"lecture"', 'lý thuyết', 'ví dụ', 'câu đố', 'hiểu nhầm']) expect(lessonLine).toContain(part)
})

describe('parseReviewReply', () => {
  it('keeps asked ids only, clears issues of ok units, caps issues at 10, leaves out missing units', () => {
    const body = reply({
      results: [
        { id: 'a', ok: true, issues: ['x'] },
        { id: 'zz', ok: true, issues: [] },
        { id: 'b', ok: false, issues: ['', ...Array.from({ length: 12 }, (_, i) => `Sai ${i + 1}`)] },
        { id: 'a', ok: false, issues: ['trùng'] },
      ],
    })
    expect(parseReviewReply(body, new Set(['a', 'b', 'c']))).toEqual([
      { id: 'a', ok: true, issues: [] },
      { id: 'b', ok: false, issues: Array.from({ length: 10 }, (_, i) => `Sai ${i + 1}`) },
    ])
  })

  it('cuts a long issue and skips entries without a boolean ok', () => {
    const result = parseReviewReply(reply({ results: [{ id: 'a', ok: false, issues: ['y'.repeat(400)] }, { id: 'b', ok: 'yes', issues: [] }] }), new Set(['a', 'b']))
    expect(result).toEqual([{ id: 'a', ok: false, issues: ['y'.repeat(300)] }])
  })

  it('returns null for an unreadable reply or no usable entry', () => {
    expect(parseReviewReply(wrap('not json'), new Set(['a']))).toBeNull()
    expect(parseReviewReply(reply({ results: [{ id: 'q', ok: true, issues: [] }] }), new Set(['a']))).toBeNull()
    expect(parseReviewReply(reply({ nope: 1 }), new Set(['a']))).toBeNull()
  })

describe('Korean review', () => {
  const unit = (id: string, language?: 'ko') => ({ id, kind: 'lesson', content: '{}', ...(language && { language }) })
  it('reviews Korean units with the Korean prompt, Chinese ones as before', () => {
    const ko = parseContentReviewRequest({ units: [unit('a', 'ko')] })
    expect(ko).toMatchObject({ ok: true })
    const koPrompt = buildContentReviewRequest((ko as { units: never }).units, 'm').messages[0].content
    expect(koPrompt).toContain('giáo trình tiếng Hàn')
    expect(koPrompt).not.toContain('pinyin')
    const zh = parseContentReviewRequest({ units: [unit('a')] })
    expect(buildContentReviewRequest((zh as { units: never }).units, 'm').messages[0].content).toContain('giáo trình tiếng Trung')
  })
  it('refuses a call mixing languages, or an unknown one', () => {
    expect(parseContentReviewRequest({ units: [unit('a', 'ko'), unit('b')] })).toMatchObject({ ok: false })
    expect(parseContentReviewRequest({ units: [{ ...unit('a'), language: 'ja' }] })).toMatchObject({ ok: false })
  })
})
})
