import { describe, expect, it } from 'vitest'
import type { LessonWord } from '../../../../src/features/content/course.ts'
import { draftKoreanReading, draftKoreanSentence, linkBases } from './koreanDraft.ts'

const vocab: LessonWord[] = [
  { text: '사', meaning: { vi: 'bốn' } },
  { text: '사과', meaning: { vi: 'quả táo' } },
  { text: '먹다', meaning: { vi: 'ăn' } },
]

describe('draftKoreanSentence', () => {
  it('splits on spaces, links the longest vocabulary prefix, and splits off end punctuation', () => {
    expect(draftKoreanSentence('사과를 먹어요.', vocab)).toEqual({
      words: [{ text: '사과를', base: '사과' }, { text: '먹어요' }, { text: '.' }],
      translation: { vi: '' },
    })
  })
  it('splits quotes and marks off a word, roughly', () => {
    expect(draftKoreanSentence('"네!"', []).words.map((w) => w.text)).toEqual(['"', '네', '!"'])
  })
})

describe('draftKoreanReading', () => {
  it('makes a paragraph per line, with its speaker and sentences', () => {
    const reading = draftKoreanReading({ title: '인사', body: '민수: 안녕하세요. 만나서 반가워요!\n지수: 네.' }, [])
    expect(reading.title.words.map((w) => w.text)).toEqual(['인사'])
    expect(reading.paragraphs).toHaveLength(2)
    expect(reading.paragraphs[0]!.speaker?.words[0]?.text).toBe('민수')
    expect(reading.paragraphs[0]!.sentences).toHaveLength(2)
    expect(reading.paragraphs[0]!.sentences[1]!.words.at(-1)?.text).toBe('!')
  })
  it('leaves a line with no speaker without one', () => {
    expect(draftKoreanReading({ title: '', body: '좋아요.' }, []).paragraphs[0]!.speaker).toBeUndefined()
  })
})

describe('linkBases', () => {
  it('relinks a word whose base left the vocabulary (a word retyped: 사 → 사과), or drops it', () => {
    const sentence = { words: [{ text: '사과를', base: '사' }, { text: '배를', base: '배' }], translation: { vi: '' } }
    expect(linkBases(sentence, [{ text: '사과', meaning: { vi: 'táo' } }]).words).toEqual([{ text: '사과를', base: '사과' }, { text: '배를' }])
  })

  it('links words that have no base and keeps the ones the teacher set', () => {
    const sentence = { words: [{ text: '사과를' }, { text: '사과도', base: '사' }], translation: { vi: '' } }
    expect(linkBases(sentence, vocab).words).toEqual([{ text: '사과를', base: '사과' }, { text: '사과도', base: '사' }])
  })
})
