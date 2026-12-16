import { useMyClasses } from '../classes/useMyClasses.ts'
import { classCourses } from '../classes/useClassCourses.ts'
import type { CourseContent } from '../content/course.ts'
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
  return continueLesson(required.course, withLegacyParts(required.course, progress[required.slug])) ? required : null
}

/** `lockOf` gives the course to finish first. While the classes load nothing is locked yet (`loading`); if they can't load, nothing is. */
export function useCourseLocks() {
  const { courses } = usePublishedCourses()
  const { progress } = useCourseProgress()
  const { classes, error, loading } = useMyClasses()
  const classSlugs = new Set(classCourses(classes, courses).map((c) => c.slug))
  const find = (slug: string) => (error ? null : courseToFinishFirst(slug, courses, progress, classSlugs))
  return { lockOf: (slug: string) => (loading ? null : find(slug)), isLoading: (slug: string) => loading && find(slug) !== null }
}
