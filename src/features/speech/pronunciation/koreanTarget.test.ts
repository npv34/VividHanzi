import { describe, expect, it } from 'vitest'
import { koreanSentenceTarget, referenceFromHangul } from './koreanTarget.ts'
import fixtures from './koreanTarget.fixtures.json'

describe('referenceFromHangul (port of pronunciada/text/ko.py)', () => {
  it.each(fixtures.map((f) => [f.text, f] as const))('%s', (_, f) => {
    expect(referenceFromHangul(f.text)).toEqual(f.target)
  })
})

describe('koreanSentenceTarget', () => {
  const sentence = (...texts: string[]) => ({ words: texts.map((text) => ({ text })), translation: { vi: '' } })
  it('reads the sentence as written, spaces included', () => {
    expect(koreanSentenceTarget(sentence('저는', ' ', '학생이에요', '.'))).toEqual(referenceFromHangul('저는 학생이에요.'))
  })
  it('puts back the space between words a sentence stores without one', () => {
    expect(koreanSentenceTarget(sentence('사과를', '먹어요', '.'))).toEqual(referenceFromHangul('사과를 먹어요.'))
  })
  it('has none for a sentence with no Hangul', () => {
    expect(koreanSentenceTarget(sentence('你好'))).toBeNull()
    expect(koreanSentenceTarget(sentence('!'))).toBeNull()
  })
})
