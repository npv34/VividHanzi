import { describe, expect, it, vi } from 'vitest'

const callCourseLesson = vi.fn()
vi.mock('../../../ai/aiApi.ts', async (original) => ({
  ...(await original<typeof import('../../../ai/aiApi.ts')>()),
  callCourseLesson: (...args: unknown[]) => callCourseLesson(...args),
}))
const { buildOneLesson } = await import('./useLessonBuilder.ts')

describe('buildOneLesson for a Korean course', () => {
  it('asks in Korean, with no grammar list, and builds without the pinyin engine or the dictionary', async () => {
    callCourseLesson.mockResolvedValue({ title: { vi: 'Chào' }, dialogueTitle: '', vocabulary: [{ zh: '사과', vi: 'táo' }], dialogue: [], sentences: [{ zh: '사과를 먹어요.', vi: 'Ăn táo.' }], grammar: [], grammarUnmatched: [], questions: [], problems: [] })
    const made = await buildOneLesson({} as never, { cleaned: [['사과']] as never, from: 1, to: 1, title: 'Chào', grammar: [{ slug: 'le', title: 'x' }], id: 'k1', language: 'ko' })
    expect(callCourseLesson).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'Chào', [], 'ko')
    expect(made.lesson.vocab).toEqual([{ text: '사과', meaning: { vi: 'táo' } }])
    expect(made.lesson.sentences[0]!.words[0]).toEqual({ text: '사과를', base: '사과' })
  })
})
