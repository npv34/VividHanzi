import { tCount } from '../../i18n/index.ts'
import type { LessonStep } from './steps.ts'

/** A step of the review; `question` is its key in the book of mistakes, without one it is a word's exercise. */
export interface ReviewStep {
  step: LessonStep
  question?: string
  /** Added to the daily session for listening, not from the book of mistakes. */
  byEar?: true
}

/** "5 words reviewed · 2 mistakes fixed · 2 heard": a review asks again until right, so each step was right in the end. */
export function recapOf(steps: readonly Pick<ReviewStep, 'question' | 'byEar'>[]): string {
  const words = steps.filter((s) => s.question === undefined).length
  const heard = steps.filter((s) => s.byEar).length
  const fixed = steps.length - words - heard
  return [
    words > 0 && tCount(words, 'daily.recapWordsOne', 'daily.recapWords'),
    fixed > 0 && tCount(fixed, 'daily.recapFixedOne', 'daily.recapFixed'),
    heard > 0 && tCount(heard, 'daily.recapHeardOne', 'daily.recapHeard'),
  ]
    .filter(Boolean)
    .join(' · ')
}
