import { describe, expect, it } from 'vitest'
import type { StudyItem } from '../dictionary/studyItem.ts'
import { answerStep, continueStep, isFinished, isGraded, lessonFingerprint, lessonScore, startLessonSession } from './session.ts'
import type { LessonStep } from './steps.ts'

const item = (id: string) => ({ kind: 'word', entry: { id, hanzi: id, pinyin: id, meanings: { en: [id] } } }) as unknown as StudyItem
const intro: LessonStep = { kind: 'intro', item: item('a'), section: 'vocab' }
const drill = (id: string): LessonStep => ({ kind: 'practice', exercise: { type: 'flashcard', item: item(id) }, section: 'vocab' })
const order: LessonStep = {
  kind: 'lesson',
  exercise: { type: 'sentence-order', sentence: { hanzi: '他好', pinyin: 'tā hǎo', meaning: { en: 'x' } }, tiles: ['他', '好'], listen: false },
} as unknown as LessonStep

describe('lesson session', () => {
  it('all correct scores 1; intro does not count', () => {
    let s = startLessonSession([intro, drill('b'), drill('c')])
    s = continueStep(s)
    s = answerStep(s, true)
    s = answerStep(s, true)
    expect(isFinished(s)).toBe(true)
    expect(lessonScore(s)).toBe(1)
  })

  it('a wrong step comes back at the end and the score is first try', () => {
    let s = startLessonSession([drill('b'), drill('c')])
    s = answerStep(s, false)
    expect(s.queue).toHaveLength(3)
    expect(s.queue[2]?.origin).toBe(0)
    s = answerStep(s, true)
    s = answerStep(s, true) // the retry
    expect(isFinished(s)).toBe(true)
    expect(lessonScore(s)).toBe(0.5)
    expect(s.missed.map((m) => m.entry.id)).toEqual(['b'])
  })

  it('asks again without end when no limit is set', () => {
    let s = startLessonSession([drill('b')])
    for (let i = 0; i < 5; i++) s = answerStep(s, false, Math.random, Infinity)
    expect(s.queue).toHaveLength(6)
    expect(s.firstTry).toEqual({ correct: 0, graded: 1 })
    expect(isFinished(answerStep(s, true, Math.random, Infinity))).toBe(true)
  })

  it('a retried question shows its options in another order', () => {
    const choice: LessonStep = { kind: 'lesson', exercise: { type: 'listen-choice', item: item('b'), options: ['b', 'c', 'd', 'e'].map(item) }, section: 'vocab' }
    const s = answerStep(startLessonSession([choice]), false)
    const retry = s.queue[1]!
    if (retry.kind !== 'lesson' || retry.exercise.type !== 'listen-choice') throw new Error('not a retry of the choice')
    const ids = retry.exercise.options.map((o) => o.entry.id)
    expect([...ids].sort()).toEqual(['b', 'c', 'd', 'e'])
    expect(ids).not.toEqual(['b', 'c', 'd', 'e'])
  })

  it('a retried comprehension question keeps its right answer after reordering', () => {
    const question = { prompt: { vi: 'q' }, options: [{ vi: 'A' }, { vi: 'B' }, { vi: 'C' }], answer: 1 }
    const s = answerStep(startLessonSession([{ kind: 'lesson', exercise: { type: 'comprehension', question }, section: 'dialogue' }]), false)
    const retry = s.queue[1]!
    if (retry.kind !== 'lesson' || retry.exercise.type !== 'comprehension') throw new Error('not a retry of the question')
    const { options, answer } = retry.exercise.question
    expect(options.map((o) => o.vi)).not.toEqual(['A', 'B', 'C'])
    expect(options[answer]?.vi).toBe('B')
  })

  it('a lecture question is graded and comes back reordered with its right answer; the talk is not graded', () => {
    const talk: LessonStep = { kind: 'lecture', block: { type: 'say', text: { vi: 'x' }, examples: [] }, section: 'lecture' }
    const question = { prompt: { vi: 'q' }, options: [{ vi: 'A' }, { vi: 'B' }, { vi: 'C' }], answer: 1 }
    const quiz: LessonStep = { kind: 'lecture-ask', block: { type: 'ask', question, listen: '马' }, section: 'lecture' }
    expect([isGraded(talk), isGraded(quiz)]).toEqual([false, true])
    const s = answerStep(startLessonSession([quiz]), false)
    expect(s.firstTry).toEqual({ correct: 0, graded: 1 })
    const retry = s.queue[1]!
    if (retry.kind !== 'lecture-ask') throw new Error('not a retry of the question')
    const { options, answer } = retry.block.question
    expect(options.map((o) => o.vi)).not.toEqual(['A', 'B', 'C'])
    expect(options[answer]?.vi).toBe('B')
    expect(retry.block.listen).toBe('马')
  })

  it('retries a step at most twice, and missed has no duplicates', () => {
    let s = startLessonSession([drill('b')])
    for (let i = 0; i < 3; i++) s = answerStep(s, false)
    expect(s.queue).toHaveLength(3)
    expect(isFinished(s)).toBe(true)
    expect(s.firstTry).toEqual({ correct: 0, graded: 1 })
    expect(s.missed).toHaveLength(1)
  })

  it('no graded steps scores 1; isGraded', () => {
    expect(lessonScore(startLessonSession([intro]))).toBe(1)
    expect([isGraded(intro), isGraded(drill('b')), isGraded(order)]).toEqual([false, true, true])
  })

  it('a speak step is not graded and never comes back', () => {
    const speakStep = { kind: 'speak', sentence: { words: [{ text: '你好' }], translation: { vi: 'chào' } }, section: 'sentences' } as LessonStep
    const s = answerStep(startLessonSession([speakStep, drill('b')]), false)
    expect(isGraded(speakStep)).toBe(false)
    expect(s.queue).toHaveLength(2)
    expect(s.firstTry.graded).toBe(0)
  })

  it('wrong lesson exercises without an item miss nothing', () => {
    const s = answerStep(startLessonSession([order]), false)
    expect(s.missed).toEqual([])
    expect(s.queue).toHaveLength(2)
  })

  it('startAt skips earlier steps', () => {
    const s = startLessonSession([intro, drill('b')], 1)
    expect(s.queue[s.index]).toMatchObject({ kind: 'practice', origin: 1 })
  })

  it('fingerprint differs by canSpeak and by step sequence', () => {
    const a = [intro, drill('b')]
    expect(lessonFingerprint(a, true)).not.toBe(lessonFingerprint(a, false))
    expect(lessonFingerprint(a, true)).not.toBe(lessonFingerprint([intro, order], true))
    expect(lessonFingerprint(a, true)).toBe(lessonFingerprint([intro, drill('z')], true))
  })

  it('a resumed session keeps the earlier first-try results', () => {
    let s = startLessonSession([drill('b'), drill('c')], 1, { correct: 1, graded: 2 })
    s = answerStep(s, false)
    expect(s.firstTry).toEqual({ correct: 1, graded: 3 })
  })
})

describe('the run of right answers', () => {
  it('grows with each right answer, also a redone one, and a wrong one ends it', () => {
    let s = answerStep(startLessonSession([order, order, order]), true)
    expect(s.run).toBe(1)
    s = answerStep(s, false)
    expect(s.run).toBe(0)
    s = answerStep(s, true)
    s = answerStep(s, true) // the redone question
    expect(s.run).toBe(2)
  })

  it('a step without a grade and a flashcard leave it as it is', () => {
    let s = answerStep(startLessonSession([order, intro, drill('a'), drill('b')]), true)
    s = continueStep(s)
    s = answerStep(s, true)
    s = answerStep(s, false)
    expect(s.run).toBe(1)
  })
})
