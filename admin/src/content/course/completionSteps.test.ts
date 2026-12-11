import { describe, expect, it, vi } from 'vitest'
import { createFakeSupabase } from '../../test/fakeSupabase.ts'
import type { CourseContent } from '../../../../src/features/content/course.ts'
import type { ContentRow } from '../contentApi.ts'
import type { CompletionPlan } from './aiComplete.ts'
import { completionSteps, type StepDeps } from './completionSteps.ts'

// 201 blank translations: two fill batches (the server takes 200 items at most)
const sentences = Array.from({ length: 201 }, (_, i) => ({ words: [{ text: String.fromCharCode(0x4e00 + i) }], translation: { vi: '' } }))
const course = {
  title: { vi: 'K' }, description: { vi: '' }, level: 1,
  chapters: [{ id: 'ch1', title: { vi: 'C' }, lessons: [{ id: 'l1', title: { vi: 'B' }, words: [], grammar: [], sentences, dialogue: null, questions: [] }] }],
} as unknown as CourseContent

const deps = (client: StepDeps['client'], over: Partial<StepDeps> = {}): StepDeps => ({
  client,
  plan: { blanks: [], pinyinItems: [], pinyinBatches: 0, grammarPoints: [], questionLessons: [], missingDialogue: [] } as CompletionPlan,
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
