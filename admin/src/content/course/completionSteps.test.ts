import { describe, expect, it, vi } from 'vitest'
import * as api from '../contentApi.ts'
import { AdminApiError } from '../../lib/apiError.ts'
import { text } from '../../text.ts'
import { AiFillError } from '../../ai/aiApi.ts'
import { createFakeSupabase } from '../../test/fakeSupabase.ts'
import type { CourseContent } from '../../../../src/features/content/course.ts'
import type { ContentRow } from '../contentApi.ts'
import type { CompletionPlan } from './aiComplete.ts'
vi.mock('../contentApi.ts', async (orig) => ({ ...(await orig<typeof import('../contentApi.ts')>()), listContent: vi.fn(), saveContent: vi.fn(), submitContent: vi.fn() }))
import { completionSteps, type StepDeps } from './completionSteps.ts'

// 201 blank translations: two fill batches (the server takes 200 items at most)
const sentences = Array.from({ length: 201 }, (_, i) => ({ words: [{ text: String.fromCharCode(0x4e00 + i) }], translation: { vi: '' } }))
const course = {
  title: { vi: 'K' }, description: { vi: '' }, level: 1,
  chapters: [{ id: 'ch1', title: { vi: 'C' }, lessons: [{ id: 'l1', title: { vi: 'B' }, words: [], grammar: [], sentences, dialogue: null, questions: [] }] }],
} as unknown as CourseContent

const deps = (client: StepDeps['client'], over: Partial<StepDeps> = {}): StepDeps => ({
  client,
  plan: () => ({ blanks: [], pinyinItems: [], pinyinBatches: 0, grammarPoints: [], questionLessons: [], missingDialogue: [], partLessons: [], lectureLessons: [] }),
  book: null,
  composeLesson: async () => { throw new Error('not expected') },
  buildFromBook: async () => { throw new Error('not expected') },
  addReviews: () => {},
  setFound: (items) => items.length,
  lectureFor: () => ({ title: '', brief: 'b', words: [], grammar: [] }),
  signal: new AbortController().signal,
  course: () => course,
  courseRow: () => ({}) as ContentRow,
  onCourseSent: () => {},
  hanziOf: () => undefined,
  saveNow: async () => {},
  applyAiFill: async (r) => r.length,
  fixPinyin: async () => true,
  writeNote: async () => false,
  listed: new Set(),
  courseSource: 'S',
  noteSource: 'N',
  onProgress: () => {},
  ...over,
})

describe('completionSteps for a Korean course', () => {
  it('asks the fill and the questions in Korean terms', async () => {
    const fake = createFakeSupabase()
    const bodies: { kind: string; language?: string }[] = []
    fake.functions.invoke = (async (_n: string, o: { body: { kind: string; language?: string } }) => {
      bodies.push(o.body)
      return o.body.kind === 'questions' ? { data: { questions: [{ prompt: 'Ai?', options: ['a', 'b', 'c'], answer: 0 }] }, error: null } : { data: { items: [] }, error: null }
    }) as never
    const turn = { sentences: [{ words: [{ text: '안녕' }], translation: { vi: 'Chào' } }] }
    const korean = { ...course, language: 'ko', chapters: [{ id: 'ch1', title: { vi: 'C' }, lessons: [{ id: 'l1', title: { vi: 'B' }, words: [], vocab: [{ text: '사과', meaning: { vi: '' } }], grammar: [], sentences: [], dialogue: { title: { words: [{ text: '인사' }], translation: { vi: 'x' } }, level: null, tags: [], paragraphs: [turn], questions: [], vocabulary: [] }, questions: [] }] }] } as unknown as CourseContent
    const steps = completionSteps(deps(fake as never, { course: () => korean, plan: () => ({ blanks: [], pinyinItems: [], pinyinBatches: 0, grammarPoints: [], questionLessons: ['l1'], missingDialogue: [] }) as unknown as CompletionPlan }))
    await steps.fill()
    await steps.questions()
    expect(bodies.map((b) => [b.kind, b.language])).toEqual([['reading', 'ko'], ['questions', 'ko']])
  })
})

describe('completionSteps fill', () => {
  it('skips a batch the AI fails on and goes on with the next', async () => {
    const fake = createFakeSupabase()
    let calls = 0
    fake.functions.invoke = (async (_n: string, o: { body: { items: { id: string }[] } }) =>
      calls++ === 0
        ? { error: { context: new Response(JSON.stringify({ error: 'provider_error' }), { status: 502 }) } }
        : { data: { items: o.body.items.map((i) => ({ id: i.id, vi: 'x' })) } }) as unknown as typeof fake.functions.invoke
    const applyAiFill = vi.fn(async (r: { id: string; vi: string }[]) => r.length)
    const result = await completionSteps(deps(fake, { applyAiFill })).fill()
    expect(calls).toBe(2)
    expect(result.done).toBe(1)
    expect(result.failed).toHaveLength(1)
  })

  it('still stops on the daily limit', async () => {
    const fake = createFakeSupabase()
    fake.functions.invoke = (async () => ({ error: { context: new Response(JSON.stringify({ error: 'daily_limit' }), { status: 429 }) } })) as unknown as typeof fake.functions.invoke
    await expect(completionSteps(deps(fake)).fill()).rejects.toMatchObject({ code: 'daily_limit' })
  })
})

describe('completionSteps fill when stopped', () => {
  it('marks the step stopped when Stop ended it early', async () => {
    const ctl = new AbortController()
    ctl.abort()
    const result = await completionSteps(deps(createFakeSupabase(), { signal: ctl.signal })).fill()
    expect(result.stopped).toBe(true)
  })
})

describe('completionSteps submit', () => {
  const lessonCourse = { ...course, chapters: [{ ...course.chapters[0]!, lessons: [{ ...course.chapters[0]!.lessons[0]!, grammar: ['a', 'b'] }] }] } as unknown as CourseContent
  const row = (slug: string, source = '', draft: unknown = { word: slug, pinyin: 'p', pattern: 'x', title: { vi: `T ${slug}` }, explanation: { vi: 'e' } }) =>
    ({ id: slug, kind: 'grammar', slug, status: 'draft', draft, source, updatedAt: 'u' }) as unknown as ContentRow
  const setupSubmit = (rows: ContentRow[], failSlug?: string) => {
    const sent: string[] = []
    const saved: { slug: string; source: string }[] = []
    vi.mocked(api.listContent).mockResolvedValue(rows)
    vi.mocked(api.saveContent).mockImplementation((async (_c: unknown, r: ContentRow, _d: unknown, source: string) => (saved.push({ slug: r.slug, source }), r)) as never)
    vi.mocked(api.submitContent).mockImplementation((async (_c: unknown, r: ContentRow) => {
      if (r.slug === failSlug) throw new AdminApiError('invalid', 'PT422', 'missing_vi')
      sent.push(r.slug)
      return r
    }) as never)
    return { sent, saved }
  }
  const run = (over: Partial<StepDeps> = {}) =>
    completionSteps(deps(createFakeSupabase(), { course: () => lessonCourse, courseRow: () => ({ slug: 'k' }) as ContentRow, listed: new Set(['a', 'b']), ...over })).submit()

  it('goes on after a note is refused and names it with its title and a reason', async () => {
    const { sent } = setupSubmit([row('a'), row('b')], 'a')
    const result = await run()
    expect(sent).toEqual(['k', 'b'])
    expect(result.done).toBe(2)
    expect(result.failed).toHaveLength(1)
    expect(result.failed[0]!.name).toBe('a · T a')
    expect(result.failed[0]!.reason).toBe(text.contentError.missing_vi)
  })

  it('falls back to the slug when the note has no title', async () => {
    setupSubmit([row('a', '', {})], 'a')
    expect((await run({ listed: new Set(['a']) })).failed[0]!.name).toBe('a')
  })

  it('keeps a source a note already has and fills only empty ones', async () => {
    const { saved } = setupSubmit([row('a', 'Mine'), row('b', '  ')])
    await run()
    expect(saved.filter((s) => s.slug !== 'k')).toEqual([{ slug: 'a', source: 'Mine' }, { slug: 'b', source: 'N' }])
  })

  it('sends nothing more once Stop is pressed', async () => {
    const ctl = new AbortController()
    const { sent } = setupSubmit([row('a'), row('b')])
    vi.mocked(api.submitContent).mockImplementationOnce((async (_c: unknown, r: ContentRow) => (ctl.abort(), sent.push(r.slug), r)) as never)
    const result = await run({ signal: ctl.signal })
    expect(sent).toEqual(['k'])
    expect(result.stopped).toBe(true)
  })
})

describe('completionSteps check', () => {
  const lesson = (id: string, title: string) => ({ id, title: { vi: title }, words: [], vocab: [{ text: '사과', meaning: { vi: 'quả táo' } }], grammar: [], sentences: [], dialogue: null, questions: [] })
  const two = { ...course, language: 'ko', chapters: [{ id: 'ch1', title: { vi: 'C' }, lessons: [lesson('l1', 'Một'), lesson('l2', 'Hai')] }] } as unknown as CourseContent
  const answer = (results: unknown[]) => {
    const fake = createFakeSupabase()
    fake.functions.invoke = (async () => ({ data: { results }, error: null })) as never
    return fake
  }
  const row = { id: 'c1', slug: 'k' } as ContentRow

  it('lists what the AI found by lesson, and the course is not sent while there is something to mend', async () => {
    vi.mocked(api.listContent).mockResolvedValue([])
    vi.mocked(api.submitContent).mockClear()
    const setFound = vi.fn((items: unknown[]) => items.length)
    const steps = completionSteps(deps(answer([
      { id: 'c1#0', ok: true, issues: [] },
      { id: 'c1#1', ok: false, issues: ['Sai đáp án'] },
      { id: 'c1#2', ok: false, issues: ['Bài 1: trùng với bài 2', 'Thiếu bài số đếm'] },
    ]), { course: () => two, courseRow: () => row, setFound }))
    expect(await steps.check()).toMatchObject({ done: 3, found: 3, failed: [] })
    expect(setFound).toHaveBeenLastCalledWith([
      { lessonId: 'l2', kind: 'ai_found', detail: 'Sai đáp án' },
      { lessonId: 'l1', kind: 'ai_found', detail: 'Bài 1: trùng với bài 2' },
      { lessonId: 'l1', kind: 'ai_found', detail: 'Thiếu bài số đếm' },
    ])
    expect((await steps.submit()).failed).toEqual([{ name: 'K', reason: text.course.complete.heldBack(3) }])
    expect(api.submitContent).not.toHaveBeenCalled()
  })

  it('a part the AI left out is reported, never taken as fine', async () => {
    const r = await completionSteps(deps(answer([{ id: 'c1#0', ok: true, issues: [] }]), { course: () => two, courseRow: () => row })).check()
    expect(r.done).toBe(1)
    expect(r.failed.map((f) => f.name)).toEqual(['Hai', text.course.complete.wholeCourse])
  })
})

describe('completionSteps review progress', () => {
  it('counts notes, not calls: 15 notes over 2 calls end at 15/15 and done 15', async () => {
    const slugs = Array.from({ length: 15 }, (_, i) => `s${i}`)
    const lessonCourse = { ...course, chapters: [{ ...course.chapters[0]!, lessons: [{ ...course.chapters[0]!.lessons[0]!, grammar: slugs }] }] } as unknown as CourseContent
    localStorage.clear()
    vi.mocked(api.listContent).mockResolvedValue(slugs.map((slug) => ({ id: slug, kind: 'grammar', slug, status: 'draft', draft: { word: slug }, source: '', updatedAt: 'u' }) as unknown as ContentRow))
    const fake = createFakeSupabase()
    let calls = 0
    fake.functions.invoke = (async (_n: string, o: { body: { units: { id: string }[] } }) => (calls++, { data: { results: o.body.units.map((u) => ({ id: u.id, ok: true, issues: [] })) } })) as unknown as typeof fake.functions.invoke
    const progress: [number, number][] = []
    const result = await completionSteps(deps(fake, { course: () => lessonCourse, listed: new Set(slugs), onProgress: (d, t) => progress.push([d, t]) })).review()
    expect(calls).toBe(2)
    expect(progress.at(-1)).toEqual([15, 15])
    expect(result.done).toBe(15)
  })
})

describe('completionSteps partial results', () => {
  it('attaches what was done to the error that stops a step', async () => {
    const plan = { ...deps(createFakeSupabase()).plan(), grammarPoints: [{ detail: 'A', items: [] }, { detail: 'B', items: [] }, { detail: 'C', items: [] }] } as CompletionPlan
    let n = 0
    const writeNote = async () => {
      if (n++ === 0) return 'one'
      if (n === 2) throw new AiFillError('provider_error')
      throw new AiFillError('daily_limit')
    }
    const error = await completionSteps(deps(createFakeSupabase(), { plan: () => plan, writeNote })).grammar().catch((e) => e)
    expect(error.code).toBe('daily_limit')
    expect(error.partial.done).toBe(1)
    expect(error.partial.failed.map((f: { name: string }) => f.name)).toEqual(['B'])
  })

  it('stops on a provider outside the allowed list instead of skipping the item', async () => {
    const plan = { ...deps(createFakeSupabase()).plan(), grammarPoints: [{ detail: 'A', items: [] }, { detail: 'B', items: [] }] } as CompletionPlan
    const writeNote = async () => {
      throw new AiFillError('provider_not_allowed')
    }
    const error = await completionSteps(deps(createFakeSupabase(), { plan: () => plan, writeNote })).grammar().catch((e) => e)
    expect(error.code).toBe('provider_not_allowed')
  })
})

describe('completionSteps parts and lecture', () => {
  const sentence = { words: [{ text: '好' }], translation: { vi: 'tốt' } }
  const base = (over = {}) => ({ id: 'l1', title: { vi: 'B' }, words: [], grammar: [], sentences: [], dialogue: null, questions: [], ...over })
  const withLesson = (lesson: object) => ({ ...course, chapters: [{ id: 'ch1', title: { vi: 'C' }, lessons: [lesson] }] }) as unknown as CourseContent
  const partsPlan = (need: string[]) => ({ blanks: [], pinyinItems: [], pinyinBatches: 0, grammarPoints: [], questionLessons: [], missingDialogue: [], partLessons: [{ lessonId: 'l1', need }], lectureLessons: ['l1'] }) as unknown as CompletionPlan
  const live = (start: CourseContent) => {
    let now = start
    return { course: () => now, saveNow: async (change: (c: CourseContent) => CourseContent) => void (now = change(now)) }
  }

  it('composes a lesson with no book, fills only what is still empty, and notes it', async () => {
    const state = live(withLesson(base({ sentences: [sentence] })))
    const composeLesson = vi.fn(async () => ({ lesson: base({ words: ['word:好'], sentences: [{ ...sentence, translation: { vi: 'khác' } }] }) as never, review: [{ lessonId: '', kind: 'missing_word' as const, detail: 'x' }, { lessonId: '', kind: 'unmatched_grammar' as const, detail: 'g' }] }))
    const addReviews = vi.fn()
    const steps = completionSteps(deps(createFakeSupabase() as never, { ...state, plan: () => partsPlan(['vocab', 'sentences']), book: null, composeLesson, addReviews }))
    expect(await steps.parts()).toEqual({ done: 1, failed: [] })
    const lesson = state.course().chapters[0]!.lessons[0]!
    expect(lesson.words).toEqual(['word:好'])
    expect(lesson.sentences[0]!.translation.vi).toBe('tốt')
    expect(addReviews).toHaveBeenCalledWith([
      { lessonId: 'l1', kind: 'missing_word', detail: 'x' },
      { lessonId: 'l1', kind: 'ai_problem', detail: 'Bổ sung bởi AI (AI tự soạn, không theo sách): từ mới' },
    ])
  })

  it('builds from the book when the lesson came from the chosen PDF', async () => {
    const state = live(withLesson(base()))
    const buildFromBook = vi.fn(async () => ({ lesson: base({ sentences: [sentence] }) as never, review: [] }))
    const composeLesson = vi.fn()
    const book = { ranges: new Map([['l1', { from: 3, to: 4 }]]) } as never
    const addReviews = vi.fn()
    await completionSteps(deps(createFakeSupabase() as never, { ...state, plan: () => partsPlan(['sentences']), book, buildFromBook, composeLesson, addReviews })).parts()
    expect(buildFromBook).toHaveBeenCalledWith(expect.objectContaining({ id: 'l1' }), { from: 3, to: 4 })
    expect(composeLesson).not.toHaveBeenCalled()
    expect(addReviews).toHaveBeenCalledWith([{ lessonId: 'l1', kind: 'ai_problem', detail: 'Bổ sung bởi AI (theo sách): câu mẫu' }])
  })

  it('stops the run on a stopping AI error', async () => {
    const composeLesson = vi.fn(async () => { throw new AiFillError('daily_limit') })
    const steps = completionSteps(deps(createFakeSupabase() as never, { ...live(withLesson(base())), plan: () => partsPlan(['vocab']), book: null, composeLesson, addReviews: vi.fn() }))
    await expect(steps.parts()).rejects.toBeInstanceOf(AiFillError)
  })

  it('writes a lecture, unless the lesson got one meanwhile', async () => {
    const fake = createFakeSupabase()
    const state = live(withLesson(base()))
    fake.functions.invoke = (async () => {
      return { data: { blocks: [{ type: 'say', text: 'Chào', examples: [] }] }, error: null }
    }) as never
    const lectureFor = vi.fn(() => ({ title: 'B', brief: 'b', words: [], grammar: [] }))
    expect(await completionSteps(deps(fake as never, { ...state, plan: () => partsPlan([]), lectureFor })).lecture()).toEqual({ done: 1, failed: [] })
    expect(state.course().chapters[0]!.lessons[0]!.lecture).toEqual([{ type: 'say', text: { vi: 'Chào' }, examples: [] }])
    expect(await completionSteps(deps(fake as never, { ...state, plan: () => partsPlan([]), lectureFor })).lecture()).toEqual({ done: 0, failed: [] })
  })

  it('keeps the missing-word notes only when the words were added', async () => {
    const state = live(withLesson(base()))
    const composeLesson = vi.fn(async () => ({ lesson: base({ words: ['word:好'], sentences: [sentence] }) as never, review: [{ lessonId: '', kind: 'missing_word' as const, detail: 'x' }, { lessonId: '', kind: 'uncertain_pinyin' as const, detail: 'y' }] }))
    const addReviews = vi.fn()
    await completionSteps(deps(createFakeSupabase() as never, { ...state, plan: () => partsPlan(['sentences']), book: null, composeLesson, addReviews })).parts()
    expect(addReviews.mock.calls[0]![0].map((r: { kind: string }) => r.kind)).toEqual(['uncertain_pinyin', 'ai_problem'])
  })

  it('reports a lesson the AI gave nothing for', async () => {
    const composeLesson = vi.fn(async () => ({ lesson: base() as never, review: [] }))
    const r = await completionSteps(deps(createFakeSupabase() as never, { ...live(withLesson(base())), plan: () => partsPlan(['dialogue']), book: null, composeLesson, addReviews: vi.fn() })).parts()
    expect(r).toEqual({ done: 0, failed: [{ name: 'B', reason: text.course.complete.nothingAdded }] })
  })

  it('reports an empty lecture', async () => {
    const fake = createFakeSupabase()
    fake.functions.invoke = (async () => ({ data: { blocks: [] }, error: null })) as never
    const r = await completionSteps(deps(fake as never, { ...live(withLesson(base())), plan: () => partsPlan([]), lectureFor: () => ({ title: 'B', brief: 'b', words: [], grammar: [] }) })).lecture()
    expect(r).toEqual({ done: 0, failed: [{ name: 'B', reason: text.course.complete.nothingAdded }] })
  })

  it('writes what the book lacks: a grammar book has no dialogue, so the AI composes it', async () => {
    const state = live(withLesson(base()))
    const dialogue = { title: sentence, level: null, tags: [], paragraphs: [{ sentences: [sentence] }], questions: [], vocabulary: [] }
    const buildFromBook = vi.fn(async () => ({ lesson: base({ sentences: [sentence] }) as never, review: [] }))
    const composeLesson = vi.fn(async () => ({ lesson: base({ dialogue }) as never, review: [] }))
    const addReviews = vi.fn()
    const book = { ranges: new Map([['l1', { from: 3, to: 4 }]]) } as never
    const r = await completionSteps(deps(createFakeSupabase() as never, { ...state, plan: () => partsPlan(['sentences', 'dialogue']), book, buildFromBook, composeLesson, addReviews })).parts()
    expect(r).toEqual({ done: 1, failed: [] })
    expect(composeLesson).toHaveBeenCalledWith(expect.objectContaining({ sentences: [sentence] }), ['dialogue'])
    expect(state.course().chapters[0]!.lessons[0]!.dialogue).toEqual(dialogue)
    expect(addReviews.mock.calls.flatMap((c) => c[0]).map((i: { detail: string }) => i.detail)).toEqual([
      'Bổ sung bởi AI (theo sách): câu mẫu',
      'Bổ sung bởi AI (AI tự soạn, không theo sách): hội thoại',
    ])
  })
})
