import { addDays, startOfDay, toDateKey, fromDateKey, type DateKey } from '../../lib/dates.ts'
import { readJson, writeJson, type KeyValueStorage } from '../../lib/storage.ts'
import { getCurrentStreak, getRestDays } from './streak.ts'
import type { DailyActivity } from './types.ts'

/**
 * The daily check-in. Everything comes from the days studied; only "already
 * shown today" is stored, on this device.
 */

type Activity = Record<DateKey, DailyActivity>

export const CHALLENGE_DAYS = 5
const SHOWN_KEY = 'hanzivocab.checkInShown'

const hasStudied = (activity: Activity, date: Date) => (activity[toDateKey(date)]?.answers ?? 0) > 0

export interface ChallengeDay {
  date: Date
  done: boolean
  today: boolean
}

/** The round of five days the streak is in now. `count` is the days done in it. */
export function getChallenge(activity: Activity, today: Date): { count: number; days: ChallengeDay[] } {
  const studiedToday = hasStudied(activity, today)
  const streak = getCurrentStreak(activity, today)
  // Not studied yet today: a round that was full yesterday leaves room for a new one
  const count = studiedToday ? ((streak - 1) % CHALLENGE_DAYS) + 1 : streak % CHALLENGE_DAYS
  const todayKey = toDateKey(today)
  // Back from today over the days studied: a rest day in between is no day of the round
  const done: Date[] = []
  for (let day = startOfDay(today); done.length < count; day = addDays(day, -1)) if (hasStudied(activity, day)) done.unshift(day)
  const open = studiedToday ? addDays(startOfDay(today), 1) : startOfDay(today)
  const days = Array.from({ length: CHALLENGE_DAYS }, (_, index) => {
    const date = done[index] ?? addDays(open, index - count)
    return { date, done: index < count, today: toDateKey(date) === todayKey }
  })
  return { count, days }
}

export interface MonthDay {
  date: Date
  studied: boolean
  /** Missed, and the streak went on. */
  rest: boolean
  today: boolean
}

/** The weeks of a month, from Monday; `null` for the days of other months. */
export function getMonthWeeks(activity: Activity, month: Date, today: Date): (MonthDay | null)[][] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const before = (first.getDay() + 6) % 7
  const todayKey = toDateKey(today)
  const rests = getRestDays(activity, today)
  return Array.from({ length: Math.ceil((before + length) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const index = week * 7 + weekday - before
      if (index < 0 || index >= length) return null
      const date = addDays(first, index)
      return { date, studied: hasStudied(activity, date), rest: rests.has(toDateKey(date)), today: toDateKey(date) === todayKey }
    }),
  )
}

/** The first of the month of the first studied day; this month for a new learner. */
export function getFirstMonth(activity: Activity, today: Date): Date {
  const first = Object.keys(activity)
    .filter((key) => activity[key]!.answers > 0)
    .toSorted()[0]
  const date = first === undefined ? today : fromDateKey(first)
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

/** Whether to show the check-in: studied today, and not shown yet today on this device. */
export function isCheckInDue(activity: Activity, today: Date, storage?: KeyValueStorage): boolean {
  return hasStudied(activity, today) && readJson(SHOWN_KEY, storage) !== toDateKey(today)
}

export function markCheckInShown(today: Date, storage?: KeyValueStorage): void {
  writeJson(SHOWN_KEY, toDateKey(today), storage)
}
