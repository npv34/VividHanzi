// The app's summary (src) must always pass the function's parser: a mismatch would make every call a 400.
import { describe, expect, it } from 'vitest'
import { buildInsightSummary } from '../../../src/features/insights/summary.ts'
import { createEmptyProgress, recordAnswer, recordWritingAnswer } from '../../../src/features/progress/progress.ts'
import { parseInsightSummary } from './insight.ts'

describe('app summary → function parser', () => {
  it('accepts the worst-case summary', () => {
    const now = new Date(2026, 11, 14, 12)
    const long = (n: number) => 'x'.repeat(n)
    let progress = createEmptyProgress()
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < 4; j++) progress = recordAnswer(progress, `word:词${i}`, false, now, { meaning: false, pinyin: false, tones: false })
      progress = recordWritingAnswer(progress, `word:学生朋${'一二三四五六七八九十百千'[i]}`, false, now) // longest writable word
    }
    const lesson = { id: 'l1', title: { vi: long(150), en: long(150) }, words: [], grammar: [], sentences: [], questions: [] }
    const course = { title: { vi: long(150), en: long(150) }, description: { vi: '' }, level: 1, chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [lesson] }] }
    const summary = buildInsightSummary({
      progress,
      courseProgress: { hsk1: { lessons: {} } },
      courses: [{ slug: 'hsk1', course: course as never }],
      describe: () => ({ hanzi: long(60), pinyin: long(60), meaning: long(60) }),
      language: 'vi',
      now,
    })
    expect(summary).toMatchObject({ actions: ['quick_review', 'difficult', 'writing_mistakes', 'next_lesson'] })
    expect(summary?.weakWords).toHaveLength(10)
    expect(summary?.writingMistakes).toHaveLength(10)
    expect(parseInsightSummary(summary)).toMatchObject({ ok: true })
  })
})
