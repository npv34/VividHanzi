import { describe, expect, it } from 'vitest'
import { createEmptyProgress, introduceItem, recordAnswer, setItemExcluded } from '../progress/progress.ts'
import type { ProgressData } from '../progress/types.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { recordQuestionAnswer } from '../progress/mistakes.ts'
import { reviewCandidates, selectQuickReview as select } from './quickReview.ts'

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

const anything = { questionWord: () => undefined, canAsk: () => true, hasEntry: () => true }
const selectQuickReview = (progress: ProgressData, at: Date) => select(progress, at, anything).words

describe('selectQuickReview, words only', () => {
  it('takes only learned items, never new ones', () => {
    expect(selectQuickReview(createEmptyProgress(), now)).toEqual([])
  })

  it('two due items, earliest first, come before the soonest upcoming', () => {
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

describe('selectQuickReview with the book of mistakes', () => {
  const ids = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `word:${prefix}${i}` as StudyItemId)
  /** `count` questions answered wrong, the first one most often. */
  const withQuestions = (progress: ProgressData, count: number) => {
    let { mistakes } = progress
    for (let i = 0; i < count; i++) for (let times = 0; times < count - i; times++) mistakes = recordQuestionAnswer(mistakes, `q${i}`, false, daysAgo(3))
    return { ...progress, mistakes }
  }
  const withDue = (progress: ProgressData, words: StudyItemId[]) =>
    words.reduce((p, id, i) => withReview(introduceItem(p, id, daysAgo(30)), id, daysAgo(words.length - i)), progress)
  /** Missed often; due in `daysAway` days. */
  const withHard = (progress: ProgressData, words: StudyItemId[], daysAway = 3) =>
    words.reduce((p, id) => {
      for (let i = 0; i < 4; i++) p = recordAnswer(p, id, false, daysAgo(5))
      return withReview(p, id, daysAgo(-daysAway))
    }, progress)
  const full = withHard(withDue(withQuestions(createEmptyProgress(), 8), ids('due', 8)), ids('hard', 8))

  it('5 questions most wrong first, 3 hard words, 2 due words waiting longest', () => {
    expect(select(full, now, anything)).toEqual({ questions: ['q0', 'q1', 'q2', 'q3', 'q4'], words: ['word:hard0', 'word:hard1', 'word:hard2', 'word:due0', 'word:due1'] })
  })

  it('seats left over go to due words, then questions, then hard words, then the soonest upcoming', () => {
    const fewDue = withHard(withDue(withQuestions(createEmptyProgress(), 8), ids('due', 1)), ids('hard', 1))
    expect(select(fewDue, now, anything)).toEqual({ questions: ids('q', 8).map((id) => id.slice(5)), words: ['word:hard0', 'word:due0'] })
    expect(select({ ...full, mistakes: {} }, now, anything).words).toEqual([...ids('hard', 3), ...ids('due', 7)])
    const onlyHard = select(withHard(createEmptyProgress(), ids('hard', 12)), now, anything)
    expect(onlyHard.words).toEqual(ids('hard', 10))
  })

  it('leaves out questions and hard words already right today', () => {
    let progress = withHard(withDue(withQuestions(createEmptyProgress(), 2), ids('due', 9)), ids('hard', 2))
    progress = { ...progress, mistakes: recordQuestionAnswer(progress.mistakes, 'q0', true, now) }
    progress = recordAnswer(progress, 'word:hard0', true, now)
    expect(select(progress, now, anything)).toEqual({ questions: ['q1'], words: ['word:hard1', ...ids('due', 8)] })
  })

  it('asks each word once, a question about it included', () => {
    const progress = withHard(withDue(withQuestions(createEmptyProgress(), 3), ids('due', 2)), ['word:due0'], -1)
    const questionWord = (key: string) => (key === 'q2' ? 'word:due1' : 'word:due0') as StudyItemId
    expect(select(progress, now, { ...anything, questionWord })).toEqual({ questions: ['q0', 'q2'], words: [] })
  })

  it('goes on without a question that cannot be asked or a word without its entry', () => {
    const picked = select(full, now, { ...anything, canAsk: (key) => key !== 'q0', hasEntry: (id) => id !== 'word:hard0' })
    expect(picked.questions).toEqual(['q1', 'q2', 'q3', 'q4', 'q5'])
    expect(picked.words).toEqual(['word:hard1', 'word:hard2', 'word:hard3', 'word:due0', 'word:due1'])
  })
})

describe('reviewCandidates', () => {
  const words = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `word:${prefix}${i}` as StudyItemId)

  it('names a bounded number of words, whatever was learned: hard, due, then upcoming, and those of the first questions', () => {
    let progress = learned(...words('later', 300), ...words('due', 30))
    words('later', 300).forEach((id, i) => (progress = withReview(progress, id, daysAgo(-1 - i))))
    words('due', 30).forEach((id, i) => (progress = withReview(progress, id, daysAgo(30 - i))))
    for (let i = 0; i < 15; i++) progress = { ...progress, mistakes: recordQuestionAnswer(progress.mistakes, `q${i}`, false, daysAgo(i + 1)) }
    const candidates = reviewCandidates(progress, now, (key) => `word:${key}`)
    expect(candidates).toEqual([...words('q', 10), ...words('due', 10), ...words('later', 10)])
  })
})

describe('selectQuickReview, its size', () => {
  const many = Array.from({ length: 40 }, (_, i) => `word:w${i}` as StudyItemId)
  const progress = many.reduce((p, id, i) => withReview(p, id, daysAgo(i % 2 === 0 ? 1 : -1)), learned(...many))

  it('picks as many as asked (the daily session), due words first', () => {
    for (const size of [8, 18, 28]) {
      const words = select(progress, now, { ...anything, size }).words
      expect(words).toHaveLength(size)
      expect(new Set(words).size).toBe(size)
    }
    // The due ones (every other word) before the rest
    const first = select(progress, now, { ...anything, size: 8 }).words
    expect(first.every((id) => Number(id.slice(6)) % 2 === 0)).toBe(true)
  })
})
