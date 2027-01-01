import { describe, expect, it } from 'vitest'
import type { DailyActivity } from './types.ts'
import { getCurrentStreak, getLongestStreak, getRestDays, getStreakEnd } from './streak.ts'

/** Activity with one answer on each of the given days. */
function activityOn(...days: string[]): Record<string, DailyActivity> {
  return Object.fromEntries(days.map((day) => [day, { answers: 1, correct: 1 }]))
}

const today = new Date(2026, 8, 28, 21, 0) // September 28

describe('getCurrentStreak', () => {
  it('counts consecutive days up to today', () => {
    expect(getCurrentStreak(activityOn('2026-09-26', '2026-09-27', '2026-09-28'), today)).toBe(3)
  })

  it("if you haven't studied yet today, counts up to yesterday", () => {
    expect(getCurrentStreak(activityOn('2026-09-26', '2026-09-27'), today)).toBe(2)
  })

  it('one missed day is a rest: it is not counted, and the streak goes on', () => {
    expect(getCurrentStreak(activityOn('2026-09-25', '2026-09-26', '2026-09-28'), today)).toBe(3)
    // Yesterday missed, today still open
    expect(getCurrentStreak(activityOn('2026-09-25', '2026-09-26'), today)).toBe(2)
  })

  it('breaks after two missed days in a row', () => {
    expect(getCurrentStreak(activityOn('2026-09-24', '2026-09-25', '2026-09-28'), today)).toBe(1)
    expect(getCurrentStreak(activityOn('2026-09-24', '2026-09-25'), today)).toBe(0)
  })

  it('breaks at a second missed day within seven days; on the seventh there is a rest again', () => {
    expect(getCurrentStreak(activityOn('2026-09-24', '2026-09-26', '2026-09-28'), today)).toBe(1)
    // Missed on the 20th and the 27th
    expect(getCurrentStreak(activityOn('2026-09-19', '2026-09-21', '2026-09-22', '2026-09-23', '2026-09-24', '2026-09-25', '2026-09-26', '2026-09-28'), today)).toBe(8)
  })

  it('crosses month boundaries', () => {
    expect(getCurrentStreak(activityOn('2026-08-31', '2026-09-01'), new Date(2026, 8, 1))).toBe(2)
  })

  it("doesn't count days with no answers", () => {
    expect(getCurrentStreak({ '2026-09-28': { answers: 0, correct: 0 } }, today)).toBe(0)
  })
})

describe('getLongestStreak', () => {
  it("finds the longest streak even if it isn't the current one", () => {
    const activity = activityOn('2026-08-30', '2026-08-31', '2026-09-01', '2026-09-10', '2026-09-28')
    expect(getLongestStreak(activity)).toBe(3)
  })

  it('goes over a rest day too', () => {
    expect(getLongestStreak(activityOn('2026-08-01', '2026-08-02', '2026-08-04', '2026-08-05', '2026-09-28'))).toBe(4)
  })

  it('is 0 with no activity', () => {
    expect(getLongestStreak({})).toBe(0)
  })
})

describe('getRestDays', () => {
  it('names the missed days that did not end a streak', () => {
    expect([...getRestDays(activityOn('2026-09-25', '2026-09-26', '2026-09-28'), today)]).toEqual(['2026-09-27'])
    expect([...getRestDays(activityOn('2026-09-25', '2026-09-26'), today)]).toEqual(['2026-09-27'])
    expect([...getRestDays(activityOn('2026-09-24', '2026-09-27'), today)]).toEqual([])
  })

  it('today is not missed yet, and nothing before the first day is', () => {
    expect([...getRestDays(activityOn('2026-09-27'), today)]).toEqual([])
    expect([...getRestDays({}, today)]).toEqual([])
  })

  it('a day changed by the clock going forward or back is one day', () => {
    expect(getCurrentStreak(activityOn('2026-03-27', '2026-03-28', '2026-03-30'), new Date(2026, 2, 30, 1))).toBe(3)
  })
})

describe('getStreakEnd', () => {
  it('is two days after the last one studied with a rest day to use, one without', () => {
    expect(getStreakEnd(activityOn('2026-09-27', '2026-09-28'), today)).toBe('2026-09-30')
    // Rested on the 26th
    expect(getStreakEnd(activityOn('2026-09-25', '2026-09-27', '2026-09-28'), today)).toBe('2026-09-29')
    expect(getStreakEnd(activityOn('2026-09-20'), today)).toBeNull()
  })
})
