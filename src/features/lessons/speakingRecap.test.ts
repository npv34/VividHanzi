import { describe, expect, it } from 'vitest'
import { recapOf, type Reading } from './speakingRecap.ts'

const char = (text: string, expected: number, ok = true) => ({ char: text, pinyin: `p${text}`, expected, ok })
const reading = (...parts: Reading['parts']): Reading => ({ parts, latest: parts, fixed: [] })

describe('recapOf', () => {
  it('counts the sentences right at once and the characters put right since', () => {
    const recap = recapOf([reading(char('我', 3), char('四', 4)), { ...reading(char('是', 4, false), char('好', 3)), fixed: [0] }, reading(char('去', 4, false))])
    expect(recap).toMatchObject({ total: 3, good: 1, fixed: 1 })
    // What was put right is not for practice any more
    expect(recap.again).toEqual([{ text: '去', pinyin: 'p去', sentence: 2, index: 0 }])
  })

  it('counts each tone as it was first said, and leaves out one said fewer than three times', () => {
    const recap = recapOf([{ ...reading(char('四', 4, false), char('是', 4), char('去', 4), char('我', 3)), fixed: [0] }])
    expect(recap.tones).toEqual([{ tone: 4, right: 2, total: 3 }])
  })

  it('a sentence read right the second time is right, with nothing left to practise', () => {
    expect(recapOf([{ ...reading(char('四', 4, false)), rightLater: true }])).toMatchObject({ good: 1, again: [] })
  })

  it('names each character to practise once, six at most', () => {
    const many = ['一', '二', '三', '四', '五', '六', '七', '一'].map((text) => char(text, 1, false))
    expect(recapOf([reading(...many)]).again.map(({ text }) => text)).toEqual(['一', '二', '三', '四', '五', '六'])
  })

  it('Korean words have no tones', () => {
    const recap = recapOf([reading({ word: '주말에', ok: false }, { word: '봐요', ok: true }, { word: '해요', ok: true })])
    expect(recap.tones).toEqual([])
    expect(recap.again).toEqual([{ text: '주말에', sentence: 0, index: 0 }])
  })
})
