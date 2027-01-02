import { useAccount } from '../account/accountContext.ts'
import { HANGUL_PROGRESS } from '../hangul/groups.ts'
import { useMyClasses } from '../classes/useMyClasses.ts'
import { classCourses } from '../classes/useClassCourses.ts'
import type { CourseContent } from '../content/course.ts'
import { loadSyncState } from '../sync/syncState.ts'
import { useCourseProgress } from './courseProgressContext.ts'
import { continueLesson, withLegacyParts } from './path.ts'
import type { CourseProgress } from './progress.ts'
import { usePublishedCourses } from './usePublishedCourses.ts'

type Option = { slug: string; course: CourseContent; retired: boolean }

/**
 * The course to finish before `slug` opens; null when it is open. A guide for the learning path, not security.
 * Whoever already studies the course, or was given it by a class, is never locked out.
 */
export function courseToFinishFirst<T extends Option>(slug: string, courses: readonly T[], progress: CourseProgress, classSlugs: ReadonlySet<string>): T | null {
  const before = (c: T | undefined) => courses.find((o) => o.slug === c?.course.requires && !o.retired)
  const course = courses.find((c) => c.slug === slug)
  const required = before(course)
  if (!required || classSlugs.has(slug)) return null
  const own = progress[slug]
  if (own && (own.current || Object.keys(own.lessons).length > 0)) return null
  // Courses that require each other could never be opened
  const seen = new Set([slug])
  for (let c: T | undefined = required; c; c = before(c)) {
    if (seen.has(c.slug)) return null
    seen.add(c.slug)
  }
  return continueLesson(required.course, withLegacyParts(required.course, progress[required.slug], progress[HANGUL_PROGRESS])) ? required : null
}

/**
 * `lockOf` gives the course to finish first; `isLoading` is true while a course may still turn out open, `isOpen` once it is for sure.
 * What the learner has done or was given can be unknown for good (failed load, no session): then nothing is locked.
 */
export function useCourseLocks() {
  const { courses } = usePublishedCourses({ anyLanguage: true })
  const { progress } = useCourseProgress()
  const { classes, error, loading } = useMyClasses()
  const account = useAccount()
  const { user, syncStatus } = account
  // The account this browser holds data of; only signing out clears it, an expired session doesn't
  const syncedUserId = account.enabled ? loadSyncState()?.userId : undefined
  const beforeFirstSync = user !== null && syncedUserId !== user.id && syncStatus !== 'synced'
  const sessionLost = !account.loading && user === null && syncedUserId !== undefined
  const unknown = error !== null || sessionLost || (beforeFirstSync && syncStatus === 'error')
  const waiting = account.loading || loading || beforeFirstSync
  const classSlugs = new Set(classCourses(classes, courses).map((c) => c.slug))
  const find = (slug: string) => (unknown ? null : courseToFinishFirst(slug, courses, progress, classSlugs))
  return {
    lockOf: (slug: string) => (waiting ? null : find(slug)),
    isLoading: (slug: string) => waiting && find(slug) !== null,
    isOpen: (slug: string) => find(slug) === null,
  }
}
