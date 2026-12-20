import { useMemo } from 'react'
import { usePublishedContent, type PublishedContentState } from '../content/contentContext.ts'
import { asStudyCourse } from '../../languages/koreanWords.ts'
import { useLanguagePack } from '../../languages/LanguagePackContext.ts'
import { courseLanguage, parseCourseContent, type CourseContent } from '../content/course.ts'
import { splitCourse } from './lessonParts.ts'
import { sortCourses } from './path.ts'

/** The published courses (retired ones included, so they still open by URL); broken data is skipped. */
/** Only those of the language being studied, unless `anyLanguage` (a course opened by URL, a class, a lock). */
export function usePublishedCourses({ anyLanguage = false }: { anyLanguage?: boolean } = {}): { courses: { contentId: string; slug: string; course: CourseContent; retired: boolean }[]; status: PublishedContentState['status'] } {
  const { items, status } = usePublishedContent()
  const { code } = useLanguagePack()
  const courses = useMemo(
    () =>
      sortCourses(
        items.flatMap((item) => {
          const parsed = item.kind === 'course' ? parseCourseContent(item.data) : null
          // Long (textbook) lessons play as parts: every course page sees the parts as lessons
          const course = parsed && splitCourse(asStudyCourse(parsed))
          return course ? [{ contentId: item.contentId, slug: item.slug, course, retired: item.retired }] : []
        }),
      ),
    [items],
  )
  const shown = useMemo(() => (anyLanguage ? courses : courses.filter((c) => courseLanguage(c.course) === code)), [anyLanguage, courses, code])
  return { courses: shown, status }
}
