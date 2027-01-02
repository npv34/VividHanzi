import { expect, it } from 'vitest'
import { createMemoryStorage } from '../../lib/storage.ts'
import { GROUPS, HANGUL_PROGRESS } from '../hangul/groups.ts'
import { createEmptyProgress } from '../progress/progress.ts'
import type { ItemProgress } from '../progress/types.ts'
import { getBadges, keepSeen, readSeen } from './badges.ts'

const done = { status: 'done' as const, at: '2027-01-01T00:00:00.000Z', score: 1 }
const find = (badges: ReturnType<typeof getBadges>, id: string) => badges.find((badge) => badge.id === id)

it('a new learner has none, and sees the first step of each', () => {
  for (const badge of getBadges(createEmptyProgress(), {})) {
    expect(badge).toMatchObject({ value: 0, level: 0 })
    expect(badge.next).toBeGreaterThan(0)
  }
})

it('counts days, answers, words known and lessons; the alphabet apart', () => {
  const activity = Object.fromEntries(['01', '02', '03'].map((day) => [`2027-01-${day}`, { answers: 200, correct: 100 }]))
  const items = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`word:${i}`, { timesCorrect: i === 0 ? 0 : 1 } as ItemProgress]))
  const courses = { k: { lessons: { a: done, b: done } }, [HANGUL_PROGRESS]: { lessons: Object.fromEntries(GROUPS.map(({ id }) => [id, done])) } }
  const badges = getBadges({ ...createEmptyProgress(), activity, items }, courses)
  expect(find(badges, 'streak')).toEqual({ id: 'streak', value: 3, level: 1, reached: 3, next: 7 })
  expect(find(badges, 'answers')).toMatchObject({ value: 600, level: 2, reached: 500, next: 1000 })
  expect(find(badges, 'words')).toMatchObject({ value: 10, level: 1 })
  expect(find(badges, 'lessons')).toMatchObject({ value: 2, level: 1, next: 10 })
  expect(find(badges, 'hangul')).toEqual({ id: 'hangul', value: 8, level: 1, reached: 8 })
})

it('remembers what was shown, and survives bad data', () => {
  const storage = createMemoryStorage()
  expect(readSeen(storage)).toEqual({})
  keepSeen([{ id: 'streak', value: 7, level: 2 }], storage)
  expect(readSeen(storage)).toEqual({ streak: 2 })
  storage.setItem('hanzivocab.badgesSeen', '{"streak":"x"}')
  expect(readSeen(storage)).toEqual({})
})
