import { splitSyllables } from '../../../../src/lib/tones.ts'
import type {
  ReadingContent,
  ReadingContentSentence,
  ReadingContentWord,
} from '../../../../src/features/content/reading.ts'

const HAN = /\p{Script=Han}/u

/** Indices are 0-based: `p0-1` is the second sentence of the first paragraph. */
export type SentenceKey = 'title' | `p${number}-speaker` | `p${number}-${number}` | `q${number}`

function parseKey(key: SentenceKey): { paragraph: number; sentence: number | 'speaker' } | { question: number } | 'title' | undefined {
  if (key === 'title') return 'title'
  const question = /^q(\d+)$/.exec(key)
  if (question) return { question: Number(question[1]) }
  const sentence = /^p(\d+)-(speaker|\d+)$/.exec(key)
  if (!sentence) return undefined
  return { paragraph: Number(sentence[1]), sentence: sentence[2] === 'speaker' ? 'speaker' : Number(sentence[2]) }
}

export function getSentence(content: ReadingContent, key: SentenceKey): ReadingContentSentence | undefined {
  const parsed = parseKey(key)
  if (parsed === 'title') return content.title
  if (!parsed) return undefined
  if ('question' in parsed) return content.questions[parsed.question]
  const paragraph = content.paragraphs[parsed.paragraph]
  if (!paragraph) return undefined
  return parsed.sentence === 'speaker' ? paragraph.speaker : paragraph.sentences[parsed.sentence]
}

export function updateSentence(
  content: ReadingContent,
  key: SentenceKey,
  update: (sentence: ReadingContentSentence) => ReadingContentSentence,
): ReadingContent {
  const current = getSentence(content, key)
  const parsed = parseKey(key)
  if (!current || !parsed) return content
  const next = update(current)
  if (parsed === 'title') return { ...content, title: next }
  if ('question' in parsed) {
    return { ...content, questions: content.questions.map((q, i) => (i === parsed.question ? next : q)) }
  }
  return {
    ...content,
    paragraphs: content.paragraphs.map((paragraph, i) => {
      if (i !== parsed.paragraph) return paragraph
      if (parsed.sentence === 'speaker') return { ...paragraph, speaker: next }
      return { ...paragraph, sentences: paragraph.sentences.map((s, j) => (j === parsed.sentence ? next : s)) }
    }),
  }
}

function withWords(sentence: ReadingContentSentence, words: ReadingContentWord[]): ReadingContentSentence {
  return { ...sentence, words }
}

export function mergeWithNext(sentence: ReadingContentSentence, index: number): ReadingContentSentence {
  const first = sentence.words[index]
  const second = sentence.words[index + 1]
  if (!first || !second) return sentence
  const parts = [first, second]
  const complete = parts.every((part) => part.pinyin !== undefined || !HAN.test(part.text))
  const pinyin = parts.flatMap((part) => (part.pinyin ? [part.pinyin] : [])).join(' ')
  const merged: ReadingContentWord = { text: first.text + second.text }
  if (complete && pinyin !== '') merged.pinyin = pinyin
  const words = [...sentence.words]
  words.splice(index, 2, merged)
  return withWords(sentence, words)
}

export function splitWord(sentence: ReadingContentSentence, index: number): ReadingContentSentence {
  const word = sentence.words[index]
  if (!word) return sentence
  const characters = Array.from(word.text)
  if (characters.length <= 1) return sentence
  const syllables = word.pinyin ? splitSyllables(word.pinyin) : []
  let next = 0
  const parts = characters.map((character): ReadingContentWord => {
    if (!HAN.test(character)) return { text: character }
    const syllable = syllables[next++]
    return syllable ? { text: character, pinyin: syllable } : { text: character }
  })
  const words = [...sentence.words]
  words.splice(index, 1, ...parts)
  return withWords(sentence, words)
}

export function setWord(
  sentence: ReadingContentSentence,
  index: number,
  patch: Partial<ReadingContentWord>,
): ReadingContentSentence {
  const word = sentence.words[index]
  if (!word) return sentence
  const next: ReadingContentWord = { ...word, ...patch }
  if (next.pinyin === '' || next.pinyin === undefined) delete next.pinyin
  if (next.base === '' || next.base === undefined) delete next.base
  if (next.meaning && next.meaning.vi === '' && !next.meaning.en) delete next.meaning
  return withWords(sentence, sentence.words.map((w, i) => (i === index ? next : w)))
}

/** The meaning of a word with one language changed; an emptied English text is dropped. */
export function meaningWith(word: ReadingContentWord, language: 'vi' | 'en', value: string): ReadingContentWord['meaning'] {
  const vi = language === 'vi' ? value : (word.meaning?.vi ?? '')
  const en = language === 'en' ? value : word.meaning?.en
  return en === undefined || en === '' ? { vi } : { vi, en }
}
