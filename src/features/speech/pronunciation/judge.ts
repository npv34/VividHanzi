import type { LessonSentence } from '../../content/course.ts'
import { getSyllableTone } from '../../../lib/tones.ts'
import type { ScoredSyllable, ScoreResult } from './scorer.ts'

/** Below this a syllable's tone counts as wrong: a correct 我 scored 0.097 in the smoke test, real errors 0.016 to 0.036. */
export const TONE_WRONG_BELOW = 0.05
/**
 * A single word: wrong when the heard tone differs and tone_prob is below this. The sentence
 * threshold missed 6 of 7 planted errors in words (好→号 0.35, 妈→马 0.07, 四→丝 0.06).
 */
export const WORD_TONE_WRONG_BELOW = 0.4
/** Below this the recording did not contain the sentence. */
export const SENTENCE_UNCLEAR_BELOW = 0.5

export interface CharVerdict { char: string; pinyin: string; ok: boolean; expected: number; heard: number; /** Tone of the written pinyin, differs from expected after tone sandhi */ written?: number; /** When it was said in the recording, in seconds. */ start: number; end: number }
/** `score`: how sure the checker is it heard the sentence, 0-100; none when it could not tell. */
export type ToneVerdict = { status: 'unclear' | 'good' | 'mistakes'; chars?: CharVerdict[]; score?: number }

export function judgeTones(result: ScoreResult, sentence: LessonSentence, mode: 'sentence' | 'word' = 'sentence'): ToneVerdict {
  if (result.prob < SENTENCE_UNCLEAR_BELOW || result.words.some((w) => w.omitted)) return { status: 'unclear' }
  const han = [...sentence.words.map((w) => w.text).join('')].filter((c) => /\p{Script=Han}/u.test(c))
  const pinyin = sentence.words.flatMap((w) => (w.pinyin ? w.pinyin.trim().split(/\s+/) : []))
  const syllables = result.words.flatMap((w) => w.syllables)
  const wrong = (s: ScoredSyllable) =>
    mode === 'word' ? s.tone_heard !== s.tone_expected && s.tone_prob < WORD_TONE_WRONG_BELOW : s.tone_prob < TONE_WRONG_BELOW
  const chars: CharVerdict[] | undefined =
    syllables.length === han.length
      ? syllables.map((s, i) => ({
          char: han[i]!,
          pinyin: pinyin[i] ?? '',
          ok: !wrong(s),
          expected: s.tone_expected,
          heard: s.tone_heard,
          written: getSyllableTone(pinyin[i] ?? ''),
          start: s.start,
          end: s.end,
        }))
      : undefined
  return { status: syllables.some(wrong) ? 'mistakes' : 'good', chars, score: Math.round(result.prob * 100) }
}

/**
 * A Korean word counts as unclear below this `score` (0-10). Shortcut: set from six synthetic recordings
 * (words said right scored 9-10, the sentence's prob was the clear signal); tune with learners' voices.
 */
export const KOREAN_WORD_UNCLEAR_BELOW = 7

export interface WordVerdict { word: string; ok: boolean; start: number; end: number }
/** Korean has no tones: the verdict is by word. */
export type KoreanVerdict = { status: 'unclear' | 'good' | 'mistakes'; words?: WordVerdict[]; score?: number }

export function judgeKorean(result: ScoreResult): KoreanVerdict {
  if (result.prob < SENTENCE_UNCLEAR_BELOW || result.words.some((w) => w.omitted)) return { status: 'unclear' }
  const words = result.words.map((w) => ({ word: w.text, ok: (w.score ?? 10) >= KOREAN_WORD_UNCLEAR_BELOW, start: w.start, end: w.end }))
  return { status: words.every((w) => w.ok) ? 'good' : 'mistakes', words, score: Math.round(result.prob * 100) }
}
