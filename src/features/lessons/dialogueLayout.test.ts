import { describe, expect, it } from 'vitest'
import type { ReadingContent } from '../content/reading.ts'
import { dialogueTurns, wordAt } from './dialogueLayout.ts'

const w = (...texts: string[]) => ({ words: texts.map((text) => ({ text })), translation: { vi: 'x' } })
const reading = (paragraphs: ReadingContent['paragraphs']) => ({ title: w('t'), level: null, tags: [], paragraphs, questions: [], vocabulary: [] }) as ReadingContent

describe('dialogueTurns', () => {
  it('two speakers: the second one on the other side, names on a paragraph first line only', () => {
    const turns = dialogueTurns(
      reading([
        { speaker: w('王'), sentences: [w('你', '好'), w('我', '姓', '王')] },
        { speaker: w('李'), sentences: [w('你好')] },
        { speaker: w('王'), sentences: [w('再见')] },
      ]),
    )
    expect(turns.map((t) => [t.text, t.speakerName, t.speakerIndex, t.side, t.showSpeaker])).toEqual([
      ['你好', '王', 0, 'start', true],
      ['我姓王', '王', 0, 'start', false],
      ['你好', '李', 1, 'end', true],
      ['再见', '王', 0, 'start', true],
    ])
  })

  it('three speakers all on one side', () => {
    const turns = dialogueTurns(reading([{ speaker: w('A'), sentences: [w('一')] }, { speaker: w('B'), sentences: [w('二')] }, { speaker: w('C'), sentences: [w('三')] }]))
    expect(turns.map((t) => t.side)).toEqual(['start', 'start', 'start'])
  })

  it('a paragraph without a speaker has no name', () => {
    const [turn] = dialogueTurns(reading([{ sentences: [w('你好')] }]))
    expect(turn).toMatchObject({ speaker: null, speakerName: '', speakerIndex: -1, side: 'start', showSpeaker: false })
  })
})

describe('wordAt', () => {
  const words = [{ text: '王老师' }, { text: '好' }, { text: '！' }]
  it('finds the word holding a character, not punctuation or past the end', () => {
    expect(wordAt(words, 0)).toBe(0)
    expect(wordAt(words, 2)).toBe(0)
    expect(wordAt(words, 3)).toBe(1)
    expect(wordAt(words, 4)).toBe(-1)
    expect(wordAt(words, 99)).toBe(-1)
    expect(wordAt(words, -1)).toBe(-1)
  })
  it('counts UTF-16 units like the speech boundary event', () => {
    expect(wordAt([{ text: '𠮷' }, { text: '好' }], 2)).toBe(1)
  })
})

describe('wordAt in Korean', () => {
  it('finds a Hangul word, not the punctuation', () => {
    const words = [{ text: '사과를' }, { text: '먹어요' }, { text: '.' }]
    expect(wordAt(words, 4)).toBe(1)
    expect(wordAt(words, 6)).toBe(-1)
  })
})
