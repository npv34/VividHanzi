import { useMemo } from 'react'
import { usePublishedContent, type PublishedContentState } from '../content/contentContext.ts'
import { asStudyCourse } from '../../languages/koreanWords.ts'
import { parseCourseContent, type CourseContent } from '../content/course.ts'
import { splitCourse } from './lessonParts.ts'
import { sortCourses } from './path.ts'

/** The published courses (retired ones included, so they still open by URL); broken data is skipped. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- filtering by language comes with Task 4
export function usePublishedCourses(_options: { anyLanguage?: boolean } = {}): { courses: { contentId: string; slug: string; course: CourseContent; retired: boolean }[]; status: PublishedContentState['status'] } {
  const { items, status } = usePublishedContent()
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
  return { courses, status }
}
