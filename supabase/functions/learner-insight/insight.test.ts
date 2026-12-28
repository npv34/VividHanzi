import { describe, expect, it } from 'vitest'
import { MAX_WEEKLY_ATTEMPTS, buildInsightRequest, isOverWeeklyLimit, isPeekRequest, parseInsightReply, parseInsightSummary, weekOf, type InsightSummary } from './insight.ts'

const example = {
  language: 'vi',
  studied: 'zh',
  daysActive: 4,
  answers: 86,
  skills: [{ skill: 'tones', accuracy: 0.55, answers: 40 }],
  weakWords: [{ hanzi: '好', pinyin: 'hǎo', meaning: 'tốt', wrong: 5 }],
  writingMistakes: ['学', '师'],
  course: { title: 'Tiếng Trung sơ cấp 1', done: 3, total: 12, next: 'Bài 4 · Gia đình' },
  actions: ['quick_review', 'difficult', 'writing_mistakes', 'next_lesson'],
}

const summaryOf = (body: unknown): InsightSummary => {
  const parsed = parseInsightSummary(body)
  if (!parsed.ok) throw new Error('rejected')
  return parsed.summary
}

describe('parseInsightSummary', () => {
  it('reads the language studied: Chinese when an older app does not send it, and nothing else', () => {
    const { studied: _studied, ...older } = example
    expect(summaryOf(older).studied).toBe('zh')
    expect(summaryOf({ ...example, studied: 'ko' }).studied).toBe('ko')
    expect(parseInsightSummary({ ...example, studied: 'ja' }).ok).toBe(false)
  })
  it('writes the note about that language only', () => {
    const korean = buildInsightRequest(summaryOf({ ...example, studied: 'ko' }), 'm', { jsonMode: true })
    expect(korean.messages[0]!.content).toContain('giáo viên tiếng Hàn')
    expect(korean.messages[0]!.content).not.toContain('tiếng Trung')
    expect(korean.messages[1]!.content).not.toContain('studied')
    expect(buildInsightRequest(summaryOf({ ...example, language: 'en' }), 'm', { jsonMode: true }).messages[0]!.content).toContain('Chinese teacher')
  })
  it("accepts the spec's example", () => {
    expect(summaryOf(example)).toEqual(example)
  })
  it('accepts a summary without a course', () => {
    const { course: _course, ...rest } = example
    expect(parseInsightSummary(rest).ok).toBe(true)
  })
  it.each([
    ['11 weak words', { ...example, weakWords: Array.from({ length: 11 }, () => example.weakWords[0]) }],
    ['language fr', { ...example, language: 'fr' }],
    ['daysActive 8', { ...example, daysActive: 8 }],
    ['an unknown action', { ...example, actions: ['quick_review', 'chat'] }],
    ['empty actions', { ...example, actions: [] }],
    ['a fractional answers', { ...example, answers: 1.5 }],
    ['an accuracy over 1', { ...example, skills: [{ skill: 'tones', accuracy: 1.2, answers: 4 }] }],
    ['an unknown skill', { ...example, skills: [{ skill: 'writing', accuracy: 0.5, answers: 4 }] }],
    ['a long writing mistake', { ...example, writingMistakes: ['学学学学学学学学学'] }],
    ['a long course title', { ...example, course: { ...example.course, title: 'x'.repeat(121) } }],
    ['null', null],
  ])('rejects %s', (_name, body) => {
    expect(parseInsightSummary(body).ok).toBe(false)
  })
})

describe('isPeekRequest', () => {
  it('is true only for peek: true', () => {
    expect(isPeekRequest({ peek: true })).toBe(true)
    expect(isPeekRequest({ peek: 'true' })).toBe(false)
    expect(isPeekRequest({})).toBe(false)
    expect(isPeekRequest(example)).toBe(false)
    expect(isPeekRequest(null)).toBe(false)
  })
})

describe('buildInsightRequest', () => {
  const r = buildInsightRequest(summaryOf(example), 'deepseek-chat', { jsonMode: true })
  const all = r.messages.map((m) => m.content).join('\n')
  it('sends the numbers', () => {
    expect(r.model).toBe('deepseek-chat')
    for (const n of ['86', '0.55', '40', '好', '学']) expect(all).toContain(n)
    expect(r.response_format).toEqual({ type: 'json_object' })
  })
  it('says skill accuracy is all-time and the answers are the last 7 days', () => {
    expect(all).toMatch(/từ trước tới nay/)
    expect(all).toMatch(/7 ngày qua/)
    const en = buildInsightRequest({ ...summaryOf(example), language: 'en' }, 'm', { jsonMode: true })
    const enAll = en.messages.map((m) => m.content).join('\n')
    expect(enAll).toMatch(/all-time/i)
    expect(enAll).toMatch(/last 7 days/i)
  })
  it('lists exactly the allowed codes', () => {
    const two = buildInsightRequest({ ...summaryOf(example), actions: ['difficult', 'next_lesson'] }, 'm', { jsonMode: true })
    const text = two.messages.map((m) => m.content).join('\n')
    expect(text).toContain('difficult')
    expect(text).toContain('next_lesson')
    expect(text).not.toContain('quick_review')
    expect(text).not.toContain('writing_mistakes')
  })
  it('asks for a note that fits the card in both languages', () => {
    expect(all).toContain('dưới 200 ký tự')
    const en = buildInsightRequest({ ...summaryOf(example), language: 'en' }, 'm', { jsonMode: true })
    expect(en.messages.map((m) => m.content).join('\n')).toContain('under 200 characters')
  })
  it('says what each code does, and prefers the mistakes when there are any', () => {
    expect(all).toContain('difficult (ôn các từ hay sai)')
    expect(all).toContain('Ưu tiên: difficult, writing_mistakes.')
    const none = buildInsightRequest({ ...summaryOf(example), actions: ['quick_review'] }, 'm', { jsonMode: true })
    expect(none.messages[0]!.content).not.toContain('Ưu tiên')
  })
  it('contains no user or email key', () => {
    expect(all).not.toMatch(/"(user|user_id|userId|email|name)"/)
  })
  it('omits response_format without JSON mode', () => {
    expect('response_format' in buildInsightRequest(summaryOf(example), 'm', { jsonMode: false })).toBe(false)
  })
})

describe('parseInsightReply', () => {
  const reply = (content: unknown) => ({ choices: [{ message: { content } }] })
  const allowed = ['quick_review', 'difficult'] as const
  it('parses a fenced JSON reply', () => {
    const json = JSON.stringify({ text: ' Tuần này bạn học tốt. ', actions: ['difficult'] })
    expect(parseInsightReply(reply('Đây:\n```json\n' + json + '\n```'), allowed)).toEqual({ text: 'Tuần này bạn học tốt.', actions: ['difficult'] })
  })
  it('drops an unknown code and cuts to 2', () => {
    const c = JSON.stringify({ text: 'ok', actions: ['next_lesson', 'difficult', 'quick_review', 'difficult'] })
    expect(parseInsightReply(reply(c), allowed)?.actions).toEqual(['difficult', 'quick_review'])
    const three = JSON.stringify({ text: 'ok', actions: ['quick_review', 'difficult', 'writing_mistakes'] })
    expect(parseInsightReply(reply(three), ['quick_review', 'difficult', 'writing_mistakes'])?.actions).toEqual(['quick_review', 'difficult'])
  })
  it('gives null for an empty text or garbage', () => {
    expect(parseInsightReply(reply(JSON.stringify({ text: '  ', actions: [] })), allowed)).toBeNull()
    expect(parseInsightReply(reply(JSON.stringify({ text: 'x'.repeat(600) })), allowed)).toEqual({ text: 'x'.repeat(600), actions: [] })
    expect(parseInsightReply(reply('không có json'), allowed)).toBeNull()
    expect(parseInsightReply(null, allowed)).toBeNull()
  })
})

describe('a reply over the limit', () => {
  it('is cut at its last whole sentence', () => {
    const content = JSON.stringify({ text: `Ôn từ khó. ${'x'.repeat(600)}`, actions: ['difficult'] })
    expect(parseInsightReply({ choices: [{ message: { content } }] }, ['difficult'])).toEqual({ text: 'Ôn từ khó.', actions: ['difficult'] })
  })
})

describe('weekOf', () => {
  it('is the Monday in Asia/Ho_Chi_Minh', () => {
    expect(weekOf(new Date('2026-12-13T17:30:00Z'))).toBe('2026-12-14')
    expect(weekOf(new Date('2026-12-13T16:30:00Z'))).toBe('2026-12-07')
    expect(weekOf(new Date('2026-12-20T16:59:00Z'))).toBe('2026-12-14')
    expect(weekOf(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-28')
  })
})

describe('isOverWeeklyLimit', () => {
  it('allows three attempts a week, then refuses', () => {
    expect(MAX_WEEKLY_ATTEMPTS).toBe(3)
    expect([1, 2, 3, 4, 10].map(isOverWeeklyLimit)).toEqual([false, false, false, true, true])
  })

describe('learners of Korean', () => {
  it('writes as a teacher of Korean, about Korean only', () => {
    for (const language of ['vi', 'en'] as const) {
      const system = buildInsightRequest({ ...summaryOf(example), language, studied: 'ko' }, 'm', { jsonMode: true }).messages[0]!.content
      expect(system).toMatch(language === 'vi' ? /giáo viên tiếng Hàn/ : /Korean teacher/)
      expect(system).toMatch(language === 'vi' ? /không nói tới ngôn ngữ khác/ : /do not speak of another language/)
    }
  })
})
})
