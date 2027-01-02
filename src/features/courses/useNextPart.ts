import { useCourseLocks } from './courseLock.ts'
import { HANGUL_PROGRESS } from '../hangul/groups.ts'
import { useCourseProgress } from './courseProgressContext.ts'
import { continueLesson, withLegacyParts } from './path.ts'
import { useActiveCourse } from './useActiveCourse.ts'
import { usePublishedCourses } from './usePublishedCourses.ts'

/** The part to pick up in the course studied last (before any progress, the first class course); null with nothing to go on with. */
export function useNextPart() {
  const { courses } = usePublishedCourses()
  const { progress } = useCourseProgress()
  const { isOpen } = useCourseLocks()
  const active = useActiveCourse(courses.filter((c) => isOpen(c.slug)), { fallbackToFirst: false })
  if (!active) return null
  const state = withLegacyParts(active.course, progress[active.slug], progress[HANGUL_PROGRESS])
  const next = continueLesson(active.course, state)
  return next ? { active, state, next, to: `/courses/${active.slug}/lessons/${next.id}` } : null
}
