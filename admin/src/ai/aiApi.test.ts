import { describe, expect, it } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase.ts'
import { text } from '../text.ts'
import { AiFillError, aiErrorMessage, callAiFill, callCourseLesson, callContentReview, callCourseOutline, callLecture, deleteAiProvider, getLectureAsk, saveAiProvider, setLectureAsk, setActiveAiProvider } from './aiApi.ts'

const items = [{ id: 'a', zh: '我' }]

function failing(response: Response | null) {
  const fake = createFakeSupabase()
  const error = Object.assign(new Error('x'), response ? { context: response } : { name: 'FunctionsFetchError' })
  fake.functions.invoke = (async () => ({ data: null, error })) as typeof fake.functions.invoke
  return fake
}

describe('callAiFill', () => {
  it('sends kind and items and returns the results', async () => {
    const fake = createFakeSupabase({ functions: { 'ai-fill': () => ({ data: { items: [{ id: 'a', vi: 'tôi' }] } }) } })
    expect(await callAiFill(fake, 'reading', items)).toEqual([{ id: 'a', vi: 'tôi' }])
    expect(fake.calls).toEqual([{ type: 'invoke', name: 'ai-fill', args: { kind: 'reading', items } }])
  })

  it.each([['daily_limit', 429], ['no_provider', 409], ['missing_key', 500], ['provider_not_allowed', 409], ['provider_error', 502], ['server_error', 500]])(
    'maps the %s body to an AiFillError',
    async (code, status) => {
      const fake = failing(new Response(JSON.stringify({ error: code }), { status }))
      await expect(callAiFill(fake, 'reading', items)).rejects.toMatchObject({ name: 'AiFillError', code })
    },
  )

  it('explains a provider address outside the allowed list', () => {
    expect(aiErrorMessage(new AiFillError('provider_not_allowed'))).toBe(text.ai.errors.provider_not_allowed)
  })

  it('reports a failed fetch as network', async () => {
    await expect(callAiFill(failing(null), 'topic_set', items)).rejects.toBeInstanceOf(AiFillError)
    await expect(callAiFill(failing(null), 'topic_set', items)).rejects.toMatchObject({ code: 'network' })
  })
})

describe('callContentReview', () => {
  const units = [{ id: 'g1#0', kind: 'grammar' as const, content: '{}' }]

  it('sends the units and returns well-formed results only', async () => {
    const results = [{ id: 'g1', ok: false, issues: ['Sai'] }, { id: 'g2', ok: 'x', issues: [] }, { id: 'g3', ok: true }]
    const fake = createFakeSupabase({ functions: { 'ai-fill': () => ({ data: { results } }) } })
    expect(await callContentReview(fake, units)).toEqual([{ id: 'g1', ok: false, issues: ['Sai'] }])
    expect(fake.calls).toEqual([{ type: 'invoke', name: 'ai-fill', args: { kind: 'content_review', units } }])
  })

  it('rejects a reply without results as provider_error', async () => {
    const fake = createFakeSupabase({ functions: { 'ai-fill': () => ({ data: {} }) } })
    await expect(callContentReview(fake, units)).rejects.toMatchObject({ code: 'provider_error' })
  })
})

describe('callCourseOutline', () => {
  const outline = { chapters: [{ title: 'C', lessons: [{ title: 'L', from: 1, to: 2 }] }], skipped: [] }

  it('sends the digest and page count and returns the outline', async () => {
    const fake = createFakeSupabase({ functions: { 'ai-fill': () => ({ data: { outline } }) } })
    expect(await callCourseOutline(fake, 'digest', 9)).toEqual(outline)
    expect(fake.calls).toEqual([{ type: 'invoke', name: 'ai-fill', args: { kind: 'course_outline', digest: 'digest', pageCount: 9 } }])
  })

  it('maps a 429 to daily_limit', async () => {
    const fake = failing(new Response(JSON.stringify({ error: 'daily_limit' }), { status: 429 }))
    await expect(callCourseOutline(fake, 'd', 1)).rejects.toMatchObject({ name: 'AiFillError', code: 'daily_limit' })
  })

  it('rejects a reply without chapters as provider_error', async () => {
    const fake = createFakeSupabase({ functions: { 'ai-fill': () => ({ data: {} }) } })
    await expect(callCourseOutline(fake, 'd', 1)).rejects.toMatchObject({ code: 'provider_error' })
  })
})

describe('callCourseLesson', () => {
  const lesson = { title: { vi: 'L' }, dialogueTitle: '', vocabulary: [], dialogue: [], sentences: [], grammar: [], grammarUnmatched: [], questions: [], problems: [] }
  const grammar = [{ slug: 'a', title: 'A' }]

  it('sends text, title and grammar and returns the lesson', async () => {
    const fake = createFakeSupabase({ functions: { 'ai-fill': () => ({ data: { lesson } }) } })
    expect(await callCourseLesson(fake, '[p1] 你', 'Bài 1', grammar)).toEqual(lesson)
    expect(fake.calls).toEqual([{ type: 'invoke', name: 'ai-fill', args: { kind: 'course_lesson', text: '[p1] 你', title: 'Bài 1', grammar } }])
  })

  it('maps a 429 to daily_limit', async () => {
    const fake = failing(new Response(JSON.stringify({ error: 'daily_limit' }), { status: 429 }))
    await expect(callCourseLesson(fake, 't', 'x', [])).rejects.toMatchObject({ name: 'AiFillError', code: 'daily_limit' })
  })

  it('rejects a reply without a lesson as provider_error', async () => {
    const fake = createFakeSupabase({ functions: { 'ai-fill': () => ({ data: {} }) } })
    await expect(callCourseLesson(fake, 't', 'x', [])).rejects.toMatchObject({ code: 'provider_error' })
  })
})

describe('callLecture', () => {
  const request = { title: 'Bài', brief: 'Bốn thanh', words: ['你'], grammar: [] }
  it('sends the request and returns the blocks', async () => {
    const blocks = [{ type: 'say', text: 'x', examples: [], repeat: false, strokes: false }]
    const fake = createFakeSupabase({ functions: { 'ai-fill': () => ({ data: { blocks } }) } })
    expect(await callLecture(fake, request)).toEqual(blocks)
    expect(fake.calls).toEqual([{ type: 'invoke', name: 'ai-fill', args: { kind: 'course_lecture', ...request } }])
  })

  it('rejects a reply without blocks as provider_error', async () => {
    const fake = createFakeSupabase({ functions: { 'ai-fill': () => ({ data: {} }) } })
    await expect(callLecture(fake, request)).rejects.toMatchObject({ code: 'provider_error' })
  })
})

describe('provider writes', () => {
  it('inserts without id, updates with id, deletes and activates', async () => {
    const log: string[] = []
    const table = {
      insert: async (v: unknown) => (log.push(`insert ${JSON.stringify(v)}`), { error: null }),
      update: (v: unknown) => ({ eq: async (c: string, id: string) => (log.push(`update ${JSON.stringify(v)} ${c}=${id}`), { error: null }) }),
      delete: () => ({ eq: async (c: string, id: string) => (log.push(`delete ${c}=${id}`), { error: null }) }),
    }
    const fake = createFakeSupabase({ rpc: { set_active_ai_provider: () => ({ data: null }) } })
    fake.from = (() => table) as unknown as typeof fake.from
    const f = { name: 'n', base_url: 'u', model: 'm', key_secret: 'AI_KEY_X' }
    await saveAiProvider(fake, f)
    await saveAiProvider(fake, { ...f, id: '1' })
    await deleteAiProvider(fake, '1')
    await setActiveAiProvider(fake, '1')
    expect(log).toEqual([`insert ${JSON.stringify(f)}`, `update ${JSON.stringify(f)} id=1`, 'delete id=1'])
    expect(fake.calls).toEqual([{ type: 'rpc', name: 'set_active_ai_provider', args: { p_id: '1' } }])
  })
})

describe('lecture_ask switch', () => {
  it('reads false when the row says so or the column is missing, true when on', async () => {
    const read = (row: object) => getLectureAsk(createFakeSupabase({ tables: { ai_settings: [{ id: true, ...row }] } }))
    expect(await read({ lecture_ask: true })).toBe(true)
    expect(await read({ lecture_ask: false })).toBe(false)
    expect(await read({})).toBe(false)
  })

  it('writes lecture_ask on the single settings row', async () => {
    const updates: unknown[] = []
    const client = { from: (table: string) => ({ update: (v: unknown) => ({ eq: async (c: string, val: unknown) => (updates.push([table, v, c, val]), { error: null }) }) }) }
    await setLectureAsk(client as never, true)
    expect(updates).toEqual([['ai_settings', { lecture_ask: true }, 'id', true]])
  })
})
