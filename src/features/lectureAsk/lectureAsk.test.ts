import { describe, expect, it } from 'vitest'
import type { AskBlock, SayBlock } from '../content/lecture.ts'
import { blockText } from './lectureAsk.ts'

const say: SayBlock = {
  type: 'say',
  text: { vi: 'Thanh 3 xuống rồi lên.', en: 'Tone 3 dips, then rises.' },
  examples: [{ zh: '你好', pinyin: 'nǐ hǎo', meaning: { vi: 'xin chào', en: 'hello' } }],
}
const ask: AskBlock = {
  type: 'ask',
  question: { prompt: { vi: 'Thanh mấy?', en: 'Which tone?' }, options: [{ vi: 'Thanh 3', en: 'Tone 3' }, { vi: 'Thanh 4', en: 'Tone 4' }], answer: 0 },
  listen: '马',
  explain: { vi: 'Xuống rồi lên.', en: 'Down, then up.' },
}

describe('blockText', () => {
  it('gives a talk with its examples, in the learner language', () => {
    expect(blockText(say, 'vi')).toBe('Thanh 3 xuống rồi lên.\n你好 (nǐ hǎo): xin chào')
    expect(blockText(say, 'en')).toBe('Tone 3 dips, then rises.\n你好 (nǐ hǎo): hello')
  })

  it('gives the note of an example', () => {
    const noted: SayBlock = { ...say, examples: [{ ...say.examples[0]!, note: { vi: 'Câu chào hằng ngày.', en: 'An everyday greeting.' } }] }
    expect(blockText(noted, 'vi')).toBe('Thanh 3 xuống rồi lên.\n你好 (nǐ hǎo): xin chào\nCâu chào hằng ngày.')
  })

  it('gives a quiz with its options, the right answer and the explanation', () => {
    expect(blockText(ask, 'en')).toBe('Which tone?\n1. Tone 3\n2. Tone 4\nRight answer: Tone 3\nExplanation: Down, then up.')
  })

  it('stays within what the server takes for a block at maximum size', () => {
    const long = 'a'.repeat(600)
    const full: SayBlock = {
      type: 'say',
      text: { vi: long, en: long },
      examples: Array.from({ length: 4 }, () => ({ zh: '你'.repeat(40), pinyin: 'nǐ '.repeat(40), meaning: { vi: long, en: long }, note: { vi: 'a'.repeat(400) } })),
    }
    expect(blockText(full, 'vi').length).toBeLessThanOrEqual(3000)
  })
})
