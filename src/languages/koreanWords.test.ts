import { describe, expect, it } from 'vitest'
import type { CourseContent, LessonContent } from '../features/content/course.ts'
import { asStudyCourse, itemLanguage, koreanStudyWords } from './koreanWords.ts'

const lesson = (id: string, vocab: LessonContent['vocab']): LessonContent => ({ id, title: { vi: id }, words: [], vocab, grammar: [], sentences: [], dialogue: null, questions: [] })
const course = (lessons: LessonContent[], language?: 'ko'): CourseContent => ({ title: { vi: 'K' }, description: { vi: '' }, level: null, chapters: [{ id: 'c', title: { vi: 'C' }, lessons }], ...(language && { language }) })

const korean = course(
  [
    lesson('l1', [{ text: '사과', meaning: { vi: 'quả táo' } }]),
    lesson('l2', [{ text: '사과', meaning: { vi: 'xin lỗi', en: 'apology' } }, { text: '배', meaning: { vi: 'lê' } }]),
  ],
  'ko',
)

describe('koreanStudyWords', () => {
  it('makes each vocabulary word a dictionary word once, in order', () => {
    expect(koreanStudyWords(korean)).toEqual([
      { id: '사과', hanzi: '사과', pinyin: '', meanings: { en: ['quả táo'], vi: ['quả táo'] } },
      { id: '배', hanzi: '배', pinyin: '', meanings: { en: ['lê'], vi: ['lê'] } },
    ])
  })
  it('gives nothing for a Chinese course', () => {
    expect(koreanStudyWords(course([lesson('l1', undefined)]))).toEqual([])
  })
})

describe('asStudyCourse', () => {
  it('lists a Korean lesson vocabulary as its words, each with that lesson\'s meaning', () => {
    const [l1, l2] = asStudyCourse(korean).chapters[0]!.lessons
    expect(l1!.words).toEqual(['word:사과'])
    expect(l1!.meanings).toEqual({ 'word:사과': { vi: 'quả táo' } })
    expect(l2!.words).toEqual(['word:사과', 'word:배'])
    expect(l2!.meanings!['word:사과']).toEqual({ vi: 'xin lỗi', en: 'apology' })
  })
  it('leaves a Chinese course as it is', () => {
    const zh = course([lesson('l1', undefined)])
    expect(asStudyCourse(zh)).toBe(zh)
  })
})

describe('itemLanguage', () => {
  it('is Korean for Hangul, Chinese otherwise', () => {
    expect(itemLanguage('word:사과')).toBe('ko')
    expect(itemLanguage('word:你好')).toBe('zh')
    expect(itemLanguage('char:好')).toBe('zh')
  })
})
