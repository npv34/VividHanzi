import { addDays, fromDateKey, startOfDay, toDateKey, type DateKey } from '../../lib/dates.ts'
import type { DailyActivity } from './types.ts'

type Activity = Record<DateKey, DailyActivity>

/** One missed day in this many keeps the streak. */
export const REST_EVERY_DAYS = 7

/**
 * Goes through the days from the first one studied to today. A day without an answer ends the streak,
 * unless it is a rest: a single one, with none in the seven days before. Nothing about it is saved:
 * the same days always give the same streak, on every device. Today is not missed until it is over.
 */
function readStreaks(activity: Activity, today: Date) {
  const studied = (day: Date) => (activity[toDateKey(day)]?.answers ?? 0) > 0
  const first = Object.keys(activity)
    .filter((key) => (activity[key]?.answers ?? 0) > 0)
    .toSorted()[0]
  const rests: DateKey[] = []
  let current = 0
  let longest = 0
  if (first === undefined) return { current, longest, rests }

  const todayKey = toDateKey(today)
  let sinceRest = Infinity
  for (let day = fromDateKey(first); toDateKey(day) <= todayKey; day = addDays(day, 1)) {
    sinceRest += 1
    if (studied(day)) {
      current += 1
      longest = Math.max(longest, current)
    } else if (toDateKey(day) !== todayKey) {
      const next = addDays(day, 1)
      // Two in a row are no rest: the first one is not used up either
      if (current > 0 && sinceRest >= REST_EVERY_DAYS && (studied(next) || toDateKey(next) === todayKey)) {
        rests.push(toDateKey(day))
        sinceRest = 0
      } else current = 0
    }
  }
  return { current, longest, rests }
}

/**
 * Current streak: days with at least one answer, up to today, going over a rest day without counting it.
 *
 * If you haven't studied yet today, yesterday's streak is still alive (you
 * have until midnight to keep it), so it is counted from yesterday.
 */
export const getCurrentStreak = (activity: Activity, today: Date): number => readStreaks(activity, today).current

/** Longest streak ever. */
export function getLongestStreak(activity: Activity): number {
  const last = Object.keys(activity).toSorted().at(-1)
  return last === undefined ? 0 : readStreaks(activity, fromDateKey(last)).longest
}

/** The last day on which studying still keeps the streak of today, with a rest day if there is one to use; null without a streak. */
export function getStreakEnd(activity: Activity, today: Date): DateKey | null {
  if (getCurrentStreak(activity, today) === 0) return null
  let day = today
  while (getCurrentStreak(activity, addDays(day, 1)) > 0) day = addDays(day, 1)
  return toDateKey(day)
}

/** The missed days that did not end a streak. */
export const getRestDays = (activity: Activity, today: Date): ReadonlySet<DateKey> => new Set(readStreaks(activity, today).rests)

/** The rest of the last seven days, and the first day that can be one again; undefined when a rest is there to use. */
export function getLastRest(activity: Activity, today: Date): { day: Date; again: Date } | undefined {
  const last = readStreaks(activity, today).rests.at(-1)
  if (last === undefined) return undefined
  const day = fromDateKey(last)
  const again = addDays(day, REST_EVERY_DAYS)
  return again > startOfDay(today) ? { day, again } : undefined
}
