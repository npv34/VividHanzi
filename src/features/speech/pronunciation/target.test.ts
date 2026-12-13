import { describe, expect, it } from 'vitest'
import type { LessonSentence } from '../../content/course.ts'
import fixtures from './target.fixtures.json'
import { referenceFromPinyin, sentenceReading, sentenceTarget } from './target.ts'

describe('referenceFromPinyin matches Pronunciada 1.3.1', () => {
  it.each(fixtures.map((f) => [f.text, f] as const))('%s', (_, f) => {
    if ('error' in f) expect(() => referenceFromPinyin(f.reading, f.text)).toThrow()
    else expect(referenceFromPinyin(f.reading, f.text)).toEqual(f.target)
  })
})

it("joins a word's syllables with an apostrophe and erhua r with nothing", () => {
  expect(
    sentenceReading([
      { text: '你好', pinyin: 'nǐ hǎo' },
      { text: '！' },
      { text: '哪儿', pinyin: 'nǎ r' },
    ]),
  ).toEqual({ reading: "nǐ'hǎo ！ nǎr", text: '你好！哪儿' })
})

describe('sentenceTarget', () => {
  const sentence = (words: LessonSentence['words']): LessonSentence => ({ words, translation: { vi: '', en: '' } })

  it('is null for erhua, where the syllable count differs from the characters', () => {
    expect(sentenceTarget(sentence([{ text: '有点儿', pinyin: 'yǒu diǎn r' }]))).toBeNull()
  })

  it('is null for text it cannot read', () => {
    expect(sentenceTarget(sentence([{ text: 'K' }, { text: '歌', pinyin: 'gē' }]))).toBeNull()
  })

  it('is a target otherwise', () => {
    const target = sentenceTarget(sentence([{ text: '你好', pinyin: 'nǐ hǎo' }]))
    expect(target?.words.flatMap((w) => w.syllables.map((s) => s.tone))).toEqual([2, 3])
  })
})
