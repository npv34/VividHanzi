import type { CourseContent } from '../content/course.ts'
import { useClassCourses } from '../classes/useClassCourses.ts'
import { useCourseProgress } from './courseProgressContext.ts'
import { activeCourseSlug } from './path.ts'
import type { CourseProgress } from './progress.ts'

export interface ActiveCourse {
  slug: string
  course: CourseContent
  /** Set when it is suggested as a class course (no progress yet). */
  classNames?: string[]
}

type Option = { slug: string; course: CourseContent }

/**
 * The course to pick up: the one studied last; before any progress, the first class course;
 * with `fallbackToFirst`, otherwise the first of `courses` (Home shows nothing instead).
 */
export function pickActiveCourse(
  progress: CourseProgress,
  courses: readonly Option[],
  fromClasses: readonly { slug: string; course: CourseContent; classNames: string[] }[],
  fallbackToFirst: boolean,
): ActiveCourse | null {
  const slug = activeCourseSlug(progress, courses.map((c) => c.slug))
  const studied = slug === undefined ? undefined : courses.find((c) => c.slug === slug)
  if (studied) return { slug: studied.slug, course: studied.course }
  const fromClass = fromClasses[0]
  if (fromClass) return { slug: fromClass.slug, course: fromClass.course, classNames: fromClass.classNames }
  const first = fallbackToFirst ? courses[0] : undefined
  return first ? { slug: first.slug, course: first.course } : null
}

export function useActiveCourse(courses: readonly Option[], { fallbackToFirst }: { fallbackToFirst: boolean }): ActiveCourse | null {
  const { progress } = useCourseProgress()
  return pickActiveCourse(progress, courses, useClassCourses(), fallbackToFirst)
}
