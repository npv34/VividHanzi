import { describe, expect, it } from 'vitest'
import type { LessonSentence } from '../../content/course.ts'
import { saidUnits } from './saidUnits.ts'

const sentence = (...words: LessonSentence['words']): LessonSentence => ({ words, translation: { vi: '' } })

describe('saidUnits', () => {
  it('gives each character its syllable, counted over the sentence; punctuation has none', () => {
    expect(saidUnits(sentence({ text: '我', pinyin: 'wǒ' }, { text: '喜欢', pinyin: 'xǐ huan' }, { text: '。' }))).toEqual([
      { text: '我', pinyin: 'wǒ', indexes: [0], word: 0 },
      { text: '喜', pinyin: 'xǐ', indexes: [1], word: 1 },
      { text: '欢', pinyin: 'huan', indexes: [2], word: 1 },
      { text: '。', indexes: [] },
    ])
  })

  it('reads a whole example given as one word', () => {
    expect(saidUnits(sentence({ text: '你好！', pinyin: 'nǐ hǎo' })).map((unit) => unit.pinyin)).toEqual(['nǐ', 'hǎo', undefined])
  })

  it('keeps a word in one piece when its pinyin does not match, and counts on after it', () => {
    expect(saidUnits(sentence({ text: '花儿', pinyin: 'huār' }, { text: '好', pinyin: 'hǎo' }))).toEqual([
      { text: '花儿', pinyin: 'huār', indexes: [0, 1], word: 0 },
      { text: '好', pinyin: 'hǎo', indexes: [2], word: 1 },
    ])
  })

  it('Korean goes by words, as the checker does', () => {
    expect(saidUnits(sentence({ text: '주말에' }, { text: ' ' }, { text: '봐요' }, { text: '.' }))).toEqual([
      { text: '주말에', indexes: [0] },
      { text: '봐요.', indexes: [1] },
    ])
  })
})
