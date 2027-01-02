import { describe, expect, it } from 'vitest'
import { addDays } from '../../lib/dates.ts'
import { MAX_INTERVAL_DAYS, MAX_MASTERY_LEVEL, isReviewDue, recallChance, scheduleKnownItem, scheduleNextReview, type ReviewedRecord } from './srs.ts'

const now = new Date(2026, 8, 28, 18, 30)
const midnight = (day: number, month = 8) => new Date(2026, month, day).toISOString()
const seen = (record: Partial<ReviewedRecord>): ReviewedRecord => ({ masteryLevel: 0, timesSeen: 3, timesWrong: 0, lastReviewedAt: now.toISOString(), ...record })
const daysUntil = (iso: string, from: Date) => Math.round((Date.parse(iso) - new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()) / 86_400_000)

/** Answers a word each time it is due: the days waited after each answer, and the last record. */
function study(answers: readonly boolean[]) {
  let at = now
  let record: ReviewedRecord | undefined
  const waits: number[] = []
  answers.forEach((right, i) => {
    const schedule = scheduleNextReview(record, right, at)
    waits.push(daysUntil(schedule.nextReviewAt, at))
    record = { ...schedule, timesSeen: i + 1, timesWrong: 0, lastReviewedAt: at.toISOString() }
    at = addDays(at, waits.at(-1)!)
  })
  return { waits, record: record!, at }
}

describe('scheduleNextReview', () => {
  it('starts a new word from the FSRS-6 values: 2 days after a right answer', () => {
    expect(scheduleNextReview(undefined, true, now)).toEqual({ masteryLevel: 1, nextReviewAt: midnight(30), memory: { s: 2.31, d: 2.12 } })
  })

  it('treats a word only marked learned as new', () => {
    expect(scheduleNextReview(seen({ timesSeen: 0 }), true, now).memory).toEqual({ s: 2.31, d: 2.12 })
  })

  it('waits longer after each review answered right', () => {
    const { waits, record } = study([true, true, true, true])
    expect(waits).toEqual([...waits].sort((a, b) => a - b))
    expect(new Set(waits).size).toBe(4)
    expect(record.masteryLevel).toBe(MAX_MASTERY_LEVEL)
  })

  it('on a miss is due today at level 0, harder, and less stable but not from scratch', () => {
    const { record, at } = study([true, true, true])
    const missed = scheduleNextReview(record, false, at)
    expect(missed).toMatchObject({ masteryLevel: 0, nextReviewAt: new Date(at.getFullYear(), at.getMonth(), at.getDate()).toISOString() })
    expect(missed.memory.s).toBeLessThan(record.memory!.s)
    expect(missed.memory.s).toBeGreaterThan(scheduleNextReview(undefined, false, now).memory.s)
    expect(missed.memory.d).toBeGreaterThan(record.memory!.d)
  })

  it('gains almost nothing from more right answers the same day', () => {
    let record: ReviewedRecord | undefined
    for (let i = 1; i <= 6; i++) record = seen({ ...scheduleNextReview(record, true, now), timesSeen: i })
    expect(record!.masteryLevel).toBe(1)
  })

  it('a word right after being missed the same day comes back tomorrow, not today', () => {
    const missed = scheduleNextReview(undefined, false, now)
    expect(scheduleNextReview(seen({ ...missed, timesSeen: 1 }), true, now).nextReviewAt).toBe(midnight(29))
  })

  it('goes on from a record of before FSRS: its level tells how long it was remembered', () => {
    const old = seen({ masteryLevel: 4, lastReviewedAt: addDays(now, -14).toISOString() })
    expect(daysUntil(scheduleNextReview(old, true, now).nextReviewAt, now)).toBeGreaterThan(14)
    const oftenWrong = { ...old, timesSeen: 10, timesWrong: 6 }
    expect(scheduleNextReview(oftenWrong, true, now).memory.s).toBeLessThan(scheduleNextReview(old, true, now).memory.s)
  })

  it('never waits more than the longest interval', () => {
    const old = seen({ memory: { s: 5000, d: 1 }, lastReviewedAt: addDays(now, -400).toISOString() })
    expect(daysUntil(scheduleNextReview(old, true, now).nextReviewAt, now)).toBe(MAX_INTERVAL_DAYS)
  })

  it('a clock set back counts as the same day', () => {
    const ahead = seen({ memory: { s: 10, d: 5 }, lastReviewedAt: addDays(now, 3).toISOString() })
    expect(scheduleNextReview(ahead, true, now).memory.s).toBeCloseTo(10)
  })
})

describe('recallChance', () => {
  it('is 90% once as many days have passed as the stability, and falls after', () => {
    const at = (days: number) => recallChance(seen({ memory: { s: 10, d: 5 }, lastReviewedAt: addDays(now, -days).toISOString() }), now)
    expect(at(0)).toBe(1)
    expect(at(10)).toBeCloseTo(0.9)
    expect(at(60)).toBeLessThan(0.8)
  })
})

describe('scheduleKnownItem', () => {
  it('starts at the maximum level and comes back after 30 days', () => {
    expect(scheduleKnownItem(now)).toEqual({ masteryLevel: MAX_MASTERY_LEVEL, nextReviewAt: midnight(28, 9) })
  })
})

describe('isReviewDue', () => {
  it('is due from the given date', () => {
    const tomorrow = midnight(29)

    expect(isReviewDue(tomorrow, now)).toBe(false)
    expect(isReviewDue(tomorrow, new Date(2026, 8, 29, 0, 0))).toBe(true)
    expect(isReviewDue(tomorrow, new Date(2026, 9, 5))).toBe(true)
  })
})
