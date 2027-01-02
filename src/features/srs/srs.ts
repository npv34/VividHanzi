import { addDays, startOfDay } from '../../lib/dates.ts'

/**
 * Spaced repetition with FSRS-6 and its default parameters
 * (https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm).
 *
 * Each item has a memory: how many days until the chance of remembering it
 * falls to 90% (its stability) and how hard it is (1 to 10). The next review
 * comes when that chance is reached. A miss lowers the stability instead of
 * starting over. Answers are only right or wrong: FSRS's "good" and "again".
 *
 * The mastery level (0 to 5) is what the rest of the app reads: how long
 * until the next review, by these steps.
 */
export const REVIEW_INTERVAL_DAYS = [0, 1, 3, 7, 14, 30] as const

export const MAX_MASTERY_LEVEL = REVIEW_INTERVAL_DAYS.length - 1

const KNOWN_DAYS = 30

/** However well it is remembered, an item is asked at least twice a year. */
export const MAX_INTERVAL_DAYS = 180

export interface Memory {
  /** Stability: days until the chance of remembering is 90%. */
  s: number
  /** Difficulty, 1 to 10. */
  d: number
}

export interface ReviewSchedule {
  masteryLevel: number
  /** Date (ISO 8601) from which a review is due. */
  nextReviewAt: string
}

/** What the schedule needs to know of an item answered before. */
export interface ReviewedRecord {
  masteryLevel: number
  timesSeen: number
  timesWrong: number
  lastReviewedAt: string
  /** Missing on records from before FSRS, and until the first answer. */
  memory?: Memory
}

const W = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729,
  0.5425, 0.0912, 0.0658, 0.1542,
] as const
const FACTOR = 0.9 ** (-1 / W[20]) - 1

const AGAIN = 1
const GOOD = 3
const EASY = 4

const clampDifficulty = (d: number) => Math.min(10, Math.max(1, d))
const startDifficulty = (grade: number) => W[4] - Math.exp(W[5] * (grade - 1)) + 1

/** Calendar days since the last answer; a clock set back counts as the same day. */
function daysSince(lastReviewedAt: string, now: Date): number {
  return Math.max(0, Math.round((startOfDay(now).getTime() - startOfDay(new Date(lastReviewedAt)).getTime()) / 86_400_000))
}

const retrievability = (days: number, s: number) => (1 + (FACTOR * days) / s) ** -W[20]

/** The memory before this answer; undefined if it was never answered. */
function memoryOf(record: ReviewedRecord | undefined): Memory | undefined {
  if (!record) return undefined
  if (record.memory) return record.memory
  // Marked as known without an answer
  if (record.timesSeen === 0) return record.masteryLevel > 0 ? { s: KNOWN_DAYS, d: 1 } : undefined
  // From before FSRS: it was waiting as long as its level says; the more it was missed, the harder
  return { s: REVIEW_INTERVAL_DAYS[record.masteryLevel] || 0.5, d: clampDifficulty(startDifficulty(GOOD) + (8 * record.timesWrong) / record.timesSeen) }
}

function nextMemory(previous: Memory | undefined, days: number, correct: boolean): Memory {
  const grade = correct ? GOOD : AGAIN
  if (!previous) return { s: correct ? W[2] : W[0], d: clampDifficulty(startDifficulty(grade)) }
  const { s, d } = previous
  const moved = d - (W[6] * (grade - 3) * (10 - d)) / 9
  const difficulty = clampDifficulty(W[7] * startDifficulty(EASY) + (1 - W[7]) * moved)
  if (days === 0) {
    const gain = Math.exp(W[17] * (grade - 3 + W[18])) * s ** -W[19]
    return { s: s * (correct ? Math.max(1, gain) : Math.min(1, gain)), d: difficulty }
  }
  const r = retrievability(days, s)
  const stability = correct
    ? s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1))
    : Math.min(s, W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r)))
  return { s: stability, d: difficulty }
}

// Two decimals are plenty, and the progress is synced. Never 0: it divides
const rounded = ({ s, d }: Memory): Memory => ({ s: Math.max(0.01, Math.round(s * 100) / 100), d: Math.round(d * 100) / 100 })

/** The chance (0-1) that an item is still remembered now. */
export function recallChance(record: ReviewedRecord, now: Date): number {
  const memory = memoryOf(record)
  return memory ? retrievability(daysSince(record.lastReviewedAt, now), memory.s) : 0
}

/**
 * Memory, level and date of the next review after answering.
 *
 * Reviews go by days: "tomorrow's" review is available from 00:00 tomorrow,
 * not exactly 24 hours later. A missed item stays due today.
 */
export function scheduleNextReview(previous: ReviewedRecord | undefined, wasCorrect: boolean, now: Date): ReviewSchedule & { memory: Memory } {
  const memory = rounded(nextMemory(memoryOf(previous), previous ? daysSince(previous.lastReviewedAt, now) : 0, wasCorrect))
  const interval = wasCorrect ? Math.min(MAX_INTERVAL_DAYS, Math.max(1, Math.round(memory.s))) : 0
  return {
    masteryLevel: REVIEW_INTERVAL_DAYS.findLastIndex((days) => days <= interval),
    nextReviewAt: addDays(startOfDay(now), interval).toISOString(),
    memory,
  }
}

/** Schedule for a just-learned item: level 0, due for review today. */
export function scheduleFirstReview(now: Date): ReviewSchedule {
  return { masteryLevel: 0, nextReviewAt: startOfDay(now).toISOString() }
}

/**
 * Schedule for an item the user already knew: it starts at the maximum
 * level, so it comes back after 30 days.
 *
 * `extraDays` delays the first review: when marking many items at once it
 * spreads them out so they aren't all due on the same day.
 */
export function scheduleKnownItem(now: Date, extraDays = 0): ReviewSchedule {
  return { masteryLevel: MAX_MASTERY_LEVEL, nextReviewAt: addDays(startOfDay(now), KNOWN_DAYS + extraDays).toISOString() }
}

export function isReviewDue(nextReviewAt: string, now: Date): boolean {
  return Date.parse(nextReviewAt) <= now.getTime()
}
