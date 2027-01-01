import { describe, expect, it } from 'vitest'
import type { LessonSentence } from '../../content/course.ts'
import { judgeKorean, judgeTones } from './judge.ts'
import type { ScoreResult } from './scorer.ts'

const sentence: LessonSentence = {
  words: [{ text: '我', pinyin: 'wǒ' }, { text: '四', pinyin: 'sì' }, { text: '。' }],
  translation: { vi: '', en: '' },
}
const syl = (text: string, tone_expected: number, tone_heard: number, tone_prob: number) => ({ text, tone_expected, tone_heard, tone_prob, start: 0, end: 0 })
const result = (wo: number, si: number, prob = 0.9, omitted = false): ScoreResult => ({
  prob,
  words: [
    { text: '我', prob: 0.9, start: 0, end: 0, omitted, syllables: [syl('我', 3, 3, wo)] },
    { text: '四', prob: 0.9, start: 0, end: 0, omitted: false, syllables: [syl('四', 4, 1, si)] },
  ],
})

describe('judgeTones', () => {
  it('marks 四 wrong at tone_prob 0.03 and 我 right at 0.10', () => {
    const v = judgeTones(result(0.1, 0.03), sentence)
    expect(v.status).toBe('mistakes')
    expect(v.chars![0]!.ok).toBe(true)
    expect(v.chars![1]).toEqual({ char: '四', pinyin: 'sì', ok: false, expected: 4, heard: 1, written: 4, start: 0, end: 0 })
  })
  it('counts 0.07 as right', () => {
    expect(judgeTones(result(0.07, 0.07), sentence).status).toBe('good')
  })
  it('prob 0.4 is unclear', () => {
    expect(judgeTones(result(0.9, 0.9, 0.4), sentence)).toEqual({ status: 'unclear' })
  })
  it('an omitted word is unclear', () => {
    expect(judgeTones(result(0.9, 0.9, 0.9, true), sentence).status).toBe('unclear')
  })
  it('all at or above 0.1 is good with every char ok', () => {
    const v = judgeTones(result(0.1, 0.9), sentence)
    expect(v.status).toBe('good')
    expect(v.chars!.every((c) => c.ok)).toBe(true)
  })
  it('a syllable count that differs from the Han count leaves chars out', () => {
    const r = result(0.9, 0.9)
    r.words.pop()
    expect(judgeTones(r, sentence).chars).toBeUndefined()
  })
})

describe('judgeTones for a single word', () => {
  // 四 read as 丝 (heard 1) at 0.06, the sentence threshold would miss it
  it('marks a heard different tone below 0.4 wrong', () => {
    const v = judgeTones(result(0.9, 0.35), sentence, 'word')
    expect(v.status).toBe('mistakes')
    expect(v.chars![1]!.ok).toBe(false)
  })
  it('keeps the expected tone right even at a low tone_prob', () => {
    // 我 heard 3 as expected: low confidence alone is not an error
    expect(judgeTones(result(0.2, 0.9), sentence, 'word').status).toBe('good')
  })
  it('counts a different heard tone at 0.4 or more as right', () => {
    expect(judgeTones(result(0.9, 0.4), sentence, 'word').status).toBe('good')
  })

  it('gives the sentence a score from 0 to 100, none when unclear', () => {
    expect(judgeTones(result(0.1, 0.1, 0.956), sentence).score).toBe(96)
    expect(judgeTones(result(0.1, 0.03, 0.81), sentence).score).toBe(81)
    expect(judgeTones(result(0.1, 0.1, 0.4), sentence).score).toBeUndefined()
  })
})

describe('judgeKorean', () => {
  const word = (text: string, score: number, omitted = false) => ({ text, prob: 0.9, start: 0, end: 0, omitted, score, syllables: [] })
  it('is unclear when the sentence was not heard, or a word left out', () => {
    expect(judgeKorean({ prob: 0.09, words: [word('저는', 7), word('학생이에요', 8)] })).toEqual({ status: 'unclear' })
    expect(judgeKorean({ prob: 0.8, words: [word('저는', 0, true), word('학생이에요', 9)] })).toEqual({ status: 'unclear' })
  })
  it('is good with every word clear, and marks a word below 7 out of 10', () => {
    expect(judgeKorean({ prob: 0.99, words: [word('안녕하세요', 10)] })).toEqual({ status: 'good', words: [{ word: '안녕하세요', ok: true, start: 0, end: 0 }], score: 99 })
    expect(judgeKorean({ prob: 0.76, words: [word('주말에', 6), word('봐요', 10)] })).toEqual({
      status: 'mistakes',
      words: [{ word: '주말에', ok: false, start: 0, end: 0 }, { word: '봐요', ok: true, start: 0, end: 0 }],
      score: 76,
    })
  })
})
