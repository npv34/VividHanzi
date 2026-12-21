import { parseQuestionKey } from '../features/progress/mistakes.ts'
import type { ProgressData } from '../features/progress/types.ts'
import type { ExerciseType } from '../features/practice/types.ts'
import type { StudyItemId } from '../features/dictionary/studyItem.ts'
import { itemLanguage } from './koreanWords.ts'
import { HANGUL } from './script.ts'
import type { LanguageCode, LanguagePack } from './types.ts'

const only = <T>(record: Partial<Record<StudyItemId, T>>, code: LanguageCode) =>
  Object.fromEntries(Object.entries(record).filter(([id]) => itemLanguage(id as StudyItemId) === code)) as Partial<Record<StudyItemId, T>>

/**
 * What review and practice pick from while studying `code`: its words, and the mistakes of its text. A lesson
 * question stays (it names its course; the course list is already of that language). The activity, the streak's,
 * is whole. Answers are still recorded into the full progress.
 */
export function progressInLanguage(progress: ProgressData, code: LanguageCode): ProgressData {
  const mistakes = Object.fromEntries(
    Object.entries(progress.mistakes).filter(([key]) => {
      const ref = parseQuestionKey(key)
      return !ref || ref.course !== undefined || HANGUL.test(ref.text) === (code === 'ko')
    }),
  )
  return { ...progress, items: only(progress.items, code), writing: only(progress.writing, code), excluded: only(progress.excluded, code), mistakes }
}

/** The answers given in one language. The streak and the daily goal are the learner's, whatever they study: those use the whole activity. */
export function activityInLanguage(activity: ProgressData['activity'], code: LanguageCode): ProgressData['activity'] {
  const none = { answers: 0, correct: 0 }
  return Object.fromEntries(
    Object.entries(activity).flatMap(([day, { answers, correct, ko = none }]) => {
      const own = code === 'ko' ? { answers: ko.answers, correct: ko.correct } : { answers: answers - ko.answers, correct: correct - ko.correct }
      return own.answers > 0 ? [[day, own]] : []
    }),
  )
}

/** The chosen exercise types the language offers; none of them, all of its own. */
export function exerciseTypesFor(pack: LanguagePack, chosen: readonly ExerciseType[]): ExerciseType[] {
  const kept = chosen.filter((type) => pack.exerciseTypes.includes(type))
  return kept.length > 0 ? kept : [...pack.exerciseTypes]
}
