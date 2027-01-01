import { describe, expect, it } from 'vitest'
import type { LessonSentence } from '../../content/course.ts'
import { redoOf } from './redo.ts'

const sentence = (...words: [text: string, pinyin?: string][]): LessonSentence => ({ words: words.map(([text, pinyin]) => ({ text, ...(pinyin && { pinyin }) })), translation: { vi: '' } })

describe('redoOf', () => {
  it('a word of one character is said again alone', () => {
    expect(redoOf(sentence(['我', 'wǒ'], ['家', 'jiā'], ['有', 'yǒu'], ['四', 'sì'], ['口', 'kǒu']), 3)).toMatchObject({ text: '四', first: 3, sentence: { words: [{ text: '四', pinyin: 'sì' }] } })
  })

  it('a character of a longer word is said again with its word', () => {
    expect(redoOf(sentence(['我', 'wǒ'], ['喜欢', 'xǐ huan'], ['茶', 'chá']), 2)).toMatchObject({ text: '喜欢', first: 1 })
  })

  it('the same character twice: each has its own word', () => {
    const twice = sentence(['是', 'shì'], ['不', 'bú'], ['是', 'shì'])
    expect(redoOf(twice, 0)?.first).toBe(0)
    expect(redoOf(twice, 2)?.first).toBe(2)
  })

  it('a tone changed by the next word cannot be said alone: the whole sentence again', () => {
    // 很 is said with tone 2 before 好
    expect(redoOf(sentence(['很', 'hěn'], ['好', 'hǎo']), 0)).toBeNull()
    expect(redoOf(sentence(['很', 'hěn'], ['好', 'hǎo']), 1)).toMatchObject({ text: '好' })
  })

  it('nor can a lone neutral tone, or a long example given as one word', () => {
    expect(redoOf(sentence(['好', 'hǎo'], ['吗', 'ma']), 1)).toBeNull()
    expect(redoOf(sentence(['我家有四口人', 'wǒ jiā yǒu sì kǒu rén']), 3)).toBeNull()
  })

  it('Korean goes by words', () => {
    expect(redoOf(sentence(['주말에'], [' '], ['영화를'], [' '], ['봐요'], ['.']), 1)).toMatchObject({ text: '영화를', first: 1 })
  })
})
