import { describe, expect, it } from 'vitest'
import { addDays, toDateKey } from '../../lib/dates.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { getChallenge, getFirstMonth, getMonthWeeks, isCheckInDue, markCheckInShown } from './checkIn.ts'
import type { DailyActivity } from './types.ts'

const today = new Date(2026, 11, 15, 20) // a Tuesday
/** `count` studied days in a row, the last one `endsAgo` days before today. */
const run = (count: number, endsAgo = 0): Record<string, DailyActivity> =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [toDateKey(addDays(today, -endsAgo - i)), { answers: 3, correct: 2 }]))
const shape = (activity: Record<string, DailyActivity>) => {
  const { count, days } = getChallenge(activity, today)
  return [count, days.map((d) => `${d.date.getDate()}${d.done ? '+' : ''}${d.today ? '*' : ''}`).join(' ')]
}

describe('getChallenge', () => {
  it('starts today for a new learner', () => expect(shape({})).toEqual([0, '15* 16 17 18 19']))
  it('counts today', () => expect(shape(run(1))).toEqual([1, '15+* 16 17 18 19']))
  it('starts a new round every five days', () => expect(shape(run(7))).toEqual([2, '14+ 15+* 16 17 18']))
  it('keeps today open while the streak lives from yesterday', () => expect(shape(run(3, 1))).toEqual([3, '12+ 13+ 14+ 15* 16']))
  it('starts over the day after a full round', () => expect(shape(run(5, 1))).toEqual([0, '15* 16 17 18 19']))
  it('shows a full round on its fifth day', () => expect(shape(run(5))).toEqual([5, '11+ 12+ 13+ 14+ 15+*']))
  it('goes on over a rest day, which is no day of the round', () => {
    expect(shape(run(3, 2))).toEqual([3, '11+ 12+ 13+ 15* 16'])
    expect(shape({ ...run(3, 2), ...run(1) })).toEqual([4, '11+ 12+ 13+ 15+* 16'])
  })
  it('starts over after two missed days', () => expect(shape(run(3, 3))).toEqual([0, '15* 16 17 18 19']))
})

describe('getMonthWeeks', () => {
  it('lays the month out from Monday', () => {
    const weeks = getMonthWeeks(run(2), new Date(2026, 11, 1), today)
    expect(weeks).toHaveLength(5)
    expect(weeks.every((week) => week.length === 7)).toBe(true)
    expect(weeks[0]!.map((day) => day?.date.getDate() ?? null)).toEqual([null, 1, 2, 3, 4, 5, 6])
    const days = weeks.flat().filter((day) => day !== null)
    expect(days).toHaveLength(31)
    expect(days.filter((day) => day.studied).map((day) => day.date.getDate())).toEqual([14, 15])
    expect(days.filter((day) => day.today).map((day) => day.date.getDate())).toEqual([15])
  })
})

describe('getFirstMonth', () => {
  it('is the month of the first studied day, or this month', () => {
    const activity = { '2026-10-03': { answers: 1, correct: 1 }, '2026-09-30': { answers: 0, correct: 0 }, '2026-12-01': { answers: 1, correct: 1 } }
    expect(toDateKey(getFirstMonth(activity, today))).toBe('2026-10-01')
    expect(toDateKey(getFirstMonth({}, today))).toBe('2026-12-01')
  })
})

describe('isCheckInDue', () => {
  it('is due once a day, after an answer', () => {
    const storage = memoryStorage()
    expect(isCheckInDue(run(2, 1), today, storage)).toBe(false)
    expect(isCheckInDue(run(1), today, storage)).toBe(true)
    markCheckInShown(today, storage)
    expect(isCheckInDue(run(1), today, storage)).toBe(false)
    const tomorrow = addDays(today, 1)
    expect(isCheckInDue({ [toDateKey(tomorrow)]: { answers: 1, correct: 0 } }, tomorrow, storage)).toBe(true)
  })

  it('survives corrupt and blocked storage', () => {
    expect(isCheckInDue(run(1), today, memoryStorage({ 'hanzivocab.checkInShown': 'not json' }))).toBe(true)
    const blocked = { getItem: () => null, removeItem: () => {}, setItem: () => { throw new Error('full') } }
    expect(() => markCheckInShown(today, blocked)).not.toThrow()
  })
})
