import { describe, expect, it } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { addDays, toDateKey } from '../../lib/dates.ts'
import { applyHskLevel, createEmptyProgress, recordAnswer, recordWritingAnswer } from './progress.ts'
import { getRecall } from './stats.ts'
import { loadProgress, saveProgress } from './storage.ts'
import type { ProgressData } from './types.ts'

const now = new Date(2026, 8, 28, 18, 30)
const id = 'word:你好'
const answer = (progress: ProgressData, correct: boolean, day: number) => recordAnswer(progress, id, correct, addDays(now, day))

describe('the memory of an item', () => {
  it('is kept with its record, for reading and for writing, and survives saving', () => {
    const progress = recordWritingAnswer(answer(createEmptyProgress(), true, 0), id, false, now)
    expect(progress.items[id]?.memory).toEqual({ s: 2.31, d: 2.12 })
    expect(progress.writing[id]?.memory?.s).toBe(0.21)
    const storage = memoryStorage()
    saveProgress(progress, storage)
    expect(loadProgress(storage)).toEqual(progress)
  })

  it('a damaged one is dropped and the record stays', () => {
    const progress = answer(createEmptyProgress(), true, 0)
    for (const memory of [{ s: 0, d: 5 }, { s: 3 }, 'x', null]) {
      const storage = memoryStorage()
      saveProgress({ ...progress, items: { [id]: { ...progress.items[id]!, memory: memory as never } } }, storage)
      const { memory: _memory, ...rest } = progress.items[id]!
      expect(loadProgress(storage).items[id]).toEqual(rest)
    }
  })

  it('of a word made basic by the HSK level comes back when the level is lowered', () => {
    const progress = answer(createEmptyProgress(), true, 0)
    const items = [{ itemId: id, hskLevel: 1 }] as const
    const basic = applyHskLevel(progress, items, 3, now)
    expect(basic.items[id]?.memory).toBeUndefined()
    expect(applyHskLevel(basic, items, null, now).items[id]).toEqual(progress.items[id])
  })
})

describe('what is still remembered on review', () => {
  it('counts the first answer of a later day, with the chance FSRS gave it', () => {
    let progress = answer(createEmptyProgress(), true, 0)
    progress = answer(progress, true, 0)
    expect(progress.activity[toDateKey(now)]?.recall).toBeUndefined()
    progress = answer(progress, false, 2)
    progress = answer(progress, true, 2)
    const recall = progress.activity[toDateKey(addDays(now, 2))]?.recall
    expect(recall).toMatchObject({ asked: 1, right: 0 })
    expect(recall?.expected).toBeCloseTo(0.91, 1)
  })

  it('does not count words whose memory was only guessed from before FSRS', () => {
    const progress = answer(createEmptyProgress(), true, 0)
    delete progress.items[id]!.memory
    expect(answer(progress, true, 2).activity[toDateKey(addDays(now, 2))]?.recall).toBeUndefined()
  })

  it('is summed over the last 30 days, and not shown before 20 reviews', () => {
    const day = (ago: number, asked: number, right: number) => ({ [toDateKey(addDays(now, -ago))]: { answers: asked, correct: right, recall: { asked, right, expected: asked * 0.9 } } })
    expect(getRecall(day(1, 19, 19), now)).toBeUndefined()
    expect(getRecall({ ...day(0, 10, 9), ...day(29, 10, 7), ...day(30, 50, 0) }, now)).toEqual({ right: 0.8, expected: 0.9 })
  })
})
