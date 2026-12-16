import { describe, expect, it } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { createEmptyProgress, recordAnswer, recordWritingAnswer, resetProgress, setItemExcluded } from './progress.ts'
import { loadProgress, PROGRESS_STORAGE_KEY, saveProgress } from './storage.ts'

const now = new Date(2026, 8, 28, 10, 0)

describe('saveProgress / loadProgress', () => {
  it('saves progress and loads it back unchanged', () => {
    const storage = memoryStorage()
    const progress = recordAnswer(createEmptyProgress(), 'char:你', true, now)

    expect(saveProgress(progress, storage)).toBe(true)
    expect(loadProgress(storage)).toEqual(progress)
  })

  it('also keeps writing progress', () => {
    const storage = memoryStorage()
    const progress = recordWritingAnswer(recordAnswer(createEmptyProgress(), 'char:你', true, now), 'char:你', true, now)

    saveProgress(progress, storage)
    expect(loadProgress(storage).writing).toEqual(progress.writing)
  })

  it('keeps lastWrong on a writing record, and drops it when it is not true, keeping the record', () => {
    const record = { itemId: 'word:谢谢', timesSeen: 1, timesCorrect: 0, timesWrong: 1, masteryLevel: 0, lastReviewedAt: 'a', nextReviewAt: 'b' }
    const storage = memoryStorage({
      'hanzivocab.progress': JSON.stringify({
        version: 1,
        items: {},
        activity: {},
        writing: { 'word:谢谢': { ...record, lastWrong: true }, 'word:你好': { ...record, itemId: 'word:你好', lastWrong: 'x' } },
      }),
    })
    const { writing } = loadProgress(storage)
    expect(writing['word:谢谢']?.lastWrong).toBe(true)
    expect(writing['word:你好']).toEqual({ ...record, itemId: 'word:你好' })
  })

  it('also keeps the characters taught for writing, dropping malformed ones', () => {
    const storage = memoryStorage({
      'hanzivocab.progress': JSON.stringify({ version: 1, items: {}, activity: {}, writingTaught: { 你: '2026-09-28T10:00:00.000Z', 好: 3 } }),
    })
    expect(loadProgress(storage).writingTaught).toEqual({ 你: '2026-09-28T10:00:00.000Z' })
  })

  it('progress saved before writing existed loads with no writing records', () => {
    const storage = memoryStorage({ 'hanzivocab.progress': JSON.stringify({ version: 1, items: {}, activity: {} }) })
    expect(loadProgress(storage)).toEqual(createEmptyProgress())
  })

  it('keeps the book of mistakes, also kinds from a newer app, dropping only broken entries', () => {
    const day = '2026-09-28T10:00:00.000Z'
    const good = { wrong: 2, wrongAt: day, changedAt: day }
    const mistakes = {
      '["sentence-order","我是学生","hsk1","l1"]': { ...good, rightOn: '2026-09-28' },
      '["new-kind","x"]': { ...good, left: true, extra: 1 },
      '["listen-choice","word:好"]': { ...good, changedAt: 'soon' },
      '["listen-choice","word:你"]': { ...good, wrong: '2' },
      '["listen-choice","word:他"]': null,
      nonsense: good,
    }
    const progress = recordAnswer(createEmptyProgress(), 'char:你', true, now)
    const load = (value: unknown) => loadProgress(memoryStorage({ 'hanzivocab.progress': JSON.stringify({ version: 1, ...progress, mistakes: value }) }))
    expect(Object.keys(load(mistakes).mistakes)).toEqual(Object.keys(mistakes).slice(0, 2))
    expect(load(mistakes).mistakes['["new-kind","x"]']).toEqual({ ...good, left: true, extra: 1 })
    expect(load(mistakes).items).toEqual(progress.items)
    expect(load('?')).toEqual(progress)
  })

  it('also keeps the items the user chose not to learn, dropping malformed ones', () => {
    const progress = setItemExcluded(createEmptyProgress(), 'word:谢谢', true, now)
    const storage = memoryStorage()
    saveProgress(progress, storage)
    expect(loadProgress(storage)).toEqual(progress)

    const saved = { version: 1, items: {}, activity: {}, excluded: { ...progress.excluded, 'word:你': { excluded: 'yes' } } }
    expect(loadProgress(memoryStorage({ 'hanzivocab.progress': JSON.stringify(saved) }))).toEqual(progress)
  })

  it('saves the format version', () => {
    const storage = memoryStorage()
    saveProgress(createEmptyProgress(), storage)

    expect(JSON.parse(storage.getItem('hanzivocab.progress')!)).toMatchObject({ version: 1 })
  })

  it('starts from scratch with no saved data', () => {
    expect(loadProgress(memoryStorage())).toEqual(createEmptyProgress())
  })

  it.each([
    ['broken JSON', '{oops'],
    ['another version', JSON.stringify({ version: 99, items: {}, activity: {} })],
    ['no items', JSON.stringify({ version: 1, activity: {} })],
  ])('starts from scratch with invalid data (%s)', (_case, saved) => {
    expect(loadProgress(memoryStorage({ 'hanzivocab.progress': saved }))).toEqual(createEmptyProgress())
  })

  it('discards only the bad entries', () => {
    const good = recordAnswer(createEmptyProgress(), 'char:你', true, now)
    const saved = {
      version: 1,
      items: { ...good.items, 'char:好': { itemId: 'char:好', timesSeen: 'many' } },
      activity: { ...good.activity, '2026-09-27': null },
    }

    expect(loadProgress(memoryStorage({ 'hanzivocab.progress': JSON.stringify(saved) }))).toEqual(good)
  })
})

describe('skills in saved progress', () => {
  it('keeps per-skill records and drops items whose skills are malformed', () => {
    const storage = memoryStorage()
    const progress = recordAnswer(createEmptyProgress(), 'word:你好', true, new Date(), { tones: true })
    saveProgress(progress, storage)
    expect(loadProgress(storage).items['word:你好']?.skills).toEqual({ tones: { correct: 1, wrong: 0, streak: 1 } })

    const saved = JSON.parse(storage.getItem(PROGRESS_STORAGE_KEY)!)
    saved.items['word:你好'].skills = { tones: 'oops' }
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(saved))
    expect(loadProgress(storage).items['word:你好']).toBeUndefined()
  })
})

describe('when the progress was deleted', () => {
  it('is saved and loaded; a bad date is dropped, not the progress', () => {
    const storage = memoryStorage()
    const progress = recordAnswer(resetProgress(new Date()), 'char:你', true, new Date())
    saveProgress(progress, storage)
    expect(loadProgress(storage)).toEqual(progress)
    for (const resetAt of ['not a date', 5, null]) {
      storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ version: 1, ...progress, resetAt }))
      expect(loadProgress(storage)).not.toHaveProperty('resetAt')
      expect(loadProgress(storage).items).toEqual(progress.items)
    }
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ version: 1, ...progress, resetAt: '2026-12-01T07:00:00+07:00' }))
    expect(loadProgress(storage).resetAt).toBe('2026-12-01T00:00:00.000Z') // dates are compared as text
  })
})
