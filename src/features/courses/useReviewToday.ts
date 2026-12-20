import { useMemo } from 'react'
import { t } from '../../i18n/index.ts'
import { useDictionary, useDictionaryStore } from '../dictionary/dictionaryContext.ts'
import { getStudyItem, type StudyItemId } from '../dictionary/studyItem.ts'
import { isQuestionAvailable, weakPoints } from '../lessons/questions.ts'
import { focusSkill } from '../practice/adaptive.ts'
import { getWritingMistakeIds, hanziOfId } from '../practice/writing.ts'
import { getMistakesToReview } from '../progress/mistakes.ts'
import { isDue, isExcluded } from '../progress/progress.ts'
import { useStudyProgress } from '../../languages/useStudyProgress.ts'
import { useSettings } from '../settings/settingsContext.ts'
import { useCanSpeak } from '../speech/useCanSpeak.ts'
import { usePublishedCourses } from './usePublishedCourses.ts'

/** Weak points named on one line. */
const MAX_FOCUS = 2

/** What there is to review today. The same on Home and in Study. */
export function useReviewToday() {
  const { courses } = usePublishedCourses()
  const { settings } = useSettings()
  // The language being studied only: its words, its mistakes
  const progress = useStudyProgress()
  const speaks = useCanSpeak()
  const dictionary = useDictionary()
  const { hasText } = useDictionaryStore()
  const now = new Date()
  // Not the questions that were edited or removed since, or can't be heard here
  const mistakes = useMemo(
    () => {
      const mayHaveEntry = (id: StudyItemId) => getStudyItem(dictionary, id) !== undefined || !hasText(hanziOfId(id))
      return Object.fromEntries(Object.entries(progress.mistakes).filter(([key]) => isQuestionAvailable(key, { courses, canSpeak: speaks, mayHaveEntry })))
    },
    [progress.mistakes, courses, speaks, dictionary, hasText],
  )
  // Sessions already lean towards this skill (see skillFactors): the line says so
  const skill = focusSkill(progress, settings.exerciseTypes)
  const learned = (Object.keys(progress.items) as StudyItemId[]).filter((id) => !isExcluded(progress, id))
  return {
    hasLearned: learned.length > 0,
    /** Every learned word that is due, as the review picks from. */
    due: learned.filter((id) => isDue(progress.items[id], now)).length,
    /** Lesson questions to ask again. */
    questions: getMistakesToReview(mistakes, now).length,
    /** Characters written wrong. */
    writingMistakes: getWritingMistakeIds(progress).length,
    focus: [
      ...weakPoints(mistakes, now).map(({ group, word }) => t(`today.weak.${group}`) + (word ? ` ${word}` : '')),
      ...(skill ? [t('today.focusSkill', { skill: t(`skills.${skill.skill}`), percent: Math.round(skill.accuracy * 100) })] : []),
    ].slice(0, MAX_FOCUS),
  }
}
