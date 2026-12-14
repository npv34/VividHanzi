import { describe, expect, it } from 'vitest'
import { createEmptyProgress, recordAnswer, recordWritingAnswer } from '../progress/progress.ts'
import type { ProgressData } from '../progress/types.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { buildInsightSummary, weekOf } from './summary.ts'

const now = new Date(2026, 11, 14, 12)
const describe_ = (id: StudyItemId) => ({ hanzi: id.slice(5), pinyin: 'p', meaning: 'm' })

function answers(progress: ProgressData, id: StudyItemId, n: number, correct = true, when = now, skill: 'meaning' | 'pinyin' = 'meaning') {
  for (let i = 0; i < n; i++) progress = recordAnswer(progress, id, correct, when, { [skill]: correct })
  return progress
}
const build = (progress: ProgressData) => buildInsightSummary({ progress, courseProgress: {}, courses: [], describe: describe_, language: 'en', now })

describe('buildInsightSummary', () => {
  it('counts only the last 7 days', () => {
    const old = new Date(2026, 11, 1, 12)
    const p = answers(answers(answers(createEmptyProgress(), 'word:你好', 6), 'word:你好', 5, true, new Date(2026, 11, 12, 12)), 'word:你好', 40, true, old)
    expect(build(p)).toMatchObject({ daysActive: 2, answers: 11 })
  })

  it('is null under 10 answers', () => {
    expect(build(answers(createEmptyProgress(), 'word:你好', 9))).toBeNull()
    expect(build(answers(createEmptyProgress(), 'word:你好', 10))).not.toBeNull()
  })

  it('keeps only skills with at least 20 answers', () => {
    const p = answers(answers(createEmptyProgress(), 'word:你好', 20), 'word:你好', 10, true, now, 'pinyin')
    expect(build(p)?.skills).toEqual([{ skill: 'meaning', accuracy: 1, answers: 20 }])
  })

  it('caps weak words at 10', () => {
    let p = createEmptyProgress()
    for (let i = 0; i < 12; i++) p = answers(p, `word:词${i}`, 4, false)
    const s = build(p)!
    expect(s.weakWords).toHaveLength(10)
    expect(s.actions).toContain('difficult')
  })

  it('offers writing_mistakes only when a word was written wrong', () => {
    const base = answers(createEmptyProgress(), 'word:你好', 10)
    expect(build(base)?.actions).toEqual(['quick_review'])
    const s = build(recordWritingAnswer(base, 'word:你好', false, now))
    expect(s?.writingMistakes).toEqual(['你好'])
    expect(s?.actions).toContain('writing_mistakes')
  })

  it('offers next_lesson only with a lesson to continue, and describes the course', () => {
    const lesson = { id: 'l1', title: { vi: 'Bài 1', en: 'Lesson 1' }, words: [], grammar: [], sentences: [], questions: [] }
    const course = { title: { vi: 'Khoá', en: 'Course' }, description: { vi: '' }, level: 1, chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [lesson] }] }
    const base = answers(createEmptyProgress(), 'word:你好', 10)
    const input = { progress: base, courseProgress: { hsk1: { lessons: {} } }, describe: describe_, language: 'en' as const, now }
    const withCourse = buildInsightSummary({ ...input, courses: [{ slug: 'hsk1', course: course as never }] })
    expect(withCourse?.actions).toContain('next_lesson')
    expect(withCourse?.course).toEqual({ title: 'Course', done: 0, total: 1, next: 'Lesson 1' })
    expect(build(base)?.actions).not.toContain('next_lesson')
  })
})

describe('server limits', () => {
  it('cuts long strings to what the server accepts', () => {
    const long = (n: number) => 'x'.repeat(n)
    const base = answers(createEmptyProgress(), 'word:你好', 10)
    const p = answers(base, 'word:难', 4, false)
    const lesson = { id: 'l1', title: { vi: long(150), en: long(150) }, words: [], grammar: [], sentences: [], questions: [] }
    const course = { title: { vi: long(150), en: long(150) }, description: { vi: '' }, level: 1, chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [lesson] }] }
    const s = buildInsightSummary({
      progress: p,
      courseProgress: { hsk1: { lessons: {} } },
      courses: [{ slug: 'hsk1', course: course as never }],
      describe: () => ({ hanzi: long(60), pinyin: long(60), meaning: long(60) }),
      language: 'en',
      now,
    })
    expect(s?.weakWords[0]).toMatchObject({ hanzi: long(40), pinyin: long(40), meaning: long(40) })
    expect(s?.course?.title).toHaveLength(120)
    expect(s?.course?.next).toHaveLength(120)
  })
})

describe('weekOf', () => {
  it('is the Monday in Vietnam time', () => {
    expect(weekOf(new Date('2026-12-13T16:59:00Z'))).toBe('2026-12-07') // Sunday 23:59 in Vietnam
    expect(weekOf(new Date('2026-12-13T17:00:00Z'))).toBe('2026-12-14') // Monday 00:00 in Vietnam
  })
})
