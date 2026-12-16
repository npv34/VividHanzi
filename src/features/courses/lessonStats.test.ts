import { describe, expect, it } from 'vitest'
import type { LessonContent, LessonSentence } from '../content/course.ts'
import type { LectureBlock } from '../content/lecture.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import type { LessonGroup } from './coursePath.ts'
import { lessonMinutes, partCount } from './lessonStats.ts'

const words = (n: number) => Array.from({ length: n }, (_, i) => `word:w${i}` as StudyItemId)
const sentence = (text: string): LessonSentence => ({ words: [{ text }], translation: { vi: '' } })
const part = (id: string, patch: Partial<LessonContent> = {}): LessonContent => ({
  id,
  title: { vi: id },
  words: [],
  grammar: [],
  sentences: [],
  dialogue: null,
  questions: [],
  ...patch,
})
const dialogue = (sentences: number) =>
  ({ paragraphs: [{ sentences: Array.from({ length: sentences }, () => ({})) }] }) as unknown as LessonContent['dialogue']
const question = { prompt: { vi: 'q' }, options: [{ vi: 'a' }, { vi: 'b' }], answer: 0 }
const published = new Set(['shi', 'de'])

const say: LectureBlock = { type: 'say', text: { vi: 'a' }, examples: [] }

describe('lecture stats', () => {
  it('counts the blocks and takes half a minute each', () => {
    expect(partCount(part('l~l', { lecture: [say, say, say] }), published)).toBe(3)
    const group: LessonGroup = { id: 'l', title: { vi: 'l' }, parts: [part('l~b', { lecture: Array.from({ length: 22 }, () => say) })] }
    expect(lessonMinutes(group, published)).toBe(15)
  })
})

describe('partCount', () => {
  it('counts the words of a vocabulary part', () => {
    expect(partCount(part('l~v1', { words: words(8) }), published)).toBe(8)
  })
  it('counts only grammar points with a published note', () => {
    expect(partCount(part('l~g', { grammar: ['shi', 'de', 'draft'] }), published)).toBe(2)
  })
  it('counts the sentences of the dialogue', () => {
    expect(partCount(part('l~d', { dialogue: dialogue(6) }), published)).toBe(6)
  })
  it('caps the review at 10 questions', () => {
    expect(partCount(part('l~t', { words: words(8), questions: [question, question], sentences: [sentence('我')] }), published)).toBe(10)
    expect(partCount(part('l~t', { words: words(3), questions: [question] }), published)).toBe(4)
  })
  it('counts speaking sentences with Han characters, at most 5', () => {
    const spoken = [sentence('你好'), sentence('hello'), ...Array.from({ length: 6 }, () => sentence('我'))]
    expect(partCount(part('l~s', { sentences: spoken }), published)).toBe(5)
    expect(partCount(part('l~s', { sentences: [sentence('你好'), sentence('ok')] }), published)).toBe(1)
  })
  it('has no count for a lesson that is not split into parts', () => {
    expect(partCount(part('l', { words: words(3) }), published)).toBeUndefined()
  })
})

describe('lessonMinutes', () => {
  const group = (parts: LessonContent[]): LessonGroup => ({ id: 'l', title: { vi: 'l' }, parts })
  it('adds a minute per word and half a minute per other item, rounded up to 5', () => {
    // 15 + (2 + 6 + 10) × 0.5 = 24 → 25
    const lesson = group([
      part('l~v1', { words: words(8) }),
      part('l~v2', { words: words(7) }),
      part('l~g', { grammar: ['shi', 'de'] }),
      part('l~d', { dialogue: dialogue(6) }),
      part('l~t', { words: words(15), questions: [question] }),
      part('l~s', { sentences: [sentence('你好')] }),
    ])
    expect(lessonMinutes(lesson, published)).toBe(25)
  })
  it('is at least 5 minutes', () => {
    expect(lessonMinutes(group([part('l~v1', { words: words(1) })]), published)).toBe(5)
  })
  it('ignores unpublished grammar and the optional speaking part', () => {
    expect(lessonMinutes(group([part('l~g', { grammar: Array.from({ length: 40 }, (_, i) => `x${i}`) }), part('l~s', { sentences: Array.from({ length: 50 }, () => sentence('我')) })]), published)).toBe(5)
  })
})
