import { describe, expect, it } from 'vitest'
import {
  applyHskLevel,
  countHskLevelChanges,
  createEmptyProgress,
  getDisplayStatus,
  getItemStatus,
  introduceItem,
  isDue,
  isExcluded,
  isLearned,
  markCharactersTaught,
  markItemKnown,
  MASTERED_LEVEL,
  recordAnswer,
  recordStudy,
  recordWritingAnswer,
  resetProgress,
  restoreProgress,
  setItemExcluded,
} from './progress.ts'
import { recordQuestionAnswer } from './mistakes.ts'
import type { ProgressData } from './types.ts'

const monday = new Date(2026, 8, 28, 10, 0)
const tuesday = new Date(2026, 8, 29, 9, 0)

describe('recordWritingAnswer', () => {
  it('only changes writing progress, and counts for the day like any answer', () => {
    const read = recordAnswer(createEmptyProgress(), 'word:谢谢', true, monday)
    const written = recordWritingAnswer(read, 'word:谢谢', false, tuesday)

    expect(written.items).toBe(read.items)
    expect(written.writing['word:谢谢']).toMatchObject({ timesSeen: 1, timesWrong: 1, masteryLevel: 0 })
    expect(written.activity['2026-09-29']).toEqual({ answers: 1, correct: 0 })
  })

  it('remembers a failed last attempt and forgets it on a pass', () => {
    const read = recordAnswer(createEmptyProgress(), 'word:谢谢', true, monday)
    const wrong = recordWritingAnswer(read, 'word:谢谢', false, monday)
    expect(wrong.writing['word:谢谢']?.lastWrong).toBe(true)

    const right = recordWritingAnswer(wrong, 'word:谢谢', true, tuesday)
    expect(right.writing['word:谢谢']?.lastWrong).toBeUndefined()
    expect('lastWrong' in right.writing['word:谢谢']!).toBe(false)
    expect(right.items).toBe(read.items)
  })

  it('keeps a failed last attempt when the pass is an in-session retry', () => {
    const wrong = recordWritingAnswer(createEmptyProgress(), 'word:谢谢', false, monday)
    const retried = recordWritingAnswer(wrong, 'word:谢谢', true, monday, true)
    expect(retried.writing['word:谢谢']?.lastWrong).toBe(true)
    expect(retried.writing['word:谢谢']?.timesCorrect).toBe(1)
    // A fail on a retry still marks it; a first-attempt pass clears it
    expect(recordWritingAnswer(createEmptyProgress(), 'word:谢谢', false, monday, true).writing['word:谢谢']?.lastWrong).toBe(true)
    expect(recordWritingAnswer(retried, 'word:谢谢', true, tuesday).writing['word:谢谢']?.lastWrong).toBeUndefined()
    // A retry pass on a word not marked wrong does not mark it
    expect(recordWritingAnswer(createEmptyProgress(), 'word:谢谢', true, monday, true).writing['word:谢谢']?.lastWrong).toBeUndefined()
  })
})

describe('activity by language', () => {
  it('keeps the Korean part of a day apart, whatever records the answer', () => {
    let progress = recordAnswer(createEmptyProgress(), 'word:你好', false, monday)
    expect(Object.values(progress.activity)[0]).toEqual({ answers: 1, correct: 0 })
    progress = recordAnswer(progress, 'word:사과', true, monday)
    progress = recordWritingAnswer(progress, 'word:사과', false, monday)
    progress = recordStudy(progress, true, monday, 'ko')
    progress = recordStudy(progress, true, monday, 'zh')
    expect(Object.values(progress.activity)[0]).toEqual({ answers: 5, correct: 3, ko: { answers: 3, correct: 2 } })
  })
})

describe('recordStudy', () => {
  it('counts for the day, and nothing else changes', () => {
    const before = recordAnswer(createEmptyProgress(), 'word:谢谢', true, monday)
    const wrong = recordStudy(before, false, monday)
    const right = recordStudy(wrong, true, monday)
    expect(wrong.activity['2026-09-28']).toEqual({ answers: 2, correct: 1 })
    expect(right.activity['2026-09-28']).toEqual({ answers: 3, correct: 2 })
    expect(right.items).toBe(before.items)
    expect(right.writing).toBe(before.writing)
  })
})

describe('recordAnswer', () => {
  it('creates progress for a new item', () => {
    const progress = recordAnswer(createEmptyProgress(), 'char:你', true, monday)

    expect(progress.items['char:你']).toEqual({
      itemId: 'char:你',
      timesSeen: 1,
      timesCorrect: 1,
      timesWrong: 0,
      masteryLevel: 1,
      lastReviewedAt: monday.toISOString(),
      nextReviewAt: new Date(2026, 8, 30).toISOString(),
      memory: { s: 2.31, d: 2.12 },
    })
  })

  it('accumulates answers and applies spaced repetition', () => {
    let progress = recordAnswer(createEmptyProgress(), 'word:你好', true, monday)
    progress = recordAnswer(progress, 'word:你好', true, tuesday)
    expect(progress.items['word:你好']).toMatchObject({ timesSeen: 2, timesCorrect: 2, masteryLevel: 3 })

    progress = recordAnswer(progress, 'word:你好', false, tuesday)
    expect(progress.items['word:你好']).toMatchObject({ timesSeen: 3, timesWrong: 1, masteryLevel: 0 })
  })

  it("adds answers to each day's activity", () => {
    let progress = recordAnswer(createEmptyProgress(), 'char:你', true, monday)
    progress = recordAnswer(progress, 'char:好', false, monday)
    progress = recordAnswer(progress, 'char:你', true, tuesday)

    expect(progress.activity).toEqual({
      '2026-09-28': { answers: 2, correct: 1 },
      '2026-09-29': { answers: 1, correct: 1, recall: { asked: 1, right: 1, expected: expect.closeTo(0.95, 1) } },
    })
  })

  it('does not modify the previous progress', () => {
    const empty = createEmptyProgress()
    recordAnswer(empty, 'char:你', true, monday)

    expect(empty).toEqual(createEmptyProgress())
  })
})

describe('getItemStatus', () => {
  it('distinguishes new, learning and mastered', () => {
    const progress = recordAnswer(createEmptyProgress(), 'char:你', true, monday)
    const item = progress.items['char:你']!

    expect(getItemStatus(undefined)).toBe('new')
    expect(getItemStatus(item)).toBe('learning')
    expect(getItemStatus({ ...item, masteryLevel: MASTERED_LEVEL })).toBe('mastered')
  })
})

describe('isDue', () => {
  it('an item first answered correctly today is due in two days; a missed one, today', () => {
    let progress = recordAnswer(createEmptyProgress(), 'char:你', true, monday)
    progress = recordAnswer(progress, 'char:好', false, monday)

    expect(isDue(progress.items['char:你'], monday)).toBe(false)
    expect(isDue(progress.items['char:你'], tuesday)).toBe(false)
    expect(isDue(progress.items['char:你'], new Date(2026, 8, 30))).toBe(true)
    expect(isDue(progress.items['char:好'], monday)).toBe(true)
    expect(isDue(undefined, monday)).toBe(false)
  })
})

describe('introduceItem', () => {
  const now = new Date(2026, 8, 28, 12)

  it('marks the item as learned, with its first review today, without counting as an answer', () => {
    const progress = introduceItem(createEmptyProgress(), 'word:你好', now)

    expect(isLearned(progress, 'word:你好')).toBe(true)
    expect(getItemStatus(progress.items['word:你好'])).toBe('learning')
    expect(progress.items['word:你好']).toMatchObject({ masteryLevel: 0, timesSeen: 0 })
    expect(isDue(progress.items['word:你好'], now)).toBe(true)
    expect(progress.activity).toEqual({})
  })

  it('leaves an item that already had progress alone', () => {
    const progress = recordAnswer(createEmptyProgress(), 'word:你好', true, now)

    expect(introduceItem(progress, 'word:你好', now)).toBe(progress)
  })
})

describe('markItemKnown', () => {
  const now = new Date(2026, 8, 28, 12)

  it("marks it as mastered and it isn't due for review for 30 days", () => {
    const progress = markItemKnown(createEmptyProgress(), 'word:你好', now)
    const item = progress.items['word:你好']

    expect(isLearned(progress, 'word:你好')).toBe(true)
    expect(getItemStatus(item)).toBe('mastered')
    expect(item).toMatchObject({ timesSeen: 0 })
    expect(isDue(item, new Date(2026, 9, 27, 23))).toBe(false)
    expect(isDue(item, new Date(2026, 9, 28))).toBe(true)
    expect(progress.activity).toEqual({})
  })

  it('if it is later missed, it is reviewed again like any other', () => {
    let progress = markItemKnown(createEmptyProgress(), 'word:你好', now)
    progress = recordAnswer(progress, 'word:你好', false, new Date(2026, 9, 28, 9))

    expect(progress.items['word:你好']).toMatchObject({ masteryLevel: 0, timesWrong: 1 })
    expect(getItemStatus(progress.items['word:你好'])).toBe('learning')
  })

  it('leaves an item that already had progress alone', () => {
    const progress = introduceItem(createEmptyProgress(), 'word:你好', now)

    expect(markItemKnown(progress, 'word:你好', now)).toBe(progress)
  })
})

describe('setItemExcluded', () => {
  it('excludes an item without creating an SRS record, and can be undone', () => {
    const excluded = setItemExcluded(createEmptyProgress(), 'word:谢谢', true, monday)

    expect(isExcluded(excluded, 'word:谢谢')).toBe(true)
    expect(isLearned(excluded, 'word:谢谢')).toBe(false)
    expect(getDisplayStatus(excluded, 'word:谢谢')).toBe('excluded')

    const undone = setItemExcluded(excluded, 'word:谢谢', false, tuesday)
    expect(isExcluded(undone, 'word:谢谢')).toBe(false)
    expect(getDisplayStatus(undone, 'word:谢谢')).toBe('new')
    // Kept as a record of the choice, for syncing (see mergeProgress)
    expect(undone.excluded['word:谢谢']).toEqual({ excluded: false, changedAt: tuesday.toISOString() })
  })

  it('an item that is being studied shows its real status even if it was excluded', () => {
    const progress = introduceItem(setItemExcluded(createEmptyProgress(), 'word:谢谢', true, monday), 'word:谢谢', tuesday)
    expect(getDisplayStatus(progress, 'word:谢谢')).toBe('learning')
  })
})

describe('restoreProgress', () => {
  it("undoes an answer: the item's record and the day's activity go back to how they were", () => {
    const before = recordAnswer(recordAnswer(createEmptyProgress(), 'char:你', true, monday), 'char:好', true, tuesday)
    const after = recordAnswer(before, 'char:你', false, tuesday)

    expect(restoreProgress(after, before, ['char:你'], tuesday)).toEqual(before)
  })

  it('removes what the step created, and keeps changes to other items', () => {
    const before = recordAnswer(createEmptyProgress(), 'char:好', true, monday)
    const written = markCharactersTaught(recordWritingAnswer(before, 'word:谢谢', true, tuesday), ['谢'], tuesday)
    // Something else changed meanwhile (e.g. a sync): it stays
    const current = recordAnswer(written, 'char:你', true, monday)

    const restored = restoreProgress(current, before, ['word:谢谢'], tuesday)
    expect(restored.writing).toEqual({})
    expect(restored.writingTaught).toEqual({})
    expect(restored.items['char:你']).toEqual(current.items['char:你'])
    expect(restored.activity).toEqual(before.activity)
  })

  it('touches only the undone question, also after a reload made every record a new object', () => {
    const [a, b] = ['["fill-blank","a","k","l"]', '["fill-blank","b","k","l"]']
    const answer = (progress: ProgressData, key: string, now: Date) => ({ ...progress, mistakes: recordQuestionAnswer(progress.mistakes, key, false, now) })
    const before = answer(createEmptyProgress(), a, monday)
    // Answered here, then another tab recorded `b` and missed `a` too: all of it read back from storage
    const current: ProgressData = JSON.parse(JSON.stringify(answer(answer(before, a, tuesday), b, tuesday)))

    const undone = restoreProgress(current, before, [], tuesday, a)
    expect(undone.mistakes[a]).toMatchObject({ wrong: 1 })
    expect(undone.mistakes[b]).toEqual(current.mistakes[b])
    expect(restoreProgress(current, before, ['word:谢谢'], tuesday).mistakes).toEqual(current.mistakes)
  })

  it('undoes an exclusion by keeping the choice as not excluded, for syncing', () => {
    const before = createEmptyProgress()
    const excluded = setItemExcluded(before, 'word:谢谢', true, monday)

    const restored = restoreProgress(excluded, before, ['word:谢谢'], tuesday)
    expect(isExcluded(restored, 'word:谢谢')).toBe(false)
    expect(restored.excluded['word:谢谢']).toEqual({ excluded: false, changedAt: tuesday.toISOString() })
  })
})

describe('applyHskLevel', () => {
  const now = new Date(2026, 8, 28, 12)
  const items = [
    { itemId: 'word:你好', hskLevel: 1 },
    { itemId: 'word:认识', hskLevel: 2 },
    { itemId: 'word:经常', hskLevel: 3 },
    { itemId: 'word:安排', hskLevel: 4 },
  ] as const
  const in30Days = new Date(2026, 9, 28)

  it('with HSK 3, marks up to HSK 3 as mastered and leaves HSK 1 as basic', () => {
    const progress = applyHskLevel(createEmptyProgress(), items, 3, now)

    expect(progress.items['word:你好']).toMatchObject({ masteryLevel: 5, basic: true })
    expect(isDue(progress.items['word:你好'], new Date(2027, 0, 1))).toBe(false)
    for (const itemId of ['word:认识', 'word:经常'] as const) {
      expect(getItemStatus(progress.items[itemId])).toBe('mastered')
      expect(progress.items[itemId]?.basic).toBeUndefined()
      expect(isDue(progress.items[itemId], new Date(2026, 9, 27))).toBe(false)
    }
    expect(progress.items['word:安排']).toBeUndefined()
    expect(progress.activity).toEqual({})
  })

  it('spreads the first reviews across different days from 30 days on', () => {
    const progress = applyHskLevel(createEmptyProgress(), items, 1, now)
    const withTwo = applyHskLevel(createEmptyProgress(), items, 2, now)

    expect(progress.items['word:你好']?.nextReviewAt).toBe(in30Days.toISOString())
    expect(withTwo.items['word:认识']?.nextReviewAt).toBe(new Date(2026, 9, 29).toISOString())
  })

  it('leaves items already being studied within the level alone, but not basic ones', () => {
    let progress = recordAnswer(createEmptyProgress(), 'word:经常', false, now)
    progress = recordAnswer(progress, 'word:你好', false, now)
    progress = applyHskLevel(progress, items, 3, now)

    expect(progress.items['word:经常']).toMatchObject({ masteryLevel: 0, timesWrong: 1 })
    expect(progress.items['word:你好']).toMatchObject({ masteryLevel: 5, timesWrong: 1, basic: true })
  })

  it('when lowering the level, items marked only by the level become new again', () => {
    let progress = applyHskLevel(createEmptyProgress(), items, 3, now)
    progress = applyHskLevel(progress, items, 2, now)

    expect(progress.items['word:经常']).toBeUndefined()
    expect(getItemStatus(progress.items['word:认识'])).toBe('mastered')
    // With HSK 2, HSK 1 is no longer basic: it stays mastered and is reviewed now and then
    expect(progress.items['word:你好']?.basic).toBeUndefined()
    expect(getItemStatus(progress.items['word:你好'])).toBe('mastered')

    progress = applyHskLevel(progress, items, null, now)
    expect(progress.items).toEqual({})
  })

  it('when lowering the level, answered items are kept and basic ones get their own level and date back', () => {
    let progress = recordAnswer(createEmptyProgress(), 'word:你好', true, now)
    const own = progress.items['word:你好']
    progress = applyHskLevel(progress, items, 3, now)
    progress = recordAnswer(progress, 'word:经常', true, now)
    progress = applyHskLevel(progress, items, null, now)

    expect(progress.items['word:你好']).toEqual(own)
    expect(progress.items['word:经常']).toMatchObject({ timesCorrect: 1 })
    expect(progress.items['word:认识']).toBeUndefined()
  })

  it('a basic item saved before its own level was kept goes on as mastered', () => {
    const { beforeBasic: _, ...old } = applyHskLevel(recordAnswer(createEmptyProgress(), 'word:你好', true, now), items, 3, now).items['word:你好']!
    const lowered = applyHskLevel({ ...createEmptyProgress(), items: { 'word:你好': old } }, items, null, now)
    expect(lowered.items['word:你好']).toMatchObject({ masteryLevel: 5, nextReviewAt: in30Days.toISOString() })
  })

  it('counts what a level would change', () => {
    const studied = recordAnswer(createEmptyProgress(), 'word:你好', true, now)
    expect(countHskLevelChanges(studied, items, 3, now)).toEqual({ known: 2, basic: 1, basicStudied: 1, again: 0, removed: 0 })
    const applied = applyHskLevel(studied, items, 3, now)
    expect(countHskLevelChanges(applied, items, null, now)).toEqual({ known: 0, basic: 0, basicStudied: 0, again: 1, removed: 2 })
    expect(countHskLevelChanges(applied, items, 3, now)).toEqual({ known: 0, basic: 0, basicStudied: 0, again: 0, removed: 0 })
  })

  it("doesn't remove items marked as already mastered in Learn", () => {
    let progress = markItemKnown(createEmptyProgress(), 'word:经常', now)
    progress = applyHskLevel(progress, items, 3, now)
    progress = applyHskLevel(progress, items, 1, now)

    expect(getItemStatus(progress.items['word:经常'])).toBe('mastered')
  })

  it('a missed basic item loses the flag and returns to normal repetition', () => {
    let progress = applyHskLevel(createEmptyProgress(), items, 3, now)
    progress = recordAnswer(progress, 'word:你好', false, now)

    expect(progress.items['word:你好']?.basic).toBeUndefined()
    expect(isDue(progress.items['word:你好'], now)).toBe(true)
  })
})

describe('resetProgress', () => {
  const when = new Date('2026-09-29T10:00:00.000Z')

  it('is empty but for when it happened', () => {
    expect(resetProgress(when)).toEqual({ ...createEmptyProgress(), resetAt: '2026-09-29T10:00:00.000Z' })
  })

  it('always comes after the one before, even if that clock was ahead', () => {
    expect(resetProgress(when, { ...createEmptyProgress(), resetAt: '2026-12-01T00:00:00.000Z' }).resetAt).toBe('2026-12-01T00:00:00.001Z')
    expect(resetProgress(when, { ...createEmptyProgress(), resetAt: '2026-01-01T00:00:00.000Z' }).resetAt).toBe(when.toISOString())
  })

  it('the date survives whatever comes next: an answer, its undo, a level', () => {
    const before = resetProgress(when)
    const after = recordAnswer(before, 'char:你', true, when)
    expect(after.resetAt).toBe(before.resetAt)
    expect(restoreProgress(after, before, ['char:你'], when)).toEqual(before)
    expect(applyHskLevel(after, [], 1, when).resetAt).toBe(before.resetAt)
  })
})
