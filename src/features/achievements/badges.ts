import { isRecord, readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'
import type { CourseProgress } from '../courses/progress.ts'
import { GROUPS, HANGUL_PROGRESS, isFinal } from '../hangul/groups.ts'
import { getAnswerTotals } from '../progress/stats.ts'
import { getLongestStreak } from '../progress/streak.ts'
import type { ProgressData } from '../progress/types.ts'

const ALPHABET = GROUPS.filter(({ letters }) => !letters.some(isFinal))

/** Badges are worked out from the progress saved, in every language together: none is stored, so they are the same on every device. */
const STEPS = {
  streak: [3, 7, 14, 30, 60, 100, 200, 365],
  answers: [100, 500, 1000, 2500, 5000, 10000],
  words: [10, 50, 100, 250, 500, 1000],
  lessons: [1, 10, 25, 50, 100, 200],
  writing: [5, 20, 50, 100, 300],
  // The forty letters: the final consonants came later, and take no badge away
  hangul: [ALPHABET.length],
} as const

export type BadgeId = keyof typeof STEPS
export interface Badge {
  id: BadgeId
  value: number
  /** Steps reached; 0 is not earned yet. */
  level: number
  /** The step reached last. */
  reached?: number
  /** The step to come; none when all are reached. */
  next?: number
}

const SEEN_KEY = 'hanzivocab.badgesSeen'

export function getBadges(progress: ProgressData, courses: CourseProgress): Badge[] {
  const right = (items: ProgressData['items']) => Object.values(items).filter((item) => item && item.timesCorrect > 0).length
  const values: Record<BadgeId, number> = {
    streak: getLongestStreak(progress.activity),
    answers: getAnswerTotals(progress.activity).answers,
    words: right(progress.items),
    // The alphabet has a badge of its own
    lessons: Object.entries(courses).reduce((sum, [slug, { lessons }]) => sum + (slug === HANGUL_PROGRESS ? 0 : Object.keys(lessons).length), 0),
    writing: right(progress.writing),
    hangul: ALPHABET.filter(({ id }) => courses[HANGUL_PROGRESS]?.lessons[id]).length,
  }
  return (Object.keys(STEPS) as BadgeId[]).map((id) => {
    const steps: readonly number[] = STEPS[id]
    const level = steps.filter((step) => values[id] >= step).length
    return { id, value: values[id], level, ...(level > 0 && { reached: steps[level - 1]! }), ...(level < steps.length && { next: steps[level]! }) }
  })
}

/** The level of each badge already shown as new on this device. */
export function readSeen(storage?: KeyValueStorage): Partial<Record<BadgeId, number>> {
  const saved = readJson(SEEN_KEY, storage)
  return isRecord(saved) ? Object.fromEntries(Object.entries(saved).filter(([, level]) => typeof level === 'number')) : {}
}

export const keepSeen = (badges: readonly Badge[], storage?: KeyValueStorage): boolean =>
  writeJson(SEEN_KEY, Object.fromEntries(badges.map(({ id, level }) => [id, level])), storage)
