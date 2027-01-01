import { useEffect } from 'react'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { activityInLanguage } from '../../languages/practice.ts'
import { useStudyProgress } from '../../languages/useStudyProgress.ts'
import { usePublishedContent } from '../content/contentContext.ts'
import { useCourseProgress } from '../courses/courseProgressContext.ts'
import { useNextPart } from '../courses/useNextPart.ts'
import { usePublishedCourses } from '../courses/usePublishedCourses.ts'
import { HANGUL_PROGRESS } from '../hangul/hangul.ts'
import { useSettings } from '../settings/settingsContext.ts'
import { getQuests, keepQuests, type Quest } from './quests.ts'

/** The day's quests in the language being studied; none before the first answer ever, or while the courses are on their way. */
export function useQuests(now: Date): Quest[] {
  const { code } = useLanguagePack()
  const progress = useStudyProgress()
  const { progress: courseProgress } = useCourseProgress()
  const { courses } = usePublishedCourses()
  const { items, status, cacheRead, partial } = usePublishedContent()
  const { dailyGoal } = useSettings().settings
  const hasLesson = useNextPart() !== null
  const ready = cacheRead && !partial && (status !== 'syncing' || items.length > 0) && Object.keys(progress.activity).length > 0
  const slugs = [...courses.map(({ slug }) => slug), ...(code === 'ko' ? [HANGUL_PROGRESS] : [])]
  const quests = ready
    ? getQuests(
        {
          progress: { ...progress, activity: activityInLanguage(progress.activity, code) },
          courses: Object.fromEntries(slugs.flatMap((slug) => (courseProgress[slug] ? [[slug, courseProgress[slug]]] : []))),
          dailyGoal,
          hasLesson,
        },
        code,
        now,
      )
    : []
  const drawn = quests.map(({ id }) => id).join()
  useEffect(() => {
    if (ready && drawn !== '') keepQuests(drawn.split(',') as Quest['id'][], code, new Date())
  }, [ready, drawn, code])
  return quests
}
