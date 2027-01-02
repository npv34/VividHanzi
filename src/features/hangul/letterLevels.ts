import type { CourseState } from '../courses/progress.ts'
import type { LetterProgress, ProgressData } from '../progress/types.ts'
import { GROUPS } from './groups.ts'

/** Known by heart. */
export const MAX_LETTER_LEVEL = 4
/** Letters of a group done before levels were kept. */
const LEVEL_OF_DONE = 2
const REVIEW_LETTERS = 8
/** Fewer make no practice. */
const MIN_REVIEW_LETTERS = 3
const FORGOTTEN_AFTER_DAYS = 14

/** One up when right, two down when wrong: a letter mistaken comes back soon. */
export const nextLevel = (letter: LetterProgress | undefined, correct: boolean): number =>
  correct ? Math.min(MAX_LETTER_LEVEL, (letter?.level ?? 0) + 1) : Math.max(0, (letter?.level ?? 0) - 2)

/** How well each letter met so far is known, 0 to MAX_LETTER_LEVEL. */
export function letterLevels(progress: ProgressData, done: CourseState | undefined): Map<string, number> {
  const levels = new Map<string, number>()
  for (const { id, letters } of GROUPS) if (done?.lessons[id]) for (const letter of letters) levels.set(letter, LEVEL_OF_DONE)
  for (const [letter, { level }] of Object.entries(progress.letters ?? {})) levels.set(letter, level)
  return levels
}

/** The letters to practise again, the least known first; those known by heart only when long not seen. Empty when too few. */
export function weakLetters(progress: ProgressData, done: CourseState | undefined, now: Date): string[] {
  const old = now.getTime() - FORGOTTEN_AFTER_DAYS * 86_400_000
  const seenAt = (letter: string) => Date.parse(progress.letters?.[letter]?.at ?? '') || 0
  const weak = [...letterLevels(progress, done)]
    .filter(([letter, level]) => level < MAX_LETTER_LEVEL || seenAt(letter) < old)
    .toSorted(([a, x], [b, y]) => x - y || seenAt(a) - seenAt(b))
    .map(([letter]) => letter)
  return weak.length < MIN_REVIEW_LETTERS ? [] : weak.slice(0, REVIEW_LETTERS)
}
