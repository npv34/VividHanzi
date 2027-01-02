import type { CourseContent } from '../content/course.ts'
import { HANGUL_PROGRESS } from '../hangul/groups.ts'
import { useClassCourses } from '../classes/useClassCourses.ts'
import { useCourseProgress } from './courseProgressContext.ts'
import { activeCourseSlug, continueLesson, withLegacyParts } from './path.ts'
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

/**
 * Where to go once the intro (or, on the Courses page, any course) is done: the unfinished course studied last, else a class course, else the lowest.
 * Intro and retired courses are skipped (`courses` come in level order); null when nothing is left to learn.
 */
export function pickCourseAfterIntro(
  progress: CourseProgress,
  courses: readonly (Option & { retired: boolean })[],
  fromClasses: readonly Option[],
): Option | null {
  const open = courses.filter((c) => !c.course.intro && !c.retired && continueLesson(c.course, withLegacyParts(c.course, progress[c.slug], progress[HANGUL_PROGRESS])))
  const studied = activeCourseSlug(progress, open.map((c) => c.slug))
  const classSlug = fromClasses.find((c) => open.some((o) => o.slug === c.slug))?.slug
  return open.find((c) => c.slug === (studied ?? classSlug)) ?? open[0] ?? null
}

export function useActiveCourse(courses: readonly Option[], { fallbackToFirst }: { fallbackToFirst: boolean }): ActiveCourse | null {
  const { progress } = useCourseProgress()
  return pickActiveCourse(progress, courses, useClassCourses(), fallbackToFirst)
}
