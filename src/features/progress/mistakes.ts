/**
 * The book of mistakes: lesson questions the learner got wrong, until they
 * are right on two different days (docs/superpowers/specs/2026-12-16-mistake-review-design.md).
 * It says which question, never its content: the review rebuilds it from the
 * published course (see lessons/questions.ts). Pure functions.
 */
import { isRecord } from '../../lib/guards.ts'
import { toDateKey } from '../../lib/dates.ts'
import type { Mistake, Mistakes } from './types.ts'

export const MAX_MISTAKES = 300

/** What identifies a question. A question about one word has no course: its text is the item id. */
export interface QuestionRef {
  /** A QuestionKind (see lessons/questions.ts), or one from a newer version of the app. */
  kind: string
  text: string
  course?: string
  lesson?: string
}

export function questionKey({ kind, text, course, lesson }: QuestionRef): string {
  return JSON.stringify(course === undefined ? [kind, text] : [kind, text, course, lesson])
}

export function parseQuestionKey(key: string): QuestionRef | null {
  let parts: unknown
  try {
    parts = JSON.parse(key)
  } catch {
    return null
  }
  if (!Array.isArray(parts) || (parts.length !== 2 && parts.length !== 4) || !parts.every((part) => typeof part === 'string')) return null
  const [kind, text, course, lesson] = parts as [string, string, string?, string?]
  return { kind, text, ...(course !== undefined && { course, lesson }) }
}

/** Dates are compared as text, so only the exact ISO form is good. */
const isIsoDate = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value

export function isMistake(value: unknown): value is Mistake {
  return (
    isRecord(value) &&
    typeof value.wrong === 'number' &&
    isIsoDate(value.wrongAt) &&
    isIsoDate(value.changedAt) &&
    (value.rightOn === undefined || typeof value.rightOn === 'string') &&
    (value.left === undefined || value.left === true)
  )
}

/** Not yet right on two days. One that left stays in the data, so another device doesn't bring it back. */
export const isInBook = (mistake: Mistake): boolean => !mistake.left

/** Later than the version it replaces even if the clock went back: the latest change wins a sync. */
const changedAfter = (previous: Mistake | undefined, now: Date) =>
  new Date(Math.max(now.getTime(), previous ? Date.parse(previous.changedAt) + 1 : 0)).toISOString()

/** Records the first answer of a session to a lesson question. */
export function recordQuestionAnswer(mistakes: Mistakes, key: string, correct: boolean, now: Date): Mistakes {
  const previous = mistakes[key]
  const changedAt = changedAfter(previous, now)
  if (!correct) {
    const { rightOn: _rightOn, left: _left, ...rest } = previous ?? { wrong: 0 }
    return limit({ ...mistakes, [key]: { ...rest, wrong: rest.wrong + 1, wrongAt: now.toISOString(), changedAt } })
  }
  const today = toDateKey(now)
  if (!previous || !isInBook(previous) || previous.rightOn === today) return mistakes
  // A day before `rightOn` means the clock was wrong: counting starts again from today
  const secondDay = previous.rightOn !== undefined && previous.rightOn < today
  return { ...mistakes, [key]: { ...previous, rightOn: today, changedAt, ...(secondDay && { left: true as const }) } }
}

/** Over MAX_MISTAKES, drops the questions that left the book, then the rest, the oldest first. */
function limit(mistakes: Mistakes): Mistakes {
  const entries = Object.entries(mistakes)
  if (entries.length <= MAX_MISTAKES) return mistakes
  const kept = entries.toSorted(
    ([keyA, a], [keyB, b]) => Number(isInBook(b)) - Number(isInBook(a)) || compare(b.changedAt, a.changedAt) || compare(keyA, keyB),
  )
  return Object.fromEntries(kept.slice(0, MAX_MISTAKES))
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Each question keeps the version changed last. */
export function mergeMistakes(local: Mistakes, remote: Mistakes): Mistakes {
  const merged = { ...remote }
  for (const [key, mistake] of Object.entries(local)) {
    const other = merged[key]
    if (!other || mistake.changedAt > other.changedAt) merged[key] = mistake
  }
  return limit(merged)
}

/** Undoes an answer to one question. As a new version: a sync may have sent the undone one already. */
export function restoreMistakes(current: Mistakes, before: Mistakes, key: string): Mistakes {
  const mistake = current[key]
  if (!mistake || mistake.changedAt === before[key]?.changedAt) return current
  return { ...current, [key]: { ...(before[key] ?? { ...mistake, wrong: 0, left: true }), changedAt: changedAfter(mistake, new Date(0)) } }
}

/** The questions in the book: most wrong first, then the latest mistake. */
export const getBook = (mistakes: Mistakes): string[] =>
  Object.entries(mistakes)
    .filter(([, mistake]) => isInBook(mistake))
    .toSorted(([, a], [, b]) => b.wrong - a.wrong || compare(b.wrongAt, a.wrongAt))
    .map(([key]) => key)

/** The questions to ask again: in the book and not right yet today. */
export function getMistakesToReview(mistakes: Mistakes, now: Date): string[] {
  const today = toDateKey(now)
  return getBook(mistakes).filter((key) => mistakes[key]!.rightOn !== today)
}
