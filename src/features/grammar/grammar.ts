import { removeToneMarks } from '../../lib/pinyin.ts'
import { grammarVi } from '../../data/grammarVi.ts'
import { HANGUL } from '../../languages/script.ts'
import type { ReadingContentWord } from '../content/reading.ts'
import type { ContentLanguage } from '../content/types.ts'
import type { StudyItem } from '../dictionary/studyItem.ts'
import type { GrammarNote, GrammarPoint } from './types.ts'

/**
 * Grammar notes for an entry.
 *
 * - A character always shows them: its entry covers all its readings.
 * - A word, only if it is read as in that use (ignoring tone): 得 "de"
 *   yes, 得 "děi" (to have to) no; 过 "guò" yes, because the experiential
 *   过 is the same verb without the tone.
 * - Entries listed in `alsoShownOn` always show it: 但是 shows 虽然...但是.
 */
export function getGrammarPoints<T extends { word: string; pinyin: string; alsoShownOn?: readonly string[] }>(
  item: StudyItem,
  points: readonly T[],
): T[] {
  const { hanzi } = item.entry
  return points.filter(
    (point) =>
      (point.word === hanzi &&
        (item.kind === 'character' || removeToneMarks(item.entry.pinyin) === point.pinyin)) ||
      point.alsoShownOn?.includes(hanzi) === true,
  )
}

/** The ways a note's word is written: "은/는" is 은 or 는, "-았어요" is 았어요. */
export const formsOf = (word: string): string[] =>
  word
    .split('/')
    .map((form) => form.trim().replace(/^[-~]|[-~]$/gu, ''))
    .filter((form) => form !== '')

/** Without tones or spaces: a sentence may write "suīrán", a note "sui ran". */
const readingOf = (pinyin: string) => removeToneMarks(pinyin).toLowerCase().replace(/\s/gu, '')

/**
 * The note that explains one of these words of a sentence. A Korean particle or ending is written joined to its word
 * (저는). Of two notes on the same word (the two uses of 了) neither: nothing says which one the sentence uses.
 */
export function noteAbout(words: readonly ReadingContentWord[], notes: readonly GrammarNote[]): GrammarNote | undefined {
  const isAbout = (note: GrammarNote) =>
    words.some(
      ({ text, pinyin }) =>
        note.alsoShownOn?.includes(text) ||
        formsOf(note.word).some((form) =>
          HANGUL.test(form) ? text.endsWith(form) : text === form && (!pinyin || !note.pinyin || readingOf(pinyin) === readingOf(note.pinyin)),
        ),
    )
  return notes.find((note) => isAbout(note) && !notes.some((other) => other.id !== note.id && other.word === note.word))
}

export function fromBundledPoint(point: GrammarPoint, language: ContentLanguage = 'en'): GrammarNote {
  const translated = language === 'vi' ? grammarVi[point.id] : undefined
  return {
    id: point.id,
    word: point.word,
    pinyin: point.pinyin,
    ...(point.alsoShownOn ? { alsoShownOn: point.alsoShownOn } : {}),
    title: translated?.title ?? point.title,
    pattern: translated?.pattern ?? point.pattern,
    explanation: translated?.explanation ?? point.explanation,
    examples: point.examples.map((example, index) => ({
      zh: example.zh,
      translation: translated?.examples[index] ?? example.en,
      tatoeba: { id: example.tatoebaId, author: example.author },
    })),
    reference: point.reference,
  }
}
