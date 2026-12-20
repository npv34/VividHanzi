import type { LessonWord } from '../../../../src/features/content/course.ts'
import { emptyReading, type ReadingContent, type ReadingContentSentence, type ReadingContentWord } from '../../../../src/features/content/reading.ts'

// A speaker's name, not a time (3:30에 만나요): it starts with no digit
const SPEAKER_LINE = /^([^\s:：\d][^\s:：]{0,9})[:：]\s*(.+)$/u
const SENTENCE_BREAK = /(?<=[.!?…])\s+/u
// Punctuation at either end of a space-separated chunk: 먹어요. → 먹어요 + .
const CHUNK = /^([.,!?…"'“”‘’()]*)(.*?)([.,!?…"'“”‘’()]*)$/su

/** The longest vocabulary word the chunk starts with: 사과를 → 사과, not 사. */
function baseOf(text: string, vocab: readonly LessonWord[]): string | undefined {
  let best: string | undefined
  for (const { text: word } of vocab) {
    if (text.startsWith(word) && word.length > (best?.length ?? 0)) best = word
  }
  return best
}

function wordOf(text: string, vocab: readonly LessonWord[]): ReadingContentWord {
  const base = baseOf(text, vocab)
  return base ? { text, base } : { text }
}

/** One line of Korean → words split on spaces, each linked to its vocabulary word, for the teacher to correct. */
export function draftKoreanSentence(line: string, vocab: readonly LessonWord[]): ReadingContentSentence {
  const words: ReadingContentWord[] = []
  for (const [i, chunk] of line.trim().split(/\s+/u).filter(Boolean).entries()) {
    // Korean is written with spaces: kept as a word of its own, so the sentence joins back as written
    if (i > 0) words.push({ text: ' ' })
    const [, before = '', core = '', after = ''] = CHUNK.exec(chunk) ?? []
    if (before) words.push({ text: before })
    if (core) words.push(wordOf(core, vocab))
    if (after) words.push({ text: after })
  }
  return { words, translation: { vi: '' } }
}

/** Pasted Korean dialogue → a draft reading: a paragraph per line, "민수: …" making its speaker. */
export function draftKoreanReading(input: { title: string; body: string }, vocab: readonly LessonWord[]): ReadingContent {
  const paragraphs = input.body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const speaker = SPEAKER_LINE.exec(line)
      const sentences = (speaker ? speaker[2]! : line).split(SENTENCE_BREAK).map((s) => draftKoreanSentence(s, vocab))
      return speaker ? { speaker: draftKoreanSentence(speaker[1]!, vocab), sentences } : { sentences }
    })
  return { ...emptyReading(), title: draftKoreanSentence(input.title, vocab), paragraphs }
}

/**
 * A vocabulary word retyped from `before` to `after` (or added: `before` is empty): words pointing at it follow,
 * and words with no base that start with it link to it. Other bases stay, even one the teacher cleared or picked
 * by hand; an emptied word keeps its bases, so validation reports them.
 */
export function followRename(sentence: ReadingContentSentence, before: string, after: string): ReadingContentSentence {
  if (after === '') return sentence
  return {
    ...sentence,
    words: sentence.words.map((word) => {
      if (before !== '' && word.base === before) return { ...word, base: after }
      if (word.base === undefined && word.text.startsWith(after)) return { ...word, base: after }
      return word
    }),
  }
}
