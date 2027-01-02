import { describe, expect, it, vi } from 'vitest'
import type { CourseContent } from '../../../src/features/content/course.ts'
import { CALL_MAX_CHARS, type ReviewResult, type ReviewUnit } from '../../../supabase/functions/ai-fill/contentReview.ts'
import type { ContentRow } from '../content/contentApi.ts'
import { text } from '../text.ts'
import { lessonOfIssue, planCourseCheck, checksOf, packCalls, planRow, runContentReview, sendBackNote, verdict, type RowPlan } from './contentReview.ts'

const row = (id: string, kind: ContentRow['kind'], draft: unknown, updatedAt = 't1'): ContentRow => ({
  id, kind, slug: id, draft, status: 'in_review', reviewNote: null, source: '', sourceConfirmed: true, authorId: null, updatedBy: null, createdAt: 't0', updatedAt,
})
const vi_ = (s: string) => ({ vi: s })
const lesson = (id: string, title: string, sentences = 0, len = 10) => ({
  id, title: vi_(title), words: ['word:你好'], grammar: [], dialogue: null, questions: [],
  sentences: Array.from({ length: sentences }, () => ({ words: [{ text: '我', pinyin: 'wǒ' }], translation: vi_('x'.repeat(len)) })),
})
const course = (lessons: unknown[]) => row('c1', 'course', { title: vi_('K'), description: vi_(''), level: null, chapters: [{ id: 'ch', title: vi_('C'), lessons }] })
const sent = (len: number) => ({ words: [{ text: '我', pinyin: 'wǒ' }], translation: vi_('x'.repeat(len)) })
const unit = (id: string, len = 10): ReviewUnit => ({ id, kind: 'grammar', content: 'x'.repeat(len) })
const plan = (rowId: string, n: number, tooLong: string[] = [], where = ''): RowPlan => ({
  rowId, tooLong, units: Array.from({ length: n }, (_, i) => ({ ...unit(`${rowId}#${i}`), where: n === 1 ? '' : where || `P${i}` })),
})
const ok = (id: string): ReviewResult => ({ id, ok: true, issues: [] })

describe('planCourseCheck', () => {
  const parsed = (lessons: unknown[]) => course(lessons).draft as CourseContent
  const say = (text: string) => ({ type: 'say', text: vi_(text), examples: [] })

  it('reads each lesson, then all of them in short, within one call however many they are', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ ...lesson(`l${i}`, `Bài "${i}"`, 1), lecture: Array.from({ length: 10 }, () => say('Giảng "điều" này. '.repeat(20))) }))
    const { units } = planCourseCheck('c1', parsed(many))
    const flow = units.at(-1)!
    expect(flow.kind).toBe('course_flow')
    expect(flow.content.length).toBeLessThanOrEqual(CALL_MAX_CHARS)
    const { lessons } = JSON.parse(flow.content) as { lessons: { no: number; title: string; words: string }[] }
    expect(lessons).toHaveLength(60)
    expect(lessons[59]).toMatchObject({ no: 60, title: 'Bài "59"', words: '你好' })
    expect(new Set(units.slice(0, -1).map((u) => u.lessonId)).size).toBe(60)
    expect(packCalls([{ units }]).every((call) => call.reduce((sum, u) => sum + u.content.length, 0) <= CALL_MAX_CHARS)).toBe(true)
  })
  it('names a part by its place in the lesson, and has nothing to compare with one lesson only', () => {
    const { units } = planCourseCheck('c1', parsed([{ ...lesson('a', 'Chào', 1), lecture: Array.from({ length: 12 }, () => say('y'.repeat(600))) }]))
    expect(units[0]!.where).toBe('')
    expect(units[1]!.where).toMatch(/^Bài giảng · Khối 1/)
    expect(units.some((u) => u.kind === 'course_flow')).toBe(false)
  })
  it('puts a remark on the whole course at the lesson it names', () => {
    const c = parsed([lesson('a', 'A'), lesson('b', 'B')])
    const flow = { kind: 'course_flow', lessonId: 'a' } as const
    expect(lessonOfIssue('Bài 2: trùng', flow, c)).toBe('b')
    expect(lessonOfIssue('Bài 9: không có', flow, c)).toBe('a')
    expect(lessonOfIssue('Bài 2 sai', { kind: 'lesson', lessonId: 'a' }, c)).toBe('a')
  })
})

describe('planRow', () => {
  it('sends a Korean lesson its vocabulary to review', () => {
    const korean = row('k1', 'course', { title: vi_('K'), description: vi_(''), level: null, language: 'ko', chapters: [{ id: 'ch', title: vi_('C'), lessons: [{ id: 'a', title: vi_('Chào'), words: [], vocab: [{ text: '사과', meaning: vi_('quả táo') }], grammar: [], dialogue: null, questions: [], sentences: [] }] }] })
    expect(planRow(korean).units.some((u) => u.content.includes('"vocab":[{"word":"사과","meaning":"quả táo"}]'))).toBe(true)
  })

  it('reviews Korean courses, each unit marked Korean, and never packs two languages in one call', () => {
    const korean = course([lesson('a', 'Chào', 1)])
    const ko = planRow({ ...korean, id: 'k1', draft: { ...(korean.draft as object), language: 'ko' } })
    expect(ko.units.length).toBeGreaterThan(0)
    expect(ko.units.every((u) => u.language === 'ko')).toBe(true)
    const zh = planRow(course([lesson('b', 'Ăn', 1)]))
    expect(zh.units.every((u) => !('language' in u))).toBe(true)
    const calls = packCalls([zh, ko])
    expect(calls.every((call) => new Set(call.map((u) => u.language ?? 'zh')).size === 1)).toBe(true)
  })

  it('gives a course one unit for its own texts and one per lesson, named by title or Bài n', () => {
    const p = planRow(course([lesson('a', 'Chào'), lesson('b', '  '), lesson('c', 'Ăn')]))
    expect(p.units.map((u) => [u.id, u.kind, u.where])).toEqual([['c1#0', 'course', text.aiReview.courseInfo], ['c1#1', 'lesson', 'Chào'], ['c1#2', 'lesson', 'Bài 2'], ['c1#3', 'lesson', 'Ăn']])
    expect(JSON.parse(p.units[0]!.content)).toEqual({ title: 'K', description: '', chapters: [{ title: 'C', lessons: ['Chào', '  ', 'Ăn'] }] })
    expect(p.tooLong).toEqual([])
  })

  it('does not send a lesson over the cap and says so', () => {
    const p = planRow(course([lesson('a', 'Chào'), lesson('b', 'Dài', 1, 7000)]))
    expect(p.units.map((u) => u.where)).toEqual([text.aiReview.courseInfo, 'Chào'])
    expect(p.tooLong).toEqual([text.aiReview.tooLong('Dài')])
  })

  it('gives a one-unit row no where', () => {
    expect(planRow(row('g1', 'grammar', { word: '是' })).units[0]!.where).toBe('')
  })

  const word = (t: string, pinyin: string, meaning?: string) => ({ text: t, pinyin, ...(meaning && { meaning: vi_(meaning) }) })
  const dialogue = (len: number) => ({
    title: { words: [word('问好', 'wèn hǎo')], translation: vi_('Chào hỏi') }, level: null, tags: [],
    paragraphs: [{ speaker: { words: [word('王老师', 'Wáng lǎoshī')], translation: vi_('Thầy Vương') }, sentences: [sent(len)] }],
    questions: [{ words: [word('谁?', 'shéi')], translation: vi_('Ai?') }], vocabulary: [word('老师', 'lǎoshī', 'giáo viên')],
  })

  it('sends the blank, the word meanings and every part of the dialogue of a lesson', () => {
    const sentences = [{ words: [word('我', 'wǒ', 'tôi'), word('吃', 'chī')], translation: vi_('Tôi ăn'), blank: 1 }]
    const p = planRow(course([{ ...lesson('a', 'Chào'), sentences, dialogue: dialogue(5) }]))
    expect(JSON.parse(p.units[1]!.content)).toMatchObject({
      sentences: [{ zh: '我吃', pinyin: 'wǒ chī', vi: 'Tôi ăn', words: [{ zh: '我', vi: 'tôi' }], blank: '吃' }],
      dialogue: {
        title: { zh: '问好', vi: 'Chào hỏi' },
        paragraphs: [{ speaker: { zh: '王老师', vi: 'Thầy Vương' }, sentences: [{ zh: '我' }] }],
        questions: [{ zh: '谁?', vi: 'Ai?' }],
        vocabulary: [{ zh: '老师', pinyin: 'lǎoshī', vi: 'giáo viên' }],
      },
    })
  })

  it('splits the dialogue off a lesson that is over the cap as a whole', () => {
    const p = planRow(course([{ ...lesson('a', 'Chào', 1, 3500), dialogue: dialogue(3500) }]))
    expect(p.tooLong).toEqual([])
    expect(p.units.map((u) => u.where)).toEqual([text.aiReview.courseInfo, 'Chào', text.aiReview.dialogueOf('Chào')])
    expect(JSON.parse(p.units[1]!.content).sentences).toHaveLength(1)
    expect(JSON.parse(p.units[2]!.content).dialogue.paragraphs).toHaveLength(1)
  })

  it('sends the questions next to the dialogue they are about, with the answer as text', () => {
    const questions = [{ prompt: vi_('Ai?'), options: [vi_('Giáo viên'), vi_('Học sinh')], answer: 1 }]
    const sentOf = (d: object) => planRow(course([{ ...lesson('a', 'Chào', 1, 3500), questions, dialogue: d }])).units.slice(1).map((u) => JSON.parse(u.content))
    const asked = [{ prompt: 'Ai?', options: ['Giáo viên', 'Học sinh'], answer: 'Học sinh' }]
    const [own, apart] = sentOf(dialogue(3500))
    expect(own.questions).toBeUndefined()
    expect(apart.questions).toEqual(asked)
    const [, head] = sentOf({ ...dialogue(5), paragraphs: Array.from({ length: 12 }, () => ({ speaker: sent(5), sentences: [sent(600), sent(5)] })) })
    expect(head).toMatchObject({ questions: asked, dialogue: { text: Array(12).fill('我: 我我') } })
    expect(sentOf(dialogue(5))[0].questions).toEqual(asked)
  })

  it('splits a dialogue that is over the cap by itself, losing nothing', () => {
    const long = { ...dialogue(5), paragraphs: Array.from({ length: 22 }, () => ({ sentences: [sent(600)] })) }
    const p = planRow(course([{ ...lesson('a', 'Chào', 1), dialogue: long }]))
    expect(p.tooLong).toEqual([])
    expect(p.units.every((u) => u.content.length <= 6000)).toBe(true)
    const parts = p.units.slice(2).map((u) => JSON.parse(u.content).dialogue)
    expect(parts[0]).toMatchObject({ title: { zh: '问好' }, questions: [{ zh: '谁?' }], vocabulary: [{ zh: '老师' }] })
    expect(parts.flatMap((d) => d.paragraphs ?? [])).toHaveLength(22)
    expect(p.units[3]!.where).toBe(`${text.aiReview.dialogueOf('Chào')} · Đoạn 1-9`)
  })

  it('flags one dialogue paragraph over the cap', () => {
    const p = planRow(course([{ ...lesson('a', 'Chào', 1), dialogue: dialogue(7000) }]))
    expect(p.tooLong).toEqual([text.aiReview.tooLong(`${text.aiReview.dialogueOf('Chào')} · Đoạn 1`)])
  })

  it('names what AI checks in each part', () => {
    const questions = [{ prompt: vi_('Ai?'), options: [vi_('A'), vi_('B')], answer: 1 }]
    const c = text.aiReview.check
    const p = planRow(course([{ ...lesson('a', 'Chào', 1, 3500), questions, dialogue: dialogue(3500) }, lesson('b', 'Ngắn', 1)]))
    expect(p.units.map(checksOf)).toEqual([[c.nameAndDescription, c.chapters], [c.words, c.sentences], [c.dialogue, c.questions], [c.words, c.sentences]])
  })

  const say = (t = 'Lời') => ({ type: 'say', text: vi_(t), examples: [{ zh: '马', pinyin: 'mǎ', meaning: vi_('ngựa'), note: vi_('Nhớ bốn chân') }] })
  const ask = { type: 'ask', question: { prompt: vi_('Thanh mấy?'), options: [vi_('Thanh 3'), vi_('Thanh 4')], answer: 1 }, listen: '骂', explain: vi_('Đi xuống') }

  it('sends the lecture in the unit of its lesson, with the answer as text', () => {
    const p = planRow(course([{ ...lesson('a', 'Chào', 1), lecture: [say(), ask] }]))
    expect(p.units).toHaveLength(2)
    expect(JSON.parse(p.units[1]!.content)).toMatchObject({
      words: [{ zh: '你好' }],
      lecture: [
        { type: 'say', text: 'Lời', examples: [{ zh: '马', pinyin: 'mǎ', vi: 'ngựa', note: 'Nhớ bốn chân' }] },
        { type: 'ask', prompt: 'Thanh mấy?', options: ['Thanh 3', 'Thanh 4'], answer: 'Thanh 4', listen: '骂', explain: 'Đi xuống' },
      ],
    })
    expect(checksOf(p.units[1]!)).toEqual([text.aiReview.check.lecture, text.aiReview.check.words, text.aiReview.check.sentences])
    expect(text.aiReview.check.lecture).toBe('bài giảng')
  })

  it('splits a maximum-size lecture between blocks, apart from the rest of the lesson', () => {
    const biggest = { type: 'say', text: vi_('\n'.repeat(600)), examples: Array.from({ length: 4 }, () => ({ zh: '马'.repeat(40), pinyin: 'zhuāng '.repeat(40).trim(), meaning: vi_('"'.repeat(200)), note: vi_('a'.repeat(400)) })) }
    const lecture = Array.from({ length: 30 }, () => biggest)
    const p = planRow(course([{ ...lesson('a', 'Chào', 1, 3500), dialogue: dialogue(3500), lecture }]))
    expect(p.tooLong).toEqual([])
    expect(p.units.every((u) => u.content.length <= 6000)).toBe(true)
    expect(p.units.map((u) => u.where).slice(0, 4)).toEqual([text.aiReview.courseInfo, 'Chào', text.aiReview.dialogueOf('Chào'), 'Chào · Bài giảng · Khối 1'])
    const parts = p.units.slice(3).map((u) => JSON.parse(u.content))
    expect(parts.flatMap((d) => d.lecture)).toHaveLength(30)
    expect(parts.every((d) => d.title === 'Chào')).toBe(true)
    expect(checksOf(p.units[3]!)).toEqual([text.aiReview.check.lecture])
  })

  it('sends no empty unit next to the split lecture of a lesson with nothing else', () => {
    const p = planRow(course([{ ...lesson('a', 'Chào'), words: [], lecture: Array.from({ length: 30 }, () => say('y'.repeat(600))) }]))
    expect(p.units[1]!.where).toMatch(/^Chào · Bài giảng · Khối 1-\d+$/)
    expect(p.units.slice(1).flatMap((u) => JSON.parse(u.content).lecture)).toHaveLength(30)
  })

  it('sends the word meanings of a reading', () => {
    const p = planRow(row('r1', 'reading', { title: sent(5), level: null, tags: [], paragraphs: [{ sentences: [{ words: [word('我', 'wǒ', 'tôi')], translation: vi_('Tôi') }] }], questions: [], vocabulary: [] }))
    expect(JSON.parse(p.units[1]!.content).paragraphs[0].sentences[0].words).toEqual([{ zh: '我', vi: 'tôi' }])
  })

  it('splits a long reading into units under the cap, by whole paragraphs', () => {
    const paragraphs = Array.from({ length: 40 }, () => ({ sentences: [sent(500)] }))
    const p = planRow(row('r1', 'reading', { title: sent(5), level: null, tags: [], paragraphs, questions: [], vocabulary: [] }))
    expect(p.units.length).toBeGreaterThan(2)
    expect(p.units.every((u) => u.content.length <= 6000)).toBe(true)
    expect(p.tooLong).toEqual([])
    const sentences = p.units.flatMap((u) => (JSON.parse(u.content).paragraphs ?? []).flatMap((q: { sentences: unknown[] }) => q.sentences))
    expect(sentences).toHaveLength(40)
    expect(p.units[1]!.where).toMatch(/^Đoạn 1/)
  })

  it('flags a single paragraph over the cap as Đoạn n', () => {
    const p = planRow(row('r1', 'reading', { title: sent(5), level: null, tags: [], paragraphs: [{ sentences: [sent(10)] }, { sentences: [sent(7000)] }], questions: [], vocabulary: [] }))
    expect(p.tooLong).toEqual([text.aiReview.tooLong('Đoạn 2')])
  })

  it('flags a grammar note whose explanation and examples pass the cap', () => {
    const ex = Array.from({ length: 8 }, () => ({ zh: '我', translation: vi_('y'.repeat(300)) }))
    const p = planRow(row('g1', 'grammar', { word: '是', pinyin: 'shi', alsoShownOn: [], title: vi_('Câu 是'), pattern: 'A 是 B', explanation: vi_('e'.repeat(5000)), examples: ex, reference: null }))
    expect(p.units).toEqual([])
    expect(p.tooLong).toEqual([text.aiReview.tooLong('Câu 是')])
  })

  it('keeps the teacher meanings of topic set words and chunks long sets', () => {
    const itemIds = Array.from({ length: 300 }, (_, i) => `word:词${i}`)
    const meanings = Object.fromEntries(itemIds.map((id) => [id, vi_('nghĩa dài '.repeat(5))]))
    const p = planRow(row('t1', 'topic_set', { name: vi_('Đồ ăn'), description: vi_('Mô tả'), itemIds, meanings }))
    expect(p.units.length).toBeGreaterThan(1)
    expect(p.units.every((u) => u.content.length <= 6000 && u.where === 'Đồ ăn')).toBe(true)
    const words = p.units.flatMap((u) => JSON.parse(u.content).words)
    expect(words).toHaveLength(300)
    expect(words[0]).toEqual({ zh: '词0', meaning: 'nghĩa dài '.repeat(5) })
    expect(JSON.parse(p.units[1]!.content)).toMatchObject({ name: 'Đồ ăn', description: 'Mô tả' })
  })

  it('still reads a half-written grammar note', () => {
    const p = planRow(row('g1', 'grammar', { word: '是' }))
    expect(p.tooLong).toEqual([])
    expect(p.units.map((u) => JSON.parse(u.content))).toEqual([{ word: '是', pinyin: '', title: '', pattern: '', explanation: '', examples: [] }])
  })

  it('gives an unreadable draft no units and nothing too long', () => {
    for (const kind of ['topic_set', 'reading', 'course'] as const) expect(planRow(row('x', kind, 'junk'))).toEqual({ rowId: 'x', units: [], tooLong: [] })
  })
})

describe('packCalls', () => {
  it('packs ten units a call', () => {
    expect(packCalls([plan('a', 25)]).map((c) => c.length)).toEqual([10, 10, 5])
  })
  it('packs by characters too, and sends no where', () => {
    const p: RowPlan = { rowId: 'a', tooLong: [], units: ['a#0', 'a#1', 'a#2'].map((id) => ({ ...unit(id, 5000), where: 'w' })) }
    const calls = packCalls([p])
    expect(calls.map((c) => c.length)).toEqual([2, 1])
    expect(Object.keys(calls[0]![0]!).sort()).toEqual(['content', 'id', 'kind'])
  })
})

describe('verdict', () => {
  const p = plan('a', 3)
  it('is ok when every unit is ok', () => {
    expect(verdict(p, new Map(p.units.map((u) => [u.id, ok(u.id)])))).toEqual({ ok: true, issues: [] })
  })
  it('is flagged, with the where in front of each issue', () => {
    const r = new Map([ok('a#0'), { id: 'a#1', ok: false, issues: ['Sai'] }, ok('a#2')].map((x) => [x.id, x]))
    expect(verdict(p, r)).toEqual({ ok: false, issues: ['P1 · Sai'] })
  })
  it('gives no prefix to a one-unit row', () => {
    expect(verdict(plan('a', 1), new Map([['a#0', { id: 'a#0', ok: false, issues: ['Sai'] }]]))).toEqual({ ok: false, issues: ['Sai'] })
  })
  it('is null when a unit has no result and nothing flags it', () => {
    expect(verdict(p, new Map([ok('a#0'), ok('a#1')].map((x) => [x.id, x])))).toBeNull()
  })
  it('is never ok for a plan with nothing to read', () => {
    expect(verdict({ rowId: 'a', units: [], tooLong: [] }, new Map())).toBeNull()
  })
  it('keeps the issues of every unit', () => {
    const q = plan('a', 5)
    const r = new Map(q.units.map((u) => [u.id, { id: u.id, ok: false, issues: ['1', '2', '3'] }]))
    expect(verdict(q, r)!.issues).toHaveLength(15)
  })
  it('is not ok when something was too long, and lists that first', () => {
    const q = plan('a', 1, ['Dài quá'])
    expect(verdict(q, new Map([['a#0', ok('a#0')]]))).toEqual({ ok: false, issues: ['Dài quá'] })
    expect(verdict({ ...q, units: [] }, new Map())).toEqual({ ok: false, issues: ['Dài quá'] })
  })
})

describe('runContentReview', () => {
  // ~3600 chars a lesson: r1 and half of r2 fill the first call, so r2 spans two calls
  const big = (id: string) => row(id, 'course', { title: vi_('K'), description: vi_(''), level: null, chapters: [{ id: 'ch' + id, title: vi_('C'), lessons: [lesson('a' + id, 'A', 1, 3500), lesson('b' + id, 'B', 1, 3500)] }] }, 'u' + id)
  const answer = (units: ReviewUnit[]) => Promise.resolve(units.map((u) => ok(u.id)))

  it('stores a row only after the call holding its last unit', async () => {
    const onBatch = vi.fn()
    const call = vi.fn(answer)
    expect(await runContentReview([big('r1'), big('r2')], call, { onBatch })).toEqual({})
    expect(call).toHaveBeenCalledTimes(2)
    expect(onBatch.mock.calls.map(([r, d]) => [Object.keys(r), d])).toEqual([[['r1'], 1], [['r2'], 2]])
    expect(onBatch.mock.calls[0]![0].r1).toEqual({ updatedAt: 'ur1', ok: true, issues: [] })
  })

  it('does not store a row split across calls when the second call fails', async () => {
    const onBatch = vi.fn()
    const error = new Error('limit')
    const call = vi.fn().mockImplementationOnce(answer).mockRejectedValueOnce(error)
    expect(await runContentReview([big('r1'), big('r2'), big('r3')], call, { onBatch })).toEqual({ error })
    expect(onBatch.mock.calls.flatMap(([r]) => Object.keys(r))).toEqual(['r1'])
  })

  it('leaves the split row out after an abort', async () => {
    const onBatch = vi.fn()
    const controller = new AbortController()
    const call = vi.fn((units: ReviewUnit[]) => (controller.abort(), answer(units)))
    await runContentReview([big('r1'), big('r2'), big('r3')], call, { onBatch, signal: controller.signal })
    expect(call).toHaveBeenCalledTimes(1)
    expect(onBatch.mock.calls.flatMap(([r]) => Object.keys(r))).toEqual(['r1'])
  })

  it('stores a row spanning two calls only after the second', async () => {
    const onBatch = vi.fn()
    const r1 = row('r1', 'course', { title: vi_('K'), description: vi_(''), level: null, chapters: [{ id: 'c', title: vi_('C'), lessons: Array.from({ length: 11 }, (_, i) => lesson('l' + i, 'L' + i)) }] })
    await runContentReview([r1], answer, { onBatch })
    expect(onBatch.mock.calls.map(([r, d]) => [Object.keys(r), d])).toEqual([[[], 1], [['r1'], 2]])
  })

  it('stores a too-long-only row flagged without calling', async () => {
    const onBatch = vi.fn()
    const call = vi.fn(answer)
    await runContentReview([row('c1', 'grammar', { title: vi_('Dài'), explanation: vi_('x'.repeat(7000)) })], call, { onBatch })
    expect(call).not.toHaveBeenCalled()
    expect(onBatch).toHaveBeenCalledWith({ c1: { updatedAt: 't1', ok: false, issues: [text.aiReview.tooLong('Dài')] } }, 0)
  })

  it('never stores a row whose result is missing', async () => {
    const onBatch = vi.fn()
    await runContentReview([big('r1')], () => Promise.resolve([ok('r1#0')]), { onBatch })
    expect(onBatch.mock.calls.flatMap(([r]) => Object.keys(r))).toEqual([])
  })
})

describe('runContentReview with a reply that leaves a part out', () => {
  const flag = (id: string): ReviewResult => ({ id, ok: false, issues: ['Sai'] })
  const twelve = () => course(Array.from({ length: 11 }, (_, i) => lesson('l' + i, 'L' + i)))

  it('stores the row flagged when another part is flagged', async () => {
    const onBatch = vi.fn()
    await runContentReview([course([lesson('a', 'Chào')])], () => Promise.resolve([flag('c1#1')]), { onBatch })
    expect(onBatch).toHaveBeenCalledWith({ c1: { updatedAt: 't1', ok: false, issues: ['Chào · Sai'] } }, 1)
  })

  it('waits for the calls still to come, so no reason is lost', async () => {
    const onBatch = vi.fn()
    await runContentReview([twelve()], (units) => Promise.resolve([flag(units.at(-1)!.id)]), { onBatch })
    expect(onBatch.mock.calls.map(([r]) => r.c1?.issues)).toEqual([undefined, ['L8 · Sai', 'L10 · Sai']])
  })

  it('leaves a flagged row out when its second call fails', async () => {
    const onBatch = vi.fn()
    const call = vi.fn().mockResolvedValueOnce([flag('c1#0')]).mockRejectedValueOnce(new Error('limit'))
    await runContentReview([twelve()], call, { onBatch })
    expect(onBatch.mock.calls.flatMap(([r]) => Object.keys(r))).toEqual([])
  })
})

describe('sendBackNote', () => {
  it('lists one line per issue', () => {
    expect(sendBackNote(['a', 'b'])).toBe('AI soát thấy:\n- a\n- b')
  })
})
