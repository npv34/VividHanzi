import { describe, expect, it, vi } from 'vitest'

const callCourseLesson = vi.fn()
vi.mock('../../../ai/aiApi.ts', async (original) => ({
  ...(await original<typeof import('../../../ai/aiApi.ts')>()),
  callCourseLesson: (...args: unknown[]) => callCourseLesson(...args),
}))
const { buildOneLesson } = await import('./useLessonBuilder.ts')
const { LESSON_TEXT_LIMIT } = await import('./buildLesson.ts')

describe('buildOneLesson for a Korean course', () => {
  it('asks in Korean, with no grammar list, and builds without the pinyin engine or the dictionary', async () => {
    callCourseLesson.mockResolvedValue({ title: { vi: 'Chào' }, dialogueTitle: '', vocabulary: [{ zh: '사과', vi: 'táo' }], dialogue: [], sentences: [{ zh: '사과를 먹어요.', vi: 'Ăn táo.' }], grammar: [], grammarUnmatched: [], questions: [], problems: [] })
    const made = await buildOneLesson({} as never, { cleaned: [['사과']] as never, from: 1, to: 1, title: 'Chào', grammar: [{ slug: 'le', title: 'x' }], id: 'k1', language: 'ko' })
    expect(callCourseLesson).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'Chào', [], 'ko')
    expect(made.lesson.vocab).toEqual([{ text: '사과', meaning: { vi: 'táo' } }])
    expect(made.lesson.sentences[0]!.words[0]).toEqual({ text: '사과를', base: '사과' })
  })

  it('adds the Korean-only reading of a scanned lesson, and tells the teacher to check it', async () => {
    callCourseLesson.mockClear().mockResolvedValue({ title: { vi: 'Chào' }, dialogueTitle: '', vocabulary: [{ zh: '꽃', vi: 'hoa' }], dialogue: [], sentences: [], grammar: [], grammarUnmatched: [], questions: [], problems: [] })
    const made = await buildOneLesson({} as never, {
      cleaned: [['3E hoa']] as never, from: 1, to: 1, title: 'Chào', grammar: [], id: 'k1', language: 'ko',
      koreanOnly: async (from, to) => `[p${from}-${to}] 꽃`,
    })
    const sent = callCourseLesson.mock.calls[0]![1] as string
    expect(sent).toContain('3E hoa')
    expect(sent).toContain('=== Chỉ chữ Hàn (nhận dạng lượt 2) ===')
    expect(sent).toContain('[p1-1] 꽃')
    expect(made.review).toContainEqual({ lessonId: 'k1', kind: 'ai_problem', detail: 'Dựng từ bản scan (OCR): kiểm tra kỹ chữ Hàn, nghĩa và câu hỏi' })
  })

  it('keeps the second reading even when the first one fills the limit, and says the text was cut', async () => {
    callCourseLesson.mockClear().mockResolvedValue({ title: { vi: 'Chào' }, dialogueTitle: '', vocabulary: [], dialogue: [], sentences: [], grammar: [], grammarUnmatched: [], questions: [], problems: [] })
    const made = await buildOneLesson({} as never, {
      cleaned: [['x'.repeat(LESSON_TEXT_LIMIT)]] as never, from: 1, to: 1, title: 'Chào', grammar: [], id: 'k1', language: 'ko',
      koreanOnly: async () => '꽃 끝',
    })
    const sent = callCourseLesson.mock.calls[0]![1] as string
    expect(sent.length).toBeLessThanOrEqual(LESSON_TEXT_LIMIT)
    expect(sent).toContain('꽃 끝')
    expect(made.review).toContainEqual({ lessonId: 'k1', kind: 'truncated', detail: 'Chào' })
  })
})
