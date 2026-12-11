import { describe, expect, it } from 'vitest'
import { createEmptyProgress, introduceItem, recordAnswer, setItemExcluded } from '../progress/progress.ts'
import type { ProgressData } from '../progress/types.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { selectQuickReview } from './quickReview.ts'

const now = new Date('2026-12-11T10:00:00.000Z')
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000)

/** Sets an item's next review directly, so tests don't depend on the SRS intervals. */
function withReview(progress: ProgressData, itemId: StudyItemId, nextReviewAt: Date, extra: object = {}): ProgressData {
  const item = progress.items[itemId]!
  return { ...progress, items: { ...progress.items, [itemId]: { ...item, nextReviewAt: nextReviewAt.toISOString(), ...extra } } }
}

function learned(...ids: StudyItemId[]): ProgressData {
  return ids.reduce((p, id) => introduceItem(p, id, daysAgo(30)), createEmptyProgress())
}

describe('selectQuickReview', () => {
  it('takes only learned items, never new ones', () => {
    expect(selectQuickReview(createEmptyProgress(), now)).toEqual([])
  })

  it('puts due items first, earliest first', () => {
    let progress = learned('word:一', 'word:二', 'word:三')
    progress = withReview(progress, 'word:一', daysAgo(1))
    progress = withReview(progress, 'word:二', daysAgo(3))
    progress = withReview(progress, 'word:三', daysAgo(-2)) // not due

    expect(selectQuickReview(progress, now)).toEqual(['word:二', 'word:一', 'word:三'])
  })

  it('then difficult items, then the soonest upcoming', () => {
    let progress = learned('word:四', 'word:五')
    for (let i = 0; i < 4; i++) progress = recordAnswer(progress, 'word:五', false, daysAgo(10))
    progress = withReview(progress, 'word:四', daysAgo(-1))
    progress = withReview(progress, 'word:五', daysAgo(-5))

    expect(selectQuickReview(progress, now)).toEqual(['word:五', 'word:四'])
  })

  it('never repeats an item and stops at size', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `word:字${i}` as StudyItemId)
    let progress = learned(...ids)
    ids.forEach((id, i) => {
      progress = withReview(progress, id, daysAgo(i + 1))
    })
    // A due item that is also difficult is listed once
    const last = ids[11]!
    for (let i = 0; i < 4; i++) progress = recordAnswer(progress, last, false, daysAgo(20))
    progress = withReview(progress, last, daysAgo(30))

    const picked = selectQuickReview(progress, now)
    expect(picked).toHaveLength(10)
    expect(new Set(picked).size).toBe(10)
    expect(picked[0]).toBe(last)
  })

  it('skips excluded items', () => {
    let progress = learned('word:六', 'word:七')
    progress = setItemExcluded(progress, 'word:六', true, now)

    expect(selectQuickReview(progress, now)).toEqual(['word:七'])
  })

  it('puts basic items last', () => {
    let progress = learned('word:八', 'word:九')
    progress = withReview(progress, 'word:八', daysAgo(-1), { basic: true })
    progress = withReview(progress, 'word:九', daysAgo(-30))

    expect(selectQuickReview(progress, now)).toEqual(['word:九', 'word:八'])
  })
})
