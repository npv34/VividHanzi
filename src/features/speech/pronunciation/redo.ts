import { HANGUL } from '../../../languages/script.ts'
import { getSyllableTone, splitSyllables } from '../../../lib/tones.ts'
import type { LessonSentence } from '../../content/course.ts'
import { sentenceTarget } from './target.ts'

/** Longer than this it is a sentence given as one word, not a word. */
const LONGEST_WORD = 4

/** What to say again to put one character right. */
export interface Redo {
  text: string
  /** The word as a sentence of its own, to check. */
  sentence: LessonSentence
  /** The place in the whole sentence of its first character (Korean: of the word). */
  first: number
}

const isHan = (char: string) => /\p{Script=Han}/u.test(char)

/**
 * The word character `index` is in: a learner practises 喜欢, not a lone 欢. Null when it cannot be
 * practised outside its sentence: its tone changes with its neighbours, it is a neutral tone on its
 * own, or the text was never split into words. For Korean, `index` counts words.
 */
export function redoOf(sentence: LessonSentence, index: number): Redo | null {
  const all = sentence.words.map((word) => word.text).join('')
  if (HANGUL.test(all)) {
    const text = all.split(/\s+/).filter((word) => HANGUL.test(word))[index]?.replace(/[^\p{Script=Hangul}]/gu, '')
    return text ? { text, sentence: { words: [{ text }], translation: { vi: '' } }, first: index } : null
  }
  const said = sentenceTarget(sentence)?.words.flatMap((word) => word.syllables.map(({ tone }) => tone))
  if (!said) return null
  let first = 0
  for (const word of sentence.words) {
    const length = [...word.text].filter(isHan).length
    if (index < first + length) {
      if (!word.pinyin || length > LONGEST_WORD) return null
      const tones = splitSyllables(word.pinyin).map(getSyllableTone)
      if (length === 1 && tones[0] === 5) return null
      const text = [...word.text].filter(isHan).join('')
      const alone: LessonSentence = { words: [{ text, pinyin: word.pinyin }], translation: { vi: '' } }
      const aloneTones = sentenceTarget(alone)?.words.flatMap((w) => w.syllables.map(({ tone }) => tone))
      return aloneTones?.every((tone, i) => tone === said[first + i]) ? { text, sentence: alone, first } : null
    }
    first += length
  }
  return null
}
