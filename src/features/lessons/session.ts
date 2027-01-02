import { shuffle, type RandomFn } from '../../lib/random.ts'
import type { LessonQuestion } from '../content/course.ts'
import type { StudyItem } from '../dictionary/studyItem.ts'
import type { LessonStep } from './steps.ts'

/** A step in the queue; retries are marked, come after every other step and keep the `origin` (index in the lesson's steps) of the step they copy. */
export type QueuedStep = LessonStep & { origin: number; retry?: true }

export interface LessonSessionState {
  queue: QueuedStep[]
  index: number
  /** Retries queued so far, by origin. */
  attempts: Record<number, number>
  /** Only the first attempt of each graded step counts. */
  firstTry: { correct: number; graded: number }
  missed: StudyItem[]
  /** Steps (by origin) answered wrong and not yet redone right. */
  wrong: number[]
  /** Right answers in a row. Not saved: it starts again when the lesson is resumed. */
  run: number
}

const MAX_RETRIES = 2

export const isGraded = (step: LessonStep): boolean =>
  step.kind === 'practice' || step.kind === 'lesson' || step.kind === 'writing' || step.kind === 'lecture-ask'

export function startLessonSession(
  steps: LessonStep[],
  startAt = 0,
  firstTry: LessonSessionState['firstTry'] = { correct: 0, graded: 0 },
  /** Missed before the session was left: asked again at the end. */
  wrong: readonly number[] = [],
  random: RandomFn = Math.random,
): LessonSessionState {
  const all = steps.map((step, origin): QueuedStep => ({ ...step, origin }))
  const again = wrong.flatMap((origin) => all[origin] ?? [])
  return {
    queue: [...all.slice(startAt), ...again.map((step) => ({ ...retryOf(step, random), retry: true as const }))],
    index: 0,
    attempts: Object.fromEntries(again.map((step) => [step.origin, 1])),
    firstTry: { ...firstTry },
    missed: [],
    wrong: again.map((step) => step.origin),
    run: 0,
  }
}

export const isFinished = (state: LessonSessionState): boolean => state.index >= state.queue.length

/** Moves on without an answer; a redone step that is skipped (writing) no longer has to be right. */
export const continueStep = (state: LessonSessionState): LessonSessionState => ({
  ...state,
  index: state.index + 1,
  wrong: state.wrong.filter((origin) => origin !== state.queue[state.index]?.origin),
})

/** Can this step only be answered by hearing it? */
export const isListening = (step: LessonStep): boolean =>
  (step.kind === 'lecture-ask' && step.block.listen !== undefined) ||
  (step.kind === 'lesson' && (LISTENED.has(step.exercise.type) || (step.exercise.type === 'sentence-order' && step.exercise.listen)))
const LISTENED: ReadonlySet<string> = new Set(['listen-choice', 'listen-tones', 'listen-meaning', 'dictation'])

/** For a learner who can't listen now: on to the next step that needs no sound. `leave` passes a step without an answer. */
export function passListening(state: LessonSessionState, leave: (state: LessonSessionState) => LessonSessionState): LessonSessionState {
  let next = state
  while (!isFinished(next) && isListening(next.queue[next.index]!)) next = leave(next)
  return next
}

/** Takes the current step out: it can't be done, so it doesn't count (the review). */
export const skipStep = (state: LessonSessionState): LessonSessionState => ({ ...state, queue: state.queue.filter((_, index) => index !== state.index) })

/** Is the current step one missed earlier in the session? */
export const isRetry = (state: LessonSessionState): boolean => (state.attempts[state.queue[state.index]?.origin ?? -1] ?? 0) > 0

/** Where the session is: among its own steps, or among the questions being redone, counted apart so the total never grows. */
export function sessionPosition({ queue, index }: LessonSessionState): { retry: boolean; index: number; total: number } {
  const own = queue.filter((step) => !step.retry).length
  return index < own ? { retry: false, index, total: own } : { retry: true, index: index - own, total: queue.length - own }
}

/**
 * The words a wrong answer is about: the item of practice, writing, listen-choice and picture-choice steps.
 * Sentence-order, fill-blank and comprehension are about sentences, not StudyItems: none.
 */
function stepItem(step: LessonStep): StudyItem | undefined {
  if (step.kind === 'practice' || step.kind === 'writing') return step.kind === 'practice' ? step.exercise.item : step.item
  if (step.kind === 'lesson' && (step.exercise.type === 'listen-choice' || step.exercise.type === 'listen-tones' || step.exercise.type === 'picture-choice')) return step.exercise.item
  return undefined
}

/** Another order than `list`'s when there is one (a few tries: identical entries can make every order the same). */
function reorder<T>(list: readonly T[], random: RandomFn): T[] {
  for (let tries = 0; tries < 10 && list.length > 1; tries++) {
    const next = shuffle(list, random)
    if (next.some((entry, i) => entry !== list[i])) return next
  }
  return [...list]
}

export function reorderQuestion(question: LessonQuestion, random: RandomFn): LessonQuestion {
  const order = reorder(question.options.map((_, i) => i), random)
  return { ...question, options: order.map((i) => question.options[i]!), answer: order.indexOf(question.answer) }
}

/** A retry shows its options in a new order, so the answer can't be remembered by its place. */
function retryOf(step: QueuedStep, random: RandomFn): QueuedStep {
  if (step.kind === 'practice') {
    const exercise = step.exercise
    switch (exercise.type) {
      case 'meaning-choice':
      case 'pinyin-choice':
      case 'hanzi-choice':
        return { ...step, exercise: { ...exercise, options: reorder(exercise.options, random) } }
      case 'tone-choice':
        return { ...step, exercise: { ...exercise, options: reorder(exercise.options, random) } }
      case 'match-pinyin':
      case 'match-meaning':
        return { ...step, exercise: { ...exercise, items: reorder(exercise.items, random), answers: reorder(exercise.answers, random) } }
      default:
        return step
    }
  }
  if (step.kind === 'lecture-ask') return { ...step, block: { ...step.block, question: reorderQuestion(step.block.question, random) } }
  if (step.kind !== 'lesson') return step
  const exercise = step.exercise
  switch (exercise.type) {
    case 'listen-choice':
    case 'picture-choice':
      return { ...step, exercise: { ...exercise, options: reorder(exercise.options, random) } }
    case 'listen-tones':
      return { ...step, exercise: { ...exercise, options: reorder(exercise.options, random) } }
    case 'dictation':
      return step
    case 'listen-meaning':
      return { ...step, exercise: { ...exercise, options: reorder(exercise.options, random) } }
    case 'fill-blank':
      return { ...step, exercise: { ...exercise, options: reorder(exercise.options, random) } }
    case 'sentence-order':
      return { ...step, exercise: { ...exercise, tiles: reorder(exercise.tiles, random) } }
    case 'comprehension':
      return { ...step, exercise: { ...exercise, question: reorderQuestion(exercise.question, random) } }
  }
}

export function answerStep(state: LessonSessionState, correct: boolean, random: RandomFn = Math.random, maxRetries = MAX_RETRIES): LessonSessionState {
  const step = state.queue[state.index]
  if (!step || !isGraded(step)) return continueStep(state)
  const retries = state.attempts[step.origin] ?? 0
  const next: LessonSessionState = { ...state, index: state.index + 1 }
  // A flashcard is graded by the learner, and shows no verdict
  if (!(step.kind === 'practice' && step.exercise.type === 'flashcard')) next.run = correct ? state.run + 1 : 0
  if (retries === 0) {
    next.firstTry = { correct: state.firstTry.correct + (correct ? 1 : 0), graded: state.firstTry.graded + 1 }
  }
  next.wrong = state.wrong.filter((origin) => origin !== step.origin)
  if (correct) return next
  next.wrong.push(step.origin)
  const item = stepItem(step)
  if (item && !state.missed.some((m) => m.entry.id === item.entry.id)) next.missed = [...state.missed, item]
  if (retries < maxRetries) {
    next.queue = [...state.queue, { ...retryOf(step, random), retry: true }]
    next.attempts = { ...state.attempts, [step.origin]: retries + 1 }
  }
  return next
}

export const lessonScore = ({ firstTry }: LessonSessionState): number => (firstTry.graded ? firstTry.correct / firstTry.graded : 1)

/** Changes when the lesson would be built differently: step kinds, exercise types or speech. */
export function lessonFingerprint(steps: LessonStep[], canSpeak: boolean): string {
  const kinds = steps.map((s) => (s.kind === 'practice' || s.kind === 'lesson' ? `${s.kind}:${s.exercise.type}` : s.kind))
  return `${canSpeak ? 's' : 'm'}|${kinds.join(',')}`
}
