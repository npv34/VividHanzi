import { splitSyllables } from '../../../lib/tones.ts'
import { HANGUL } from '../../../languages/script.ts'
import type { LessonSentence } from '../../content/course.ts'

/** A piece of a sentence that is shown, tapped and marked on its own: a Chinese character, a Korean word, or punctuation. */
export interface SaidUnit {
  text: string
  pinyin?: string
  /** Which of the checker's results are about it: characters in Chinese, words in Korean; none for punctuation. */
  indexes: number[]
}

const isHan = (char: string) => /\p{Script=Han}/u.test(char)

/** The units of a sentence, in order. A word whose pinyin does not match its characters stays in one piece. */
export function saidUnits(sentence: LessonSentence): SaidUnit[] {
  const text = sentence.words.map((word) => word.text).join('')
  let next = 0
  if (HANGUL.test(text)) return text.split(/\s+/).flatMap((word) => (word ? [{ text: word, indexes: HANGUL.test(word) ? [next++] : [] }] : []))
  return sentence.words.flatMap((word): SaidUnit[] => {
    const chars = [...word.text]
    const syllables = splitSyllables(word.pinyin ?? '')
    const han = chars.filter(isHan).length
    if (han > 0 && word.pinyin && syllables.length !== han) return [{ text: word.text, pinyin: word.pinyin, indexes: Array.from({ length: han }, () => next++) }]
    let said = 0
    return chars.flatMap((char) => (char.trim() === '' ? [] : isHan(char) ? [{ text: char, ...(word.pinyin && { pinyin: syllables[said++]! }), indexes: [next++] }] : [{ text: char, indexes: [] }]))
  })
}
