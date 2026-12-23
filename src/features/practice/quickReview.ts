import { toDateKey } from '../../lib/dates.ts'
import type { StudyItemId } from '../dictionary/studyItem.ts'
import { getMistakesToReview } from '../progress/mistakes.ts'
import { isDue, isExcluded } from '../progress/progress.ts'
import { getDifficultItems } from '../progress/stats.ts'
import type { ProgressData } from '../progress/types.ts'
import { DEFAULT_SESSION_SIZE } from './session.ts'

const QUESTION_SEATS = 5
const DIFFICULT_SEATS = 3
const DUE_SEATS = 2

interface Available {
  /** The word a question is about, if it is about one. */
  questionWord: (key: string) => StudyItemId | undefined
  /** Asked only for the questions about to be chosen: rebuilding one takes work. */
  canAsk: (key: string) => boolean
  hasEntry: (id: StudyItemId) => boolean
  /** How many to pick; Home's quick review by default, the daily goal for the daily session. */
  size?: number
}

/** What the review picks from, each in its order; `rest` is what is neither due nor difficult. */
function sources(progress: ProgressData, now: Date, hasEntry: (id: StudyItemId) => boolean = () => true) {
  const learned = (Object.keys(progress.items) as StudyItemId[]).filter((id) => !isExcluded(progress, id) && hasEntry(id))
  const recordOf = (id: StudyItemId) => progress.items[id]!
  // ISO dates in UTC sort correctly as text
  const byNextReview = (a: StudyItemId, b: StudyItemId) => recordOf(a).nextReviewAt.localeCompare(recordOf(b).nextReviewAt)
  const isBasic = (id: StudyItemId) => Number(recordOf(id).basic === true)
  // A wrong answer sends the level back to 0
  const isRightToday = (id: StudyItemId) => recordOf(id).masteryLevel > 0 && toDateKey(new Date(recordOf(id).lastReviewedAt)) === toDateKey(now)

  const due = learned.filter((id) => isDue(recordOf(id), now)).sort(byNextReview)
  const known = new Set(learned)
  const difficult = getDifficultItems(progress)
    .map((item) => item.itemId)
    .filter((id) => known.has(id) && !isRightToday(id))
  const first = new Set([...due, ...difficult])
  const rest = learned.filter((id) => !first.has(id)).sort((a, b) => isBasic(a) - isBasic(b) || byNextReview(a, b))
  return { mistakes: getMistakesToReview(progress.mistakes, now), difficult, due, rest }
}

/**
 * The words whose entries the review should have: the first ones of each
 * source, not everything learned, which could download most of the
 * dictionary. One further down is used only if its entry is there already.
 */
export function reviewCandidates(progress: ProgressData, now: Date, questionWord: Available['questionWord']): StudyItemId[] {
  const { mistakes, difficult, due, rest } = sources(progress, now)
  const first = <T>(list: readonly T[]) => list.slice(0, DEFAULT_SESSION_SIZE)
  const words = [...new Set([...first(difficult), ...first(due), ...rest])].slice(0, 2 * DEFAULT_SESSION_SIZE)
  return [...new Set([...first(mistakes.flatMap((key) => questionWord(key) ?? [])), ...words])]
}

/**
 * What Home's quick review asks: lesson questions from the book of mistakes,
 * words the learner keeps missing and due words (longest wait first), each
 * with its seats. Seats left over go to due words, questions, difficult
 * words, then the soonest upcoming, basic ones (known from the HSK level)
 * last. Learned words only, each once, the one a question is about included.
 */
export function selectQuickReview(progress: ProgressData, now: Date, { questionWord, canAsk, hasEntry, size = DEFAULT_SESSION_SIZE }: Available): { questions: string[]; words: StudyItemId[] } {
  const { mistakes, difficult, due, rest } = sources(progress, now, hasEntry)

  const questions = new Set<string>()
  const words = new Set<StudyItemId>()
  const asked = new Set<StudyItemId>()
  const seatsLeft = () => size - questions.size - words.size
  const takeQuestions = (seats: number) => {
    for (const key of mistakes) {
      if (seats <= 0) return
      const word = questionWord(key)
      if (questions.has(key) || (word !== undefined && asked.has(word)) || !canAsk(key)) continue
      questions.add(key)
      if (word !== undefined) asked.add(word)
      seats -= 1
    }
  }
  const takeWords = (from: readonly StudyItemId[], seats: number) => {
    for (const id of from) {
      if (seats <= 0) return
      if (asked.has(id)) continue
      words.add(id)
      asked.add(id)
      seats -= 1
    }
  }
  // The seats are for a session of the default size: a shorter or longer one has them in proportion
  const seats = (n: number) => Math.min(seatsLeft(), Math.round((n * size) / DEFAULT_SESSION_SIZE))
  takeQuestions(seats(QUESTION_SEATS))
  takeWords(difficult, seats(DIFFICULT_SEATS))
  takeWords(due, seats(DUE_SEATS))
  takeWords(due, seatsLeft())
  takeQuestions(seatsLeft())
  takeWords(difficult, seatsLeft())
  takeWords(rest, seatsLeft())
  return { questions: [...questions], words: [...words] }
}
