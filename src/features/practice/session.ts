import { compareByFrequency, getStudyItemId, type StudyItem, type StudyItemId } from '../dictionary/studyItem.ts'
import { itemLanguage } from '../../languages/koreanWords.ts'
import { createEmptyProgress, isDue } from '../progress/progress.ts'
import { EXERCISE_SKILLS, getSkillStreak, type RecognitionSkill, type SkillResults } from '../progress/skills.ts'
import { allowedByDifficulty, learnerPace, paceFactor, skillFactors, type LearnerPace } from './adaptive.ts'
import type { ProgressData } from '../progress/types.ts'
import { shuffle, type RandomFn } from '../../lib/random.ts'
import type { MeaningResolver } from '../meanings/resolveMeaning.ts'
import { EXERCISE_DEFINITIONS, type ExerciseDefinition } from './exerciseDefinitions.ts'
import type { Exercise, ExerciseResult, ExerciseType } from './types.ts'
import { isWritingDue } from './writing.ts'

export const DEFAULT_SESSION_SIZE = 10

const MATCH_TYPES: ReadonlySet<ExerciseType> = new Set(['match-pinyin', 'match-meaning'])

interface CreateSessionOptions {
  size?: number
  random?: RandomFn
  definitions?: readonly ExerciseDefinition[]
  /** The user's progress: decides which items go into the session. */
  progress?: ProgressData
  now?: Date
  /**
   * Where the wrong answers of choice questions come from. By default, the
   * same `pool`. When studying a small set (a 7-word topic) it is better to
   * take them from the whole dictionary.
   */
  distractorPool?: readonly StudyItem[]
  /** Include writing exercises (the Settings switch). */
  writing?: boolean
  /** The meaning shown for each item. */
  meanings: MeaningResolver
}

/**
 * Creates the exercises of a session: picks the items based on progress
 * (see selectSessionItems) and, for each one, the exercise. If writing is on
 * and it is time to write the item (isWritingDue), it is written; otherwise,
 * a recognition type among those that can be built, at random but leaning
 * towards the item's weaker skills (see pickDefinition).
 *
 * So writing reviews happen when the item comes up in a session, and a
 * miss while writing only affects the writing progress.
 */
export function createSessionExercises(
  pool: readonly StudyItem[],
  {
    size = DEFAULT_SESSION_SIZE,
    random = Math.random,
    definitions = EXERCISE_DEFINITIONS,
    progress = createEmptyProgress(),
    now = new Date(),
    distractorPool = pool,
    writing = false,
    meanings,
  }: CreateSessionOptions,
): Exercise[] {
  const exercises: Exercise[] = []
  // A matching exercise shows its three extra words in full, so they come
  // from what the user has learned whenever there are enough of them
  const learnedPool = [...new Set([...pool, ...distractorPool])].filter(
    (candidate) => progress.items[getStudyItemId(candidate)] !== undefined,
  )
  const factors = skillFactors(progress)
  const pace = pool[0] ? learnerPace(progress, itemLanguage(getStudyItemId(pool[0])), now) : 'steady'
  for (const item of selectSessionItems(pool, progress, now, size, random)) {
    if (writing && isWritingDue(item, progress, now)) {
      exercises.push({ type: 'writing', item })
      continue
    }
    const buildable = definitions.filter((definition) => definition.canBuild(item, distractorPool))
    // A single-type session is the learner's choice; an item with no type left at its level keeps them all
    // Marked known (HSK level, "I know this") without ever being answered: every level is open
    const record = progress.items[getStudyItemId(item)]
    const timesCorrect = record && record.timesSeen === 0 && record.masteryLevel > 0 ? Infinity : (record?.timesCorrect ?? 0)
    const fitting = definitions.length === 1 ? buildable : buildable.filter((definition) => allowedByDifficulty(definition.type, timesCorrect, pace))
    const candidates = fitting.length > 0 ? fitting : buildable
    const definition = pickDefinition(candidates, item, progress, random, factors, pace)
    if (!definition) continue
    const prefersLearned = MATCH_TYPES.has(definition.type) && definition.canBuild(item, learnedPool)
    exercises.push(definition.build(item, prefersLearned ? learnedPool : distractorPool, random, meanings, pool))
  }
  return exercises
}

/**
 * Picks an exercise type for an item. Each type weighs 1 / (1 + correct
 * answers in a row of its skill): a skill never practiced or just missed
 * comes up more often than one the item already knows well, but every type
 * keeps some chance. `factors` (see skillFactors) also lean towards the
 * learner's weak skills overall, and `pace` (see learnerPace) towards harder
 * or easier types.
 */
export function pickDefinition(
  candidates: readonly ExerciseDefinition[],
  item: StudyItem,
  progress: ProgressData,
  random: RandomFn,
  factors?: Record<RecognitionSkill, number>,
  pace: LearnerPace = 'steady',
): ExerciseDefinition | undefined {
  const itemId = getStudyItemId(item)
  const weights = candidates.map((definition) => {
    const skill = EXERCISE_SKILLS[definition.type]
    const factor = skill === 'writing' ? 1 : (factors?.[skill] ?? 1)
    return (factor * paceFactor(definition.type, pace)) / (1 + getSkillStreak(progress, itemId, skill))
  })
  let target = random() * weights.reduce((sum, weight) => sum + weight, 0)
  for (const [index, weight] of weights.entries()) {
    target -= weight
    if (target < 0) return candidates[index]
  }
  return candidates.at(-1)
}

/**
 * Picks the items of a session, in order of priority:
 *
 * 1. Due reviews, starting with the ones that have been waiting longest.
 * 2. New items, the most frequent first (at random if they have no rank).
 * 3. If still short, already studied items whose review is closest
 *    (basic ones last).
 *
 * At the end they are shuffled so they do not come out grouped by kind.
 */
export function selectSessionItems(
  pool: readonly StudyItem[],
  progress: ProgressData,
  now: Date,
  size: number,
  random: RandomFn,
): StudyItem[] {
  const progressOf = (item: StudyItem) => progress.items[getStudyItemId(item)]
  // ISO dates in UTC sort correctly as text
  const byNextReview = (a: StudyItem, b: StudyItem) =>
    (progressOf(a)?.nextReviewAt ?? '').localeCompare(progressOf(b)?.nextReviewAt ?? '')

  const shuffled = shuffle(pool, random)
  const due = shuffled.filter((item) => isDue(progressOf(item), now)).sort(byNextReview)
  const fresh = shuffled.filter((item) => progressOf(item) === undefined).sort(compareByFrequency)
  // Basic items (see applyHskLevel) are never due: they go at the very end
  const isBasic = (item: StudyItem) => Number(progressOf(item)?.basic === true)
  const upcoming = shuffled
    .filter((item) => progressOf(item) !== undefined && !isDue(progressOf(item), now))
    .sort((a, b) => isBasic(a) - isBasic(b) || byNextReview(a, b))

  return shuffle([...due, ...fresh, ...upcoming].slice(0, size), random)
}

// --- State of an ongoing session -------------------------------------------

export interface SessionState {
  exercises: readonly Exercise[]
  currentIndex: number
  results: readonly ExerciseResult[]
  /**
   * How many exercises the session started with. Every missed exercise is
   * added again at the end (see sessionReducer), so the ones from this index
   * on are retries.
   */
  firstAttemptCount: number
  /**
   * What there was before the last answer, to go back to it (see the `back`
   * action): the session state and the progress when that exercise was shown.
   * Each state keeps its own `previous`, so going back can be repeated up to
   * the first exercise.
   */
  previous?: { state: SessionState; progress: ProgressData }
}

/**
 * - `answer`: the current exercise was answered.
 *   `progress` is the progress from when it was shown, to undo the answer.
 * - `skip`: it couldn't be done (a writing exercise without stroke data, when
 *   offline): it leaves the session without counting as an answer.
 * - `back`: returns to the last answered exercise, as it was before answering
 *   it. The progress is put back by the component (see getLastAnswer).
 */
export type SessionAction =
  | { type: 'answer'; correct: boolean; skills?: SkillResults; progress: ProgressData }
  | { type: 'skip' }
  | { type: 'back' }

export function createSessionState(exercises: readonly Exercise[]): SessionState {
  return { exercises, currentIndex: 0, results: [], firstAttemptCount: exercises.length }
}

/**
 * Session reducer: takes the state and an action and returns the new state,
 * without modifying the previous one. It is a pure function, so it can be
 * tested without React; the component uses it with useReducer.
 *
 * A missed exercise comes back at the end of the session until it is
 * answered correctly, like the relearning step in Anki: the session doesn't
 * end with something you just got wrong.
 */
export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  // Going back also works from the summary, when there is no current exercise
  if (action.type === 'back') return state.previous?.state ?? state
  const exercise = getCurrentExercise(state)
  if (!exercise) return state

  switch (action.type) {
    case 'answer': {
      const result = createExerciseResult(exercise, action.correct, action.skills)
      const exercises = action.correct ? state.exercises : [...state.exercises, createRetryExercise(exercise)]
      return {
        ...state,
        exercises,
        currentIndex: state.currentIndex + 1,
        results: [...state.results, result],
        previous: { state, progress: action.progress },
      }
    }
    case 'skip': {
      // Removed rather than left without a result, so results keep matching exercises by position
      const exercises = state.exercises.filter((_, index) => index !== state.currentIndex)
      const firstAttemptCount = state.firstAttemptCount - (isRetry(state) ? 0 : 1)
      return { ...state, exercises, firstAttemptCount }
    }
  }
}

/**
 * The same exercise, to ask again. In a choice question the options move
 * one place, so the answer can't be found by remembering where it was.
 */
export function createRetryExercise(exercise: Exercise): Exercise {
  switch (exercise.type) {
    case 'flashcard':
    case 'writing':
      return exercise
    case 'tone-choice':
      return { ...exercise, options: rotate(exercise.options) }
    case 'match-pinyin':
    case 'match-meaning':
      return { ...exercise, answers: rotate(exercise.answers) }
    default:
      return { ...exercise, options: rotate(exercise.options) }
  }
}

function rotate<T>(items: readonly T[]): T[] {
  const [first, ...rest] = items
  return first === undefined ? rest : [...rest, first]
}

/**
 * The last answer, if it can be undone: the item it was about and the
 * progress to put back for it.
 */
export function getLastAnswer(state: SessionState): { itemId: StudyItemId; progress: ProgressData } | undefined {
  if (!state.previous) return undefined
  const { state: before, progress } = state.previous
  return { itemId: getStudyItemId(getCurrentExercise(before)!.item), progress }
}

/** Is the current exercise a retry of one missed earlier in the session? */
export function isRetry(state: SessionState): boolean {
  return state.currentIndex >= state.firstAttemptCount
}

/** Results of the first attempts only: retries don't change the session score. */
export function getFirstAttemptResults(state: SessionState): readonly ExerciseResult[] {
  return state.results.slice(0, state.firstAttemptCount)
}

export function createExerciseResult(exercise: Exercise, correct: boolean, skills?: SkillResults): ExerciseResult {
  return { itemId: getStudyItemId(exercise.item), exerciseType: exercise.type, correct, ...(skills && { skills }) }
}

export function getCurrentExercise(state: SessionState): Exercise | undefined {
  return state.exercises[state.currentIndex]
}

export function isSessionFinished(state: SessionState): boolean {
  return state.currentIndex >= state.exercises.length
}

export interface SessionSummary {
  total: number
  correct: number
  wrong: number
}

export function summarizeResults(results: readonly ExerciseResult[]): SessionSummary {
  const correct = results.filter((result) => result.correct).length
  return { total: results.length, correct, wrong: results.length - correct }
}
