import { expect, it } from 'vitest'
import { createMemoryStorage } from '../../lib/storage.ts'
import { createEmptyProgress } from '../progress/progress.ts'
import type { ItemProgress, ProgressData } from '../progress/types.ts'
import { drawQuests, getQuests, keepQuests, type QuestData } from './quests.ts'

const now = new Date(2027, 0, 5, 12)
const yesterday = new Date(2027, 0, 4, 12).toISOString()
const item = (lastReviewedAt: string, timesSeen = 1) => ({ timesSeen, timesCorrect: 1, lastReviewedAt }) as ItemProgress
const words = (n: number, at: string) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`word:${at}${i}`, item(at)])) as ProgressData['items']
const mistake = (rightOn?: string) => ({ wrong: 1, wrongAt: yesterday, changedAt: yesterday, ...(rightOn && { rightOn }) })
const data = (progress: Partial<ProgressData> = {}, rest: Partial<QuestData> = {}): QuestData => ({ progress: { ...createEmptyProgress(), ...progress }, courses: {}, dailyGoal: 20, hasLesson: true, ...rest })
const full = data({ items: words(12, yesterday), mistakes: { a: mistake(), b: mistake() } })

it('offers only what can be done', () => {
  expect(drawQuests(data({}, { hasLesson: false }), now)).toEqual(['correct'])
  expect(drawQuests(data(), now)).toEqual(['correct', 'lesson'])
  expect(drawQuests(full, now)).toHaveLength(3)
})

it('draws others from one day to the next, and all of them in time', () => {
  const draws = Array.from({ length: 14 }, (_, i) => drawQuests(full, new Date(2027, 0, 5 + i)).join())
  expect(new Set(draws).size).toBeGreaterThan(3)
  expect(new Set(draws.join().split(',')).size).toBe(5)
})

it('keeps the draw of the day, by language, while the learner goes on', () => {
  const storage = createMemoryStorage()
  keepQuests(['correct'], 'zh', now, storage)
  keepQuests(['lesson'], 'ko', now, storage)
  keepQuests(['words'], 'zh', now, storage)
  const ids = (code: 'zh' | 'ko', day = now) => getQuests(full, code, day, storage).map(({ id }) => id)
  expect(ids('zh')).toEqual(['correct'])
  expect(ids('ko')).toEqual(['lesson'])
  expect(ids('zh', new Date(2027, 0, 6))).toHaveLength(3)
})

it('counts what was done today, up to the target', () => {
  const today = now.toISOString()
  const storage = createMemoryStorage()
  const read = (id: Parameters<typeof keepQuests>[0][number], of: QuestData) => {
    const own = createMemoryStorage()
    keepQuests([id], 'zh', now, own)
    return getQuests(of, 'zh', now, own)[0]
  }
  expect(read('correct', data({ activity: { '2027-01-05': { answers: 9, correct: 7 }, '2027-01-04': { answers: 50, correct: 50 } } }))).toEqual({ id: 'correct', done: 7, target: 15 })
  expect(read('words', data({ items: { ...words(12, today), ...words(3, yesterday) } }))).toEqual({ id: 'words', done: 10, target: 10 })
  // Only marked as taught, not practised
  expect(read('words', data({ items: { 'word:x': item(today, 0) } }))?.done).toBe(0)
  expect(read('writing', data({ writing: words(2, today) }))?.done).toBe(2)
  expect(read('mistakes', data({ mistakes: { a: mistake('2027-01-05'), b: mistake('2027-01-04'), c: mistake() } }))?.done).toBe(1)
  const lesson = (at: string) => ({ status: 'done' as const, at, score: 1 })
  expect(read('lesson', data({}, { courses: { k: { lessons: { a: lesson(yesterday) } } } }))?.done).toBe(0)
  expect(read('lesson', data({}, { courses: { k: { lessons: { a: lesson(today), b: lesson(today) } } } }))).toEqual({ id: 'lesson', done: 1, target: 1 })
  storage.setItem('hanzivocab.quests', '{"day":"2027-01-05","zh":["nope",3]}')
  expect(getQuests(full, 'zh', now, storage)).toEqual([])
})
