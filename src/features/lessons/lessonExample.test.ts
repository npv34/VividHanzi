import { describe, expect, it } from 'vitest'
import type { CourseContent, LessonSentence } from '../content/course.ts'
import type { StudyItem } from '../dictionary/studyItem.ts'
import { lessonExample } from './lessonExample.ts'

const line = (vi: string, ...words: (string | [string, string])[]): LessonSentence =>
  ({ words: words.map((w) => (Array.isArray(w) ? { text: w[0], base: w[1] } : { text: w })), translation: { vi } }) as LessonSentence
const course = {
  title: { vi: '' }, description: { vi: '' }, level: 1,
  chapters: [{ id: 'c', title: { vi: '' }, lessons: [
    { id: 'l1', title: { vi: '' }, words: [], grammar: [], questions: [], sentences: [line('Tôi là học sinh', '我', '是', '学生')],
      dialogue: { title: line(''), level: null, tags: [], paragraphs: [{ sentences: [line('Xin chào!', '你好', '！'), line('Chào cô', '你好', '老师')] }] } },
    { id: 'l2', title: { vi: '' }, words: [], grammar: [], questions: [], dialogue: null, sentences: [line('Ăn táo', ['사과를', '사과'], '먹어요')] },
  ] }],
} as unknown as CourseContent
const item = (hanzi: string, kind: 'word' | 'character' = 'word') => ({ kind, entry: { hanzi } }) as unknown as StudyItem
const found = (...args: Parameters<typeof item>) => lessonExample(item(...args), [{ course }])?.translation.vi

describe('lessonExample', () => {
  it('finds the word in a model sentence, else in a dialogue line that says more than the word', () => {
    expect(found('学生')).toBe('Tôi là học sinh')
    expect(found('你好')).toBe('Chào cô')
  })
  it('finds a Korean word by the form it takes, and a character inside a word', () => {
    expect(found('사과')).toBe('Ăn táo')
    expect(found('师', 'character')).toBe('Chào cô')
  })
  it('is nothing for part of another word, or without courses', () => {
    expect(found('学')).toBeUndefined()
    expect(lessonExample(item('学生'), [])).toBeUndefined()
  })
})
