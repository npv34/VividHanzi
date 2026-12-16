import { describe, expect, it } from 'vitest'
import type { CustomSet } from '../customSets/types.ts'
import type { ItemProgress, ProgressData } from '../progress/types.ts'
import { mergeCustomSets, mergeMyStudies, mergeProgress } from './merge.ts'

function item(itemId: ItemProgress['itemId'], lastReviewedAt: string, timesSeen = 1): ItemProgress {
  return {
    itemId,
    timesSeen,
    timesCorrect: timesSeen,
    timesWrong: 0,
    masteryLevel: 1,
    lastReviewedAt,
    nextReviewAt: lastReviewedAt,
  }
}

function customSet(id: string, updatedAt: string, name = id): CustomSet {
  return { id, name, description: '', itemIds: [], meanings: {}, sentences: [], createdAt: updatedAt, updatedAt }
}

describe('mergeProgress', () => {
  it('keeps items that exist on only one side', () => {
    const merged = mergeProgress(
      { excluded: {}, items: { 'char:你': item('char:你', '2026-09-28T10:00:00.000Z') }, mistakes: {}, writingTaught: {}, writing: {}, activity: {} },
      { excluded: {}, items: { 'char:好': item('char:好', '2026-09-27T10:00:00.000Z') }, mistakes: {}, writingTaught: {}, writing: {}, activity: {} },
    )
    expect(Object.keys(merged.items).toSorted()).toEqual(['char:你', 'char:好'])
  })

  it('for an item on both sides, keeps the one reviewed later', () => {
    const older = item('char:你', '2026-09-28T10:00:00.000Z', 5)
    const newer = item('char:你', '2026-09-29T10:00:00.000Z', 2)
    expect(mergeProgress({ excluded: {}, items: { 'char:你': older }, mistakes: {}, writingTaught: {}, writing: {}, activity: {} }, { excluded: {}, items: { 'char:你': newer }, mistakes: {}, writingTaught: {}, writing: {}, activity: {} }).items['char:你']).toBe(newer)
    expect(mergeProgress({ excluded: {}, items: { 'char:你': newer }, mistakes: {}, writingTaught: {}, writing: {}, activity: {} }, { excluded: {}, items: { 'char:你': older }, mistakes: {}, writingTaught: {}, writing: {}, activity: {} }).items['char:你']).toBe(newer)
  })

  it('writing: lastWrong follows the record reviewed later', () => {
    const wrong: ItemProgress = { ...item('char:你', '2026-09-29T10:00:00.000Z'), lastWrong: true }
    const old = item('char:你', '2026-09-28T10:00:00.000Z')
    const side = (record: ItemProgress) => ({ excluded: {}, items: {}, mistakes: {}, writingTaught: {}, writing: { 'char:你': record }, activity: {} })
    expect(mergeProgress(side(wrong), side(old)).writing['char:你']?.lastWrong).toBe(true)
    const passed = item('char:你', '2026-09-30T10:00:00.000Z')
    expect(mergeProgress(side(wrong), side(passed)).writing['char:你']?.lastWrong).toBeUndefined()
  })

  it('on the same review time, keeps the one seen more times', () => {
    const date = '2026-09-28T10:00:00.000Z'
    const more = item('char:你', date, 4)
    expect(mergeProgress({ excluded: {}, items: { 'char:你': item('char:你', date, 1) }, mistakes: {}, writingTaught: {}, writing: {}, activity: {} }, { excluded: {}, items: { 'char:你': more }, mistakes: {}, writingTaught: {}, writing: {}, activity: {} }).items['char:你']).toBe(more)
  })

  it('merges writing progress the same way, apart from recognition', () => {
    const older = item('char:你', '2026-09-28T10:00:00.000Z')
    const newer = item('char:你', '2026-09-29T10:00:00.000Z')
    const merged = mergeProgress(
      { excluded: {}, items: {}, mistakes: {}, writingTaught: {}, writing: { 'char:你': newer }, activity: {} },
      { excluded: {}, items: { 'char:你': older }, mistakes: {}, writingTaught: {}, writing: { 'char:你': older, 'char:好': older }, activity: {} },
    )
    expect(merged.writing['char:你']).toBe(newer)
    expect(Object.keys(merged.writing).toSorted()).toEqual(['char:你', 'char:好'])
    expect(merged.items['char:你']).toBe(older)
  })

  it("for a word excluded or brought back on both sides, keeps the latest choice", () => {
    const excludedMonday = { excluded: true, changedAt: '2026-09-28T10:00:00.000Z' }
    const undoneTuesday = { excluded: false, changedAt: '2026-09-29T10:00:00.000Z' }
    const local = { items: {}, mistakes: {}, writingTaught: {}, writing: {}, activity: {}, excluded: { 'word:你': undoneTuesday, 'word:好': excludedMonday } }
    const remote = { items: {}, mistakes: {}, writingTaught: {}, writing: {}, activity: {}, excluded: { 'word:你': excludedMonday } }

    expect(mergeProgress(local, remote).excluded).toEqual({ 'word:你': undoneTuesday, 'word:好': excludedMonday })
    expect(mergeProgress(remote, local).excluded).toEqual({ 'word:你': undoneTuesday, 'word:好': excludedMonday })
  })

  it('joins the characters taught for writing, keeping the earliest date', () => {
    const empty = { excluded: {}, items: {}, writing: {}, activity: {} }
    const merged = mergeProgress(
      { ...empty, mistakes: {}, writingTaught: { 你: '2026-09-29T10:00:00.000Z', 好: '2026-09-28T10:00:00.000Z' } },
      { ...empty, mistakes: {}, writingTaught: { 你: '2026-09-27T10:00:00.000Z', 谢: '2026-09-30T10:00:00.000Z' } },
    )
    expect(merged.writingTaught).toEqual({
      你: '2026-09-27T10:00:00.000Z',
      好: '2026-09-28T10:00:00.000Z',
      谢: '2026-09-30T10:00:00.000Z',
    })
  })

  it('keeps the day record with more answers instead of adding them up', () => {
    const merged = mergeProgress(
      { excluded: {}, items: {}, mistakes: {}, writingTaught: {}, writing: {}, activity: { '2026-09-28': { answers: 10, correct: 8 }, '2026-09-29': { answers: 2, correct: 1 } } },
      { excluded: {}, items: {}, mistakes: {}, writingTaught: {}, writing: {}, activity: { '2026-09-28': { answers: 4, correct: 4 }, '2026-09-27': { answers: 3, correct: 3 } } },
    )
    expect(merged.activity).toEqual({
      '2026-09-27': { answers: 3, correct: 3 },
      '2026-09-28': { answers: 10, correct: 8 },
      '2026-09-29': { answers: 2, correct: 1 },
    })
  })
})

describe('mergeProgress after progress was deleted', () => {
  // Noon, so the local day is the same wherever the tests run
  const at = (day: string) => `2026-09-${day}T12:00:00.000Z`
  const side = (days: string[], resetAt?: string): ProgressData => ({
    items: Object.fromEntries(days.map((d) => [`char:${d}`, item(`char:${d}`, at(d))])),
    writing: Object.fromEntries(days.map((d) => [`char:${d}`, item(`char:${d}`, at(d))])),
    writingTaught: Object.fromEntries(days.map((d) => [d, at(d)])),
    activity: Object.fromEntries(days.map((d) => [`2026-09-${d}`, { answers: 5, correct: 5 }])),
    excluded: Object.fromEntries(days.map((d) => [`char:${d}`, { excluded: true, changedAt: at(d) }])),
    mistakes: {},
    ...(resetAt && { resetAt }),
  })
  const kept = (p: ProgressData) => [p.items, p.writing, p.writingTaught, p.activity, p.excluded].map((r) => Object.keys(r).map((k) => k.slice(-2)).toSorted().join(' '))

  it('what the other side had before the deletion does not come back', () => {
    const deleted = side([], at('20'))
    const old = side(['10', '19'])
    for (const merged of [mergeProgress(deleted, old), mergeProgress(old, deleted)]) {
      expect(kept(merged)).toEqual(['', '', '', '', ''])
      expect(merged.resetAt).toBe(at('20'))
    }
  })

  it('keeps what either side studied after it', () => {
    const merged = mergeProgress(side(['21'], at('20')), side(['10', '22']))
    expect(kept(merged)).toEqual(Array(5).fill('21 22'))
  })

  it('keeps the rest of the day of the deletion on the side that deleted', () => {
    expect(mergeProgress(side(['20'], at('20')), side(['20', '19'])).activity).toEqual({ '2026-09-20': { answers: 5, correct: 5 } })
  })

  it('keeps the day of the deletion on the other side when it studied after it', () => {
    const resetAt = '2026-09-20T11:00:00.000Z'
    expect(mergeProgress(side([], resetAt), side(['19', '20'])).activity).toEqual({ '2026-09-20': { answers: 5, correct: 5 } })
  })

  it('filters nothing once both sides know of the same deletion', () => {
    expect(kept(mergeProgress(side(['10'], at('20')), side(['11'], at('20'))))).toEqual(Array(5).fill('10 11'))
  })

  it('the later of two deletions wins', () => {
    const merged = mergeProgress(side(['16'], at('15')), side(['21'], at('20')))
    expect(kept(merged)).toEqual(Array(5).fill('21'))
    expect(merged.resetAt).toBe(at('20'))
  })

  it('adds no date when nothing was ever deleted', () => {
    expect(mergeProgress(side(['10']), side(['11']))).not.toHaveProperty('resetAt')
  })

  it('a deletion also empties the book of mistakes, except what was answered wrong after it', () => {
    const mistake = (day: string) => ({ wrong: 1, wrongAt: at(day), changedAt: at(day) })
    const other = { ...side([]), mistakes: { old: mistake('19'), later: mistake('21') } }
    expect(mergeProgress(side([], at('20')), other).mistakes).toEqual({ later: mistake('21') })
  })
})

describe('mergeMyStudies', () => {
  it('joins sets without duplicates and keeps the latest session date', () => {
    const merged = mergeMyStudies(
      {
        sets: [{ setId: 'hsk-1', addedAt: '2026-09-28T00:00:00.000Z' }],
        lastStudied: { 'hsk-1': '2026-09-29T00:00:00.000Z' },
      },
      {
        sets: [
          { setId: 'hsk-1', addedAt: '2026-09-20T00:00:00.000Z' },
          { setId: 'food', addedAt: '2026-09-21T00:00:00.000Z' },
        ],
        lastStudied: { 'hsk-1': '2026-09-25T00:00:00.000Z', food: '2026-09-26T00:00:00.000Z' },
      },
    )
    expect(merged).toEqual({
      sets: [
        { setId: 'hsk-1', addedAt: '2026-09-20T00:00:00.000Z' },
        { setId: 'food', addedAt: '2026-09-21T00:00:00.000Z' },
      ],
      lastStudied: { 'hsk-1': '2026-09-29T00:00:00.000Z', food: '2026-09-26T00:00:00.000Z' },
    })
  })
})

describe('mergeCustomSets', () => {
  it('joins sets and, for one on both sides, keeps the one edited later', () => {
    const merged = mergeCustomSets(
      [customSet('custom-a', '2026-09-28T00:00:00.000Z', 'Old name'), customSet('custom-b', '2026-09-28T00:00:00.000Z')],
      [customSet('custom-a', '2026-09-29T00:00:00.000Z', 'New name'), customSet('custom-c', '2026-09-29T00:00:00.000Z')],
    )
    expect(merged.map((set) => [set.id, set.name])).toEqual([
      ['custom-a', 'New name'],
      ['custom-b', 'custom-b'],
      ['custom-c', 'custom-c'],
    ])
  })
})
