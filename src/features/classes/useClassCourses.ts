import { useMemo } from 'react'
import type { CourseContent } from '../content/course.ts'
import { usePublishedCourses } from '../courses/usePublishedCourses.ts'
import type { MyClass } from './classesApi.ts'
import { useMyClasses } from './useMyClasses.ts'

export interface ClassCourse {
  slug: string
  course: CourseContent
  classNames: string[]
}

/** Courses of member classes (archived included), in class then added order; unpublished ones skipped; one entry per course. */
export function classCourses(classes: MyClass[], published: { contentId: string; slug: string; course: CourseContent; retired: boolean }[]): ClassCourse[] {
  const result = new Map<string, ClassCourse>()
  for (const klass of classes) {
    if (klass.status !== 'member') continue
    for (const id of klass.courseIds) {
      const found = published.find((p) => p.contentId === id && !p.retired)
      if (!found) continue
      const entry = result.get(found.slug) ?? { slug: found.slug, course: found.course, classNames: [] }
      if (!entry.classNames.includes(klass.name)) entry.classNames.push(klass.name)
      result.set(found.slug, entry)
    }
  }
  return [...result.values()]
}

/** The learner's class courses in the language being studied (all of them with `anyLanguage`); empty when signed out, loading or failed. */
export function useClassCourses({ anyLanguage = false }: { anyLanguage?: boolean } = {}): ClassCourse[] {
  const { classes } = useMyClasses()
  const { courses } = usePublishedCourses({ anyLanguage })
  return useMemo(() => classCourses(classes, courses), [classes, courses])
}
