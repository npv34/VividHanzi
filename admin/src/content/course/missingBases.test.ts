import { describe, expect, it } from 'vitest'
import type { CourseContent, LessonContent } from '../../../../src/features/content/course.ts'
import type { ReadingContent } from '../../../../src/features/content/reading.ts'
import { addMissingBases, missingBases } from './missingBases.ts'

const said = (...words: { text: string; base?: string }[]) => ({ words, translation: { vi: 'x' } })
const dialogue = { title: said({ text: '대화' }), level: null, tags: [], questions: [], vocabulary: [], paragraphs: [{ speaker: said({ text: '민수' }), sentences: [said({ text: '주말에', base: '주말' }, { text: ' ' }, { text: '영화를', base: '영화' })] }] } as unknown as ReadingContent
const lesson = (over: Partial<LessonContent> = {}): LessonContent => ({ id: 'l1', title: { vi: 'B' }, words: [], vocab: [{ text: '영화', meaning: { vi: 'phim' } }], grammar: [], sentences: [said({ text: '옷을', base: '옷' }), said({ text: '옷은', base: '옷' })], dialogue, questions: [], ...over })
const course = (l: LessonContent, language: 'ko' | 'zh' = 'ko') => ({ title: { vi: 'K' }, description: { vi: '' }, level: null, language, chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [l] }] }) as unknown as CourseContent

describe('missingBases', () => {
  it('lists once each base word the sentences and dialogue point at that the vocab lacks', () => {
    expect(missingBases(lesson())).toEqual(['옷', '주말'])
  })
})

describe('addMissingBases', () => {
  it('adds them to the lesson vocab with no meaning yet, so the AI fill can write it', () => {
    const { course: fixed, added } = addMissingBases(course(lesson()))
    expect(added).toBe(2)
    expect(fixed.chapters[0]!.lessons[0]!.vocab).toEqual([{ text: '영화', meaning: { vi: 'phim' } }, { text: '옷', meaning: { vi: '' } }, { text: '주말', meaning: { vi: '' } }])
  })
  it('leaves a Chinese course alone', () => {
    const c = course(lesson(), 'zh')
    expect(addMissingBases(c)).toEqual({ course: c, added: 0 })
  })
})
