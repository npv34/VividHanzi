import { describe, expect, it } from 'vitest'
import { getMistakesToReview, isInBook, MAX_MISTAKES, mergeMistakes, questionKey, parseQuestionKey, recordQuestionAnswer, restoreMistakes } from './mistakes.ts'
import type { Mistakes } from './types.ts'

const at = (day: number, hour = 10) => new Date(2026, 11, day, hour)
const key = questionKey({ kind: 'sentence-order', text: '我是学生', course: 'hsk1', lesson: 'l1' })
const answers = (...list: [boolean, Date][]): Mistakes => list.reduce((book, [correct, now]) => recordQuestionAnswer(book, key, correct, now), {} as Mistakes)

describe('question keys', () => {
  it('read back as they were written, whatever the text holds', () => {
    const ref = { kind: 'comprehension', text: 'Ai nói "你好", [1]?\nTom', course: 'a', lesson: 'b' }
    expect(parseQuestionKey(questionKey(ref))).toEqual(ref)
    expect(parseQuestionKey(questionKey({ kind: 'listen-choice', text: 'word:好' }))).toEqual({ kind: 'listen-choice', text: 'word:好' })
  })

  it.each(['', 'x', '{}', '[]', '["a"]', '["a","b","c"]', '["a",1]', '["a","b","c","d","e"]'])('%s is not a key', (bad) => {
    expect(parseQuestionKey(bad)).toBeNull()
  })
})

describe('recordQuestionAnswer', () => {
  it('a wrong answer enters the book; a right one to a question not in it leaves no trace', () => {
    expect(answers([true, at(1)])).toEqual({})
    expect(answers([false, at(1)], [false, at(2)])[key]).toEqual({ wrong: 2, wrongAt: at(2).toISOString(), changedAt: at(2).toISOString() })
  })

  it('leaves after being right on two different local days, not twice in one', () => {
    const once = answers([false, at(1)], [true, at(1, 22)], [true, at(1, 23)])
    expect(isInBook(once[key]!)).toBe(true)
    // 00:15 the next day: another day for the learner
    expect(isInBook(recordQuestionAnswer(once, key, true, new Date(2026, 11, 2, 0, 15))[key]!)).toBe(false)
  })

  it('wrong again starts over, also once it had left', () => {
    const again = answers([false, at(1)], [true, at(2)], [false, at(3)], [true, at(4)])
    expect(isInBook(again[key]!)).toBe(true)
    const left = recordQuestionAnswer(again, key, true, at(5))
    expect(isInBook(left[key]!)).toBe(false)
    const back = recordQuestionAnswer(left, key, false, at(6))
    expect(back[key]).toMatchObject({ wrong: 3 })
    expect(isInBook(back[key]!)).toBe(true)
    expect(isInBook(recordQuestionAnswer(back, key, true, at(7))[key]!)).toBe(true)
  })

  it('a clock that goes backwards is no second day, and does not keep the question in for good', () => {
    const ahead = answers([false, at(20)], [true, at(20)], [true, at(5)])
    expect(isInBook(ahead[key]!)).toBe(true)
    expect(ahead[key]!.changedAt > at(20).toISOString()).toBe(true) // still the newest version for a sync
    expect(isInBook(recordQuestionAnswer(ahead, key, true, at(6))[key]!)).toBe(false)
  })

  it('keeps at most MAX_MISTAKES: the ones that left longest ago go first', () => {
    let book: Mistakes = {}
    const add = (name: string, left: boolean, day: number) => {
      book[name] = { wrong: 1, wrongAt: at(day).toISOString(), changedAt: at(day).toISOString(), ...(left && { left: true as const }) }
    }
    add('oldest in book', false, 1)
    add('left first', true, 2)
    add('left later', true, 3)
    for (let i = 3; i < MAX_MISTAKES; i++) add(`q${i}`, false, 4)
    book = recordQuestionAnswer(book, key, false, at(5))
    expect(Object.keys(book)).toHaveLength(MAX_MISTAKES)
    expect(book).not.toHaveProperty('left first')
    expect(book).toHaveProperty('left later')
    book = recordQuestionAnswer(recordQuestionAnswer(book, 'x', false, at(5)), 'y', false, at(5))
    expect(book).not.toHaveProperty('left later')
    expect(book).not.toHaveProperty('oldest in book')
  })
})

it('to review: in the book and not yet right today; most wrong first, then the latest', () => {
  let book: Mistakes = {}
  const answer = (name: string, correct: boolean, day: number) => (book = recordQuestionAnswer(book, name, correct, at(day)))
  answer('old', false, 1)
  answer('recent', false, 3)
  answer('twice', false, 1)
  answer('twice', false, 2)
  answer('right today', false, 4)
  answer('right today', true, 9)
  expect(getMistakesToReview(book, at(9))).toEqual(['twice', 'recent', 'old'])
  expect(getMistakesToReview(book, at(10))).toEqual(['twice', 'right today', 'recent', 'old'])
})

describe('mergeMistakes', () => {
  const wrong = answers([false, at(1)])
  const left = answers([false, at(1)], [true, at(2)], [true, at(3)])

  it('keeps the version changed last, so a question that left does not come back', () => {
    expect(mergeMistakes(wrong, left)).toEqual(left)
    expect(mergeMistakes(left, wrong)).toEqual(left)
    const other = recordQuestionAnswer({}, 'other', false, at(1))
    expect(Object.keys(mergeMistakes(wrong, other)).toSorted()).toEqual([key, 'other'].toSorted())
  })

  it('stays within MAX_MISTAKES, the same on both sides', () => {
    const side = (name: string) => Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`${name}${i}`, { wrong: 1, wrongAt: at(1).toISOString(), changedAt: at(1, i % 20).toISOString() }]))
    const merged = mergeMistakes(side('a'), side('b'))
    expect(Object.keys(merged)).toHaveLength(MAX_MISTAKES)
    expect(mergeMistakes(side('b'), side('a'))).toEqual(merged)
  })
})

it('undoing an answer puts the question back as it was, as the newest version', () => {
  const before = answers([false, at(1)])
  const after = recordQuestionAnswer(before, key, false, at(2))
  const undone = restoreMistakes(after, before, key)
  expect(undone[key]).toMatchObject({ wrong: 1, wrongAt: at(1).toISOString() })
  expect(mergeMistakes(undone, after)).toEqual(undone)
  // A question that was not there leaves again instead of vanishing: a sync may have sent it already
  const added = restoreMistakes(before, {}, key)
  expect(isInBook(added[key]!)).toBe(false)
  expect(mergeMistakes(added, before)).toEqual(added)
})
