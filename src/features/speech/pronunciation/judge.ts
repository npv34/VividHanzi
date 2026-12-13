import type { LessonSentence } from '../../content/course.ts'
import { getSyllableTone } from '../../../lib/tones.ts'
import type { ScoreResult } from './scorer.ts'

/** Below this a syllable's tone counts as wrong: a correct 我 scored 0.097 in the smoke test, real errors 0.016 to 0.036. */
export const TONE_WRONG_BELOW = 0.05
/** Below this the recording did not contain the sentence. */
export const SENTENCE_UNCLEAR_BELOW = 0.5

export interface CharVerdict { char: string; pinyin: string; ok: boolean; expected: number; heard: number; /** Tone of the written pinyin, differs from expected after tone sandhi */ written?: number }
export type ToneVerdict = { status: 'unclear' | 'good' | 'mistakes'; chars?: CharVerdict[] }

export function judgeTones(result: ScoreResult, sentence: LessonSentence): ToneVerdict {
  if (result.prob < SENTENCE_UNCLEAR_BELOW || result.words.some((w) => w.omitted)) return { status: 'unclear' }
  const han = [...sentence.words.map((w) => w.text).join('')].filter((c) => /\p{Script=Han}/u.test(c))
  const pinyin = sentence.words.flatMap((w) => (w.pinyin ? w.pinyin.trim().split(/\s+/) : []))
  const syllables = result.words.flatMap((w) => w.syllables)
  const chars: CharVerdict[] | undefined =
    syllables.length === han.length
      ? syllables.map((s, i) => ({
          char: han[i]!,
          pinyin: pinyin[i] ?? '',
          ok: s.tone_prob >= TONE_WRONG_BELOW,
          expected: s.tone_expected,
          heard: s.tone_heard,
          written: getSyllableTone(pinyin[i] ?? ''),
        }))
      : undefined
  return { status: syllables.some((s) => s.tone_prob < TONE_WRONG_BELOW) ? 'mistakes' : 'good', chars }
}
