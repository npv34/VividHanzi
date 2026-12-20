import type { SayBlock } from '../content/lecture.ts'
import { pickLocalizedWithLanguage } from '../content/localized.ts'
import type { ContentLanguage, LocalizedText } from '../content/types.ts'
import { SLOW_RATE } from '../speech/speech.ts'
import { HANGUL, STUDY_TEXT } from '../../languages/script.ts'

/** One thing the teacher reads in one voice, and where it stands on screen. */
export interface LectureSegment {
  lang: 'vi' | 'zh' | 'ko'
  text: string
  rate?: number
  /** Index of the example; none for the talk. */
  example?: number
  part: 'text' | 'zh' | 'note' | 'meaning'
  /** Where `text` starts in the part as shown. */
  at: number
}

// With the mark that ends it: the voice needs a ？ to ask. Hangul runs are Korean (a Korean course's lecture)
const CHINESE_RUN = /\p{Script=Han}+(?:[\s，。、！？；：,.!?;:…]+\p{Script=Han}+)*[，。、！？；：,.!?;:…]*|\p{Script=Hangul}+(?:[\s,.!?;:…]+\p{Script=Hangul}+)*[.!?…]*/gu
const LEADING_MARKS = /^(?:[\p{P}\p{Extended_Pictographic}\s]|️|‍)+/u
const TRAILING_OPENERS = /(?:[\p{Ps}\p{Pi}\p{Extended_Pictographic}"'\s]|️|‍)+$/u

type Piece = Pick<LectureSegment, 'lang' | 'text' | 'at'>

/** Vietnamese text cut where hanzi start and end; marks left between two voices belong to neither. */
function splitVoices(text: string): Piece[] {
  const pieces: Piece[] = []
  const vietnamese = (from: number, to: number) => {
    const rest = text.slice(from, to).replace(LEADING_MARKS, '')
    const words = rest.replace(TRAILING_OPENERS, '')
    if (/[\p{L}\p{N}]/u.test(words)) pieces.push({ lang: 'vi', text: words, at: to - rest.length })
  }
  let end = 0
  for (const { 0: run, index } of text.matchAll(CHINESE_RUN)) {
    vietnamese(end, index)
    pieces.push({ lang: HANGUL.test(run) ? 'ko' : 'zh', text: run, at: index })
    end = index + run.length
  }
  vietnamese(end, text.length)
  return pieces
}

/** What the teacher says for a block, in order: the talk, then each example, what it means, and the example again slowly. */
export function lectureSegments(block: SayBlock, language: ContentLanguage): LectureSegment[] {
  // No voice reads English: a text shown in English stays unread, hanzi included
  const readable = (text: LocalizedText | undefined) => {
    const shown = pickLocalizedWithLanguage(text, language)
    return shown?.language === 'vi' ? splitVoices(shown.text) : []
  }
  return [
    ...readable(block.text).map((piece) => ({ ...piece, part: 'text' as const })),
    ...block.examples.flatMap(({ zh, meaning, note }, example): LectureSegment[] => {
      if (!STUDY_TEXT.test(zh)) return []
      const sample = { lang: HANGUL.test(zh) ? 'ko' : 'zh', text: zh, example, part: 'zh', at: 0 } as const
      const told = note ? { text: note, part: 'note' as const } : { text: meaning, part: 'meaning' as const }
      return [sample, ...readable(told.text).map((piece) => ({ ...piece, example, part: told.part })), { ...sample, rate: SLOW_RATE }]
    }),
  ]
}

/** The word being read, in the part as shown. Without `length` (Safari, Android) it is the word at `charIndex`; undefined when there is none. */
export function wordRange({ lang, text, at }: LectureSegment, charIndex: number, length?: number): { from: number; to: number } | undefined {
  if (length && length > 0 && charIndex + length <= text.length) return { from: at + charIndex, to: at + charIndex + length }
  const word = new Intl.Segmenter(lang, { granularity: 'word' }).segment(text).containing(charIndex)
  return word?.isWordLike ? { from: at + word.index, to: at + word.index + word.segment.length } : undefined
}
