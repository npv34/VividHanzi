import { expect, it } from 'vitest'
import { createEmptyProgress, recordLetters } from '../progress/progress.ts'
import { loadProgress, saveProgress } from '../progress/storage.ts'
import { mergeProgress } from '../sync/merge.ts'
import { createMemoryStorage } from '../../lib/storage.ts'
import { letterLevels, weakLetters } from './letterLevels.ts'

const now = new Date(2027, 0, 10)
const at = (day: number) => new Date(2027, 0, day).toISOString()
const withLetters = (letters: Record<string, { level: number; at: string }>) => ({ ...createEmptyProgress(), letters })

it('goes up one when right, down two when wrong, between 0 and 4', () => {
  let progress = createEmptyProgress()
  for (let i = 0; i < 6; i++) progress = recordLetters(progress, { ㄱ: true, ㄴ: false }, now)
  expect(progress.letters).toEqual({ ㄱ: { level: 4, at: now.toISOString() }, ㄴ: { level: 0, at: now.toISOString() } })
  expect(recordLetters(progress, { ㄱ: false }, now).letters!.ㄱ!.level).toBe(2)
})

it('practises the least known first, those known by heart only after two weeks', () => {
  const progress = withLetters({ ㄱ: { level: 4, at: at(9) }, ㄴ: { level: 1, at: at(9) }, ㄷ: { level: 0, at: at(9) }, ㄹ: { level: 1, at: at(2) } })
  expect(weakLetters(progress, undefined, now)).toEqual(['ㄷ', 'ㄹ', 'ㄴ'])
  expect(weakLetters(progress, undefined, new Date(2027, 1, 20))).toContain('ㄱ')
  // Two letters make no practice
  expect(weakLetters(withLetters({ ㄱ: { level: 1, at: at(9) }, ㄴ: { level: 1, at: at(9) } }), undefined, now)).toEqual([])
})

it('a group done before levels were kept counts as half known', () => {
  const done = { lessons: { 'vowels-2': { status: 'done' as const, at: at(1), score: 1 } } }
  expect([...letterLevels(withLetters({ ㅑ: { level: 4, at: at(2) } }), done)]).toEqual([['ㅑ', 4], ['ㅕ', 2], ['ㅛ', 2], ['ㅠ', 2]])
})

it('is saved, and two devices keep the latest of each letter', () => {
  const storage = createMemoryStorage()
  saveProgress({ ...withLetters({ ㄱ: { level: 3, at: at(5) } }) }, storage)
  expect(loadProgress(storage).letters).toEqual({ ㄱ: { level: 3, at: at(5) } })
  const other = withLetters({ ㄱ: { level: 1, at: at(6) }, ㄴ: { level: 2, at: at(1) } })
  for (const merged of [mergeProgress(loadProgress(storage), other), mergeProgress(other, loadProgress(storage))]) expect(merged.letters).toEqual(other.letters)
  expect(mergeProgress(createEmptyProgress(), createEmptyProgress())).not.toHaveProperty('letters')
  // Deleted on one device: what the other had before does not come back
  expect(mergeProgress({ ...createEmptyProgress(), resetAt: at(4) }, other).letters).toEqual({ ㄱ: { level: 1, at: at(6) } })
})
